// Map panel — the per-character host for the map views: 'image' (Lich Map,
// MapImageView) and 'combined' (Graph, GraphMapView: the hand-drawn map with
// Lich's knowledge on top; DR only), switched by the toolbar and persisted
// under `scopedKey('mapViewMode')`. The separate Genie Maps view was folded
// into Graph in v1.2.0: a saved 'genie' (or the older 'graph' / 'lich-graph')
// opens Graph. Receives this GameWindow's live room signals (`roomTitle` /
// `roomDesc` / `roomExits` / `roomId`) and owns the DATA the views consume.
//
// Lich side: loads Lich's `map-*.json` and builds the indexes — `lichDb` by
// Lich `id`, `uidIndex` by the GAME uid (a different number space — Lich 5.20
// review), exact + normalized title indexes, and `imageIndex` by tile. The
// current room resolves uid → Lich id → `findRoom` title+description (both id
// spaces are tried because the subtitle slot is ambiguous); a no-match is
// debounced 400ms so the NEEDS-MAPPING banner can't flash mid-move (B109), and
// the DB reloads only on a real `lichMapVersion` CHANGE after mount (B174).
// Genie side: loads every zone XML from the shared `lichborne.genieMapsDir`
// progressively (generation-counted so a stale load aborts), through main's
// fingerprinted parse cache first, disambiguating duplicate zone ids the way
// Frostbite's mapreader does. `geniePersistRef` keeps the Genie view's zone +
// resolver breadcrumb alive across a view switch — one ref per instance, never
// module scope (pitfall #6). `memo`'d (B172): props are room primitives +
// stable callbacks, so it renders on room change, not every GameWindow render.
import { memo, useState, useRef, useEffect, useCallback } from 'react'
import type { LichRoom, GenieZone } from './mapTypes'
import { findRoom, parseGenieZone, lichTitle, normalizeMatchKey, roomForNumber } from './mapTypes'
import { scheduleSharedProfileSave } from '../../profile'
import { scopedKey } from '../../characterScope'
import { useCharacter } from '../../CharacterContext'
import { useProfileSaver } from '../../hooks/useProfileSaver'
import MapImageView from './MapImageView'
import type { GenieMatch } from './GenieMapView'
import { DA_MAPS_NAME, daMapsSetRoom } from './damaps/daMapsData'
import { loadDaZones, forgetDaZones, type DaZoneSet } from './damaps/damapZones'
import { forgetDaPictures } from './damaps/damapsPictures'
import GraphMapView, { type GraphData } from './GraphMapView'
import { buildGraphBridgeAsync } from '../../graphBridge'
import { buildGraphWorldAsync } from '../../graphWorld'
import { buildAtlasAsync, type Atlas } from '../../graphAtlas'
import type { DaMapsStatus, GameFamily, GenieMapsProgress, GenieMapsStatus, MapDataFile } from '../../../shared/types'
import { showToast } from '../../toasts'
import { IS_WINDOWS } from '../../lichSettings'
import { useSessionLichPath } from '../../sessionLich'
import LichSetupDialog from '../LichSetupDialog'
import { hasDrMaps } from '../../mapFamily'
import '../../styles/map-panel.css'

interface Props {
  roomTitle?: string
  roomDesc?:  string
  roomExits?: string[]   // live compass tokens ('e','nw',…) — Genie matcher exit-set discriminator
  roomId?:    number
  lichMapVersion?: number
  onSendCommand: (cmd: string) => void
  large?: boolean
  mapAnimations?: boolean   // Settings → Genie Map Animations; gates the per-room effects (the camera never glides, v0.20.5)
  // GS4 support: Lich Map works for both families (Lich saves per-game map
  // data — see findLichMapFile's comment in main.ts) but there is no GS4
  // Genie map data, so the Genie Maps view is gated off and 'image' is
  // forced regardless of a saved preference (e.g. one copied in via Profile
  // Transfer from a DR character). Undefined behaves like 'DR' (every
  // pre-GS4 call site).
  gameFamily?: GameFamily
}

const GENIE_DIR_KEY  = 'lichborne.genieMapsDir'
const NO_ZONES = new Map<string, GenieZone>()   // one identity for "no maps", so memos keyed on the zones hold
/** A character picked which map set Graph draws; its other map view follows. */
const MAP_SET_EVENT = 'lichborne:graph-map-set'
const GENIE_DIR_EVENT = 'lichborne:genie-maps-dir'

// ── Shared parse caches — module scope, DELIBERATELY (v0.19.9) ───────────────
//
// Both datasets below describe the WORLD, not a character: Lich's map database
// and the parsed Genie zones are identical for everyone. They were nonetheless
// parsed into per-COMPONENT state, so every mounted MapPanel held its own full
// copy — and MapPanel is per-character AND has two mount sites (the panel tab,
// `PanelFrame`, and the Maps overlay in GameWindow). Measured on a real
// install: 14.7 MB of Lich map JSON (~52k rooms) plus a 12.3 MB Genie cache,
// so a four-character session with maps showing could hold eight copies of
// ~27 MB of source before counting the 2–4× JSON→heap expansion.
//
// Caching here is safe precisely because the parsed values are IMMUTABLE and
// global. Everything per-character stays component state — `currentRoom`, the
// Genie breadcrumb (`geniePersistRef`, whose own comment rightly forbids
// hoisting it), zoom, view mode. That split is what keeps pitfall #6's
// per-session isolation intact: we share the world, never the session.
//
// Each cache keys on its SOURCE PATH, so a new map file (repository.lic
// downloads timestamped `map-<n>.json`) misses naturally. The in-flight
// promise is the other half: two panels mounting in the same frame — which is
// exactly what happens when you connect a second character, or open the Maps
// overlay over an existing panel — would otherwise both parse. Rejections are
// never cached; only a completed parse is stored.

type LichDbBundle = {
  db:    Map<number, LichRoom>
  byUid: Map<number, LichRoom>
  ti:    Map<string, LichRoom[]>
  tn:    Map<string, LichRoom[]>
  ii:    Map<string, LichRoom[]>
}

// One entry per map FILE PATH, not one for the whole app (v1.1.0): a DR and a
// GemStone character read different files (and a character can run from its
// own Lich install, DESIGN §56.7.1). With a single slot each load evicted the
// other's, so opening one character's map re-parsed the whole file whenever the
// other game's map had loaded since. Storing a file drops the other files in
// its folder (Lich's older `map-<n>.json`), so the cache holds one map per
// folder in use and never grows with Lich's downloads.
const lichDbCaches = new Map<string, { key: string; data: LichDbBundle }>()
let lichDbInflight: { key: string; p: Promise<LichDbBundle> } | null = null
const fileDir = (p: string) => p.replace(/[\\/][^\\/]*$/, '')

/** The cached map for this exact file version, if any. */
function lichDbCached(key: string): LichDbBundle | undefined {
  const e = lichDbCaches.get(key.slice(0, key.lastIndexOf('|')))
  return e?.key === key ? e.data : undefined
}

// Told to every MapPanel in this window when a NEW copy of shared map data
// lands (a parse, not a cache hit), so a panel still holding the old copy
// takes the new one. Without it, a ↺ in one character's map, or a change one
// panel noticed first, left the other characters on the old maps and kept two
// copies in memory.
const MAP_DATA_EVENT = 'lichborne:map-data-loaded'
const announceMapData = () => setTimeout(() => window.dispatchEvent(new Event(MAP_DATA_EVENT)), 0)

/** Parse Lich's map JSON into the five lookup structures, once per file path
 *  AND version (`stamp` = time and size, from main): a rewritten file at the
 *  same path is a new key, an unchanged one is served from memory (v1.1.0). */
function loadLichBundle(jsonPath: string, force: boolean, stamp = ''): Promise<LichDbBundle> {
  const key = `${jsonPath}|${stamp}`
  if (force) {
    if (lichDbCaches.get(jsonPath)?.key === key) lichDbCaches.delete(jsonPath)
    if (lichDbInflight?.key === key) lichDbInflight = null
  }
  const hit = lichDbCached(key)
  if (hit) return Promise.resolve(hit)
  if (lichDbInflight?.key === key) return lichDbInflight.p

  const p = (async (): Promise<LichDbBundle> => {
    const raw = await window.api.readFile(jsonPath)
    if (!raw) throw new Error('Could not read map file')
    const rooms: LichRoom[] = JSON.parse(raw)
    const db    = new Map<number, LichRoom>()
    // SECOND index, keyed by the GAME uid (Lich 5.20 review).
    //
    // `r.id` is LICH's own room id; `r.uid` is the game's. They are different
    // number spaces — in a real DR map, ids run 1–52274 while uids run up to
    // 9.8 million, and only 471 of 15,521 uids collide with any id. The
    // `roomId` we look up with comes from `<nav rm>` and the subtitle marker,
    // which Lich's own code calls "the authoritative room UID" — i.e. the GAME
    // id. So an id-only index missed ~97% of lookups and fell through to the
    // fragile title+desc match every time, which is the "map lost me" symptom.
    //
    // This is not a 5.20 regression; 5.20 is what makes it FIXABLE. DR now
    // emits `<nav rm>` on EVERY arrival, so the uid is reliably present rather
    // than only when the player had the game's ShowRoomID flag on.
    const byUid = new Map<number, LichRoom>()
    const ti    = new Map<string, LichRoom[]>()
    const tn    = new Map<string, LichRoom[]>()
    const ii    = new Map<string, LichRoom[]>()
    for (const r of rooms) {
      if (typeof r?.id !== 'number') continue
      db.set(r.id, r)
      // A room can carry several uids (merged/aliased rooms), so index each.
      if (Array.isArray(r.uid)) {
        for (const u of r.uid) if (typeof u === 'number' && u > 0) byUid.set(u, r)
      }
      const t = lichTitle(r)
      if (t) {
        if (!ti.has(t)) ti.set(t, []); ti.get(t)!.push(r)
        const k = normalizeMatchKey(t)
        if (k) { if (!tn.has(k)) tn.set(k, []); tn.get(k)!.push(r) }
      }
      if (r.image) { if (!ii.has(r.image)) ii.set(r.image, []); ii.get(r.image)!.push(r) }
    }
    const data = { db, byUid, ti, tn, ii }
    const dir = fileDir(jsonPath)
    for (const p of [...lichDbCaches.keys()]) if (p !== jsonPath && fileDir(p) === dir) lichDbCaches.delete(p)
    lichDbCaches.set(jsonPath, { key, data })
    announceMapData()
    return data
  })()

  lichDbInflight = { key, p }
  // Drop the in-flight entry either way; a rejection must not be memoized, or
  // one transient read failure would poison every later mount.
  p.finally(() => { if (lichDbInflight?.p === p) lichDbInflight = null }).catch(() => {})
  return p
}

