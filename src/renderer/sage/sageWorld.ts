// Sage's world pack — what is where in Elanthia, from the map data on this computer (v2.0.0, DESIGN §10; pure, harnessed).
//
// The same atlas the Graph map's Find box searches (graphAtlas.ts): Lich's map
// plus dr-scripts' data files — shops and what they sell, town services,
// hunting grounds, forage, crafting, places to climb and swim. Sage searches it
// with the words of the question and hands the model the matches, each with a
// real room and its Lich room number, so "where can I buy a backpack" is
// answered from data instead of from the model's memory of the game.
//
// Rules carried over from the Graph map:
//   - Lich's route times RANK the matches (nearest first) and are never shown:
//     the seconds mislead (v1.1.0).
//   - Nothing here walks anyone anywhere. A room number is given so the player
//     can use `;go2` themselves.
// DragonRealms only for now: there is no such data for GemStone IV.
import { searchAtlas, travelTimes, thingKey, CATEGORY_LABEL, type Atlas, type Thing } from '../graphAtlas'
import type { LichRoom } from '../components/panels/mapTypes'

// Words that say the question is about a place or a thing to find in the world.
// "mine" counts only as a place ("the nearest mine"): "who else of mine is logged in"
// got Walk buttons to two mines (measured 2026-12-26).
const WORLD = /\b(where|nearest|closest|near(?:by)?|buy|sells?|sold|shops?|stores?|find|get to|go to|way to|route|bank|forag\w*|hunt\w*|train\w*|climb\w*|swim\w*|craft\w*|forge|mines|mining|(?:an?|the|nearest|closest|which|what|any) mine|lumber\w*|shrine|altar|vault|healer|empath|repair\w*|guild(?:hall)?|town|city|inn|tavern|stable|ferry|dock|gate)\b/i

// "Am I too strong for lava drakes?": no place word and no "hunt", and still a
// question the hunting list answers once the character's ranks are beside it.
const HUNT_FIT = /\b(?:too (?:strong|weak|high|low|tough|hard|easy|dangerous)|strong enough|ready (?:for|to (?:hunt|fight|take))|(?:handle|take on|survive|outgrown?|out ?level\w*)\b|(?:still|even) (?:learn|teach)\w*)/i

// A place word that is the character's OWN, not somewhere to find: "what
// guild am I", "how much is in my bank", "am I an empath". Sekmeht,
// 2026-12-27: "What circle and guild am I?" brought the Barbarian guild
// leaders' rooms from the map data, and the model answered "Your guild is the
// Boar Clan (Stumara), Crossing (Agonar), and Ratha". These are taken out
// before the place words are looked for, so "where is my bank" (it still has
// "where") stays a place question and "how much is in my bank" does not.
const OWN_NOUN = String.raw`(?:guild|town|city|bank|vault|healer|empath)`
const OWNED = new RegExp([
  String.raw`\bmy ${OWN_NOUN}\b(?! ?(?:hall|leader|master))`,
  String.raw`\b(?:what|which)\b[^?.!]{0,30}?\b${OWN_NOUN}\b[^?.!]{0,24}?\b(?:am i|i am|i'm|do i|i belong|is mine)\b`,
  String.raw`\b(?:am i|i am|i'm)\b[^?.!]{0,16}?\b${OWN_NOUN}\b`,
  // "How much money do I have in the bank?" asks for a balance, not for a bank.
  String.raw`\bhow much\b[^?.!]{0,40}?\b(?:do i have|have i got|i have|i've got|is)\b[^?.!]{0,20}?\b(?:in|at) (?:the |my )?banks?\b`,
].join('|'), 'gi')

/** Is this a question about a place or a thing to find? (Also what sageIntent
 *  sorts by, so it stays the place words alone: a fit question is asked for
 *  through wantsHuntRanks, without being sorted as a question about places.) */
export function wantsWorld(question: string): boolean {
  return WORLD.test(question.replace(OWNED, ' '))
}

/** Would the character's weapon and defence ranks help answer this? A question
 *  about hunting, or about whether the character is a match for something. */
export function wantsHuntRanks(question: string): boolean {
  return /\bhunt/i.test(question) || HUNT_FIT.test(question)
}

const SKIP = new Set(('where is are the a an can i do to find buy get nearest closest near nearby me sell sells selling sold who what which '
  + 'shop shops store stores for of in at on there any some my place places go how far from here best good should could would '
  + 'want need and or with way route does it this that have has around town city walk travel please tell show you your').split(' '))

