// Lich map data — reads where things are from Lich's own data files (v1.1.0, DESIGN §19.20)
//
// dr-scripts ships YAML files in `{Lich}/scripts/data/` that its scripts use to
// find things: hunting grounds, forage items, town services, shrines, mining
// and lumber areas, climbing and swimming practice. Each names LICH room ids.
// The Graph map's Find lens shows them on the map. This file turns the seven
// files below into flat `MapDataRow`s; nothing else in Lichborne parses them.
//
// Read-only: Lichborne never writes in Lich's folders.
//
// TOLERANT BY DESIGN. These are other people's files and they change. Every
// reader takes `unknown` and keeps only the shapes it recognises, so a new key
// or a restructured entry costs that entry, never the file, and a file that
// won't load costs only its category. A file that is MISSING and one that is
// BROKEN are reported differently (`missing` / `error`), so the view can say
// "no hunting data" rather than showing an empty list as if nothing existed
// (pitfall #197).
//
// YAML: these are Ruby (Psych, YAML 1.1) files with anchors, `<<` merges and
// `19_242`-style numbers, so they are loaded with the 1.1 schema plus the merge
// tag, the same as the Lich Dashboard (pitfall #201). The default schema reads
// `<<` as a literal key.
//
// RANK RANGES live in COMMENTS above each hunting ground ("# https://…  90-130"),
// which a YAML parser throws away, so `commentRanges` reads them from the raw
// text. Best effort: a ground with no readable comment simply has no range.
//
// Kept free of electron imports so a plain-node harness can run it.
import * as fs from 'fs'
import * as path from 'path'
import * as yaml from 'js-yaml'
import type { MapDataCategory, MapDataFile, MapDataResult, MapDataRow } from '../shared/types'

const SCHEMA = yaml.YAML11_SCHEMA.withTags(yaml.mergeTag)

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** A Lich room id from a YAML value, or null. */
function toId(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null
  if (typeof v === 'string' && /^\d[\d_]*$/.test(v.trim())) return Number(v.replace(/_/g, ''))
  return null
}
function toIds(v: unknown): number[] {
  if (!Array.isArray(v)) return []
  const out: number[] = []
  for (const e of v) { const id = toId(e) ?? (isObj(e) ? toId(e.id) ?? toId(e.room) : null); if (id != null) out.push(id) }
  return out
}

