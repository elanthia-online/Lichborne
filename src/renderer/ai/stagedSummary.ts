// Sizing a prompt to a local model's context, and summarizing in stages when
// the text won't fit one call (v2.0.0, DESIGN §10; pure, harnessed).
//
// Why this exists (Knowledge.md "Ollama"): a local model is served at a small
// context (8k tokens by default), and a prompt over the limit is cut SILENTLY
// from the front, down to about half the context. Catch Me Up used to send up
// to 240,000 characters in one call, which only a cloud model can read. So a
// local run (a) sizes every prompt to fit, and (b) when the log is bigger than
// one prompt, reads it in PARTS, takes short notes on each, and writes the
// recap from the exact tallies plus those notes. The cut takes the SYSTEM
// message with it (measured: the model then ignores its instructions), so
// "fits" is enforced, not hoped for: fitNotes() trims the notes to the final
// call's budget whatever the model wrote.
//
// Nothing here talks to a model or to React: the numbers and the splitting are
// testable on their own. GameWindow's runCatchup drives the calls.

/**
 * Characters of real game-log text per token, budgeted conservatively.
 * Measured on 12,000 characters of session log: 2.58–3.01 across three models
 * (time stamps and stream tags tokenise worse than prose).
 */
export const CHARS_PER_TOKEN = 2.4
/** Tokens the chat template itself costs (role markers and the like). */
const TEMPLATE_TOKENS = 64
/** Kept back from every budget, so an estimate that runs a little high still fits. */
const MARGIN = 0.92

/** The answer cap for one part's notes. About a dozen short lines. */
export const NOTE_TOKENS = 350
/** Roughly how long those notes are in characters, for planning the final call. */
const NOTE_CHARS = NOTE_TOKENS * 4
/** The most parts a staged run will read: bounds the wait on a slow machine. */
export const MAX_PARTS = 12

/** Characters of user content that fit one call at this context. */
export function promptCharBudget(numCtx: number, answerTokens: number, systemChars: number): number {
  const tokens = numCtx - answerTokens - Math.ceil(systemChars / CHARS_PER_TOKEN) - TEMPLATE_TOKENS
  return Math.max(0, Math.floor(tokens * CHARS_PER_TOKEN * MARGIN))
}

/**
 * Did the model read less than we sent? Two signs, either is enough:
 *  - the prompt tokens it reports are too few for the characters sent at ANY
 *    plausible ratio (prose runs about 4 characters a token; 6 leaves room);
 *  - it reports almost exactly HALF the context (what Ollama cuts an
 *    over-long prompt down to: 1,026 tokens at 2,048) for text that could
 *    have filled the whole of it.
 * The reported count is the full prompt even when Ollama reused a cached
 * prefix (measured), so a repeated request doesn't read as cut.
 */
export function looksTruncated(sentChars: number, promptTokens: number, numCtx?: number): boolean {
  if (!(promptTokens > 0) || sentChars <= 2000) return false
  if (promptTokens * 6 < sentChars) return true
  if (!numCtx) return false
  const half = numCtx / 2
  return Math.abs(promptTokens - half) <= Math.max(8, numCtx * 0.005) && sentChars > numCtx * 2.2
}

/**
 * Trim the parts' notes so facts + notes fit `maxChars`. Each note gets an
 * equal share and is cut at a line end, so a model that wrote more than it was
 * asked to can't push the final prompt over the context. Returns the notes
 * unchanged when they already fit.
 */
export function fitNotes(notes: string[], maxChars: number): string[] {
  const total = notes.reduce((n, s) => n + s.length + 1, 0)
  if (total <= maxChars || notes.length === 0) return notes
  const share = Math.max(80, Math.floor(maxChars / notes.length) - 1)
  return notes.map(n => {
    if (n.length <= share) return n
    const cut = n.slice(0, share)
    const nl = cut.lastIndexOf('\n')
    // Keep whole lines when that leaves a useful amount; else a hard cut.
    return (nl > share * 0.5 ? cut.slice(0, nl) : cut).trimEnd()
  })
}

