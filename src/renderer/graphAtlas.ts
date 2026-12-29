// Graph map atlas — what is where, and how far (v1.1.0, DESIGN §19.20)
//
// Pure helpers behind the Graph map's Find box. No React, no window.
//
// FIND: `buildAtlas` merges two sources into one list of "things", each a name
// and the Lich room ids that have it:
//   - rows main read from Lich's data files (hunting grounds, forage, town
//     services, shrines, mining, lumber, practice spots) — `MapDataRow`;
//   - the Lich map's own room `tags` (minus bookkeeping tags).
// A tag that names the same thing as a data row ("plague_wraiths", "jadice
// flower") is folded into that row, so nothing is listed twice. With no data
// files at all the atlas is just the tags, and still works.
//
// TRAVEL TIME: `travelTimes` is a shortest-path sweep over Lich's own links and
// their travel times from one room. It only RANKS rooms (which found room is
// nearest, for Find's Go button); the seconds are too rough to show, so the
// Travel time lens that coloured rooms by them was removed during v1.1.0
// testing. It never walks anyone (Lich's go2 does that). A link whose time Lich works out with a
// script snippet (premium, guild or quest routes) can't be known here, since
// Lichborne runs no scripts, so those links are left out and counted.
//
// Every room id here is a LICH id (the map's `id`), not the game's uid.

import type { LichRoom } from './components/panels/mapTypes'
import type { MapDataCategory, MapDataRow } from '../shared/types'
import { runSliced, runSync, type Steps } from './timeSlice'

export type ThingCategory = MapDataCategory | 'tag' | 'alias'

export interface Thing {
  id:       string
  category: ThingCategory
  name:     string
  town?:    string
  rooms:    number[]
  note?:    string
  /** A climbing spot: what you climb ("oak tree"). */
  target?:  string
  /** A hunting ground: the notes dr-scripts' file carries on it. Read by Sage. */
  info?:    string
}

export interface Atlas {
  things:    Thing[]
  byId:      Map<string, Thing>
  /** Lich room id → the things found there. */
  inRoom:    Map<number, Thing[]>
  /** Which categories came from Lich's data files (the rest is map tags only). */
  fromFiles: Set<ThingCategory>
}

export const CATEGORY_LABEL: Record<ThingCategory, string> = {
  hunting: 'Hunting ground', forage: 'Forage', town: 'Town service', shrine: 'Shrine',
  mining: 'Mining', lumber: 'Lumber', climbing: 'Climbing', swimming: 'Swimming', tag: 'Lich tag',
  crafting: 'Crafting', shop: 'Shop', art: 'Art to study', alias: 'Genie alias',
}

// Listing order when two things match a search equally well.
const CATEGORY_RANK: Record<ThingCategory, number> = {
  town: 0, hunting: 1, forage: 2, shrine: 3, mining: 4, lumber: 5, climbing: 6, swimming: 7, tag: 8,
  crafting: 9, shop: 10, art: 11, alias: 12,
}

/** One spelling for comparing names: lower case, "_" as a space, single spaces. */
export function thingKey(s: string): string {
  return s.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
}

// Tags that are the map's own bookkeeping, not something to look for.
const SKIP_TAG = /^(meta:|lich-map-|urchin-)/i

/** Build the atlas in one go. */
export function buildAtlas(rows: readonly MapDataRow[], lichRooms: Iterable<LichRoom>): Atlas {
  return runSync(atlasSteps(rows, lichRooms))
}

/** The same, in slices of about BUDGET_MS so the window keeps drawing (timeSlice.ts). */
export function buildAtlasAsync(rows: readonly MapDataRow[], lichRooms: Iterable<LichRoom>, pause?: () => Promise<void>): Promise<Atlas> {
  return runSliced(atlasSteps(rows, lichRooms), pause)
}

