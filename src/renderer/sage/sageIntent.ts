// Sage's question sorter — what a question is ABOUT, decided before anything is gathered (v2.0.0, DESIGN §10.7; pure, harnessed).
//
// Every source used to decide for itself, from its own keyword list, whether a
// question was its business. Measured on 32 ordinary questions (2026-12-26,
// tmp-sage/catalog.ts), that sent the wrong things:
//   - guide sections rode on 20 of 22 questions that were not about the client,
//     and in 14 every section was off topic ("What circle am I?" got Contacts);
//   - Lich was asked (a quiet exec) on 4 of 10 questions about the client, on
//     the words "where", "who" and "spell";
//   - a screen of combat text went with "What am I holding?".
//
// So the question is sorted ONCE, here, and the sources read the answer:
//   client  about Lichborne itself: how to do or set something, what a window is.
//           Gets the guide and the player's rules. Lich and the map are not asked.
//   self    about the character: its sheet, its condition, what it carries.
//   moment  about what is happening: who is here, what was said, what attacked,
//           what the character is doing. Gets the recent game text.
//   world   about a place or a thing to find.
//   chat    small talk. Gets nothing.
// A question that is none of these ("is Binu okay?") is treated as about the
// game: the state lines, a little recent text, and the guide only when a
// section's own TITLE shares a word with the question.
//
// Rules, not a model: it runs before every question, costs microseconds, and a
// wrong call can be read off the harness (tmp-rules-harness, "sage intent").
// A model sorting step would cost a second call on a local model.
import { detailTopics, wantsActivity } from './sageContext'
import { wantsRules } from './sageRules'
import { wantsWorld } from './sageWorld'
import { searchHelp, helpCovers, helpTerms, type HelpHit, type HelpIndex } from './sageRetrieval'
import { followUpGather } from './sageVerify'

export interface SageIntent {
  client: boolean
  self: boolean
  moment: boolean
  world: boolean
  chat: boolean
}

