// Sage's prompt — who Sage is, and how a question is packed to fit a model (v2.0.0, DESIGN §10; pure, harnessed).
//
// Lichborne gathers the context; the model never calls tools (small local
// models are unreliable at it, and guardrail #1 means there is nothing for a
// tool to do). So a question is sent as: the system prompt, a few earlier
// turns, and ONE user message holding labelled reference text ("packs") and
// the question.
//
// Everything is sized to `budgetChars` BEFORE it is sent: a prompt over a local
// model's context loses its start, system prompt included (Knowledge.md
// "Ollama"). The question is never cut; packs and history share what is left.
import type { AIChatMessage } from '../../shared/types'

/** The answer's token cap. Sage answers are short by design. */
export const SAGE_ANSWER_TOKENS = 500

/** One block of reference text, with the label the model and the player see. */
export interface SagePack {
  label: string
  text: string
  /** Its share of the room when packs must be cut (default 1). */
  weight?: number
}

export interface SageTurn { role: 'user' | 'assistant'; text: string }

export function sageSystem(character: string, gameName: string): string {
  return [
    `You are Sage, the helper built into Lichborne, a game client for ${gameName}. You are talking with the player of the character ${character}.`,
    'Each question arrives with REFERENCE text gathered for it: parts of Lichborne\'s own guide, its slash commands, the character\'s state right now as the game client has it, recent game text, the player\'s own rules (highlights, triggers, macros and the like), and places from the map data. Answer from that reference text. The character\'s state is live and exact: when it says "Injuries: none", the character has no injuries, whatever any guide text describes.',
    // Tuned on a 12B local model (2026-12-25): without the next two lines it
    // answered "what should I hunt" from the Experience panel's description,
    // and added a default and an example number the guide never gave.
    // 2026-12-27: "what to hunt" came out of the examples. The map data now
    // answers it from the character's ranks, and with the example in place a
    // 12B model could read the rule as "never answer that".
    'The guide describes the CLIENT: its windows, settings and commands. It does not say how to play the game (how a spell works, what an item does, who a person is). When a question is about playing the game and the reference text has no direct answer, say in one sentence that you don\'t have that in front of you, and suggest the game\'s wiki (the /wiki command). Do not stretch reference text about something else to fit. Places, shops and hunting grounds listed from the map data ARE a direct answer: use them.',
    // Measured 2026-12-26: asked "why am I bleeding", a 12B model answered from the state lines ("because of a wound") in 1 of 3 askings without this.
    'When the question asks why something happened, what caused it or who did it, find the cause in the recent game text and name it (the creature, person or event), not just the result.',
    'Say only what the reference text says. Never make up a Lichborne feature, a menu, a setting, a command, a default value, a number or an example that is not in it. If it does not answer the question, say so plainly.',
    'You cannot do anything in the game or in Lichborne. Never say you sent a command, changed a setting or looked something up. When a command would help, show it in backticks so the player can use it themselves, for example `/highlight add "gold" yellow`. Lichborne\'s own commands start with a slash. A Lich script is always run with a semicolon in front of its name, as in `;go2 4417`: whenever you tell the player to run, stop or pause a Lich script, write the semicolon (`;kill go2` stops one). Copy every command exactly as the reference text writes it, first character included. Anything else in backticks is a game command.',
    'Keep answers short: a few sentences, or a short list of steps. Use plain words. The only formatting allowed is **bold**, `code`, and lines starting with "- ".',
  ].join('\n')
}

// ── Lich scripts keep their semicolon ────────────────────────────────────────
// Sekmeht, 2026-12-25: "Anytime a lich script is mentioned to run, the
// semicolon is needed." A 12B model answered `go2 4417` for the reference
// text's `;go2 4417`, and the game refuses that. The prompt asks for the
// semicolon; this puts it back when the model drops it anyway.

/** Lich's own words for stopping, holding and resuming a script (lich-5 client_commands/builtins.rb). */
const LICH_ACTIONS = new Set(['k', 'kill', 'stop', 'p', 'pause', 'u', 'unpause'])

/**
 * The Lich script names the reference text wrote as commands (`;go2 4417`,
 * `;moonwatch window`, a running `;hunting-buddy`), lower case. A semicolon
 * counts only at the start of a word, so "look;inv" in a macro is not one.
 */