function* atlasSteps(rows: readonly MapDataRow[], lichRooms: Iterable<LichRoom>): Steps<Atlas> {
  const byId = new Map<string, Thing>()
  const fromFiles = new Set<ThingCategory>()
  // Things a map tag may fold into: by name alone, town left out.
  // Each thing's rooms as a set while building: a forage item lists a thousand
  // rooms, and checking an array for each one was quadratic.
  const roomSets = new Map<Thing, Set<number>>()
  const addRoom = (t: Thing, id: number) => {
    let s = roomSets.get(t)
    if (!s) roomSets.set(t, s = new Set(t.rooms))
    if (!s.has(id)) { s.add(id); t.rooms.push(id) }
  }

  let step = 0
  for (const r of rows) {
    if ((++step & 63) === 0) yield
    if (!r.rooms?.length || !r.name) continue
    const id = `${r.category}:${thingKey(r.town ?? '')}:${thingKey(r.name)}`
    let t = byId.get(id)
    if (!t) {
      byId.set(id, t = { id, category: r.category, name: r.name, town: r.town, rooms: [], note: r.note, ...(r.target ? { target: r.target } : {}), ...(r.info ? { info: r.info } : {}) })
    }
    for (const room of r.rooms) addRoom(t, room)
    fromFiles.add(r.category)
  }

  const tagRooms = new Map<string, { name: string; rooms: Set<number> }>()
  for (const room of lichRooms) {
    if ((++step & 1023) === 0) yield
    if (typeof room?.id !== 'number' || !room.tags?.length) continue
    for (const tag of room.tags) {
      if (typeof tag !== 'string' || !tag.trim() || SKIP_TAG.test(tag)) continue
      const key = thingKey(tag)
      let e = tagRooms.get(key)
      if (!e) tagRooms.set(key, e = { name: tag.replace(/_/g, ' ').trim(), rooms: new Set() })
      e.rooms.add(room.id)
    }
  }
  for (const [key, e] of tagRooms) {
    if ((++step & 127) === 0) yield
    // Every tag is its own entry, labelled Lich tag. None joins a file's entry
    // (v1.2.0, Sekmeht): the card's rows are dr-scripts' files only, which the
    // community keeps; Lich's tags are shown as written (the Lich tags row) and
    // found by Find.
    const id = `tag::${key}`
    byId.set(id, { id, category: 'tag', name: e.name, rooms: [...e.rooms] })
  }
  yield

  // Sort keys worked out once, not once per comparison.
  const keyOf = new Map<Thing, string>()
  for (const t of byId.values()) keyOf.set(t, thingKey(t.name))
  const things = [...byId.values()].sort((a, b) =>
    CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category] || keyOf.get(a)!.localeCompare(keyOf.get(b)!) || (a.town ?? '').localeCompare(b.town ?? ''))
  yield
  const inRoom = new Map<number, Thing[]>()
  for (const t of things) {
    if ((++step & 63) === 0) yield
    for (const id of t.rooms) {
      let l = inRoom.get(id)
      if (!l) inRoom.set(id, l = [])
      l.push(t)
    }
  }
  return { things, byId, inRoom, fromFiles }
}

/** "Gemshop · Crossing" / "Plague wraiths · ranks 90-130". */
export function thingLabel(t: Thing): string {
  return [t.name, t.town, t.note].filter(Boolean).join(' · ')
}

/** Things matching what was typed, best first. Every word typed must appear
 *  in the name, the town or the category; a name that STARTS with the text wins. */
export function searchAtlas(atlas: Atlas, query: string, limit = 12): Thing[] {
  const q = thingKey(query)
  if (!q) return []
  const words = q.split(' ')
  const scored: [number, Thing][] = []
  for (const t of atlas.things) {
    const name = thingKey(t.name), town = thingKey(t.town ?? ''), cat = CATEGORY_LABEL[t.category].toLowerCase()
    const hay = `${name} ${town} ${cat}`
    if (!words.every(w => hay.includes(w))) continue
    let score = 0
    if (name === q) score = 100
    else if (name.startsWith(q)) score = 80
    else if (name.split(' ').some(w => w.startsWith(words[0]))) score = 60
    else if (name.includes(q)) score = 40
    else score = 20
    // A real place beats a bare tag of the same quality; more rooms is a mild tiebreak.
    score -= CATEGORY_RANK[t.category]
    score += Math.min(4, Math.log10(t.rooms.length + 1))
    scored.push([score, t])
  }
  scored.sort((a, b) => b[0] - a[0] || thingKey(a[1].name).localeCompare(thingKey(b[1].name)) || (a[1].town ?? '').localeCompare(b[1].town ?? ''))
  return scored.slice(0, limit).map(e => e[1])
}

// ── Travel time ───────────────────────────────────────────────────────────────

export interface TravelTimes {
  /** Lich room id → seconds from the start, for every room that can be reached. */
  seconds: Map<number, number>
  /** Links left out because Lich works their time out with a script. */
  skipped: number
}

const DEFAULT_STEP = 0.2   // Lich's own default for a link with no time