/** "metal_repair" → "Metal repair". */
export function prettyKey(k: string): string {
  const s = k.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

/** Rank or skill ranges written in the comments above a key, by key name.
 *  For each `  name:` line, the comment lines directly above it are scanned
 *  for a trailing "90-130" (a "?" after it is allowed). Several comments above
 *  one key (a ground with two creatures) widen the range to cover them all. */
/** Per-word Athletics ranges from a comment that is ONLY "word: n-m" pairs,
 *  for the entries under it up to the next comment: base-athletics.yaml writes
 *  `# oak: 30-?  birch: 30 - ?  Pine: 140-?   Fir: 250 - ?` above its tree
 *  spots. Anything else in the comment and it is not read (no guessing).
 *  key → (lower-case word → "30+" or "30-160"). */
export function commentWordRanges(text: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>()
  const pair = /([A-Za-z]+)\s*:\s*(\d{1,4})\s*-\s*(\d{1,4}|\?)/g
  let current: Map<string, string> | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd()
    const comment = /^\s*#(.*)$/.exec(line)
    if (comment) {
      const body = comment[1]
      const words = new Map<string, string>()
      for (const m of body.matchAll(pair)) words.set(m[1].toLowerCase(), m[3] === '?' ? `${m[2]}+` : `${m[2]}-${m[3]}`)
      current = words.size && !body.replace(pair, '').trim() ? words : null
      continue
    }
    const key = /^\s{0,4}(?:- )?([A-Za-z0-9_']+):?\s*$/.exec(line)
    if (key && current && !out.has(key[1])) out.set(key[1], current)
  }
  return out
}

// `aligned` (base-hunting.yaml): the range must stand on a line with the wiki
// address, or be set off by two or more spaces, the file's own right-aligned
// format. Without it a note ending in a number pair was read as the range:
// "range is a guestimate based on criter level 70-74" stretched Ember bulls
// (325-500) to 70-500, and "creature level 107 - 111" did the same to two
// Storm bull grounds (measured on the real file, 2026-12-27: 4 grounds wrong).
const RANGE_ANY = /(\d{1,4})\s*-\s*(\d{1,4})\+?\??\s*$/
const RANGE_ALIGNED = /(?:https?:\/\/\S+\s+|\s{2,})(\d{1,4})\s*-\s*(\d{1,4})\+?\??\s*$/
const KEY_LINE = /^\s{0,4}(?:- )?([A-Za-z0-9_'-]+):?\s*$/

/** What the comments above each key SAY, the wiki addresses and the rank
 *  range left out: "Estate Holder Only", "Requires at least 130 Perception to
 *  access". The notes dr-scripts' authors left for anyone choosing a ground. */
export function commentInfo(text: string): Map<string, string> {
  const out = new Map<string, string>()
  let parts: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd()
    const comment = /^\s*#(.*)$/.exec(line)
    if (comment) {
      const body = comment[1].replace(/https?:\/\/\S+/g, '').replace(RANGE_ALIGNED, '').replace(/\s+/g, ' ').trim()
      if (body && !/^[#=*-]+$/.test(body)) parts.push(body.replace(/[.;,]+$/, ''))
      continue
    }
    const key = KEY_LINE.exec(line)
    if (key && parts.length && !out.has(key[1])) out.set(key[1], parts.join('. '))
    if (line.trim() !== '') parts = []
  }
  return out
}

export function commentRanges(text: string, aligned = false): Map<string, string> {
  const out = new Map<string, string>()
  let lo: number | null = null, hi: number | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd()
    const comment = /^\s*#(.*)$/.exec(line)
    if (comment) {
      const m = (aligned ? RANGE_ALIGNED : RANGE_ANY).exec(comment[1])
      if (m) {
        const a = Number(m[1]), b = Number(m[2])
        if (a <= b) { lo = lo == null ? a : Math.min(lo, a); hi = hi == null ? b : Math.max(hi, b) }
      }
      continue
    }
    // A key may hold a hyphen ("red-gold_atiket", "cabalist-outdoors").
    const key = KEY_LINE.exec(line)
    if (key && lo != null && hi != null && !out.has(key[1])) out.set(key[1], `${lo}-${hi}`)
    if (line.trim() !== '') { lo = null; hi = null }
  }
  return out
}

// ── One reader per file ───────────────────────────────────────────────────────

function readTown(doc: unknown): MapDataRow[] {
  if (!isObj(doc)) return []
  const rows: MapDataRow[] = []
  for (const [town, services] of Object.entries(doc)) {
    if (!isObj(services)) continue
    for (const [key, v] of Object.entries(services)) {
      if (key === 'currency') continue
      const name = prettyKey(key)
      if (isObj(v)) {
        const id = toId(v.id)
        if (id != null) {
          rows.push({ category: 'town', town, name, rooms: [id], note: typeof v.name === 'string' ? v.name : undefined })
          continue
        }
        // A group, e.g. guild_leaders: { Barbarian: { name, id }, … }.
        for (const [sub, sv] of Object.entries(v)) {
          const sid = isObj(sv) ? toId(sv.id) : toId(sv)
          if (sid == null) continue
          rows.push({ category: 'town', town, name: `${name}: ${prettyKey(sub)}`, rooms: [sid], note: isObj(sv) && typeof sv.name === 'string' ? sv.name : undefined })
        }
      } else {
        const ids = toIds(v)
        if (ids.length) rows.push({ category: 'town', town, name, rooms: ids })
      }
    }
  }
  return rows
}

function readHunting(doc: unknown, text: string): MapDataRow[] {
  if (!isObj(doc)) return []
  const ranges = commentRanges(text, true)
  const infos = commentInfo(text)
  const info = (key: string) => { const i = infos.get(key); return i ? { info: i.length > 400 ? i.slice(0, 399).trimEnd() + '…' : i } : {} }
  // Which town a ground is listed under, when the file says.
  const townOf = new Map<string, string>()
  if (isObj(doc.hunting_areas_by_town)) {
    for (const [town, list] of Object.entries(doc.hunting_areas_by_town)) {
      if (Array.isArray(list)) for (const z of list) if (typeof z === 'string' && !townOf.has(z)) townOf.set(z, town)
    }
  }
  const rows: MapDataRow[] = []
  const note = (key: string) => { const r = ranges.get(key); return r ? `ranks ${r}` : undefined }
  if (isObj(doc.hunting_zones)) {
    for (const [key, v] of Object.entries(doc.hunting_zones)) {
      const ids = toIds(v)
      if (ids.length) rows.push({ category: 'hunting', name: prettyKey(key), town: townOf.get(key), rooms: ids, note: note(key), ...info(key) })
    }
  }
  if (isObj(doc.escort_zones)) {
    for (const [key, v] of Object.entries(doc.escort_zones)) {
      const id = isObj(v) ? toId(v.base) : null
      if (id == null) continue
      const n = note(key)
      rows.push({ category: 'hunting', name: prettyKey(key), town: townOf.get(key), rooms: [id], note: n ? `${n}, way in` : 'way in', ...info(key) })
    }
  }
  return rows
}

function readForage(doc: unknown): MapDataRow[] {
  const list = isObj(doc) ? doc.foragables : null
  if (!Array.isArray(list)) return []
  const rows: MapDataRow[] = []
  for (const e of list) {
    if (!isObj(e) || typeof e.item !== 'string') continue
    const ids = toIds(e.rooms)
    if (ids.length) rows.push({ category: 'forage', name: e.item, rooms: ids })
  }
  return rows
}

function readShrines(doc: unknown): MapDataRow[] {
  const towns = isObj(doc) ? doc.shrines : null
  if (!isObj(towns)) return []
  const rows: MapDataRow[] = []
  for (const [town, list] of Object.entries(towns)) {
    if (!Array.isArray(list)) continue
    for (const e of list) {
      if (!isObj(e)) continue
      const id = toId(e.start_room)
      const name = typeof e.location === 'string' ? e.location.trim() : ''
      if (id != null && name) rows.push({ category: 'shrine', town, name, rooms: [id] })
    }
  }
  return rows
}

function readAreas(doc: unknown, rootKey: string, category: MapDataCategory): MapDataRow[] {
  const areas = isObj(doc) ? doc[rootKey] : null
  if (!isObj(areas)) return []
  const rows: MapDataRow[] = []
  for (const [key, v] of Object.entries(areas)) {
    const ids = toIds(v)
    if (ids.length) rows.push({ category, name: prettyKey(key), rooms: ids })
  }
  return rows
}

function readAthletics(doc: unknown, text: string): MapDataRow[] {
  if (!isObj(doc)) return []
  const ranges = commentRanges(text)
  const wordRanges = commentWordRanges(text)
  const rows: MapDataRow[] = []
  if (isObj(doc.athletics_options)) {
    for (const [town, list] of Object.entries(doc.athletics_options)) {
      const ids = toIds(list)
      if (ids.length) rows.push({ category: 'climbing', town: prettyKey(town), name: 'Climbing spots', rooms: ids })
    }
  }
  if (isObj(doc.practice_options)) {
    for (const [key, v] of Object.entries(doc.practice_options)) {
      const id = isObj(v) ? toId(v.id) : null
      if (id == null) continue
      // What you climb ("oak tree"): the card says "Climb an oak tree".
      const target = isObj(v) && typeof v.target === 'string' && v.target.trim() ? v.target.trim() : undefined
      // A range for this spot's own word (`# oak: 30-?`), else the block's range.
      const own = target ? wordRanges.get(key)?.get(target.split(/\s+/)[0].toLowerCase()) : undefined
      const r = own ?? ranges.get(key)
      rows.push({ category: 'climbing', name: prettyKey(key), rooms: [id], note: r ? `Athletics ${r}` : undefined, target })
    }
  }
  if (isObj(doc.swimming_options)) {
    for (const [key, v] of Object.entries(doc.swimming_options)) {
      const ids = isObj(v) ? toIds(v.rooms) : []
      if (!ids.length) continue
      const r = ranges.get(key)
      rows.push({ category: 'swimming', name: prettyKey(key), rooms: ids, note: r ? `Athletics ${r}` : undefined })
    }
  }
  return rows
}

// ── base-crafting.yaml: where each craft's things are, by town ──────────────
// The crafts by the names the game uses; carving is Engineering, as shaping is.
const CRAFT_NAME: Record<string, string> = {
  blacksmithing: 'Forging', tailoring: 'Outfitting', shaping: 'Engineering', carving: 'Engineering',
  remedies: 'Alchemy', artificing: 'Enchanting',
}
// dr-scripts' keys → what the card calls the place. The scripts' own bookkeeping
// (where a script waits, trash bins, where it drops ingots) and order numbers
// are left out. `npc-rooms` is where workorders.lic looks for the craft's NPC;
// stock / tool / part / finisher / polish / catalyst rooms are where the
// crafting scripts buy (DRCT.order_item).
const CRAFT_PLACE: Record<string, string> = {
  'npc-rooms': 'work orders', anvils: 'anvil', crucibles: 'crucible', grindstones: 'grindstone',
  private_forge: 'private forge', 'stock-room': 'supplies', 'tool-room': 'tools', 'part-room': 'parts',
  'repair-room': 'repairs', 'sewing-rooms': 'sewing', 'spinning-rooms': 'spinning', 'loom-rooms': 'loom',
  'shaping-rooms': 'shaping', 'brazier-rooms': 'brazier', 'press-grinder-rooms': 'press and grinder',
  'finisher-room': 'finishing oil', 'polish-room': 'polish', 'catalyst-room': 'catalyst',
}

function readCrafting(doc: unknown): MapDataRow[] {
  if (!isObj(doc)) return []
  const rows: MapDataRow[] = []
  for (const [craft, towns] of Object.entries(doc)) {
    const craftName = CRAFT_NAME[craft]
    if (!craftName || !isObj(towns)) continue
    for (const [town, t] of Object.entries(towns)) {
      if (!isObj(t)) continue
      for (const [key, v] of Object.entries(t)) {
        const place = CRAFT_PLACE[key]
        if (!place) continue
        // A list of rooms (anvils) or one room (private_forge, stock-room).
        const one = toId(v)
        const ids = one != null ? [one] : toIds(v)
        if (!ids.length) continue
        // Work orders name the NPC; the catalyst names what it is.
        const note = key === 'npc-rooms' && typeof t.npc === 'string' ? t.npc
          : key === 'catalyst-room' && typeof t.catalyst === 'string' ? t.catalyst : undefined
        rows.push({ category: 'crafting', town, name: `${craftName}: ${place}`, rooms: ids, note })
      }
    }
  }
  // Crafting deeds are bought in one room per town.
  if (isObj(doc.deeds)) {
    for (const [town, d] of Object.entries(doc.deeds)) {
      const id = isObj(d) ? toId(d.room) : null
      if (id != null) rows.push({ category: 'crafting', town, name: 'Deeds', rooms: [id] })
    }
  }
  return rows
}

// ── What shops sell, with the price the shop asks (in its province's coin) ──
function readConsumables(doc: unknown): MapDataRow[] {
  if (!isObj(doc)) return []
  const rows: MapDataRow[] = []
  for (const [town, items] of Object.entries(doc)) {
    if (!isObj(items)) continue
    for (const [key, it] of Object.entries(items)) {
      const id = isObj(it) ? toId(it.room) : null
      if (id == null || !isObj(it)) continue
      const name = typeof it.name === 'string' && it.name.trim() ? it.name.trim() : prettyKey(key)
      rows.push({ category: 'shop', town, name, rooms: [id], note: typeof it.price === 'number' ? String(it.price) : undefined })
    }
  }
  return rows
}

function readHealingHerbs(doc: unknown): MapDataRow[] {
  const stocks = isObj(doc) ? doc.herb_stocks : null
  if (!isObj(stocks)) return []
  const rows: MapDataRow[] = []
  for (const [town, list] of Object.entries(stocks)) {
    if (!Array.isArray(list)) continue
    for (const it of list) {
      const id = isObj(it) ? toId(it.room) : null
      if (id == null || !isObj(it) || typeof it.name !== 'string') continue
      rows.push({ category: 'shop', town, name: it.name.trim(), rooms: [id], note: typeof it.price === 'number' ? String(it.price) : undefined })
    }
  }
  return rows
}

// ── base-art.yaml: art to study (study-art.lic: Appraisal and Scholarship) ──
function readArt(doc: unknown): MapDataRow[] {
  const list = isObj(doc) ? doc.art_options : null
  if (!Array.isArray(list)) return []
  const rows: MapDataRow[] = []
  for (const a of list) {
    const id = isObj(a) ? toId(a.room) : null
    const targets = isObj(a) && Array.isArray(a.targets) ? a.targets.filter((x): x is string => typeof x === 'string') : []
    if (id == null || !targets.length) continue
    // Named by what's there, so Find finds "painting" (two rooms with the same
    // pieces become one entry with both rooms); the card reads `target`.
    rows.push({ category: 'art', name: `Art: ${targets.join(', ')}`, rooms: [id], target: targets.join(', ') })
  }
  return rows
}

const FILES: { file: string; read: (doc: unknown, text: string) => MapDataRow[] }[] = [
  { file: 'base-town.yaml',      read: readTown },
  { file: 'base-hunting.yaml',   read: readHunting },
  { file: 'base-forage.yaml',    read: readForage },
  { file: 'base-shrines.yaml',   read: readShrines },
  { file: 'base-mining.yaml',    read: doc => readAreas(doc, 'mining_buddy_rooms', 'mining') },
  { file: 'base-lumber.yaml',    read: doc => readAreas(doc, 'lumber_buddy_rooms', 'lumber') },
  { file: 'base-athletics.yaml', read: readAthletics },
  { file: 'base-crafting.yaml',      read: readCrafting },
  { file: 'base-consumables.yaml',   read: readConsumables },
  { file: 'base-healingherbs.yaml',  read: readHealingHerbs },
  { file: 'base-art.yaml',           read: readArt },
]

/** Parse one file's text. Exported for the harness. */
export function parseMapDataFile(file: string, text: string): MapDataRow[] {
  const spec = FILES.find(f => f.file === file)
  if (!spec) return []
  const doc = text.trim() ? yaml.load(text, { schema: SCHEMA }) : null
  const rows = spec.read(doc, text)
  for (const r of rows) r.rooms = [...new Set(r.rooms)]
  return rows
}

// One result per data folder, reused while no file's size or time has changed.
let cache: { dir: string; stamp: string; result: MapDataResult } | null = null

async function statAll(dataDir: string): Promise<{ stamp: string; stats: Map<string, fs.Stats | null> }> {
  const stamps: string[] = []
  const stats = new Map<string, fs.Stats | null>()
  for (const f of FILES) {
    let st: fs.Stats | null = null
    try { st = await fs.promises.stat(path.join(dataDir, f.file)) } catch { st = null }
    stats.set(f.file, st)
    stamps.push(st ? `${f.file}:${st.size}:${st.mtimeMs}` : `${f.file}:-`)
  }
  return { stamp: stamps.join('|'), stats }
}

/** The data files' sizes and times as one string: changes whenever any file
 *  does (a dr-scripts update rewrites them). Lets the renderer ask "changed?"
 *  without the rows crossing IPC. */
export async function lichMapDataStamp(dataDir: string): Promise<string> {
  return (await statAll(dataDir)).stamp
}

/** Read every data file in `dataDir` (`{Lich}/scripts/data`). Never throws. */
export async function readLichMapData(dataDir: string): Promise<MapDataResult> {
  const { stamp, stats } = await statAll(dataDir)
  if (cache && cache.dir === dataDir && cache.stamp === stamp) return cache.result

  const rows: MapDataRow[] = []
  const files: MapDataFile[] = []
  for (const f of FILES) {
    if (!stats.get(f.file)) { files.push({ file: f.file, rows: 0, missing: true }); continue }
    try {
      const text = await fs.promises.readFile(path.join(dataDir, f.file), 'utf8')
      const got = parseMapDataFile(f.file, text)
      rows.push(...got)
      files.push({ file: f.file, rows: got.length })
    } catch (e) {
      files.push({ file: f.file, rows: 0, error: e instanceof Error ? e.message.split('\n')[0] : String(e) })
    }
    // These files run to hundreds of KB; let the game sockets breathe between them.
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  const result = { rows, files, stamp }
  cache = { dir: dataDir, stamp, result }
  return result
}
