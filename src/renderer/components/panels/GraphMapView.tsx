// Graph map — Genie's layout with Lich's knowledge on top (v1.1.0, DESIGN §19.20)
//
// The one hand-drawn map view since v1.2.0 (the separate Genie Maps view was
// folded into it). It needs only a set of maps; with no Lich map (`lichMissing`)
// it is the plain map with the Genie view's own matching and walker. It owns
// no map data: MapPanel loads the Genie zones, the
// Lich rooms, the bridge between them (graphBridge.ts), the world layout
// (graphWorld.ts) and the atlas of things (graphAtlas.ts) and hands them in.
// This component holds what the PLAYER chose (world or zone, which lens, which
// toggles) and turns the data into the two views:
//
//   ZONE   GenieMapView, unchanged, plus a `GenieOverlay`: your marker placed by
//          the game's room number, the Find lens that lights rooms, Lich-only
//          links, markers for rooms beyond the map, and right-click handed to
//          Lich's `;go2` when the character is on Lich.
//   WORLD  GraphWorldView: every zone on the world, lit by the Find lens.
//
// A Travel time lens (rooms coloured by seconds from you) shipped in the first
// v1.1.0 test builds and was removed: Lich's `timeto` numbers are too rough to
// show as times (Sekmeht). They still RANK rooms, which is all Find's "Go" needs
// to pick the nearest one, and it is the same ranking `;go2` itself walks by.
//
// INVARIANTS
//   - Genie decides where a room is drawn. Nothing here gives a room a position.
//   - `;go2` is only sent for a room Lich knows, and only when this character
//     is connected through Lich. A room Lich doesn't know gets a route
//     (graphRoute.ts, v1.2.0): go2 to the nearest room it does, then the Genie
//     walker. Not through Lich, right-click falls through to the Genie walker.
//   - The ranking is worked out only while Find has more than one room, and
//     only for the room you have SETTLED in (not once per room mid-run).
//   - The `exact` match object handed to GenieMapView is the same object for
//     the same room, or its resolve effect would re-run every render.
//   - Per-character choices live under scopedKey('graphMapPrefs'); written only
//     when one actually changes (pitfall #191).

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import GenieMapView, { type GenieMapViewProps, type GenieOverlay, type GenieMatch, type GraphLegendItem, type CardAction, type CardItem, type CardLink, type GenieMapApi } from './GenieMapView'
import GraphWorldView, { DEFAULT_WORLD_LAYERS, WORLD_LAYER_LIST, type WorldLayers } from './GraphWorldView'
import type { GenieNode, GenieZone, LichRoom, RoomEnvironment } from './mapTypes'
import { lichTitle, roomEnvironment, noteAliases } from './mapTypes'
import type { GraphBridge } from '../../graphBridge'
import { nodeForLichRoom, isBoundaryNode } from '../../graphBridge'
import { planRoute, describeRoute } from '../../graphRoute'
import { showToast } from '../../toasts'
import type { DaMapArt } from './damaps/build/damapFormat'
import { loadDaPicture, loadDaPictureDark, loadDaPictureLight, forgetDaPictures, darkSharpenFor, DA_PICTURES_FORGOTTEN } from './damaps/damapsPictures'
import { useDevicePixelRatio } from '../../hooks/useDevicePixelRatio'
import { holdDaPictures } from './damaps/damapZones'
import { loadObservations, clearForage, DA_OBS_EVENT } from './damaps/daMapsData'
import { useThemeIsLight } from '../../hooks/useThemeIsLight'
import { getRoomNote, roomNoteKey, loadRoomNotes, ROOM_NOTES_EVENT } from '../../roomNotes'
import type { GraphWorld } from '../../graphWorld'
import {
  type Atlas, type Thing, type HereGroup, searchAtlas, thingLabel, travelTimes, CATEGORY_LABEL,
  groupHere, hereVocabulary, serviceName, roomTags, HERE_GROUPS, resolveFind, findKeyFor, thingKey, withAliases,
} from '../../graphAtlas'
import { useGenieWalk } from '../../GenieWalkContext'
import { scopedKey } from '../../characterScope'
import { useCharacter } from '../../CharacterContext'
import { useProfileSaver } from '../../hooks/useProfileSaver'
import { useSessionUsesLich } from '../../sessionLich'
import type { DaMapsStatus, GenieMapsStatus, MapDataFile } from '../../../shared/types'
import '../../styles/graph-map.css'

export interface GraphData { bridge: GraphBridge; world: GraphWorld }

interface Props {
  genie:        Omit<GenieMapViewProps, 'overlay'>
  lichDb:       Map<number, LichRoom>
  currentRoom?: LichRoom
  /** Null while the two maps are still being matched. */
  graph:        GraphData | null
  /** The matching failed (an error, not "still working"). */
  graphFailed?: boolean
  atlas:        Atlas | null
  atlasFiles:   MapDataFile[] | null
  /** Called when the player starts using Find: the host checks Lich's data
   *  files for changes then (cheap), so newly synced ones are searchable. */
  onFindStart?: () => void
  /** Lich's map isn't on this computer (v1.2.0). The map is then the plain
   *  hand-drawn one: the Genie view's own matching and walker, with World,
   *  Find and Go off, each saying why. Different from `graph === null`, which
   *  means "still matching". */
  lichMissing?: boolean
  /** The map sets on this computer and how to update them, for the ⚙ list. */
  mapData?: GraphMapData
  /** Da'Maps' painted pictures, by zone id, when Da'Maps is the set drawn. */
  art?: Map<string, DaMapArt[]> | null
}

/** What the ⚙ list's "Map data" part shows and does (v1.2.0). The Genie
 *  toolbar's refresh / download / pick-a-folder buttons lived on the Genie
 *  Maps view, which is gone; this is their home. */
export interface GraphMapData {
  /** A download in progress, as a few words ("Genie maps 45%"). */
  job: string | null
  /** Lichborne's own copy of the Genie maps. */
  genie: GenieMapsStatus | null
  /** The Genie folder in use IS that copy (false: a folder the player picked). */
  usingManagedGenie: boolean
  genieDir: string
  daMaps: DaMapsStatus | null
  /** The set Graph is drawing, whether both are here to choose from, and the choice. */
  mapSet: 'damaps' | 'genie'
  canPickSet: boolean
  onMapSet: (set: 'damaps' | 'genie') => void
  lich: 'ready' | 'no-lich-path' | 'no-map-file' | 'error'
  lichRooms: number
  onUpdate: () => void
  onPickFolder: () => void
  onUseManaged: () => void
  onLichSetup: () => void
}

type Lens = 'none' | 'find'
interface Prefs { level: 'zone' | 'world'; lens: Lens; find: string | null; links: boolean; beyond: boolean; unknown: boolean; paintings: boolean; panel: boolean; world: WorldLayers }
const DEFAULT_PREFS: Prefs = { level: 'zone', lens: 'none', find: null, links: true, beyond: true, unknown: true, paintings: true, panel: false, world: DEFAULT_WORLD_LAYERS }
/** A character's Graph choices were saved: its other map view (the docked map
 *  and the Maps window are two) takes them, instead of saving its own older
 *  copy over them later. */
const GRAPH_PREFS_EVENT = 'lichborne:graph-map-prefs'

/** The world view's layers, each read on its own: a missing or broken one
 *  takes its default (every layer on except Side maps), so a save from before
 *  the Layers menu (no `world` at all) gets the defaults, and a new layer added
 *  later starts at its default for everyone. A saved choice is kept. */
function coerceLayers(o: unknown): WorldLayers {
  const src = o && typeof o === 'object' ? o as Partial<Record<keyof WorldLayers, unknown>> : {}
  const out = { ...DEFAULT_WORLD_LAYERS }
  for (const k of Object.keys(DEFAULT_WORLD_LAYERS) as (keyof WorldLayers)[]) if (typeof src[k] === 'boolean') out[k] = src[k] as boolean
  return out
}

function loadPrefs(character: string): Prefs {
  try {
    const o = JSON.parse(localStorage.getItem(scopedKey(character, 'graphMapPrefs')) ?? 'null') as Partial<Prefs> | null
    // Every layer starts on (Sekmeht), whichever map set is drawn; the old
    // Da'Maps view's pictures choice no longer decides Paintings.
    if (!o || typeof o !== 'object') return DEFAULT_PREFS
    return {
      level:  o.level === 'world' || o.level === 'zone' ? o.level : DEFAULT_PREFS.level,
      // 'time' was the removed Travel time lens: a saved one reads as no lens.
      lens:   o.lens === 'find' || o.lens === 'none' ? o.lens : DEFAULT_PREFS.lens,
      find:   typeof o.find === 'string' ? o.find : DEFAULT_PREFS.find,
      links:  typeof o.links === 'boolean' ? o.links : DEFAULT_PREFS.links,
      beyond: typeof o.beyond === 'boolean' ? o.beyond : DEFAULT_PREFS.beyond,
      // New in v1.2.0: a save from before it has no value, which reads as ON.
      unknown: typeof o.unknown === 'boolean' ? o.unknown : DEFAULT_PREFS.unknown,
      paintings: typeof o.paintings === 'boolean' ? o.paintings : DEFAULT_PREFS.paintings,
      panel: typeof o.panel === 'boolean' ? o.panel : DEFAULT_PREFS.panel,
      world:  coerceLayers(o.world),
    }
  } catch { return DEFAULT_PREFS }
}

/** The world view's Layers ▾ menu: one button that opens a short checklist.
 *  Seven chips would overflow the bar, which must keep one size. Hoisted to
 *  module scope so its open state survives the map's re-renders (UX #4). Esc
 *  closes the list and is consumed, so it can't also close the Maps window
 *  behind it (pitfall #141); Space is handled here, or the type-anywhere key
 *  handler would send it to the command bar (pitfall #165). */
/** "updated Nov 29 · 116 maps", or "not downloaded". Short on purpose: the
 *  list has to fit a narrow panel. The version it came from is in the tooltip. */