/** Seconds from `fromId` to every room Lich can route to, by its own times.
 *  `scriptedCost`: count a link whose time Lich works out with a script (boats,
 *  premium, guild and quest routes) at this many seconds instead of leaving it
 *  out. For RANKING only (Go's nearest room): go2 itself runs those scripts, so
 *  leaving them out made whole regions look unreachable. A link Lich marks as
 *  closed (`null`) is always left out.
 *  `stopAt`: stop as soon as one of these rooms is reached. Rooms come off the
 *  queue nearest first, so that room IS the nearest of them, and the search
 *  needn't cover the whole world (a sweep of ~52k rooms ran on the window's
 *  thread each time you stopped with Find on). `seconds` then holds only the
 *  rooms reached so far. */
export function travelTimes(lichById: Map<number, LichRoom>, fromId: number, opts?: { scriptedCost?: number; stopAt?: ReadonlySet<number> }): TravelTimes {
  const scriptedCost = opts?.scriptedCost
  const stopAt = opts?.stopAt
  const seconds = new Map<number, number>()
  let skipped = 0
  if (!lichById.has(fromId)) return { seconds, skipped }
  // A small binary heap of [seconds, room id].
  const heap: [number, number][] = [[0, fromId]]
  const push = (e: [number, number]) => {
    heap.push(e)
    let i = heap.length - 1
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p }
  }
  const pop = (): [number, number] => {
    const top = heap[0], last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]; i = m
      }
    }
    return top
  }
  const best = new Map<number, number>([[fromId, 0]])
  while (heap.length) {
    const [d, id] = pop()
    if (seconds.has(id)) continue
    seconds.set(id, d)
    if (stopAt?.has(id)) break
    const room = lichById.get(id)
    if (!room?.wayto) continue
    for (const [destStr, cmd] of Object.entries(room.wayto)) {
      const dest = Number(destStr)
      if (seconds.has(dest) || !lichById.has(dest)) continue
      const raw = room.timeto?.[destStr] as unknown
      // A script snippet for the move or its time: Lich decides at run time.
      const scripted = typeof raw === 'string' || (typeof cmd === 'string' && cmd.trimStart().startsWith(';e') && typeof raw !== 'number')
      if (raw === null || (scripted && scriptedCost == null)) { skipped++; continue }
      const step = scripted ? scriptedCost! : typeof raw === 'number' && raw >= 0 ? raw : DEFAULT_STEP
      const nd = d + step
      const prev = best.get(dest)
      if (prev == null || nd < prev) { best.set(dest, nd); push([nd, dest]) }
    }
  }
  return { seconds, skipped }
}

// ── What's in a room, grouped (v1.2.0, the room card's rows) ──────────────────
// The room card used to list everything in the room as one "Here" row. Forage
// is 94% of it (measured: 102,056 of 108,523 items on the full map), so the
// bank, the empath and the hunting ground with its ranks were buried behind
// "and 48 more". The card now shows one labelled row per kind.
//
// The rows come ONLY from dr-scripts' data files, by their category (Sekmeht,
// v1.2.0: "decouple the lich map tags completely"; the files are what the
// community keeps). A Lich map tag is never sorted into a row: the card shows
// tags as written in the Lich tags row, and Find finds them. Until then a tag
// was sorted by what it looked like (a service word, a hunting ground's name,
// a forage word), which put ~450 tag entries in Services alone.

export type HereGroup = 'services' | 'sells' | 'hunting' | 'training' | 'crafting' | 'gathering' | 'forage' | 'other'
export const HERE_GROUPS: HereGroup[] = ['services', 'sells', 'hunting', 'training', 'crafting', 'gathering', 'forage', 'other']

/** One name for a service that has several spellings, so a room lists it once
 *  (the town file's name where it has one). Lower case in, display name out. */
const SERVICE_NAME: Record<string, string> = {
  bank: 'Deposit', deposit: 'Deposit', depost: 'Deposit', teller: 'Deposit', premiumbank: 'Deposit',
  'gem shop': 'Gemshop', gemshop: 'Gemshop', pawn: 'Pawnshop', pawnshop: 'Pawnshop',
  'weapon shop': 'Weaponshop', weaponshop: 'Weaponshop', 'armor shop': 'Armorshop', armorshop: 'Armorshop',
  stables: 'Stable', stable: 'Stable', npchealer: 'Healer', healer: 'Healer', debt: 'Debt office',
  mail: 'Post office', postoffice: 'Post office', 'post office': 'Post office', familyvault: 'Family vault',
  'premium exchange': 'Premium exchange', premiumexchange: 'Premium exchange',
  'npc empath': 'Empath (healer)',
}
/** What a room's service is called on the card: the town file's name, one
 *  spelling for several ("Deposit"), a guild leader with his name. */
