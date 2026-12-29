// Sage's checks on its own answers and questions — pure, harnessed (v2.0.0, DESIGN §10).
//
// Two things a model gets wrong that Lichborne can catch without a model:
//
//   - A FOLLOW-UP has no subject of its own. "And Evasion?" or "how do I get
//     there?" gathers nothing when read alone, so the model has no reference
//     text and answers from memory. followUpGather() reads such a question
//     together with the one before it. Only the GATHERING changes: the model
//     is still asked the question as typed.
//
//   - A COMMAND it wrote may not exist. Every `/command` is checked against
//     the real command list, and a `;go2 <number>` against the rooms Sage was
//     actually given. A command that fails is shown with a warning and no
//     "put in the command bar" button. A missed check costs nothing; a wrong
//     command costs the player a confusing error or a walk to the wrong room.
//
//   - A slash command's ARGUMENTS may not parse. Sekmeht, 2026-12-27: Sage
//     wrote `/highlight add "tiny white dove" regex` for mode=regex. Every
//     slash command in an answer goes through the real parser: a bare option
//     word is rewritten in full (fixSlashCommands), and one the parser still
//     refuses is flagged with the parser's own message.
import { parseSlash, tokenizeSlash, canonicalSlash, SLASH_COMMANDS } from '../slashCommands'

// ── Follow-up questions ───────────────────────────────────────────────────────
// A question that opens by leaning on the last one.
const LEAD = /^(?:and|or|but|also|then|so|what about|how about|same for|what if|ok(?:ay)?\b[, ]*(?:and|so|then)?)\b/i
// A word that points back at something already said…
// "The nearest one", "which ones": a stand-in for the thing just talked about.
const REFERS = /\b(?:it|its|that|those|them|they|there|this one|that one|the same|him|her|he|she|these|(?:nearest|closest|other|another|which|first|next|last|best|cheapest) ones?)\b/i
// …unless it is one of the turns of phrase where it points at nothing.
const POINTS_NOWHERE = /\b(?:is there|are there|there (?:is|are|was|were)|what time is it|is it (?:possible|safe|worth|ok|okay|true)|how does it work|does it matter|that (?:i|my|the|a|an|is|are|was|were|can|will|would|should|lets?|shows?|makes?)\b)/i

/** Does this question lean on the one before it? */
export function isFollowUp(question: string): boolean {
  const q = question.trim()
  const words = q.split(/\s+/).filter(Boolean).length
  if (words === 0) return false
  if (LEAD.test(q)) return true
  if (words <= 2) return true                       // "Evasion?", "and stealth"
  return words <= 12 && REFERS.test(q) && !POINTS_NOWHERE.test(q)
}

/**
 * The text to gather reference material with. A follow-up is read together
 * with what was gathered for the question before it, newest words first, so a
 * chain ("…in Athletics?" → "and Evasion?" → "what about Stealth?") keeps its
 * subject. Capped, so a long chain can't grow without end.
 */
export function followUpGather(question: string, previous: string | undefined): string {
  const q = question.trim()
  if (!previous || !isFollowUp(q)) return q
  return `${q} ${previous.trim()}`.slice(0, 500)
}

// ── Commands in an answer ─────────────────────────────────────────────────────
/** Every Lich room number the reference text named ("Lich room 4417"). */
export function roomsIn(texts: Iterable<string>): number[] {
  const out = new Set<number>()
  for (const t of texts) for (const m of t.matchAll(/\bLich room (\d{1,7})\b/g)) out.add(Number(m[1]))
  return [...out]
}

// ── What the question asked for, in the command's own spelling ───────────────
// An option value that is also an everyday word says nothing about the command.
const EVERYDAY = new Set(['on', 'off', 'now', 'wait', 'text', 'match', 'none', 'auto'])
// The question wants something MADE. "Why didn't my highlight fire?" does not,
// and "fire" there is a verb, not the effect: with the hint, a 12B model
// answered "because the fire effect was not applied" (measured 2026-12-27).
const MAKING = /\b(?:make|create|add|set ?up|write|build|give me|new|how (?:do|can|would|should) (?:i|you|we)|can you|could you)\b/i

/**
 * One sentence for the reference text when the question names an option value
 * or a flag of this command ("regex", "whole line", "bold"): how each is
 * written. Measured 2026-12-27: asked for a bold highlight, or a regex one, an
 * 8B model left the word out and a 12B model wrote it bare. '' when the
 * question names none, or isn't asking for something to be made.
 */