/** "my guild leader", "my guildmaster", "my guild's hall": the character's OWN guild is meant. */
export function asksOwnGuildLeader(question: string): boolean {
  return /\bmy (?:own )?(?:guild(?:'s)?[ -]?(?:leaders?|masters?|halls?|house)|guild ?masters?|guild ?leaders?)\b/i.test(question)
}

/** The phrases to try against the atlas, most specific first. */
export function worldQueries(question: string): string[] {
  const words = (question.toLowerCase().match(/[a-z']+/g) ?? [])
    .map(w => w.replace(/'s$/, '').replace(/'/g, ''))
    .filter(w => w.length >= 3 && !SKIP.has(w))
  const out: string[] = []
  const add = (q: string) => { if (q && !out.includes(q)) out.push(q) }
  if (words.length > 1 && words.length <= 4) add(words.join(' '))
  for (let i = 0; i + 1 < words.length; i++) add(`${words[i]} ${words[i + 1]}`)
  for (const w of words) {
    add(w)
    // "backpacks" → "backpack": the data names things in the singular.
    if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1))
  }
  return out.slice(0, 12)
}

// ── "Where is my guild leader?" ──────────────────────────────────────────────
// Looked up, not searched for (bug check, 2026-12-28). The word search sent a
// Moon Mage to the Barbarian guild (see worldPack), and with that fixed it
// still sent a Commoner, who has no guild, to the Barbarians ("guild" and
// "leaders" were all that matched) and a Bard in the Crossing to Barder Town
// (a Lich tag that only STARTS with "bard"). dr-scripts files each leader as
// "Guild leaders: <guild>" under its town, so the guild's name is the key.

/** The guild leaders dr-scripts lists for this guild, nearest first, or a
 *  plain statement when the guild is not known or has no leader listed. */
export function guildLeaderPack(atlas: Atlas, db: Map<number, LichRoom>, guild: string | undefined | null, question: string, fromId?: number, lich = true): WorldPack {
  const g = (guild ?? '').trim()
  const none = (text: string): WorldPack => ({ text, found: ['guild leader'], places: [], walks: 0 })
  if (!g || g === 'Unknown') return none('The character\'s guild is not known, so its guild leader cannot be looked up. Typing INFO tells Lichborne the guild.')
  const key = thingKey(`Guild leaders: ${g}`)
  let leaders = atlas.things.filter(t => t.category !== 'tag' && t.category !== 'alias' && thingKey(t.name) === key)
  if (leaders.length === 0) {
    return none(`The map data lists no guild leader for a ${g}${/^commoner$/i.test(g) ? ' (a Commoner has not joined a guild yet)' : ''}. Say so; do not guess it.`)
  }
  // A town named in the question ("my guild leader in Shard"): that town's.
  // Punctuation aside: "in Shard?" names Shard.
  const plain = (x: string) => x.toLowerCase().replace(/[^a-z0-9']+/g, ' ').trim()
  const asked = ` ${plain(question)} `
  const inTown = leaders.filter(t => t.town && asked.includes(` ${plain(t.town)} `))
  if (inTown.length) leaders = inTown
  return worldPack(atlas, db, question, fromId, lich, null, { things: leaders, label: `${g} guild leader` })!
}

// ── "What should I hunt?" ─────────────────────────────────────────────────────
// Sekmeht, 2026-12-27: asked "What should I hunt next?", Sage said it had no
// game information, while dr-scripts' base-hunting.yaml (a rank range per
// hunting ground) and the character's ranks were both within reach. Nothing
// joined them: a question with no number in it fell through to a word search
// for "hunt". The join is made here, in code (a 12B model does not compare
// thirty ranges against a dozen ranks reliably).
//
// WHICH ranks a ground's range is held against is a judgment, not something the
// file states: its header says only "rank range". Here it is the three defences
// and the attack skills the character has ranks in. A defence in range counts
// double when grounds are ordered, since the defences are what every fight
// trains whatever weapon is in hand.

/** A skill and its ranks, from Lich's list or the Experience window. */
export interface HuntSkill { name: string; rank: number }
/** The character's ranks for a hunting question, and where they came from. */
export interface HuntRanks { skills: HuntSkill[]; from: 'lich' | 'exp' }

// Names as Lich's base-skills.yaml spells them.
const DEFENCES = ['Evasion', 'Shield Usage', 'Parry Ability']
const ATTACKS = ['Small Edged', 'Large Edged', 'Twohanded Edged', 'Small Blunt', 'Large Blunt', 'Twohanded Blunt', 'Slings', 'Bow',
  'Crossbow', 'Staves', 'Polearms', 'Light Thrown', 'Heavy Thrown', 'Brawling', 'Targeted Magic']

// A question that asks for a recommendation rather than for a named creature.
const HUNT_ADVICE = new RegExp([
  String.raw`\b(?:what|where|which)\b[^?.!]{0,40}\b(?:should|can|could|would|ought|shall|do|to)\b[^?.!]{0,30}\bhunt`,
  String.raw`\b(?:recommend|suggest|advise|pick|choose)\w*\b[^?.!]{0,40}\bhunt`,
  String.raw`\bhunt\w*\b[^?.!]{0,40}\b(?:for me|for my|at my|with my|next|now)\b`,
  String.raw`\b(?:good|best|better|right|next|new|another)\b[^?.!]{0,24}\b(?:hunting|to hunt)\b`,
].join('|'), 'i')
// Words such a question is made of that name no creature.
// Words that say what KIND of place is asked for, which a Lich tag leaves out
// (the Barbarian guild's tag is "barbarian").
const GENERAL_PLACE = new Set(['guild', 'leader', 'hall', 'master', 'guildleader', 'guildmaster', 'house'])
const HUNT_FILLER = new Set(('hunt hunts hunted hunting hunter next now level levels rank ranks skill skills circle good best better right new '
  + 'another creature creatures critter critters mob mobs monster monsters something anything else try move moving learn learning '
  + 'train training kill fight fighting thing things ground grounds spot spots area areas people players recommend suggest think '
  + 'able strong enough safe safely about currently today then instead').split(' '))

/** Does the question ask what the character should hunt (and give no number)? */
export function wantsHuntAdvice(question: string): boolean {
  return HUNT_ADVICE.test(question) && !/\d/.test(question)
}

/** The creature a hunting question names ("where can I hunt lava drakes"), if the hunting list has it. */
function namesHuntingGround(atlas: Atlas, question: string): boolean {
  const words = (question.toLowerCase().match(/[a-z']+/g) ?? [])
    .map(w => w.replace(/'s$/, '').replace(/'/g, ''))
    .filter(w => w.length >= 4 && !SKIP.has(w) && !HUNT_FILLER.has(w))
  if (words.length === 0) return false
  const stems = words.map(w => w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
  return atlas.things.some(t => t.category === 'hunting' && stems.some(w => thingKey(t.name).split(' ').some(n => n.startsWith(w))))
}

/** The character's combat ranks out of a skill list: defences, and attack skills above 0. */
export function combatRanks(skills: HuntSkill[]): { defences: HuntSkill[]; attacks: HuntSkill[] } {
  const by = new Map(skills.map(s => [s.name.toLowerCase(), s]))
  const pick = (names: string[]) => names.map(n => by.get(n.toLowerCase())).filter((s): s is HuntSkill => !!s && s.rank > 0)
  return { defences: pick(DEFENCES), attacks: pick(ATTACKS).sort((a, b) => b.rank - a.rank) }
}

export interface HuntFit {
  thing: Thing
  lo: number
  hi: number
  /** Combat skills whose ranks the ground's range holds. */
  inRange: string[]
  /** Skills under the range (the creatures are past them). */
  under: string[]
  /** Skills over the range (they no longer learn there). */
  over: string[]
  /** Two for each defence in range, one for each attack skill. */
  score: number
}

/** One hunting ground against the character's combat ranks, or null when the ground has no range. */
export function huntFit(t: Thing, ranks: { defences: HuntSkill[]; attacks: HuntSkill[] }): HuntFit | null {
  const m = t.category === 'hunting' ? /(\d+)\s*-\s*(\d+)/.exec(t.note ?? '') : null
  if (!m) return null
  const lo = Number(m[1]), hi = Number(m[2])
  const fit: HuntFit = { thing: t, lo, hi, inRange: [], under: [], over: [], score: 0 }
  for (const [list, weight] of [[ranks.defences, 2], [ranks.attacks, 1]] as const) {
    for (const s of list) {
      if (s.rank < lo) fit.under.push(s.name)
      else if (s.rank > hi) fit.over.push(s.name)
      else { fit.inRange.push(s.name); fit.score += weight }
    }
  }
  return fit
}

/** Every hunting ground whose range holds at least one of the character's combat ranks, best first. */
export function huntFits(atlas: Atlas, skills: HuntSkill[]): HuntFit[] {
  const ranks = combatRanks(skills)
  const out: HuntFit[] = []
  for (const t of atlas.things) {
    const fit = huntFit(t, ranks)
    if (fit && fit.inRange.length) out.push(fit)
  }
  return out.sort((a, b) => b.score - a.score || thingKey(a.thing.name).localeCompare(thingKey(b.thing.name)))
}

/** "In range: A, B. Past its range, …: C. Under its range: D." */
function fitWords(f: HuntFit): string {
  return [
    `In range: ${f.inRange.length ? some(f.inRange, 6) : 'none'}.`,
    f.over.length ? `Past its range (outgrown, no longer learning there): ${some(f.over)}.` : '',
    f.under.length ? `Under its range (the creatures are beyond that skill): ${some(f.under)}.` : '',
  ].filter(Boolean).join(' ')
}
const ranksLine = (r: { defences: HuntSkill[]; attacks: HuntSkill[] }, from: HuntRanks['from']) => {
  const list = (skills: HuntSkill[]) => skills.map(s => `${s.name} ${s.rank}`).join(', ')
  return `The character's combat ranks (${from === 'lich' ? 'from Lich, read just now' : 'from the Experience window, which has only the skills it is showing'}): `
    + `defences: ${r.defences.length ? list(r.defences) : 'none known'}. Attack skills: ${r.attacks.length ? list(r.attacks) : 'none known'}.`
}

const some = (names: string[], max = 4) => names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`

export interface WorldPack {
  text: string
  /** What was matched, for the sources line ("backpack", "bank"). */
  found: string[]
  /** The best matches with the room to go to for each (the nearest one when
   *  the character's room is known), best first. Sage's "Walk to…" buttons are
   *  made from these, so they never depend on how the model words its answer. */
  places: { name: string; room: number; where: string }[]
  /** How many of `places` get a Walk button: the nearest two for a search,
   *  every ground listed for a hunting answer (Sekmeht, 2026-12-27: "each
   *  critter would have a ;go2 clickable action"). */
  walks: number
}

/**
 * The room to walk to for a hunting ground: the first room dr-scripts lists
 * for it (Sekmeht: "that critter's 1st room"), or the nearest of its rooms
 * when Lich knows no route to the first.
 */
function entryRoom(t: Thing, times: Map<number, number> | null): number {
  if (!times || Number.isFinite(times.get(t.rooms[0]) ?? Infinity)) return t.rooms[0]
  return [...t.rooms].sort((a, b) => (times.get(a) ?? Infinity) - (times.get(b) ?? Infinity))[0]
}

const MAX_THINGS = 10
// How many matches are gathered before they are ranked by distance (only
// MAX_THINGS are listed). Room for one service in every town.
const GATHER_MAX = 80
const ROOMS_EACH = 3

export function roomLine(db: Map<number, LichRoom>, id: number, go = false): string {
  // The walk command is written out whole beside each room, semicolon and all:
  // told only "`;go2 <number>`" once, a small model wrote `go2 4417`.
  const walk = go ? ` (\`;go2 ${id}\`)` : ''
  const r = db.get(id)
  if (!r) return `Lich room ${id}${walk}`
  const title = (r.title?.[0] ?? '').replace(/^\[+|\]+$/g, '')
  return `${title || 'a room'}${r.location ? ` (${r.location})` : ''}, Lich room ${id}${walk}`
}

/**
 * The world pack for a question. `fromId` is the Lich id of the room the
 * character is in, when known: matches are then listed nearest first, and what
 * is in that room is listed too. `lich` is whether the character is connected
 * through Lich: only then is there a `;go2` to suggest.
 */
export function worldPack(atlas: Atlas, db: Map<number, LichRoom>, question: string, fromId?: number, lich = true, hunt?: HuntRanks | null,
  exact?: { things: Thing[]; label: string }): WorldPack | null {
  const things: Thing[] = []
  const found: string[] = []
  const queries = worldQueries(question)
  // `exact`: the things are already known (guildLeaderPack). Nothing is
  // searched for; they are only ranked by distance and listed.
  if (exact) { things.push(...exact.things); found.push(exact.label) }

  // "What should I hunt next?": the grounds whose range holds the character's
  // own combat ranks. Not when the question names a creature the list has
  // ("where can I hunt lava drakes" is a search for that ground).
  const named = exact ? null : namesHuntingGround(atlas, question)
  if (!exact && wantsHuntAdvice(question) && !named) {
    return huntAdvice(atlas, db, fromId, lich, hunt ?? null)
  }
  // A "too strong for…" question with no place word in it is only the map
  // data's to answer when it names a hunting ground.
  const fitOnly = !exact && !WORLD.test(question)
  if (fitOnly && !named) return null
  // The character's ranks, when the question is about hunting and they are known.
  const mine = hunt && wantsHuntRanks(question) ? combatRanks(hunt.skills) : null

  // "What should I hunt at 50 ranks": the hunting grounds whose rank range
  // (from dr-scripts' own notes) holds that number.
  // A circle or level is not a rank ("what should I hunt at circle 30"): a
  // number beside either word is passed over, and the ordinary search runs.
  const ranks = !exact && /\bhunt/i.test(question) ? /(?<!\b(?:circle|level|lvl)\s)\b(\d{1,4})\b(?!(?:st|nd|rd|th)?\s*(?:circle|level))/i.exec(question) : null
  if (ranks) {
    const n = Number(ranks[1])
    for (const t of atlas.things) {
      if (t.category !== 'hunting') continue
      const m = /(\d+)\s*-\s*(\d+)/.exec(t.note ?? '')
      // Not a range a thousand ranks wide (a creature that scales): it holds
      // every number and says nothing.
      if (m && n >= Number(m[1]) && n <= Number(m[2]) && Number(m[2]) - Number(m[1]) < 1000) things.push(t)
    }
    if (things.length) found.push(`hunting at ${n} ranks`)
  }
  // Not beside a number the player gave ("what should I hunt at 50 ranks"):
  // that question is about 50 ranks, whatever the character's own are.
  const known = !ranks && !!mine && mine.defences.length + mine.attacks.length > 0

  // With a creature named, the bare word "hunt" is not searched for: it found
  // the Hunting Preserve's lumber rooms for "where can I hunt lava drakes".
  const filler = (q: string) => q.split(' ').every(w => HUNT_FILLER.has(w))
  const searched = !exact && !(ranks && things.length)
  for (const q of !searched ? [] : queries.filter(q => !named || !filler(q))) {
    // A Lich tag is kept only when no data-file entry of the same name
    // matched: tags are kept up for travel and are out of date for the rest.
    const wide = searchAtlas(atlas, q, 400).filter(t => t.category !== 'alias' && (!fitOnly || t.category === 'hunting'))
    const all = wide.slice(0, 12)
    const named = new Set(all.filter(t => t.category !== 'tag').map(t => thingKey(t.name)))
    const top = all.filter(t => t.category !== 'tag' || !named.has(thingKey(t.name))).slice(0, 6)
    if (top.length === 0) continue
    // The same service in EVERY town. dr-scripts files one entry per town
    // ("Guild leaders: Barbarian" under Crossing, Shard, Ratha…), equal
    // matches come out in the alphabet's order of towns, and the best six were
    // all that went on to be measured: the nearest town could be cut before
    // any distance was looked at. Only names already among the best six are
    // widened, so a weaker match never gets in this way.
    const topNames = new Set(top.filter(t => t.category !== 'tag').map(t => thingKey(t.name)))
    const hits = [...top, ...wide.filter(t => t.category !== 'tag' && topNames.has(thingKey(t.name)) && !top.includes(t))]
    let added = 0
    for (const t of hits) {
      if (things.length >= GATHER_MAX) break
      if (things.some(x => x.id === t.id)) continue
      things.push(t)
      added++
    }
    if (added) found.push(q)
    if (things.length >= GATHER_MAX) break
  }
  // Drop what matches LESS of the question than something else found.
  // Sekmeht, 2026-12-28: a Moon Mage asking "Where is my guild leader?" was
  // sent to the Barbarian guild. The question is searched whole and in parts;
  // "guild leaders moon mage" found the Moon Mage leaders, and its part "guild
  // leaders" then added the first six guild leaders in the alphabet (all
  // Barbarian), one of them nearer. Measured on the real map, the same thing
  // sent "where is the Moon Mage guild" to the Barbarians, "the Crossing bank"
  // (asked in Shard) to Shard's bank, and "where can I hunt lava drakes" to a
  // shop selling caLAVArite runestones.
  // Each thing is held to the question's words it names (in its name, town or
  // kind). One that names only some of the words another names is dropped;
  // two that name different words both stay ("repair" and "armor"). A Lich tag
  // is counted as naming the words that only say what kind of place is wanted
  // (guild, leader, hall), because a tag leaves them out: the Barbarian
  // guild's tag is "barbarian", and it is often the nearest hall.
  if (searched && things.length > 1) {
    const single = (w: string) => w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w
    const words = [...new Set(queries.filter(q => !q.includes(' ')).map(single))]
    const names = new Map(things.map(t => {
      const hay = `${thingKey(t.name)} ${thingKey(t.town ?? '')} ${CATEGORY_LABEL[t.category].toLowerCase()}`
      return [t.id, new Set(words.filter(w => hay.includes(w) || (t.category === 'tag' && GENERAL_PLACE.has(w))))] as const
    }))
    const less = (x: Set<string>, y: Set<string>) => x.size < y.size && [...x].every(w => y.has(w))
    const kept = things.filter(t => !things.some(u => less(names.get(t.id)!, names.get(u.id)!)))
    if (kept.length) things.splice(0, things.length, ...kept)
  }

  // What is in the character's own room. Forage is most of everything, so it
  // is listed only when the question is about foraging.
  const forage = /\bforag/i.test(question)
  const here = fromId !== undefined
    ? (atlas.inRoom.get(fromId) ?? []).filter(t => t.category !== 'tag' && t.category !== 'alias' && (forage || t.category !== 'forage'))
    : []

  // One search outward from the character's room ranks every match.
  const times = fromId !== undefined && db.has(fromId) && things.length ? travelTimes(db, fromId, { scriptedCost: 30 }).seconds : null
  const nearest = (t: Thing): number[] => {
    if (!times) return t.rooms.slice(0, ROOMS_EACH)
    return [...t.rooms].sort((a, b) => (times.get(a) ?? Infinity) - (times.get(b) ?? Infinity)).slice(0, ROOMS_EACH)
  }
  const dist = (t: Thing) => times ? Math.min(...t.rooms.map(r => times.get(r) ?? Infinity)) : 0
  // "What should I hunt at 400 ranks": a short list, each ground with the one
  // room to walk to. Handed ten, a 12B model listed ten names and no command.
  const huntList = !!ranks && things.length > 0
  // Each room is listed once. dr-scripts files one guild leader under two
  // towns, and a Lich tag repeats the same hall: from Riverhaven the list for
  // "where is the Barbarian guild" named room 7892 three times.
  const shown = new Set<number>()
  const sameSpot = new Set<string>()
  const listed: { t: Thing; rooms: number[] }[] = []
  for (const t of times ? [...things].sort((a, b) => dist(a) - dist(b)) : things) {
    if (listed.length >= (huntList ? HUNT_LISTED : MAX_THINGS)) break
    let rooms = t.category === 'hunting' ? [entryRoom(t, times)] : nearest(t)
    if (t.category === 'tag') {
      rooms = (times ? [...t.rooms].sort((a, b) => (times.get(a) ?? Infinity) - (times.get(b) ?? Infinity)) : t.rooms).filter(r => !shown.has(r)).slice(0, ROOMS_EACH)
      if (rooms.length === 0) continue
    }
    const spot = `${thingKey(t.name)}|${rooms[0]}`
    if (sameSpot.has(spot)) continue
    sameSpot.add(spot)
    for (const r of rooms) shown.add(r)
    listed.push({ t, rooms })
  }
  const ordered = listed.map(l => l.t)

  const out: string[] = []
  if (fromId !== undefined && db.has(fromId)) out.push(`The character is in: ${roomLine(db, fromId)}.`)
  if (here.length) out.push(`In this room: ${here.slice(0, 12).map(t => `${t.name} (${CATEGORY_LABEL[t.category]})`).join(', ')}.`)
  if (known && ordered.some(t => huntFit(t, mine!))) out.push(ranksLine(mine!, hunt!.from))
  if (ordered.length) {
    out.push(times
      ? 'Matches from the map data, NEAREST FIRST (how near is by Lich\'s own routes; give no travel times):'
      : 'Matches from the map data (in no order: the character\'s room is not known on the map):')
    // The nearest, said outright: handed a list in order, a model lists it
    // back without saying which one is close.
    if (times && Number.isFinite(dist(ordered[0]))) {
      out.push(`The nearest to the character is ${ordered[0].name}: ${roomLine(db, listed[0].rooms[0], lich)}. Start the answer with this one${lich ? ` and its walk command \`;go2 ${listed[0].rooms[0]}\`` : ''}, and say it is the nearest.`)
    }
    for (const { t, rooms } of listed) {
      const unreachable = times && !Number.isFinite(dist(t))
      // A hunting ground is held against the character's own ranks when they
      // are known: "can I hunt lava drakes" is then answered, not just located.
      const fit = known ? huntFit(t, mine!) : null
      const head = `- ${t.name} — ${CATEGORY_LABEL[t.category]}${t.town ? `, ${t.town}` : ''}${t.note ? ` (${t.note})` : ''}${t.target ? `, climb: ${t.target}` : ''}`
        + (fit ? `. For this character: ${fitWords(fit)}` : '')
        + (t.category === 'hunting' && t.info ? `${fit ? '' : '.'} dr-scripts' note: ${t.info.length > 150 ? t.info.slice(0, 149).trimEnd() + '…' : t.info}.` : '')
        + (unreachable ? ' [no known route from here]' : '')
      // After a sentence, the room is its own sentence ("…Zoluren. Room: …"), not "Zoluren.: …".
      out.push(`${head}${/[.!?]$/.test(head) ? ' Room: ' : ': '}${rooms.map(id => roomLine(db, id, lich)).join(' | ')}`
        + (t.category !== 'hunting' && t.rooms.length > rooms.length ? ` | and ${t.rooms.length - rooms.length} more rooms` : ''))
    }
    if (huntList) out.push(`Name each of these grounds with its rank range${lich ? ' and the walk command beside it' : ''}.`)
    out.push(lich
      ? 'The command in brackets after a room walks the character there. It is a Lich script, so it STARTS WITH A SEMICOLON: write it exactly as shown, for example `;go2 4417`, never `go2 4417`. Only the rooms listed here are known; say so if none fits.'
      : 'This character is not connected through Lich, so there is no walk command to give: name the room and its area instead. Only the rooms listed here are known; say so if none fits.')
  } else {
    // Said outright, so the model doesn't fill the gap from memory.
    out.push(`Nothing in the map data matches ${queries.slice(0, 4).map(q => `"${q}"`).join(', ') || 'the question'}. The data covers town services, hunting grounds, forage, crafting and the shops dr-scripts lists (herbs, consumables, crafting supplies), not every shop or item in the game.`)
  }
  const walkTo = new Set<number>()
  const places = listed
    .filter(({ t, rooms }) => rooms.length > 0 && !(times && !Number.isFinite(dist(t))) && !walkTo.has(rooms[0]) && !!walkTo.add(rooms[0]))
    .slice(0, huntList ? HUNT_LISTED : 3)
    .map(({ t, rooms }) => {
      const room = rooms[0]
      const r = db.get(room)
      const title = (r?.title?.[0] ?? '').replace(/^\[+|\]+$/g, '')
      return { name: t.name, room, where: [title, r?.location].filter(Boolean).join(', ') }
    })
  return { text: out.join('\n'), found, places, walks: huntList ? HUNT_LISTED : 2 }
}

// Four, not more: handed six, a 12B model recited all six (measured 2026-12-27).
/** What the map data lists for the character's own room: the room, and the
 *  services, shops, hunting ground and (counted) forage filed under it. */
export function roomThings(atlas: Atlas, db: Map<number, LichRoom>, fromId: number | undefined): string {
  if (fromId === undefined || !db.has(fromId)) return 'The map data: Lichborne could not place this room on Lich\'s map, so it cannot say what the map lists here.'
  const here = (atlas.inRoom.get(fromId) ?? []).filter(t => t.category !== 'tag' && t.category !== 'alias')
  const forage = here.filter(t => t.category === 'forage')
  const rest = here.filter(t => t.category !== 'forage')
  return [
    `The character is in: ${roomLine(db, fromId)}.`,
    `In this room, by the map data: ${rest.length ? rest.slice(0, 16).map(t => `${t.name} (${CATEGORY_LABEL[t.category]}${t.note ? `, ${t.note}` : ''})`).join(', ') : 'no service, shop, crafting spot or hunting ground is listed'}.`,
    `Forage listed for this room: ${forage.length ? `${forage.length} items, among them ${forage.slice(0, 12).map(t => t.name).join(', ')}` : 'none'}.`,
  ].join('\n')
}

const HUNT_LISTED = 4

/** The pack for "what should I hunt": the character's combat ranks against every ground's range. */
function huntAdvice(atlas: Atlas, db: Map<number, LichRoom>, fromId: number | undefined, lich: boolean, hunt: HuntRanks | null): WorldPack {
  const ranks = hunt ? combatRanks(hunt.skills) : { defences: [], attacks: [] }
  const here = fromId !== undefined && db.has(fromId) ? [`The character is in: ${roomLine(db, fromId)}.`] : []
  if (ranks.defences.length + ranks.attacks.length === 0) {
    // Said outright, with how to get an answer: the model must not pick a
    // creature from memory.
    const why = !hunt ? 'Lichborne could not read the character\'s skills for this question.'
      : lich ? 'Lich has no weapon or defence ranks on record for this character yet, and the Experience window is showing none. Typing EXP ALL fills both.'
      : 'This character is not played through Lich, and the Experience window is showing no weapon or defence skill. Typing EXP ALL fills it.'
    return {
      text: [...here,
        `What to hunt depends on the character's weapon and defence ranks, and those are not known right now. ${why}`,
        'Tell the player that, and that they can also ask with a number, for example "what should I hunt at 300 ranks". Name no creature or place.',
      ].join('\n'),
      found: ['hunting for your ranks'], places: [], walks: 0,
    }
  }
  const fits = huntFits(atlas, hunt!.skills)
  const total = ranks.defences.length + ranks.attacks.length
  const out: string[] = [...here]
  out.push(ranksLine(ranks, hunt!.from))
  if (fits.length === 0) {
    out.push('No hunting ground in dr-scripts\' list has a rank range that holds any of those ranks. Say so; name no creature or place.')
    return { text: out.join('\n'), found: ['hunting for your ranks'], places: [], walks: 0 }
  }
  // Nearest first among grounds that fit equally well.
  const times = fromId !== undefined && db.has(fromId) ? travelTimes(db, fromId, { scriptedCost: 30 }).seconds : null
  const dist = (t: Thing) => times ? Math.min(...t.rooms.map(r => times.get(r) ?? Infinity)) : 0
  const nearest = (t: Thing): number => entryRoom(t, times)
  // A range a thousand ranks wide fits everyone and says nothing (the one in
  // the file is a creature that scales to whoever fights it): after the rest.
  const wide = (f: HuntFit) => f.hi - f.lo >= 1000 ? 1 : 0
  const ordered = [...fits].sort((a, b) => wide(a) - wide(b) || b.score - a.score || dist(a.thing) - dist(b.thing)).slice(0, HUNT_LISTED)
  const top = ordered.filter(f => f.score === ordered[0].score)
  out.push('Hunting grounds that suit those ranks. Lichborne worked this out by holding each rank against the rank range dr-scripts gives for each hunting ground. '
    + `BEST FIT FIRST${times ? '; among equal fits, nearest first (give no travel times)' : ''}. A range is the ranks at which a ground's creatures still teach; it is a guide, not a promise that the fight is safe:`)
  // When every ground listed suits the same skills, that is said once: said
  // on each line, the model repeated it six times and once got it backwards.
  const sig = (f: HuntFit) => [f.inRange, f.over, f.under].map(l => l.join(',')).join('|')
  const same = ordered.length > 1 && ordered.every(f => sig(f) === sig(ordered[0]))
  if (same) out.push(`For every ground listed below (${ordered[0].inRange.length} of the ${total} combat skills in range): ${fitWords(ordered[0])}`)
  for (const f of ordered) {
    const t = f.thing
    const unreachable = times && !Number.isFinite(dist(t))
    out.push(`- ${t.name}${t.town ? `, ${t.town.replace(/_/g, ' ')}` : ''} — ranks ${f.lo}-${f.hi}${/way in/.test(t.note ?? '') ? ' (the room given is the way in)' : ''}.`
      + (same ? '' : ` ${f.inRange.length} of ${total} in range. ${fitWords(f)}`)
      // What dr-scripts' authors wrote on the ground: who may enter, what it takes.
      + (t.info ? ` dr-scripts' note: ${t.info.length > 150 ? t.info.slice(0, 149).trimEnd() + '…' : t.info}.` : '')
      + `${unreachable ? ' [no known route from here]' : ''} ${roomLine(db, nearest(t), lich)}`)
  }
  out.push(`The best fit by ranks: ${top.slice(0, 3).map(f => f.thing.name).join(', ')}${top.length > 3 ? ` and ${top.length - 3} more, equally good` : top.length > 1 ? ' (equally good)' : ''}.`)
  out.push('Answer from this list in a few sentences: recommend the best fit with its range, its walk command and which skills it suits, then name the others, each with its range and its walk command. Pass on a dr-scripts note that limits who can hunt there. Add no creature that is not listed.')
  out.push(lich
    ? 'The command in brackets after a room walks the character there. It is a Lich script, so it STARTS WITH A SEMICOLON: write it exactly as shown, for example `;go2 4417`, never `go2 4417`.'
    : 'This character is not connected through Lich, so there is no walk command to give: name the ground and its area instead.')
  const places = ordered
    .filter(f => f.thing.rooms.length > 0 && !(times && !Number.isFinite(dist(f.thing))))
    .slice(0, HUNT_LISTED)
    .map(f => {
      const room = nearest(f.thing)
      const r = db.get(room)
      const title = (r?.title?.[0] ?? '').replace(/^\[+|\]+$/g, '')
      return { name: f.thing.name, room, where: [title, r?.location].filter(Boolean).join(', ') }
    })
  return { text: out.join('\n'), found: ['hunting for your ranks'], places, walks: HUNT_LISTED }
}
