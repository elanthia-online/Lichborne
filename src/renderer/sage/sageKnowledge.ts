// Sage's knowledge books — what dr-scripts' data files know, stated for a question (v2.0.0, DESIGN §10.10; pure, harnessed).
//
// Sekmeht, 2026-12-28: "there's a lot of rich metadata… each base really
// registered into it and available to the LLM". The files are read in main
// (lichKnowledge.ts) into plain shapes; here each group of files is a BOOK:
// one entry that says what it holds, which questions it is for, and how to
// turn a question into a few stated lines.
//
// One entry buys a catalog data point (`ds.<id>`), the free-chat source's
// share, and a row in the generated data catalog.
//
// Rules, the same as the rest of Sage:
//   - LOOK UP, never hand over. The recipes alone are 200 KB and the local
//     model reads 8k tokens: a book finds the entries the question names and
//     states those.
//   - JOIN IN CODE. "What heals my wounds" is the character's wounds, the herb
//     for each, and the nearest shop: three sources, joined here, stated as the
//     answer. "What can I steal" is every item's rank range held against the
//     character's Thievery. A model is never asked to make these comparisons.
//   - Say what the data does NOT say. These files are what scripts need, not a
//     reference work: a spell's entry has its guild and skill, not what it does.
//   - `wants` is a loose word test that only decides what to fetch. `read`
//     decides whether the book speaks: in free chat it returns null unless the
//     question names something the book holds or is plainly about its subject
//     (bug check, 2026-12-29: a reading that should not be there narrows the
//     state lines, drops the recent game text and can cost the place search).
//     A picked question always gets the book's default reading.
//   - Nothing here sends a command. A walk is a line and a button for the player.
import type { InfomonData } from '../../shared/types'
import { LICH_DATA_FILES, type LichKnowledge, type KnowBookId, type KnowTown, type KnowRecipe, type KnowSpell, type KnowFile } from '../../shared/lichKnowledge'
import { travelTimes, thingKey, type Atlas } from '../graphAtlas'
import type { LichRoom } from '../components/panels/mapTypes'
import { momentLines, type SageSnapshot } from './sageContext'
import type { SageAction } from './sageActions'
import type { SageSubject } from './sageSubjects'
import { roomLine } from './sageWorld'

export interface BookCtx {
  know: LichKnowledge
  /** The words to look things up by. '' for a picked question with none of its own. */
  question: string
  /** A picked question: give the book's default reading even when nothing is named. */
  picked: boolean
  character: string
  snap: SageSnapshot | null
  lich: InfomonData | null
  /** Lich's map and the atlas, when loaded (for "nearest" and for room names). */
  world: { atlas: Atlas; db: Map<number, LichRoom> } | null
  /** The Lich id of the character's room, when known. */
  at?: number
  /** Connected through Lich: only then is there a `;go2` to give. */
  onLich: boolean
}

export interface BookReading {
  text: string
  actions?: SageAction[]
  /** It named a specific entry of the data (a spell, a recipe), as opposed to a default list. */
  named?: boolean
  /** It applied and the data has nothing for it. */
  nothing?: boolean
  /** A name worth looking up on the game's wiki for what the data leaves out. */
  wiki?: string
  /** It named at least one room: only then is the general place search left out beside it. */
  rooms?: boolean
}

export interface SageBook {
  id: KnowBookId
  /** What the player calls it. */
  label: string
  /** One sentence on what it gives. */
  returns: string
  /** What it is joined with, in plain words (for the data catalog). */
  joins: string
  /** Typed questions that reach it (for the data catalog; the harness holds each to `wants`). */
  examples: string[]
  about: SageSubject[]
  /** What else must be fetched for its joins. */
  fetch: ('lich' | 'world')[]
  /** Reads the recent game text (the trap on the box in front of you). */
  recent?: boolean
  /** Its reading holds something about the player (ranks, wounds, what is running): redacted before it is sent. */
  personal: boolean
  /** Its reading can name the rooms itself, nearest first. When it did
   *  (`BookReading.rooms`), the general place search has nothing to add
   *  beside it, and is left out. */
  places?: boolean
  /** By the question's words alone, before any file is read: might this book
   *  hold the answer? It may be loose, and only loose: `read` is what decides,
   *  and it must return null for a question that is not this book's. A reading
   *  that should not be there narrows the state lines sent, drops the recent
   *  game text, and can cost the place search (bug check, 2026-12-29). */
  wants: (question: string) => boolean
  read: (ctx: BookCtx) => BookReading | null
}

// ── Shared helpers ───────────────────────────────────────────────────────────

/** The sentence every reading with a walk command ends on. Its opening words
 *  are what guidedFacts strips when the data is shown to a reader. */