export function optionsAsked(question: string, noun: string): string {
  if (!MAKING.test(question)) return ''
  const words = new Set(question.toLowerCase().match(/[a-z][a-z-]+/g) ?? [])
  const said: string[] = []
  const seen = new Set<string>()
  const add = (word: string, written: string) => { if (!seen.has(word)) { seen.add(word); said.push(`"${word}" is written ${written}`) } }
  for (const c of SLASH_COMMANDS) {
    if (c.noun !== noun.replace(/^\//, '').toLowerCase()) continue
    for (const f of c.flags) if (words.has(f)) add(f, `as the bare word ${f}`)
    for (const o of c.options) for (const v of o.values ?? []) if (!EVERYDAY.has(v) && words.has(v)) add(v, `${o.key}=${v}`)
  }
  const cmd = `/${noun.replace(/^\//, '').toLowerCase()}`
  return said.length ? `In a ${cmd} command, ${said.join(', and ')}. Include it when the player asked for it.` : ''
}

// Names that are also things a player types to the game: never given a slash.
const GAME_TOO = /^(?:group|help|look|log)\b/i

// A command written as a pattern for the player to fill in.
const PATTERN = /[<>[\]|…]|\.\.\./

/**
 * Every slash command in an answer (a code span that starts with one slash),
 * with a bare option word written in full: `/highlight add "dove" regex`
 * becomes `/highlight add "dove" mode=regex`. Only a word that belongs to one
 * option of that command is touched, and only when the result parses; anything
 * else is left exactly as written, for checkCommand to judge.
 *
 * A slash command on a line of its own with no backticks (an 8B model writes
 * them that way) is put in backticks first, so it is shown as a command, with
 * its button and its check. Only a line that IS a command counts: it starts
 * with a real command name and the whole line parses. A sentence that opens
 * with one ("/highlight add makes a highlight.") is left as prose. While an answer is still being written (`final` false) its last
 * line is left alone: half a command would be checked as if it were whole.
 */
// Lich's own commands that share a name with a Lichborne one, plus the
// game's: a semicolon on these is never turned into a slash.
const LICH_OWN = /^(?:alias|vars?|display|settings?|autostart|repo(?:sitory)?|list|listall|kill|pause|unpause|go2|e|eq|exec|set|send|banks?|magic|trust|distrust|hide|unhide|force)\b/i

export function fixSlashCommands(text: string, final = true, lichNames?: ReadonlySet<string>): string {
  // A code fence (three backticks) is not part of Sage's markup: without this
  // its backticks are shown as text around the command.
  // Typographic quotes in a command: a 4B model (gemma3:4b, 2026-12-27) wrote
  // /sub add “kobold” “gobbo”, which the parser reads as one bare word. Made
  // straight inside code spans and on a line that is a command by itself.
  const straight = (t: string) => t.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'")
  const lines = text.replace(/```[a-z]*[ \t]*\n?/gi, '').replace(/`[^`\n]+`/g, straight)
    .split('\n').map(l => /^\s*(?:(?:[-*•]|\d+[.)])\s+)?\/[a-z]/i.test(l) ? straight(l) : l)
  const marked = lines.map((line, i) => {
    if (line.includes('`') || (!final && i === lines.length - 1)) return line
    const m = /^(\s*(?:(?:[-*•]|\d+[.)])\s+)?)(\/[a-z][\w-]*(?:\s.*)?)$/i.exec(line.replace(/\s+$/, ''))
    return m && !parseSlash(m[2]).error ? `${m[1]}\`${m[2]}\`` : line
  }).join('\n')
  return marked.replace(/`([^`\n]+)`/g, (m, inner: string) => {
    let cmd = inner.trim()
    // A Lichborne command with its slash left off (`mute add "You are still
    // stunned"`, measured 2026-12-27 on a 12B model with the /mute reference
    // in front of it). Only a real name followed by one of its own verbs, and
    // only when the whole line then parses: a game command is never touched.
    if (/^[a-z]/i.test(cmd) && !GAME_TOO.test(cmd)) {
      const p = parseSlash(`/${cmd}`)
      const second = tokenizeSlash(cmd)[1]?.value.toLowerCase()
      if (p.cmd?.verb && p.cmd.verb === second && !p.error) { inner = inner.replace(cmd, () => `/${cmd}`); cmd = `/${cmd}` }
    }
    // The two prefixes, kept apart (Sekmeht, 2026-12-27: "Lichborne commands
    // are /, lich commands are ;"). A 4B model wrote `;ai catchup 30m`.
    // Semicolon on a Lichborne command: a real name with one of its own verbs
    // that parses, and not a name Lich has a command of its own for.
    if (/^;[a-z]/i.test(cmd) && !LICH_OWN.test(cmd.slice(1)) && !GAME_TOO.test(cmd.slice(1)) && !lichNames?.has(cmd.slice(1).split(/\s+/)[0].toLowerCase())) {
      const asSlash = `/${cmd.slice(1)}`
      const p = parseSlash(asSlash)
      const second = tokenizeSlash(cmd.slice(1))[1]?.value.toLowerCase()
      if (p.cmd?.verb && p.cmd.verb === second && !p.error) { inner = inner.replace(cmd, () => asSlash); cmd = asSlash }
    }
    // Slash on a Lich script: a name the reference text gave as a script
    // (go2 always), which is not a Lichborne command at all.
    if (/^\/[a-z]/i.test(cmd)) {
      const name = cmd.slice(1).split(/\s+/)[0].toLowerCase()
      if ((name === 'go2' || lichNames?.has(name)) && !parseSlash(cmd).nounKnown) { const asLich = `;${cmd.slice(1)}`; inner = inner.replace(cmd, () => asLich); cmd = asLich }
    }
    if (!cmd.startsWith('/') || cmd.startsWith('//')) return `\`${inner}\``
    const fixed = canonicalSlash(cmd)
    return `\`${fixed === cmd ? inner : inner.replace(cmd, () => fixed)}\``
  })
}