// Words that only ever mean a part of Lichborne.
const CLIENT_STRONG = new RegExp('\\b(?:' + [
  'lichborne', 'sage', 'highlight\\w*', 'triggers?', 'macros?', 'alias(?:es)?', 'mut(?:e|es|ed|ing)', 'gag(?:s|ged|ging)?',
  'substitut\\w*', 'themes?', 'fonts?', 'settings?', 'panels?', 'layouts?', 'toolbar', 'timestamps?', 'session logs?',
  'launcher', 'overview', 'ollama', 'claude', 'catch ?me ?up', 'catchup', 'spell monitor', 'injur(?:y|ies) doll', 'the doll', 'doll (?:window|experience|panel|tab)',
  'tableau', 'dashboard', 'hot ?keys?', 'key ?bind\\w*', 'shortcuts?', 'slash commands?', 'toasts?', 'notifications?',
  'zoom', 'link safety', 'quick send', 'simucoins?', 'vitals bar', 'command bar', 'icon bar', 'app bar', 'analytics',
  'lich setup', 'room window', 'windowed', 'static panels?', 'floating windows?', 'text size', 'ai', 'local model',
  'rich stream', 'legacy stream', 'auto.?update\\w*', 'room notes?', 'group modes?', 'rule groups?', 'colou?r picker',
  'text styles?', 'experiences',
].join('|') + ')\\b', 'i')
// "Make the text bigger", "what I missed while I was away": a client question
// that names no part of the client. Also here: words that are a client thing
// only in a certain phrase, and a game thing otherwise. "Search the scrollback"
// is Lichborne; "search for traps", "buy a scroll", "the key for this door",
// "transfer coins" and "the command to hide" are the game (an independent
// review, 2026-12-27: each of those was sorted as a client question and got
// no game facts and no wiki button).
const CLIENT_PHRASE = new RegExp([
  String.raw`\b(?:text|letters|print|writing)\b.{0,24}\b(?:bigger|larger|smaller|size)\b`,
  String.raw`\b(?:bigger|larger|smaller)\b.{0,24}\b(?:text|letters|print|writing)\b`,
  String.raw`\bwhat (?:did )?i miss(?:ed)?\b`,
  String.raw`\bwhile i was (?:away|afk|gone|out)\b`,
  String.raw`\bscroll ?(?:back|bar|lock)\b|\bscroll(?:ing)? (?:up|down|back|to the (?:top|bottom|end))\b`,
  String.raw`\b(?:search|find)\w* (?:in |through |for (?:text|a word|words|a line) in )?(?:the |my )?(?:scroll ?back|logs?|session logs?|game text|game window|text|history|output)\b`,
  String.raw`\b(?:copy|select)\w* (?:the |some |my |game )?(?:text|lines?)\b|\bcopy and paste\b|\bpaste\b`,
  String.raw`\b(?:transfer|move|copy)\w* (?:my |the |all (?:my |the )?)?(?:settings|setup|profile|highlights?|rules|layout|macros?|triggers?|automations?)\b|\bprofile transfer\b`,
  String.raw`\b(?:all|which|what|list (?:of )?|available) (?:the |of the |lichborne |client )?commands\b|\bcommands (?:are there|exist|does (?:it|lichborne) have|can i (?:use|type))\b`,
  String.raw`\bkeys?\b.{0,30}\b(?:bound|bind|binds|mapped|assigned)\b|\b(?:bind|rebind|assign|remap)\w* .{0,20}\bkeys?\b|\bkeys? (?:do|should|can) i press\b|\bpress\w* (?:a |the |which |what )?keys?\b`,
].join('|'), 'i')
// Words the game uses too. They make a client question only with how-to wording.
const CLIENT_WEAK = /\b(?:maps?|moons|contacts?|logs?|logging|accounts?|passwords?|log ?in|logged in|connect\w*|reconnect\w*|disconnect\w*|characters?|colou?rs?|sounds?|roundtime|queue|updat\w*|versions?|wiki|lich|scripts?|windows?|tabs?|options?|profiles?|import\w*|export\w*|backups?|teams?|models?|compass|templates?|vitals|streams?|install\w*|buttons?|menus?|numpad|experience (?:window|panel|bar)|exp (?:window|panel))\b/i
// The wording of "how do I do this in the client" or "what is this thing".
const HOWTO = /^\W*(?:and |so |ok |okay |but )?(?:how (?:do|can|could|would|should) (?:i|you|we)\b|how to\b|can i\b|could i\b|is there (?:a way|an? [\w ]{1,30} (?:to|for|that))\b|is it possible\b|where (?:do|can|would) i\b|where(?:'s| is| are) the\b|what does (?:the|this|that)\b|what do the\b|what(?:'s| is| are) the\b|why (?:is|isn'?t|are|aren'?t|does|doesn'?t|do|don'?t|won'?t|can'?t|did|didn'?t) (?:my|the|it|this)\b|can you (?:show|tell) me how\b)/i

// What is happening, was said or was done: answered from the game text.
const MOMENT = /\b(?:happen(?:ed|ing|s)?|going on|around me|nearby|dead|who(?:'s| is| was| are| else is) (?:here|that|this|he|she|they|in (?:the|this|my) room|with me)|what (?:just|did (?:he|she|they|it|i|you|\w+ (?:say|do|want|mean)))|why (?:did|am|was|can'?t|couldn'?t|won'?t) i|sa(?:y|ys|id|ying)|told me|whisper(?:ed|ing|s)?|talking|attack(?:ed|ing|s)?|kill(?:ed|ing|s)?|died?|dying|stuck|lost|fighting|hit(?:ting)? me|chasing|following me)\b/i
// The character's own condition or sheet, in the first person.
const STATE = /\b(?:am i|what am i|where am i|do i (?:have|know|need)|have i|did i|i(?:'m| am) |can i (?:cast|use|wear|afford|hunt|train)|how (?:many|much|long|far) .{0,48}\b(?:do i|have i|i have|am i|i(?:'ve| have) )|my (?:hands?|health|mana|stamina|spirit|concentration|fatigue|spells?|wounds?|injur\w+|scars?|roundtime|room|stance|ranks?|skills?|circle|stats?|strength|reflex|agility|charisma|discipline|wisdom|intelligence|mind|exp(?:erience)?|tdps?|favors?|bank|money|coins?|gear|armou?r|weapons?|group|balance|position|encumbrance|burden|guild|race|age))\b/i
// The sheet, skills, magic and money: what Lich's DRInfomon holds.
const SHEET = /\b(?:skills?|ranks?|mind ?lock\w*|mindstates?|tdps?|circle|strength|reflex|agility|charisma|discipline|wisdom|intelligence|favors?|encumb\w*|burden\w*|rested|rexp|bank\w*|money|coins?|wealth|plat\w*|kronars?|lirums?|dokoras?)\b/i

// Words that ask about the place itself: the room lines answer these.
const PLACE = /\b(?:rooms?|here|place|area|where|look\w*|see|describe|description|around|exits?|paths?|outside|inside|indoors?|outdoors?|town|city|surround\w*|this (?:is|place))\b/i

const CHAT = new Set(('thanks thank thx ty hello hey hi yo yes yeah yep nope no okay ok cool nice great good awesome perfect sure sorry bye '
  + 'lol haha wow neat sweet got it understood you that this so much very well done cheers alright fine').split(' '))

/** Is this only small talk ("thanks", "ok cool")? */
export function isSmallTalk(question: string): boolean {
  const words = question.toLowerCase().match(/[a-z']+/g) ?? []
  return words.length > 0 && words.length <= 5 && words.every(w => CHAT.has(w))
}

/**
 * What a question is about. Pass the text sources are gathered with (the
 * question, or for a follow-up the question plus the one it leans on).
 */
export function sageIntent(question: string): SageIntent {
  const raw = question.trim()
  if (!raw) return { client: false, self: false, moment: false, world: false, chat: true }
  if (isSmallTalk(raw)) return { client: false, self: false, moment: false, world: false, chat: true }
  // "What triggers the trap": the verb, not a Lichborne trigger. Followed by
  // what it sets off, it is taken out before the client words are looked for
  // ("what triggers do I have" keeps its noun).
  const q = raw.replace(/\btriggers(?= (?:the|an?|it|this|that|them|him|her)\b)/gi, 'sets off')
  const client = CLIENT_STRONG.test(q) || CLIENT_PHRASE.test(q) || wantsRules(q) || (HOWTO.test(q) && CLIENT_WEAK.test(q))
  if (client) return { client: true, self: false, moment: false, world: false, chat: false }
  return {
    client: false,
    self: STATE.test(q) || SHEET.test(q) || PLACE.test(q) || detailTopics(q).length > 0,
    // "What is Sekmeht doing?" has none of MOMENT's words, and was sorted as
    // nothing: the posture line led and Sage answered "Sekmeht is sitting"
    // while a script opened boxes (2026-12-27).
    moment: MOMENT.test(q) || wantsActivity(q),
    world: wantsWorld(q),
    chat: false,
  }
}

/**
 * Is this a REQUEST for a recap ("catch me up", "what did I miss")? That is
 * Catch Me Up's job: its own command, reading the session log. Sage has no
 * log in front of it, and a 4B model asked this in free chat made a recap up
 * out of an earlier answer in the conversation (Sekmeht, 2026-12-27: it had
 * suggested hunting Telga oreks, then "summarized" a fight with one). So the
 * request is answered without a model, with the command on buttons.
 * A question ABOUT the feature ("how does Catch Me Up work") is not this.
 */
export function wantsCatchup(question: string): boolean {
  const q = question.toLowerCase()
  if (/\b(?:how (?:do|does|can|could|would|to)|what (?:does|is) (?:the )?catch ?me ?up|why|settings?|turn (?:on|off))\b/.test(q)) return false
  return /\bcatch me up\b|\bwhat (?:(?:did|have) i|i(?:'ve| have)?) miss(?:ed)?\b|\bwhat happened while i was (?:away|afk|gone|out)\b|\b(?:recap|summari[sz]e|summary of) (?:of )?(?:what happened|what i missed|my session|the session|the last \d|today)\b/.test(q)
}

// What Lichborne never holds: what a thing in the game IS or DOES. Asked about
// "this", "that" or "it", the question is about something on screen, and the
// game text may answer it.
const POINTING = String.raw`(?!(?:this|that|these|those|it|he|she|they|i|you|we|me|us|my|your|our|here|there)\b)`
const LORE = new RegExp([
  String.raw`\b(?:weak(?:ness(?:es)?)?|vulnerab\w+|resistan\w+|resists?|immun\w+) (?:to|against)\b|\bwhat (?:is|are) [^?.!]{0,40}\b(?:weak|vulnerable|resistant|immune)\b`,
  String.raw`\bwhat (?:does|do|did) (?:the |an? |my )?${POINTING}[\w' -]{2,40}? (?:do|drop|drops|mean|give|teach|cost)\b`,
  String.raw`\bhow (?:does|do) (?:the |an? |my )?${POINTING}[\w' -]{2,40}? work\b`,
  String.raw`\bwhat(?:'s| is) an? ${POINTING}[\w' -]{2,40}?\?*$`,
  String.raw`\btell me about (?:the |an? )?${POINTING}`,
].join('|'), 'i')

/**
 * Is this a question about game lore: what a creature is weak to, what a spell
 * or ability does, what a thing is? Lichborne holds none of that, and a small
 * model handed the room and the spell list invents it ("the lava drake is weak
 * to flame", gemma3:4b, 2026-12-28). Only for a question the sorter could not
 * place: one about the character, the moment, a place or Lichborne has data.
 */
export function wantsLore(question: string, intent: SageIntent): boolean {
  return intentUnknown(intent) && LORE.test(question.trim())
}

/** None of the kinds: a question about the game that names nothing we sort by. */
export function intentUnknown(i: SageIntent): boolean {
  return !i.client && !i.self && !i.moment && !i.world && !i.chat
}

const CHAT_ONLY: SageIntent = { client: false, self: false, moment: false, world: false, chat: true }

/**
 * Sorts a question that may lean on the one before it, and gives the text to
 * gather with. `previous` is what the last question was gathered with.
 *
 * The question's OWN words decide what it is about whenever they say. Only a
 * question that says nothing by itself ("and Evasion?", "how do I get there?")
 * is sorted by the pair. Sorting the pair every time went wrong both ways
 * (an independent review, 2026-12-27): "thanks" after a skills question was
 * read as a skills question, so Lich was queried and a full prompt built for
 * small talk; and "who is that?" after a how-to was read as a how-to, so it
 * got the guide and none of the game text it was about.
 *
 * The earlier question's words stay in the gathering text only when both are
 * on the same side (both about Lichborne, or both about the game): "where is
 * the nearest one?" still needs "bank" from the question before it, while
 * "my ranks?" after a how-to needs nothing from it.
 */
export function sageSort(question: string, previous: string | undefined): { gather: string; intent: SageIntent } {
  const q = question.trim()
  if (isSmallTalk(q)) return { gather: q, intent: CHAT_ONLY }
  const fused = followUpGather(q, previous)
  const own = sageIntent(q)
  if (fused === q) return { gather: q, intent: own }
  if (intentUnknown(own)) return { gather: fused, intent: sageIntent(fused) }
  const before = sageIntent(previous!)
  const sameSide = !before.chat && own.client === before.client
  return { gather: sameSide ? fused : q, intent: own }
}

const partless = (path: string) => path.replace(/ \(part \d+ of \d+\)$/, '')

/**
 * The best hit's PARENT section rides along when the hit is a sub-section:
 * "Injuries Doll" says what the doll shows, and how any Experience is opened
 * is said once, under "Lichborne Experiences" above it. Without the parent a
 * 12B model answered "how do I open the Injuries Doll" with a description of
 * it (measured 2026-12-26). It takes the last place, never a fifth.
 */
function withParent(index: HelpIndex, found: HelpHit[]): HelpHit[] {
  const top = found[0].doc
  if (top.kind !== 'guide') return found
  const path = partless(top.path)
  const cut = path.lastIndexOf(' › ')
  if (cut < 0) return found
  const parentPath = path.slice(0, cut)
  if (found.some(h => partless(h.doc.path) === parentPath)) return found
  const parent = index.docs.find(d => d.kind === 'guide' && partless(d.path) === parentPath)
  if (!parent || parent.text.trim().length < 80) return found
  return [...found.slice(0, 3), { doc: parent, score: 0 }]
}

/**
 * The guide sections and slash commands to send with a question.
 *   client   whatever the search finds, when one of its hits plausibly covers
 *            the question or has a title that shares a word with it (that hit
 *            goes first), plus the slash command the question names. Judging
 *            by the best hit alone made the answer depend on the guide's
 *            wording: twice on 2026-12-27 a new sentence in the Sage section
 *            put it first for "How do I highlight the words lava drake in
 *            red?", and the /highlight reference was dropped;
 *   unknown  at most two, and only when the question NAMES the best hit's
 *            section: every word of its title is in the question. "What does
 *            the Famine spell do" holds "spell" and is not about the Spell
 *            Monitor;
 *   others   none: the answer is in the game, and a stray section is what made
 *            Sage answer "what wounds do I have" from the Injuries Doll's
 *            description (2026-12-25).
 */
export function sageHits(index: HelpIndex, gather: string, intent: SageIntent): HelpHit[] {
  if (intent.chat || intent.self || intent.moment || intent.world) return []
  const found = searchHelp(index, gather)
  if (!found.length) return []
  const asked = new Set(helpTerms(gather))
  const title = helpTerms(found[0].doc.title)
  if (intent.client) {
    const fits = (h: HelpHit) => helpCovers(index, gather, h) || helpTerms(h.doc.title).some(t => asked.has(t))
    const best = found.find(fits)
    if (!best) return []
    const hits = withParent(index, [best, ...found.filter(h => h !== best)])
    // The command the question names by its own word ("highlight", "trigger"),
    // when the search didn't bring it: it takes the last place, never a sixth.
    const named = index.docs.filter(d => d.kind === 'command' && !hits.some(h => h.doc.title === d.title)
      && helpTerms(d.title).length > 0 && helpTerms(d.title).every(t => asked.has(t))).slice(0, 1)
    for (const doc of named) { if (hits.length >= 5) hits.pop(); hits.push({ doc, score: 0 }) }
    return hits
  }
  return title.length > 0 && title.every(t => asked.has(t)) ? found.slice(0, 2) : []
}

/**
 * Is this a question Lichborne's own data is the answer to, so the wiki has
 * nothing to add? `empty` is the sources that applied and found nothing: a
 * place the map data doesn't have is a miss, whatever else the question is.
 */
export function sageAnsweredHere(intent: SageIntent, empty: readonly string[] = []): boolean {
  if (intent.moment || intent.client || intent.chat) return true
  return intent.self && !empty.includes('world')
}

/** How much of the recent game text a question carries (0 = none). */
export function recentBudget(intent: SageIntent): number {
  if (intent.chat || intent.client) return 0
  if (intent.moment) return 3000        // about a screen and a half
  if (intent.self || intent.world) return 0
  return 1500                           // a game question we couldn't sort: the last few lines may be what "this" is
}

/** Should the room's description go in? For the place and the moment only. */
export function wantsRoomDescription(question: string, intent: SageIntent): boolean {
  if (intent.chat || intent.client) return false
  return intent.moment || intent.world || PLACE.test(question) || intentUnknown(intent)
}
