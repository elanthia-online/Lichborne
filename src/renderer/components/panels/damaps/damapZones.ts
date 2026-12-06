// Da'Maps as a map SET for the Graph map (v1.2.0, DESIGN §19.21)
//
// Damiza's `.damap` files are her own reworked copy of the Genie maps (side
// maps merged into their towns, rooms added and moved), downloaded into
// Lichborne's data folder by main/damapsDownload.ts. A `.damap` converts to the
// same zone shape a Genie XML does (`damapToZone`), so the Graph map draws
// either set through one view, one bridge and one world. This module turns the
// installed files into that zone set:
//
//   daZoneSteps   pure and time-sliced (a `yield` per file): parse, convert,
//                 and the fix-ups below. Harnessed in tmp-graph-map/damap.ts.
//   loadDaZones   the shared copy: built once per download (keyed by its
//                 commit) for every map panel in the window, dropped by
//                 forgetDaZones when an update lands. World data, so module
//                 scope is right (pitfall #159); nothing per character lives here.
//
// THE FIX-UPS, each because the Genie view and the bridge read a zone literally:
//   - ids are unique across the set (the `~k` rule the Da'Maps build used);
//   - a room id used twice in one map keeps its first room (a duplicate is a
//     duplicate React key in the room layer);
//   - a doorway names the map it leads to by that map's LINK NAME, and the
//     views resolve it against each zone's `sourceFile` only. A doorway that
//     names a side map since folded into its town (`includes`), or an older
//     link name, is rewritten to the owning zone's `sourceFile`, so it opens
//     the right map and counts as a link between the two. One that leads into
//     its own map is no longer a doorway and loses the name. One nothing owns
//     is left as it is and reported.
//
// Nothing here matches rooms to Lich: that is graphBridge.ts's job, with its
// own rule (a tie stays unmatched, pitfall #202). A room's hand-set `lich`
// number is carried on the node but not used yet: no map sets one today.

import type { GenieZone } from '../mapTypes'
import { noteAliases } from '../mapTypes'
import { parseDamap, damapToZone, type DaMapArt } from './build/damapFormat'
import { runSliced } from '../../../timeSlice'

export interface DaZoneReport {
  maps: number
  rooms: number
  /** Doorways to another map, and how many of them had to be re-pointed. */
  doorways: number
  rewired: number
  /** Doorways that led into their own (merged) map: now plain rooms. */
  inward: number
  /** Doorways no map answers to: "<map> → <name>". */
  unresolved: string[]
  duplicateRooms: number
  /** Files that weren't maps, with why. */
  skipped: string[]
}

export interface DaZoneBuild {
  zones: Map<string, GenieZone>
  /** Zone id → its floors' painted pictures. */
  art: Map<string, DaMapArt[]>
  report: DaZoneReport
}
export interface DaZoneSet extends DaZoneBuild { stamp: string }

/** The installed files → the zone set. A generator so a caller can spread it
 *  over frames (`runSliced`) or run it in one go (`runSync`, the harness). */