export function lichNamesIn(texts: Iterable<string>): Set<string> {
  const names = new Set<string>(['go2'])
  for (const t of texts) {
    for (const m of t.matchAll(/(?:^|[\s`("'[>]);([a-z][\w-]{1,30})/gim)) {
      const name = m[1].toLowerCase()
      if (!LICH_ACTIONS.has(name)) names.add(name)
    }
  }
  return names
}

const GO2_ONLY: ReadonlySet<string> = new Set(['go2'])
// What follows a GAME verb: its object, said the way English says one.
const GAME_OBJECT = /^\s+(?:my|the|an?|at|in|on|from|to|with|your|his|her|their|that|this|some|all)\b/i

/**
 * Puts the semicolon back on a Lich script the model wrote without one.
 * `names` are the scripts the reference text named (lichNamesIn); go2 always
 * counts. Touched: a backticked command whose first word is one of those
 * scripts, a backticked kill/pause/unpause OF one of them, and a bare
 * "go2 <number>" in a sentence. Left alone: anything already starting with a
 * semicolon or a slash, and "the go2 script" in plain talk. A word that isn't
 * a known script is never touched: it may be a game command.
 */
export function tidyAnswer(text: string, names: ReadonlySet<string> = GO2_ONLY): string {
  const known = (w: string) => names.has(w.toLowerCase()) || w.toLowerCase() === 'go2'
  return text
    // One code span at a time, so a backtick that CLOSES one span is never
    // read as opening the next (`;pick` pick `box` came out as `;pick`;pick `box`).
    .replace(/`([^`\n]+)`/g, (m, inner: string) => {
      const parts = /^\s*([a-z][\w-]*)((?:\s+.*)?)$/i.exec(inner)
      if (!parts) return m
      const [, word, rest] = parts
      // A script that shares its name with a game verb (pick, sell, steal):
      // "pick my lockbox" is the game command, and stays as written.
      if (known(word)) return word.toLowerCase() !== 'go2' && GAME_OBJECT.test(rest) ? m : `\`;${word}${rest}\``
      if (LICH_ACTIONS.has(word.toLowerCase())) {
        const target = /^\s+([a-z][\w-]*)\s*$/i.exec(rest)
        if (target && known(target[1])) return `\`;${word}${rest}\``
      }
      return m
    })
    .replace(/(^|[^;\w])go2 (\d{1,7})\b/gi, (_m, pre: string, n: string) => `${pre};go2 ${n}`)
}

const MAX_TURNS = 6
const TURN_CHARS = 700
const HEAD = '=== REFERENCE (gathered by Lichborne for this question) ==='
const ASK = '=== QUESTION ==='

function cut(text: string, max: number): string {
  if (text.length <= max) return text
  if (max <= 1) return ''
  const part = text.slice(0, max - 1)
  const nl = part.lastIndexOf('\n')
  return (nl > max * 0.6 ? part.slice(0, nl) : part).trimEnd() + '…'
}

/**
 * The messages for one question. `budgetChars` is the room for everything
 * except the system prompt (stagedSummary.promptCharBudget gives it).
 * Returns the messages and the labels of the packs that made it in.
 */
export function buildSageMessages(o: {
  question: string
  history: SageTurn[]
  packs: SagePack[]
  budgetChars: number
}): { messages: AIChatMessage[]; used: string[] } {
  const question = o.question.trim()
  const packs = o.packs.filter(p => p.text.trim())
  const frame = HEAD.length + ASK.length + 8 + packs.reduce((n, p) => n + p.label.length + 6, 0)
  let room = Math.max(0, o.budgetChars - question.length - frame)

  // History first gets a bounded slice (a fifth), newest turns kept.
  const turns: SageTurn[] = []
  let historyRoom = Math.floor(room * 0.2)
  for (let i = o.history.length - 1; i >= 0 && turns.length < MAX_TURNS; i--) {
    const t = cut(o.history[i].text.trim(), TURN_CHARS)
    if (!t) continue
    if (t.length + 2 > historyRoom) break
    turns.unshift({ role: o.history[i].role, text: t })
    historyRoom -= t.length + 2
  }
  // A conversation must start with the player's turn.
  while (turns.length && turns[0].role !== 'user') turns.shift()
  room -= turns.reduce((n, t) => n + t.text.length + 2, 0)

  // Packs share the rest by weight; a pack that needs less gives its spare room
  // to the ones after it.
  const used: string[] = []
  const blocks: string[] = []
  let weightLeft = packs.reduce((n, p) => n + (p.weight ?? 1), 0)
  let packRoom = Math.max(0, room)
  for (const p of packs) {
    const w = p.weight ?? 1
    const share = Math.floor(packRoom * (w / Math.max(w, weightLeft)))
    weightLeft -= w
    const text = cut(p.text.trim(), share)
    if (text.length < 40 && p.text.trim().length >= 40) continue   // too little room to be worth a label
    blocks.push(`[${p.label}]\n${text}`)
    used.push(p.label)
    packRoom -= text.length
  }

  const content = blocks.length
    ? `${HEAD}\n${blocks.join('\n\n')}\n\n${ASK}\n${question}`
    : `${HEAD}\n(nothing relevant was found)\n\n${ASK}\n${question}`
  return {
    messages: [
      ...turns.map(t => ({ role: t.role, content: t.text })),
      { role: 'user' as const, content },
    ],
    used,
  }
}