let genieCache:    { key: string; data: Map<string, GenieZone> } | null = null
let genieInflight: { key: string; p: Promise<Map<string, GenieZone> | null> } | null = null

/** The Genie disk-cache fast path, shared across panels. Null = cold, caller parses XML. */
function loadGenieCached(dir: string): Promise<Map<string, GenieZone> | null> {
  if (genieCache?.key === dir)    return Promise.resolve(genieCache.data)
  if (genieInflight?.key === dir) return genieInflight.p

  const p = (async (): Promise<Map<string, GenieZone> | null> => {
    const cached = await window.api.genieCacheLoad(dir)
    if (!cached || !Array.isArray(cached) || cached.length === 0) return null
    const zones = new Map<string, GenieZone>()
    for (const z of cached as GenieZone[]) if (z?.id) zones.set(z.id, z)
    if (zones.size === 0) return null
    genieCache = { key: dir, data: zones }
    announceMapData()
    return zones
  })()

  genieInflight = { key: dir, p }
  p.finally(() => { if (genieInflight?.p === p) genieInflight = null }).catch(() => {})
  return p
}

/** Publish a freshly XML-parsed zone set so sibling panels skip the cold path. */
function primeGenieCache(dir: string, zones: Map<string, GenieZone>): void {
  if (zones.size > 0) { genieCache = { key: dir, data: zones }; announceMapData() }
}

/** Forget the parsed zones for `dir` — its files were just replaced at the same path. */
function bustGenieCache(dir: string): void {
  if (genieCache && samePath(genieCache.key, dir))       genieCache = null
  if (genieInflight && samePath(genieInflight.key, dir)) genieInflight = null
}

// ── Graph map data (v1.1.0) — the same rule: the world is shared ─────────────
//
// The bridge between the two maps, the world layout and the atlas of things all
// describe the WORLD, so they are built once per app and handed to every
// MapPanel, keyed by the IDENTITY of the shared Lich room map and Genie zone
// map above (a reload of either makes a new Map, so a stale build misses on its
// own). The in-flight promise is kept for the two-panels-in-one-frame case.
// What a character is looking at (lens, zone, world or zone) stays in
// GraphMapView's own state.

// One entry per ZONE SET (v1.2.0), held weakly by the set itself: Graph draws
// Da'Maps' maps or Genie's, and two characters can be on different sets. With
// a single slot each switch between them rebuilt the match (about 0.4 s); now
// each set keeps its own until that set is reloaded and its Map is dropped.
const graphCache    = new WeakMap<Map<string, GenieZone>, { db: Map<number, LichRoom>; data: GraphData }>()
const graphInflight = new WeakMap<Map<string, GenieZone>, { db: Map<number, LichRoom>; p: Promise<GraphData> }>()

/** Match the two maps and place every zone on the world, once per pair of datasets. */
function loadGraphData(db: Map<number, LichRoom>, zones: Map<string, GenieZone>): Promise<GraphData> {
  const hit = graphCache.get(zones)
  if (hit?.db === db) return Promise.resolve(hit.data)
  const going = graphInflight.get(zones)
  if (going?.db === db) return going.p
  const p = (async (): Promise<GraphData> => {
    // In slices of about 8 ms (timeSlice.ts), so the window keeps drawing, and a
    // zoom keeps its frames, while a quarter-second of matching runs.
    const bridge = await buildGraphBridgeAsync(zones, db.values())
    const data = { bridge, world: await buildGraphWorldAsync(zones, bridge, db) }
    graphCache.set(zones, { db, data })
    return data
  })()
  graphInflight.set(zones, { db, p })
  p.finally(() => { if (graphInflight.get(zones)?.p === p) graphInflight.delete(zones) }).catch(() => {})
  return p
}

type AtlasBundle = { atlas: Atlas; files: MapDataFile[] }
let atlasCache:    { db: Map<number, LichRoom>; lichPath: string; stamp: string; data: AtlasBundle } | null = null
let atlasInflight: { db: Map<number, LichRoom>; lichPath: string; stamp: string; p: Promise<AtlasBundle> } | null = null

/** What is where: Lich's data files (read in main) merged with the map's own
 *  tags. Keyed by the files' sizes and times too, so a dr-scripts update that
 *  rewrites them mid-session is picked up the next time a map asks (v1.1.0);
 *  asking costs a few stats in main, and nothing is rebuilt unless they changed. */
async function loadAtlas(db: Map<number, LichRoom>, lichPath: string): Promise<AtlasBundle> {
  const stamp = await window.api.lichMapDataStamp(lichPath).catch(() => '')
  if (atlasCache?.db === db && atlasCache.lichPath === lichPath && atlasCache.stamp === stamp) return atlasCache.data
  if (atlasInflight?.db === db && atlasInflight.lichPath === lichPath && atlasInflight.stamp === stamp) return atlasInflight.p
  const p = (async (): Promise<AtlasBundle> => {
    // A failed read still gives a working atlas from the map's tags.
    const res = await window.api.lichMapData(lichPath).catch(() => ({ rows: [], files: [] }))
    const data = { atlas: await buildAtlasAsync(res.rows, db.values()), files: res.files }
    const fresher = atlasCache?.db === db && atlasCache.lichPath === lichPath
    atlasCache = { db, lichPath, stamp, data }
    // Same map, newer data files: other panels showing Graph take it too.
    if (fresher) announceMapData()
    return data
  })()
  atlasInflight = { db, lichPath, stamp, p }
  p.finally(() => { if (atlasInflight?.p === p) atlasInflight = null }).catch(() => {})
  return p
}

/**
 * The world data for Sage (v2.0.0, sage/sageWorld.ts): Lich's map and the atlas
 * of what is where. It goes through the SAME shared caches as every map view,
 * so once a map has been open it costs a few file stats; otherwise this is the
 * one-time load a map view would do (Lich's map is about 15 MB of JSON, parsed
 * once per app). Asked for only when a question is about a place. Null when
 * Lich's map isn't on this computer.
 */
export async function loadWorldData(lichPath: string, family: GameFamily | undefined): Promise<{ atlas: Atlas; db: Map<number, LichRoom>; byUid: Map<number, LichRoom> } | null> {
  if (!lichPath) return null
  try {
    const found = await window.api.findLichMapFile(lichPath, family)
    if (!found || 'missing' in found) return null
    const bundle = await loadLichBundle(found.jsonPath, false, found.stamp ?? '')
    const { atlas } = await loadAtlas(bundle.db, lichPath)
    return { atlas, db: bundle.db, byUid: bundle.byUid }
  } catch {
    return null
  }
}

// The Genie folder's fingerprint (main's `name:mtime:size` list) at the time
// its zones were loaded, per folder. A map compares it with the folder's
// current one when it is shown or the window regains focus, so a folder
// updated while Lichborne runs (Genie's own updater, a git pull) is reloaded.
const genieSeenFp = new Map<string, string>()

/** Folder paths compared loosely. A trailing separator never matters; case and
 *  `\` vs `/` only on Windows. On Linux (and a case-sensitive Mac volume)
 *  `Maps` and `maps` are different folders, and `\` is a legal file name
 *  character, so there only the trailing `/` is ignored. */
function samePath(a: string, b: string): boolean {
  const n = (p: string) => IS_WINDOWS
    ? p.replace(/[\\/]+$/, '').replace(/\\/g, '/').toLowerCase()
    : p.replace(/\/+$/, '')
  return !!a && !!b && n(a) === n(b)
}

/** The download's progress as a few words for the map toolbar. */
function genieJobText(p: GenieMapsProgress): string {
  if (p.phase === 'download') {
    if (p.total) return `${Math.round(p.received / p.total * 100)}%`
    return `${(p.received / 1048576).toFixed(1)} MB`
  }
  if (p.phase === 'extract') return 'unpacking'
  return 'finishing'
}