export function serviceName(t: Thing): string {
  // base-town's guild leaders: "Barbarian guild leader: Stumara".
  const leader = t.category === 'town' ? /^Guild leaders: (.+)$/.exec(t.name) : null
  if (leader) return `${leader[1]} guild leader${t.note ? `: ${t.note}` : ''}`
  const k = thingKey(t.name).replace(/\s*\d+$/, '')
  return SERVICE_NAME[k] ?? t.name
}
// Town services that are really places to train.
const TRAINING_TOWN = new Set([
  'agility', 'charisma', 'discipline', 'intelligence', 'reflex', 'stamina', 'strength', 'wisdom',
  'attunement rooms', 'perceive health rooms',
])

export interface HereVocab {
  /** Forage items by name, and by their last word ("stick", "limb", "coin"). */
  forage: Set<string>
  forageLast: Set<string>
  /** A tag's row, worked out once. */
  cache: Map<Thing, HereGroup>
}

const singular = (w: string) => w.replace(/ies$/, 'y').replace(/ie$/, 'y').replace(/(?<=[sxz]|ch|sh)es$/, '').replace(/(?<!s)s$/, '')

/** Built once per atlas: the forage words the Lich tags row leaves out (a field
 *  room carries forty), and each entry's row, worked out once. */
export function hereVocabulary(atlas: Atlas): HereVocab {
  const forage = new Set<string>(), forageLast = new Set<string>()
  for (const t of atlas.things) {
    if (t.category !== 'forage') continue
    const k = thingKey(t.name)
    forage.add(singular(k))
    const last = k.split(' ').pop()!
    if (last.length >= 3) forageLast.add(singular(last))
  }
  return { forage, forageLast, cache: new Map() }
}

/** "Wood Trolls1" → ["wood", "troll"]: lower case, singular, a trailing number dropped. */
function words(k: string): string[] {
  return thingKey(k).replace(/\s*\d+$/, '').split(' ').filter(Boolean).map(singular)
}

/** Which row a thing belongs in. */
export function hereGroup(t: Thing, v: HereVocab): HereGroup {
  let g = v.cache.get(t)
  if (!g) v.cache.set(t, g = groupOf(t))
  return g
}

function groupOf(t: Thing): HereGroup {
  const k = thingKey(t.name)
  switch (t.category) {
    // "Agility", and its sub-entries ("Agility: Outer room").
    case 'town': return TRAINING_TOWN.has(k.split(':')[0].trim()) ? 'training' : 'services'
    case 'shrine': return 'services'
    case 'hunting': return 'hunting'
    case 'climbing': case 'swimming': case 'art': return 'training'
    case 'crafting': return 'crafting'
    // A Genie alias is for Find only: the card has its own Genie aliases row.
    case 'alias': return 'other'
    case 'shop': return 'sells'
    case 'mining': case 'lumber': return 'gathering'
    case 'forage': return 'forage'
  }
  // A Lich map tag (or a Genie alias, above): never a row. The rows are
  // dr-scripts' files only; the card shows tags as written in Lich tags.
  return 'other'
}

/** A room's things, by row, in the order the card shows them. Within a row the
 *  same thing named twice ("Gemshop" from the town file and the "gem shop"
 *  tag, "Wood trolls" and the "wood trolls1" tag) is listed once. */