export function* daZoneSteps(files: readonly { name: string; text: string }[]): Generator<void, DaZoneBuild> {
  const report: DaZoneReport = { maps: 0, rooms: 0, doorways: 0, rewired: 0, inward: 0, unresolved: [], duplicateRooms: 0, skipped: [] }
  const list: { zone: GenieZone; includes: string[]; art: DaMapArt[] }[] = []
  const sorted = [...files].filter(f => /\.damap$/i.test(f.name) && !f.name.startsWith('.')).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const taken = new Set<string>()
  for (const f of sorted) {
    try {
      const m = parseDamap(f.text)
      const zone = damapToZone(m)
      // The map's own name is its name on the world ("Shard to Gondola Area");
      // its link name is an old Genie file name ("Map66_STR3.xml").
      // A map saved without a name ("Untitled Map") is named by its link name.
      const unnamed = /^(untitled|unnamed) map$/i.test(m.name.trim())
      const named = unnamed ? m.file.replace(/\.xml$/i, '').replace(/^Map[0-9A-Za-z]*?_/, '').replace(/_/g, ' ').trim() || m.name : m.name
      if (unnamed) { zone.name = named; for (const n of zone.nodes) n.zoneName = named }
      zone.label = named
      const seen = new Set<number>()
      zone.nodes = zone.nodes.filter(n => { if (seen.has(n.id)) { report.duplicateRooms++; return false } seen.add(n.id); return true })
      if (!zone.nodes.length) { report.skipped.push(`${f.name}: no rooms`); continue }
      let id = zone.id
      for (let k = 1; taken.has(id); k++) id = `${zone.id}~${k}`
      taken.add(id)
      if (id !== zone.id) { zone.id = id; for (const n of zone.nodes) n.zoneId = id }
      list.push({ zone, includes: m.includes ?? [], art: m.art ?? [] })
    } catch (e) {
      report.skipped.push(`${f.name}: ${String((e as Error)?.message ?? e)}`)
    }
    yield
  }
  // One order for everything downstream (the bridge breaks ties by zone order).
  list.sort((a, b) => (a.zone.sourceFile < b.zone.sourceFile ? -1 : a.zone.sourceFile > b.zone.sourceFile ? 1 : 0))

  // Who answers to a link name: the map's own first, then the side maps folded
  // into it, then "Map<id>_…" for a map that still has that id.
  const owner = new Map<string, GenieZone>()
  for (const { zone } of list) if (!owner.has(zone.sourceFile.toLowerCase())) owner.set(zone.sourceFile.toLowerCase(), zone)
  for (const { zone, includes } of list) for (const inc of includes) if (!owner.has(inc.toLowerCase())) owner.set(inc.toLowerCase(), zone)
  const byId = new Map(list.map(({ zone }) => [zone.id.toLowerCase(), zone]))
  const ownerOf = (name: string): GenieZone | undefined => {
    const hit = owner.get(name.toLowerCase())
    if (hit) return hit
    const m = /^map([0-9a-z]+?)_/i.exec(name)
    return m ? byId.get(m[1].toLowerCase()) : undefined
  }
  yield

  const zones = new Map<string, GenieZone>()
  const art = new Map<string, DaMapArt[]>()
  for (const item of list) {
    const { zone } = item
    for (const n of zone.nodes) {
      const parts = noteAliases(n.note)
      if (!parts.some(a => a.toLowerCase().endsWith('.xml'))) continue
      const out: string[] = []
      for (const a of parts) {
        if (!a.toLowerCase().endsWith('.xml')) { out.push(a); continue }
        const to = ownerOf(a)
        if (!to) { report.doorways++; report.unresolved.push(`${zone.label ?? zone.name} → ${a}`); out.push(a); continue }
        if (to === zone) { report.inward++; continue }
        report.doorways++
        if (to.sourceFile !== a) report.rewired++
        out.push(to.sourceFile)
      }
      n.note = out.length ? out.join('|') : undefined
    }
    report.maps++
    report.rooms += zone.nodes.length
    zones.set(zone.id, zone)
    if (item.art.length) art.set(zone.id, item.art)
    yield
  }
  return { zones, art, report }
}

// ── The shared copy ───────────────────────────────────────────────────────────

/** Which download the maps are: the commit when it had one (an Update that
 *  found nothing new then rebuilds nothing), else the install time. */
function statusStamp(s: { installed: boolean; commit: string | null; installedAt: number | null; maps: number | null }): string {
  return s.installed ? `${s.commit ?? s.installedAt ?? ''}|${s.maps ?? ''}` : ''
}

let cache: { stamp: string; p: Promise<DaZoneSet | null> } | null = null

/** Da'Maps' zones, or null when nothing is downloaded. One build per download,
 *  shared by every map panel; two panels asking at once share the same run. */
export async function loadDaZones(): Promise<DaZoneSet | null> {
  const status = await window.api.daMapsStatus()
  const stamp = statusStamp(status)
  if (!stamp) return null
  if (cache?.stamp === stamp) return cache.p
  const p = (async (): Promise<DaZoneSet | null> => {
    const read = await window.api.daMapsRead()
    if (!read.status.installed || !read.files.length) return null
    const built = await runSliced(daZoneSteps(read.files))
    if (built.report.unresolved.length || built.report.skipped.length) {
      console.warn("[Da'Maps] loaded with notes:", { unresolved: built.report.unresolved, skipped: built.report.skipped })
    }
    return built.zones.size ? { ...built, stamp } : null
  })()
  cache = { stamp, p }
  // A failed read must not be remembered, or one bad moment sticks; nor an
  // empty one (no files read), which is the same thing without an error.
  p.then(set => { if (!set && cache?.p === p) cache = null }, () => { if (cache?.p === p) cache = null })
  return p
}

/** Forget the zones: an update replaced the files, or the player asked for a re-read. */
export function forgetDaZones(): void { cache = null }

// ── Pictures: released when no map is showing them ────────────────────────────
// A painted floor is a large image (the Crossing's is 4,659 × 4,686) kept as an
// object URL, plus its brightened copy on a light theme. They are world data,
// shared by every map view, so they are counted here: thirty seconds after the
// last view that draws them goes away, they are forgotten (damapsPictures.ts's
// `forgetDaPictures`), and fetched again from Lichborne's own copy when next shown.
let pictureHolds = 0
let pictureTimer: ReturnType<typeof setTimeout> | null = null
export function holdDaPictures(forget: () => void): () => void {
  pictureHolds++
  if (pictureTimer) { clearTimeout(pictureTimer); pictureTimer = null }
  let held = true
  return () => {
    if (!held) return
    held = false
    if (--pictureHolds > 0) return
    pictureTimer = setTimeout(() => { pictureTimer = null; if (pictureHolds === 0) forget() }, 30_000)
  }
}