// ── What the Graph map needs ─────────────────────────────────────────────────
//
// The Graph map needs ONE thing: a set of hand-drawn maps on this computer
// (v1.2.0; until then it also needed Lich's map). Without one its button is
// greyed, and clicking it opens this checklist instead of an empty map: what's
// missing and the one thing to do about it. Lich's map is listed too, as the
// optional half: with it Graph knows your exact room, finds things, shows the
// world and walks with ;go2. Once maps are there the same view becomes the
// Graph map with no further click. Module scope, not inside MapPanel, so its
// buttons keep focus across re-renders (UX standard #4).
type LichNeed = 'ready' | 'no-lich-path' | 'no-map-file' | 'error'
type GenieNeed = 'ready' | 'loading' | 'missing' | 'empty'

export function GraphNeeds({ lich, lichError, lichRooms, genie, genieMaps, genieDir, job, genieProgress,
  onLichSetup, onRetryLich, onDownload, onPickFolder }: {
  lich: LichNeed; lichError: string | null; lichRooms: number
  genie: GenieNeed; genieMaps: number; genieDir: string; job: string | null
  genieProgress: { loaded: number; total: number } | null
  onLichSetup: () => void; onRetryLich: () => void; onDownload: () => void; onPickFolder: () => void
}) {
  const lichText = lich === 'ready' ? `Found: ${lichRooms.toLocaleString()} rooms.`
    : lich === 'no-lich-path' ? "Not found: Lich isn't set up on this computer."
    : lich === 'no-map-file' ? "Not found: Lich is set up, but its map file (map-*.json) isn't in its data folder yet."
    : `Couldn't be read${lichError ? `: ${lichError.replace(/^Error:\s*/, '').replace(/\.$/, '')}` : ''}.`
  const genieText = genie === 'ready' ? `Found: ${genieMaps} maps.`
    : genie === 'loading' ? `Loading${genieProgress ? ` (${genieProgress.loaded}/${genieProgress.total})` : '…'}`
    : genie === 'empty' ? `No maps could be read from ${genieDir}.`
    : "Not downloaded yet. The Genie maps team's maps and Damiza's Da'Maps, from GitHub."
  return (
    <div className="map-canvas-wrap">
      <div className="map-empty gx-needs">
        <div className="map-empty-icon">🗺</div>
        <div className="map-empty-msg">The Graph map needs its maps</div>
        <div className="gx-needs-what">
          A hand-drawn map of DragonRealms that follows you as you move.
          Right-click any room to walk there.
        </div>
        <ul className="gx-needs-list">
          <li className={`gx-needs-row${genie === 'ready' ? ' gx-needs-row--ok' : ''}`}>
            <span className="gx-needs-mark" aria-hidden="true">{genie === 'ready' ? '✓' : '○'}</span>
            <span className="gx-needs-name">The maps</span>
            <span className="gx-needs-state">{genieText}</span>
            {(genie === 'missing' || genie === 'empty') && (
              <span className="gx-needs-act">
                <button className="map-btn map-btn--primary" onClick={onDownload} disabled={!!job}
                  title="Download the Genie maps and Da'Maps from GitHub into Lichborne's own folder">
                  {job ? `Downloading… ${/\d/.test(job) ? job : ''}`.trim() : '⇩ Download maps'}
                </button>
                {!job && (
                  <button className="map-btn" onClick={onPickFolder}
                    title="Use a Genie maps folder you already have, such as Genie's own Maps folder">📁 Use a folder…</button>
                )}
              </span>
            )}
          </li>
          <li className={`gx-needs-row${lich === 'ready' ? ' gx-needs-row--ok' : ''}`}>
            <span className="gx-needs-mark" aria-hidden="true">{lich === 'ready' ? '✓' : '○'}</span>
            <span className="gx-needs-name">Lich's map (optional)</span>
            <span className="gx-needs-state">{lichText}</span>
            {lich !== 'ready' && (
              <span className="gx-needs-act">
                {lich === 'error'
                  ? <button className="map-btn" onClick={onRetryLich}>↺ Try again</button>
                  : <button className="map-btn" onClick={onLichSetup}>Lich Setup…</button>}
              </span>
            )}
          </li>
        </ul>
        <div className="gx-needs-note">
          The map opens here by itself once the maps are found. Lich's map adds
          your exact room, things to find (forage, hunting, shops, shrines), the
          whole world, and walking with <code>;go2</code>.
        </div>
      </div>
    </div>
  )
}