const GO2_NOTE = 'The command in brackets after a room walks the character there. It is a Lich script, so it STARTS WITH A SEMICOLON: write it exactly as shown, for example `;go2 4417`, never `go2 4417`.'
const NO_GO2_NOTE = 'This character is not connected through Lich, so there is no walk command to give: name the room instead.'
const walkNote = (ctx: BookCtx) => ctx.onLich ? GO2_NOTE : NO_GO2_NOTE

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9']+/g, ' ').trim()
const single = (w: string) => w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w
/** Is this phrase in the question as whole words (punctuation and case aside)? */
function says(question: string, phrase: string): boolean {
  const p = plain(phrase)
  return !!p && ` ${plain(question)} `.includes(` ${p} `)
}
/** The same, forgiving a plural on either side ("broadswords" names "broadsword"). */
function saysLoose(question: string, phrase: string): boolean {
  const q = ` ${plain(question).split(' ').map(single).join(' ')} `
  const p = plain(phrase).split(' ').map(single).join(' ')
  return !!p && q.includes(` ${p} `)
}
const list = (names: string[], max: number) => names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} and ${names.length - max} more`
const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s
const short = (text: string, max: number) => text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'

/** A room, named when the map is loaded, with its walk command on a Lich character. */
function place(ctx: BookCtx, id: number): string {
  return ctx.world ? roomLine(ctx.world.db, id, ctx.onLich) : `Lich room ${id}${ctx.onLich ? ` (\`;go2 ${id}\`)` : ''}`
}
function walkAction(ctx: BookCtx, label: string, id: number): SageAction {
  const r = ctx.world?.db.get(id)
  const title = (r?.title?.[0] ?? '').replace(/^\[+|\]+$/g, '')
  return { label: `Walk to ${short(label, 34)}`, command: `;go2 ${id}`, hint: [title, r?.location, `Lich room ${id}`].filter(Boolean).join(' · ') }
}

// One route search per question, however many books ask.
const timesCache = new WeakMap<BookCtx, Map<number, number> | null>()
function times(ctx: BookCtx): Map<number, number> | null {
  if (timesCache.has(ctx)) return timesCache.get(ctx)!
  let t: Map<number, number> | null = null
  try {
    if (ctx.world && ctx.at !== undefined && ctx.world.db.has(ctx.at)) t = travelTimes(ctx.world.db, ctx.at, { scriptedCost: 30 }).seconds
  } catch { t = null }
  timesCache.set(ctx, t)
  return t
}
const far = (ctx: BookCtx, rooms: number[]): number => {
  const t = times(ctx)
  return t ? Math.min(Infinity, ...rooms.map(r => t.get(r) ?? Infinity)) : 0
}
/** The nearest of these rooms (the first when no route is known). */
function nearestRoom(ctx: BookCtx, rooms: number[]): number {
  const t = times(ctx)
  return t ? [...rooms].sort((a, b) => (t.get(a) ?? Infinity) - (t.get(b) ?? Infinity))[0] : rooms[0]
}

/** The character's ranks in a skill: Lich's list, else the Experience window's line. */
export function rankOf(ctx: Pick<BookCtx, 'lich' | 'snap'>, skill: string): { rank: number; from: string } | null {
  const l = ctx.lich?.skills.find(s => s.name.toLowerCase() === skill.toLowerCase())
  if (l) return { rank: l.rank, from: 'Lich' }
  for (const line of ctx.snap?.skills ?? []) {
    const m = /^\s*(.+?):\s*(\d+)\b/.exec(line)
    if (m && m[1].trim().toLowerCase() === skill.toLowerCase()) return { rank: Number(m[2]), from: 'the Experience window' }
  }
  return null
}
const guildOf = (ctx: BookCtx): string => (ctx.lich?.guild || ctx.snap?.guild || '').trim()

// ── Town ─────────────────────────────────────────────────────────────────────

/** The town the question names, longest name first ("Leth Deriel" before "Leth"). */
function townNamed<T extends { name: string }>(towns: T[], question: string): T | undefined {
  return [...towns].sort((a, b) => b.name.length - a.name.length).find(t => says(question, t.name))
}
const townRooms = (t: KnowTown): number[] => [...t.services.flatMap(s => s.rooms.slice(0, 2)), ...t.leaders.map(l => l.room)]

/** The town the character is in or nearest to: by Lich's routes when the map
 *  is loaded, else by the area's name. */
function townHere(ctx: BookCtx): { town: KnowTown; how: string } | null {
  const towns = ctx.know.towns.filter(t => t.services.length > 0)
  if (ctx.at !== undefined) {
    const inIt = towns.find(t => townRooms(t).includes(ctx.at!))
    if (inIt) return { town: inIt, how: 'the character is standing in one of its listed rooms' }
  }
  if (times(ctx)) {
    const ranked = towns.map(t => ({ t, d: far(ctx, townRooms(t)) })).filter(x => Number.isFinite(x.d)).sort((a, b) => a.d - b.d)
    if (ranked.length) return { town: ranked[0].t, how: 'the town nearest the character by Lich\'s routes' }
  }
  const area = [ctx.lich?.room?.location, ctx.snap?.town, ctx.snap?.room.title].filter((x): x is string => !!x).join(' | ')
  const byName = townNamed(towns, area)
  return byName ? { town: byName, how: 'going by the name of the area the character is in' } : null
}

const TOWN = /\b(?:currenc\w*|exchange (?:fee|rate)|what (?:coins?|money) (?:do|does|is|are)(?! i (?:have|carry|hold|own|got|make|earn)\b)|(?:this|the|my|what) (?:town|city)\b.{0,24}\b(?:has|have|offers?|got|services?)|what(?:'s| is) (?:there |in |around )+(?:in |to do in )?(?:this|the) (?:town|city)|services? (?:here|in|are)|attribute train\w*|train (?:my )?(?:strength|agility|discipline|intelligence|wisdom|reflex|charisma|stamina))\b/i

function townReading(ctx: BookCtx): BookReading | null {
  const towns = ctx.know.towns
  if (!towns.length) return { text: 'dr-scripts\' town file (base-town.yaml) could not be read, so the town\'s services are not known.', nothing: true }
  const named = townNamed(towns, ctx.question)
  const here = named ? null : townHere(ctx)
  const town = named ?? here?.town
  if (!town) {
    return { text: `Lichborne could not tell which town the character is in (Lich's map is not loaded, and the area's name matches no town). Name a town to ask about. dr-scripts lists: ${list(towns.map(t => t.name), 30)}.`, nothing: true }
  }
  const out: string[] = [`Town: ${town.name} (${named ? 'named in the question' : here!.how}).`]
  out.push(town.currency ? `Currency in ${town.name}: ${town.currency}.` : `Currency in ${town.name}: dr-scripts does not list one.`)
  const ex = town.services.find(s => s.key === 'exchange')
  if (ex) out.push(`Money exchange: ${place(ctx, ex.rooms[0])}${ex.fee != null ? `. Its fee is ${Math.round(ex.fee * 1000) / 10}%` : ''}.`)
  else out.push(`Money exchange: dr-scripts lists none in ${town.name}.`)
  // A question about the coin alone gets the coin, the exchange and the bank:
  // the whole list is 3,000 characters a small model has to read past.
  const brief = !ctx.picked && /\b(?:currenc\w*|coins?|money|exchange)\b/i.test(ctx.question) && !/\b(?:services?|train\w*|guild)\b/i.test(ctx.question)
  if (brief) {
    const bank = town.services.find(s => s.key === 'deposit')
    out.push(bank ? `Bank: ${place(ctx, bank.rooms[0])}.` : `Bank: dr-scripts lists none in ${town.name}.`)
    out.push(walkNote(ctx))
    return { text: out.join('\n'), actions: ctx.onLich ? [bank, ex].filter((s): s is NonNullable<typeof s> => !!s).map(s => walkAction(ctx, `${s.name}, ${town.name}`, s.rooms[0])) : [], named: !!named, rooms: !!(bank || ex) }
  }
  const rest = town.services.filter(s => s.key !== 'exchange')
  if (rest.length) {
    out.push(`Services dr-scripts lists in ${town.name} (${rest.length}):`)
    for (const s of rest) out.push(`- ${s.name}${s.npc ? ` (${s.npc})` : ''}: ${place(ctx, nearestRoom(ctx, s.rooms))}`)
  } else out.push(`Services in ${town.name}: dr-scripts lists none.`)
  const guild = guildOf(ctx)
  if (town.leaders.length) {
    const mine = guild ? town.leaders.find(l => l.guild.toLowerCase() === guild.toLowerCase()) : undefined
    if (mine) out.push(`The character's guild leader in ${town.name}: ${mine.npc ?? 'not named'} (${mine.guild}), ${place(ctx, mine.room)}.`)
    else if (guild) out.push(`${town.name} has no ${guild} guild leader in dr-scripts' list.`)
    out.push(`Guild leaders in ${town.name}: ${town.leaders.map(l => `${l.guild}${l.npc ? ` (${l.npc})` : ''}`).join(', ')}.`)
  }
  if (town.attributes.length) out.push(`Attribute training in ${town.name}: ${town.attributes.map(a => `${a.name} ${ctx.onLich ? `\`;go2 ${a.room}\`` : `Lich room ${a.room}`}`).join(', ')}.`)
  out.push(walkNote(ctx))
  const pick = (key: string) => town.services.find(s => s.key === key)
  const actions = !ctx.onLich ? [] : [pick('deposit'), ex, pick('vault')].filter((s): s is NonNullable<typeof s> => !!s)
    .map(s => walkAction(ctx, `${s.name}, ${town.name}`, nearestRoom(ctx, s.rooms)))
  return { text: out.join('\n'), actions, named: !!named, rooms: town.services.length > 0 }
}

