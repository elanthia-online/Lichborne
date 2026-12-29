// A rule the player asked for, built whole by Lichborne — pure, harnessed (v2.0.0, DESIGN §10.9).
//
// "Make a highlight for "lava drake" in red with a shimmer effect" names
// everything the command needs. Left to gemma3:4b it came back as
// `/highlight add "lava drake" #ff0000 effect=shimmer`, a bold highlight lost
// its bold, and a trigger Lichborne had already built correctly (the button
// under the answer was right) was rewritten with the wrong action
// (2026-12-28). So when the question names it all, Lichborne writes the
// command itself and that command IS the answer: no model is asked.
//
// Rules:
//   - Only a WHOLE command is built: the text to match is in quotes in the
//     question, and the result goes through the real parser (parseSlash). If
//     anything is missing or the parser refuses it, null: the question goes to
//     the model with the reference text, as before.
//   - Only something to be MADE. "Why didn't my highlight fire", "remove the
//     highlight for…" and "what highlights do I have" are never built.
//   - Every word that sets an option is read OUTSIDE the quotes: the pattern
//     "red gem" does not make the highlight red.
//   - A new rule kind here needs its `add` command in the registry and a case
//     in the harness for each option it reads.

import { parseSlash } from '../slashCommands'
import { resolveColor } from '../colors'
import { HIGHLIGHT_EFFECTS } from '../highlights'
import { builtTrigger } from './sageMaking'

export interface BuiltCommand {
  /** The command, whole: `/highlight add "lava drake" red effect=shimmer`. */
  command: string
  /** The command's noun, for the Sources chip and the help button. */
  noun: string
  /** One or two plain sentences on what it does. */
  says: string
  /** The button's words and tooltip. */
  label: string
  hint: string
  /** Set when the character already has a rule for this text: the command that opens it in its editor. */
  edit?: string
}