export function groupHere(things: readonly Thing[], v: HereVocab): Map<HereGroup, Thing[]> {
  const out = new Map<HereGroup, Thing[]>()
  const seen = new Map<HereGroup, Set<string>>()
  for (const t of things) {
    const g = hereGroup(t, v)
    const name = g === 'services' ? serviceName(t) : t.name
    // Singular words, no number or apostrophe: "dust bunnie" is "dust bunny",
    // "wood trolls1" is "wood trolls", "muspar'i" is "muspari".
    const same = words(name).join('').replace(/'/g, '')
    let s = seen.get(g)
    if (!s) seen.set(g, s = new Set())
    if (s.has(same)) continue
    s.add(same)
    let l = out.get(g)
    if (!l) out.set(g, l = [])
    l.push(t)
  }
  return out
}

// ── A room's own Lich tags, for the room card ─────────────────────────────────
// The words Lich's map knows a room by: `;go2 <tag>` walks to the nearest room
// with that tag, and dr-scripts read them. Shown as written, like a Genie
// alias. Left out: Lich's bookkeeping (`meta:…`, `silver-cost:…`, map and
// urchin markers), scraps of script stored as tags, and forage items, which
// have the Forage row (a busy field room carries forty of them).
const BOOKKEEPING_TAG = /^(meta:|silver-cost:|lich-map-|urchin-)/i

export function roomTags(tags: readonly unknown[] | undefined, v: HereVocab): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of tags ?? []) {
    if (typeof raw !== 'string') continue
    const tag = raw.trim()
    if (!tag || BOOKKEEPING_TAG.test(tag)) continue
    const k = thingKey(tag)
    if (!/^[a-z0-9' -]+$/.test(k) || seen.has(k)) continue
    const parts = k.split(' ')
    if (v.forage.has(singular(k)) || v.forageLast.has(singular(parts[parts.length - 1]))) continue
    seen.add(k)
    out.push(tag)
  }
  return out
}

// ── Find by more than one entry (v1.2.0) ──────────────────────────────────────
// A Find target is an entry's id, or:
//   `name:<thingKey>`  every dr-scripts entry of that name in any category:
//                      "jadice flower" is the forage AND every shop that sells
//                      it (never a Lich tag or Genie alias of that name);
//   `svc:<service>`    every entry the room card calls that service: "Deposit"
//                      is the town file's banks and every bank tag.
// The room card's links use these (Sekmeht: a forage or Sells item lights every
// room that has it). One answer per atlas and key, so the identity is stable
// (Find's memos key on it).
const findCache = new WeakMap<Atlas, Map<string, Thing | null>>()

export function findKeyFor(t: Thing, group?: HereGroup): string {
  return group === 'services' ? `svc:${serviceName(t)}` : `name:${thingKey(t.name)}`
}

export function resolveFind(atlas: Atlas, v: HereVocab | null, key: string): Thing | undefined {
  const svc = key.startsWith('svc:')
  if (!svc && !key.startsWith('name:')) return atlas.byId.get(key)
  let cache = findCache.get(atlas)
  if (!cache) findCache.set(atlas, cache = new Map())
  if (cache.has(key)) return cache.get(key) ?? undefined
  const want = key.slice(svc ? 4 : 5)
  const parts: Thing[] = []
  for (const t of atlas.things) {
    // dr-scripts' entries only: a Lich tag or a Genie alias of the same name is
    // never evidence of what a room has (Sekmeht: Lich tags are only kept up
    // for travel, so what they say a room yields is wildly out of date). Find a
    // tag itself from the Find box; that's travel.
    if (t.category === 'tag' || t.category === 'alias') continue
    if (svc ? (v != null && hereGroup(t, v) === 'services' && serviceName(t) === want) : thingKey(t.name) === want) parts.push(t)
  }
  let out: Thing | null = null
  if (parts.length === 1) out = parts[0]
  else if (parts.length) {
    const rooms = new Set<number>()
    for (const t of parts) for (const r of t.rooms) rooms.add(r)
    // The best-ranked entry names it (atlas.things is in category order).
    out = { id: key, category: parts[0].category, name: svc ? want : parts[0].name, rooms: [...rooms] }
  }
  // A key with no entries yet (Lich's map still loading) is not remembered.
  if (out || v) cache.set(key, out)
  return out ?? undefined
}

// ── Genie aliases in Find (v1.2.0) ─────────────────────────────────────────────
// The atlas Find searches, with the map set's Genie aliases added (Sekmeht):
// one entry per alias name, holding the Lich rooms of every room it's on. A
// room not matched to Lich's map ("?") has no Lich room, so its alias can't be
// lit by Find (#goto still reaches it). A new atlas object; the base one, which
// the room card reads, is untouched. Lich tags are in the base atlas already.
export function withAliases(atlas: Atlas, entries: readonly { name: string; lich: number }[]): Atlas {
  if (!entries.length) return atlas
  const byKey = new Map<string, { t: Thing; seen: Set<number> }>()
  for (const e of entries) {
    const k = thingKey(e.name)
    if (!k) continue
    let x = byKey.get(k)
    if (!x) byKey.set(k, x = { t: { id: `alias::${k}`, category: 'alias', name: e.name.trim(), rooms: [] }, seen: new Set() })
    if (!x.seen.has(e.lich)) { x.seen.add(e.lich); x.t.rooms.push(e.lich) }
  }
  // Sorted by the key already worked out (thingKey per comparison was ~80k
  // calls for ~3,400 aliases, 20 ms on the window's thread).
  const added = [...byKey].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x.t)
  const byId = new Map(atlas.byId)
  for (const t of added) byId.set(t.id, t)
  // Category order is the atlas's sort order; aliases rank last, so they go on
  // the end. `inRoom` stays the base atlas's: Find reads an entry's own rooms,
  // and the room card (which reads inRoom) has its own Genie aliases row.
  return { things: [...atlas.things, ...added], byId, inRoom: atlas.inRoom, fromFiles: atlas.fromFiles }
}