/**
 * A warning for a command Sage wrote, or null when nothing is wrong with it
 * (or it can't be judged). `rooms` is every room number Sage has been given in
 * this conversation; pass null to skip the room check (an answer saved before
 * rooms were recorded).
 *
 * Judged: a slash command whose name, verb or `key=` option Lichborne doesn't
 * have, one the real parser refuses (a value an option doesn't take, a word
 * where a color belongs, one argument too many), and `;go2 <number>` for a
 * room Sage was never given. NOT judged: a command written as a pattern
 * (`<color>`, `[bold]`, `on|off`, an argument's own name), one that only
 * leaves something out (a mention of the form), a game command, a `;go2` to a
 * tag, and any other Lich script.
 */
export function checkCommand(command: string, rooms: ReadonlySet<number> | null): string | null {
  const cmd = command.trim()
  if (cmd.startsWith('//')) return null             // a literal "/" line for the game
  if (cmd.startsWith('/')) {
    const p = parseSlash(cmd)
    if (!p.nounKnown) {
      const noun = tokenizeSlash(cmd.slice(1))[0]?.value ?? ''
      return noun ? `Lichborne has no /${noun} command. Type /help for the real list.` : null
    }
    if (!p.cmd) {
      // The name alone ("use the /highlight command") is a mention, not a
      // mistake. A second word that isn't one of its verbs is.
      const words = tokenizeSlash(cmd.slice(1))
      return words.length > 1 ? (p.error ?? null) : null
    }
    // The name and verb are real. Of the rest, only a made-up `key=` option is
    // a sure mistake.
    const rest = tokenizeSlash(cmd.slice(1)).slice(p.cmd.verb ? 2 : 1)
    for (const t of rest) {
      if (t.key && !p.cmd.options.some(o => o.key === t.key)) {
        return `/${p.cmd.noun}${p.cmd.verb ? ` ${p.cmd.verb}` : ''} has no "${t.key}=" option. Type /help ${p.cmd.noun} for the real ones.`
      }
    }
    // The parser refuses it as written. "Missing…" is a mention of the form
    // ("use /highlight add"), and a pattern is a pattern, not a command.
    if (p.error && !/^Missing\b/.test(p.error) && !PATTERN.test(cmd)) {
      const names = new Set(p.cmd.args.map(a => a.name.replace(/"/g, '').toLowerCase()))
      if (!rest.some(t => !t.quoted && !t.key && names.has(t.value.toLowerCase()))) {
        return `This won't run as written. ${p.error} Type /help ${p.cmd.noun} for the real form.`
      }
    }
    return null
  }
  const go = /^;go2\s+(\d{1,7})\s*$/i.exec(cmd)
  if (go && rooms && !rooms.has(Number(go[1]))) {
    return `Room ${go[1]} isn't one Sage was given for this conversation, so the number may be made up. Check it on the map before walking.`
  }
  return null
}