// The player wants one made…
const MAKE = /\b(?:make|create|add|build|set ?up|write|give me|new|i (?:want|need|would like|'d like)|how (?:do|can|could|would|should) (?:i|you|we))\b/i
// …and not changed, removed, listed or explained. "The highlight", "my
// trigger" is one that exists: "make the highlight for "x" bold" asks for a
// change, and an add would leave two.
const NOT_MAKING = new RegExp([
  String.raw`\bwhy\b|\b(?:remove|delete|edit|change|rename|disable|turn off|list|show|which|what) \b`,
  String.raw`\b(?:not|never|isn'?t|didn'?t|doesn'?t|won'?t|stopp?ed) (?:\w+ )?(?:fir|work|show|match|highlight)`,
  String.raw`\b(?:my|the|that|this|existing|current|old) (?:\w+ )?(?:highlights?|triggers?|mutes?)\b`,
  String.raw`^\W*(?:do|should|would|must) i\b`,
].join('|'), 'i')
// Asked for something the one-line command can't say: better the model's
// answer with the reference text than a command that quietly leaves it out.
const BEYOND = /\bonly (?:in|when|while|on|for|if)\b|\b(?:except|unless|but not)\b|\b(?:in|on|for|to) (?:the |my )?(?:\w+ )?(?:window|panel|stream|tab|groups?|modes?)\b|\b(?:named|called|label\w*|cooldown|(?<!at )once|delay\w*|priority)\b/
const BEYOND_HIGHLIGHT = /\b(?:underlin\w*|ital\w*|strike\w*|blink\w*|flash\w*|sounds?)\b/
// "Hide the "Thoughts" tab" and "mute the "ding" sound" are not text to hide.
const NOT_TEXT = /\b(?:sounds?|audio|volume|tabs?|panels?|windows?|buttons?|bars?|toolbar|notifications?|toasts?|icons?|menus?|map|compass)\b/

const quotes = (question: string) => [...question.matchAll(/["“]([^"”]{1,120})["”]/g)].map(m => m[1])
// The question without its quoted texts, spaces collapsed ("my "You fall" trigger" → "my trigger").
const outside = (question: string) => question.replace(/["“][^"”]*["”]/g, ' ').replace(/\s+/g, ' ').toLowerCase()
const q = (text: string) => `"${text}"`
const short = (text: string, max = 22) => text.length > max ? `${text.slice(0, max - 1)}…` : text

const CASED = /\bcase[- ]sensitiv\w+\b|\bmatch(?:es|ing)? (?:the )?(?:case|capitals)\b|\bexact (?:case|capitals)\b/

// An effect whose name is also an everyday word counts only beside "effect".
// Said on its own ("in fire") it could be the effect or not, so nothing is built.
const PLAIN_EFFECT = new Set(['gold', 'fire', 'wave', 'frost', 'bounce'])
const effectWords = (value: string) => { const stem = value.replace(/e$/, ''); return `${value}|${stem}ing|${value}s|${stem}y` }

/** The effect asked for; 'unclear' when an everyday word that is also an effect is used on its own. */
function effectAsked(plain: string): string | null | 'unclear' {
  for (const { value } of HIGHLIGHT_EFFECTS) {
    if (value === 'none') continue
    const word = effectWords(value)
    const beside = new RegExp(`\\b(?:${word}) effect\\b|\\beffect (?:of |called |named )?(?:${word})\\b`)
    if (beside.test(plain)) return value
    if (!PLAIN_EFFECT.has(value) && new RegExp(`\\b(?:${word})\\b`).test(plain)) return value
  }
  // "gold" on its own is the colour; the others have no second reading we can use.
  for (const value of PLAIN_EFFECT) if (value !== 'gold' && new RegExp(`\\b(?:${effectWords(value)})\\b`).test(plain)) return 'unclear'
  return null
}

const SHADE = /\b(dark|light|bright|pale|deep|hot|medium) $/

/**
 * The colour words outside the quotes: which is the background, which the
 * text. Null when they can't be told apart or named: two text colours, or a
 * shade ("dark red") that is not a colour Lichborne has under one name.
 */
function colorsAsked(plain: string, effect: string | null): { text?: string; bg?: string } | null {
  const isColor = (w: string) => !!resolveColor(w)
  // "dark red" → darkred, when that is a colour.
  const shaded = (w: string, at: number): string | null => {
    const m = SHADE.exec(plain.slice(0, at))
    if (!m) return w
    return isColor(m[1] + w) ? m[1] + w : null
  }
  const bgA = /\b([a-z]+|#[0-9a-f]{3,6}) (?:background|backdrop|bg)\b/.exec(plain)
  const bgB = /\b(?:background|backdrop|bg)(?: colou?r)?(?: of| in| is| to|:)? (?:a |an )?([a-z]+|#[0-9a-f]{3,6})\b/.exec(plain)
  const bgM = bgA && isColor(bgA[1]) ? bgA : bgB && isColor(bgB[1]) ? bgB : null
  let bg: string | undefined
  if (bgM) {
    const got = bgM === bgA ? shaded(bgM[1], bgM.index) : bgM[1]
    if (!got) return null
    bg = got
  }
  // The text colour: a colour word that is not the background's and not the
  // effect's own name ("gold effect").
  const found: string[] = []
  for (const m of plain.matchAll(/#[0-9a-f]{3,6}\b|\b[a-z]+\b/g)) {
    const w = m[0]
    if (bgM && m.index! >= bgM.index && m.index! < bgM.index + bgM[0].length) continue
    if (w === effect && /^ effect\b/.test(plain.slice(m.index! + w.length))) continue
    if (!isColor(w)) continue
    const got = shaded(w, m.index!)
    if (!got) return null
    found.push(got)
  }
  if (new Set(found).size > 1) return null
  return { text: found[0], bg }
}

type Built = BuiltCommand & { pattern: string }

function builtHighlight(question: string): Built | null {
  const plain = outside(question)
  if (!/\bhighlight\w*\b/.test(plain) || BEYOND.test(plain) || BEYOND_HIGHLIGHT.test(plain)) return null
  const found = quotes(question)
  if (found.length !== 1) return null
  const pattern = found[0].trim()
  if (!pattern) return null
  const effect = effectAsked(plain)
  if (effect === 'unclear') return null
  const colors = colorsAsked(plain, effect)
  if (!colors) return null
  const { text, bg } = colors
  const regex = /\bregex\b|\bregular expression\b/.test(plain)
  const line = /\b(?:whole|entire|full) line\b|\bline[- ]scope\b|\b(?:colou?rs?|highlights?) the line\b/.test(plain)
  const bold = /\bbold\b/.test(plain)
  const cased = CASED.test(plain)
  if (regex) { try { new RegExp(pattern) } catch { return null } }
  const command = ['/highlight add', q(pattern), text, bg && `bg=${bg}`, regex && 'mode=regex', line && 'scope=line', cased && 'case=on', effect && `effect=${effect}`, bold && 'bold']
    .filter(Boolean).join(' ')
  const look = [
    text ? `${text} text` : 'gold text (the default colour)',
    bg && `a ${bg} background`,
    bold && 'bold',
    effect && `the ${effect} effect`,
  ].filter(Boolean) as string[]
  const says = `It makes a highlight for ${q(pattern)}${regex ? ', read as a regex' : ''}${cased ? ', matching capitals exactly' : ''}: ${look.join(', ')}${line ? ', on the whole line' : ''}. `
    + 'The button puts the command in your command bar; press Enter to make it.'
  return { command, pattern, noun: 'highlight', says, label: `Highlight ${short(pattern)}`, hint: 'Puts this command in the command bar. Press Enter to make the highlight.' }
}

function builtMute(question: string): Built | null {
  const plain = outside(question)
  if (/\bhighlight|\btrigger/.test(plain) || BEYOND.test(plain) || NOT_TEXT.test(plain)) return null
  // "Mute" and "gag" mean this; "hide" only when it is text being hidden.
  if (!/\b(?:mute|mutes|muting|gag|gags|gagging)\b/.test(plain) && !(/\b(?:hide|hides|hiding)\b/.test(plain) && /\b(?:lines?|text|messages?|spam|words?)\b/.test(plain))) return null
  const found = quotes(question)
  if (found.length !== 1) return null
  const pattern = found[0].trim()
  if (!pattern) return null
  const regex = /\bregex\b|\bregular expression\b/.test(plain)
  const match = /\b(?:just|only) (?:the|that|those) (?:words?|text|part|match)\b|\bnot the (?:whole |entire )?line\b/.test(plain)
  const cased = CASED.test(plain)
  if (regex) { try { new RegExp(pattern) } catch { return null } }
  const command = ['/mute add', q(pattern), regex && 'mode=regex', match && 'scope=match', cased && 'case=on'].filter(Boolean).join(' ')
  const says = `It makes a mute: ${match ? `the text ${q(pattern)} is taken out of any line that has it` : `any line with ${q(pattern)} is hidden`}${regex ? ' (read as a regex)' : ''}${cased ? ', matching capitals exactly' : ''}. `
    + 'The line is still written to your session log. The button puts the command in your command bar; press Enter to make it.'
  return { command, pattern, noun: 'mute', says, label: `Mute ${short(pattern)}`, hint: 'Puts this command in the command bar. Press Enter to make the mute.' }
}

/** The texts the character's rules already match, by kind (lower case). */
export interface ExistingRules { highlight?: string[]; mute?: string[]; trigger?: string[] }

/**
 * The whole command for a rule the question asks to be made, or null when the
 * question isn't that, doesn't name everything the command needs, asks for
 * something the command can't say. When the character already has a rule for
 * that text the command is still built, and the answer says so and offers the
 * editor for the one that exists: a second rule must never be a surprise.
 */
export function buildCommand(question: string, existing: ExistingRules = {}): BuiltCommand | null {
  if (question.length > 400) return null
  const plain = outside(question)
  if (!MAKE.test(plain) || NOT_MAKING.test(plain)) return null
  const trig = BEYOND.test(plain) ? null : builtTrigger(question)
  const made: Built | null = trig ?? builtHighlight(question) ?? builtMute(question)
  if (!made) return null
  const { pattern, ...rest } = made
  const has = (existing[rest.noun as keyof ExistingRules] ?? []).includes(pattern.toLowerCase())
  const built: BuiltCommand = has
    ? { ...rest, edit: `/${rest.noun} edit ${q(pattern)}`, says: `You already have a ${rest.noun} for ${q(pattern)}. This command makes a second one; to change the one you have, open it in its editor with the other button. ${rest.says}` }
    : rest
  // The real parser has the last word: it must accept the command, and read
  // the text back exactly as the player wrote it (a text ending in a
  // backslash would swallow the closing quote).
  const parsed = parseSlash(built.command)
  if (parsed.error || parsed.parsed?.args[0] !== pattern) return null
  // "Can a trigger write … to a file?" is a yes-or-no question first.
  return /^\W*(?:can|could|is it possible|does|will)\b/i.test(question) && !/^\W*(?:can|could) you\b/i.test(question) ? { ...built, says: `Yes. ${built.says}` } : built
}

/** A built command as the answer's text. */
export function builtAnswer(built: BuiltCommand): string {
  return `\`${built.command}\`\n\n${built.says}`
}