function mapSetLine(s: GenieMapsStatus | null): string {
  if (!s?.installed) return 'not downloaded'
  const when = s.installedAt ? new Date(s.installedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''
  return `${when ? `updated ${when}` : 'downloaded'}${s.maps ? ` · ${s.maps} maps` : ''}`
}
/** Where a downloaded set came from, for its line's tooltip. */
function mapSetFrom(s: GenieMapsStatus | null, repo: string): string | undefined {
  return s?.installed ? `From ${repo}${s.commit ? `, version ${s.commit.slice(0, 7)}` : ''}, in Lichborne's data folder` : undefined
}

/** Space on a plain button: handled here, or the type-anywhere key handler
 *  sends it to the command bar (pitfall #165). */
const spaceClicks = (e: React.KeyboardEvent<HTMLButtonElement>) => {
  if (e.key === ' ') { e.preventDefault(); e.currentTarget.click() }
}

/** The ⚙ list's second part: which map sets are here, how fresh, and ONE
 *  button that updates them all. Module scope (UX #4). Nothing here downloads
 *  until the button is clicked. */
function MapDataSection({ d }: { d: GraphMapData }) {
  const ownFolder = !!d.genieDir && !d.usingManagedGenie
  return (
    <div className="gx-data" role="group" aria-label="Map data">
      <div className="gx-data-head">Map data</div>
      <button type="button" className="map-btn map-btn--sm gx-data-btn" onClick={d.onUpdate} onKeyDown={spaceClicks} disabled={!!d.job}
        title={d.job ? 'Downloading the maps…'
          : "Download the newest Genie maps and Da'Maps from GitHub into Lichborne's own data folder. Each set is replaced only when its new copy is ready. A folder of your own is never changed."}>
        {d.job ? `Updating… ${d.job}` : '⇩ Update maps'}
      </button>
      {/* Which set Graph draws, when both are here: Da'Maps by default, Genie's
          as the fallback (Sekmeht). Per character. */}
      {d.canPickSet && (
        <div className="gx-data-line gx-data-set" role="group" aria-label="Which maps are drawn">
          <span className="gx-data-k">Drawn from</span>
          <span className="gx-seg">
            <button type="button" className={`map-btn map-btn--sm${d.mapSet === 'damaps' ? ' map-btn--active' : ''}`} aria-pressed={d.mapSet === 'damaps'}
              onClick={() => d.onMapSet('damaps')} onKeyDown={spaceClicks}
              title="Damiza's own maps: side maps folded into their towns, rooms added, and painted pictures where she has made them">Da'Maps</button>
            <button type="button" className={`map-btn map-btn--sm${d.mapSet === 'genie' ? ' map-btn--active' : ''}`} aria-pressed={d.mapSet === 'genie'}
              onClick={() => d.onMapSet('genie')} onKeyDown={spaceClicks}
              title="The Genie maps team's maps, as Genie draws them">Genie</button>
          </span>
        </div>
      )}
      <div className="gx-data-line" title={ownFolder ? `Drawn from your own folder: ${d.genieDir}. Update maps doesn't change it; Lichborne's own copy is ${mapSetLine(d.genie)}.` : mapSetFrom(d.genie, 'github.com/GenieClient/Maps')}>
        <span className="gx-data-k">Genie maps</span>
        <span className="gx-data-v">{ownFolder ? 'your own folder' : mapSetLine(d.genie)}</span>
      </div>
      <div className="gx-data-line" title={mapSetFrom(d.daMaps, 'github.com/Kaesken/Da-Maps')}>
        <span className="gx-data-k">Da'Maps</span>
        <span className="gx-data-v">{mapSetLine(d.daMaps)}</span>
      </div>
      <div className="gx-data-line"
        title={d.lich === 'ready' ? undefined : "Lich's map isn't on this computer. The map works without it; with it you get your exact room, Find, the world view and walking with ;go2."}>
        <span className="gx-data-k">Lich's map</span>
        <span className="gx-data-v">{d.lich === 'ready' ? `${d.lichRooms.toLocaleString()} rooms` : d.lich === 'error' ? "couldn't be read" : 'not found'}</span>
      </div>
      <div className="gx-data-acts">
        {ownFolder && d.genie?.installed && (
          <button type="button" className="gx-data-link" onClick={d.onUseManaged} onKeyDown={spaceClicks}
            title="Stop using your own Genie folder and draw from the copy Update maps keeps fresh. Your folder is left as it is.">Use Lichborne's copy</button>
        )}
        <button type="button" className="gx-data-link" onClick={d.onPickFolder} onKeyDown={spaceClicks}
          title="Draw from a Genie maps folder you already have, such as Genie's own Maps folder. Update maps never changes it.">📁 Use my own Genie folder…</button>
        {d.lich !== 'ready' && d.lich !== 'error' && (
          <button type="button" className="gx-data-link" onClick={d.onLichSetup} onKeyDown={spaceClicks}
            title="Tell Lichborne where Lich is installed">Lich Setup…</button>
        )}
      </div>
    </div>
  )
}

function LayersMenu<K extends string>({ items, values, defaults, onFlip, what, aria, host, data }: {
  items: readonly { id: K; label: string; title: string }[]
  values: Record<K, boolean>
  /** Each layer's default (absent = on). The ⚙'s dot marks a layer turned off
   *  that starts on, so a layer that is off by default (Side maps) leaves no
   *  permanent dot. */
  defaults?: Partial<Record<K, boolean>>
  onFlip: (id: K) => void
  /** The "Map data" part under the toggles (v1.2.0). */
  data?: GraphMapData
  /** "What … draws", for the button's tooltip. */
  what: string
  aria: string
  /** The panel's A− / A+ column, when the map is docked in a panel: the ⚙ is
   *  rendered INTO it (a portal), so it takes the column's width, gap and
   *  faintness exactly, like an Experience tab's ⚙. Absent (the Maps window
   *  has no A− / A+), it floats in that corner on its own. */
  host?: HTMLElement | null
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const firstRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    firstRef.current?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  // The list opens UP from the ⚙ and is clipped by the panel it lives in
  // (`.panel-frame-body` is overflow: hidden), so its height is capped to the
  // room there actually is above the button; past that it scrolls (pitfall
  // #109: a list sized by a count, in a container the user can make any size).
  // The world view has eight layers plus Map data, taller than a short docked
  // panel (Sekmeht: the title and first rows were cut off). Measured while
  // open and again when the panel is resized; a 0 reading (hidden tab) is
  // ignored.
  const [room, setRoom] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!open) { setRoom(null); return }
    const wrap = wrapRef.current
    const box = wrap?.closest('.panel-frame-body') ?? wrap?.closest('.gx-root')
    if (!wrap || !box) return
    const measure = () => {
      const top = box.getBoundingClientRect().top, at = wrap.getBoundingClientRect().top
      if (at > top) setRoom(Math.max(72, Math.floor(at - top - 8)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [open])
  const off = items.filter(l => !values[l.id]).length
  const turnedOff = items.filter(l => !values[l.id] && (defaults?.[l.id] ?? true)).length
  const flip = onFlip
  const menu = (
    <span className={`gx-layers ${host ? 'gx-layers--ctl' : 'gx-layers--float'}${open ? ' gx-layers--open' : ''}`} ref={wrapRef}
      onKeyDown={e => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) } }}>
      {/* The ⚙ sits with the panel's A− / A+ (Sekmeht), the same button as
          an Experience tab's ⚙ (plain "⚙", `panel-font-btn`). It costs the
          bar nothing, which a narrow panel needs. A dot on it says a layer that
          starts on is hidden; the tooltip says how many are off. */}
      <button type="button" className="panel-font-btn gx-cog" aria-haspopup="true" aria-expanded={open}
        aria-label={`Graph settings${off ? `, ${off} layer${off === 1 ? '' : 's'} hidden` : ''}${data?.job ? ', updating maps' : ''}`}
        onClick={() => setOpen(o => !o)}
        title={!items.length ? 'Graph settings: which maps are on this computer, and Update maps'
          : `Graph settings. ${off ? `Layers: what ${what} draws; ${off} of ${items.length} are hidden.` : `Layers: what ${what} draws (${items.map(l => l.label.toLowerCase()).join(', ')}).`}${data ? ' Map data: Update maps.' : ''}`}>
        ⚙{turnedOff ? <span className="gx-layers-dot" aria-hidden="true" /> : null}
      </button>
      {open && (
        <div className="gx-find-list gx-layers-list" role="menu" aria-label={aria}
          style={room != null ? { maxHeight: room } : undefined}>
          {/* One title for the whole list, then a small heading over each
              part: Layers (the ticks) and Map data (Sekmeht). Only the title
              is prominent, so the two parts read as its sections. */}
          <div className="gx-set-title" role="presentation">Graph settings</div>
          {items.length > 0 && <div className="gx-data-head gx-layers-head" role="presentation">Layers</div>}
          {items.map((l, i) => (
            <button key={l.id} ref={i === 0 ? firstRef : undefined} type="button" role="menuitemcheckbox" aria-checked={values[l.id]}
              className={`gx-layers-item gx-toggle${values[l.id] ? ' gx-toggle--on' : ''}`} title={l.title}
              onClick={() => flip(l.id)}
              onKeyDown={e => {
                if (e.key === ' ') { e.preventDefault(); flip(l.id) }
                else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  const items = [...(wrapRef.current?.querySelectorAll<HTMLButtonElement>('.gx-layers-item') ?? [])]
                  const at = items.indexOf(e.currentTarget)
                  items[(at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
                }
              }}>{l.label}</button>
          ))}
          {data && <MapDataSection d={data} />}
        </div>
      )}
    </span>
  )
  return host ? createPortal(menu, host) : menu
}

/** A fact on the room card: a label and its text, a tooltip for the label, an
 *  action button (on the kept card), and `quiet` for the least useful rows. */
type HoverLine = { label: string; text: string; title?: string; quiet?: boolean; action?: CardAction; chips?: { text: string; title: string; run?: () => void }[]; chipsMore?: number; list?: CardItem[]; listMore?: number; listHead?: string; listOneColumn?: boolean; listInline?: boolean }

/** The rows "Here" was split into (Sekmeht: "a lot of data sources lumped into
 *  that view"). `n`: how many the hover card lists before "and N more". The
 *  titles say what each row is and where it comes from (UX #8). */
const HERE_ROWS: Record<HereGroup, { label: string; title: string; n: number }> = {
  services:  { label: 'Services', n: 8, title: "Shops, banks, healers, guild leaders, shrines and the like, from dr-scripts' town and shrine data and the tags in Lich's map" },
  sells:     { label: 'Sells', n: 12, title: "What dr-scripts knows this shop sells (its healing-herb and consumables data), with the price the shop asks, in its province's own coin" },
  hunting:   { label: 'Hunting', n: 4, title: "Hunting grounds, with the ranks they suit when dr-scripts knows them, from dr-scripts' hunting data and Lich's map" },
  training:  { label: 'Training', n: 6, title: "Training here, from dr-scripts' data: stat trainers, rooms its attunement script trains Attunement and perceive health in, climbing and swimming spots with the Athletics they suit, and art its study-art script studies (Appraisal, Scholarship)" },
  crafting:  { label: 'Crafting', n: 12, title: "Crafting here, by craft, from dr-scripts' crafting data: work orders (the craft's NPC), work stations (anvil, loom, brazier…) and where its scripts buy supplies, tools and parts" },
  gathering: { label: 'Gathering', n: 6, title: "Mining and lumberjacking areas, from dr-scripts' data" },
  forage:    { label: 'Forage', n: 6, title: "What dr-scripts can forage here (its forage data and Lich's map tags). What you have found yourself is the next row" },
  other:     { label: 'Tags', n: 6, title: "Other tags in Lich's map for this room, that aren't a known service, hunting ground or forage item" },
}
/** The kept card's forage row lists this many before "Show all". */
const FORAGE_SHOWN = 12

/** A Training entry as a player would say it. A climbing spot with a target is
 *  "Climb the oak tree"; town lists lose their "rooms" ("Attunement rooms" is
 *  where dr-scripts' attunement script trains); the rest as named. The
 *  Athletics range, when the data has one, follows in brackets. */
function trainingText(t: Thing): string {
  // Art to study: dr-scripts' study-art script trains Appraisal and Scholarship.
  if (t.category === 'art' && t.target) return `Study the ${t.target} (Appraisal, Scholarship)`
  // A stat trainer's room ("Agility: Outer room"): the trainer is what matters.
  const stat = /^(\w+): (?:outer|inner) room$/i.exec(t.name)
  if (stat) return `${stat[1][0].toUpperCase()}${stat[1].slice(1).toLowerCase()} trainer`
  const base = t.target
    // "the", not "a": targets can be plural ("thick vines", "maintained hedges").
    ? `Climb the ${t.target}`
    : t.name.replace(/\s+rooms$/i, '')
  return t.note ? `${base} (${t.note})` : base
}

/** The side panel sits beside the map from this width; under it, along the bottom. */
const PANEL_SIDE_MIN = 620
const SETTLE_MS = 500   // stand still this long before the nearest room is worked out again
const SCRIPTED_COST = 30 // seconds a scripted link (a boat, a portal) counts as, for ranking only

export default memo(function GraphMapView({ genie, lichDb, currentRoom, graph, graphFailed = false, atlas, atlasFiles, onFindStart, lichMissing = false, mapData, art = null }: Props) {
  const character = useCharacter()
  const saveProfile = useProfileSaver()
  const usesLich = useSessionUsesLich()

  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(character))
  const savedRef = useRef(JSON.stringify(prefs))
  const selfRef = useRef({})
  useEffect(() => {
    const s = JSON.stringify(prefs)
    if (s === savedRef.current) return
    savedRef.current = s
    try { localStorage.setItem(scopedKey(character, 'graphMapPrefs'), s); saveProfile() } catch { /* a full store: the choice still holds for this session */ }
    window.dispatchEvent(new CustomEvent(GRAPH_PREFS_EVENT, { detail: { character, from: selfRef.current } }))
  }, [prefs, character, saveProfile])
  // The same character's other map view saved: take its choices. Without this
  // each view kept its own copy and saved it whole on its next change, so a
  // layer turned on in one went off again (found in the v1.2.0 bug check, seen
  // by Sekmeht after switching map set, which remounts both views).
  useEffect(() => {
    const take = () => {
      const next = loadPrefs(character)
      const s = JSON.stringify(next)
      if (s === savedRef.current) return
      savedRef.current = s
      setPrefs(next)
    }
    const onLocal = (e: Event) => {
      const d = (e as CustomEvent).detail as { character?: string; from?: object } | undefined
      if (d?.character === character && d.from !== selfRef.current) take()
    }
    const key = scopedKey(character, 'graphMapPrefs')
    const onStorage = (e: StorageEvent) => { if (e.key === key) take() }
    window.addEventListener(GRAPH_PREFS_EVENT, onLocal)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener(GRAPH_PREFS_EVENT, onLocal); window.removeEventListener('storage', onStorage) }
  }, [character])
  const patch = useCallback((p: Partial<Prefs>) => setPrefs(prev => ({ ...prev, ...p })), [])

  // ── Where you are ───────────────────────────────────────────────────────────
  // The zone your room was last found in. A gate room drawn on two maps stays
  // on the map you were already on, instead of flipping between them.
  const lastZoneRef = useRef<string | undefined>(undefined)
  const zones = genie.zones
  // The map on screen, reported by the Genie view (declared here because the
  // match below reads it).
  const [shown, setShown] = useState<{ zoneId: string; level: number }>({ zoneId: '', level: 0 })
  // Two steps, so the match OBJECT only changes when the room does. The Genie
  // view treats a new match object as you walking, and a walk switches it to
  // your own map. Picking which copy of a room depends on the map on screen,
  // so with one memo, opening another map from the world view (which changes
  // the map on screen) rebuilt the match and pulled the view straight back to
  // where you stand (Sekmeht: clicking the Crossing Temple opened the Crossing).
  const exactKey = useMemo(() => {
    if (!graph || !currentRoom) return ''
    // A room drawn on two maps: the copy on the map ON SCREEN first (the Genie
    // view may have followed you there while room numbers weren't arriving, so
    // the last exact match can be a map behind), then the last exact match's.
    const onShown = shown.zoneId ? nodeForLichRoom(graph.bridge, currentRoom.id, shown.zoneId) : undefined
    const hit = onShown?.zoneId === shown.zoneId ? onShown : nodeForLichRoom(graph.bridge, currentRoom.id, lastZoneRef.current)
    return hit ? `${hit.zoneId}\u0000${hit.nodeId}` : ''
  }, [graph, currentRoom, shown.zoneId])
  const exact = useMemo<GenieMatch | null>(() => {
    if (!exactKey) return null
    const [zoneId, nodeId] = exactKey.split('\u0000')
    const zone = zones.get(zoneId)
    const node = zone?.nodes.find(n => String(n.id) === nodeId)
    return zone && node ? { zone, node, isStub: false } : null
  }, [exactKey, zones])
  useEffect(() => { if (exact) lastZoneRef.current = exact.zone.id }, [exact])

  // The room "nearest" is measured from: yours, once you stop moving.
  const roomId = currentRoom?.id
  const [settledRoom, setSettledRoom] = useState<number | undefined>(roomId)
  useEffect(() => {
    if (roomId === settledRoom) return
    const t = setTimeout(() => setSettledRoom(roomId), settledRoom === undefined ? 0 : SETTLE_MS)
    return () => clearTimeout(t)
  }, [roomId, settledRoom])

  // ── What the zone view is showing ───────────────────────────────────────────
  const onZone = useCallback((zoneId: string, level: number) => {
    setShown(p => (p.zoneId === zoneId && p.level === level ? p : { zoneId, level }))
  }, [])
  const [ask, setAsk] = useState<{ zoneId: string; seq: number } | null>(null)
  const zoneBridge = graph?.bridge.zones.get(shown.zoneId)

  // ── Lenses ──────────────────────────────────────────────────────────────────
  // What a bare map tag is compared with to sort it into a row: once per atlas.
  const hereVocab = useMemo(() => (atlas ? hereVocabulary(atlas) : null), [atlas])
  // What Find searches: the atlas plus the drawn map set's Genie aliases, on
  // the rooms matched to Lich's map (Sekmeht). The room card keeps reading the
  // plain atlas (its own Genie aliases row shows them).
  // Built the first time it is needed (the Find box used, or a Find of an
  // alias), never at start-up: ~7-10 ms for ~3,400 aliases.
  const [aliasesWanted, setAliasesWanted] = useState(false)
  const needAliases = aliasesWanted || !!prefs.find?.startsWith('alias::')
  const findAtlas = useMemo(() => {
    if (!atlas || !graph || !needAliases) return atlas
    const entries: { name: string; lich: number }[] = []
    for (const z of zones.values()) {
      const zb = graph.bridge.zones.get(z.id)
      if (!zb) continue
      for (const n of z.nodes) {
        const m = zb.matches.get(n.id)
        if (!m || !n.note) continue
        for (const a of noteAliases(n.note)) if (!a.toLowerCase().endsWith('.xml')) entries.push({ name: a, lich: m.lichId })
      }
    }
    return withAliases(atlas, entries)
  }, [atlas, graph, zones, needAliases])
  // An entry's id, or every entry of a name / every spelling of a service (the
  // room card's links, resolveFind).
  const thing: Thing | undefined = prefs.find && findAtlas ? resolveFind(findAtlas, hereVocab, prefs.find) : undefined
  const lens: Lens = prefs.lens === 'find' && !thing ? 'none' : prefs.lens
  // Lich's travel times from where you stand, used ONLY to rank: which of the
  // thing's rooms is nearest. Not needed when there is just one room. Links
  // whose time Lich works out with a script (boats, portals, premium and guild
  // routes) count as SCRIPTED_COST seconds rather than being left out: go2 runs
  // those scripts itself, and leaving them out cut whole regions off (from the
  // Storm Bulls, 7,600 rooms and every Adan'f ground were "unreachable", and
  // Go was greyed out; Sekmeht, live).
  // Stops at the first of the thing's rooms it reaches, which is the nearest.
  const travel = useMemo(
    () => (lens === 'find' && thing && thing.rooms.length > 1 && settledRoom != null
      ? travelTimes(lichDb, settledRoom, { scriptedCost: SCRIPTED_COST, stopAt: new Set(thing.rooms) }) : null),
    [lens, thing, settledRoom, lichDb])

  const tints = useMemo(() => {
    if (!zoneBridge || prefs.level !== 'zone' || lens !== 'find' || !thing) return null
    const m = new Map<number, string>()
    const has = new Set(thing.rooms)
    for (const [nodeId, match] of zoneBridge.matches) if (has.has(match.lichId)) m.set(nodeId, 'var(--gx-find)')
    return m
  }, [zoneBridge, prefs.level, lens, thing])

  // Find lens, across the world: how many of each zone's rooms have the thing,
  // and the room "Go" walks to (the nearest by Lich's own route times, or the
  // only one). Every room counts for "Go", drawn on a Genie map or not: `;go2`
  // finds its own way.
  const found = useMemo(() => {
    if (lens !== 'find' || !thing || !graph) return null
    const perZone = new Map<string, number>()
    let onMaps = 0
    for (const id of thing.rooms) {
      const nodes = graph.bridge.lichToNodes.get(id)
      if (!nodes?.length) continue
      onMaps++
      const seen = new Set<string>()
      for (const n of nodes) { if (seen.has(n.zoneId)) continue; seen.add(n.zoneId); perZone.set(n.zoneId, (perZone.get(n.zoneId) ?? 0) + 1) }
    }
    let target: number | null = null
    if (thing.rooms.length === 1) target = thing.rooms[0]
    else if (travel) {
      let best = Infinity
      for (const id of thing.rooms) {
        const s = travel.seconds.get(id)
        if (s != null && s < best) { best = s; target = id }
      }
    }
    const targetZoneId = target != null ? graph.bridge.lichToNodes.get(target)?.[0]?.zoneId : undefined
    // Why there is no target, when there isn't one: Lich doesn't know where you
    // are (nothing to rank from), or it does and has no route to any of them.
    const noRoute = target == null && travel != null
    return { perZone, onMaps, target, targetZoneId, noRoute, standingIn: target != null && target === settledRoom }
  }, [lens, thing, graph, travel, settledRoom])

  // "Go": Lich walks you to that room. A running Genie walk is stopped first,
  // as right-click does, so only one of them walks you.
  const walker = useGenieWalk()
  const goToFound = () => {
    if (!found?.target) return
    const room = lichDb.get(found.target)
    const label = (room && lichTitle(room)) || `Lich room ${found.target}`
    // Through the character's route runner when there is one: it stops a Genie
    // walk, and stops a go2 leg of its own and waits a moment before the new
    // go2, which Lich would otherwise refuse as "already running".
    if (walker?.startRoute) { walker.startRoute({ legs: [{ kind: 'go2', lich: found.target, uids: [], label }], label }); return }
    if (walker?.status) walker.stop()
    genie.onSendCommand(`;go2 ${found.target}`)
  }

  const links = prefs.links ? zoneBridge?.extraLinks ?? null : null
  const beyond = useMemo(() => {
    if (!prefs.beyond || !zoneBridge?.beyond.size) return null
    const m = new Map<number, number>()
    for (const [nodeId, list] of zoneBridge.beyond) m.set(nodeId, list.length)
    return m
  }, [prefs.beyond, zoneBridge])

  // "?" rooms: real rooms of the map on screen that no Lich room was matched
  // to. Doorways to other maps are markers, not rooms, so they are left out.
  const unknownAll = useMemo(() => {
    const zone = zoneBridge ? zones.get(shown.zoneId) : undefined
    if (!zone || !zoneBridge) return null
    const set = new Set<number>()
    for (const n of zone.nodes) if (!zoneBridge.matches.has(n.id) && !isBoundaryNode(n)) set.add(n.id)
    return set
  }, [zoneBridge, zones, shown.zoneId])
  const unknown = prefs.unknown && unknownAll?.size ? unknownAll : null

  // ── Paintings (Da'Maps) ─────────────────────────────────────────────────────
  // The painted picture of the floor on screen, under the rooms. Fetched only
  // for a floor that is shown with the layer on (main keeps a copy after the
  // first time). It is never drawn as painted: a light map gets the brightened
  // copy and a dark map a gently lifted one, each made once in a worker
  // (damapsPictures.ts). The picture is cleared the moment the floor
  // changes, so one map's painting is never drawn under another's rooms.
  const lightMap = useThemeIsLight('--map-bg')
  // A dark map's copy is sharpened for this screen (1080p vs 4K, window zoom).
  const sharpen = darkSharpenFor(useDevicePixelRatio())
  const artEntry = useMemo(
    () => (prefs.paintings && art ? art.get(shown.zoneId)?.find(a => a.z === shown.level) ?? null : null),
    [prefs.paintings, art, shown.zoneId, shown.level])
  const [picture, setPicture] = useState<GenieOverlay['picture']>(null)
  // Pictures let go (an Update, the 30 s release): fetch this floor's again.
  const [picRev, setPicRev] = useState(0)
  useEffect(() => {
    const on = () => setPicRev(n => n + 1)
    window.addEventListener(DA_PICTURES_FORGOTTEN, on)
    return () => window.removeEventListener(DA_PICTURES_FORGOTTEN, on)
  }, [])
  useEffect(() => {
    setPicture(null)
    if (!artEntry) return
    let live = true
    const a = artEntry, zoneId = shown.zoneId
    const show = (href: string | null) => {
      if (live && href) setPicture({ href, x: a.x, y: a.y, w: a.width / a.scale, h: a.height / a.scale, zoneId, level: a.z })
    }
    // The copy takes a few seconds to make the first time. On a dark map the
    // picture as painted stands in until then (dim, but right); on a light
    // map nothing does, because a dark picture there would be wrong.
    let made = false
    if (!lightMap) void loadDaPicture(a.file).then(href => { if (!made) show(href) })
    void (lightMap ? loadDaPictureLight(a.file) : loadDaPictureDark(a.file, sharpen)).then(href => { made = true; show(href) })
    return () => { live = false }
  }, [artEntry, lightMap, sharpen, picRev])
  // Thirty seconds after the last map drawing pictures goes away, they are let go.
  const hasArt = !!art
  useEffect(() => (hasArt ? holdDaPictures(forgetDaPictures) : undefined), [hasArt])

  // ── What a room's card and right-click do ───────────────────────────────────
  // The room you're in is never a `;go2` target: walking to it sends a useless
  // command AND stops a Genie walk. Returning false hands the click back to the
  // Genie map, whose own "that's where you are" check then does nothing.
  //
  // v1.2.0: every room is a target (graphRoute.ts, Damiza's idea from
  // Da'Maps). A room Lich knows is one `;go2`; a "?" room is `;go2` to the
  // nearest room Lich knows and then the Genie walker for the last steps, and
  // from a "?" room the walker first takes you out to one Lich knows. The
  // route is run by this character's runner beside the walker (GameWindow), so
  // it keeps going when this map is closed. Not through Lich, nothing changes:
  // false hands the click to the Genie walker, on the map you're on.
  const startRoute = walker?.startRoute
  const planFor = useCallback((zone: GenieZone, node: GenieNode, loc: GenieMatch | null) => {
    if (!usesLich || !graph) return null
    return planRoute({
      zones, bridge: graph.bridge, lichDb,
      here: loc ? { zoneId: loc.zone.id, nodeId: loc.node.id } : null,
      hereLich: roomId ?? null,
      target: { zoneId: zone.id, nodeId: node.id },
    })
  }, [usesLich, graph, zones, lichDb, roomId])
  const walkTo = useCallback((zone: GenieZone, node: GenieNode, loc: GenieMatch | null): boolean => {
    const plan = planFor(zone, node, loc)
    if (!plan || !startRoute) return false
    if ('error' in plan) { showToast({ kind: 'info', title: "Can't walk there", message: plan.error }); return true }
    startRoute(plan)
    return true
  }, [planFor, startRoute])
  // The card can't know where the map has placed you (that lives in the Genie
  // view), so its hint is worked out from your Lich room alone: right for a
  // room Lich knows, and for a "?" room it says how the walk is made.
  // The last answer is kept: the docked panel redraws its card on every pan
  // and zoom frame, and a "?" room's plan searches the map. A new `planFor`
  // (you moved, the match changed) is a new answer.
  const hintMemo = useRef<{ plan: typeof planFor; zone: string; node: number; text: string | null } | null>(null)
  const walkHint = useCallback((zone: GenieZone, node: GenieNode): string | null => {
    const m = hintMemo.current
    if (m && m.plan === planFor && m.zone === zone.id && m.node === node.id) return m.text
    const plan = planFor(zone, node, null)
    const only = plan && !('error' in plan) && plan.legs.length === 1 ? plan.legs[0] : null
    // A plan that fails says why: the button and right-click would show that
    // reason in a toast anyway, and "step by step" would be wrong.
    const text = !plan ? null : 'error' in plan ? plan.error
      : only?.kind === 'go2' ? `Lich walks you here (;go2 ${only.lich})` : `Walks you here: ${describeRoute(plan)}`
    hintMemo.current = { plan: planFor, zone: zone.id, node: node.id, text }
    return text
  }, [planFor])
  // Labelled facts for the room card (GenieMapView draws them as a grid).
  // Forage notes change while the card is open (a new find, or Clear finds),
  // and so do your own room notes: a counter in the card builder's deps
  // redraws it then.
  const [forageRev, setForageRev] = useState(0)
  useEffect(() => {
    const on = () => setForageRev(n => n + 1)
    document.addEventListener(DA_OBS_EVENT, on)
    window.addEventListener(ROOM_NOTES_EVENT, on)
    return () => { document.removeEventListener(DA_OBS_EVENT, on); window.removeEventListener(ROOM_NOTES_EVENT, on) }
  }, [])
  // Which stored note is a room's (roomNotes.ts): Lich's room id when the room
  // is matched, so the note is the same on either map set; else this set's own
  // zone and room ids.
  // Null while the match to Lich's map is still being worked out: a note
  // typed then would be filed under the map's own key and lost sight of the
  // moment the room got its Lich id. `old` is that map key, so a "?" room that
  // Lich's map later learns keeps its note (roomNotes.ts moves it).
  const noteKey = useCallback((zone: GenieZone, node: GenieNode): { key: string; old?: string } | null => {
    if (!graph && !lichMissing) return null
    const own = roomNoteKey({ lichId: null, set: hasArt ? 'damaps' : 'genie', zoneId: zone.id, nodeId: node.id })
    const lichId = graph?.bridge.zones.get(zone.id)?.matches.get(node.id)?.lichId ?? null
    return lichId != null ? { key: roomNoteKey({ lichId, set: 'genie', zoneId: zone.id, nodeId: node.id }), old: own } : { key: own }
  }, [graph, hasArt, lichMissing])
  // The Room tab's number chips: Lich's room number and the game's own.
  const roomIds = useCallback((zone: GenieZone, node: GenieNode): { lich: number; game: number[]; environment: RoomEnvironment | null; description?: string } | null => {
    const m = graph?.bridge.zones.get(zone.id)?.matches.get(node.id)
    if (!m) return null
    const room = lichDb.get(m.lichId)
    return { lich: m.lichId, game: (room?.uid ?? []).filter((u): u is number => typeof u === 'number' && u > 0), environment: roomEnvironment(room?.paths),
      // The game's description as Lich's map stores it (first of its versions).
      description: room?.description?.find((d): d is string => typeof d === 'string' && !!d.trim())?.trim() }
  }, [graph, lichDb])
  // A Lich tag clicked on the room card: `;go2 <tag>`, Lich's walk to the
  // nearest room with that tag. One go2 leg with no room number to wait on, so
  // the runner ends as it sends (and remembers it, in case of another click).
  const canGo2 = usesLich && !!startRoute
  const goTag = useCallback((tag: string) => {
    // `--disable-confirm`: go2 stops to ask before a tag trip of 20+ rooms
    // (go2.lic:2443-2446), which looked like nothing happened; the click is the
    // confirmation. A room number never asks, so routes and Go don't need it.
    startRoute?.({ legs: [{ kind: 'go2', lich: 0, uids: [], label: tag, target: `${tag} --disable-confirm` }], label: `the nearest "${tag}"` })
  }, [startRoute])
  // The kept card's forage row: the first few, or all of them.
  const [forageAll, setForageAll] = useState(false)
  // The same for a shop's Sells row.
  const [sellsAll, setSellsAll] = useState(false)
  // `full`: every list given whole. The map asks for it on every card since
  // v1.2.0 (Sekmeht: the hover card shows what the side panel shows, so no one
  // has to click a room to see what's in it); `false` trims, for a caller that
  // wants a short card.
  // `pinned`: the card that can be clicked (the side panel's), the only one
  // that follows Show all; a hover card keeps the first dozen.
  // A Find that just started: an open side panel goes to its Found list.
  const [foundAsk, setFoundAsk] = useState(0)
  // A room card item clicked: Find it everywhere (Sekmeht: the rooms with that
  // herb light up). `name:` keys find every entry of the name, `svc:` every
  // spelling of a service (resolveFind).
  const findBy = useCallback((key: string) => { patch({ find: key, lens: 'find' }); setFoundAsk(n => n + 1) }, [patch])
  const hoverLines = useCallback((zone: GenieZone, node: GenieNode, full = false, pinned = false): HoverLine[] => {
    const link = (text: string, key: string, what: string): CardLink =>
      ({ text, run: () => findBy(key), title: `Find every room with ${what}: they light up on the map, and Go walks you to the nearest` })
    const some = <T,>(list: T[], n: number) => (full ? list : list.slice(0, n))
    const more = (total: number, n: number) => (!full && total > n ? `, and ${total - n} more (left-click the room to see them)` : '')
    // Your own note about the room, first: on the hover card a long one is cut.
    const nk = noteKey(zone, node)
    const mine = nk ? getRoomNote(nk.key, nk.old).trim() : ''
    const noteLine = mine ? [{ label: 'Note', text: full || mine.length <= 140 ? mine : `${mine.slice(0, 140).trimEnd()}…` }] : []
    if (lichMissing) return noteLine
    if (!graph) return [...noteLine, { label: 'Lich', text: graphFailed ? "couldn't be matched to Lich's map (↺ tries again)" : 'still matching this map to Lich\'s…' }]
    const zb = graph.bridge.zones.get(zone.id)
    const m = zb?.matches.get(node.id)
    if (!m) return [...noteLine, { label: 'Lich', text: isBoundaryNode(node) ? 'a way to another map, not a room' : 'not matched to Lich\'s map (it may have this room; a tie is left unmatched)' }]
    const room = lichDb.get(m.lichId)
    const lines: HoverLine[] = [...noteLine, { label: 'Lich', text: `room ${m.lichId}${room?.uid?.length ? ` · game room ${room.uid[0]}` : ''}` }]
    // Forage notes (Damiza's, from Da'Maps): what you have foraged here
    // yourself, most often first. Read as the card opens, so it is current.
    const finds = Object.entries(loadObservations().forage[String(m.lichId)] ?? {}).sort((a, b) => b[1].n - a[1].n)
    const forageLine: HoverLine | null = finds.length ? {
      label: 'Foraged', title: 'What you have found foraging here yourself, most often first (kept on this computer)',
      text: `${some(finds, 12).map(([item, f]) => (f.n > 1 ? `${item} ×${f.n}` : item)).join(', ')}${more(finds.length, 12)}`,
      // A bulleted list on the card (Damiza), with the count of each find.
      // A link only when dr-scripts knows the item: a find of something in no
      // data file would find nothing (Lich tags never count, resolveFind).
      list: some(finds, 12).map(([item, f]) => {
        const text = f.n > 1 ? `${item} ×${f.n}` : item
        const key = `name:${thingKey(item)}`
        return atlas && resolveFind(atlas, hereVocab, key) ? link(text, key, item) : { text, title: `${item}: not in dr-scripts' lists, so Find has nothing to light` }
      }),
      listMore: finds.length - some(finds, 12).length,
      // On the kept card only (Damiza's "Clear finds", from the Da'Maps view).
      action: { label: 'Clear finds', title: 'Forget what you have foraged in this room. Only your own notes for this room; nothing in the game changes.', run: () => clearForage(m.lichId) },
    } : null
    // What's in the room, one labelled row per kind (graphAtlas groupHere).
    // Forage is most of it, so it is counted and, on the kept card, shown in
    // full only on request.
    const here = atlas && hereVocab ? groupHere(atlas.inRoom.get(m.lichId) ?? [], hereVocab) : null
    // A service by its one name ("Deposit" for bank, depost, teller…); the
    // rest with their note (a hunting ground's ranks, a climb's Athletics).
    const named = (t: Thing, g: HereGroup) => g === 'services' ? serviceName(t) : t.note ? `${t.name} (${t.note})` : t.name
    // The room's own Lich tags, as written: the words `;go2` and dr-scripts
    // know it by, as an alias is the word Genie's #goto knows it by (Sekmeht).
    // They replace the old leftover "Tags" row; the rows below still sort the
    // same tags (with the data files) by what they are.
    const tags = hereVocab ? roomTags(room?.tags, hereVocab) : []
    if (tags.length) {
      const shown = some(tags, 10)
      lines.push({
        label: 'Lich tags',
        title: "This room's tags in Lich's map: the words its scripts and ;go2 know it by. ;go2 <tag> walks you to the nearest room with that tag, which may be another one. Forage items are in the Forage row.",
        text: `${shown.join(', ')}${more(tags.length, 10)}`,
        chipsMore: tags.length - shown.length,
        // A link, like an alias (Sekmeht): `;go2 <tag>`, through the route
        // runner as Find's Go is, so it can be stopped with ■ and won't land on
        // a go2 still walking. It goes to the NEAREST room with the tag, which
        // may be another one; the tooltip says so.
        chips: shown.map(t => canGo2
          ? { text: t, title: `;go2 ${t}: Lich walks you to the nearest room tagged "${t}" (it may be another room than this one)`, run: () => goTag(t) }
          : { text: t, title: `;go2 ${t} would walk you to the nearest room tagged "${t}". It needs this character connected through Lich.` }),
      })
    }
    for (const g of HERE_GROUPS) {
      // What the old "Tags" row held is all in Lich tags now.
      if (g === 'other') continue
      const list = here?.get(g)
      if (!list?.length) continue
      const spec = HERE_ROWS[g]
      if (g === 'forage') {
        const shown = full ? (forageAll && pinned ? list : list.slice(0, FORAGE_SHOWN)) : list.slice(0, 6)
        const rest = list.length - shown.length
        lines.push({
          label: spec.label, title: spec.title,
          text: `${list.length} item${list.length === 1 ? '' : 's'}: ${shown.map(t => t.name).join(', ')}${rest > 0 ? `, and ${rest} more` : ''}`,
          // Drawn as a bulleted list under the count (Damiza); Show all stays.
          list: shown.map(t => link(t.name, findKeyFor(t), t.name)), listMore: rest, listHead: `${list.length} item${list.length === 1 ? '' : 's'}`,
          ...(full && pinned && list.length > FORAGE_SHOWN ? { action: forageAll
            ? { label: 'Show fewer', title: 'Show only the first few forage items', run: () => setForageAll(false) }
            : { label: `Show all ${list.length}`, title: 'List every item dr-scripts can forage in this room', run: () => setForageAll(true) } } : {}),
        })
        // Your own finds, right under what dr-scripts expects to be there.
        if (forageLine) lines.push(forageLine)
        continue
      }
      if (g === 'sells') {
        // A shop's goods with its price (Sekmeht: the price the shop asks, in
        // the province's coin), Show all like Forage.
        const shownSells = full ? (sellsAll && pinned ? list : list.slice(0, FORAGE_SHOWN)) : list.slice(0, 6)
        const items = shownSells.map(t => link(t.note ? `${t.name} · ${t.note}` : t.name, findKeyFor(t), t.name))
        lines.push({
          label: spec.label, title: spec.title,
          text: `${list.length} item${list.length === 1 ? '' : 's'}: ${items.map(i => i.text).join(', ')}`,
          list: items, listMore: list.length - shownSells.length, listOneColumn: true,
          ...(full && pinned && list.length > FORAGE_SHOWN ? { action: sellsAll
            ? { label: 'Show fewer', title: 'Show only the first few items', run: () => setSellsAll(false) }
            : { label: `Show all ${list.length}`, title: 'List everything dr-scripts knows this shop sells', run: () => setSellsAll(true) } } : {}),
        })
        continue
      }
      if (g === 'crafting') {
        // One bullet per craft: "Forging: anvil, grindstone", "work orders
        // (Yalda)"; Deeds stands alone.
        // Each part is its own link ("anvil" finds every smithy).
        const byCraft = new Map<string, { first: Thing; parts: CardLink[] }>()
        for (const t of list) {
          const i = t.name.indexOf(': ')
          const craft = i > 0 ? t.name.slice(0, i) : t.name
          const e = byCraft.get(craft) ?? { first: t, parts: [] }
          if (i > 0) {
            const part = `${t.name.slice(i + 2)}${t.note ? ` (${t.note})` : ''}`
            if (!e.parts.some(p => p.text === part)) e.parts.push(link(part, findKeyFor(t), t.name))
          }
          byCraft.set(craft, e)
        }
        const items: CardItem[] = [...byCraft].map(([craft, e]) => (e.parts.length ? { prefix: `${craft}: `, parts: e.parts } : link(craft, findKeyFor(e.first), craft)))
        const text = [...byCraft].map(([craft, e]) => (e.parts.length ? `${craft}: ${e.parts.map(p => p.text).join(', ')}` : craft)).join('; ')
        lines.push({ label: spec.label, title: spec.title, text, list: items, listOneColumn: true })
        continue
      }
      if (g === 'training') {
        // In words, as bullets (Sekmeht): "Climb the oak tree (Athletics 30+)"
        // instead of dr-scripts' list names ("Bin oak tree", "Attunement
        // rooms"). Two spots that say the same thing are one line.
        const items: CardLink[] = []
        for (const t of some(list, spec.n)) {
          const text = trainingText(t)
          if (!items.some(i => i.text === text)) items.push(link(text, findKeyFor(t), text))
        }
        lines.push({
          label: spec.label, title: spec.title,
          text: `${items.map(i => i.text).join(', ')}${more(list.length, spec.n)}`,
          // One column: these are phrases, and two narrow columns wrap each one.
          list: items, listMore: list.length - some(list, spec.n).length, listOneColumn: true,
        })
        continue
      }
      // Services, Hunting, Gathering: one line of links, each finding every room
      // with it (a service by its one name: every Deposit).
      const inline: CardLink[] = []
      for (const t of some(list, spec.n)) {
        const text = named(t, g)
        if (!inline.some(i => i.text === text)) inline.push(link(text, findKeyFor(t, g), g === 'services' ? serviceName(t) : t.name))
      }
      lines.push({
        label: spec.label, title: spec.title,
        text: `${inline.map(i => i.text).join(', ')}${more(list.length, spec.n)}`,
        list: inline, listInline: true, listMore: list.length - some(list, spec.n).length,
      })
    }
    if (forageLine && !here?.get('forage')?.length) lines.push(forageLine)
    const out = zb?.beyond.get(node.id)
    if (out?.length) {
      lines.push({ label: 'Beyond', text: `${some(out, 3).map(r => r.move ? `${r.title} (${r.move})` : r.title).join('; ')}${more(out.length, 3)}` })
    }
    return lines
  }, [graph, lichDb, atlas, hereVocab, forageAll, sellsAll, lichMissing, forageRev, noteKey, graphFailed, canGo2, goTag, findBy])

  // The zone view's layers. Their tooltips carry this map's counts.
  // Both draw what Lich knows, so without Lich's map there are none to offer.
  const zoneLayerItems = useMemo(() => lichMissing ? [] : [
    { id: 'links' as const, label: 'Lich links',
      title: `Dashed lines for ways Lich knows that the map doesn't draw${zoneBridge ? ` (${zoneBridge.extraLinks.length} on this map; dotted ones depend on your character)` : ''}` },
    { id: 'beyond' as const, label: 'Rooms beyond the map',
      title: `A framed room with a count on its corner leads to rooms Lich has and the map doesn't${zoneBridge ? ` (${zoneBridge.beyond.size} here)` : ''}. Point at the room to see them.` },
    { id: 'unknown' as const, label: '"?" rooms',
      title: `A dashed outline and a "?" mark a room that isn't matched to Lich's map${unknownAll ? ` (${unknownAll.size} on this map)` : ''}. Lich may still have it: a tie is left unmatched rather than guessed. Right-click one and Lich walks you to the nearest room it knows, then Lichborne walks the rest.` },
    // Offered only on the set that has paintings (Da'Maps), Lich's map or not.
  ], [zoneBridge, lichMissing, unknownAll])
  const paintingItem = useMemo(() => (art ? [{ id: 'paintings' as const, label: 'Paintings',
    title: `Damiza's painted picture under the rooms, on the maps that have one (${art.size} so far). Each is downloaded the first time its map is shown.` }] : []), [art])
  const layerItems = useMemo(() => [...zoneLayerItems, ...paintingItem], [zoneLayerItems, paintingItem])

  // The legend (▤) follows what is drawn: the set of maps, and an entry for
  // each layer that is on and has something on the map on screen (Sekmeht).
  const legend = useMemo(() => {
    const items: GraphLegendItem[] = []
    if (links?.length) {
      if (links.some(l => !l.conditional)) items.push({ key: 'link', mark: 'link', name: 'Lich link', desc: "a way Lich knows that the map doesn't draw" })
      if (links.some(l => l.conditional)) items.push({ key: 'link-cond', mark: 'link-cond', name: 'Lich link, dotted', desc: 'one that depends on your character (a guild, a skill, the time of day)' })
    }
    if (beyond?.size) items.push({ key: 'beyond', mark: 'beyond', name: 'Rooms beyond the map', desc: "this room leads to rooms Lich has and the map doesn't; the number is how many" })
    if (unknown?.size) items.push({ key: 'unknown', mark: 'unknown', name: '"?" room', desc: "not matched to Lich's map; right-click walks you there (go2 to the nearest room Lich knows, then step by step)" })
    if (picture) items.push({ key: 'painting', mark: 'painting', name: 'Painting', desc: "Damiza's picture of this floor: roads, paths, bridges, water and roofs" })
    if (tints?.size && thing) items.push({ key: 'lit', mark: 'lit', name: 'Lit room', desc: `has what Find is looking for (${thing.name})` })
    return { title: hasArt ? "Da'Maps: Damiza's maps" : 'Genie maps: the Genie maps team\'s', items }
  }, [links, beyond, unknown, picture, tints, thing, hasArt])

  // ── The docked side panel ───────────────────────────────────────────────────
  // Room and Legend tabs beside the map (Sekmeht; Da'Maps had one). It takes
  // its own space, so nothing floats over the map: on the right when the map
  // is wide, along the bottom when it is narrow (a 345px docked map panel has
  // no room for a 270px column). The Genie view fills it (it knows the rooms);
  // this component owns where it sits and whether it is open, per character.
  const [panelSlot, setPanelSlot] = useState<HTMLElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [wide, setWide] = useState(true)
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    // A hidden tab measures 0: keep the last real answer (pitfall #83).
    const ro = new ResizeObserver(() => { const w = el.clientWidth; if (w > 0) setWide(w >= PANEL_SIDE_MIN) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const setPanelOpen = useCallback((open: boolean) => patch({ panel: open }), [patch])
  const panel = useMemo(() => ({ slot: panelSlot, open: prefs.panel, setOpen: setPanelOpen }), [panelSlot, prefs.panel, setPanelOpen])

  // Where the Genie map puts its zone list and navigation buttons: a span in
  // our bar, so the Graph map has ONE row of controls instead of three.
  const [navSlot, setNavSlot] = useState<HTMLElement | null>(null)
  // The map set on screen, as Graph settings' "Drawn from" names it.
  const setName = mapData?.mapSet === 'damaps' ? "Da'Maps" : mapData?.mapSet === 'genie' ? 'Genie Maps' : undefined
  // ── Side panel tabs: Found and Places (v1.2.0) ─────────────────────────────
  // The map view fills `mapApi` so a row here can open its room on the map.
  const mapApi = useRef<GenieMapApi | null>(null)
  // Lich's walk to one room (a room number, so go2 never stops to ask), through
  // the route runner as Find's Go is.
  const go2Room = useCallback((lich: number, label: string) => {
    const uids = (lichDb.get(lich)?.uid ?? []).filter((u): u is number => typeof u === 'number' && u > 0)
    startRoute?.({ legs: [{ kind: 'go2', lich, uids, label }], label })
  }, [lichDb, startRoute])
  const noGo = canGo2 ? undefined : 'Walking needs this character connected through Lich'
  // Your map, for putting its rooms first.
  const myZone = settledRoom != null ? graph?.bridge.lichToNodes.get(settledRoom)?.[0]?.zoneId : undefined
  type TabRow = { key: string; title: string; zoneId?: string; nodeId?: number; lich?: number; note?: string }
  // Rows grouped by map, your map first, then by map name; each opens its room.
  // `perMap`: show at most this many of a map's rooms (Found: a busy town has
  // hundreds), so every map still gets its place in the list.
  const tabRows = useCallback((rows: TabRow[], first?: string, perMap?: number) => {
    const zoneName = (id?: string) => (id ? zones.get(id)?.name ?? id : '')
    const byZone = new Map<string, TabRow[]>()
    for (const r of rows) {
      const k = r.zoneId ?? ''
      const l = byZone.get(k) ?? []
      l.push(r)
      byZone.set(k, l)
    }
    const order = [...byZone.keys()].sort((a, b) =>
      (a === myZone ? -1 : b === myZone ? 1 : 0) || (a === '' ? 1 : b === '' ? -1 : 0) || zoneName(a).localeCompare(zoneName(b)))
    return order.map(z => {
      const all = byZone.get(z)!.sort((a, b) => (a.key === first ? -1 : b.key === first ? 1 : a.title.localeCompare(b.title)))
      const shownRows = perMap ? all.slice(0, perMap) : all
      return (
      <div key={z || 'none'} className="gx-tab-group">
        <div className="gx-tab-group-name">{z ? `${zoneName(z)}${z === myZone ? ' · your map' : ''}` : 'Not drawn on these maps'}
          {all.length > 1 && <span className="gx-tab-count"> · {all.length}</span>}</div>
        {shownRows.map(r => (
          <div key={r.key} className="gx-tab-row">
            {/* Name and Go on one line; many rooms share a name, so Lich's
                room number tells them apart. */}
            <div className="gx-tab-line">
              {r.zoneId != null && r.nodeId != null
                ? <button type="button" className="genie-link gx-tab-name" onClick={() => mapApi.current?.showRoom(r.zoneId!, r.nodeId!)}
                    title="Open this room on the map">{r.title}</button>
                : <span className="gx-tab-name">{r.title}</span>}
              {r.lich != null && <span className="gx-tab-id" title="Lich's room number">{r.lich}</span>}
              {r.key === first && <span className="gx-tab-tag">nearest</span>}
              {r.lich != null && (
                <button type="button" className="genie-walk-btn gx-tab-go" disabled={!!noGo} onClick={() => go2Room(r.lich!, r.title)}
                  title={noGo ?? `Lich walks you there: ;go2 ${r.lich}`}>Go ▸</button>
              )}
            </div>
            {r.note && <div className="gx-tab-note">{r.note}</div>}
          </div>
        ))}
        {all.length > shownRows.length && (
          <div className="gx-tab-more">and {all.length - shownRows.length} more on this map{z ? ', lit on the map when you open it' : ''}</div>
        )}
      </div>
      )
    })
  }, [zones, myZone, noGo, go2Room])

  // Found: every room of what Find is showing (suggestion 1), by map. "rock"
  // is in a couple of thousand rooms, so each map lists its first few (the
  // nearest first) and says how many more are lit there.
  const FOUND_PER_MAP = 5
  const foundTab = useMemo(() => {
    if (lens !== 'find' || !thing || !graph || !found) return null
    const nearest = found.target != null ? `lich:${found.target}` : undefined
    const all: TabRow[] = thing.rooms.map(id => {
      const at = graph.bridge.lichToNodes.get(id)?.[0]
      const r = lichDb.get(id)
      return { key: `lich:${id}`, title: (r && lichTitle(r)) || `Lich room ${id}`, zoneId: at?.zoneId, nodeId: at?.nodeId, lich: id }
    })
    return {
      id: 'found', label: 'Found',
      title: `Every room with ${thing.name}: open one on the map, or Go there`,
      body: (
        <div className="gx-tab">
          <div className="gx-tab-head">{thing.name} · {thing.rooms.length} room{thing.rooms.length === 1 ? '' : 's'} in {found.perZone.size} map{found.perZone.size === 1 ? '' : 's'}</div>
          {tabRows(all, nearest, FOUND_PER_MAP)}
        </div>
      ),
    }
  }, [lens, thing, graph, found, lichDb, myZone, tabRows])

  // Places: every room you've written a note about (suggestion 4). Notes are
  // filed by Lich room (both map sets) or by this set's own map and room; a
  // note filed under the other set's map can't be placed here and is left out.
  const placesTab = useMemo(() => {
    void forageRev // redrawn when a note changes (ROOM_NOTES_EVENT)
    const set = hasArt ? 'damaps' : 'genie'
    const rows: TabRow[] = []
    for (const [key, note] of Object.entries(loadRoomNotes())) {
      const text = note.text.trim()
      if (!text) continue
      const snippet = text.length > 90 ? `${text.slice(0, 90).trimEnd()}…` : text
      if (key.startsWith('lich:')) {
        const id = Number(key.slice(5))
        const at = graph?.bridge.lichToNodes.get(id)?.[0]
        const r = lichDb.get(id)
        rows.push({ key, title: (r && lichTitle(r)) || `Lich room ${id}`, zoneId: at?.zoneId, nodeId: at?.nodeId, lich: id, note: snippet })
      } else {
        const m = /^(damaps|genie):(.+):(\d+)$/.exec(key)
        if (!m || m[1] !== set) continue
        const node = zones.get(m[2])?.nodes.find(n => n.id === Number(m[3]))
        if (!node) continue
        rows.push({ key, title: node.name || `Room ${node.id}`, zoneId: m[2], nodeId: node.id, note: snippet })
      }
    }
    return {
      id: 'places', label: 'Places',
      title: 'Every room you have written a note about, by map: open one, or Go there',
      body: (
        <div className="gx-tab">
          {rows.length
            ? tabRows(rows)
            : <div className="genie-panel-empty">Rooms you write a note about (the Notes tab) are listed here, so you can find and walk back to them.</div>}
        </div>
      ),
    }
  }, [forageRev, hasArt, graph, lichDb, zones, tabRows])
  const tabs = useMemo(() => [...(foundTab ? [foundTab] : []), placesTab], [foundTab, placesTab])

  const overlay = useMemo<GenieOverlay>(() => ({
    exact, zoneId: shown.zoneId, tints, fade: !!tints, links, beyond, unknown, picture, walkTo, walkHint, hoverLines, onZone, showZone: ask,
    // `art` is handed in only when Da'Maps is the set drawn: her floor rules then.
    navSlot, daFloors: hasArt, setName, legend, panel, noteKey, roomIds: lichMissing || !graph ? undefined : roomIds,
    tabs, api: mapApi, showTab: foundAsk ? { id: 'found', seq: foundAsk } : undefined,
  }), [exact, shown.zoneId, tints, links, beyond, unknown, picture, walkTo, walkHint, hoverLines, onZone, ask, navSlot, hasArt, setName, legend, panel, noteKey, roomIds, lichMissing, tabs, foundAsk])

  // ── Find box ────────────────────────────────────────────────────────────────
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const results = useMemo(() => (open && findAtlas ? searchAtlas(findAtlas, query, 14) : []), [open, findAtlas, query])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const findRef = useRef<HTMLSpanElement | null>(null)
  const findInputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  // The list is a fixed width, but never wider than the room to the map's
  // right edge: in a narrow panel it would run off the side and be cut off.
  const [listMax, setListMax] = useState<number | undefined>(undefined)
  const listShown = open && !!query.trim()
  useLayoutEffect(() => {
    if (!listShown) return
    const root = rootRef.current, box = findRef.current
    if (!root || !box) return
    const room = Math.floor(root.getBoundingClientRect().right - box.getBoundingClientRect().left - 6)
    setListMax(m => (room > 0 && room !== m ? room : m))
  }, [listShown])
  // ↓ / ↑ past the visible rows scrolls the list to keep the highlighted row
  // in view. The list's own scrollTop, never scrollIntoView, which would also
  // scroll the app's root (pitfall #109).
  useEffect(() => {
    const list = listRef.current
    const row = list?.querySelectorAll<HTMLElement>('.gx-find-row')[cursor]
    if (!list || !row) return
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight
  }, [cursor, results])
  // Picking leaves the zoom and position alone (Sekmeht: "the zoom resets to
  // zoomed out pretty far"). It used to fit the whole map, which on a big one
  // threw away where you were looking; ⊡ does that when you want it.
  // A result picked from the Find box opens the side panel on Found, so its
  // rooms are listed at once (Sekmeht). A card link doesn't need to: it is
  // clicked inside the open panel.
  const pick = (t: Thing) => { patch({ find: t.id, lens: 'find', panel: true }); setQuery(''); setOpen(false); setFoundAsk(n => n + 1) }
  const onFindKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(results.length - 1, c + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(0, c - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (results[cursor]) pick(results[cursor]) }
    else if (e.key === 'Escape' && (open || query)) { e.preventDefault(); e.stopPropagation(); setOpen(false); setQuery('') }
  }
  const missingFiles = atlasFiles?.filter(f => f.missing || f.error) ?? []
  const findTitle = lichMissing ? "Find needs Lich's map, which isn't on this computer (see Map data in the ⚙ list)"
    : !atlas ? 'Reading what Lich knows about each room…'
    : `Find a forage item, a hunting ground, a shop, a shrine… and light up every room that has it.${
      atlasFiles && missingFiles.length === atlasFiles.length ? ' Lich\'s data files weren\'t found, so this searches the Lich map\'s own tags only.'
        : missingFiles.length ? ` (Not read: ${missingFiles.map(f => f.file).join(', ')}.)` : ''}`

  // ── Footer ──────────────────────────────────────────────────────────────────
  // Everything that REPORTS sits in one quiet line under the map, where the
  // Genie map keeps its own; the bar above holds only things you click.
  const hasMaps = zones.size > 0
  // What is on screen: the world, a "matching…" placeholder, or the Genie map
  // (which is also the fallback at World level when there is nothing to match).
  // Without Lich's map there is no world to show: always the zone view. The
  // saved choice is left alone, so the world comes back with Lich's map.
  const showing: 'world' | 'matching' | 'zone' =
    lichMissing ? 'zone'
      : prefs.level === 'world' && graph ? 'world'
      : prefs.level === 'world' && hasMaps && !graphFailed ? 'matching'
      : 'zone'
  const isZone = showing === 'zone'
  // A "show Found" ask is used once. The zone view acts on it in its own effect,
  // which runs before this one (a child's effects run first), so clearing it
  // here can't lose it; left set, every remount of the zone view (World, then
  // Zone again) jumped the panel back to Found. Picked in World view, it waits
  // until a zone is open.
  useEffect(() => { if (foundAsk && isZone) setFoundAsk(0) }, [foundAsk, isZone])
  let status: React.ReactNode = null
  if (mapData?.job) {
    status = `Updating maps: ${mapData.job}`
  } else if (lichMissing) {
    status = null
  } else if (!graph) {
    status = graphFailed ? 'The two maps couldn\'t be matched. The map still works; ↺ above tries again.'
      : 'Matching the maps to Lich\'s map…'
  } else if (lens === 'find' && thing && found) {
    const hereN = isZone ? (tints?.size ?? 0) : null
    status = <>
      <span>{hereN != null ? `${hereN} here · ` : ''}{found.onMaps} room{found.onMaps === 1 ? '' : 's'} in {found.perZone.size} map{found.perZone.size === 1 ? '' : 's'}</span>
      {found.standingIn ? <span> · you are standing in one</span>
        : found.target != null && thing.rooms.length > 1 && <span title="The nearest by Lich's own route times, the same ones ;go2 walks by. Boats, portals and other scripted routes count as half a minute each, so this is a good guess rather than an exact one.">
          {` · nearest: ${(lichDb.get(found.target) && lichTitle(lichDb.get(found.target)!)) || `Lich room ${found.target}`}`}
          {found.targetZoneId && (found.targetZoneId !== shown.zoneId || !isZone) ? ` (${graph.world.zones.get(found.targetZoneId)?.name ?? ''})` : ''}
        </span>}
    </>
  }
  // No place name, "Lich knows N of M rooms" or world hint any more (Sekmeht:
  // the room goes to Find). The line reports only what Find found and the
  // "matching…" messages; the zone list already names the map.
  // The panel's A− / A+ column (PanelFrame's `.panel-font-controls`), when
  // the map is docked in a panel: the layers ⚙ is rendered into it. Looked up
  // after each render (one querySelector), since PanelFrame can re-create it.
  const [ctlHost, setCtlHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const el = rootRef.current?.closest('.panel-frame-body')?.querySelector<HTMLElement>('.panel-font-controls') ?? null
    if (el !== ctlHost) setCtlHost(el)
  })
  // The status line can be trimmed in a narrow panel: its tooltip is its own
  // whole text, read back after every render (it is built from several spans).
  const footRef = useRef<HTMLSpanElement | null>(null)
  useLayoutEffect(() => {
    const el = footRef.current
    if (el && el.title !== (el.textContent ?? '')) el.title = el.textContent ?? ''
  })

  return (
    <div className="gx-root" ref={rootRef}>
      {/* ONE row: which map, and what's drawn on it. Finding things (the box,
          its chip, Go) sits in the footer beside the reports, which gives a
          narrow panel a row of map back (Sekmeht). It used to be a second row
          here, and before that one wrapping row that split Go from its chip. */}
      <div className="map-subbar gx-bar">
       <div className="gx-row">
        <span className="gx-seg" role="group" aria-label="World or zone">
          <button className={`map-btn map-btn--sm${showing !== 'zone' ? ' map-btn--active' : ''}`} aria-pressed={showing !== 'zone'}
            onClick={() => { setAsk(null); patch({ level: 'world' }) }} disabled={lichMissing}
            title={lichMissing ? "World needs Lich's map, which isn't on this computer: it places each map on Elanthia by what Lich knows (see Map data in the ⚙ list)"
              : 'World: every map as a bubble on Elanthia, joined by how you travel between them'}>World</button>
          <button className={`map-btn map-btn--sm${showing === 'zone' ? ' map-btn--active' : ''}`} aria-pressed={showing === 'zone'}
            onClick={() => { setAsk(null); patch({ level: 'zone' }) }}
            title="Zone: one hand-drawn map, with what Lich knows on top">Zone</button>
        </span>
        {/* The view's own controls land here: in Zone the Genie map's zone
            list, ◆ ⊡ ▤ and levels; in World the "Elsewhere" list and ⊡, in the
            same places, so the two views share one row. */}
        <span className="gx-nav" ref={setNavSlot} />
       </div>
      </div>

      {/* The map. (The layers ⚙ is at the end: in the panel's A− / A+ column,
          or that corner on its own; it used to be "Show" chips, then a Layers
          ▾ button, on the bar.) The world needs the match. With no Genie maps at all, or a
          failed match, the Genie view is shown: it has the setup screen, and
          it still works as a plain map. */}
      <div className={`gx-stage${showing === 'zone' && prefs.panel ? (wide ? ' gx-stage--side' : ' gx-stage--bottom') : ''}`} ref={stageRef}>
        {showing === 'world' && graph
          ? <GraphWorldView world={graph.world} layers={prefs.world} hereZoneId={exact?.zone.id ?? lastZoneRef.current} navSlot={navSlot}
              lit={found?.perZone ?? null} litLabel={thing ? thing.name : undefined}
              onOpenZone={zoneId => { setAsk(a => ({ zoneId, seq: (a?.seq ?? 0) + 1 })); patch({ level: 'zone' }) }} />
          : showing === 'matching'
            ? <div className="map-canvas-wrap"><div className="map-overlay"><span className="map-loading">Matching the maps to Lich's map…</span></div></div>
            : <GenieMapView {...genie} overlay={overlay} />}
        {/* The side panel's place. The Genie view draws into it (a portal). */}
        {showing === 'zone' && prefs.panel && <div className="gx-panel" ref={setPanelSlot} />}
      </div>

      {/* No footer over the setup screen (no Genie maps yet): it speaks for itself. */}
      {hasMaps && (
        <div className="gx-footer">
          {/* Finding things lives in the footer (Sekmeht: one row less at
              the top in a narrow panel). Its list opens upward. */}
          <span className="gx-find" ref={findRef}>
            {/* A magnifier says "search box" before anyone reads the hint
                (Sekmeht); drawn, not a text glyph, so it takes the theme's colour. */}
            <svg className="gx-find-icon" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="6.5" cy="6.5" r="4.5" />
              <path d="M10 10l4 4" />
            </svg>
            <input className="gx-find-input" type="text" value={query} ref={findInputRef} placeholder={lichMissing ? "Find (needs Lich's map)" : thing && lens === 'find' ? 'Find something else…' : 'Find jadice, rats, a bank…'} disabled={!atlas || lichMissing}
              title={findTitle} aria-label="Find things on the map" spellCheck={false}
              onChange={e => { setQuery(e.target.value); setOpen(true); setCursor(0); setAliasesWanted(true) }}
              onFocus={() => { setOpen(true); setAliasesWanted(true); onFindStart?.() }} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onFindKey} />
            {/* Clear what's typed (Esc does the same). */}
            {query && (
              <button type="button" className="gx-find-clear" aria-label="Clear the search" title="Clear the search (Esc)"
                onMouseDown={e => e.preventDefault()} onClick={() => { setQuery(''); setCursor(0); findInputRef.current?.focus() }}>✕</button>
            )}
            {listShown && (
              <div className="gx-find-list gx-find-results" role="listbox" ref={listRef} style={listMax ? { maxWidth: listMax } : undefined}>
                {results.length === 0 && <div className="gx-find-none">Nothing by that name</div>}
                {/* Four fixed columns (name · detail · kind · rooms) so every row
                    lines up; anything too long is trimmed and the row's tooltip
                    carries the whole of it. */}
                {results.map((t, i) => {
                  const detail = [t.town, t.note].filter(Boolean).join(' · ')
                  const kind = CATEGORY_LABEL[t.category]
                  const rooms = `${t.rooms.length} room${t.rooms.length === 1 ? '' : 's'}`
                  return (
                    <button key={t.id} role="option" aria-selected={i === cursor} className={`gx-find-row${i === cursor ? ' gx-find-row--on' : ''}`}
                      title={[t.name, detail, kind, rooms].filter(Boolean).join(' · ')}
                      onMouseDown={e => { e.preventDefault(); pick(t) }} onMouseEnter={() => setCursor(i)}>
                      <span className="gx-find-name">{t.name}</span>
                      <span className="gx-find-detail">{detail}</span>
                      <span className="gx-find-kind">{kind}</span>
                      <span className="gx-find-count">{t.rooms.length}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </span>
          {/* What is being looked for, as a chip beside the box; ✕ stops looking. */}
          {lens === 'find' && thing && (
            <span className="gx-pill" title={prefs.find?.startsWith('name:') || prefs.find?.startsWith('svc:')
              ? `Every room with ${thing.name}, whatever kind of place (from the room card)` : `${CATEGORY_LABEL[thing.category]}: ${thingLabel(thing)}`}>
              <span className="gx-pill-name">{thing.name}</span>
              <button className="gx-pill-x" onClick={() => patch({ find: null, lens: 'none' })} title="Stop looking for this" aria-label={`Stop looking for ${thing.name}`}>✕</button>
            </span>
          )}
          {/* Go: Lich walks you to the room (the nearest one when there are several). */}
          {lens === 'find' && thing && (() => {
            const why = !usesLich ? 'Go needs this character connected through Lich (it sends ;go2). Right-click a lit room to walk there step by step instead.'
              : !found ? 'Still matching this map to Lich\'s…'
              : found.standingIn ? 'You are standing in one already'
              : found.noRoute ? 'Lich\'s map has no route from here to any of these rooms'
              : found.target == null ? 'To pick the nearest, Lich has to know your room: move or LOOK'
              : null
            return (
              <button className="map-btn map-btn--sm gx-go" onClick={goToFound} disabled={!!why}
                title={why ?? `Lich walks you to ${thing.rooms.length > 1 ? 'the nearest' : 'it'}: ;go2 ${found!.target}. Type ;k go2 to stop.`}>Go ▸</button>
            )
          })()}
          {/* One line, trimmed with "…" when the panel is narrow; its tooltip
              carries all of it (set from the text below, footTitle). */}
          <span className="gx-foot-main" ref={footRef}>{status}</span>
          {/* A route's go2 leg: Lich is walking, ours comes after (v1.2.0). */}
          {walker?.routeStatus && !walker.status && (
            <span className="gx-foot-walk">
              <span className="genie-walk-status"
                title={walker.routeStatus.tail
                  ? `Lich's go2 is walking you to ${walker.routeStatus.label}. ■ stops it (;kill go2).`
                  : `On the way to ${walker.routeStatus.label}: ${walker.routeStatus.text}. Lichborne waits for Lich's walk to arrive before taking the last steps.`}>
                <span className="genie-walk-label">→ {walker.routeStatus.label}</span>
                <span className="genie-walk-count">{walker.routeStatus.text}</span>
              </span>
              <button className="map-btn map-btn--sm" onClick={walker.stop} title={walker.routeStatus.tail ? "Stop Lich's go2 (sends ;kill go2)" : 'Stop the route (sends ;kill go2)'}>■</button>
            </span>
          )}
          {/* A Genie walk in progress: status, so the footer and not the bar. */}
          {walker?.status && (
            <span className="gx-foot-walk">
              <span className="genie-walk-status"
                title={`Walking to ${walker.status.label}. Each step waits for the game to show the next room.`}>
                <span className="genie-walk-label">→ {walker.status.label}</span>
                <span className="genie-walk-count">{walker.status.done}/{walker.status.total}</span>
              </span>
              <button className="map-btn map-btn--sm" onClick={walker.stop} title="Stop the walk">■</button>
            </span>
          )}
        </div>
      )}
      {/* The layers ⚙, in the bottom-right corner with the panel's A− / A+. */}
      {isZone && hasMaps && (
        <LayersMenu items={layerItems} values={{ links: prefs.links, beyond: prefs.beyond, unknown: prefs.unknown, paintings: prefs.paintings }}
          onFlip={id => patch({ [id]: !prefs[id] })} what="the map" aria="Map layers" host={ctlHost} data={mapData} />
      )}
      {showing === 'world' && (
        <LayersMenu items={WORLD_LAYER_LIST} values={prefs.world} defaults={DEFAULT_WORLD_LAYERS}
          onFlip={id => patch({ world: { ...prefs.world, [id]: !prefs.world[id] } })} what="the world view" aria="World layers" host={ctlHost} data={mapData} />
      )}
    </div>
  )
})