export interface StagePlan {
  /** One call is enough. */
  single: boolean
  /** Characters of log per part (staged), or the whole budget (single). */
  partChars: number
  /** How many parts a staged run may read. */
  maxParts: number
  /** The most log text worth asking main for. */
  bodyBudget: number
}

/**
 * How to summarize `bodyChars` of log on a local model.
 * `finalSystemChars` / `notesSystemChars` are the two system prompts' lengths;
 * `factsChars` the tallies block that rides the final call either way.
 */
export function planStages(o: {
  bodyChars: number
  factsChars: number
  numCtx: number
  answerTokens: number
  finalSystemChars: number
  notesSystemChars: number
}): StagePlan {
  const finalBudget = promptCharBudget(o.numCtx, o.answerTokens, o.finalSystemChars) - o.factsChars
  if (o.bodyChars <= finalBudget) {
    return { single: true, partChars: Math.max(0, finalBudget), maxParts: 1, bodyBudget: Math.max(0, finalBudget) }
  }
  const partChars = promptCharBudget(o.numCtx, NOTE_TOKENS, o.notesSystemChars)
  // The notes from every part must fit the final call beside the tallies.
  const fit = Math.floor(Math.max(0, finalBudget) / NOTE_CHARS)
  const maxParts = Math.max(1, Math.min(MAX_PARTS, fit))
  return { single: false, partChars, maxParts, bodyBudget: partChars * maxParts }
}

/** The body budget to ask main for BEFORE the body exists (its size is unknown). */
export function stagedBodyBudget(o: { numCtx: number; answerTokens: number; finalSystemChars: number; notesSystemChars: number; factsChars: number }): number {
  return planStages({ ...o, bodyChars: Number.MAX_SAFE_INTEGER }).bodyBudget
}

/**
 * Split log lines into parts of at most `partChars`, never inside a line, in
 * order. When there are more parts than `maxParts`, the OLDEST are dropped
 * (the recap favours the recent end, as main's own trimming does); `dropped`
 * says how many lines went. A single line longer than a part is cut to fit.
 */
export function splitIntoParts(lines: string[], partChars: number, maxParts: number): { parts: string[]; dropped: number } {
  const size = Math.max(200, partChars)
  const parts: string[][] = [[]]
  let used = 0
  for (const raw of lines) {
    const line = raw.length > size ? raw.slice(0, size) : raw
    const cost = line.length + 1
    if (used + cost > size && parts[parts.length - 1].length > 0) {
      parts.push([])
      used = 0
    }
    parts[parts.length - 1].push(line)
    used += cost
  }
  const full = parts.filter(p => p.length > 0)
  const keep = full.slice(Math.max(0, full.length - Math.max(1, maxParts)))
  const dropped = full.slice(0, full.length - keep.length).reduce((n, p) => n + p.length, 0)
  return { parts: keep.map(p => p.join('\n')), dropped }
}

/** The system prompt for one part's notes. Facts only; the recap's voice comes later. */
export function notesSystem(character: string, gameName: string, part: number, total: number): string {
  return [
    `You are condensing part ${part} of ${total} of a ${gameName} game log for the player of ${character}. "You"/"your" in the log mean ${character}.`,
    'Write notes on what happened in THIS part: at most 8 lines, in order, each starting with "- ". Summarize, do not transcribe.',
    // Tuned on a real combat log (2026-12-24): without the next line both test
    // models wrote one note per sword swing and copied "#116115299" ids.
    'MERGE repeated actions into ONE line that gives the outcome, for example "- fought lava drakes with a nightstick and thrown spikes; killed and skinned three, took one hit to the chest". Never write one line per attack, parry or spell. Ignore numbers like #116115299 and the commands a script typed.',
    `Keep: anything said or whispered to ${character} and by whom (quote it briefly); who or what was fought and how it ended; deaths and wounds; places travelled; notable items, coins and skill ranks gained or lost; anything that went wrong.`,
    `Lines tagged [arrivals] or [deaths] are game-wide announcements about other players, not people with ${character}: leave them out unless they name ${character}.`,
    'Never invent a detail. If nothing notable happened, write "- quiet stretch".',
    'Notes only: no introduction, no closing sentence, no headings.',
  ].join('\n')
}