// ── Find, grouped and forgiving (v1.3.2) ──────────────────────────────────────
// What the Find box lists. Measured on Sekmeht's maps (tmp-graph-map/findperf*):
// "gemshop" filled all 14 rows with one name (18 towns have one), 104 names
// covered 932 of the 1,640 dr-scripts entries, 417 of the 1,267 Lich tags shared
// a name with an entry (339 of them marking only rooms that entry already
// lists), "jadise" found nothing, and every keystroke re-normalised every name
// (~1.5 ms, two thirds of the search).
//
// So: ONE index per atlas object (`findIndex`, a WeakMap), shared by every
// character's Find box, since the atlas itself is shared world data. In it:
//   - one row per NAME for dr-scripts entries ("Gemshop · 18 towns"), keyed
//     `name:<key>` so picking it lights what the room card's links light
//     (resolveFind). Typing a town as well ("gemshop crossing") narrows it back
//     to that town's own row;
//   - a Lich tag that shares a name with such a row AND marks only rooms the
//     row already has is left out: picking the row lights the same rooms. A tag
//     that marks anything more stays, labelled Lich tag, as before;
//   - Genie aliases stay their own rows;
//   - names folded to singular ("wolves" finds "wolf", "rat" finds "rats"),
//     a short list of other words players use (FIND_SYNONYMS), and, only when
//     nothing matches, one near spelling ("jadise" → "jadice").
// Rooms on the map you are on rank first ("your map first"): worked out only
// for the best candidates, never with a route search, so it costs the same
// with one character or ten.

/** Other words players search with, per word typed (Sekmeht approves each). */
export const FIND_SYNONYMS: Record<string, string[]> = {
  bank:   ['deposit'],
  healer: ['empath'],
}

/** A word folded to its singular, roughly ("wolves" → "wolf", "berries" →
 *  "berry", "rats" → "rat"). Both sides are folded the same way, so a rough
 *  rule is enough; short words are left alone. */