// ── Remedies ─────────────────────────────────────────────────────────────────
// The groupings are heal-remedy.lic's own (2026-12-28): arms, legs and hands
// are "limbs"; for scars the head, neck and eyes are "face" and the chest,
// abdomen and back are "body". The game has one skin and nerve location.
const WOUND_GROUP: Record<string, string> = { 'right arm': 'limbs', 'left arm': 'limbs', 'right leg': 'limbs', 'left leg': 'limbs', 'right hand': 'limbs', 'left hand': 'limbs', 'right eye': 'eyes', 'left eye': 'eyes', nerves: 'skin' }
const SCAR_GROUP: Record<string, string> = { head: 'face', neck: 'face', eyes: 'face', chest: 'body', abdomen: 'body', back: 'body' }
const woundGroup = (part: string) => WOUND_GROUP[part] ?? part
const scarGroup = (part: string) => { const g = woundGroup(part); return SCAR_GROUP[g] ?? g }
// A body part named in a question, as the part words the game uses.
const PART_WORDS: [RegExp, string][] = [
  [/\bheads?\b/i, 'head'], [/\bnecks?\b/i, 'neck'], [/\bchests?\b/i, 'chest'], [/\b(?:abdomen|stomach|belly)\b/i, 'abdomen'], [/\bbacks?\b(?! to| in| from| up)/i, 'back'],
  [/\b(?:arms?|legs?|hands?|limbs?)\b/i, 'right arm'], [/\beyes?\b/i, 'right eye'], [/\b(?:skin|nerves?)\b/i, 'nerves'],
  // "Scars on my face": the script's own word for the head, neck and eyes.
  [/\bface\b/i, 'head'],
]
const REMEDY = /\b(?:remed\w*|herbs?|salves?|unguents?|potions?|tonics?|ointments?|poultices?|elixirs?|draughts?|what (?:heals?|cures?|treats?|fixes|helps)|(?:heal|cure|treat|fix)\w* (?:my|myself|this|a|an|the|these|scars?|wounds?)|what (?:do|can|should) i (?:use|take|eat|apply|rub)\b.{0,30}\b(?:wound|scar|hurt|injur)|what (?:is|are|does) [\w' -]{3,24}? (?:(?:used|good) for|for|heal|cure|treat))\b/i

// The question is about healing at all. REMEDY above only says the book MIGHT
// hold the answer ("what is the bank for" matches its "what is X for"): without
// this, a wounded character got their wounds' remedies beside any such question.
const HEALING = /\b(?:remed\w*|herbs?|salves?|unguents?|potions?|tonics?|ointments?|poultices?|elixirs?|draughts?|heal\w*|cur(?:e|es|ed|ing)|treat\w*|wounds?|wounded|scar(?:s|red)?|hurt|injur\w*|bleed\w*)\b/i
// Asking where to buy, not what heals: the place search's question when nobody is hurt.
const WHERE_TO_BUY = /^\s*where\b|\b(?:buy|sells?|sold|shops?|nearest|closest)\b/i

function remedyReading(ctx: BookCtx): BookReading | null {
  const r = ctx.know.remedies
  const any = r.herbWounds.length + r.madeWounds.length + r.herbScars.length + r.madeScars.length
  if (!any) return { text: 'dr-scripts\' remedy lists (base-herbs.yaml, base-remedies.yaml) could not be read, so what treats each body part is not known.', nothing: true }
  const items = (sets: { part: string; items: string[] }[], group: string) => sets.find(s => s.part === group)?.items ?? []
  const out: string[] = []

  // A herb or remedy the question names: what it is for.
  const all = [
    ...r.herbWounds.map(s => ({ ...s, what: 'wounds', raw: true })), ...r.madeWounds.map(s => ({ ...s, what: 'wounds', raw: false })),
    ...r.herbScars.map(s => ({ ...s, what: 'scars', raw: true })), ...r.madeScars.map(s => ({ ...s, what: 'scars', raw: false })),
  ]
  const namedItems = new Map<string, string[]>()
  for (const s of all) for (const it of s.items) {
    const first = it.split(' ')[0]
    if (says(ctx.question, it) || (first.length >= 5 && says(ctx.question, first))) {
      const key = says(ctx.question, it) ? it : first
      if (!namedItems.has(key)) namedItems.set(key, [])
      namedItems.get(key)!.push(`${it}: ${s.part} ${s.what}`)
    }
  }
  if (namedItems.size) {
    for (const [name, uses] of namedItems) out.push(`${cap(name)}, in dr-scripts' remedy lists: ${[...new Set(uses)].join('; ')}.`)
  }

  // Which parts: the ones the question names, else the character's own.
  const healing = HEALING.test(ctx.question)
  // A body part counts only in a question about healing ("the back room" is not a back).
  const asked = ctx.picked || healing || /\b(?:fix\w*|helps?)\b/i.test(ctx.question) ? PART_WORDS.filter(([re]) => re.test(ctx.question)).map(([, p]) => p) : []
  const scarsAsked = /\bscar/i.test(ctx.question)
  const mine = ctx.snap?.injuryParts ?? []
  if (!ctx.picked && !namedItems.size && !asked.length) {
    if (!healing) return null
    if (!mine.length && (WHERE_TO_BUY.test(ctx.question) || !/\b(?:remed\w*|herbs?|what|which)\b/i.test(ctx.question))) return null
  }
  type Need = { label: string; group: string; scar: boolean }
  const needs: Need[] = []
  const add = (n: Need) => { if (!needs.some(x => x.group === n.group && x.scar === n.scar)) needs.push(n) }
  if (asked.length) {
    for (const p of asked) {
      const g = scarsAsked ? scarGroup(p) : woundGroup(p)
      add({ label: g === p ? cap(p) : `${cap(g)} (${p.replace(/^right /, '')} and the like)`, group: g, scar: scarsAsked })
    }
  } else if (ctx.picked || !namedItems.size) {
    for (const p of mine) {
      if (p.wound) add({ label: `${cap(p.part)}${woundGroup(p.part) !== p.part ? ` (treated as ${woundGroup(p.part)})` : ''} wound`, group: woundGroup(p.part), scar: false })
      if (p.scar) add({ label: `${cap(p.part)}${scarGroup(p.part) !== p.part ? ` (treated as ${scarGroup(p.part)})` : ''} scar`, group: scarGroup(p.part), scar: true })
    }
    if (ctx.snap) {
      out.push(mine.length
        ? `The character's injuries right now: ${mine.map(p => `${p.part} (${[p.wound && `${p.wound} wound`, p.scar].filter(Boolean).join(', ')}${p.bleeding ? ', bleeding' : ''})`).join(', ')}.`
        : 'The character has no wound and no scar right now, so no remedy is needed.')
    }
  }
  const herbsNeeded: string[] = []
  if (needs.length) {
    out.push('What treats each, from dr-scripts\' lists (the ones its heal-remedy script uses):')
    for (const n of needs) {
      const herbs = items(n.scar ? r.herbScars : r.herbWounds, n.group)
      const made = items(n.scar ? r.madeScars : r.madeWounds, n.group)
      const label = asked.length ? `${n.label} ${n.scar ? 'scars' : 'wounds'}` : n.label
      if (!herbs.length && !made.length) { out.push(`- ${label}: dr-scripts lists nothing for it.`); continue }
      // The herbs first and as the answer: with "herbs A, B. Made remedies: …"
      // gemma3:4b named the second list and left the herbs out.
      out.push(`- ${label}: ${herbs.length ? `use the herb ${herbs.join(' or ')}` : 'no herb is listed'}${made.length ? `. Other remedies dr-scripts lists for it: ${made.join(', ')}` : ''}.`)
      for (const h of herbs) if (!herbsNeeded.includes(h)) herbsNeeded.push(h)
    }
    // General scar remedies work on any scar (the script falls back to them).
    if (needs.some(n => n.scar)) {
      const general = [...items(r.herbScars, 'general'), ...items(r.madeScars, 'general')]
      if (general.length) out.push(`- Any scar (general): ${general.join(', ')}.`)
    }
  } else if (!namedItems.size) {
    // Nobody is hurt and no part was named: the whole table, herbs only.
    out.push('For reference, the herb for each body part in dr-scripts\' list:')
    out.push(`- Wounds: ${r.herbWounds.map(s => `${s.part}: ${s.items.join(' or ')}`).join('; ')}.`)
    if (r.herbScars.length) out.push(`- Scars: ${r.herbScars.map(s => `${s.part}: ${s.items.join(' or ')}`).join('; ')}.`)
  }

  // Where the herbs are sold: the shop rows the map already reads (base-healingherbs.yaml).
  const actions: SageAction[] = []
  let rooms = false
  if (herbsNeeded.length) {
    if (!ctx.world) out.push('Where they are sold: the map data is not loaded, so no shop can be named.')
    else {
      const shops = ctx.world.atlas.things.filter(t => t.category === 'shop')
      const lines: string[] = []
      const missing: string[] = []
      for (const h of herbsNeeded.slice(0, 6)) {
        const sold = shops.filter(t => thingKey(t.name) === thingKey(h)).sort((a, b) => far(ctx, a.rooms) - far(ctx, b.rooms))
        if (!sold.length) { missing.push(h); continue }
        const s = sold[0]
        const room = nearestRoom(ctx, s.rooms)
        // The room line names the place; dr-scripts' town label is the shopper's home town, not always the shop's.
        const others = [...new Set(sold.slice(1).map(x => x.town ?? '').filter(t => t && t !== s.town))]
        lines.push(`- ${h}${s.note ? `, listed price ${s.note}` : ''}: ${place(ctx, room)}${others.length ? ` (also listed for ${list(others, 3)})` : ''}`)
        if (ctx.onLich && actions.length < 2 && !actions.some(a => a.command === `;go2 ${room}`)) actions.push(walkAction(ctx, h, room))
      }
      if (lines.length) out.push(`Where the herbs are sold${times(ctx) ? ', the nearest shop for each' : ''}:`, ...lines)
      if (missing.length) out.push(`Not sold in any shop dr-scripts lists: ${missing.join(', ')}.`)
      if (lines.length) out.push(walkNote(ctx))
      rooms = lines.length > 0
    }
  }
  return { text: out.join('\n'), actions, named: namedItems.size > 0 || asked.length > 0, rooms, ...(namedItems.size ? { wiki: [...namedItems.keys()][0] } : {}) }
}

// ── dr-scripts settings ──────────────────────────────────────────────────────
// A name with an underscore. Not one after a "$": that is a rule variable.
const UNDERSCORED = /(?<![$\w])[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g
const HAS_UNDERSCORED = /(?<![$\w])[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/
// A question about dr-scripts' settings in general. "Where is the setting for
// link safety?" is Lichborne's own and must not match: "setting" alone never does.
const SCRIPT_HELP = new RegExp([
  String.raw`\b(?:dr-?scripts?|yaml|setup file)\b.{0,40}\bsettings?\b`,
  String.raw`\bsettings?\b.{0,40}\b(?:dr-?scripts?|yaml|setup file)\b`,
  String.raw`\bscripts?(?:'s)? settings?\b`,
  String.raw`\bsettings? (?:does|do|for|of) (?:the |my |a )?[\w-]+(?:\.lic| script)\b`,
].join('|'), 'i')
// A script named by a hyphenated name beside "settings" ("combat-trainer
// settings"). It only loads the file: the reading needs the name to be a
// script the help file knows.
const SCRIPT_NAMED = /\b[a-z]+(?:-[a-z]+)+(?:\.lic)?(?:'s)? settings?\b|\bsettings? (?:does|do|for|of) (?:the |my )?[a-z]+(?:-[a-z]+)+\b/i

function settingText(s: LichKnowledge['settings'][number]): string {
  const bits = [`dr-scripts setting \`${s.name}\`: ${s.description || 'no general description is given.'}`]
  if (s.example) bits.push(`Example value: ${short(s.example, 120)}.`)
  if (s.scripts.length) bits.push(`Read by: ${list(s.scripts, 8)}.`)
  for (const sp of s.specific.slice(0, 3)) bits.push(`For ${sp.script}: ${short(sp.text, 220)}`)
  return bits.join(' ')
}

function scriptHelpReading(ctx: BookCtx): BookReading | null {
  const settings = ctx.know.settings
  if (!settings.length) return { text: 'dr-scripts\' help file (base-help.yaml) could not be read, so its script settings are not known.', nothing: true }
  const q = ctx.question
  const byName = new Map(settings.map(s => [s.name.toLowerCase(), s]))
  const scripts = [...new Set(settings.flatMap(s => s.scripts))].sort()
  const out: string[] = []
  const typed = [...new Set((q.toLowerCase().match(UNDERSCORED) ?? []))]
  const found = typed.map(n => byName.get(n)).filter((s): s is NonNullable<typeof s> => !!s)
  for (const s of found.slice(0, 3)) out.push(settingText(s))
  for (const n of typed.filter(n => !byName.has(n)).slice(0, 2)) {
    const words = n.split('_')
    const close = settings.filter(s => words.some(w => w.length > 2 && s.name.includes(w))).map(s => s.name)
    out.push(`dr-scripts' help file has no setting called \`${n}\`.${close.length ? ` Settings with a similar name: ${list(close, 8)}.` : ''} It documents ${settings.length} settings, not every one a script reads. Say so; do not guess it.`)
  }
  // A script named in the question: the settings it reads.
  const namedScripts = scripts.filter(s => says(q, s) || says(q, `${s}.lic`) || (s.includes('-') && says(q, s.replace(/-/g, ' '))))
  for (const sc of namedScripts.slice(0, 2)) {
    const its = settings.filter(s => s.scripts.includes(sc)).map(s => s.name)
    out.push(`Settings dr-scripts documents for the ${sc} script (${its.length}): ${its.map(n => `\`${n}\``).join(', ')}.`)
  }
  if (!out.length) {
    if (!ctx.picked && !SCRIPT_HELP.test(q)) return null
    // Nothing named: the scripts running now, each with the settings it reads.
    const running = (ctx.lich?.scripts?.map(s => s.name) ?? ctx.snap?.scripts?.map(s => s.replace(/\s*\(paused\)$/, '')) ?? [])
    const known = running.filter(s => scripts.includes(s))
    if (known.length) {
      out.push('Settings dr-scripts documents for the Lich scripts running now:')
      for (const sc of known.slice(0, 6)) {
        const its = settings.filter(s => s.scripts.includes(sc)).map(s => s.name)
        out.push(`- ${sc} (${its.length}): ${list(its.map(n => `\`${n}\``), 14)}.`)
      }
      const undocumented = running.filter(s => !scripts.includes(s))
      if (undocumented.length) out.push(`Running, with no settings documented in the help file: ${list(undocumented, 10)}.`)
    } else {
      out.push(running.length
        ? `None of the Lich scripts running now (${list(running, 8)}) has settings documented in dr-scripts' help file.`
        : 'No Lich script is known to be running right now.')
      out.push(`The help file documents ${settings.length} settings for ${scripts.length} scripts: ${list(scripts, 24)}.`)
    }
  }
  out.push('Each of these is set in the character\'s own setup file (`<Character>-setup.yaml` in Lich\'s scripts/profiles folder). Ask about one by its name for what it does. The descriptions are dr-scripts\' own.')
  return { text: out.join('\n'), named: found.length > 0 || namedScripts.length > 0, nothing: found.length === 0 && typed.length > 0 && namedScripts.length === 0 }
}

// ── Recipes ──────────────────────────────────────────────────────────────────
const DISCIPLINE: Record<string, string> = {
  weaponsmithing: 'Forging', armorsmithing: 'Forging', blacksmithing: 'Forging', tailoring: 'Outfitting',
  carving: 'Engineering', shaping: 'Engineering', tinkering: 'Engineering', remedies: 'Alchemy', artificing: 'Enchanting',
}
const RECIPE = /\b(?:recipes?|craft\w*|forg(?:e|ing)|smith\w*|sew\w*|tailor\w*|knit\w*|carv\w*|shap(?:e|ing)|tinker\w*|brew\w*|enchant\w*|alchemy|ingredients?|work ?orders?|(?:do i|does it|would i|will i) need to (?:make|craft|build|create)|(?:what|how much)\b.{0,30}\b(?:to|for) (?:make|making|craft|crafting|build|create)|how (?:do|can|would) i (?:make|craft|build|create)(?! (?:my|it|this|that|them|sure|money|coins?|friends|room|space)\b)|make (?:a|an|some|the) )\b/i
// Asking what a recipe takes (as opposed to "where is the forge"): only then is
// "no recipe by that name" worth saying.
const RECIPE_ASK = /\b(?:recipes?|ingredients?|work ?orders?|(?:need|needs|needed|takes?|required?|goes) (?:to|into) (?:make|craft|forge|sew|carve|brew|tinker|enchant)\w*|how (?:do|can|would) i (?:craft|forge|sew|carve|brew|smith|tailor|tinker|enchant)|what (?:do|does|would) (?:i|it) (?:need|take))\b/i
// An alchemy herb's first word names it ("jadice") unless it is an everyday
// word ("white blossom", "marsh woundwort"): then only the whole name does.
const PLANT_PART = new Set(['leaf', 'leaves', 'flower', 'flowers', 'root', 'grass', 'sap', 'moss', 'stem', 'pollen', 'berries', 'weed'])
const COLOUR = new Set(['red', 'blue', 'white', 'pink', 'purple', 'green', 'black', 'yellow'])
function herbKey(name: string): string {
  const w = name.toLowerCase().split(' ')
  return w.length === 2 && PLANT_PART.has(w[1]) && !COLOUR.has(w[0]) && w[0].length >= 4 ? w[0] : w.map(single).join(' ')
}
const RECIPE_STOP = new Set('a an some the metal of and to for i do need make making craft crafting recipe recipes how what is it does take with my me can would will much many'.split(' '))

function recipesNamed(recipes: KnowRecipe[], question: string): KnowRecipe[] {
  const q = ` ${plain(question).split(' ').map(single).join(' ')} `
  const has = (w: string) => q.includes(` ${single(w)} `)
  const scored: { r: KnowRecipe; score: number; whole: boolean }[] = []
  for (const r of recipes) {
    const noun = plain(r.noun)
    if (!noun || !noun.split(' ').every(has)) continue
    const words = plain(r.name).split(' ').filter(w => !RECIPE_STOP.has(w))
    const hit = words.filter(has).length
    scored.push({ r, score: hit / Math.max(1, words.length), whole: saysLoose(question, r.name.replace(/^(?:an?|some) /, '')) })
  }
  if (!scored.length) return []
  const whole = scored.filter(s => s.whole)
  if (whole.length) return whole.map(s => s.r)
  const best = Math.max(...scored.map(s => s.score))
  return scored.filter(s => s.score === best).map(s => s.r)
}

function partsLine(ctx: BookCtx, part: string, actions: SageAction[]): string {
  const p = ctx.know.parts.find(x => x.name === part)
  if (!p) return `${part}: dr-scripts lists no shop for it`
  const sorted = [...p.rooms].sort((a, b) => far(ctx, [a.room]) - far(ctx, [b.room]))
  const first = sorted[0]
  if (ctx.onLich && actions.length < 2 && !actions.some(a => a.command === `;go2 ${first.room}`)) actions.push(walkAction(ctx, `${part}, ${first.town}`, first.room))
  return `${part}: ${first.town}, ${place(ctx, first.room)}${sorted.length > 1 ? ` (also in ${list([...new Set(sorted.slice(1).map(x => x.town))], 4)})` : ''}`
}

function recipeText(ctx: BookCtx, r: KnowRecipe, actions: SageAction[]): string {
  // What it takes, as ONE sentence: handed the facts one per sentence,
  // gemma3:4b answered "what do I need to make a broadsword" with the hilt
  // alone (2026-12-29).
  const needs: string[] = []
  if (r.volume != null) needs.push(`${r.volume} volume of ${r.material ?? 'material'}`)
  if (r.herbs.length) needs.push(`the herbs ${r.herbs.join(' and ')}`)
  if (r.liquid) needs.push(r.liquid)
  if (r.catalyst) needs.push(`a catalyst (${r.catalyst})`)
  if (r.sigils.length) needs.push(`the sigils ${r.sigils.join(', ')}`)
  if (r.parts.length) needs.push(`the part${r.parts.length > 1 ? 's' : ''} ${r.parts.join(', ')}`)
  if (r.container) needs.push(`a ${r.container} to make it in`)
  const bits = [`Recipe: ${r.name}. To make one you need: ${needs.join('; ') || 'nothing dr-scripts lists beyond the craft\'s own tools'}.`]
  bits.push(`It is a ${r.craft} recipe${DISCIPLINE[r.craft] ? ` (the ${DISCIPLINE[r.craft]} discipline)` : ''}, `
    + (r.chapter != null ? `in chapter ${r.chapter} of the ${r.craft} book.` : r.instructions ? 'learned from separate instructions and not in the craft book.' : 'and dr-scripts gives no chapter for it.'))
  bits.push(`It can${r.workOrder ? '' : 'not'} be a work order.`)
  const out = [bits.join(' ')]
  if (r.parts.length) out.push(`Where its parts are sold${times(ctx) ? ' (nearest first)' : ''}: ${[...new Set(r.parts)].map(p => partsLine(ctx, p, actions)).join('; ')}.`)
  return out.join('\n')
}

function recipeReading(ctx: BookCtx): BookReading | null {
  const k = ctx.know
  if (!k.recipes.length && !k.ingredients.length) return { text: 'dr-scripts\' recipe files (base-recipes.yaml, base-ingredients.yaml) could not be read, so recipes are not known.', nothing: true }
  const q = ctx.question
  const out: string[] = []
  const actions: SageAction[] = []
  const found = recipesNamed(k.recipes, q)
  if (found.length > 4) {
    // Many share the noun ("a metal axe", "a metal throwing axe"…): name them, detail none.
    out.push(`dr-scripts has ${found.length} recipes that fit: ${list(found.map(r => `${r.name} (${r.craft}${r.chapter != null ? `, chapter ${r.chapter}` : ''})`), 10)}. Ask about one by its full name for what it takes.`)
  } else {
    for (const r of found) out.push(recipeText(ctx, r, actions))
  }
  // An alchemy herb the question names (or one a named recipe uses).
  const herbKeys = new Set(found.length <= 4 ? found.flatMap(r => r.herbs.map(herbKey)) : [])
  const ings = k.ingredients.filter(i => {
    const key = herbKey(i.name)
    return saysLoose(q, i.name) || (!key.includes(' ') && key.length >= 5 && says(q, key)) || herbKeys.has(key)
  })
  const outdoors = ings.length ? rankOf(ctx, 'Outdoorsmanship') : null
  for (const i of ings.slice(0, 4)) {
    const bits = [`Ingredient ${i.name}: it is prepared into ${i.output || 'a form dr-scripts does not name'}.`]
    if (i.ranks != null) bits.push(`Foraging it takes ${i.ranks} Outdoorsmanship${outdoors ? ` (the character has ${outdoors.rank}: ${outdoors.rank >= i.ranks ? 'enough' : 'not enough'})` : ''}.`)
    if (i.rooms.length) {
      const sorted = [...i.rooms].sort((a, b) => far(ctx, [a.room]) - far(ctx, [b.room]))
      bits.push(`dr-scripts' room for it: ${sorted[0].town}, ${place(ctx, sorted[0].room)}${sorted.length > 1 ? ` (also ${list(sorted.slice(1).map(x => x.town), 3)})` : ''}.`)
    }
    out.push(bits.join(' '))
  }
  // A stock material the question names beside a recipe ("a steel broadsword"): what it costs.
  if (found.length && found.length <= 4) {
    const mats = [...new Set(k.stock.filter(s => says(q, s.name)).map(s => s.name))]
    for (const m of mats.slice(0, 2)) {
      const lots = k.stock.filter(s => s.name === m && s.volume != null && s.price != null)
      if (lots.length) out.push(`${cap(m)} as dr-scripts lists it for sale: ${lots.map(l => `${l.volume} volume for ${l.price}`).join(', ')} (in the shop's own coin).`)
    }
  }
  if (!out.length) {
    // "How do I make a fire" is not a question for the recipe list: the
    // "nothing by that name" line is for one that says recipe, craft or the like.
    if (!ctx.picked && !RECIPE_ASK.test(q)) return null
    const crafts = [...new Set(k.recipes.map(r => r.craft))]
    return {
      text: `dr-scripts' recipe list has no recipe the question names. It holds ${k.recipes.length} recipes in these crafts: ${crafts.map(c => `${c} (${k.recipes.filter(r => r.craft === c).length})`).join(', ')}. A recipe is found by its item's name, for example "a metal broadsword". Say so; do not guess it.`,
      nothing: true,
    }
  }
  if (actions.length || /;go2/.test(out.join('\n'))) out.push(walkNote(ctx))
  out.push('From dr-scripts\' recipe list: it says what a recipe takes, not the steps to make it.')
  return { text: out.join('\n'), actions, named: true }
}

// ── Spells and abilities ─────────────────────────────────────────────────────
const MAGIC = /\b(?:spells?|cast\w*|prep\w*|mana|cyclics?|rituals?|metamagic|spellbooks?|abilit\w+|forms?|berserks?|roars?|meditations?|magic)\b/i

function spellsNamed(spells: KnowSpell[], question: string): KnowSpell[] {
  const magic = MAGIC.test(question)
  const out: KnowSpell[] = []
  for (const s of [...spells].sort((a, b) => b.name.length - a.name.length)) {
    if (!says(question, s.name)) continue
    // A one-word name is also an everyday word (Bless, Heal, Bear, Focus): it
    // counts beside a magic word, or written with its capital mid-sentence.
    const oneWord = !/\s/.test(s.name)
    const capital = new RegExp(`[a-z,;:] ${s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(question)
    if (oneWord && !magic && !capital) continue
    // "Fire Shard" is not also "Fire".
    if (out.some(o => says(o.name, s.name))) continue
    out.push(s)
  }
  return out
}

function spellText(s: KnowSpell, known: string[] | null): string {
  const bits: string[] = []
  if (s.kind === 'ability') {
    bits.push(`${s.name}: a ${s.guild ?? ''} ${s.type ?? 'ability'}`.replace(/\s+/g, ' ') + '.')
    if (s.command) bits.push(`Its command is \`${s.command}\`.`)
  } else {
    bits.push(`${s.name}: ${s.guild ? `a ${s.guild} spell` : 'a spell any magic user can learn'}${s.metamagic ? ' (metamagic)' : ''}.`)
    if (s.type || s.skill) bits.push(`Type: ${s.type ?? s.skill}${s.skill && s.type && s.skill.toLowerCase() !== s.type ? ` (skill: ${s.skill})` : ''}.`)
    if (s.manaType) bits.push(`Mana: ${s.manaType === 'ap' ? 'any' : s.manaType}.`)
    if (s.book) bits.push(`Spellbook: ${s.book}${s.tier ? `, ${s.tier} tier` : ''}${s.signature ? ', a signature spell' : ''}.`)
    if (s.abbrev) bits.push(`Abbreviation: ${s.abbrev}.`)
    bits.push(`Cyclic: ${s.cyclic ? 'yes' : 'no'}. Ritual: ${s.ritual ? 'yes' : 'no'}.`)
  }
  if (known) bits.push(known.some(k => k.toLowerCase() === s.name.toLowerCase()) ? 'The character knows it (per Lich).' : 'The character has not learned it (per Lich).')
  return bits.join(' ')
}

function spellReading(ctx: BookCtx): BookReading | null {
  const spells = ctx.know.spells
  if (!spells.length) return { text: 'dr-scripts\' spell file (base-spells.yaml) could not be read, so its spell data is not known.', nothing: true }
  const known = ctx.lich ? ctx.lich.knownSpells : null
  const named = spellsNamed(spells, ctx.question)
  if (named.length) {
    return {
      text: [...named.slice(0, 4).map(s => spellText(s, known && known.length ? known : null)),
        'This is everything dr-scripts\' data holds on it. What it does in play is not in the data: say so, and that the game\'s wiki has it.'].join('\n'),
      named: true, wiki: named[0].name,
    }
  }
  if (!ctx.picked) return null
  // Nothing named: what the character knows, sorted by skill.
  if (!known) return { text: 'Which spells and abilities the character knows is read from Lich, and this character is not connected through Lich, so they cannot be sorted. Say so; do not guess it.', nothing: true }
  if (!known.length) return { text: 'Lich has no spell or ability on record for this character yet. Typing SPELLS (or ABILITIES for a Barbarian) fills it.', nothing: true }
  const byName = new Map(spells.map(s => [s.name.toLowerCase(), s]))
  const groups = new Map<string, string[]>()
  const unknown: string[] = []
  for (const name of known) {
    const s = byName.get(name.toLowerCase())
    if (!s) { unknown.push(name); continue }
    const key = s.kind === 'ability' ? cap(s.type ?? 'ability') : s.metamagic ? 'Metamagic' : cap(s.skill ?? s.type ?? 'Other')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(`${s.name}${s.cyclic ? ' (cyclic)' : ''}${s.ritual ? ' (ritual)' : ''}`)
  }
  const out = [`What ${ctx.character} knows (${known.length}, from Lich), sorted by dr-scripts' data on each:`]
  for (const [g, names] of [...groups].sort((a, b) => b[1].length - a[1].length)) out.push(`- ${g} (${names.length}): ${names.join(', ')}.`)
  if (unknown.length) out.push(`- Not in dr-scripts' data (${unknown.length}): ${list(unknown, 20)}.`)
  // Cyclic is a spell's property: not said of a list that is all abilities.
  if (known.some(n => byName.get(n.toLowerCase())?.kind === 'spell')) {
    const cyc = known.filter(n => byName.get(n.toLowerCase())?.cyclic)
    out.push(cyc.length ? `Cyclic among them: ${cyc.join(', ')}.` : 'None of them is cyclic.')
  }
  return { text: out.join('\n') }
}

// ── Stealing ─────────────────────────────────────────────────────────────────
// "Thievery", never "thieves": "where is the Thieves' guild" is a place question.
const STEAL = /\b(?:steal\w*|stole|thievery|shoplift\w*|pilfer\w*)\b/i

function stealReading(ctx: BookCtx): BookReading | null {
  const all = ctx.know.stealing
  if (!all.length) return { text: 'dr-scripts\' stealing file (base-stealing.yaml) could not be read, so what can be stolen is not known.', nothing: true }
  const towns = [...new Set(all.map(s => s.town))]
  const named = townNamed(towns.map(name => ({ name })), ctx.question)?.name
  const rank = rankOf(ctx, 'Thievery')
  const pool = named ? all.filter(s => s.town === named) : all
  const out: string[] = []
  if (!rank) {
    out.push('The character\'s Thievery ranks are not known right now (Lich did not answer and the Experience window is not showing Thievery), so the list cannot be held against them. Typing EXP ALL fills it.')
    out.push(`dr-scripts lists ${all.length} items to steal: ${towns.map(t => `${t} (${all.filter(s => s.town === t).length})`).join(', ')}.`)
    return { text: out.join('\n'), nothing: true }
  }
  out.push(`Thievery: ${rank.rank} ranks (from ${rank.from}).`)
  const ranged = pool.filter(s => s.lo != null && s.hi != null)
  const fit = ranged.filter(s => rank.rank >= s.lo! && rank.rank <= s.hi!).sort((a, b) => far(ctx, [a.room]) - far(ctx, [b.room]))
  const where = named ? ` in ${named}` : ''
  out.push(`For each item, dr-scripts' steal script recorded the Thievery ranks at which taking it taught well. At ${rank.rank} ranks, ${fit.length} of the ${ranged.length} items with a recorded range${where} ${fit.length === 1 ? 'is' : 'are'} in range${times(ctx) && fit.length ? ', NEAREST FIRST' : ''}${fit.length ? ':' : '.'}`)
  const actions: SageAction[] = []
  for (const s of fit.slice(0, 8)) {
    out.push(`- ${s.item}${s.in ? ` (${s.in})` : ''}, ${s.town}: ranks ${s.lo}-${s.hi}${s.pawnable ? ', can be pawned' : ''}: ${place(ctx, s.room)}`)
    if (ctx.onLich && actions.length < 2 && !actions.some(a => a.command === `;go2 ${s.room}`)) actions.push(walkAction(ctx, `${s.item}, ${s.town}`, s.room))
  }
  if (fit.length > 8) out.push(`…and ${fit.length - 8} more in range.`)
  if (!fit.length) {
    const above = ranged.filter(s => s.lo! > rank.rank).sort((a, b) => a.lo! - b.lo!)[0]
    const below = ranged.filter(s => s.hi! < rank.rank).sort((a, b) => b.hi! - a.hi!)[0]
    if (above) out.push(`The next one up: ${above.item}, ${above.town} (ranks ${above.lo}-${above.hi}).`)
    if (below) out.push(`The last one outgrown: ${below.item}, ${below.town} (ranks ${below.lo}-${below.hi}).`)
  }
  out.push('These ranges were recorded on other characters by the script, so they are a guide, not a promise. Stealing can get the character arrested.')
  if (fit.length) out.push(walkNote(ctx))
  return { text: out.join('\n'), actions, named: !!named, rooms: fit.length > 0 }
}

// ── Anatomy charts ───────────────────────────────────────────────────────────
const CHARTS = /\b(?:anatomy|charts?|compendiums?)\b/i

function chartReading(ctx: BookCtx): BookReading | null {
  const charts = ctx.know.charts
  if (!charts.length) return { text: 'dr-scripts\' anatomy chart file (base-anatomy-charts.yaml) could not be read.', nothing: true }
  const rank = rankOf(ctx, 'Scholarship')
  const named = charts.filter(c => saysLoose(ctx.question, c.creature)).sort((a, b) => b.creature.length - a.creature.length).slice(0, 3)
  const out: string[] = []
  if (!rank) out.push('The character\'s Scholarship ranks are not known right now (Lich did not answer and the Experience window is not showing Scholarship). Typing EXP ALL fills it.')
  else out.push(`Scholarship: ${rank.rank} ranks (from ${rank.from}).`)
  for (const c of named) out.push(`The ${c.creature} chart takes ${c.scholarship} Scholarship${rank ? `: the character ${rank.rank >= c.scholarship ? 'can' : 'cannot yet'} study it` : ''}.`)
  if (rank) {
    const can = charts.filter(c => c.scholarship <= rank.rank).sort((a, b) => b.scholarship - a.scholarship)
    out.push(`${can.length} of the ${charts.length} anatomy charts dr-scripts lists are within reach.`)
    if (can.length) out.push(`The hardest within reach (the ones its first-aid script studies first): ${can.slice(0, 6).map(c => `${c.creature} (${c.scholarship})`).join(', ')}.`)
    const next = charts.filter(c => c.scholarship > rank.rank).sort((a, b) => a.scholarship - b.scholarship)[0]
    out.push(next ? `The next to open up: ${next.creature}, at ${next.scholarship} Scholarship.` : 'Every chart in the list is within reach.')
  } else {
    const sorted = [...charts].sort((a, b) => a.scholarship - b.scholarship)
    out.push(`The list has ${charts.length} charts, from ${sorted[0].creature} (${sorted[0].scholarship} Scholarship) to ${sorted[sorted.length - 1].creature} (${sorted[sorted.length - 1].scholarship}).`)
  }
  return { text: out.join('\n'), named: named.length > 0, nothing: !rank && !named.length }
}

// ── Constellations ───────────────────────────────────────────────────────────
const SKY = /\b(?:constellations?|observ\w*|telescopes?|astrolog\w*|predict\w*|heavens|planets?)\b/i
// SKY says the book might hold it; this says the question is about observing
// the sky ("is anyone observing me" and "predict the weather" are not).
const SKY_ASK = /\b(?:constellations?|astrolog\w*|planets?|heavens|prediction pools?|(?:need|use|with|without) a telescope|telescopes?\b.{0,40}\b(?:need\w*|observ\w*|see)|(?:what|which|when|can i|could i|able to)\b.{0,24}\bobserve\b|observ\w*\b.{0,40}\b(?:sky|stars?|sun|moons?|planets?|constellations?|circle))\b/i
const POOLS = ['Offense', 'Defense', 'Survival', 'Magic', 'Lore']

function constellationReading(ctx: BookCtx): BookReading | null {
  const all = ctx.know.constellations
  if (!all.length) return { text: 'dr-scripts\' constellation file (base-constellations.yaml) could not be read.', nothing: true }
  const circle = ctx.lich?.circle
  const guild = guildOf(ctx)
  const named = all.filter(c => says(ctx.question, c.name) && (c.name.length > 5 || SKY.test(ctx.question))).slice(0, 3)
  const pool = POOLS.find(p => says(ctx.question, p))
  if (!ctx.picked && !named.length && !SKY_ASK.test(ctx.question)) return null
  const out: string[] = []
  if (guild && !/^moon mage$/i.test(guild)) out.push(`Observing the sky for predictions is a Moon Mage ability, and the character is a ${guild}. The list below is the Moon Mage's.`)
  for (const c of named) {
    out.push(`${c.name}: can be observed from circle ${c.circle}${c.telescope ? ', and needs a telescope' : ', with no telescope needed'}. It feeds the prediction pool${c.pools.length === 1 ? '' : 's'}: ${c.pools.join(', ') || 'none listed'}.${circle != null ? ` At circle ${circle} the character ${circle >= c.circle ? 'can' : 'cannot yet'} observe it.` : ''}`)
  }
  if (circle == null) {
    out.push('The character\'s circle is not known right now (it is read from Lich), so the list cannot be held against it.')
    out.push(`dr-scripts lists ${all.length} bodies, from circle ${Math.min(...all.map(c => c.circle))} to circle ${Math.max(...all.map(c => c.circle))}.`)
    return { text: out.join('\n'), named: named.length > 0, nothing: !named.length }
  }
  const can = all.filter(c => c.circle <= circle && (!pool || c.pools.includes(pool)))
  const bare = can.filter(c => !c.telescope), scope = can.filter(c => c.telescope)
  out.push(`At circle ${circle}, ${can.length} of the ${all.length} bodies in dr-scripts' astrology list can be observed${pool ? ` that feed the ${pool} pool` : ''}.`)
  out.push(`With no telescope (${bare.length}): ${list(bare.sort((a, b) => b.circle - a.circle).map(c => c.name), 14) || 'none'}.`)
  out.push(`With a telescope (${scope.length}): ${list(scope.sort((a, b) => b.circle - a.circle).map(c => c.name), 14) || 'none'}.`)
  const next = all.filter(c => c.circle > circle).sort((a, b) => a.circle - b.circle)[0]
  out.push(next ? `The next to open up: ${next.name}, at circle ${next.circle}.` : 'Every body in the list is within reach.')
  out.push('Which of them is in the sky right now is not in this data.')
  return { text: out.join('\n'), named: named.length > 0 }
}

// ── Theurgy ──────────────────────────────────────────────────────────────────
const THEURGY = /\b(?:theurg\w*|immortals?|aspects?|altars?|communes?|communing|holy water|incense|primers?)\b/i
// Without an Immortal's name, the question must be about theurgy itself
// ("what aspect of combat" and "where is the nearest altar" are not).
const THEURGY_ASK = /\b(?:theurg\w*|immortals?|favor altars?|communes?|communing|holy water|incense|primers?)\b/i

function theurgyReading(ctx: BookCtx): BookReading | null {
  const th = ctx.know.theurgy
  if (!th.aspects.length && !th.towns.length) return { text: 'dr-scripts\' theurgy file (base-theurgy.yaml) could not be read.', nothing: true }
  const q = ctx.question
  const immortals = [...new Set([...th.aspects.map(a => a.immortal), ...th.towns.flatMap(t => t.altars.map(a => a.immortal))])]
  const named = immortals.filter(i => says(q, i) || says(q, `${i}'s`)).slice(0, 2)
  if (!ctx.picked && !named.length && !THEURGY_ASK.test(q)) return null
  const out: string[] = []
  const actions: SageAction[] = []
  let rooms = false
  for (const im of named) {
    const aspect = th.aspects.find(a => a.immortal === im)?.aspect
    out.push(aspect ? `${im}'s aspect is the ${aspect}.` : `dr-scripts lists no aspect for ${im}.`)
    const altars = th.towns.flatMap(t => t.altars.filter(a => a.immortal === im).map(a => ({ ...a, town: t.town }))).sort((a, b) => far(ctx, [a.room]) - far(ctx, [b.room]))
    if (altars.length) {
      out.push(`Favor altars to ${im}${times(ctx) ? ', nearest first' : ''}:`)
      for (const a of altars.slice(0, 5)) out.push(`- ${a.town}${a.adjective ? ` (the ${a.adjective} altar)` : ''}: ${place(ctx, a.room)}`)
      rooms = true
      if (ctx.onLich && actions.length < 2) actions.push(walkAction(ctx, `${im}'s altar, ${altars[0].town}`, altars[0].room))
    } else out.push(`dr-scripts lists no favor altar to ${im}.`)
  }
  // A supply the question names: where it is sold, with the price.
  const supplies = [...new Set(th.towns.flatMap(t => t.shops.filter(s => s.price != null).map(s => s.what)))]
  const supply = supplies.filter(s => saysLoose(q, s)).slice(0, 2)
  for (const s of supply) {
    const sold = th.towns.flatMap(t => t.shops.filter(x => x.what === s && x.price != null).map(x => ({ ...x, town: t.town }))).sort((a, b) => far(ctx, [a.room]) - far(ctx, [b.room]))
    out.push(`${s} for theurgy${times(ctx) ? ', nearest first' : ''}:`)
    for (const x of sold.slice(0, 4)) out.push(`- ${x.town}, listed price ${x.price}: ${place(ctx, x.room)}`)
    if (sold.length) rooms = true
    if (ctx.onLich && actions.length < 2 && sold.length) actions.push(walkAction(ctx, `${s}, ${sold[0].town}`, sold[0].room))
  }
  if (!out.length) {
    // Nothing named: the nearest town's altars and shops.
    const ranked = th.towns.map(t => ({ t, d: far(ctx, [...t.altars.map(a => a.room), ...t.shops.map(s => s.room)]) })).sort((a, b) => a.d - b.d)
    const town = townNamed(th.towns.map(t => ({ name: t.town, t })), q)?.t ?? ranked[0]?.t
    if (!town) return null
    out.push(`Theurgy in ${town.town}, from dr-scripts' list:`)
    if (town.altars.length) out.push(`- Favor altars to ${town.altars.length} Immortals: ${list(town.altars.map(a => a.immortal), 10)}. Ask about one by name for its room.`)
    for (const s of town.shops.slice(0, 10)) out.push(`- ${s.what}${s.price != null ? `, listed price ${s.price}` : ''}: ${place(ctx, s.room)}`)
    rooms = town.shops.length > 0
    out.push(`dr-scripts lists the aspect of ${th.aspects.length} Immortals. Ask about one by name.`)
  }
  if (rooms) out.push(walkNote(ctx))
  return { text: out.join('\n'), actions, named: named.length > 0 || supply.length > 0, rooms }
}

// ── Locks and traps ──────────────────────────────────────────────────────────
const PICKING = /\b(?:traps?|trapped|disarm\w*|lock ?pick\w*|pick(?:ing)? (?:the|this|a|that) (?:lock|box|chest|coffer|trunk|strongbox|casket|skippet|crate|caddy)|how hard is (?:this|the|that) (?:lock|trap))\b/i

// PICKING says the book might hold it; this says the question is about the
// box in front of the player ("can I trap a rat" is not).
const TRAP_ASK = /\b(?:disarm\w*|trapped|(?:what|which)\b.{0,16}\b(?:traps?|locks?)\b|(?:traps?|locks?)\b.{0,24}\b(?:this|box|chest|coffer|trunk|strongbox|casket|skippet|crate|caddy)\b|(?:this|that|the) (?:trap|lock)\b|how hard\b|pick(?:ing)? (?:the|this|a|that) )/i
const LOCKPICKS = /\block ?picks?\b/i

function pickingReading(ctx: BookCtx): BookReading | null {
  const p = ctx.know.picking
  if (!p.traps.length && !p.lockLadder.length) return { text: 'dr-scripts\' lockpicking file (base-picking.yaml) could not be read.', nothing: true }
  const boxAsked = ctx.picked || TRAP_ASK.test(ctx.question)
  const priceAsked = LOCKPICKS.test(ctx.question) && p.lockpicks.length > 0
  if (!boxAsked && !priceAsked) return null
  const prices = () => {
    const towns = [...new Set(p.lockpicks.map(l => l.town))]
    return `Lockpick prices dr-scripts lists: ${towns.map(t => `${t}: ${p.lockpicks.filter(l => l.town === t).map(l => `${l.kind} ${l.price}`).join(', ')}`).join('; ')}.`
  }
  // About lockpicks alone: the prices, and nothing about a box nobody asked about.
  if (!boxAsked) return { text: `${prices()} Where they are sold is not in this file.` }
  const lines = ctx.snap ? momentLines(ctx.snap).lines : []
  // Newest first: the box in front of the player is the last one described.
  const newest = [...lines].reverse().map(l => l.toLowerCase())
  const firstAt = (phrase: string) => newest.findIndex(l => l.includes(phrase.toLowerCase()))
  const best = <T,>(entries: T[], phrase: (e: T) => string): { e: T; at: number } | null => {
    let hit: { e: T; at: number } | null = null
    for (const e of entries) { const at = firstAt(phrase(e)); if (at >= 0 && (!hit || at < hit.at)) hit = { e, at } }
    return hit
  }
  const out: string[] = []
  const trap = best(p.traps, t => t.look)
  out.push(trap
    ? `The newest trap description in the game text matches dr-scripts' description of ${/^[aeiou]/i.test(trap.e.name) ? 'an' : 'a'} ${trap.e.name.toUpperCase()} trap ("${trap.e.look}").`
    : `No trap description from dr-scripts' list is in the recent game text. DISARM IDENTIFY on the box prints one. The list knows ${p.traps.length} kinds: ${list(p.traps.map(t => t.name), 30)}.`)
  const rung = (ladder: string[], what: string) => {
    const hit = best(ladder.map((text, i) => ({ text, i })), x => x.text)
    if (hit) out.push(`The game's last appraisal of the ${what} ("${hit.e.text}…") is step ${hit.e.i + 1} of ${ladder.length} on its ladder, where 1 is the easiest and ${ladder.length} the hardest.`)
    else out.push(`No appraisal of a ${what} is in the recent game text.`)
  }
  if (p.trapLadder.length) rung(p.trapLadder, 'trap')
  if (p.lockLadder.length) rung(p.lockLadder, 'lock')
  if (priceAsked) out.push(prices())
  out.push('What the trap does when it goes off is not in this data.')
  return { text: out.join('\n'), named: !!trap, nothing: !trap && !priceAsked && !/step \d/.test(out.join(' ')) }
}

// ── Skill sets and creature kinds ────────────────────────────────────────────
const REFERENCE = /\b(?:skill ?sets?|primary magic|undead|constructs?)\b/i

function referenceReading(ctx: BookCtx): BookReading | null {
  const ref = ctx.know.reference
  if (!ref.skillsets.length && !ref.undead.length) return { text: 'dr-scripts\' skill and creature lists (base-skills.yaml, base-mobs.yaml) could not be read.', nothing: true }
  const q = ctx.question
  const wants = REFERENCE.test(q)
  if (!ctx.picked && !wants) return null
  const out: string[] = []
  let named = false
  const sets = ref.skillsets.filter(s => says(q, s.set) && /\bskill ?sets?\b|\bskills\b/i.test(q))
  for (const s of sets) { out.push(`The ${s.set} skill set: ${s.skills.join(', ')}.`); named = true }
  for (const s of ref.skillsets) for (const skill of s.skills) if (says(q, skill) && /\bskill ?set\b/i.test(q)) { out.push(`${skill} is in the ${s.set} skill set.`); named = true }
  if (/\bprimary magic\b/i.test(q)) {
    const guild = guildOf(ctx)
    const mine = guild ? ref.primaryMagic.find(p => p.guild.toLowerCase() === guild.toLowerCase()) : undefined
    out.push(mine ? `For a ${mine.guild}, Primary Magic is ${mine.skill}.` : `Primary Magic by guild: ${ref.primaryMagic.map(p => `${p.guild}: ${p.skill}`).join('; ')}.`)
    named = true
  }
  if (/\b(?:undead|constructs?)\b/i.test(q) || ctx.picked) {
    out.push(`Creature names dr-scripts counts as undead: ${ref.undead.join(', ') || 'none listed'}. As constructs: ${ref.constructs.join(', ') || 'none listed'}. The lists are short: a creature not on them may still be either.`)
    const here = (ctx.snap?.room.creatures ?? '').toLowerCase()
    if (here) {
      const u = ref.undead.filter(n => here.includes(n)), c = ref.constructs.filter(n => here.includes(n))
      out.push(u.length || c.length ? `In the room now: ${[u.length ? `undead: ${u.join(', ')}` : '', c.length ? `construct: ${c.join(', ')}` : ''].filter(Boolean).join('; ')}.` : 'No creature in the room now is on either list.')
    }
  }
  if (!out.length) {
    out.push(`The skill sets: ${ref.skillsets.map(s => `${s.set} (${s.skills.length} skills)`).join(', ')}.`)
  }
  return { text: out.join('\n'), named }
}

// ── The books ────────────────────────────────────────────────────────────────

export const SAGE_BOOKS: SageBook[] = [
  { id: 'town', label: 'This town: its coin and services', about: ['places', 'money'], fetch: ['lich', 'world'], personal: true, places: true,
    joins: "The character's room on Lich's map (to tell which town it is and the nearest room of each service) and the character's guild (to point out its guild leader).",
    examples: ["What currency does Shard use?","What services does this town have?"],
    returns: 'The town the character is in (or one you name): its currency, the money exchange and its fee, every service dr-scripts lists with its room, the guild leaders, and the attribute training rooms.',
    wants: q => TOWN.test(q), read: townReading },
  { id: 'remedies', label: 'What heals each wound', about: ['injuries', 'places'], fetch: ['world'], personal: true, places: true,
    joins: "The character's wounds and scars as the game client shows them, and the map's shop list (base-healingherbs.yaml) for the nearest shop selling each herb.",
    examples: ["What heals my arm?","What is jadice flower used for?"],
    returns: 'For each wounded or scarred body part (the character\'s own, or one you name): the herbs and made remedies dr-scripts uses for it, and the nearest shop selling each herb with its listed price.',
    wants: q => REMEDY.test(q), read: remedyReading },
  { id: 'scripthelp', label: 'dr-scripts settings', about: ['scripts'], fetch: ['lich'], personal: true,
    joins: "The Lich scripts running now (from Lich, else the Lich Scripts panel).",
    examples: ["What does the safe_room setting do?","What settings does combat-trainer use?"],
    returns: 'dr-scripts\' own description of a script setting named in the question (what it does, an example, which scripts read it), the settings a named script reads, or the settings read by the scripts running now.',
    wants: q => HAS_UNDERSCORED.test(q.toLowerCase()) || SCRIPT_HELP.test(q) || SCRIPT_NAMED.test(q), read: scriptHelpReading },
  { id: 'recipes', label: 'Crafting recipes', about: ['crafting', 'places'], fetch: ['lich', 'world'], personal: true,
    joins: "The map, for the nearest shop selling each part, and the character's Outdoorsmanship ranks for an alchemy herb.",
    examples: ["What do I need to make a metal broadsword?","What is the recipe for blister cream?"],
    returns: 'A recipe named in the question: its craft and discipline, the chapter of the craft book, how much material it takes, its parts and herbs, whether it can be a work order, where each part is sold, and for an alchemy herb what it prepares into and the Outdoorsmanship it takes to forage.',
    wants: q => RECIPE.test(q), read: recipeReading },
  { id: 'spells', label: 'Spell and ability data', about: ['magic'], fetch: ['lich'], personal: true,
    joins: "The spells and abilities the character knows, from Lich.",
    examples: ["Is Abandoned Heart a cyclic spell?","What spellbook is Shadows in?"],
    returns: 'A spell or ability named in the question: guild, skill, mana type, spellbook and tier, abbreviation, cyclic or ritual, and whether the character knows it. With none named: everything the character knows, sorted by skill. Not what a spell does.',
    wants: q => MAGIC.test(q), read: spellReading },
  { id: 'stealing', label: 'What can be stolen at your ranks', about: ['skills', 'places'], fetch: ['lich', 'world'], personal: true, places: true,
    joins: "The character's Thievery ranks (from Lich, else the Experience window) and the map, to put the nearest first.",
    examples: ["What can I steal?","What can I steal in Shard?"],
    returns: 'The items dr-scripts lists to steal whose recorded Thievery range holds the character\'s ranks, nearest first, each with its room; or the nearest ones above and below when none fits.',
    wants: q => STEAL.test(q), read: stealReading },
  { id: 'charts', label: 'Anatomy charts for your Scholarship', about: ['skills'], fetch: ['lich'], personal: true,
    joins: "The character's Scholarship ranks (from Lich, else the Experience window).",
    examples: ["Which anatomy charts can I study?"],
    returns: 'How many anatomy charts the character\'s Scholarship reaches, the hardest within reach, the next to open up, and the requirement of any chart named.',
    wants: q => CHARTS.test(q), read: chartReading },
  { id: 'constellations', label: 'What can be observed at your circle', about: ['skills', 'sky'], fetch: ['lich'], personal: true,
    joins: "The character's circle and guild, from Lich.",
    examples: ["What can I observe?","When can I observe Morleena?"],
    returns: 'The suns, moons, planets and constellations a Moon Mage of the character\'s circle can observe, with and without a telescope, the next to open up, and the circle, telescope need and prediction pools of any one named.',
    wants: q => SKY.test(q), read: constellationReading },
  { id: 'theurgy', label: 'Immortals, altars and theurgy supplies', about: ['places'], fetch: ['world'], personal: false, places: true,
    joins: "The map, for the nearest altar or shop.",
    examples: ["Where is Kertigen's favor altar?","Where do I buy incense for theurgy?"],
    returns: 'An Immortal named in the question: its aspect and the favor altars to it, nearest first. A theurgy supply named: where it is sold and its listed price. With neither: the nearest town\'s altars and supply shops.',
    wants: q => THEURGY.test(q), read: theurgyReading },
  { id: 'picking', label: 'The trap or lock in front of you', about: ['moment'], fetch: [], recent: true, personal: true,
    joins: "The last few minutes of game text, for the trap's description and the game's appraisal of the lock or trap.",
    examples: ["What trap is this?","How much are lockpicks?"],
    returns: 'Which kind of trap the newest trap description in the game text matches, and where the game\'s last appraisal of a lock or trap sits on its ladder from easiest to hardest. Lockpick prices by town when asked.',
    wants: q => PICKING.test(q), read: pickingReading },
  { id: 'reference', label: 'Skill sets and creature kinds', about: ['skills', 'creatures'], fetch: ['lich'], personal: true,
    joins: "The character's guild (for its primary magic) and the creatures in the room.",
    examples: ["What skill set is Evasion in?","Is a skeleton undead?"],
    returns: 'Which skill set a skill belongs to, the skills in a set, what a guild\'s primary magic is called, and which creature names dr-scripts counts as undead or constructs.',
    wants: q => REFERENCE.test(q), read: referenceReading },
]

const BOOK_BY_ID = new Map(SAGE_BOOKS.map(b => [b.id, b]))
export function sageBook(id: KnowBookId): SageBook | undefined { return BOOK_BY_ID.get(id) }

/** Read one book. A book that throws says nothing: one bad file must not cost the answer. */
export function readBook(id: KnowBookId, ctx: BookCtx): BookReading | null {
  try { return BOOK_BY_ID.get(id)?.read(ctx) ?? null } catch { return null }
}

/** By its words alone: which books might hold this question's answer? A
 *  question about Lichborne itself reaches only the script-settings book (a
 *  name with an underscore is never a part of Lichborne). */
export function booksWanted(question: string, client = false): SageBook[] {
  return SAGE_BOOKS.filter(b => (!client || b.id === 'scripthelp') && b.wants(question))
}

/** What the wanted books need fetched beside the knowledge itself. */
export function knowledgeFetch(question: string, client = false): { any: boolean; lich: boolean; world: boolean } {
  const books = booksWanted(question, client)
  return { any: books.length > 0, lich: books.some(b => b.fetch.includes('lich')), world: books.some(b => b.fetch.includes('world')) }
}

export interface KnowledgePack { book: SageBook; reading: BookReading }

/** Does the question name a dr-scripts script setting, or ask about script
 *  settings? Such a question is never game lore ("what does safe_room do"). */
export function asksScriptSetting(question: string): boolean {
  return BOOK_BY_ID.get('scripthelp')!.wants(question)
}

/** Free chat: the readings of the books a question is for, two at most. */
export function knowledgePacks(ctx: BookCtx, client = false): KnowledgePack[] {
  const out: KnowledgePack[] = []
  for (const book of booksWanted(ctx.question, client)) {
    const reading = readBook(book.id, ctx)
    // A question about Lichborne that happens to hold a name with an
    // underscore: "no such dr-scripts setting" belongs beside it only when it
    // is about scripts at all.
    if (client && reading?.nothing && !reading.named && !/\b(?:settings?|yaml|scripts?|lic)\b/i.test(ctx.question)) continue
    if (reading && reading.text.trim()) out.push({ book, reading })
    if (out.length >= 2) break
  }
  return out
}

// The books that hold NAMED things a lore question can be about ("what does
// Fire Shard do", "what is a hilt for").
const LORE_BOOKS: KnowBookId[] = ['spells', 'remedies', 'recipes', 'theurgy', 'charts', 'constellations']
// Books whose entries have names nothing else is called (a spell, "jadice"):
// the name alone says the question is theirs.
const NAMED_ALONE = new Set<KnowBookId>(['spells', 'remedies'])

/**
 * A lore question ("what does X do") that names something in the data: what
 * the data holds on it. Null when it names nothing here. The caller shows it
 * as it is, with the wiki one click away: no model words it.
 */
export function loreReading(ctx: BookCtx): KnowledgePack | null {
  for (const id of LORE_BOOKS) {
    // A spell or a herb is named by its name alone. The other books match on
    // common nouns ("shards" is a carving recipe), so the question must also
    // be one for that book by its words.
    if (!NAMED_ALONE.has(id) && !BOOK_BY_ID.get(id)!.wants(ctx.question)) continue
    const reading = readBook(id, { ...ctx, picked: false })
    // For a remedy, only a herb or remedy named: a body part is not lore.
    if (id === 'remedies' && !reading?.wiki) continue
    if (reading?.named && !reading.nothing) return { book: BOOK_BY_ID.get(id)!, reading }
  }
  return null
}

/** Every base file, with what is taken from it and whether it was read just
 *  now: the picked question "Which dr-scripts files does Sage read?". */
export function dataFilesText(files: KnowFile[] | null): string {
  const state = new Map((files ?? []).map(f => [f.file, f]))
  const line = (f: typeof LICH_DATA_FILES[number]) => {
    const st = state.get(f.file)
    const read = f.book
      ? st ? (st.missing ? 'NOT FOUND on this computer' : st.error ? `could not be read (${st.error})` : `read: ${st.entries} entries`) : (f.places ? 'read by the map' : 'not checked')
      : f.places ? 'read by the map' : 'not read'
    return `- ${f.file} (${read}): ${f.holds}${f.leftOut ? ` Left out: ${f.leftOut}` : ''}`
  }
  const used = LICH_DATA_FILES.filter(f => f.places || f.book)
  const unused = LICH_DATA_FILES.filter(f => !f.places && !f.book)
  return [
    `dr-scripts keeps its data in Lich's scripts/data folder. Lichborne reads ${used.length} of its ${LICH_DATA_FILES.length} base files, only when a question or a map needs them, and never writes there.`,
    'Read:', ...used.map(line),
    'Not read:', ...unused.map(line),
  ].join('\n')
}