// B172: memoized — the map re-renders when the room actually changes (its
// props are room primitives + stable callbacks), not on every GameWindow
// render (vitals ticks, main-text batches).
export default memo(function MapPanel({ roomTitle = '', roomDesc = '', roomExits, roomId, lichMapVersion = 0, onSendCommand, large = false, mapAnimations = false, gameFamily }: Props) {
  const character = useCharacter()
  const saveProfile = useProfileSaver()
  // The Lich Map is the only map a GemStone character gets; Genie, Graph and
  // Da'Maps are DragonRealms features (mapFamily.ts, the one rule).
  const lichMapOnly = !hasDrMaps(gameFamily)
  // The install this character's session started from (DESIGN §56.7.1): a GS4
  // character on its own install reads that install's maps/.
  const lichPath = useSessionLichPath()

  // ── View mode (per-character) ────────────────────────────────────────────────
  // 'image' is the Lich Map (image tiles) and 'combined' is the Graph map,
  // the hand-drawn map (v1.1.0; the only hand-drawn view since v1.2.0). GS4
  // support: there are no hand-drawn maps for GemStone, so a GS4 character is
  // FORCED to 'image' regardless of a saved preference (e.g. one that arrived
  // via Profile Transfer from a DR character) — checked first, before the
  // normal saved-value read. The stored word stays 'combined', never 'graph':
  // that word belonged to a view removed in v0.6.3.
  // A character that has never picked a view starts UNDECIDED (null) and is
  // given one once Lich's map has loaded or failed (the effect after the
  // derived state below): the Lich Map when Lich's map is there, else Graph,
  // which needs no Lich (Sekmeht: a new player without Lich gets the map
  // that works for them). Nothing is drawn before then anyway (every view waits
  // for dbStatus), and null is never saved, so "never picked" stays knowable.
  // v1.2.0: the Genie Maps view is gone. Graph draws the same map and works
  // without Lich, so a saved 'genie' (and the older 'graph' / 'lich-graph')
  // opens Graph. The fold happens here, at load, and the effect below saves it.
  // The Da'Maps view went the same way: its maps are the ones Graph draws by
  // default, so a saved 'damaps' opens Graph too.
  const [viewMode, setViewMode] = useState<'image' | 'combined' | null>(() => {
    if (lichMapOnly) return 'image'
    try {
      const v = localStorage.getItem(scopedKey(character, 'mapViewMode'))
      if (v === 'image' || v === 'combined') return v
      if (v === 'genie' || v === 'damaps' || v === 'graph' || v === 'lich-graph') return 'combined'
      return null
    } catch { return 'image' }
  })
  useEffect(() => {
    if (viewMode === null) return
    try {
      localStorage.setItem(scopedKey(character, 'mapViewMode'), viewMode)
      saveProfile()
    } catch {}
  }, [character, viewMode, saveProfile])

  // ── Lich database ────────────────────────────────────────────────────────────
  const [dbStatus, setDbStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [dbError,  setDbError]  = useState<string | null>(null)
  // State maps are passed as props to sub-components
  const [lichDb,     setLichDb]     = useState<Map<number, LichRoom>>(new Map())
  const [imageIndex, setImageIndex] = useState<Map<string, LichRoom[]>>(new Map())
  // Title index is only used for lookups — ref avoids prop drilling
  const titleIndex     = useRef<Map<string, LichRoom[]>>(new Map())
  const uidIndex       = useRef<Map<number, LichRoom>>(new Map())
  // Secondary index keyed by normalizeMatchKey(title). Used as a forgiving
  // fallback when the exact-case lookup misses — fixes case/bracket/whitespace
  // drift between Lich titles and Genie node names. Same value lists; just a
  // different key derivation.
  const normTitleIndex = useRef<Map<string, LichRoom[]>>(new Map())
  const mapsDirRef = useRef<string>('')
  // Which map-*.json the Lich map came from (`path|time:size`), so a newer or
  // rewritten one can be noticed.
  const loadedMapFileRef = useRef<string>('')

  // ── Current room ─────────────────────────────────────────────────────────────
  const [currentRoom, setCurrentRoom] = useState<LichRoom | undefined>()
  const roomTitleRef = useRef(roomTitle)
  const roomDescRef  = useRef(roomDesc)
  const roomIdRef    = useRef(roomId)
  useEffect(() => { roomTitleRef.current = roomTitle }, [roomTitle])
  useEffect(() => { roomDescRef.current  = roomDesc  }, [roomDesc])
  useEffect(() => { roomIdRef.current    = roomId    }, [roomId])

  // ── Genie augmentation ───────────────────────────────────────────────────────
  const [genieMapsDir, setGenieMapsDir] = useState<string>(() => {
    try { return localStorage.getItem(GENIE_DIR_KEY) ?? '' } catch { return '' }
  })
  const [genieStatus,   setGenieStatus]   = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [genieProgress, setGenieProgress] = useState<{ loaded: number; total: number } | null>(null)
  // Parsed Genie zones, keyed by `zone.id` attribute (Genie XML's per-file
  // numeric id, typically matching the map number in the filename).
  // Populated by `loadGenie` below; consumed by GenieMapView.
  const [genieZones, setGenieZones] = useState<Map<string, GenieZone>>(new Map())
  const genieGenRef = useRef(0)  // incremented on each load start/cancel to abort stale loads
  // Genie view state that must OUTLIVE the view switch. Switching to the Lich
  // map unmounts GenieMapView, which used to drop both the displayed zone and
  // the resolver's breadcrumb — and without the breadcrumb an ambiguous
  // same-titled room can fail to resolve, stranding the map on "waiting for
  // game data" with no way back. MapPanel is per-CHARACTER and stays mounted
  // across the switch, so it holds them. One ref per MapPanel instance means
  // no cross-session bleed (pitfall #6) — never hoist this to module scope.
  // `scale` is the zoom, so World → Zone and a switch between map views come
  // back at the zoom you left (Sekmeht: "it just needs to remember the zoom").
  // One per MAP SET (v1.2.0): the two sets share zone ids ("1" is the Crossing
  // in both) but not rooms, so a breadcrumb from one must never be walked from
  // in the other.
  type GeniePersist = { zoneId: string; level: number; prev: GenieMatch | null; scale?: number }
  const geniePersistRef = useRef<{ genie: GeniePersist; damaps: GeniePersist }>(
    { genie: { zoneId: '', level: 0, prev: null }, damaps: { zoneId: '', level: 0, prev: null } })

  // ── Load Lich JSON ───────────────────────────────────────────────────────────

  // `force` busts the shared cache — used by the ↺ button, the player asking
  // for a re-read whatever the file looks like. Every other reload goes
  // through refreshLichDbIfChanged below.
  const loadLichDb = useCallback(async (force = false) => {
    if (!lichPath) { setDbStatus('error'); setDbError('no-lich-path'); return }
    setDbStatus('loading')
    const result = await window.api.findLichMapFile(lichPath, gameFamily)
    // `missing: 'lich'`: no Lich at that path at all (main checks, ~ expanded),
    // which reads as "the Lich Map needs Lich", not "a map file is missing".
    if (!result || 'missing' in result) { setDbStatus('error'); setDbError(result ? 'no-lich-path' : 'no-map-file'); return }
    mapsDirRef.current = result.mapsDir
    loadedMapFileRef.current = `${result.jsonPath}|${result.stamp ?? ''}`
    try {
      // Parsed once per file path across every mounted MapPanel — see the
      // shared-cache note at module scope. The maps handed back are read-only
      // as far as this component is concerned; nothing below mutates them.
      const { db, byUid, ti, tn, ii } = await loadLichBundle(result.jsonPath, force, result.stamp ?? '')
      titleIndex.current     = ti
      normTitleIndex.current = tn
      uidIndex.current       = byUid
      setLichDb(db)
      setImageIndex(ii)
      setDbStatus('ready')
      setCurrentRoom(
        roomIdRef.current !== undefined
          ? (roomForNumber(byUid, db, roomIdRef.current, roomTitleRef.current,
               { titleIndex: ti, normTitleIndex: tn, desc: roomDescRef.current, onRetitled: 'text' })
             ?? findRoom(ti, roomTitleRef.current, roomDescRef.current, tn))
          : findRoom(ti, roomTitleRef.current, roomDescRef.current, tn)
      )
    } catch (e) {
      setDbStatus('error')
      setDbError(String(e))
    }
  }, [lichPath]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadLichDb() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Reload only when Lich's newest map file differs from the one loaded (a new
  // file, or the same file rewritten: path, time and size are compared). A
  // reload puts the panel on "Loading…" and remounts the map view, so it must
  // not run for nothing: Lich prints "--- Map loaded" at the start of every
  // Lich session, for a file Lichborne usually already has (v1.1.0).
  const refreshLichDbIfChanged = useCallback(async () => {
    if (!lichPath || dbStatus !== 'ready') { if (dbStatus === 'error') loadLichDb(); return }
    const r = await window.api.findLichMapFile(lichPath, gameFamily).catch(() => null)
    if (r && !('missing' in r) && `${r.jsonPath}|${r.stamp ?? ''}` !== loadedMapFileRef.current) loadLichDb()
  }, [lichPath, dbStatus, gameFamily, loadLichDb])

  // ── Auto-reload when repository.lic downloads a new map database ────────────

  // B174: fire only on a version CHANGE after mount. The old `=== 0` guard
  // only skipped the very first render of a session — once Lich had printed
  // "--- Map loaded" (version ≥ 1), every REMOUNT of this panel ran the
  // mount-effect load AND this effect = the whole multi-second Lich JSON
  // parsed twice back-to-back. Initializing the ref to the mount-time version
  // makes mount-loading the mount effect's job alone.
  const lastMapVersionRef = useRef(lichMapVersion)
  useEffect(() => {
    if (lichMapVersion === lastMapVersionRef.current) return
    lastMapVersionRef.current = lichMapVersion
    // Not forced: the cache key includes the file's time and size, so a
    // rewritten file at the same path is already a different key (v1.1.0).
    // The whole check, not just Lich's map: this line comes as a Lich session
    // starts, which is also when Lich syncs its scripts and data files from its
    // repository (new hunting grounds, shops…), so the Graph map's Find looks too.
    // A map that wasn't there before (a new player's first Lich session
    // downloads it) is loaded outright; the check only compares a loaded one.
    if (dbStatus === 'error') void loadLichDb()
    else recheckRef.current()
  }, [lichMapVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Match current room when title/desc changes ───────────────────────────────
  //
  // During fast movement the room title, description, and id update across
  // separate render commits — there's a brief window where the title has
  // advanced to the new room but the description / id haven't caught up,
  // so `findRoom` returns undefined and the "NEEDS MAPPING" banner flashes
  // for a single frame before the next prop settles and the match resolves.
  // (B109)
  //
  // Match resolved → commit immediately so the indicator tracks the player.
  // No match → delay the `setCurrentRoom(undefined)` by 400ms. If a real
  // match arrives in the meantime, the effect's cleanup cancels the timer
  // and the banner never paints. If the player genuinely is in an unmapped
  // room and stays there, the 400ms wait is imperceptible before the
  // diagnostic appears.
  useEffect(() => {
    if (dbStatus !== 'ready') return
    // uid FIRST, then Lich's own id, then title+desc. Both id spaces are tried
    // because the subtitle's " - NNNN" slot is genuinely ambiguous: it holds the
    // GAME's room number natively, but Lich's `display_lichid` puts its OWN id
    // in the same place, and nothing in the text distinguishes them. Trying both
    // maps makes the lookup correct either way instead of guessing.
    const found = roomId !== undefined
      ? (roomForNumber(uidIndex.current, lichDb, roomId, roomTitle,
           { titleIndex: titleIndex.current, normTitleIndex: normTitleIndex.current, desc: roomDesc, onRetitled: 'text' })
         ?? findRoom(titleIndex.current, roomTitle, roomDesc, normTitleIndex.current))
      : findRoom(titleIndex.current, roomTitle, roomDesc, normTitleIndex.current)
    if (found) {
      setCurrentRoom(found)
      return
    }
    const h = setTimeout(() => setCurrentRoom(undefined), 400)
    return () => clearTimeout(h)
  }, [roomTitle, roomDesc, roomId, dbStatus, lichDb])

  // ── Da'Maps download status (v1.2.0) ────────────────────────────────────────
  // Main broadcasts progress and the finished status to every window, as it
  // does for the Genie maps. An update replaced the files: the zones built from
  // them and their pictures are forgotten, and the new status below reloads them.
  const [daMaps, setDaMaps] = useState<DaMapsStatus | null>(null)
  const [daJob, setDaJob] = useState<string | null>(null)
  useEffect(() => {
    if (lichMapOnly) return
    let live = true
    window.api.daMapsStatus().then(s => { if (live) setDaMaps(s) })
      .catch(() => { if (live) setDaMaps({ dir: '', installed: false, commit: null, installedAt: null, maps: null }) })
    const offProgress = window.api.onDaMapsProgress(p => setDaJob(p.phase === 'done' ? null : genieJobText(p)))
    // The reload is asked for outright, not left to a changed commit: an Update
    // that finds the same commit still replaced the folder, and forgetting the
    // pictures revoked their URLs, so the zones (and with them the picture on
    // screen) have to be loaded again or a dead URL stays in use.
    const offUpdated = window.api.onDaMapsUpdated(s => { forgetDaZones(); forgetDaPictures(); setDaMaps(s); setDaReload(n => n + 1) })
    return () => { live = false; offProgress(); offUpdated() }
  }, [lichMapOnly])

  // ── Which set of maps Graph draws (v1.2.0) ──────────────────────────────────
  // Da'Maps (Damiza's own maps) when they are on this computer, Genie's as the
  // fallback for the whole set (Sekmeht). A character can choose the other in
  // Graph settings; the choice is per character, under its own key so the two
  // writers of map prefs (this panel and GraphMapView) never share one.
  // `activeSet` is null until Da'Maps' status has answered: nothing is loaded
  // before then, so only the set that will be drawn is ever read (the other
  // would be ten megabytes held for nothing, pitfall #159).
  const [mapSetPref, setMapSetPref] = useState<'damaps' | 'genie' | null>(() => {
    try { const v = localStorage.getItem(scopedKey(character, 'graphMapSet')); return v === 'damaps' || v === 'genie' ? v : null } catch { return null }
  })
  const pickMapSet = (set: 'damaps' | 'genie') => {
    setMapSetPref(set)
    try { localStorage.setItem(scopedKey(character, 'graphMapSet'), set); saveProfile() } catch { /* the choice still holds for this session */ }
    // Asking for a set is a fresh try after a failed read of it.
    if (set === 'damaps') { forgetDaZones(); setDaReload(n => n + 1) }
    if (set === 'genie') retryGenie()
    // This character's other map (the docked one, or the Maps window) follows.
    window.dispatchEvent(new CustomEvent(MAP_SET_EVENT, { detail: { character, set } }))
  }
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as { character?: string; set?: 'damaps' | 'genie' } | undefined
      if (d?.character === character && (d.set === 'damaps' || d.set === 'genie')) setMapSetPref(d.set)
    }
    window.addEventListener(MAP_SET_EVENT, on)
    return () => window.removeEventListener(MAP_SET_EVENT, on)
  }, [character])
  const [daSet, setDaSet] = useState<DaZoneSet | null>(null)
  const [daSetStatus, setDaSetStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [daReload, setDaReload] = useState(0)
  const daInstalled = !!daMaps?.installed
  // Each set falls back to the other when its own files can't be read, so a
  // bad folder is never a dead end while the other set is on the computer.
  const activeSet: 'damaps' | 'genie' | null = lichMapOnly || daMaps === null ? null
    : mapSetPref === 'genie' && genieMapsDir && !(genieStatus === 'error' && daInstalled && daSetStatus !== 'error') ? 'genie'
    : daInstalled && !(daSetStatus === 'error' && genieMapsDir) ? 'damaps'
    : 'genie'
  const activeSetRef = useRef(activeSet)
  activeSetRef.current = activeSet
  const daStamp = daMaps?.installed ? `${daMaps.commit ?? daMaps.installedAt ?? ''}` : ''
  // A new download (or ↺) is a fresh try after a failed read.
  useEffect(() => { setDaSetStatus(st => (st === 'error' ? 'idle' : st)) }, [daStamp, daReload])
  const lichSettled = dbStatus === 'ready' || dbStatus === 'error'
  useEffect(() => {
    if (activeSet !== 'damaps' || !lichSettled) return
    let live = true
    // An update keeps the maps on screen until the new ones are ready.
    setDaSetStatus(st => (st === 'ready' ? st : 'loading'))
    loadDaZones().then(set => {
      if (!live) return
      if (!set) { setDaSet(null); setDaSetStatus('error'); return }
      setDaSet(prev => { if (prev !== set) announceMapData(); return set })
      setDaSetStatus('ready')
    }).catch(err => {
      console.error("[graph map] reading Da'Maps failed:", err)
      if (live) setDaSetStatus('error')
    })
    // Leaving mid-load (the set changed) must not leave "loading" behind: the
    // ↺ button and the update checks wait on it.
    return () => { live = false; setDaSetStatus(st => (st === 'loading' ? 'idle' : st)) }
  }, [activeSet, daStamp, daReload, lichSettled])

  // ── Load Genie XML progressively ─────────────────────────────────────────────
  //
  // Genie Map view consumes parsed zones directly — no Lich-room matching, no
  // augment plumbing, no orphan tracking. The XML's own coordinates are
  // authoritative. This is dramatically simpler than the previous Lich-Graph
  // augmentation pipeline (which has been removed along with that view).

  const loadGenie = useCallback(async (dir: string) => {
    // GemStone uses Lich's map only (no Genie maps exist for it, Tysong): a GS4
    // panel never shows the Genie or Graph views, so it never loads them, even
    // with the app-wide Genie folder set by a DragonRealms character.
    if (!dir || lichMapOnly) return
    const gen = ++genieGenRef.current
    setGenieStatus('loading')
    setGenieProgress(null)
    setGenieZones(new Map())

    try {
      // Cache fast path, now shared across panels (see the module-scope note).
      // Main process checks a fingerprint (XML filenames + mtimes + sizes)
      // against the on-disk cache; returns the parsed zones if they match,
      // null otherwise. On a typical re-launch this skips the multi-second
      // DOMParser pass and gets the user to a ready map in ~50ms — and on a
      // SECOND panel it now costs nothing at all, where it used to re-parse
      // the whole 12 MB cache into a second Map.
      // The folder's state BEFORE reading it, so a change made during the read
      // still counts as a change next time. A panel served from another panel's
      // in-memory copy keeps that copy's fingerprint, so if the folder changed
      // since, its own check notices.
      const fpBefore = await window.api.genieCacheFingerprint(dir).catch(() => '')
      const fromMemory = !!genieCache && samePath(genieCache.key, dir)
      const cachedMap = await loadGenieCached(dir)
      if (gen !== genieGenRef.current) return
      if (cachedMap) {
        if (!fromMemory || !genieSeenFp.has(dir)) genieSeenFp.set(dir, fpBefore)
        setGenieZones(cachedMap)
        setGenieStatus('ready')
        return
      }

      const files = await window.api.listMapDir(dir)
      if (gen !== genieGenRef.current) return
      if (!files) throw new Error('Cannot list Genie maps directory')
      const xmlFiles = files.filter(f => f.name.toLowerCase().endsWith('.xml'))
      setGenieProgress({ loaded: 0, total: xmlFiles.length })

      const newZones = new Map<string, GenieZone>()

      for (let i = 0; i < xmlFiles.length; i++) {
        try {
          const xml = await window.api.readFile(xmlFiles[i].path)
          if (!xml) continue
          const zone = parseGenieZone(xml, xmlFiles[i].name)
          if (!zone) continue

          // Disambiguate zone ids:
          //   - Empty id (XML missing `<zone id>`): fall back to filename-derived id.
          //   - Duplicate id across files: append a letter suffix ('a', 'b', ...).
          // Mirrors Frostbite's ids[] collision handling in mapreader.cpp.
          let id = zone.id || zone.name || xmlFiles[i].name
          if (newZones.has(id)) {
            const base = id
            let suffix = 0
            do {
              suffix++
              id = `${base}${String.fromCharCode(96 + suffix)}` // a, b, c...
            } while (newZones.has(id))
          }
          zone.id = id
          for (const n of zone.nodes) n.zoneId = id
          newZones.set(id, zone)
        } catch { /* skip malformed zone */ }

        // Update progress every 5 files to avoid flooding renders
        if (i % 5 === 4 || i === xmlFiles.length - 1) {
          setGenieProgress({ loaded: i + 1, total: xmlFiles.length })
          await new Promise<void>(r => setTimeout(r, 0))
          if (gen !== genieGenRef.current) return
        }
      }

      if (gen !== genieGenRef.current) return
      // Publish to the shared cache BEFORE the disk write, so a sibling panel
      // mounting right now takes the in-memory copy rather than repeating the
      // whole DOMParser pass.
      primeGenieCache(dir, newZones)
      genieSeenFp.set(dir, fpBefore)
      setGenieZones(newZones)
      setGenieStatus('ready')

      // Write the cache so subsequent loads hit the fast path. Fire-and-
      // forget — cache write failure shouldn't block the user from seeing
      // the freshly-parsed map. It is stamped with the fingerprint taken
      // BEFORE parsing: files changed during the parse then don't match, and
      // the next load re-reads them instead of trusting this copy.
      window.api.genieCacheSave(dir, [...newZones.values()], fpBefore).catch(err => {
        console.error('Failed to save Genie parse cache:', err)
      })
    } catch {
      if (gen === genieGenRef.current) setGenieStatus('error')
    }
  }, [])

  // Start the Genie load once the Lich map has settled (ready or not there).
  // Only for a folder not already loaded, or after an error: a Lich map RELOAD
  // also ends in 'ready', and re-running the load then emptied the Genie maps
  // and loaded them again, which on the Graph map flashed its checklist and
  // remounted the map (v1.1.0). Folder changes and updates load explicitly.
  const genieLoadedDirRef = useRef('')
  // After a failed read of Genie's maps, Da'Maps stands in (activeSet) and the
  // load below never runs again on its own. ↺, picking Genie and a new folder
  // retry it (found in the v1.2.0 bug check: it stayed failed all session).
  const retryGenie = () => {
    if (genieStatus !== 'error') return
    genieLoadedDirRef.current = ''
    setGenieStatus('idle')
  }
  useEffect(() => { setGenieStatus(st => (st === 'error' ? 'idle' : st)); genieLoadedDirRef.current = '' }, [genieMapsDir])
  // Only when Genie's is the set Graph draws (v1.2.0).
  useEffect(() => {
    if (activeSet !== 'genie') return
    if (!genieMapsDir || (dbStatus !== 'ready' && dbStatus !== 'error')) return
    if (genieLoadedDirRef.current === genieMapsDir && genieStatus !== 'error') return
    genieLoadedDirRef.current = genieMapsDir
    loadGenie(genieMapsDir)
  }, [genieMapsDir, dbStatus, loadGenie, activeSet]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Noticing new maps (v1.1.0) ───────────────────────────────────────────────
  //
  // Both map sets are updated often: Lich downloads a new map-<n>.json, dr-scripts
  // rewrites its data files, Genie (or a git pull) updates the XML. An open map
  // asks whether anything changed each time a map view is shown and when the
  // window regains focus (at most every 30 s): a readdir for Lich, a stat per
  // file for the rest, all in main. Nothing is re-read unless something did
  // change. No background polling, by decision (DESIGN §19.19). Lich's own
  // "--- Map loaded" line still reloads straight away (GameWindow).
  const [atlasCheck, setAtlasCheck] = useState(0)
  const checkingRef = useRef(false)
  const lastCheckRef = useRef(0)
  const recheckRef = useRef<() => void>(() => {})
  recheckRef.current = () => {
    if (checkingRef.current) return
    checkingRef.current = true
    lastCheckRef.current = Date.now()
    void (async () => {
      try {
        if (dbStatus === 'ready') await refreshLichDbIfChanged()
        if (genieReady && genieMapsDir) {
          const fp = await window.api.genieCacheFingerprint(genieMapsDir).catch(() => '')
          const seen = genieSeenFp.get(genieMapsDir)
          if (fp && seen !== undefined && fp !== seen) { bustGenieCache(genieMapsDir); loadGenie(genieMapsDir) }
        }
        if (viewMode === 'combined') setAtlasCheck(n => n + 1)
      } finally { checkingRef.current = false }
    })()
  }
  // When a map view is shown, and each time both loads finish. The second half
  // matters for a map opened again after a Genie update: the panel takes the
  // Genie maps already in memory, and only this check notices they changed.
  // Cheap when nothing did (a listing and a few stats in main), and it settles:
  // a reload it starts ends with nothing left to change.
  const mapsSettled = dbStatus !== 'loading' && genieStatus !== 'loading' && daSetStatus !== 'loading'
  useEffect(() => { if (mapsSettled) recheckRef.current() }, [viewMode, mapsSettled])

  // Another panel in this window loaded a newer copy of shared map data: take
  // it, so every character shows the same maps and the old copy can be freed.
  // Only a panel that is settled acts (the one that did the loading is still
  // 'loading' in this closure), and taking a copy is a cache hit, which loads
  // nothing and announces nothing, so this can't ping-pong.
  const adoptRef = useRef<() => void>(() => {})
  adoptRef.current = () => {
    if (!mapsSettled) return
    if (dbStatus === 'ready') {
      const mine = loadedMapFileRef.current
      const path = mine.slice(0, mine.lastIndexOf('|'))
      const shared = lichDbCaches.get(path)
      if (shared && shared.data.db !== lichDb) { void loadLichDb(); return }
      // Our file was dropped for a newer one in the same folder (Lich downloaded
      // map-<n+1>.json and another panel loaded it): look for the newest file.
      // Not a return: if it finds nothing new, the Genie maps still get checked.
      if (!shared) void refreshLichDbIfChanged()
    }
    // Da'Maps' zones are one shared build: asking again is a cache hit that
    // hands back the newer copy if another panel reloaded it.
    if (activeSet === 'damaps' && daSet) setDaReload(n => n + 1)
    if (genieReady && genieMapsDir && genieCache && samePath(genieCache.key, genieMapsDir) && genieCache.data !== genieZones) {
      genieLoadedDirRef.current = genieMapsDir
      void loadGenie(genieMapsDir)
      return
    }
    if (viewMode === 'combined') setAtlasCheck(n => n + 1)
  }
  useEffect(() => {
    const on = () => adoptRef.current()
    window.addEventListener(MAP_DATA_EVENT, on)
    return () => window.removeEventListener(MAP_DATA_EVENT, on)
  }, [])
  // Also each time this panel settles: a ↺ elsewhere announces Lich's map and
  // then the Genie maps, and a panel still taking the first is not settled when
  // the second arrives. Adopting one thing per settle walks through them both.
  useEffect(() => { if (mapsSettled) adoptRef.current() }, [mapsSettled])

  // ↺: the player asking for a re-read, whatever the files look like. Lich's
  // map is always re-read (forced past the shared cache). On Genie Maps and
  // Graph the Genie maps are too: their in-memory copy is dropped and they come
  // back from main's disk cache, which re-parses only if the folder changed.
  // A new Lich map means a new atlas, so Lich's data files are re-read with it.
  const reloadMaps = () => {
    void loadLichDb(true)
    if (viewMode === 'image') return
    // A failed Genie read while Da'Maps stands in: ↺ tries it again.
    retryGenie()
    // Da'Maps: its zones are built again from the files on disk.
    // (Also after a failed read of them, when Genie's maps are standing in.)
    if (activeSet === 'damaps' || daSetStatus === 'error') { forgetDaZones(); setDaReload(n => n + 1) }
    if (activeSet !== 'damaps' && genieMapsDir) {
      bustGenieCache(genieMapsDir)
      genieLoadedDirRef.current = genieMapsDir
      void loadGenie(genieMapsDir)
    }
  }
  useEffect(() => {
    const onFocus = () => { if (Date.now() - lastCheckRef.current >= 30_000) recheckRef.current() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  // ── Genie folder controls ────────────────────────────────────────────────────

  // The folder is ONE app-wide setting (`lichborne.genieMapsDir`), but every
  // MapPanel reads it into its own state at mount. So a change made here is
  // announced to the other panels in this window (a DOM event) and reaches
  // other windows through the `storage` event, and each panel adopts it.
  function setSharedGenieDir(dir: string) {
    if (dir) localStorage.setItem(GENIE_DIR_KEY, dir)
    else localStorage.removeItem(GENIE_DIR_KEY)
    scheduleSharedProfileSave()
    setGenieMapsDir(dir)
    window.dispatchEvent(new CustomEvent(GENIE_DIR_EVENT, { detail: dir }))
  }

  async function pickGenieFolder() {
    // Start in the folder in use, so the 📁 button shows where your maps are.
    const dir = await window.api.browseFolder(genieDirRef.current || undefined)
    if (!dir) return
    setSharedGenieDir(dir)
  }

  const genieDirRef = useRef(genieMapsDir)
  genieDirRef.current = genieMapsDir
  useEffect(() => {
    const adopt = (dir: string) => { if (dir !== genieDirRef.current) setGenieMapsDir(dir) }
    const onLocal = (e: Event) => adopt(String((e as CustomEvent).detail ?? ''))
    const onStorage = (e: StorageEvent) => { if (e.key === GENIE_DIR_KEY) adopt(e.newValue ?? '') }
    window.addEventListener(GENIE_DIR_EVENT, onLocal)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(GENIE_DIR_EVENT, onLocal)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  // ── Genie maps download (v1.0.2) ─────────────────────────────────────────────
  //
  // Lichborne keeps its own copy of GenieClient/Maps in {userData}/GenieMaps
  // (main/genieMapsDownload.ts). Main broadcasts progress and the finished
  // status to every window, so every open map shows the job and reloads when
  // the files under it are replaced. Downloading while the map uses a folder
  // of your own switches the app-wide setting to this copy, so every open map
  // follows (setSharedGenieDir); the folder you picked is never touched.
  const [managedMaps, setManagedMaps] = useState<GenieMapsStatus | null>(null)
  const [genieJob, setGenieJob] = useState<string | null>(null)
  useEffect(() => {
    // GemStone has no Genie maps: never read their status, and never let a
    // GemStone panel choose the app-wide Genie folder for everyone else.
    if (lichMapOnly) return
    let live = true
    window.api.genieMapsStatus().then(s => {
      if (!live) return
      setManagedMaps(s)
      // Already downloaded but no folder chosen: use the download rather than
      // showing the setup screen again. A folder the player picked is kept.
      if (s.installed && !genieDirRef.current) setSharedGenieDir(s.dir)
    }).catch(() => {})
    const offProgress = window.api.onGenieMapsProgress(p => setGenieJob(p.phase === 'done' ? null : genieJobText(p)))
    const offUpdated = window.api.onGenieMapsUpdated(s => {
      setManagedMaps(s)
      bustGenieCache(s.dir)
      // A first download with no folder chosen: use it now. Main sends this
      // just BEFORE the download's own reply, and the progress 'done' between
      // them would otherwise show the Download button again for a moment.
      if (!genieDirRef.current) { setSharedGenieDir(s.dir); return }
      if (!samePath(genieDirRef.current, s.dir)) return
      if (activeSetRef.current === 'genie') loadGenie(genieDirRef.current)
      // Not the set being drawn: load the new copy when it next is.
      else genieLoadedDirRef.current = ''
    })
    return () => { live = false; offProgress(); offUpdated() }
  }, [loadGenie, lichMapOnly])

  // "Update maps": both map sets, one after the other, into Lichborne's own
  // data folder. Each install keeps its own rule (the old copy is replaced only
  // when the new one is ready), so one failing leaves the other installed, and
  // the toast says which. A Genie folder the player picked is never touched and
  // stays the one in use; with no folder chosen, the download becomes it (the
  // `updated` handler above).
  const updatingRef = useRef(false)
  async function updateMaps() {
    if (updatingRef.current) return
    updatingRef.current = true
    const hadGenie = !!managedMaps?.installed, hadDa = !!daMaps?.installed
    const why = (e: string | undefined) => e ? `${e[0].toUpperCase()}${e.slice(1).replace(/\.\s*$/, '')}` : 'The download failed'
    try {
      setGenieJob('starting')
      let g: Awaited<ReturnType<typeof window.api.genieMapsInstall>>
      try { g = await window.api.genieMapsInstall() }
      catch (e) { g = { ok: false, error: String((e as Error)?.message ?? e) } }
      setGenieJob(null)
      if (g.ok) setManagedMaps(g.status)

      setDaJob('starting')
      let d: Awaited<ReturnType<typeof window.api.daMapsInstall>>
      try { d = await window.api.daMapsInstall() }
      catch (e) { d = { ok: false, error: String((e as Error)?.message ?? e) } }
      setDaJob(null)
      if (d.ok) setDaMaps(d.status)

      const done = [
        g.ok ? `Genie maps (${g.status.maps ?? '?'})` : null,
        d.ok ? `${DA_MAPS_NAME} (${d.status.maps ?? '?'})` : null,
      ].filter(Boolean)
      const failed = [
        g.ok ? null : `Genie maps: ${why(g.error)}.`,
        d.ok ? null : `${DA_MAPS_NAME}: ${why(d.error)}.`,
      ].filter(Boolean)
      if (!failed.length) {
        showToast({
          kind: 'success',
          title: hadGenie || hadDa ? 'Maps updated' : 'Maps downloaded',
          message: `${done.join(' and ')} from GitHub are ready.`,
        })
      } else {
        showToast({
          kind: 'error',
          title: done.length ? 'Only some maps were updated' : "Couldn't download the maps",
          message: `${failed.join(' ')} ${done.length ? `${done.join(' and ')} ${done.length > 1 ? 'are' : 'is'} ready.` : 'Nothing was changed.'}`,
        })
      }
    } finally { updatingRef.current = false }
  }

  /** Switch from a Genie folder the player picked to Lichborne's own copy. */
  function switchToManagedGenieMaps() {
    if (managedMaps?.installed) setSharedGenieDir(managedMaps.dir)
  }

  // ── Derived ──────────────────────────────────────────────────────────────────

  const genieLoading = genieStatus === 'loading'
  const genieReady   = genieStatus === 'ready'
  // The map download in progress, as a few words: which set, and how far.
  const mapsJob = genieJob ? `Genie maps ${genieJob}` : daJob ? `${DA_MAPS_NAME} ${daJob}` : null

  // What the Graph map still needs (see GraphNeeds at module scope). Graph is
  // usable only with both maps; otherwise its button is greyed and opens the
  // checklist, so a player always sees what to add rather than dead controls.
  const lichNeed: LichNeed = dbStatus === 'ready' ? 'ready'
    : dbError === 'no-lich-path' || dbError === 'no-map-file' ? dbError : 'error'
  // A folder that is set but still 'idle' is about to load (the load effect
  // runs just after Lich's map settles): 'loading', or the checklist would show
  // "Not set up yet" with a Download button for that one frame.
  const genieNeed: GenieNeed = genieReady && genieZones.size > 0 ? 'ready'
    : genieLoading || (genieMapsDir && genieStatus === 'idle') ? 'loading'
    : genieMapsDir ? 'empty' : 'missing'
  // The set Graph draws, and whether it is here (v1.2.0).
  const mapZones = activeSet === 'damaps' ? (daSet?.zones ?? NO_ZONES) : genieZones
  const mapsNeed: GenieNeed = activeSet === null ? (lichMapOnly ? 'missing' : 'loading')
    : activeSet === 'damaps' ? (daSet ? 'ready' : daSetStatus === 'error' ? 'empty' : 'loading')
    : genieNeed
  // v1.2.0: Graph needs only a set of maps. Lich's map adds to it (your exact
  // room, Find, the world, ;go2); without it Graph is the plain hand-drawn map
  // with the Genie walker, which is what a direct connection gets.
  const graphUsable = mapsNeed === 'ready'
  // A new character's first view (see the viewMode state): decided once, when
  // Lich's map has settled.
  useEffect(() => {
    if (viewMode !== null || (dbStatus !== 'ready' && dbStatus !== 'error')) return
    setViewMode(dbStatus === 'ready' ? 'image' : 'combined')
  }, [viewMode, dbStatus])
  // Lich Setup opens from the map's own empty states. The session's Lich path
  // is read fresh each render (useSessionLichPath falls back to the default
  // install), so closing the dialog re-tries the load with whatever was set.
  const [showLichSetup, setShowLichSetup] = useState(false)
  const [lichRetry, setLichRetry] = useState(0)
  useEffect(() => { if (lichRetry) loadLichDb() }, [lichRetry]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Graph map data ───────────────────────────────────────────────────────────
  // Built only once the Graph view is asked for and both datasets are loaded.
  // The results are tagged with the datasets they were built from, so a reload
  // of either map shows "matching…" again instead of a stale match.
  const [graph, setGraph] = useState<{ db: Map<number, LichRoom>; zones: Map<string, GenieZone>; data: GraphData } | null>(null)
  const [atlasData, setAtlasData] = useState<{ db: Map<number, LichRoom>; data: AtlasBundle } | null>(null)
  const [graphFailed, setGraphFailed] = useState(false)
  const wantGraph = viewMode === 'combined' && dbStatus === 'ready' && graphUsable && mapZones.size > 0
  useEffect(() => {
    if (!wantGraph) return
    let live = true
    setGraphFailed(false)
    loadGraphData(lichDb, mapZones)
      .then(data => { if (live) setGraph({ db: lichDb, zones: mapZones, data }) })
      // Said on screen, not only in the console: "still matching" forever would
      // read as a slow machine rather than a failure (pitfall #197).
      .catch(err => { console.error('[graph map] matching the maps failed:', err); if (live) setGraphFailed(true) })
    return () => { live = false }
  }, [wantGraph, lichDb, mapZones])
  useEffect(() => {
    if (!wantGraph || !lichPath) return
    let live = true
    // Same bundle back (nothing changed): keep the state as it is, no re-render.
    loadAtlas(lichDb, lichPath).then(data => { if (live) setAtlasData(prev => prev && prev.db === lichDb && prev.data === data ? prev : { db: lichDb, data }) }).catch(() => {})
    return () => { live = false }
  }, [wantGraph, lichDb, lichPath, atlasCheck])
  // Starting to type in Find asks whether Lich's data files changed (a few
  // stats in main). Lich syncs them from its repository as a session starts,
  // which can be after the map read them, so a hunting ground added that way
  // is findable without a restart. Nothing is re-read unless they did change.
  const recheckAtlas = useCallback(() => setAtlasCheck(n => n + 1), [])
  const graphNow = graph && graph.db === lichDb && graph.zones === mapZones ? graph.data : null
  const atlasNow = atlasData && atlasData.db === lichDb ? atlasData.data : null
  // The Graph map places you by ROOM NUMBER only. `currentRoom` above also
  // falls back to a title-and-description guess, which is right for the Lich
  // map's "where am I" but would let a guess overrule the Genie map's own
  // matching here. Both number spaces are tried, as above (the game's uid, then
  // Lich's own id: the subtitle's number slot can hold either). The Lich-id
  // hit must also have the room's TITLE: an unmapped room's game number can
  // equal some other room's Lich id, and a wrong room here puts the marker in
  // another town and ranks Go from there. With display_lichid the number IS
  // this room's id, so its title always agrees. And when the numbered room has
  // another title and a room with no number matches the text (an instanced
  // forge sharing another town's number, B644), there is no room by number:
  // the Genie map's own matching decides, rather than a title guess.
  const roomByNumber = dbStatus === 'ready' && roomId !== undefined
    ? roomForNumber(uidIndex.current, lichDb, roomId, roomTitle,
        { titleIndex: titleIndex.current, normTitleIndex: normTitleIndex.current, desc: roomDesc, onRetitled: 'none' })
    : undefined

  // One set of props for the Genie map, whether it is shown plain (Genie Maps)
  // or inside the Graph map with layers on top.
  // Forage notes (Damiza's, from Da'Maps): tell the FORAGE capture which Lich
  // room this character is standing in, so a find is filed under the right
  // room. By room NUMBER only, never a title guess (the notes are one store
  // keyed by Lich room). DragonRealms only: a GemStone room number is from
  // another map and would land on an unrelated DR room. Cleared when the map
  // closes, so a find made after you walk on isn't filed under the last room
  // the map saw (it is skipped). Only while Graph is the view on screen: the
  // capture does nothing for a character with no room set.
  const forageOpen = viewMode === 'combined' && !lichMapOnly
  const forageRoom = roomByNumber?.id ?? null
  const forageOwner = useRef({})   // this map view, so a second one (Maps window) is kept apart
  useEffect(() => {
    if (!forageOpen) return
    const owner = forageOwner.current
    daMapsSetRoom(character, owner, forageRoom)
    return () => daMapsSetRoom(character, owner, undefined)
  }, [character, forageRoom, forageOpen])

  const genieViewProps = {
    zones: mapZones, roomTitle, roomDesc, roomExits, onSendCommand,
    mapAnimations, persist: geniePersistRef.current[activeSet === 'damaps' ? 'damaps' : 'genie'],
  }
  const progressPct  = genieProgress
    ? Math.round(genieProgress.loaded / genieProgress.total * 100)
    : 0

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className={`map-panel${large ? ' map-panel--large' : ''}`}>

      {/* Toolbar */}
      <div className="map-toolbar">
        {dbStatus === 'loading' && (
          <span className="map-hint map-hint--indexing">Loading Lich map…</span>
        )}
        {(dbStatus === 'ready' || dbStatus === 'error') && (
          <>
            {/* Greyed (still clickable, like Graph) when Lich's map isn't
                there: the click opens the screen that says why and offers
                Lich Setup and the Graph map (Sekmeht: a player without Lich
                should see only the map that works for them as ready). */}
            <button
              className={`map-btn map-btn--sm${viewMode === 'image' ? ' map-btn--active' : ''}${dbStatus === 'error' ? ' map-btn--locked' : ''}`}
              onClick={() => setViewMode('image')}
              title={dbStatus === 'error'
                ? "Lich Map — drawn from Lich's own map files, which aren't on this computer yet: click to see how to set it up"
                : 'Lich Map — drawn from Lich\'s own map files and pictures'}
            >Lich Map</button>
            {/* Graph: the hand-drawn map, with what Lich knows on top when
                Lich's map is here. DR only (no hand-drawn maps exist for
                GemStone), so it is hidden there rather than shown disabled
                (UX standard #1). Until a set of maps is on this computer it
                is greyed but still clickable, because the click is how you
                find out what to add (the GraphNeeds checklist). The separate
                Genie Maps button is gone (v1.2.0): this is that map. */}
            {!lichMapOnly && (
              <button
                className={`map-btn map-btn--sm${viewMode === 'combined' ? ' map-btn--active' : ''}${graphUsable ? '' : ' map-btn--locked'}`}
                onClick={() => setViewMode('combined')}
                title={!graphUsable
                  ? `Graph — the hand-drawn map. Needs its maps${mapsNeed === 'loading' ? ' (still loading)' : ''}: click to see how to get them.`
                  : dbStatus === 'ready'
                  ? "Graph — the hand-drawn map with Lich's map on top: your exact room, things to find and go to, and the whole world"
                  : "Graph — the hand-drawn map. Right-click a room to walk there. Lich's map isn't on this computer, so Find, the world view and ;go2 are off."}
              >Graph</button>
            )}
            <button
              className="map-btn map-btn--sm"
              // force — this is the user explicitly asking for a re-read, so it
              // must bypass the shared module cache. Passing `loadLichDb` bare
              // would hand React's MouseEvent in as `force` (truthy by
              // accident, and a type error); serving the cache here would make
              // the button silently do nothing.
              onClick={reloadMaps}
              disabled={!mapsSettled}
              title={!mapsSettled ? 'Loading the maps…'
                : viewMode === 'image' || activeSet === null
                ? "Reload Lich's map from disk"
                : `Reload the maps from disk: Lich's map, ${activeSet === 'damaps' ? DA_MAPS_NAME : 'the Genie maps'} and Lich's data files. Use it after changing any of them yourself. To get new maps from GitHub, use Update maps in the map's ⚙ list.`}
            >↺</button>

            <span className="map-toolbar-location" title={currentRoom?.location ?? ''}>
              {currentRoom ? (currentRoom.location ?? lichTitle(currentRoom)) : ''}
            </span>
          </>
        )}
      </div>

      {/* Genie progress bar */}
      {genieLoading && genieProgress && (
        <div className="map-genie-progress">
          <div className="map-genie-progress-bar" style={{ width: `${progressPct}%` }} />
        </div>
      )}

      {/* Loading spinner */}
      {dbStatus === 'loading' && (
        <div className="map-canvas-wrap">
          <div className="map-overlay">
            <span className="map-loading">Loading Lich map database…</span>
          </div>
        </div>
      )}

      {/* Image tab error (Lich not available) */}
      {dbStatus === 'error' && viewMode === 'image' && (
        <div className="map-canvas-wrap">
          {/* The Lich Map is drawn from Lich's own files, so without Lich it
              says so and points at the two ways forward: tell Lichborne where
              Lich is, or use the Graph map, which needs no Lich at all. */}
          {dbError === 'no-lich-path' && (
            <div className="map-empty">
              <div className="map-empty-icon">🗺</div>
              <div className="map-empty-msg">The Lich Map needs Lich</div>
              <div className="map-empty-sub">
                It's drawn from Lich's own map files, and Lich isn't set up on this computer.
                {!lichMapOnly && ' The Graph map works without it.'}
              </div>
              <div className="genie-maps-actions">
                <button className="map-btn map-btn--primary" onClick={() => setShowLichSetup(true)}>Lich Setup…</button>
                {!lichMapOnly && <button className="map-btn" onClick={() => setViewMode('combined')}>Open Graph</button>}
              </div>
            </div>
          )}
          {dbError === 'no-map-file' && (
            <div className="map-empty">
              <div className="map-empty-icon">🗺</div>
              <div className="map-empty-msg">Lich's map file wasn't found</div>
              <div className="map-empty-sub">Expected map-*.json in Lich's data/{gameFamily === 'GS4' ? 'GS…' : 'DR…'} folder</div>
              <div className="genie-maps-actions">
                <button className="map-btn" onClick={() => setShowLichSetup(true)}>Lich Setup…</button>
                <button className="map-btn" onClick={() => loadLichDb(true)}>↺ Look again</button>
                {!lichMapOnly && <button className="map-btn" onClick={() => setViewMode('combined')}>Open Graph</button>}
              </div>
            </div>
          )}
          {dbError && dbError !== 'no-lich-path' && dbError !== 'no-map-file' && (
            <div className="map-empty">
              <div className="map-empty-icon">⚠</div>
              <div className="map-empty-msg">Error loading map</div>
              <div className="map-empty-sub">{dbError}</div>
            </div>
          )}
        </div>
      )}

      {/* Sub-views */}
      {dbStatus === 'ready' && viewMode === 'image' && (
        <MapImageView
          lichDb={lichDb}
          imageIndex={imageIndex}
          mapsDir={mapsDirRef.current}
          currentRoom={currentRoom}
          roomTitle={roomTitle}
          roomId={roomId}
          onSendCommand={onSendCommand}
          // DR only: there are no hand-drawn maps for GemStone, and this used
          // to let a GS4 character open the Genie view from the Lich Map.
          onShowGraph={lichMapOnly ? undefined : () => setViewMode('combined')}
        />
      )}
      {/* Graph map. With no maps on this computer it shows what's missing and
          how to get it; it turns into the Graph map by itself once they are
          here. Lich's map is not needed (`lichMissing`): without it Graph is
          the plain hand-drawn map with the Genie walker. Mounted only once
          Lich's map has settled, as every view is, so a reload of it doesn't
          flash the no-Lich form. */}
      {viewMode === 'combined' && (dbStatus === 'ready' || dbStatus === 'error') && !graphUsable && (
        <GraphNeeds
          lich={lichNeed} lichError={dbError} lichRooms={lichDb.size}
          genie={mapsNeed} genieMaps={mapZones.size} genieDir={activeSet === 'damaps' ? DA_MAPS_NAME : genieMapsDir}
          job={mapsJob} genieProgress={genieProgress}
          onLichSetup={() => setShowLichSetup(true)} onRetryLich={() => loadLichDb(true)}
          onDownload={updateMaps} onPickFolder={pickGenieFolder}
        />
      )}
      {viewMode === 'combined' && (dbStatus === 'ready' || dbStatus === 'error') && graphUsable && (
        <GraphMapView
          // A different set is a different map: its own remembered place, its
          // own matcher state (the two sets share zone ids, not rooms).
          key={activeSet ?? 'genie'}
          genie={genieViewProps}
          art={activeSet === 'damaps' ? daSet?.art ?? null : null}
          lichDb={lichDb}
          currentRoom={roomByNumber}
          graph={graphNow}
          graphFailed={graphFailed}
          lichMissing={dbStatus === 'error'}
          atlas={atlasNow?.atlas ?? null}
          atlasFiles={atlasNow?.files ?? null}
          onFindStart={recheckAtlas}
          mapData={{
            job: mapsJob,
            genie: managedMaps, usingManagedGenie: !!managedMaps && samePath(genieMapsDir, managedMaps.dir), genieDir: genieMapsDir,
            daMaps, lich: lichNeed, lichRooms: lichDb.size,
            mapSet: activeSet === 'damaps' ? 'damaps' : 'genie', canPickSet: daInstalled && !!genieMapsDir, onMapSet: pickMapSet,
            onUpdate: updateMaps, onPickFolder: pickGenieFolder, onUseManaged: switchToManagedGenieMaps,
            onLichSetup: () => setShowLichSetup(true),
          }}
        />
      )}
      {/* Portaled at the wizard tier (600), so it sits above the Maps overlay
          (250) too. Closing it re-tries the Lich map with the path just set. */}
      {showLichSetup && (
        <LichSetupDialog onClose={() => { setShowLichSetup(false); setLichRetry(n => n + 1) }} />
      )}
    </div>
  )
})