export function foldWord(w: string): string {
  if (w.length < 4) return w
  if (w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.endsWith('ves')) return w.slice(0, -3) + 'f'
  if (/(?:s|x|z|ch|sh)es$/.test(w)) return w.slice(0, -2)
  if (w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}
const foldAll = (s: string) => s.split(' ').map(foldWord).join(' ')

export interface FindRow {
  /** What to store as the find: an entry's id, or `name:<key>` for a group. */
  key:      string
  name:     string
  category: ThingCategory
  /** "Crossing · appraiser", or "18 towns" for a group. */
  detail:   string
  rooms:    number
  /** A group's entries, for opening it to pick one town. One entry: empty. */
  members:  Thing[]
}

interface IndexEntry {
  row:      FindRow
  nameKey:  string
  hay:      string
  foldHay:  string
  rank:     number
  /** Every Lich room the row lights, for "your map first". */
  roomList: number[]
  /** A group's entries' own haystacks (name, town, note, kind), for narrowing. */
  memberHay?: { hay: string; foldHay: string }[]
}

interface FindIndex { entries: IndexEntry[]; vocab: string[] }
const indexCache = new WeakMap<Atlas, FindIndex>()

const placeWord = (n: number, towns: number) => towns === n ? `${n} towns` : `${n} places`

/** The shared index for an atlas (built once per atlas object). */
export function findIndex(atlas: Atlas): FindIndex {
  const hit = indexCache.get(atlas)
  if (hit) return hit
  const byName = new Map<string, Thing[]>()
  for (const t of atlas.things) {
    if (t.category === 'tag' || t.category === 'alias') continue
    const k = thingKey(t.name)
    const l = byName.get(k)
    if (l) l.push(t); else byName.set(k, [t])
  }
  const groupRooms = new Map<string, Set<number>>()
  for (const [k, l] of byName) {
    const s = new Set<number>()
    for (const t of l) for (const r of t.rooms) s.add(r)
    groupRooms.set(k, s)
  }
  const entries: IndexEntry[] = []
  const vocab = new Set<string>()
  const add = (row: FindRow, hayParts: string[], rank: number, roomList: number[]) => {
    const nameKey = thingKey(row.name)
    const hay = hayParts.map(thingKey).filter(Boolean).join(' ')
    for (const w of nameKey.split(' ')) if (w.length >= 4) vocab.add(w)
    entries.push({ row, nameKey, hay, foldHay: foldAll(hay), rank, roomList })
  }
  const one = (t: Thing): FindRow => ({ key: t.id, name: t.name, category: t.category, detail: [t.town, t.note].filter(Boolean).join(' · '), rooms: t.rooms.length, members: [] })
  for (const [k, l] of byName) {
    const label = (t: Thing) => CATEGORY_LABEL[t.category]
    if (l.length === 1) {
      const t = l[0]
      add(one(t), [t.name, t.town ?? '', label(t)], CATEGORY_RANK[t.category], t.rooms)
      continue
    }
    const towns = new Set(l.map(t => t.town).filter(Boolean)).size
    const rooms = groupRooms.get(k)!
    const best = l[0] // atlas.things is in category order, so the first ranks best
    add({ key: `name:${k}`, name: best.name, category: best.category, detail: placeWord(l.length, towns), rooms: rooms.size, members: l },
      [best.name, ...l.map(t => t.town ?? ''), ...new Set(l.map(label))], CATEGORY_RANK[best.category], [...rooms])
    entries[entries.length - 1].memberHay = l.map(t => {
      const hay = [t.name, t.town ?? '', t.note ?? '', label(t)].map(thingKey).filter(Boolean).join(' ')
      return { hay, foldHay: foldAll(hay) }
    })
  }
  for (const t of atlas.things) {
    if (t.category !== 'tag' && t.category !== 'alias') continue
    if (t.category === 'tag') {
      const g = groupRooms.get(thingKey(t.name))
      if (g && t.rooms.every(r => g.has(r))) continue // the entry's row lights the same rooms
    }
    add(one(t), [t.name, CATEGORY_LABEL[t.category]], CATEGORY_RANK[t.category], t.rooms)
  }
  const idx = { entries, vocab: [...vocab] }
  indexCache.set(atlas, idx)
  return idx
}

/** A typed word, worked out once per search: as typed, folded, other words for it. */
interface QWord { w: string; f: string; syn?: string[] }
const qword = (w: string): QWord => { const f = foldWord(w); return { w, f, syn: FIND_SYNONYMS[f] ?? FIND_SYNONYMS[w] } }

/** Whether one typed word is in a haystack: as typed, folded, or as another word for it. */
function wordIn(q: QWord, hay: string, foldHay: string): boolean {
  return hay.includes(q.w) || foldHay.includes(q.f) || !!q.syn?.some(s => hay.includes(s))
}

/** Edit distance at most one (one letter changed, added, dropped, or two swapped). */
function nearOne(a: string, b: string): boolean {
  if (a === b) return true
  const la = a.length, lb = b.length
  if (Math.abs(la - lb) > 1) return false
  let i = 0
  while (i < la && i < lb && a[i] === b[i]) i++
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}

export interface FindResult {
  rows: FindRow[]
  /** Set when nothing matched as typed and a near spelling did: what was searched. */
  didYouMean?: string
}

/** How far down the text ranking "your map first" is checked: enough for a
 *  full list and its ties, few enough that a forage group's thousands of rooms
 *  are never walked for every match. */
const MY_MAP_POOL = 40
const MY_MAP_BONUS = 15

/** Find's list. `onMyMap(rooms)` says whether a row has a room on the map you
 *  are on; it is asked only of the best few candidates. */
export function findRows(atlas: Atlas, query: string, opts: { limit?: number; onMyMap?: (rooms: number[]) => boolean } = {}): FindResult {
  const q = thingKey(query)
  if (!q) return { rows: [] }
  const rows = rankRows(findIndex(atlas), q, opts)
  if (rows.length) return { rows }
  // Nothing as typed: try each long word's nearest spelling in the names.
  const idx = findIndex(atlas)
  let changed = false
  const fixed = q.split(' ').map(w => {
    if (w.length < 4 || idx.vocab.some(v => v.includes(w))) return w
    const near = idx.vocab.find(v => nearOne(w, v))
    if (near) { changed = true; return near }
    return w
  }).join(' ')
  if (!changed) return { rows: [] }
  const again = rankRows(idx, fixed, opts)
  return again.length ? { rows: again, didYouMean: fixed } : { rows: [] }
}

function rankRows(idx: FindIndex, q: string, opts: { limit?: number; onMyMap?: (rooms: number[]) => boolean }): FindRow[] {
  const limit = opts.limit ?? 14
  const words = q.split(' ')
  const qs = words.map(qword)
  const first = qs[0]
  const scored: { s: number; e: IndexEntry; row: FindRow; k: string }[] = []
  for (const e of idx.entries) {
    if (!qs.every(x => wordIn(x, e.hay, e.foldHay))) continue
    const name = e.nameKey
    let s: number
    if (name === q) s = 100
    else if (name.startsWith(q)) s = 80
    else if (name.split(' ').some(w => w.startsWith(first.w) || foldWord(w).startsWith(first.f))) s = 60
    else if (name.includes(q)) s = 40
    else s = 20
    s -= e.rank
    s += Math.min(4, Math.log10(e.row.rooms + 1))
    let row = e.row
    // A town typed as well narrows a group to the entries that match it.
    // Only worth checking when some typed word isn't in the group's NAME
    // (typing just "gemshop" can't narrow it).
    if (e.memberHay && !qs.every(x => e.nameKey.includes(x.w))) {
      const fit = row.members.filter((_, i) => qs.every(x => wordIn(x, e.memberHay![i].hay, e.memberHay![i].foldHay)))
      if (fit.length === 1) {
        const t = fit[0]
        row = { key: t.id, name: t.name, category: t.category, detail: [t.town, t.note].filter(Boolean).join(' · '), rooms: t.rooms.length, members: [] }
      }
    }
    scored.push({ s, e, row, k: row === e.row ? e.nameKey : thingKey(row.name) })
  }
  // Names compared by their keys, worked out once: a one-letter search sorts
  // hundreds of rows, and normalising both names per comparison cost ~3 ms.
  const byText = (a: { s: number; row: FindRow; k: string }, b: { s: number; row: FindRow; k: string }) =>
    b.s - a.s || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || (a.row.detail < b.row.detail ? -1 : a.row.detail > b.row.detail ? 1 : 0)
  scored.sort(byText)
  if (opts.onMyMap) {
    const pool = scored.slice(0, MY_MAP_POOL)
    for (const x of pool) {
      // A group narrowed to one town's entry checks that entry's rooms only.
      const rooms = x.row === x.e.row ? x.e.roomList : x.e.row.members.find(t => t.id === x.row.key)?.rooms ?? x.e.roomList
      if (opts.onMyMap(rooms)) x.s += MY_MAP_BONUS
    }
    pool.sort(byText)
    scored.splice(0, pool.length, ...pool)
  }
  return scored.slice(0, limit).map(x => x.row)
}

/** A group's entries for its open list: the ones on your map first, then by town. */
export function groupMembersOrdered(members: readonly Thing[], onMyMap?: (rooms: number[]) => boolean): Thing[] {
  const mine = (t: Thing) => (onMyMap?.(t.rooms) ? 0 : 1)
  return [...members].sort((a, b) => mine(a) - mine(b) || (a.town ?? '').localeCompare(b.town ?? '') || (a.note ?? '').localeCompare(b.note ?? ''))
}

/** Where the typed words fall in a name, for bolding them: [start, end) pairs. */
export function matchSpans(name: string, query: string): [number, number][] {
  const lower = name.toLowerCase().replace(/_/g, ' ')
  const out: [number, number][] = []
  for (const w of thingKey(query).split(' ')) {
    if (!w) continue
    const i = lower.indexOf(w)
    if (i >= 0) { out.push([i, i + w.length]); continue }
    // Matched only once folded ("wolf" typed, "wolves" shown, or the other way
    // round): bold the whole word of the name that matched.
    const f = foldWord(w)
    const re = /[^ ]+/g
    for (let m; (m = re.exec(lower));) {
      if (foldWord(m[0]).startsWith(f) || m[0].startsWith(f)) { out.push([m.index, m.index + m[0].length]); break }
    }
  }
  out.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const s of out) {
    const last = merged[merged.length - 1]
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([s[0], s[1]])
  }
  return merged
}
