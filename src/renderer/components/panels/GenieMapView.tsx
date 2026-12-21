// Genie map view — the SVG renderer of the hand-drawn map. Since v1.2.0 it is
// mounted only inside the Graph map (GraphMapView), which passes everything it
// adds through `overlay`. The separate "Genie Maps" mode it used to be is
// gone, and so are its own toolbar, setup screens and footer: the host draws
// the bar (this view portals its zone list and ◆ ⊡ ▤ into `overlay.navSlot`),
// the footer and the side panel's slot, and owns getting and choosing maps.
// Draws one zone at a time at the hand-curated coordinates in the Genie XML
// (no auto-layout, no BFS placement, no zone stitching), with Genie's own
// rendering rules mirrored from MapForm.cs (8×8 rects CENTRED on the XML
// position, arcs through the position, labels at +1/+1). MapPanel owns the
// parsed `zones`; this component owns view state (zone, level, pan/zoom) and
// the current-room MATCH. It is a big file, so the orientation lives in its
// `// ──` section comments — this header is the index:
//
//   • "Genie Map view" — the original design note. Its "title alone, no
//     description disambig" paragraph is HISTORY; the resolver below is the
//     live behaviour.
//   • "Exit-set matching" + "Current-room resolver (pure, testable)" — the
//     matching signals. Genie data carries NO game room ids, so identity is
//     TITLE (the candidate pool) + DESCRIPTION + EXIT-SET + graph adjacency,
//     mirroring GenieMaps' own `Node.Compare`. `resolveGenieRoom` is a pure
//     module-level function; ONE effect in the component owns the breadcrumb
//     (`prevLocationRef`) and the cross-zone hold counter (`staleCountRef`),
//     writes the BREADCRUMB back to MapPanel's `persist` so a view switch
//     doesn't lose it (the hold counter is deliberately NOT persisted — it
//     starts fresh on remount), and is idempotency-gated for StrictMode.
//     Exits are ADDITIVE,
//     never a pre-filter (pitfall #70 — read it before touching the ladder).
//   • "BFS over Genie arcs within a zone" / "Click-to-walk" — left-click PINS
//     a path (or, on a cross-zone stub, switches zone); right-click WALKS via
//     `sendWalkPath`, which hands the route to the character's walker
//     (genieWalk.ts, through GenieWalkContext; v1.0.2). The same walker
//     answers `#goto` with the planner registered below. Handlers in the node
//     layer's deps read their inputs from `walkCtxRef` so their identities
//     stay stable and the whole-zone `nodeRects` memo holds.
//   • "Fit-to-view + center-on-current" / "Pan / zoom" — the follow camera is
//     a `useLayoutEffect` (same paint frame as the indicator's new position),
//     and it always SNAPS (the glide was removed in v0.20.5, see the note at
//     the pan group); a `ResizeObserver` recentres when a hidden (0×0) tab
//     regains its size.
//   • "Memoized SVG layers" — every hook sits above the "Render" section
//     (it had early returns until v1.2.0; keep the order). Per-colour
//     category effects render only while `showEffects` (still + animations
//     on) and only for the `EFFECT_CAP` nearest rooms; the pan group wears
//     ONE of two freeze classes — `genie-anim-off` (setting off) or
//     `genie-pan-dragging` (drag / motion / zoom).
import { Fragment, memo, useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react'
import { useHighlights } from '../../HighlightsContext'
import { useContacts } from '../../ContactsContext'
import { useTextStylesVersion } from '../../textStyles'
import { renderHighlightedLine } from '../../utils/renderSegmentFull'
import { createPortal } from 'react-dom'
import { getRoomNote, setRoomNote, ROOM_NOTES_EVENT, ROOM_NOTE_MAX } from '../../roomNotes'
import { scheduleSharedProfileSave } from '../../profile'
import type { GenieZone, GenieNode } from './mapTypes'
import { noteAliases, COLOR_LEGEND, normalizeDesc, normalizeMatchKey } from './mapTypes'
import { useGenieWalk, type GotoResult } from '../../GenieWalkContext'

// ── Genie Map view ────────────────────────────────────────────────────────────
//
// Frostbite/Genie-style map rendering. One zone visible at a time. Rooms are
// drawn at the (x, y) coords stored directly in the Genie XML — no auto-
// layout, no BFS, no zone stitching. The Genie maps team has hand-curated the
// spatial layout; we trust it as authoritative.
//
// Data flow:
//   MapPanel parses every *.xml from the user's Genie maps folder into
//   GenieZone objects, stores them in a Map keyed by zone id, and passes the
//   Map here as a prop. This component owns view state (current zone, level,
//   pan/zoom) but not the data itself.
//
// Current-room highlight:
//   Match Lich's current room title against every Genie node's `name`. When
//   we find a match (and the player is now in a different zone than the one
//   displayed), auto-switch zones. Title alone, no description disambig — the
//   simplest path that works for the 95% case. Refinement later if needed.
//
// Click-to-walk:
//   BFS over Genie arcs within the current zone from the player's node to
//   the clicked node. Collects each arc's `move` command and sends them
//   sequentially. Cross-zone walks are out of scope for v1; clicking a
//   cross-zone exit just switches the visible zone.

// Panel-font anchor for the map's READING surfaces (hover tooltip, legend) —
// the per-panel A+/A− chain with the global game font as fallback (pitfall
// #58). ×0.9 keeps them a touch smaller than game text (≈11px at default 12).
// SVG node GLYPHS (↗, tool markers) deliberately stay geometry-sized.
const PANEL_FONT = 'calc(var(--panel-font-size, var(--game-font-size, 12px)) * 0.9)'

interface Props {
  zones:        Map<string, GenieZone>     // zoneId → GenieZone
  roomTitle:    string                      // current Lich room title
  roomDesc?:    string                      // current Lich room description — disambiguates title collisions
  roomExits?:   string[]                    // live compass tokens ('e','nw',…) — exit-set discriminator (mirrors Genie's Node.Compare)
  onSendCommand: (cmd: string) => void
  /** Survives the Lich/Genie view switch, which unmounts this component.
   *  Owned by MapPanel (one per character — never share across sessions);
   *  mutated in place, so writing to it never triggers a render. */
  persist?: { zoneId: string; level: number; prev: GenieMatch | null; scale?: number }
  // Genie Map Animations toggle (Settings). When false the map
  // permanently wears the animation pause, so the room effects stop. The
  // camera never glides either way (v0.20.5).
  mapAnimations?:      boolean
  /** The Graph map's extra layers (v1.1.0). Absent on the plain Genie map,
   *  where nothing below is drawn or consulted. */
  overlay?:            GenieOverlay
}

export type GenieMapViewProps = Props

/** What the Graph map (GraphMapView) adds on top of this view. Every field is
 *  optional and every layer is its own memo over the existing ones, so the node
 *  layer and its stable callbacks are untouched (pitfall #106).
 *
 *  `zoneId` says which zone `tints` / `links` / `beyond` were built for; they
 *  are ignored while another zone is showing, so a stale set can never paint on
 *  the wrong map. Callbacks are read through a ref: they may change identity
 *  every render without rebuilding anything here. */
/** Something a room card's row can do ("Clear finds"). Shown only on the
 *  card kept open by a left-click: a hover card can't be pointed into. */
export interface CardAction { label: string; title: string; run: () => void }

/** A room's name the way the GAME WINDOW draws one (Sekmeht): "[Name]" as a
 *  room-name line, through the same renderer as a line of game text. So it
 *  wears your Room name text style (font, size, weight, case, effect), the
 *  theme's room-name colour, and any highlight or contact that would paint it
 *  in the game. Memoized on the name: the card around it redraws on every pan
 *  frame, and this runs the highlight rules. */
const RoomNameLine = memo(function RoomNameLine({ name }: { name: string }) {
  const { matchRules, lineRules } = useHighlights()
  const { contacts, templates, nameRegex } = useContacts()
  useTextStylesVersion()   // a preset's effect changed: draw again
  const { style, nodes } = renderHighlightedLine([{ text: `[${name}]`, preset: 'roomname' }],
    { matchRules, lineRules, contacts, templates, nameRegex, autoLinkUrls: false, webLinkSafety: false })
  return <div className="genie-card-roomname" style={style ?? undefined}>{nodes}</div>
})

/** One of a room's numbers, as a chip: click copies it. */
/** The bar's icons, drawn (they take the button's colour, unlike a glyph,
 *  and say what they do where ◆ ⊡ ▤ didn't: Sekmeht, "controls you can find").
 *  `locate` = take me to my room, `fit` = the whole map, `panel` = the side
 *  panel. One width, so the bar keeps its size (pitfall #170). */
export function MapIcon({ kind }: { kind: 'locate' | 'fit' | 'panel' }) {
  return (
    <svg className="map-icon" viewBox="0 0 16 16" aria-hidden="true">
      {kind === 'locate' ? <>
        <circle cx="8" cy="8" r="4.6" /><circle cx="8" cy="8" r="1.3" className="map-icon-fill" />
        <path d="M8 1v2.4M8 12.6V15M1 8h2.4M12.6 8H15" />
      </> : kind === 'fit' ? (
        <path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" />
      ) : <>
        <rect x="1.8" y="2.6" width="12.4" height="10.8" rx="1.2" /><path d="M9.6 2.6v10.8" />
      </>}
    </svg>
  )
}

/** What the map view lets its host do (overlay.api). */
export interface GenieMapApi {
  /** Open that map on the room's floor, centre it, and select the room (the
   *  side panel's Room tab shows it when you go there). */
  showRoom: (zoneId: string, nodeId: number) => void
}

// A bulleted list in a card row (Damiza's Da'Maps look): a count above, the
// items as bullets that flow into a second column when the row is wide enough,
// then "and N more" or the row's button.
/** An item on the room card: words, a link (`run`: Find it everywhere), or a
 *  bullet of several links after a label ("Forging: anvil, grindstone"). */
export type CardLink = { text: string; run?: () => void; title?: string }
export type CardItem = CardLink | { prefix: string; parts: CardLink[] }

/** One item's words as a link (a button that reads as text), or plain words on
 *  the hover card, which can't be pointed into. */
function CardText({ link, still }: { link: CardLink; still: boolean }) {
  if (!link.run || still) return <>{link.text}</>
  return <button type="button" className="genie-link" title={link.title} onClick={link.run}>{link.text}</button>
}
function CardItemView({ item, still }: { item: CardItem; still: boolean }) {
  if (!('parts' in item)) return <CardText link={item} still={still} />
  return <>{item.prefix}{item.parts.map((p, i) => <Fragment key={`${i}:${p.text}`}>{i > 0 && ', '}<CardText link={p} still={still} /></Fragment>)}</>
}

function BulletList({ head, items, more, action, oneColumn = false, inline = false, still = false }: { head: string; items: CardItem[]; more: number; action: React.ReactNode; oneColumn?: boolean; inline?: boolean; still?: boolean }) {
  const key = (it: CardItem, i: number) => `${i}:${'parts' in it ? it.prefix : it.text}`
  // Inline (Services, Hunting, Gathering): a comma-separated line of links.
  if (inline) return (
    <span>
      {items.map((it, i) => <Fragment key={key(it, i)}>{i > 0 && ', '}<CardItemView item={it} still={still} /></Fragment>)}
      {more > 0 && <span className="genie-bullets-more">, and {more} more</span>}
      {action && <> {action}</>}
    </span>
  )
  return (
    <span className="genie-bullets-wrap">
      {head && <span className="genie-bullets-head">{head}</span>}
      <ul className={`genie-bullets${oneColumn ? ' genie-bullets--one' : ''}`}>
        {items.map((it, i) => <li key={key(it, i)}><CardItemView item={it} still={still} /></li>)}
      </ul>
      {more > 0 && <span className="genie-bullets-more">and {more} more</span>}
      {action}
    </span>
  )
}

// A row of words, each a chip: Genie aliases and Lich tags. A chip with `run`
// is a link (a button); without, a label with its tooltip. On the hover card
// (`still`) every chip is a plain label: that card can't be pointed into.
function WordChips({ chips, still, more }: { chips: { text: string; title: string; run?: () => void }[]; still: boolean; more?: number }) {
  return (
    <span className={`genie-tags${still ? ' genie-tags--still' : ''}`}>
      {/* Keyed by place too: a Genie room can list the same alias twice. */}
      {chips.map((c, i) => c.run
        ? <button key={`${i}:${c.text}`} type="button" className="genie-tag genie-tag--go" title={c.title} onClick={c.run}>{c.text}</button>
        : <span key={`${i}:${c.text}`} className="genie-tag" title={c.title}>{c.text}</span>)}
      {more ? <span className="genie-tags-more">+{more} more</span> : null}
    </span>
  )
}

function RoomIdChip({ kind, label, value, title, still = false }: { kind: 'map' | 'lich' | 'game'; label: string; value: number; title: string; still?: boolean }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1100)
    return () => clearTimeout(t)
  }, [copied])
  // On the hover card: the same look, but not a button (it can't be clicked,
  // and a button there would be a Tab stop on a card that comes and goes).
  if (still) return (
    <span className={`genie-id genie-id--still genie-id--${kind}`}>
      <span className="genie-id-k">{label}</span>
      <span className="genie-id-v">{value}</span>
    </span>
  )
  return (
    <button type="button" className={`genie-id genie-id--${kind}${copied ? ' genie-id--copied' : ''}`} title={`${title} Click to copy the number.`}
      onClick={() => { window.api.writeClipboard(String(value)); setCopied(true) }}>
      {/* Copied: the label turns into a ✓ in place (both share one grid cell,
          so the chip keeps its width and the chips after it don't move) and the
          ring takes the accent for a moment. */}
      <span className="genie-id-k"><span className="genie-id-say" aria-hidden={copied}>{label}</span><span className="genie-id-say" aria-hidden={!copied} title="Copied">✓</span></span>
      <span className="genie-id-v">{value}</span>
    </button>
  )
}

/** The Notes tab: a box to type about one room. The text is a draft while
 *  you type and is saved a moment after you stop, when you click away, and
 *  when the panel moves to another room, so nothing typed is lost and a save
 *  doesn't happen on every key. Module scope, keyed by the room, so the draft
 *  survives the map's re-renders and never carries from one room to the next. */
function RoomNoteEditor({ noteKey, oldKey, roomName, onEditing }: { noteKey: string; oldKey?: string; roomName: string; onEditing?: () => void }) {
  const [draft, setDraft] = useState(() => getRoomNote(noteKey, oldKey))
  const draftRef = useRef(draft)
  draftRef.current = draft
  const boxRef = useRef<HTMLTextAreaElement | null>(null)
  // DIRTY: you have typed here since the box last matched the stored note.
  // Only a dirty editor ever writes. Without it, an editor that was never
  // touched wrote its (possibly stale) text back when it went away, and so
  // deleted or reverted a note typed in another editor for the same room: a
  // second character standing in that room, the Maps window beside the docked
  // map, another window (found in the v1.2.0 bug check).
  const dirtyRef = useRef(false)
  const commit = useCallback((text?: string) => {
    if (!dirtyRef.current) return
    dirtyRef.current = false
    const next = text ?? draftRef.current
    if (setRoomNote(noteKey, next, oldKey)) scheduleSharedProfileSave()
    // Not stored (the browser store is full; safeSetItem has said so): still
    // yours, so it is tried again on the next pause or blur.
    else if (next.slice(0, ROOM_NOTE_MAX) !== getRoomNote(noteKey, oldKey) && next.trim()) dirtyRef.current = true
  }, [noteKey, oldKey])
  // Saved a moment after typing stops, and when this room's editor goes away.
  useEffect(() => {
    if (!dirtyRef.current) return
    const t = setTimeout(() => commit(), 900)
    return () => clearTimeout(t)
  }, [draft, commit])
  useEffect(() => () => commit(), [commit])
  // A note changed elsewhere (another editor, another window, a Transfer):
  // show it, unless you are in the middle of typing in THIS box.
  useEffect(() => {
    const on = () => {
      if (dirtyRef.current && document.activeElement === boxRef.current) return
      dirtyRef.current = false
      setDraft(getRoomNote(noteKey, oldKey))
    }
    window.addEventListener(ROOM_NOTES_EVENT, on)
    return () => window.removeEventListener(ROOM_NOTES_EVENT, on)
  }, [noteKey, oldKey])
  return (
    <div className="genie-note">
      <textarea className="genie-note-box" ref={boxRef} value={draft} maxLength={ROOM_NOTE_MAX} spellCheck={false}
        aria-label={`Your notes about ${roomName}`} placeholder={`Your notes about ${roomName}…`}
        onFocus={onEditing}
        onChange={e => { dirtyRef.current = true; setDraft(e.target.value) }} onBlur={e => commit(e.currentTarget.value)}
        // Keys typed here are yours: a macro key or the type-anywhere handler
        // must not take them. Esc is let through, so it still closes the Maps
        // window, and so are Ctrl+Tab and Ctrl+1–9 (switching character);
        // stopping the rest at React's root keeps them from the document-level
        // key handler.
        onKeyDown={e => {
          if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && (e.key === 'Tab' || /^[1-9]$/.test(e.key)))) return
          e.stopPropagation()
        }} />
      <div className="genie-note-hint">
        Saved as you type. Notes are yours, shared by all your characters, and go with Transfer (Room Notes).
      </div>
    </div>
  )
}

/** One layer's entry in the legend: which mark to draw beside it, and its words. */
export interface GraphLegendItem {
  key:  string
  mark: 'link' | 'link-cond' | 'beyond' | 'unknown' | 'painting' | 'lit'
  name: string
  desc: string
}

/** The small sample drawn beside a layer's legend entry. Each uses the SAME
 *  classes as the layer on the map, so the sample can't drift from the thing. */
function LegendMark({ mark }: { mark: GraphLegendItem['mark'] }) {
  const box = { flexShrink: 0, alignSelf: 'center' as const }
  if (mark === 'link' || mark === 'link-cond') return (
    <svg width={14} height={10} style={box} aria-hidden="true">
      <line className={`genie-graph-link${mark === 'link-cond' ? ' genie-graph-link--cond' : ''}`} x1={1} y1={5} x2={13} y2={5} />
    </svg>
  )
  if (mark === 'beyond') return (
    <svg width={14} height={14} style={box} aria-hidden="true">
      <g className="genie-graph-beyond">
        <rect className="genie-graph-beyond-frame" x={2} y={4} width={8} height={8} rx={1.5} />
        <circle cx={10.5} cy={4} r={2.6} />
      </g>
    </svg>
  )
  if (mark === 'unknown') return (
    <svg width={14} height={14} style={box} aria-hidden="true">
      <rect className="genie-graph-unknown-frame" x={2} y={2} width={10} height={10} />
      <path className="genie-graph-unknown-mark" transform="translate(7 7)" d="M-1.4,-1.3c0,-1.7 2.8,-1.7 2.8,0c0,1.1 -1.4,1 -1.4,2.1M0,2.3h0.01" />
    </svg>
  )
  if (mark === 'lit') return (
    <svg width={14} height={14} style={box} aria-hidden="true">
      <rect className="genie-graph-tint" x={3} y={3} width={8} height={8} style={{ fill: 'var(--gx-find)' }} />
    </svg>
  )
  // painting: a brush stroke of the map's own text colour, toned down
  return (
    <svg width={14} height={10} style={box} aria-hidden="true">
      <path d="M1,7c3,-5 5,3 8,-2s3,1 4,-1" fill="none" strokeWidth={3} strokeLinecap="round"
        style={{ stroke: 'color-mix(in srgb, var(--map-text, #ddd) 45%, var(--map-bg, #1a1a1a))' }} />
    </svg>
  )
}

export interface GenieOverlay {
  /** The player's room by the GAME's room number, when Lich knows it and the
   *  bridge maps it to one node. Replaces the title/description/exits matching
   *  while present; the same object must be passed for the same room. */
  exact?:   GenieMatch | null
  zoneId?:  string
  /** Lens colours: node id → CSS colour. */
  tints?:   Map<number, string> | null
  /** Dim everything the lens didn't colour. */
  fade?:    boolean
  /** Links Lich has that Genie doesn't draw. */
  links?:   readonly { from: number; to: number; conditional: boolean }[] | null
  /** Rooms Lich knows beyond this map: node id → how many hang off it. */
  beyond?:  Map<number, number> | null
  /** The docked side panel (v1.2.0, Sekmeht: the floating kept card "gets
   *  stuck where it's really hard to see behind it"; Da'Maps had a docked panel
   *  with tabs). When given, the room you left-click and the legend are drawn
   *  INTO `slot` (an element the Graph map lays out beside or under the map)
   *  instead of floating over it, under Room and Legend tabs; ▤ opens and
   *  closes it, and a left-click on a room opens it. */
  panel?: { slot: HTMLElement | null; open: boolean; setOpen: (open: boolean) => void } | null
  /** Which stored note belongs to a room (roomNotes.ts). With it, the side
   *  panel has a Notes tab where the player types about the room it shows. */
  noteKey?: (zone: GenieZone, node: GenieNode) => { key: string; old?: string } | null
  /** The room's Lich room number and the game's own number(s), for the Room
   *  tab's chips. Null: not matched to Lich's map (or no Lich map). */
  roomIds?: (zone: GenieZone, node: GenieNode) => { lich: number; game: number[]; environment?: string | null; description?: string } | null
  /** What the legend (▤) says beyond the map's own colours and lines (v1.2.0,
   *  Sekmeht: "the legend should pertain to items selected"): which set of maps
   *  is drawn, and one entry for each layer that is ON and has something on the
   *  map on screen. A layer that is off, or draws nothing here, has no entry. */
  legend?: { title: string; items: readonly GraphLegendItem[] } | null
  /** Da'Maps is the set drawn: floors follow Damiza's rules (v1.2.0, Sekmeht).
   *  A floor is a level with real rooms on it (one holding only doorways isn't
   *  a floor); the ground floor comes first and is the one a map opens on; the
   *  chips read "Ground, +1, −1"; and switching floors keeps the zoom and
   *  position, because a map's floors share one set of coordinates (and her
   *  paintings line up floor to floor). Off, the Genie rules stand: every
   *  level is listed lowest first as "z: 0 1", and a map opens on its lowest. */
  daFloors?: boolean
  /** Which map set this is ("Da'Maps", "Genie Maps"): Graph settings' Drawn from. Named on the room card's map line. */
  setName?: string
  /** More side panel tabs, drawn by the host (Graph map: Found, Places), placed
   *  between Notes and Legend. A tab that goes away falls back to Room. */
  tabs?: { id: string; label: string; title: string; body: React.ReactNode }[]
  /** Filled in by the map view, so the host's tabs can open a room on the map. */
  api?: { current: GenieMapApi | null }
  /** Go to this side panel tab, if the panel is open; a new seq is a new ask
   *  (a Find just started: its Found list). */
  showTab?: { id: string; seq: number }
  /** A painted picture of the floor on screen (Da'Maps, v1.2.0), in map units:
   *  drawn under everything else, only while its zone and level are showing. */
  picture?: { href: string; x: number; y: number; w: number; h: number; zoneId: string; level: number } | null
  /** Rooms with no Lich room matched to them: drawn with a dashed outline and
   *  a "?" (v1.2.0, the way Da'Maps marks rooms Lich doesn't know). */
  unknown?: ReadonlySet<number> | null
  /** Right-click on a room. Return true when handled (the Graph map sends
   *  `;go2`, or starts a route that ends with a walk); false falls through to
   *  the Genie walker. `loc` is where this map has placed you, which it knows
   *  on a room Lich doesn't. The handler stops a walk under way itself. */
  walkTo?:  (zone: GenieZone, node: GenieNode, loc: GenieMatch | null) => boolean
  /** Extra facts for a room's hover card, each a short label and its value
   *  (drawn as a second labelled block under the Genie facts). `full`: the
   *  card is the kept-open one, so lists are given whole, not trimmed. */
  hoverLines?: (zone: GenieZone, node: GenieNode, full?: boolean, pinned?: boolean) => { label: string; text: string; title?: string; quiet?: boolean; action?: CardAction; chips?: { text: string; title: string; run?: () => void }[]; chipsMore?: number; list?: CardItem[]; listMore?: number; listHead?: string; listOneColumn?: boolean; listInline?: boolean }[]
  /** What right-click does, when it isn't the Genie walk ("Lich walks you here…"). */
  walkHint?: (zone: GenieZone, node: GenieNode) => string | null
  /** Told which zone and level are showing, so the layers can be built for it. */
  onZone?:  (zoneId: string, level: number) => void
  /** Ask the view to show a zone (the world view's click). A new `seq` repeats the ask. */
  showZone?: { zoneId: string; seq: number } | null
  /** Where the zone list and the navigation buttons are drawn: the host's
   *  bar. This view has no toolbar or footer of its own. */
  navSlot?:  HTMLElement | null
}

interface Transform { x: number; y: number; scale: number }

const MIN_SCALE = 0.2
const MAX_SCALE = 6
// Node rect width/height in Genie pixel space. Genie uses 8×8 rects
// (MapForm.cs:1767 — `DrawRectangle(borderPen, oWhere.X, oWhere.Y,
// 8 * m_Scale, 8 * m_Scale)`). The critical detail — verified against
// Genie's `ConvertPoint(n.Position, 4 * m_Scale)` (MapForm.cs:187–193)
// which SUBTRACTS the offset — is that the rect is CENTERED on the XML
// position, not top-left anchored. So the rect spans
// `(pos − 4, pos − 4)` to `(pos + 4, pos + 4)`. The Genie maps team
// places labels and arc endpoints assuming this center anchoring; getting
// it wrong shifts every node down-right by 4px and visibly misaligns
// labels against their clusters (Binu: "the B of Bundles is too far
// behind the room").
//
// Arcs in Genie are `DrawLine(pen, ConvertPoint(a.Position),
// ConvertPoint(b.Position))` — they go directly through the XML
// position, which is the rect center. So arc endpoints are `(node.x,
// node.y)`, NOT `(node.x + radius, node.y + radius)`.
const NODE_SIZE = 8
/** How close a room card may come to the map's edge, in px. */
const CARD_PAD = 6
const NODE_RADIUS = NODE_SIZE / 2

// Label glyph offset. Genie's label drawing (MapForm.cs:1901–1924) sets
// the rect top-left at `(position.X, position.Y)` and then calls
// `DrawString(text, font, brush, r.X + 1, r.Y + 1)` — a 1px inset that
// pushes the visible glyph slightly inside its bounding rect. We mirror
// the +1 here so labels sit where Genie draws them at its reference
// font scale.
const LABEL_X_NUDGE = 1
const LABEL_Y_NUDGE = 1

// Arc color categories — mirrors Genie's logic in Mapper/MapForm.cs:
//   - "climb" exits get their own color (lineclimb).
//   - "go" + "up"/"down"/"out" share a color (linego) — typically doors,
//     portals, or vertical traversal you can't see a line for naturally.
//   - everything else (cardinals + diagonals) gets the default line color.
type ArcCategory = 'cardinal' | 'climb' | 'go'

function classifyArc(exit: string): ArcCategory {
  const e = exit.toLowerCase().trim()
  if (e === 'climb') return 'climb'
  if (e === 'go' || e === 'up' || e === 'down' || e === 'out') return 'go'
  return 'cardinal'
}

const ARC_COLOR_VAR: Record<ArcCategory, string> = {
  cardinal: 'var(--map-arc-cardinal, #888)',
  climb:    'var(--map-arc-vertical, #d4a574)',
  go:       'var(--map-arc-special, #ffb74d)',
}

// ── Exit-set matching (mirrors Genie's Node.Compare) ──────────────────────────
//
// The real GenieMaps client identifies a room by NAME + EXIT-SET + DESCRIPTION
// together (NodeList.cs `Node.Compare` / `CardinalCount`). The exit set is a
// strong, always-fresh discriminator that survives a stale/empty description
// while the player is running — exactly the signal Lichborne was missing, which
// let ambiguous same-titled rooms (40+ "Whistling Wood, Barrows" nodes) resolve
// to file order. Genie counts every arc as part of room identity EXCEPT `go`
// and `climb` (non-directional named moves) — so up/down/out DO count.
//
// Genie XML stores full-word exits ("northwest"); Lichborne's live compass uses
// abbreviations ("nw", "dn"). Canonicalize both to one token form.
const EXIT_CANON: Record<string, string> = {
  north: 'n',  n: 'n',
  northeast: 'ne', ne: 'ne',
  east: 'e',   e: 'e',
  southeast: 'se', se: 'se',
  south: 's',  s: 's',
  southwest: 'sw', sw: 'sw',
  west: 'w',   w: 'w',
  northwest: 'nw', nw: 'nw',
  up: 'up',    u: 'up',
  down: 'dn',  dn: 'dn', d: 'dn',
  out: 'out',
}

// A Genie node's directional-exit set (excludes go/climb — they don't
// participate in room identity, matching CardinalCount).
function cardinalExitSet(node: GenieNode): Set<string> {
  const s = new Set<string>()
  for (const a of node.arcs) {
    const e = a.exit.toLowerCase().trim()
    if (e === 'go' || e === 'climb') continue
    const c = EXIT_CANON[e]
    if (c) s.add(c)
  }
  return s
}

// The live room's directional-exit set from the compass tokens.
function liveExitSet(roomExits: string[] | undefined): Set<string> {
  const s = new Set<string>()
  for (const raw of roomExits ?? []) {
    const c = EXIT_CANON[raw.toLowerCase().trim()]
    if (c) s.add(c)
  }
  return s
}

function exitsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false
  for (const x of a) if (!b.has(x)) return false
  return true
}

// a ⊇ b — node has at least every live exit (tolerates a Genie map that lists
// an extra exit the live room hasn't surfaced yet).
function exitsSuperset(a: Set<string>, b: Set<string>): boolean {
  for (const x of b) if (!a.has(x)) return false
  return true
}

// ── Current-room resolver (pure, testable) ────────────────────────────────────
//
// A title-matched Genie candidate. `isStub` marks cross-zone boundary markers
// so the resolver can prefer real rooms.
export type GenieMatch = { zone: GenieZone; node: GenieNode; isStub: boolean }

// A node is a cross-zone stub if any of its `note` aliases points at another
// zone's .xml file. Pure — only depends on the node.
function isStubNodeFn(n: GenieNode): boolean {
  return noteAliases(n.note).some(a => a.toLowerCase().endsWith('.xml'))
}

/** A floor's chip: Genie's bare number, or Da'Maps' "Ground", "+1", "-1" (as her view wrote them). */
const floorChip = (z: number, da: boolean): string => (!da ? String(z) : z === 0 ? 'Ground' : z > 0 ? `+${z}` : String(z))

/** The floors of a map, in the order they are offered. Genie's rule: every
 *  level that has anything on it, lowest first. Da'Maps' rule (`da`): only
 *  levels with real rooms, the ground floor (0) first, then the rest upward
 *  from the lowest (her build's `genieLevels`). */
function floorsOf(zone: GenieZone, da: boolean): number[] {
  const s = new Set<number>()
  for (const n of zone.nodes) if (!da || !isStubNodeFn(n)) s.add(n.z)
  if (!s.size) s.add(0)
  return [...s].sort((a, b) => (da ? (a === 0 ? -1 : b === 0 ? 1 : a - b) : a - b))
}

// B110: how many consecutive different-zone-but-low-confidence titles we hold
// the breadcrumb through before conceding the player really moved. Three room
// titles in a row all wanting the same other zone is strong evidence of a real
// move, not a parser glitch.
const STALE_ZONE_ESCAPE = 3

// Resolve the player's current room from a title-matched candidate pool, the
// way GenieMaps' own client does (NAME already applied to build `pool`; here we
// disambiguate by DESCRIPTION + EXIT-SET + graph ADJACENCY — NodeList.cs
// `Node.Compare`). This is a PURE function: same inputs → same outputs, no refs,
// no side effects. The caller persists `prev` (last match) and `staleCount`
// (cross-zone hold counter) and threads them back in. Returns the resolved
// match (or null when the pool is empty) plus the next `staleCount`.
//
// Design rules learned the hard way (see pitfall #70):
//  - EXITS ARE ADDITIVE, never a pre-filter before adjacency. Genie maps can
//    have imperfect exit data for a room and DR's live exits can lag a frame;
//    pre-filtering by exits excluded the correct neighbour and broke adjacency
//    that worked before exits existed. `exitMatched` only picks the best blind
//    guess and corroborates a cross-zone move.
//  - The cross-zone hold is EXIT-AWARE: it commits to the new zone immediately
//    when the guess is exit-corroborated OR when `prev`'s own exits no longer
//    match the live exits (so `prev` provably isn't where we are), and only
//    holds `prev` when exits are unknown or still consistent — otherwise it
//    stranded the marker on recall/teleport/walk-through-unmapped.
function resolveGenieRoom(
  pool:               GenieMatch[],
  normDesc:           string,                  // already normalizeDesc()'d ('' if none)
  liveExits:          Set<string>,             // canonical live exit set (empty if unknown)
  prev:               GenieMatch | null,
  sourceFileToZoneId: Map<string, string>,
  staleCount:         number,
): { match: GenieMatch | null; staleCount: number } {
  if (pool.length === 0) return { match: null, staleCount: 0 }
  if (pool.length === 1) return { match: pool[0], staleCount: 0 }

  // (1) Description EXACT, unique — Genie's authoritative test. With the inline
  // <preset id='roomDesc'> now captured into roomState.desc this resolves the
  // common case immediately. Commit only when exactly one node carries it.
  if (normDesc) {
    const hits = pool.filter(c => c.node.descriptions.some(d => normalizeDesc(d) === normDesc))
    if (hits.length === 1) return { match: hits[0], staleCount: 0 }
  }

  // (2) Exit-set EQUALITY, unique — strong, always-fresh signal that survives a
  // stale description while the player runs.
  if (liveExits.size > 0) {
    const hits = pool.filter(c => exitsEqual(cardinalExitSet(c.node), liveExits))
    if (hits.length === 1) return { match: hits[0], staleCount: 0 }
  }

  // (3) Description SUBSTRING, unique — Genie's stored descriptions are routinely
  // a truncation of the live look; accept containment either way when it
  // resolves to exactly one candidate and both strings are ≥24 chars (B148/B150).
  if (normDesc && normDesc.length >= 24) {
    const hits = pool.filter(c => c.node.descriptions.some(d => {
      const dn = normalizeDesc(d)
      return dn.length >= 24 && (dn.includes(normDesc) || normDesc.includes(dn))
    }))
    if (hits.length === 1) return { match: hits[0], staleCount: 0 }
  }

  // Exit-matched candidates — ADDITIVE only (best guess + cross-zone
  // corroboration). Prefer exact equality, else superset of the live exits.
  const exitMatched = liveExits.size > 0
    ? (() => {
        const eq = pool.filter(c => exitsEqual(cardinalExitSet(c.node), liveExits))
        return eq.length > 0 ? eq : pool.filter(c => exitsSuperset(cardinalExitSet(c.node), liveExits))
      })()
    : []

  // (4) Graph adjacency over the FULL pool — you walked here from `prev`, so this
  // room must be a neighbour of it. Prefer a neighbour whose exits also match.
  if (prev) {
    const sameZoneAdj = pool.filter(c =>
      c.zone === prev.zone && (
        prev.node.arcs.some(a => a.destination === c.node.id) ||
        c.node.arcs.some(a => a.destination === prev.node.id)
      ))
    if (sameZoneAdj.length > 0) {
      const best = sameZoneAdj.find(c => exitMatched.includes(c)) ?? sameZoneAdj[0]
      return { match: best, staleCount: 0 }
    }
    // Cross-zone adjacency via stubs — you walked across a Genie-mapped boundary.
    const crossAdj = pool.find(c => {
      if (c.zone === prev.zone) return false
      return prev.node.arcs.some(arc => {
        const dest = prev.zone.nodes.find(n => n.id === arc.destination)
        if (!dest || !isStubNodeFn(dest)) return false
        const stubXml = noteAliases(dest.note).find(a => a.toLowerCase().endsWith('.xml'))
        if (!stubXml) return false
        return sourceFileToZoneId.get(stubXml.toLowerCase()) === c.zone.id
      })
    })
    if (crossAdj) return { match: crossAdj, staleCount: 0 }
  }

  // Best blind guess: an exit-matched node if we have one, else file order.
  const guess = exitMatched.length > 0 ? exitMatched[0] : pool[0]

  // (5) Exit-aware conservative cross-zone hold (B110).
  if (prev && guess.zone !== prev.zone) {
    const liveKnown          = liveExits.size > 0
    const guessCorroborated  = liveKnown && exitsSuperset(cardinalExitSet(guess.node), liveExits)
    const prevStillPlausible = !liveKnown || exitsSuperset(cardinalExitSet(prev.node), liveExits)
    if (guessCorroborated || !prevStillPlausible) return { match: guess, staleCount: 0 }
    if (staleCount >= STALE_ZONE_ESCAPE)           return { match: guess, staleCount: 0 }
    return { match: prev, staleCount: staleCount + 1 }
  }
  return { match: guess, staleCount: 0 }
}

// Visual-effect categorization for COLOR_LEGEND nodes. All recognized
// colors get a translucent aura behind their rect; subsets get additional
// animated effects that reinforce the room's category. Each effect family
// is implemented as a CSS keyframe (see map-panel.css) so the animation
// itself is GPU-composited and the only React work is rendering 1-4 extra
// SVG elements per affected node.
//
// Mote effect — the magical 4 share a "small drifting circles" structure
// but each gets its own motion motif: vortex (Transport), outward drift
// (Shrine), slow rise (Favor Altar), fast rise (Stat Training).
type MoteEffect = 'vortex' | 'drift' | 'rise-slow' | 'rise-fast'
const MOTE_EFFECTS: Record<string, MoteEffect> = {
  '#FF00FF': 'vortex',     // Transport — magical portal (rotating)
  '#A6A3D9': 'drift',      // Shrine — sacred (outward NSEW)
  '#800080': 'rise-slow',  // Favor Altar — divine (offerings rising)
  '#FFFF00': 'rise-fast',  // Stat Training — effort climbing (faster)
}

const HEARTBEAT_COLORS = new Set<string>([
  '#00BF80', // Auto-Healer — lub-dub medical pulse
])
const COIN_GLINT_COLORS = new Set<string>([
  '#FF0000', // Shop — gold catching the light along the border
])
const RIPPLE_COLORS = new Set<string>([
  '#0000FF', // Water — concentric rings expanding outward
])
const BUBBLE_COLORS = new Set<string>([
  '#000080', // Underwater — small bubbles drift upward and pop
])

// Tier 3B — hazard / utility effects.
const CAUTION_COLORS = new Set<string>([
  '#FFBF00', // Obstacle — slow blink, warning beacon
])
const IMPLODE_COLORS = new Set<string>([
  '#400040', // Depart — inward-shrinking ring, somber finality
])
const XP_RISE_COLORS = new Set<string>([
  '#FF8000', // Guildleader — rising gold particles, "level up here"
])
const LEAF_FALL_COLORS = new Set<string>([
  '#008000', // Lumberjacking — green leaves drift down from below the node
])
const DIRT_FALL_COLORS = new Set<string>([
  '#993300', // Mining — brown dirt/rubble falls straight down from below the node
  '#C2B280', // Ranger Trailhead — same falling motion, sandy tan particle color
])
// Per-room particle color for dirt-fall. Mining uses a warm rusty
// brown (visible against the dark map background); Trailhead uses
// lighter sandy tan (trail dust). Same keyframe, different colors so
// each category keeps a distinct visual identity. The original
// Mining color (#4a2810) was so dark it disappeared against the
// dark map background — testers couldn't see the falling particles
// on mining rooms at all. Lifted to a brighter rusty-brown so the
// dirt actually reads as falling debris.
function dirtParticleColor(roomColor: string): string {
  return roomColor === '#C2B280' ? '#a08858' : '#b06030'
}

// Mote contrast color — picks a mote fill that contrasts with the
// room's own color regardless of whether that color is light or dark.
// Earlier we always pulled toward white, which worked for Transport
// (fuchsia) and Favor Altar (purple) but made the motes nearly
// invisible on light backgrounds like Shrine (periwinkle) and Stat
// Training (yellow). Now we measure relative luminance — light
// backgrounds mix toward dark, dark backgrounds mix toward white —
// so every magical category has high mote-to-background contrast.
// Falls back gracefully for unrecognized hex strings (returns the
// input as-is so SVG fill still works).
function getMoteContrastColor(hex: string): string {
  if (!/^#[0-9A-F]{6}$/i.test(hex)) return hex
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  // Standard ITU-R BT.601 luminance — good enough for "light vs dark"
  // decisions on saturated UI colors; we don't need sRGB linear math.
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b
  return luminance > 0.5
    ? `color-mix(in srgb, ${hex} 35%, #1a1a1a)`  // light bg → dark motes
    : `color-mix(in srgb, ${hex} 25%, #ffffff)`  // dark bg → light motes
}

// Tool icons — a small centred icon on the rect of a gathering room: a pickaxe
// for Mining, an axe for Lumberjacking. Stubs always win — a stub-AND-mining
// room shows ↗, not the pickaxe, because the cross-zone identity is more
// important than the resource category.
//
// DRAWN AS SHAPES, NEVER AS CHARACTERS (v1.1.0, pitfall #204). They used to be
// the text '⛏︎' and '🪓︎' (U+26CF / U+1FA93 + the text-presentation selector).
// No ordinary text font has an axe, and Chromium re-shapes SVG text whenever
// the zoom scale changes, so on every wheel step it searched the system fonts
// for one, and that dragged every other piece of text on the map down with it:
// zooming the Shard to Gondola map (25 axes) cost about 250 ms a frame against
// 17 ms with the axes gone (tmp-graph-map/perf, "svg text" probe). A path has
// no font to look for, and looks the same on every platform.
type ToolKind = 'pickaxe' | 'axe'
const TOOL_OF_COLOR: Record<string, ToolKind> = {
  '#993300': 'pickaxe', // Mining
  '#008000': 'axe',     // Lumberjacking
}
// In a box about 5 units across, centred on 0,0 (the size the glyphs were).
// A handle from bottom-left to top-right, and the head across its top end.
const TOOL_PATHS: Record<ToolKind, { stroke: string; fill?: string }> = {
  // The head is a curve across the handle's top end, bowed away from it.
  pickaxe: { stroke: 'M-2.1,2.1L1.1,-1.1 M-0.5,-2.6Q1.9,-1.9 2.6,0.5' },
  // A blade on the upper-left of the handle's top: narrow where it meets the
  // handle, flaring out to a curved cutting edge.
  axe:     { stroke: 'M-2.1,2.1L1.4,-1.4', fill: 'M0.3,-0.3L-1.8,-1.2Q-1.6,-2.6 -0.2,-2.9L1.0,-1.0Z' },
}
/** One tool icon at x,y, in map units. Hoisted (UX #4) and memo-free: static. */
function ToolIcon({ kind, x, y, color }: { kind: ToolKind; x: number; y: number; color: string }) {
  const p = TOOL_PATHS[kind]
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <path d={p.stroke} fill="none" stroke={color} strokeWidth={0.75} strokeLinecap="round" />
      {p.fill && <path d={p.fill} fill={color} stroke={color} strokeWidth={0.3} strokeLinejoin="round" />}
    </g>
  )
}

// Aura modifiers — applied as a class on the aura rect itself,
// modulating its opacity / position rather than spawning new elements.
const AURA_FIRE_COLORS = new Set<string>([
  '#00FF00', // Interesting Room — irregular flicker on the aura, like
            //                     the room glows with firelight.
            //                     Rooms in this set also get a slightly
            //                     larger aura (auraScale = 1.3× vs the
            //                     default 1.125×) so the flicker has
            //                     more diffuse area to glow through.
])
// Categories that get a stronger static aura without animation. The
// extra weight just reads as "this room matters" without competing
// with the animated categories.
const AURA_INTENSIFIED_COLORS = new Set<string>([
  '#FF8000', // Guildleader — formal, strong steady glow
])
// Player Housing (#00FFFF, aqua) and Ranger Trailhead (#C2B280, sand) are
// intentionally absent from every modifier set — they keep the plain default
// aura. Housing rooms are everywhere, so a flicker on each was visual noise.

// Stable empty-node array — the `nearbyNodes` memo returns this exact ref when
// effects are off so the downstream effect memos see an unchanged dep and skip
// recomputation entirely.
const EMPTY_NODES: GenieNode[] = []

// Backstop cap on how many rooms animate at once. A dense zone (the Crossing)
// has 100+ colored rooms; animating every one is ~hundreds of SVG elements all
// forcing Recalculate Style every frame (profiling: ~29% of frame budget idle
// in town). Effects are normally viewport-culled (see `nearbyNodes`); this cap
// only bites when the player is zoomed far enough out that more than this many
// rooms are on screen at once — at which point the effects are tiny specks
// anyway, so showing the EFFECT_CAP nearest the viewport centre is plenty.
const EFFECT_CAP = 30

// ── BFS over Genie arcs within a zone ──────────────────────────────────────
// Returns a list of `move` commands from `fromId` to `toId`, or [] if no
// path exists within the zone. Skips:
//   - cross-zone arcs (destination not in this zone) — require Lich-side
//     navigation that v1 doesn't hook up
//   - arcs with empty `move` commands — would result in `sendCommand('')`
//     hitting the game socket as a bare newline, which is a real game-text
//     glitch. Malformed XML or missing `move=` attributes can produce these.
function bfsZonePath(zone: GenieZone, fromId: number, toId: number): string[] {
  if (fromId === toId) return []
  const nodes = new Map(zone.nodes.map(n => [n.id, n]))
  const visited = new Set<number>([fromId])
  const queue: { id: number; path: string[] }[] = [{ id: fromId, path: [] }]
  while (queue.length > 0) {
    const { id, path } = queue.shift()!
    const node = nodes.get(id)
    if (!node) continue
    for (const arc of node.arcs) {
      const dest = arc.destination
      if (visited.has(dest)) continue
      if (!nodes.has(dest)) continue
      if (!arc.move || !arc.move.trim()) continue   // skip empty moves
      const newPath = [...path, arc.move]
      if (dest === toId) return newPath
      visited.add(dest)
      queue.push({ id: dest, path: newPath })
    }
  }
  return []
}

// Same BFS shape, but returns the sequence of room IDs visited rather
// than the move commands. Used by the hover-path-preview overlay so we
// can draw line segments between consecutive rooms on the route. Kept
// separate from `bfsZonePath` for clarity — the cost of running BFS
// twice (once for preview, once on click) is trivial vs. the
// readability cost of multiplexing one function over two return shapes.
function bfsZoneRoomPath(zone: GenieZone, fromId: number, toId: number): number[] {
  if (fromId === toId) return []
  const nodes = new Map(zone.nodes.map(n => [n.id, n]))
  const visited = new Set<number>([fromId])
  const queue: { id: number; path: number[] }[] = [{ id: fromId, path: [fromId] }]
  while (queue.length > 0) {
    const { id, path } = queue.shift()!
    const node = nodes.get(id)
    if (!node) continue
    for (const arc of node.arcs) {
      const dest = arc.destination
      if (visited.has(dest)) continue
      if (!nodes.has(dest)) continue
      if (!arc.move || !arc.move.trim()) continue
      const newPath = [...path, dest]
      if (dest === toId) return newPath
      visited.add(dest)
      queue.push({ id: dest, path: newPath })
    }
  }
  return []
}

// `#goto <query>` (v1.0.2): Genie's own rule (Mapper/AutoMapper.cs, "goto"):
// a number of up to five digits is a room id on the map you're on, anything
// else is matched against room notes ("GL Barbarian|Agonar"). Genie takes a
// note that STARTS with the text; we prefer an exact note first, and among
// several matches the nearest one, where Genie took whichever came last in the
// file. Within the current zone only, like Genie.
export function planGenieGoto(query: string, loc: GenieMatch | null, zones: Map<string, GenieZone>): GotoResult {
  if (!loc) return { error: '#goto: your place on the Genie map isn\'t known yet. Type LOOK, then try again.' }
  const zone = loc.zone
  const q = query.trim().toLowerCase()
  const reach = (n: GenieNode) => bfsZonePath(zone, loc.node.id, n.id)
  const go = (n: GenieNode): GotoResult => {
    if (n.id === loc.node.id) return { error: `#goto: you're already at ${n.name}.` }
    const moves = reach(n)
    return moves.length > 0
      ? { moves, label: n.name || `room ${n.id}` }
      : { error: `#goto: there's no path on ${zone.name} from here to ${n.name || `room ${n.id}`}.` }
  }
  if (/^\d{1,5}$/.test(q)) {
    const n = zone.nodes.find(x => x.id === Number(q))
    return n ? go(n) : { error: `#goto: there's no room ${q} on ${zone.name}.` }
  }
  const notes = (n: GenieNode) => noteAliases(n.note).map(a => a.toLowerCase()).filter(a => !a.endsWith('.xml'))
  const exact = zone.nodes.filter(n => notes(n).includes(q))
  const matches = exact.length > 0 ? exact : zone.nodes.filter(n => notes(n).some(a => a.startsWith(q)))
  if (matches.length > 0) {
    if (matches.some(n => n.id === loc.node.id)) return { error: `#goto: you're already at ${loc.node.name}.` }
    const reachable = matches
      .map(n => ({ n, len: reach(n).length }))
      .filter(x => x.len > 0)
      .sort((a, b) => a.len - b.len)
    return reachable.length > 0 ? go(reachable[0].n) : go(matches[0])
  }
  for (const other of zones.values()) {
    if (other.id === zone.id) continue
    if (other.nodes.some(n => notes(n).some(a => a.startsWith(q)))) {
      return { error: `#goto: "${query.trim()}" is on ${other.name}. #goto only walks within the map you're on (${zone.name}).` }
    }
  }
  return { error: `#goto: no room on ${zone.name} has a note starting "${query.trim()}". Point at a room on the Graph map to see its notes.` }
}

export default function GenieMapView({
  zones, roomTitle, roomDesc = '', roomExits, onSendCommand,
  mapAnimations = false, persist,
  overlay,
}: Props) {
  // The overlay's callbacks, read at call time (see GenieOverlay).
  const overlayRef = useRef(overlay)
  useEffect(() => { overlayRef.current = overlay })
  // SEEDED FROM MapPanel's persist ref, not from nothing. Switching to the Lich
  // map UNMOUNTS this view (MapPanel renders it conditionally), so a fresh
  // mount used to lose both the displayed zone and — worse — the resolver's
  // breadcrumb. With no breadcrumb, tiers 5/5b/6 of resolveGenieRoom have
  // nothing to walk from, so an ambiguous same-titled room can resolve to
  // null; `currentLocation` then stays null, the auto-switch below never
  // fires, and the view sits on "N zones loaded · waiting for game data"
  // indefinitely, because the resolve effect only re-runs when pool / desc /
  // exits change and none of those move between same-titled rooms. Sekmeht hit
  // exactly that: Genie → Lich map → back → stuck until a manual zone pick.
  //
  // MapPanel outlives the switch, so it holds the state and we seed from it.
  // Deliberately NOT solved by keeping this view permanently mounted: that
  // would add ~1000 SVG nodes per CHARACTER for anyone parked on the Lich map.
  const [currentZoneId, setCurrentZoneId] = useState<string>(() => persist?.zoneId ?? '')
  const [currentLevel,  setCurrentLevel]  = useState<number>(() => persist?.level ?? 0)
  // The zoom comes back from the persist ref too (centring on you on mount keeps
  // it; only browsing a zone you're not in fits that zone).
  const [transform,     setTransform]     = useState<Transform>(() => ({ x: 0, y: 0, scale: persist?.scale ?? 1 }))
  const [selectedId,    setSelectedId]    = useState<number | null>(null)
  const [hoveredId,     setHoveredId]     = useState<number | null>(null)
  const [tooltipPos,    setTooltipPos]    = useState<{ x: number; y: number } | null>(null)
  // The room whose card is kept open (left-click), and where the pointer was.
  const [kept, setKept] = useState<{ id: number; x: number; y: number } | null>(null)
  // The side panel's Description fold: stays as you left it from room to room.
  const [descOpen, setDescOpen] = useState(false)
  const tooltipPosRef = useRef(tooltipPos)
  tooltipPosRef.current = tooltipPos
  const hoverCardRef = useRef<HTMLDivElement | null>(null)
  const keptCardRef  = useRef<HTMLDivElement | null>(null)
  const keptRef = useRef(kept)
  keptRef.current = kept
  // The docked side panel (Graph map): which tab it shows. The panel itself
  // (open or closed, and where it sits) belongs to the Graph map.
  // 'room' | 'notes' | 'legend', or one of the host's tabs (overlay.tabs).
  const [panelTab, setPanelTab] = useState<string>('room')
  const panelRef = useRef(overlay?.panel ?? null)
  panelRef.current = overlay?.panel ?? null
  const [isDragging,    setIsDragging]    = useState(false)
  const [showLegend,    setShowLegend]    = useState(false)
  // Follow mode: when true, the camera keeps the current room centered
  // on every walk. Turned off automatically when the user manually pans
  // or zooms (so the map doesn't fight them), turned back on by the ◆
  // "Center on me" button. Genie / Frostbite use the same model. The
  // previous margin-snap logic caused visible quivering at high walk
  // rates because each step snapped the camera to the safe-zone edge,
  // creating a vibration at the boundary; always-centering removes that
  // because the camera delta exactly matches the player's world delta.
  const [followPlayer, setFollowPlayer] = useState(true)
  // Active-motion flag — true while the player is actively walking
  // (any currentLocation change within the last MOTION_QUIET_MS). The
  // pan group applies the `genie-pan-dragging` class while this is
  // true, pausing all category animations on descendants. Performance
  // profiling showed walking across a populated zone burned ~16% of
  // frame budget on Recalculate Style for the continuously-running
  // animations even though the user wasn't dragging — pausing during
  // motion frees that budget for React reconciliation + camera follow.
  const [inMotion, setInMotion] = useState(false)
  const motionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Mirror of `inMotion` for the stable (empty-dep) hover callbacks — they
  // must not re-create on every motion toggle or `nodeRects` would rebuild.
  const inMotionRef = useRef(false)
  const svgRef    = useRef<SVGSVGElement | null>(null)
  const dragRef   = useRef<{ ox: number; oy: number; tx: number; ty: number } | null>(null)
  // v1.0.2: walks run in this character's GameWindow (genieWalk.ts), not here,
  // so closing the map or browsing another zone doesn't stop one.
  const walkApi = useGenieWalk()
  // Read by the right-click handler, whose identity must not change (pitfall #106).
  const walkApiRef = useRef(walkApi)
  useEffect(() => { walkApiRef.current = walkApi })

  useEffect(() => {
    // Clear UI selection state — without this, a node id selected
    // in zone A keeps its gold outline if zone B happens to have a node
    // with the same numeric id (very common across zones since ids are
    // per-file). Same for hover state, which would otherwise show a
    // stale tooltip until the next mouse move.
    setSelectedId(null)
    setHoveredId(null)
    setTooltipPos(null)
  }, [currentZoneId])

  // Mirror the displayed zone/level into MapPanel so they survive the view
  // switch that unmounts us. Its OWN effect on purpose: folding it into the
  // zone-change cleanup above would have added `currentLevel` to that effect's
  // deps, and a level change would then clear walk timers mid-walk.
  useEffect(() => {
    if (persist) { persist.zoneId = currentZoneId; persist.level = currentLevel }
  }, [currentZoneId, currentLevel, persist])
  // And the zoom (a plain write to a ref, so nothing re-renders for it).
  useEffect(() => { if (persist) persist.scale = transform.scale }, [transform.scale, persist])
  // Is there a real zoom to keep (the Graph map's "open another map at your
  // zoom")? Not just "persist.scale is set": the effect above writes it on the
  // very first render, from the default 1. A zoom is real once one was carried
  // over from an earlier mount, or the scale has changed since this mount (a
  // fit, a wheel turn). Until then a map you open is fitted.
  const zoomKnownRef = useRef(persist?.scale !== undefined)
  const firstScaleRef = useRef(transform.scale)
  if (transform.scale !== firstScaleRef.current) zoomKnownRef.current = true

  // Graph map: say which zone is showing. (The other half, showing a zone it
  // asks for, sits after the auto-switch effect below: order matters there.)
  useEffect(() => { overlayRef.current?.onZone?.(currentZoneId, currentLevel) }, [currentZoneId, currentLevel])

  // UI hover/selection reset on level change. Selection or hover may
  // point to a room that's no longer visible on the new floor; if that
  // floor happens to have a different room with the same numeric id,
  // the glow silently jumps to that unrelated room. Walk timers are
  // intentionally NOT cleared here — click-to-walk paths can include
  // up/down arcs, so a legitimate walk crosses levels mid-sequence.
  useEffect(() => {
    setSelectedId(null)
    setHoveredId(null)
    setTooltipPos(null)
  }, [currentLevel])

  // ── Stub-aware lookup helpers ────────────────────────────────────────────
  //
  // A "stub" is a 1-room cross-zone marker — the Genie map convention is to
  // include a single node in zone A representing where you'd enter zone B,
  // with `note` pointing to zone B's .xml filename (e.g. Fang Cove has a
  // "Shard, East Bridge" node with note="Map66_STR3.xml"). The real Shard
  // room lives in Shard's own XML; the Fang Cove node is just a marker.
  // We must prefer real rooms over stubs when matching the player's title,
  // otherwise the view sticks on the wrong zone.
  const isStubNode = useCallback((n: GenieNode) => isStubNodeFn(n), [])

  // Resolve a stub's .xml note to the target zone, if loaded. Used by the
  // stub-click handler to switch zones.
  const sourceFileToZoneId = useMemo(() => {
    const m = new Map<string, string>()
    for (const zone of zones.values()) {
      if (zone.sourceFile) m.set(zone.sourceFile.toLowerCase(), zone.id)
    }
    return m
  }, [zones])

  // Indexed title → candidates. Built once per zones change so the per-walk
  // match cost is O(1) instead of O(zones × nodes). Each value preserves
  // stub-ness so the consumer can prefer real rooms.
  //
  // Two indexes built in lockstep:
  //   - `byTitle`: exact-case Lich title → candidates
  //   - `byNormalized`: normalizeMatchKey(title) → candidates
  // The Lich title and the Genie node `name` frequently disagree on
  // bracket-stripping, leading/trailing whitespace, or case (Lich
  // `"[Bank]"` vs Genie `"Bank"`). MapPanel's `findRoom` uses both
  // indexes for the same reason; GenieMapView needs the same fallback
  // or stylistic mismatches make whole clusters invisible to the "you
  // are here" marker.
  const titleLookup = useMemo(() => {
    const byTitle      = new Map<string, GenieMatch[]>()
    const byNormalized = new Map<string, GenieMatch[]>()
    const push = (m: Map<string, GenieMatch[]>, k: string, v: GenieMatch) => {
      if (!k) return
      const arr = m.get(k) ?? []
      arr.push(v)
      m.set(k, arr)
    }
    for (const zone of zones.values()) {
      for (const node of zone.nodes) {
        const stub = isStubNode(node)
        const entry: GenieMatch = { zone, node, isStub: stub }
        // Index by the canonical name plus any non-.xml aliases.
        const keys: string[] = [node.name]
        for (const a of noteAliases(node.note)) {
          if (!a.toLowerCase().endsWith('.xml')) keys.push(a)
        }
        for (const k of keys) {
          push(byTitle, k, entry)
          push(byNormalized, normalizeMatchKey(k), entry)
        }
      }
    }
    return { byTitle, byNormalized }
  }, [zones, isStubNode])

  // Match the current Lich room title to a Genie node. Many zones reuse
  // the same title across many rooms (e.g. Shard has SEVEN rooms titled
  // "Shard, Moonstone Street" — #78–#85). Title-only lookup makes the
  // "here" marker stick on whichever was indexed first while the player
  // actually walks east through #79, #80, etc. Use the room description
  // as a tiebreaker — Genie's own findRoom helper in mapTypes.ts does
  // the same. Prefer non-stub matches in either case so cross-zone
  // marker nodes never win.
  //
  // Build the title-matched candidate pool (PURE memo). The resolver
  // (resolveGenieRoom, module-level) disambiguates within it by desc + exits +
  // adjacency. Prefer non-stub matches so cross-zone boundary markers never win.
  const pool = useMemo<GenieMatch[]>(() => {
    if (!roomTitle) return []
    const target = roomTitle.trim()
    // MERGE both lookups before non-stub filtering, otherwise the
    // exact-case lookup can return ONLY stubs (e.g., a stub in the
    // previous zone pointing to the real room's zone), the "is empty?"
    // check fails so the normalized lookup never runs, and we pick
    // the stub — which lives in the WRONG zone. This caused the
    // "marker stuck at Segoltha while player is in the Crossing" bug:
    // the title matched a Segoltha stub exactly but the real Crossing
    // room was only reachable through the normalized form.
    //
    // De-dupe by Entry identity (same object can appear under both
    // exact-case and normalized keys when the title has no drift).
    const byTitleHits = titleLookup.byTitle.get(target) ?? []
    const byNormHits  = titleLookup.byNormalized.get(normalizeMatchKey(target)) ?? []
    const seen = new Set<typeof byTitleHits[number]>()
    const candidates: typeof byTitleHits = []
    for (const c of byTitleHits) { if (!seen.has(c)) { seen.add(c); candidates.push(c) } }
    for (const c of byNormHits)  { if (!seen.has(c)) { seen.add(c); candidates.push(c) } }
    if (candidates.length === 0) return []
    const nonStubs = candidates.filter(c => !c.isStub)
    return nonStubs.length > 0 ? nonStubs : candidates
  }, [titleLookup, roomTitle])

  // Current location is resolved by a PURE function (resolveGenieRoom) driven
  // from a SINGLE effect — not the old impure memo that mutated refs as it
  // computed (which double-counted under StrictMode's double-invoke and made the
  // cross-zone hold behave differently in dev vs packaged builds). The breadcrumb
  // (`prevLocationRef`) and the cross-zone hold counter (`staleCountRef`) are
  // advanced in exactly ONE place here, deterministically, after the resolve.
  const [currentLocation, setCurrentLocation] = useState<GenieMatch | null>(() => persist?.prev ?? null)
  // For click handlers that must keep a stable identity (pitfall #106).
  const currentLocationRef = useRef(currentLocation)
  currentLocationRef.current = currentLocation
  // Seeded too — this is the breadcrumb the resolution ladder walks from, and
  // losing it across a view switch is what left the map unrecoverable.
  const prevLocationRef = useRef<GenieMatch | null>(persist?.prev ?? null)
  const staleCountRef   = useRef(0)
  // Idempotency gate: StrictMode invokes effects twice on mount, and the effect
  // mutates refs — without this the breadcrumb / stale counter would advance
  // twice for one room. Re-resolve only when an input actually changed (pool
  // identity, desc, or exits). pool/desc/exits all derive from the same
  // roomState, so they're coherent per render.
  const lastResolveRef = useRef<{ pool: GenieMatch[]; desc: string; exits: string; exact: GenieMatch | null } | null>(null)
  // Graph map only: the room number settled which node this is, so the ladder
  // below isn't asked. When Lich doesn't know the room it is null again and the
  // ladder resumes from the breadcrumb the exact matches left behind.
  const exactMatch = overlay?.exact ?? null
  useEffect(() => {
    const exitsKey = (roomExits ?? []).join(',')
    const last = lastResolveRef.current
    if (last && last.pool === pool && last.desc === roomDesc && last.exits === exitsKey && last.exact === exactMatch) return
    lastResolveRef.current = { pool, desc: roomDesc, exits: exitsKey, exact: exactMatch }
    const { match, staleCount } = exactMatch
      ? { match: exactMatch, staleCount: 0 }
      : resolveGenieRoom(
          pool,
          normalizeDesc(roomDesc),
          liveExitSet(roomExits),
          prevLocationRef.current,
          sourceFileToZoneId,
          staleCountRef.current,
        )
    staleCountRef.current = staleCount
    // Advance the breadcrumb only on a real (non-null) match so a transient
    // unmatched title (unmapped zone) doesn't wipe it.
    if (match) prevLocationRef.current = match
    if (match && persist) persist.prev = match
    setCurrentLocation(curr => (curr === match ? curr : match))
  }, [pool, roomDesc, roomExits, sourceFileToZoneId, persist, exactMatch])

  // SELF-HEAL. Two ways the displayed zone can end up pointing at nothing: a
  // fresh mount before the first resolve lands, and a cross-zone stub whose
  // target XML isn't among the loaded zones (`setCurrentZoneId(target)` on a
  // stub click doesn't verify it exists). Either leaves `activeZone`
  // undefined, which renders the "waiting for game data" placeholder with no
  // path back — the auto-switch below only fires when `currentLocation`
  // CHANGES, and standing still never changes it. Adopting the player's own
  // zone whenever the displayed one is invalid costs nothing and can't fight
  // manual browsing, because a zone the user picked from the dropdown is by
  // definition present in `zones`.
  useEffect(() => {
    if (!currentLocation) return
    if (currentZoneId && zones.has(currentZoneId)) return
    setCurrentZoneId(currentLocation.zone.id)
    setCurrentLevel(currentLocation.node.z)
  }, [currentLocation, currentZoneId, zones])

  // Auto-switch displayed zone ONLY when `currentLocation` itself changes —
  // i.e., the player walked. We deliberately do NOT depend on currentZoneId
  // / currentLevel here, so manually picking a zone from the dropdown does
  // not get yanked back to the player's actual zone. The "◆ Center on me"
  // button is the explicit way to snap back to where the player is.
  //
  // `lastLocationRef` is initialized to `null` (NOT to the first value of
  // `currentLocation`) so the effect actually fires on first mount when the
  // game is already connected and `roomTitle` is populated — otherwise the
  // initial-value-equality check bails immediately and the user has to click
  // ◆ to pick up where they are. The ref tracks the previous applied
  // location, so the first time we see any non-null `currentLocation` it
  // differs and we apply it.
  const lastLocationRef = useRef<typeof currentLocation>(null)
  // Graph map: a zone was asked for before the player's own room was first
  // found. That first find must not pull the view away from the asked zone.
  const askHoldRef = useRef(false)
  useEffect(() => {
    if (!currentLocation) return
    if (currentLocation === lastLocationRef.current) return
    lastLocationRef.current = currentLocation
    if (askHoldRef.current) { askHoldRef.current = false; return }
    setCurrentZoneId(currentLocation.zone.id)
    setCurrentLevel(currentLocation.node.z)
  }, [currentLocation])

  // Graph map: show the zone the world view asked for. Declared AFTER the
  // auto-switch effect on purpose: effects run in order, so on a fresh mount
  // the player's zone is applied first and the asked zone lands on top of it.
  // Walking afterwards switches back to your own zone, the same as it does
  // when you browse a zone from the list.
  // OPENING A MAP: one rule for every way in (the zone list, the world view's
  // bubbles and "Elsewhere", an exit marker that leads to your own map), so the
  // camera never depends on which control you used (Sekmeht: "standardize the
  // experience"):
  //   - your own map → your level, following you, centred on you at your zoom;
  //   - any other map → its lowest level; the fit/center effect frames it
  //     (Graph: your zoom, centred on its middle room; plain Genie: fitted).
  // ⊡ fits the whole map; ◆ takes you back to yourself. A ref, so the click
  // handlers that call it keep a stable identity (pitfall #106).
  const openZoneRef = useRef<(zoneId: string) => void>(() => {})
  openZoneRef.current = (zoneId: string) => {
    const z = zones.get(zoneId)
    if (!z) { setCurrentZoneId(zoneId); return }
    const here = currentLocation ?? lastLocationRef.current
    if (here && here.zone.id === zoneId) {
      // Already showing your map and level: the effect won't run again, so
      // centre here (the ◆ button's job, which also turns following back on).
      if (zoneId === currentZoneId && here.node.z === currentLevel) { centerOnCurrentRef.current(); return }
      setCurrentZoneId(zoneId)
      setCurrentLevel(here.node.z)
      setFollowPlayer(true)
      return
    }
    setCurrentZoneId(zoneId)
    // Genie's rule: the lowest level. Da'Maps': the ground floor (her maps of
    // Shard and Riverhaven have floors below ground, and the lowest level
    // opened the town on its sewers).
    setCurrentLevel(floorsOf(z, !!overlayRef.current?.daFloors)[0])
  }
  const centerOnCurrentRef = useRef<() => void>(() => {})

  // ── Opening a room (overlay.api.showRoom) ─────────────────────────────────
  // The Graph map's Found and Places tabs: open the room's map on its floor,
  // centred on it, selected (pinned path, the Room tab shows it). On another
  // map or floor the switch happens first and the framing step below
  // (frameNowRef) finishes the job, so the map's usual framing doesn't land on
  // its middle room instead.
  const pendingShowRef = useRef<{ zoneId: string; nodeId: number } | null>(null)
  const selectAndCenterRef = useRef<(n: GenieNode) => void>(() => {})
  selectAndCenterRef.current = (n: GenieNode) => {
    setKept({ id: n.id, x: 0, y: 0 })
    setSelectedId(n.id)
    const svg = svgRef.current
    const w = svg?.clientWidth, h = svg?.clientHeight
    if (!w || !h) return
    setTransform(prev => ({ ...prev, x: w / 2 - n.x * prev.scale, y: h / 2 - n.y * prev.scale }))
  }
  const showRoomRef = useRef<(zoneId: string, nodeId: number) => void>(() => {})
  showRoomRef.current = (zoneId: string, nodeId: number) => {
    const n = zones.get(zoneId)?.nodes.find(x => x.id === nodeId)
    if (!n) return
    setFollowPlayer(false)
    if (zoneId === currentZoneId && n.z === currentLevel) { selectAndCenterRef.current(n); return }
    pendingShowRef.current = { zoneId, nodeId }
    setCurrentZoneId(zoneId)
    setCurrentLevel(n.z)
  }
  // The host asked for a tab (a Find just started: Found). Only an open panel
  // switches: opening a closed one would take map space nobody asked to give.
  const tabAsk = overlay?.showTab
  useEffect(() => {
    if (tabAsk && overlayRef.current?.panel?.open) setPanelTab(tabAsk.id)
  }, [tabAsk?.seq]) // eslint-disable-line react-hooks/exhaustive-deps -- a new seq is the ask
  const api = overlay?.api
  useEffect(() => {
    if (!api) return
    api.current = { showRoom: (zoneId, nodeId) => showRoomRef.current(zoneId, nodeId) }
    return () => { api.current = null }
  }, [api])

  const askedZone = overlay?.showZone?.zoneId, askedSeq = overlay?.showZone?.seq
  useEffect(() => {
    if (!askedZone || !zones.has(askedZone)) return
    if (lastLocationRef.current === null) askHoldRef.current = true
    openZoneRef.current(askedZone)
  }, [askedSeq]) // eslint-disable-line react-hooks/exhaustive-deps -- a new seq is the ask; the zone rides with it

  // Motion-detect: while the player is travelling, `inMotion` is true and the
  // animated per-category effects are not rendered at all (see `showEffects`).
  // Resets a quiet-window timer on every room change; effects re-mount only
  // once no new room has arrived for MOTION_QUIET_MS.
  //
  // 600ms: long enough to ride through a sub-600ms running cadence (effects
  // stay off for the whole run, no per-step mount/unmount churn), short enough
  // that effects feel responsive when the player actually stops. Now that the
  // effect set is viewport-culled + capped (see `nearbyNodes`) the re-mount is
  // cheap, so the window can be tighter than the original 1.5s without the
  // tear-up/tear-down cost — and healers animate continuously regardless, so
  // the map is never fully "dead" mid-run.
  //
  // `prevLocationForMotionRef` skips the FIRST currentLocation transition
  // (null → non-null on game connect or first valid match). Without this
  // sentinel, the effects would drop out for MOTION_QUIET_MS the instant
  // they connect, even though no walking has occurred. Real walks all
  // have a non-null prev value; the only time prev is null is the very
  // first arrival (or post-disconnect re-arrival, which is functionally
  // the same as a fresh connect).
  const MOTION_QUIET_MS = 600
  const prevLocationForMotionRef = useRef<typeof currentLocation>(null)
  useEffect(() => {
    const prev = prevLocationForMotionRef.current
    prevLocationForMotionRef.current = currentLocation
    if (!currentLocation) return
    if (!prev) return                       // first non-null = connect, not a walk
    if (prev === currentLocation) return    // no actual change
    setInMotion(true)
    inMotionRef.current = true
    // Drop any stale hover the moment travel begins — the map is about to
    // scroll out from under the cursor, and we suppress hover updates while
    // in motion (see onNodeHoverEnter), so a lingering hover would stick.
    setHoveredId(null)
    setTooltipPos(null)
    if (motionTimerRef.current) clearTimeout(motionTimerRef.current)
    motionTimerRef.current = setTimeout(() => {
      setInMotion(false)
      inMotionRef.current = false
      motionTimerRef.current = null
    }, MOTION_QUIET_MS)
  }, [currentLocation])

  // Clear the pinned path once the player arrives at the pinned room.
  // Otherwise the gold pin outline lingers on the room you're now on and
  // the BFS path is a 0-length stub. `selectedId` doubles as the pin id
  // (left-click sets it; same-room left-click clears it).
  useEffect(() => {
    if (selectedId == null) return
    if (!currentLocation) return
    if (currentLocation.zone.id !== currentZoneId) return
    if (currentLocation.node.id === selectedId) setSelectedId(null)
  }, [currentLocation, currentZoneId, selectedId])

  // Clean up the motion timer on unmount.
  useEffect(() => () => {
    if (motionTimerRef.current) clearTimeout(motionTimerRef.current)
  }, [])

  // ── Active zone + its node bookkeeping ─────────────────────────────────
  //
  // Note: we deliberately do NOT auto-pick a default zone when the user has
  // no current location. The map waits for either the player to walk
  // (auto-switch effect above) or the user to manually pick a zone from
  // the dropdown. Auto-picking an arbitrary "first zone" (typically
  // Droughtman's Maze, since alphabetical filesystem order puts it near
  // the top) is confusing and serves no purpose pre-connect.
  const activeZone = currentZoneId ? zones.get(currentZoneId) : undefined

  // Levels available in the active zone (for the floor-select chips).
  const daFloors = !!overlay?.daFloors
  const zoneLevels = useMemo(() => (activeZone ? floorsOf(activeZone, daFloors) : []), [activeZone, daFloors])

  // Nodes visible on the current floor — index by id for arc destination lookup.
  const visibleNodes = useMemo(() => {
    if (!activeZone) return [] as GenieNode[]
    return activeZone.nodes.filter(n => n.z === currentLevel)
  }, [activeZone, currentLevel])

  // Labels visible on the current floor — Temple of Light, Stormwill Tower,
  // Dira Buyer, Doors, Barber, etc. The Genie maps team scatters these to
  // name landmarks that aren't tied to a specific room.
  const visibleLabels = useMemo(() => {
    if (!activeZone) return []
    return activeZone.labels.filter(l => l.z === currentLevel && l.text)
  }, [activeZone, currentLevel])

  const visibleById = useMemo(() => {
    const m = new Map<number, GenieNode>()
    for (const n of visibleNodes) m.set(n.id, n)
    return m
  }, [visibleNodes])

  // Zone bbox for initial fit-to-view. Includes label positions so labels
  // at the edge of the map don't get clipped on first fit.
  const zoneBbox = useMemo(() => {
    if (visibleNodes.length === 0 && visibleLabels.length === 0) return null
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const n of visibleNodes) {
      if (n.x < minX) minX = n.x
      if (n.x > maxX) maxX = n.x
      if (n.y < minY) minY = n.y
      if (n.y > maxY) maxY = n.y
    }
    for (const l of visibleLabels) {
      if (l.x < minX) minX = l.x
      if (l.x > maxX) maxX = l.x
      if (l.y < minY) minY = l.y
      if (l.y > maxY) maxY = l.y
    }
    return { minX, maxX, minY, maxY }
  }, [visibleNodes, visibleLabels])

  // ── Fit-to-view + center-on-current ─────────────────────────────────────
  const fitToView = useCallback(() => {
    const svg = svgRef.current
    if (!svg || !zoneBbox) return
    const w = svg.clientWidth, h = svg.clientHeight
    if (!w || !h) return
    const bboxW = Math.max(1, zoneBbox.maxX - zoneBbox.minX)
    const bboxH = Math.max(1, zoneBbox.maxY - zoneBbox.minY)
    const margin = 40
    const scale = Math.min(
      (w - 2 * margin) / bboxW,
      (h - 2 * margin) / bboxH,
      MAX_SCALE,
    )
    const cx = (zoneBbox.minX + zoneBbox.maxX) / 2
    const cy = (zoneBbox.minY + zoneBbox.maxY) / 2
    setTransform({ scale, x: w / 2 - cx * scale, y: h / 2 - cy * scale })
  }, [zoneBbox])

  // Centre the shown map at the CURRENT zoom (Graph map, see the fit/center
  // effect below): on the room nearest the middle of the map, not the middle
  // itself, which on a sprawling map can be empty space with no room in view.
  const centerZoneKeepScale = useCallback(() => {
    const svg = svgRef.current
    if (!svg || !zoneBbox) return
    const w = svg.clientWidth, h = svg.clientHeight
    if (!w || !h) return
    const mx = (zoneBbox.minX + zoneBbox.maxX) / 2
    const my = (zoneBbox.minY + zoneBbox.maxY) / 2
    let cx = mx, cy = my, best = Infinity
    for (const n of visibleNodes) {
      const d = (n.x - mx) ** 2 + (n.y - my) ** 2
      if (d < best) { best = d; cx = n.x; cy = n.y }
    }
    setTransform(prev => ({ ...prev, x: w / 2 - cx * prev.scale, y: h / 2 - cy * prev.scale }))
  }, [zoneBbox, visibleNodes])

  // ◆ button — "take me to my location." Switches to the player's zone if
  // we're browsing somewhere else, then centers the viewport on the player's
  // node. Also re-enables follow-mode so subsequent walks auto-track.
  const centerOnCurrent = useCallback(() => {
    if (!currentLocation) return
    setFollowPlayer(true)
    if (currentLocation.zone.id !== currentZoneId) {
      setCurrentZoneId(currentLocation.zone.id)
      setCurrentLevel(currentLocation.node.z)
      // The fit/center effect below will pick this up on next render.
      return
    }
    if (currentLocation.node.z !== currentLevel) {
      setCurrentLevel(currentLocation.node.z)
      return
    }
    const svg = svgRef.current
    if (!svg) return
    // Bail if the SVG has no layout box — an inactive character's GameWindow
    // is display:none, so clientWidth/Height read 0. Centering against 0 would
    // write a garbage transform (x = -cx*scale) that strands the camera in a
    // corner once the tab is shown again.
    const w = svg.clientWidth, h = svg.clientHeight
    if (!w || !h) return
    // The XML position IS the rect center (rects are anchored at
    // `pos − radius`), so center the viewport on the XML coord directly.
    const cx = currentLocation.node.x
    const cy = currentLocation.node.y
    setTransform(prev => ({
      ...prev,
      x: w / 2 - cx * prev.scale,
      y: h / 2 - cy * prev.scale,
    }))
  }, [currentLocation, currentZoneId, currentLevel])
  centerOnCurrentRef.current = centerOnCurrent

  // Fit / center when the zone or level changes. Prefer centering on the
  // player's current room (more useful "I see myself") and fall back to
  // fitting the whole zone when the player isn't in the visible zone
  // (manual zone-browsing).
  const lastFitRef = useRef<string>('')
  const frameLaterRef = useRef(false)
  // The same choice as the effect below, for the ResizeObserver to run once
  // the map has a size (latest closure, so setSvgRef stays []-stable).
  const frameNowRef = useRef<() => void>(() => {})
  frameNowRef.current = () => {
    // A room asked for (showRoom): centre on it and select it.
    const p = pendingShowRef.current
    if (p && p.zoneId === currentZoneId) {
      pendingShowRef.current = null
      const n = zones.get(p.zoneId)?.nodes.find(x => x.id === p.nodeId)
      if (n && n.z === currentLevel) { selectAndCenterRef.current(n); return }
    }
    const playerHere = currentLocation
      && currentLocation.zone.id === currentZoneId
      && currentLocation.node.z === currentLevel
    if (playerHere) centerOnCurrent()
    else if (overlay && zoomKnownRef.current) centerZoneKeepScale()
    else fitToView()
  }
  useEffect(() => {
    const key = `${currentZoneId}:${currentLevel}`
    if (lastFitRef.current === key) return
    // Da'Maps: another floor of the SAME map keeps the zoom and position (the
    // floors are drawn in the same place; Kaesken: re-framing each floor
    // "jumped about"). Your own floor is still centred on you, below.
    const sameMap = lastFitRef.current.slice(0, lastFitRef.current.lastIndexOf(':')) === currentZoneId
    lastFitRef.current = key
    const onMyFloor = !!currentLocation && currentLocation.zone.id === currentZoneId && currentLocation.node.z === currentLevel
    // (A room asked for on another floor is still framed: showRoom.)
    if (daFloors && sameMap && !onMyFloor && !pendingShowRef.current) {
      // Unless none of the new floor's rooms is on screen: then it would look
      // empty, so slide (same zoom) to its middle room (Damiza, PR #19).
      const svg = svgRef.current
      const w = svg?.clientWidth ?? 0, h = svg?.clientHeight ?? 0
      if (!w || !h || !visibleNodes.length) return
      // Pure updater (no side effects: StrictMode runs it twice). The middle
      // room is centreZoneKeepScale's choice, worked out here against `t`.
      setTransform(t => {
        const shown = visibleNodes.some(n => {
          const sx = n.x * t.scale + t.x, sy = n.y * t.scale + t.y
          return sx >= 0 && sx <= w && sy >= 0 && sy <= h
        })
        if (shown) return t
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
        for (const n of visibleNodes) {
          if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x
          if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y
        }
        const mx = (minX + maxX) / 2, my = (minY + maxY) / 2
        let cx = mx, cy = my, best = Infinity
        for (const n of visibleNodes) {
          const d = (n.x - mx) ** 2 + (n.y - my) ** 2
          if (d < best) { best = d; cx = n.x; cy = n.y }
        }
        return { ...t, x: w / 2 - cx * t.scale, y: h / 2 - cy * t.scale }
      })
      return
    }
    // Wait a frame so the SVG has its layout dimensions.
    const t = setTimeout(() => {
      // Still no size (the map view just mounted, e.g. coming from the Graph
      // map's world view): frame it when the size arrives (the ResizeObserver
      // in setSvgRef), or the camera stays at 0,0, somewhere off to one side
      // of the map, and every pan/zoom is from there (Sekmeht).
      const svg = svgRef.current
      if (!svg || !svg.clientWidth || !svg.clientHeight) { frameLaterRef.current = true; return }
      frameLaterRef.current = false
      // "Here" means the player is on the DISPLAYED LEVEL, not merely in the
      // displayed zone. `centerOnCurrent` is the ◆ button's "take me to my
      // location", and part of its job there is to snap the level to the
      // player's — correct when you asked to be taken to yourself, wrong when
      // it is only being borrowed to FRAME a level you deliberately browsed
      // to. Without the level check, picking z=1 while standing on z=0
      // rendered z=1 and then yanked it straight back to z=0 a tick later
      // (Sekmeht, on 69: Shard West Gate — "I can see the z level 1 map for a
      // second"). Browsing a level the player is not on now fits that level's
      // own content, which is what the user asked to see.
      //
      // Graph map: browsing another map keeps your zoom and centres the map,
      // instead of fitting it, which zoomed far out on every big map you
      // opened from the world view (Sekmeht). Only once a zoom is known (the
      // first map you ever open is still fitted); ⊡ fits on request. The plain
      // Genie map keeps fitting, unchanged. The choice is `frameNowRef`
      // (latest closure, shared with the ResizeObserver's retry).
      frameNowRef.current()
    }, 0)
    return () => clearTimeout(t)
  }, [currentZoneId, currentLevel, fitToView, centerOnCurrent, currentLocation, daFloors, visibleNodes])

  // Follow-the-player: when in follow mode, every walk re-centers the
  // viewport on the current room. useLayoutEffect (not useEffect) so the
  // camera state update lands in the SAME paint frame as the indicator
  // position change — otherwise the indicator paints one frame at its
  // new world position before the camera catches up, showing as a flash.
  //
  // Gating intentionally uses `visibleById.get(currentLocation.node.id)`
  // — the SAME lookup the indicator uses (see `currentNode` below) — so
  // "marker visible" and "camera following" are guaranteed to stay in
  // lock-step. Earlier this effect gated on its own zone/level equality
  // checks against `currentLocation`, which could diverge from the
  // indicator's gate by one render: marker rendered, camera bailed,
  // leaving the player off-center until the next walk re-fired the deps.
  //
  // rAF retry guards the rare case where the SVG's clientWidth reads 0
  // (mid-resize, mid-mount); without it a transient 0-dimension read
  // silently skips the centering and the marker drifts to the edge.
  const followNode = followPlayer && currentLocation && currentLocation.zone.id === currentZoneId
    ? visibleById.get(currentLocation.node.id)
    : undefined
  useLayoutEffect(() => {
    if (!followNode) return
    let raf = 0
    const center = (): boolean => {
      const svg = svgRef.current
      if (!svg) return false
      const w = svg.clientWidth, h = svg.clientHeight
      if (!w || !h) return false
      const cx = followNode.x, cy = followNode.y
      setTransform(prev => {
        const nx = w / 2 - cx * prev.scale
        const ny = h / 2 - cy * prev.scale
        if (nx === prev.x && ny === prev.y) return prev
        return { ...prev, x: nx, y: ny }
      })
      return true
    }
    if (!center()) raf = requestAnimationFrame(() => center())
    return () => { if (raf) cancelAnimationFrame(raf) }
  }, [followNode])

  // Recenter on the player when the map regains a layout box. While a
  // character's tab is inactive its GameWindow is display:none, so the SVG
  // measures 0×0 and the follow camera above can't track — the transform goes
  // stale as the character travels in the background. The follow effect only
  // re-fires on a move, so tabbing back to a character that walked while
  // hidden would otherwise leave the camera rooms away. A ResizeObserver on
  // the SVG (wired in `setSvgRef` below — NOT a mount-time effect, because the
  // SVG mounts late, after the Genie-loading early-return clears; cf. B58)
  // catches the 0→size transition when the tab is shown and re-centers.
  // `recenterRef` carries the current closure so `setSvgRef` stays `[]`-stable.
  const recenterOnPlayer = () => {
    const svg = svgRef.current
    if (!svg) return
    const w = svg.clientWidth, h = svg.clientHeight
    if (!w || !h) return
    if (!followPlayer || !currentLocation || currentLocation.zone.id !== currentZoneId) return
    const node = visibleById.get(currentLocation.node.id)
    if (!node) return
    setTransform(prev => {
      const nx = w / 2 - node.x * prev.scale
      const ny = h / 2 - node.y * prev.scale
      if (nx === prev.x && ny === prev.y) return prev
      return { ...prev, x: nx, y: ny }
    })
  }
  const recenterRef = useRef(recenterOnPlayer)
  recenterRef.current = recenterOnPlayer

  // ── Pan / zoom ─────────────────────────────────────────────────────────
  //
  // Wheel must be attached as NON-passive so we can preventDefault and stop
  // the browser from scrolling the page (or panel). React's onWheel prop
  // attaches passively by default, which silently ignores preventDefault on
  // most browsers and logs a console warning. Solution: use a callback ref
  // to wire the listener manually with { passive: false }.
  // ACTIVE ZOOM, treated like an active drag.
  //
  // `zooming` pauses the room effects while the wheel is turning, the same
  // way a drag does (see `showEffects` and the freeze classes). It once also
  // switched off the camera glide, which no longer exists (v0.20.5).
  const [zooming, setZooming] = useState(false)
  // The same fact as a ref, for the hover handler (which must stay `[]`-stable,
  // pitfall #106), and the map's screen position measured once per wheel burst.
  const zoomingRef = useRef(false)
  const zoomRectRef = useRef<DOMRect | null>(null)
  // The SVG's layout size, cached by the ResizeObserver below so a memo that
  // culls by viewport never reads clientWidth during render (B551 rework: that
  // read forced a layout on every wheel tick and made zooming stutter).
  const svgSizeRef = useRef({ w: 0, h: 0 })
  const zoomQuietRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Wheel deltas COALESCE into one rAF-batched transform update.
  //
  // A wheel fires well above 60Hz (free-spin wheels and Precision touchpads
  // burst far higher), and this handler used to call setTransform once per
  // EVENT — so a single flick asked for more re-renders, and more full-SVG
  // re-rasterizations, than there were frames to draw them in. That is the
  // choppiness: not one slow frame, but many frames' worth of work queued
  // against one frame's budget.
  //
  // Why zoom and not drag: dragging changes only translate, so the CTM SCALE
  // is constant and the rasterized subtree is reused. Zooming changes scale,
  // which re-rasterizes ~1057 node groups AND recomputes stroke geometry for
  // every `vectorEffect="non-scaling-stroke"` element (the node rects, the
  // arcs) because non-scaling stroke width is defined against the CTM. That
  // cost is inherent to the drawing; what we control is how OFTEN it is paid.
  // Coalescing pins it to at most once per frame.
  //
  // The accumulator multiplies the zoom factors and keeps the LATEST cursor
  // position as the anchor — the pointer moves negligibly inside one frame,
  // and anchoring to the last position is what makes the zoom still track
  // under the cursor.
  const wheelAccumRef = useRef<{ factor: number; mx: number; my: number } | null>(null)
  const wheelRafRef = useRef<number | null>(null)
  useEffect(() => () => {
    if (zoomQuietRef.current) clearTimeout(zoomQuietRef.current)
    if (wheelRafRef.current != null) cancelAnimationFrame(wheelRafRef.current)
  }, [])

  const setSvgRef = useCallback((el: SVGSVGElement | null) => {
    const prev = svgRef.current
    if (prev) {
      if ((prev as any).__wheelHandler) {
        prev.removeEventListener('wheel', (prev as any).__wheelHandler)
      }
      const prevRo = (prev as any).__resizeObserver as ResizeObserver | undefined
      if (prevRo) prevRo.disconnect()
    }
    svgRef.current = el
    if (!el) return
    const handler = (e: WheelEvent) => {
      e.preventDefault()
      // Measure the map's position once per burst, not per notch:
      // getBoundingClientRect is a forced layout whenever React has committed
      // since the last frame, which during a zoom is every frame (pitfall #203).
      // The map doesn't move on screen while the wheel turns.
      const rect = zoomRectRef.current ?? (zoomRectRef.current = el.getBoundingClientRect())
      const mx = e.clientX - rect.left
      const my = e.clientY - rect.top
      // Manual zoom disables follow-mode — same reasoning as drag. These are
      // idempotent: React bails out of a re-render when the value is
      // unchanged, so re-setting them per event during a burst is free after
      // the first one. Hover ends with the zoom (the card would otherwise sit
      // at a stale spot while rooms slide past under the cursor).
      setFollowPlayer(false)
      setZooming(true)
      if (!zoomingRef.current) { zoomingRef.current = true; setHoveredId(null); setTooltipPos(null) }
      if (zoomQuietRef.current) clearTimeout(zoomQuietRef.current)
      zoomQuietRef.current = setTimeout(() => {
        zoomingRef.current = false
        zoomRectRef.current = null
        setZooming(false)
      }, 180)

      // Fold this notch into the pending accumulator (see the ref decls).
      const step = e.deltaY < 0 ? 1.15 : 1 / 1.15
      const acc = wheelAccumRef.current
      wheelAccumRef.current = { factor: (acc ? acc.factor : 1) * step, mx, my }

      // One frame, one transform commit, however many notches arrived.
      if (wheelRafRef.current != null) return
      wheelRafRef.current = requestAnimationFrame(() => {
        wheelRafRef.current = null
        const a = wheelAccumRef.current
        wheelAccumRef.current = null
        if (!a) return
        setTransform(prevT => {
          // Clamp the RESULT, not the factor, so a burst that overshoots
          // MAX_SCALE still lands exactly on the limit instead of being
          // rejected — and so the anchor math below uses the scale actually
          // applied. Bail on a no-op (already at a limit) to avoid minting a
          // new transform object that would re-render for nothing.
          const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, prevT.scale * a.factor))
          if (newScale === prevT.scale) return prevT
          const worldX = (a.mx - prevT.x) / prevT.scale
          const worldY = (a.my - prevT.y) / prevT.scale
          return { scale: newScale, x: a.mx - worldX * newScale, y: a.my - worldY * newScale }
        })
      })
    }
    ;(el as any).__wheelHandler = handler
    el.addEventListener('wheel', handler, { passive: false })

    // ResizeObserver — recenters the camera when the map regains a layout box
    // (the inactive tab being shown again, or a real panel resize). Wired here,
    // on the element callback ref, because the SVG mounts after GenieMapView's
    // Genie-loading early-return — a mount-time `useEffect` would see a null
    // ref and never attach. A 0×0 callback is the tab being hidden; ignore it.
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        svgSizeRef.current = { w: el.clientWidth, h: el.clientHeight }
        if (frameLaterRef.current) { frameLaterRef.current = false; frameNowRef.current() }
        else recenterRef.current()
      }
    })
    ro.observe(el)
    ;(el as any).__resizeObserver = ro
  }, [])

  const onMouseDown = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    downAtRef.current = { x: e.clientX, y: e.clientY }
    dragRef.current = { ox: e.clientX, oy: e.clientY, tx: transform.x, ty: transform.y }
    setIsDragging(true)
    // Manual drag disables follow-mode so the camera doesn't snap back
    // to the player on the next walk. Re-enable via the ◆ button.
    setFollowPlayer(false)
  }, [transform])

  const onMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    // Capture by const to avoid a race between the null-check and the state
    // update: dragRef.current can be cleared by `endDrag` between the two
    // accesses if a mouseup races in.
    const d = dragRef.current
    if (!d) return
    const dx = e.clientX - d.ox
    const dy = e.clientY - d.oy
    setTransform(prev => ({ ...prev, x: d.tx + dx, y: d.ty + dy }))
  }, [])

  const endDrag = useCallback(() => {
    dragRef.current = null
    setIsDragging(false)
  }, [])

  // ── Click-to-walk ───────────────────────────────────────────────────────
  // The route goes to this character's walker (GenieWalkContext), which sends
  // one step per arrival. Without a walker (never, inside a GameWindow) the map
  // sends only the first step, so a click still moves you.
  const sendWalkPath = useCallback((commands: string[], label: string) => {
    if (commands.length === 0) return
    if (walkApi) walkApi.start(commands, label)
    else onSendCommand(commands[0])
  }, [walkApi, onSendCommand])

  // Left-click — pins the path to the clicked node (no walking). For stubs
  // (cross-zone markers), left-click instead switches the displayed zone
  // to the stub's target XML, since "pin a path" doesn't make sense across
  // zone boundaries. Clicking the same node toggles the pin off.
  //
  // Walking moved to right-click (see `onNodeContextMenu`) so users can
  // study a route before committing to it.
  const onNodeClick = useCallback((node: GenieNode) => {
    if (isStubNode(node)) {
      // Resolve the stub's `.xml` note to a loaded zone and switch.
      const stubXml = noteAliases(node.note).find(a => a.toLowerCase().endsWith('.xml'))
      const target  = stubXml ? sourceFileToZoneId.get(stubXml.toLowerCase()) : undefined
      if (!target) return
      const targetZone = zones.get(target)
      if (!targetZone) return
      // A marker that leads back to the map you're standing on: show where
      // you are, the same as opening your own map any other way.
      if (currentLocationRef.current?.zone.id === target) { setSelectedId(null); openZoneRef.current(target); return }

      // Find the reciprocal entry room — the target zone's stub
      // pointing back to OUR zone — so we can position the new view
      // sensibly without zooming out. Most map stubs are reciprocal
      // pairs: zone A's stub for B references B.xml, and zone B's
      // stub for A references A.xml. Match on filename.
      const sourceFile = activeZone?.sourceFile?.toLowerCase()
      const entryNode = sourceFile
        ? targetZone.nodes.find(n =>
            noteAliases(n.note).some(a => a.toLowerCase() === sourceFile)
          )
        : undefined

      const targetLevels = new Set(targetZone.nodes.map(n => n.z))
      const newLevel = entryNode?.z ?? (targetLevels.size > 0 ? Math.min(...targetLevels) : 0)

      // Suppress the fit/center effect's auto-fit-to-zone behavior —
      // we want to preserve the user's zoom across stub navigation,
      // not zoom out to encompass the whole new map. Pre-setting
      // `lastFitRef` to the new key makes the effect's key check bail
      // on the next render. Without this, the fit/center effect's
      // `playerHere = false` branch would fire `fitToView()` and
      // dramatically change scale on every cross-zone stub click.
      lastFitRef.current = `${target}:${newLevel}`

      // Center on the entry room at the CURRENT scale (preserves
      // user's zoom level). Fall back to leaving the camera where it
      // is if no reciprocal entry was found — the user can fit-to-view
      // manually with ⊡ if they need orientation.
      if (entryNode) {
        const svg = svgRef.current
        if (svg) {
          const w = svg.clientWidth, h = svg.clientHeight
          if (w && h) {
            setTransform(prev => ({
              ...prev,
              x: w / 2 - entryNode.x * prev.scale,
              y: h / 2 - entryNode.y * prev.scale,
            }))
          }
        }
      }

      setCurrentZoneId(target)
      setCurrentLevel(newLevel)
      setSelectedId(null)
      // Browsing a different zone implicitly leaves follow-mode —
      // the player isn't on the displayed map anymore. The ◆ button
      // re-enables follow AND yanks the displayed zone back to the
      // player's actual location.
      setFollowPlayer(false)
      return
    }
    // Regular node: toggle the pinned path. Same-node click clears. The
    // room's card stays open with the pin (read through a ref: this callback
    // is a dep of the room layer and must keep its identity, pitfall #106).
    nodeClickedRef.current = true
    const at = tooltipPosRef.current
    const panel = panelRef.current
    if (panel) {
      // Docked panel: the room is shown in the panel, which opens (on Room)
      // if it was closed; an open panel stays on the tab you were reading, so
      // clicking from room to room on Notes stays on Notes. Clicking the same
      // room again lets go of it, but only while the panel is open to show
      // that: with it closed, the click opens it on that room.
      const was = keptRef.current?.id === node.id && panel.open
      setKept(was ? null : { id: node.id, x: at?.x ?? 0, y: at?.y ?? 0 })
      if (!panel.open) { setPanelTab('room'); panel.setOpen(true) }
    } else setKept(k => (k?.id === node.id || !at ? null : { id: node.id, x: at.x, y: at.y }))
    setSelectedId(prev => prev === node.id ? null : node.id)
  }, [isStubNode, sourceFileToZoneId, zones, activeZone])

  // Right-click — walk to the clicked node. Mirrors the old left-click
  // walking behavior. Suppresses the browser context menu via preventDefault.
  // For stubs we walk TO the boundary room (the stub IS a real room in the
  // current zone). The displayed map does NOT auto-switch on walk
  // completion — see `currentLocation` auto-switch comment; the game can
  // block any walk step, so we let the room-title signal drive zone changes
  // and never race ahead of the player.
  //
  // PERF — this callback MUST keep a stable identity. It is a dep of the
  // `nodeRects` memo, so when it closed over `currentLocation` directly it got
  // a new identity on EVERY ROOM CHANGE, invalidating the memo and rebuilding
  // the entire node layer — ~1057 <g> groups in the biggest zone — on every
  // single step the player took. Measured with the real node count
  // (tmp-map-perf/react-bench): 8.4ms of React commit time per room change
  // versus 0.34ms when the memo holds. That is half a frame budget spent
  // re-creating markers whose geometry did not change, and it is exactly what
  // made the map feel sluggish during heavy movement.
  //
  // The fix is the latest-closure ref (pitfall #31): the handler's INPUTS live
  // in a ref that updates every render, so the handler itself never changes
  // identity. `nodeRects` now rebuilds only when the zone/level actually
  // changes (via `visibleNodes`), which is the only time the markers differ.
  // Do NOT put `currentLocation` (or anything else that ticks per room) back
  // into this dep array.
  const walkCtxRef = useRef({ activeZone, currentLocation, currentZoneId, sendWalkPath })
  useEffect(() => {
    walkCtxRef.current = { activeZone, currentLocation, currentZoneId, sendWalkPath }
  }, [activeZone, currentLocation, currentZoneId, sendWalkPath])

  // `#goto` typed in the command bar: this map plans it (it knows the zones and
  // where you are). Registered once; the planner reads the latest through a ref.
  const gotoCtxRef = useRef({ currentLocation, zones })
  useEffect(() => { gotoCtxRef.current = { currentLocation, zones } })
  const registerGoto = walkApi?.registerGoto
  useEffect(() => {
    if (!registerGoto) return
    return registerGoto(q => planGenieGoto(q, gotoCtxRef.current.currentLocation, gotoCtxRef.current.zones))
  }, [registerGoto])

  const onNodeContextMenu = useCallback((node: GenieNode, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    walkToNode(node)
  }, [])
  // The walk itself: right-click on a room, and the Room tab's Walk here
  // button and alias links. Reads its inputs from the ref, so its identity
  // (and the room layer's, pitfall #106) never changes.
  const walkToNode = useCallback((node: GenieNode) => {
    const { activeZone: zone, currentLocation: loc, currentZoneId: zoneId, sendWalkPath: walk } =
      walkCtxRef.current
    // Graph map: Lich walks it (`;go2`) when it knows the room, and a room it
    // doesn't know gets a route (go2 to the nearest room it does, then the
    // walker). That works from anywhere, so it is asked before the "are you on
    // this map" checks below. Whatever it starts stops a walk already under
    // way itself (the route runner does); stopping one HERE, after the call,
    // would stop a route whose first leg is a walk.
    if (zone && overlayRef.current?.walkTo?.(zone, node, loc)) return
    if (!loc) return
    if (loc.zone.id !== zoneId) return
    if (loc.node.id === node.id) return
    const path = bfsZonePath(zone!, loc.node.id, node.id)
    if (path.length === 0) return
    walk(path, node.name || `room ${node.id}`)
  }, [])

  // Hover handlers — pointer position relative to the canvas for the tooltip.
  // Skip work entirely while the user is panning. We can't rely on a
  // parent `pointer-events: none` toggle to suppress hover during drag
  // because the same toggle would break click dispatch (mousedown sets
  // isDragging before click fires, so the click target would shift off
  // the node). Gate at the React layer instead.
  const onNodeHoverEnter = useCallback((node: GenieNode, e: React.MouseEvent) => {
    // Skip hover work while panning OR travelling — during travel the map
    // scrolls under a stationary cursor, firing a storm of enter/leave events
    // (the `pointerout` cost in profiling); processing them just churns
    // re-renders for hover state the player isn't actually driving.
    if (dragRef.current || inMotionRef.current || zoomingRef.current) return
    const svg = svgRef.current
    if (!svg) return
    const rect = svg.getBoundingClientRect()
    setHoveredId(node.id)
    setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }, [])
  const onNodeHoverLeave = useCallback(() => {
    setHoveredId(null)
    setTooltipPos(null)
  }, [])

  // The kept card closes when you click its room again, on ✕, on Esc, on a
  // click on empty map, and when the map or floor on screen changes. It is NOT
  // tied to the pin: the pin clears itself the moment its room is where you
  // stand, so a card tied to it could never be kept for your own room, and it
  // closed as you arrived at a room you had walked to (Sekmeht: "I'd like my
  // own room to be able to be clicked too"). Esc is consumed, so it can't also
  // close the Maps window behind (pitfall #141); a card in a hidden tab has no
  // layout box and leaves Esc alone.
  useEffect(() => { setKept(null) }, [currentZoneId, currentLevel])
  const keptOpen = !!kept
  useEffect(() => {
    if (!keptOpen) return
    const onKey = (e: KeyboardEvent) => {
      // (A docked panel has no floating card: keptCardRef is empty, so Esc is
      // left for the Maps window.)
      if (e.key !== 'Escape' || e.defaultPrevented || !keptCardRef.current?.offsetParent) return
      e.preventDefault()
      setKept(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [keptOpen])
  // A click on the map that wasn't on a room and wasn't the end of a drag.
  const nodeClickedRef = useRef(false)
  const downAtRef = useRef<{ x: number; y: number } | null>(null)
  const onMapClick = useCallback((e: React.MouseEvent) => {
    if (nodeClickedRef.current) { nodeClickedRef.current = false; return }
    const d = downAtRef.current
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
    // With the docked panel the room stays selected until you click it again:
    // nothing is covering the map, so there is nothing to click away.
    if (!panelRef.current) setKept(null)
  }, [])

  // Room card placement. The card's height is only known once it has rendered,
  // so each is measured here, before paint, and moved to fit inside the map:
  // under the pointer when there is room, else above it, else as low as fits.
  // No deps on purpose (it must follow every render that could change a
  // card's content); it does nothing unless a card is on screen, and it writes
  // a style only when the answer changed.
  useLayoutEffect(() => {
    const canvasH = svgRef.current?.clientHeight
    if (!canvasH) return
    for (const el of [hoverCardRef.current, keptCardRef.current]) {
      if (!el) continue
      const y = Number(el.dataset.y), h = el.offsetHeight
      const below = y + 12, above = y - 12 - h
      const top = below + h <= canvasH - CARD_PAD ? below : above >= CARD_PAD ? above : Math.max(CARD_PAD, canvasH - CARD_PAD - h)
      const css = `${Math.round(top)}px`
      if (el.style.top !== css) el.style.top = css
    }
  })

  // Hovered node lookup for the tooltip body.
  const hoveredNode = useMemo(
    () => hoveredId != null ? visibleNodes.find(n => n.id === hoveredId) : undefined,
    [hoveredId, visibleNodes]
  )

  // ── Sorted zone list for the dropdown ──────────────────────────────────
  //
  // Genie zone ids are alphanumeric strings like "1", "1a", "10", "107a", etc.
  // Plain lexicographic sort puts "10" before "1a" before "2" — readable as a
  // string but unhelpful for navigation, since subzones get separated from
  // their parent number. Natural sort compares digit-runs numerically and
  // letter-runs alphabetically, so the order becomes:
  //
  //   1, 1a, 1j, 1l, 1m, 2, 2a, 2d, 4, 4a, 10, 11, 12a, 13, 14b, 14c, 14d,
  //   30, 30a, 30b, 31, 31a, ... 105, 106, 107, 107a, 108, ... 150
  //
  // — subzones cluster with their parent number, big numbers come last.
  const sortedZones = useMemo(() => {
    const parts = (s: string) => s.match(/(\d+)|(\D+)/g) ?? []
    const natCmp = (a: string, b: string): number => {
      const ap = parts(a), bp = parts(b)
      const n = Math.min(ap.length, bp.length)
      for (let i = 0; i < n; i++) {
        const x = ap[i], y = bp[i]
        const xn = /^\d/.test(x), yn = /^\d/.test(y)
        if (xn && yn) {
          const d = parseInt(x, 10) - parseInt(y, 10)
          if (d !== 0) return d
        } else if (!xn && !yn) {
          const d = x.localeCompare(y)
          if (d !== 0) return d
        } else {
          return xn ? -1 : 1
        }
      }
      return ap.length - bp.length
    }
    return [...zones.values()].sort((a, b) => natCmp(a.id, b.id))
  }, [zones])

  // ── Memoized SVG layers ────────────────────────────────────────────────
  //
  // The expensive parts of the canvas (arcs and node rects) depend only on
  // the current zone + level + which node is current/selected — NOT on the
  // pan/zoom transform. Without memoization, every drag move recomputed and
  // re-rendered all ~6,000 SVG elements for a large zone like Crossing,
  // crashing Electron's renderer.
  //
  // IMPORTANT: every useMemo / useCallback / useEffect must live BEFORE the
  // early-return guards below, or the hook count changes between renders and
  // React throws error #310 ("Rendered more hooks than during the previous
  // render"). This file's hook order is load-bearing — please keep new hooks
  // above the Render section (which had early returns until v1.2.0).
  //
  // `vectorEffect="non-scaling-stroke"` tells SVG to keep stroke widths
  // constant in screen space regardless of the parent transform's scale,
  // so we don't need React to dynamically adjust them per zoom level.
  // Free-floating map labels — "Temple of Light", "Stormwill Tower", "Dira
  // Buyer", "Doors", "Barber", etc. Genie XML provides these per-zone with
  // their own position.
  //
  // Anchoring convention: both Genie (.NET `DrawString`) and Frostbite (Qt
  // `QGraphicsTextItem.setPos`) place the TOP OF THE TEXT BOUNDING BOX at
  // the XML position. That bbox top includes a small ascender margin above
  // the cap height of capital letters. SVG's `text-before-edge` baseline
  // matches this exactly — the "before-edge" of the em box (its top,
  // including ascender space) sits at y.
  //
  // Earlier we tried `hanging` baseline, which aligns the TOP OF CAPITALS
  // at y instead. That rendered every label ~2–3px higher than Genie/
  // Frostbite show it, causing visible overlap with nodes positioned just
  // above the label. `text-before-edge` is the closest 1:1 with the
  // reference clients.
  const labelTexts = useMemo(() => (
    visibleLabels.map((l, i) => (
      <text
        key={`label-${i}-${l.x}-${l.y}`}
        x={l.x + LABEL_X_NUDGE}
        y={l.y + LABEL_Y_NUDGE}
        fontStyle="italic"
        fill="var(--map-text-muted, #aaa)"
        textAnchor="start"
        dominantBaseline="text-before-edge"
        // Pull font-size from the panel-font chain (pitfall #58): the
        // per-panel A+/A− override (`--panel-font-size`, set on the
        // panel-frame-body wrapper and inherited into this SVG) falls back
        // to the global game font (`--game-font-size`, set by settings.ts).
        // Skipping the panel var was the bug behind "A+/A− does nothing on
        // Genie Maps while the global setting works" (Sekmeht, v0.14.7).
        // Then scale to 80%: Genie's XML positions labels assuming a
        // specific text width — at scales much below 80% the visibly
        // narrower labels appear left-shifted relative to their target
        // clusters (because the same top-left anchor gives the smaller
        // text less rightward extent). 0.8 stays close to Genie's
        // calibrated width while still being a touch smaller than game
        // text. Falls back to 12px when both vars are unset (× 0.8 = ~9.6px).
        style={{ userSelect: 'none', fontSize: 'calc(var(--panel-font-size, var(--game-font-size, 12px)) * 0.8)' }}
        pointerEvents="none"
      >
        {l.text}
      </text>
    ))
  ), [visibleLabels])

  // Arcs collapsed into one combined `<path>` PER CATEGORY (cardinal /
  // climb / go) — three elements total instead of one `<line>` per arc.
  // A dense zone (Crossing, Shard) has thousands of arcs, and Chromium's
  // compositor was spending ~50% of frame time on Layerize keeping each
  // line as its own paint-tracked element. Multiple `M x,y L x,y` segments
  // in a single path are drawn as one shape; same visual output, ~1000×
  // fewer composited elements. Genie's own renderer takes the same
  // approach (one Graphics.DrawLine call per arc, but a single GDI draw
  // batch for the frame).
  //
  // Rendered in TWO passes — see the JSX below — to solve the "arc
  // disappears into a dense cluster" legibility problem:
  //   - Under-pass: full opacity, drawn beneath nodeRects. Looks
  //     unchanged outside clusters; gets hidden by rect fills inside
  //     them.
  //   - Over-pass: faint opacity, drawn ON TOP of nodeRects. Inside a
  //     cluster the line shows as a dim trace across rect fills so you
  //     can see exactly which room a line lands on. Outside clusters
  //     this pass adds a barely-visible second stroke (negligible).
  // Building the path data once and rendering twice keeps the memo
  // cheap; the over-pass uses a distinct key prefix to avoid React key
  // collisions with the under-pass.
  const arcSegs = useMemo(() => {
    const segs: Record<ArcCategory, string[]> = { cardinal: [], climb: [], go: [] }
    for (const node of visibleNodes) {
      for (const arc of node.arcs) {
        // Hidden arcs: walkable but not drawn — see top-of-file comment.
        if (arc.hidden) continue
        const dest = visibleById.get(arc.destination)
        if (!dest) continue
        segs[classifyArc(arc.exit)].push(`M${node.x},${node.y}L${dest.x},${dest.y}`)
      }
    }
    return segs
  }, [visibleNodes, visibleById])

  // PERF: the SEGMENTS are memoized above, but the `.join('')` that turns them
  // into path `d` strings is the expensive half — a big zone has ~2,400
  // segments, so each pass allocates ~40KB of string. Running it inline meant
  // six large joins (3 categories x 2 passes) on EVERY render: every mousemove
  // of a drag, every room change, every parent re-render. Measured at ~0.15ms
  // and ~78KB of garbage per render for nothing — the `d` values only change
  // when `arcSegs` does. Memoizing on `[arcSegs]` makes both passes free
  // between zone/level changes, and hands React the same element references so
  // it can skip the subtree entirely.
  const { under: arcPathsUnder, over: arcPathsOver } = useMemo(() => {
    const build = (opacity: number, keyPrefix: string) => (
      (Object.keys(arcSegs) as ArcCategory[]).map(cat => {
        const d = arcSegs[cat].join('')
        if (!d) return null
        return (
          <path
            key={`${keyPrefix}-${cat}`}
            d={d}
            stroke={ARC_COLOR_VAR[cat]}
            strokeWidth={1}
            fill="none"
            opacity={opacity}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )
      })
    )
    return { under: build(0.7, 'arcs-under'), over: build(0.35, 'arcs-over') }
  }, [arcSegs])

  const currentNodeId = currentLocation?.zone.id === currentZoneId
    ? currentLocation?.node.id
    : undefined

  // Which COLOR_LEGEND entries actually appear on this floor. The legend
  // shows only colors that are present so unused entries don't clutter it.
  const zoneColors = useMemo(() => {
    const used = new Set<string>()
    for (const n of visibleNodes) {
      if (n.color && COLOR_LEGEND[n.color]) used.add(n.color)
    }
    return [...used]
  }, [visibleNodes])

  // Which arc categories appear on this floor — drives the arc-legend section.
  const arcCategories = useMemo(() => {
    const used = new Set<ArcCategory>()
    for (const n of visibleNodes) {
      for (const a of n.arcs) {
        if (a.hidden) continue
        if (!visibleById.has(a.destination)) continue
        used.add(classifyArc(a.exit))
      }
    }
    return [...used]
  }, [visibleNodes, visibleById])

  // Stub-mark category — shown in legend only when there's at least one
  // cross-zone stub node visible on the current floor.
  const hasStubs = useMemo(
    () => visibleNodes.some(isStubNode),
    [visibleNodes, isStubNode]
  )

  // Whether the animated per-category effects render at all. False while
  // panning, travelling, or with map animations off — when false the effects
  // are not mounted (no DOM, no compositor layers, no Layerize/Paint/Recalc
  // Style). They re-mount once the player has been still for MOTION_QUIET_MS.
  const showEffects = mapAnimations && !isDragging && !inMotion && !zooming

  // The node set the animated effects iterate. When effects are off it's the
  // stable EMPTY_NODES ref, so the effect memos below skip recomputation
  // entirely during travel. When on, it's the rooms inside the current
  // viewport — what actually animates tracks the current pan + zoom, so a
  // zoomed-in view animates only the handful of rooms on screen and panning
  // moves the live region with the eye. EFFECT_CAP is a backstop for
  // zoomed-way-out views (keeps the count bounded regardless of zone density).
  //
  // svgRef dimensions are read imperatively (not a dep) — `transform` already
  // changes on every camera move and on the resize-driven re-fit, so the memo
  // re-runs whenever the viewport could have changed.
  const nearbyNodes = useMemo<GenieNode[]>(() => {
    if (!showEffects || visibleNodes.length === 0) return EMPTY_NODES
    const svg = svgRef.current
    const W = svg?.clientWidth ?? 0
    const H = svg?.clientHeight ?? 0
    if (W <= 0 || H <= 0) {
      // SVG not laid out yet — fall back to a plain cap.
      return visibleNodes.length <= EFFECT_CAP ? visibleNodes : visibleNodes.slice(0, EFFECT_CAP)
    }
    const { x: tx, y: ty, scale } = transform
    const M = 48   // screen-px margin so effects just off-edge still count
    const inView = visibleNodes.filter(n => {
      const sx = n.x * scale + tx
      const sy = n.y * scale + ty
      return sx >= -M && sx <= W + M && sy >= -M && sy <= H + M
    })
    if (inView.length <= EFFECT_CAP) return inView
    // Zoomed far out — keep the EFFECT_CAP nearest the viewport centre.
    const cx = (W / 2 - tx) / scale
    const cy = (H / 2 - ty) / scale
    return inView
      .sort((p, q) =>
        ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2))
      .slice(0, EFFECT_CAP)
  }, [showEffects, visibleNodes, transform])

  // Aura layer — soft translucent square behind every COLOR_LEGEND-tagged
  // room. One element per colored node, rendered BEFORE arcs so arc lines
  // paint over auras (auras shouldn't compete visually with structural
  // map information).
  //
  // Sizing: 1.125× the rect (1px overhang per side). Tight enough that
  // adjacent rooms touching at 0-gap don't produce wide overlap blooms.
  //
  // Per-color modifiers (applied as className):
  //   - AURA_FIRE_COLORS: irregular flicker (Interesting Room) +
  //     larger aura size (see auraScale below) for diffuse firelight
  //   - AURA_INTENSIFIED_COLORS: stronger static opacity, no animation
  //     (Guildleader, Housing)
  // Default opacity is 0.15; intensified gets 0.28.
  const auras = useMemo(() => (
    visibleNodes
      .filter(n => n.color && COLOR_LEGEND[n.color])
      .map(n => {
        const intensified = AURA_INTENSIFIED_COLORS.has(n.color!)
        const fire        = AURA_FIRE_COLORS.has(n.color!)
        // B551: this layer is now STATIC for every room, fire included — it is
        // the colour map, so it stays zone-wide. The fire FLICKER is drawn by
        // `fireAuras` below over `nearbyNodes` only: this layer used to put
        // an infinite keyframe on every lime room in the zone (56 in the
        // Crossing), with no cap and no viewport cull, which with the healer
        // beats was most of an idle renderer at 35–45% of a core. When the
        // flicker is unmounted (motion, animations off) a fire room shows this
        // resting halo at 0.15 rather than a frozen mid-keyframe frame.
        const cls = undefined
        const opacityAttr = intensified ? 0.28 : 0.15
        // Fire auras (Lime) get a slightly larger halo so the flicker
        // has more area to "glow" through — without bumping size the
        // irregular opacity changes read as a tiny pulse instead of a
        // diffuse firelight. Every other category stays at 1.125× to
        // avoid blooming into adjacent rooms.
        const auraScale = fire ? 1.3 : 1.125
        const auraSize = NODE_SIZE * auraScale
        const auraOffset = auraSize / 2
        return (
          <rect
            key={`aura-${n.id}`}
            className={cls}
            x={n.x - auraOffset}
            y={n.y - auraOffset}
            width={auraSize}
            height={auraSize}
            fill={n.color}
            opacity={opacityAttr}
            rx={2}
            ry={2}
            pointerEvents="none"
          />
        )
      })
  ), [visibleNodes])

  // Fire flicker (B551) — the animated halo for lime rooms, drawn only for the
  // EFFECT_CAP fire rooms nearest the viewport centre among those on screen
  // (56 in the Crossing used to animate zone-wide). Deliberately NOT the
  // `nearbyNodes` set and NOT gated on `showEffects`: those unmount during a
  // zoom or a move, and a flicker that vanished to its halo and restarted from
  // keyframe 0 afterwards read as glitchy (Sekmeht). These stay mounted while
  // the camera moves and the pan-dragging class PAUSES them in place, exactly
  // as the zone-wide version behaved; only the set changes as rooms enter and
  // leave the view. The viewport comes from `svgSizeRef` (ResizeObserver), so
  // this recomputes on every `transform` change without a layout read. Same
  // geometry as the static halo it sits on, 1.3× so the flicker reads as
  // firelight. No `opacity` attribute: the keyframe owns it.
  const fireAuras = useMemo(() => {
    // Animations off: the static halo alone, or a frozen flicker doubles it (B606).
    if (!mapAnimations) return null
    const fire = visibleNodes.filter(n => n.color && AURA_FIRE_COLORS.has(n.color))
    if (fire.length === 0) return null
    const { w: W, h: H } = svgSizeRef.current
    const { x: tx, y: ty, scale } = transform
    let picked: GenieNode[]
    if (W <= 0 || H <= 0) {
      picked = fire.length <= EFFECT_CAP ? fire : fire.slice(0, EFFECT_CAP)
    } else {
      const M = 48
      const inView = fire.filter(n => {
        const sx = n.x * scale + tx, sy = n.y * scale + ty
        return sx >= -M && sx <= W + M && sy >= -M && sy <= H + M
      })
      if (inView.length <= EFFECT_CAP) picked = inView
      else {
        const cx = (W / 2 - tx) / scale, cy = (H / 2 - ty) / scale
        picked = inView
          .sort((p, q) => ((p.x - cx) ** 2 + (p.y - cy) ** 2) - ((q.x - cx) ** 2 + (q.y - cy) ** 2))
          .slice(0, EFFECT_CAP)
      }
    }
    return picked.map(n => {
        const auraSize = NODE_SIZE * 1.3
        const auraOffset = auraSize / 2
        return (
          <rect
            key={`fire-${n.id}`}
            className="genie-aura-fire"
            x={n.x - auraOffset}
            y={n.y - auraOffset}
            width={auraSize}
            height={auraSize}
            fill={n.color}
            rx={2}
            ry={2}
            pointerEvents="none"
          />
        )
      })
  }, [visibleNodes, transform, mapAnimations])

  // Sparkle motes for the "magical 4" — Transport, Shrine, Favor Altar,
  // Stat Training. Each color picks a motion motif from MOTE_EFFECTS:
  //
  //   vortex     — 3 motes orbiting the rect (Transport)
  //   drift      — 4 motes drifting outward NSEW (Shrine)
  //   rise-slow  — 3 motes rising slowly (Favor Altar)
  //   rise-fast  — 3 motes rising quickly (Stat Training)
  //
  // All effects share the same per-mote size (r=0.7) and the room's
  // own color as the fill, so the four motifs feel like a family — they
  // differ in motion, not in look.
  const sparkles = useMemo(() => {
    const out: React.ReactNode[] = []
    for (const n of nearbyNodes) {
      if (!n.color) continue
      const effect = MOTE_EFFECTS[n.color]
      if (!effect) continue
      // Contrast-aware mote color — see getMoteContrastColor() above.
      // Light backgrounds (periwinkle, yellow) get dark-tinted motes;
      // dark backgrounds (fuchsia, purple) get pale-tinted motes.
      // Always pulling toward white left motes invisible on the light-
      // background categories.
      const litColor = getMoteContrastColor(n.color)
      if (effect === 'rise-slow' || effect === 'rise-fast') {
        const cls = effect === 'rise-slow' ? 'genie-mote-rise-slow' : 'genie-mote-rise-fast'
        const duration = effect === 'rise-slow' ? 3.2 : 1.6
        // Three motes with staggered delays so one is always visible.
        out.push(
          <circle key={`spk-${n.id}-0`} className={cls}
            cx={n.x - 2.5} cy={n.y + 1} r={0.7}
            style={{ fill: litColor }} pointerEvents="none" />,
          <circle key={`spk-${n.id}-1`} className={cls}
            cx={n.x} cy={n.y + 2} r={0.7}
            style={{ fill: litColor, animationDelay: `${duration / 3}s` }}
            pointerEvents="none" />,
          <circle key={`spk-${n.id}-2`} className={cls}
            cx={n.x + 2.5} cy={n.y + 1} r={0.7}
            style={{ fill: litColor, animationDelay: `${(duration * 2) / 3}s` }}
            pointerEvents="none" />,
        )
      } else if (effect === 'drift') {
        // Four motes drift outward NSEW; per-direction keyframes handle
        // the actual translate, and animation-delay (set in CSS class)
        // spaces them out so the four-way drift reads as a continuous
        // outward emanation.
        out.push(
          <circle key={`spk-${n.id}-N`} className="genie-mote-drift-n"
            cx={n.x} cy={n.y - 0.5} r={0.7}
            style={{ fill: litColor }} pointerEvents="none" />,
          <circle key={`spk-${n.id}-S`} className="genie-mote-drift-s"
            cx={n.x} cy={n.y + 0.5} r={0.7}
            style={{ fill: litColor }} pointerEvents="none" />,
          <circle key={`spk-${n.id}-E`} className="genie-mote-drift-e"
            cx={n.x + 0.5} cy={n.y} r={0.7}
            style={{ fill: litColor }} pointerEvents="none" />,
          <circle key={`spk-${n.id}-W`} className="genie-mote-drift-w"
            cx={n.x - 0.5} cy={n.y} r={0.7}
            style={{ fill: litColor }} pointerEvents="none" />,
        )
      } else if (effect === 'vortex') {
        // Three motes orbiting the node center, positioned at 120°
        // intervals. Each circle gets its own absolute `transformOrigin`
        // pointing at the node center; the CSS rotation animation
        // pivots each mote around that exact point. The earlier `<g>`
        // wrapper used `transform-box: fill-box; transform-origin:
        // center`, which pivots the bounding-box center — for 3 points
        // at 120° spacing the bbox is asymmetric (x range -2.2 to +3.7)
        // so the orbit center landed ~0.75px right of the actual node.
        // Per-mote inline origin fixes that cleanly.
        const origin = `${n.x}px ${n.y}px`
        out.push(
          <circle key={`spk-${n.id}-v0`} className="genie-mote-vortex"
            cx={n.x + 3}    cy={n.y}       r={0.7}
            style={{ fill: litColor, transformOrigin: origin }}
            opacity={0.85} pointerEvents="none" />,
          <circle key={`spk-${n.id}-v1`} className="genie-mote-vortex"
            cx={n.x - 1.5}  cy={n.y + 2.6} r={0.7}
            style={{ fill: litColor, transformOrigin: origin }}
            opacity={0.85} pointerEvents="none" />,
          <circle key={`spk-${n.id}-v2`} className="genie-mote-vortex"
            cx={n.x - 1.5}  cy={n.y - 2.6} r={0.7}
            style={{ fill: litColor, transformOrigin: origin }}
            opacity={0.85} pointerEvents="none" />,
        )
      }
    }
    return out
  }, [nearbyNodes])

  // Caution ring — Obstacle (amber). Stroke around the rect with slow
  // on/off opacity blink, like a warning beacon. Same structure as the
  // healer heartbeat ring, different rhythm (square wave instead of
  // ECG double-beat).
  const cautionRings = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && CAUTION_COLORS.has(n.color))
      .map(n => (
        <rect
          key={`caution-${n.id}`}
          className="genie-caution"
          x={n.x - NODE_RADIUS - 1}
          y={n.y - NODE_RADIUS - 1}
          width={NODE_SIZE + 2}
          height={NODE_SIZE + 2}
          fill="none"
          stroke={n.color}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))
  ), [nearbyNodes])

  // Implode — Depart (eggplant). Two staggered rings start large and
  // shrink inward while fading. Opposite direction from water ripples,
  // so the room's energy reads as "collapsing inward" — somber finality
  // appropriate for a Depart Room.
  const implodes = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && IMPLODE_COLORS.has(n.color))
      .flatMap(n => [
        <circle
          key={`imp-${n.id}-0`}
          className="genie-implode"
          cx={n.x} cy={n.y} r={5}
          fill="none"
          stroke="#a878a8"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />,
        <circle
          key={`imp-${n.id}-1`}
          className="genie-implode genie-implode--d1"
          cx={n.x} cy={n.y} r={5}
          fill="none"
          stroke="#a878a8"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />,
      ])
  ), [nearbyNodes])

  // XP rise — Guildleader (orange). Two small gold particles rise
  // from the bottom edge of the rect upward past the top, fading at
  // both ends. Visual metaphor for "leveling up here" — universal
  // video-game shorthand for XP gain. Two particles with staggered
  // delays so the column always has something rising. Center column
  // (cx = n.x) rather than offset, so it reads as a single intentional
  // stream. Start cy = n.y + 4 (rect bottom edge) matches the leaf/
  // dirt fall starting position — particles emerge from a rect edge
  // rather than from inside the rect, consistent visual language for
  // every "particles per room" effect.
  const xpRises = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && XP_RISE_COLORS.has(n.color))
      .flatMap(n => [
        <circle
          key={`xp-${n.id}-0`}
          className="genie-xp-rise"
          cx={n.x} cy={n.y + 4} r={0.7}
          fill="#ffd060"
          pointerEvents="none"
        />,
        <circle
          key={`xp-${n.id}-1`}
          className="genie-xp-rise genie-xp-rise--d1"
          cx={n.x} cy={n.y + 4} r={0.7}
          fill="#ffd060"
          pointerEvents="none"
        />,
      ])
  ), [nearbyNodes])

  // Leaf fall — Lumberjacking (green). Three small green dots start
  // at the bottom edge of the rect and drift downward past it,
  // fading out as they fall. Slight horizontal wobble in the CSS
  // keyframe so each leaf reads as wafting rather than dropping
  // straight down. Staggered delays keep the column populated.
  // Particle colors vary slightly across the three to suggest
  // mixed foliage.
  const leafFalls = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && LEAF_FALL_COLORS.has(n.color))
      .flatMap(n => [
        <circle key={`leaf-${n.id}-0`} className="genie-leaf-fall"
          cx={n.x - 1.5} cy={n.y + 4} r={0.6}
          fill="#5a9028" pointerEvents="none" />,
        <circle key={`leaf-${n.id}-1`} className="genie-leaf-fall genie-leaf-fall--d1"
          cx={n.x + 0.5} cy={n.y + 4} r={0.6}
          fill="#3a7018" pointerEvents="none" />,
        <circle key={`leaf-${n.id}-2`} className="genie-leaf-fall genie-leaf-fall--d2"
          cx={n.x + 2} cy={n.y + 4} r={0.55}
          fill="#4a8020" pointerEvents="none" />,
      ])
  ), [nearbyNodes])

  // Dirt fall — Mining (sienna) + Ranger Trailhead (sand). Brown
  // particles fall straight down (no wobble — dirt has weight) at a
  // faster rate than leaves. Particle color varies by room: dark
  // brown for Mining (broken stone / ore), lighter tan for Trailhead
  // (trail dust). Three staggered particles per node.
  const dirtFalls = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && DIRT_FALL_COLORS.has(n.color))
      .flatMap(n => {
        const c = dirtParticleColor(n.color!)
        return [
          <circle key={`dirt-${n.id}-0`} className="genie-dirt-fall"
            cx={n.x - 1.5} cy={n.y + 4} r={0.45}
            fill={c} pointerEvents="none" />,
          <circle key={`dirt-${n.id}-1`} className="genie-dirt-fall genie-dirt-fall--d1"
            cx={n.x + 0.5} cy={n.y + 4} r={0.5}
            fill={c} pointerEvents="none" />,
          <circle key={`dirt-${n.id}-2`} className="genie-dirt-fall genie-dirt-fall--d2"
            cx={n.x + 1.8} cy={n.y + 4} r={0.4}
            fill={c} pointerEvents="none" />,
        ]
      })
  ), [nearbyNodes])

  // Heartbeat ring for Auto-Healer (mint). A single rect wrapping the
  // node, fill=none with an animated-opacity stroke in the room's mint
  // color. The CSS keyframe (genie-heartbeat) follows an ECG-style
  // double-beat rhythm — two close peaks then a longer rest. Sits just
  // outside the node's own 1px border so the heartbeat reads as a
  // pulse-ring rather than a fill change.
  //
  // PRIORITY effect: healers iterate the full `visibleNodes` (not the
  // viewport-culled `nearbyNodes`) and render outside the `showEffects` gate,
  // so a healer pulses everywhere in the zone and keeps pulsing during travel.
  // Healers are rare (a handful per zone) so always-on is cheap, and finding
  // one fast matters. Still respects the `mapAnimations` master switch.
  // (B551 briefly culled these by viewport with a `transform` dep; reverted —
  // the cull read clientWidth per wheel tick and the handful was never the cost.)
  const heartbeats = useMemo(() => (
    visibleNodes
      .filter(n => n.color && HEARTBEAT_COLORS.has(n.color))
      .map(n => (
        <rect
          key={`heartbeat-${n.id}`}
          className="genie-heartbeat"
          x={n.x - NODE_RADIUS - 1}
          y={n.y - NODE_RADIUS - 1}
          width={NODE_SIZE + 2}
          height={NODE_SIZE + 2}
          fill="none"
          stroke={n.color}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))
  ), [visibleNodes])

  // Coin glint for Shop (red). A gold dash slides around the rect's
  // perimeter via stroke-dasharray + dashoffset animation. With
  // dasharray=[4, 28] (perimeter = 4×NODE_SIZE = 32), exactly one
  // short bright segment is visible at any time; the keyframe shifts
  // it through the full perimeter on a slow loop. Reads as light
  // catching gold — commerce signal that contrasts with the rect's
  // red fill instead of competing with it.
  const coinGlints = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && COIN_GLINT_COLORS.has(n.color))
      .map(n => (
        <rect
          key={`glint-${n.id}`}
          className="genie-coin-glint"
          x={n.x - NODE_RADIUS}
          y={n.y - NODE_RADIUS}
          width={NODE_SIZE}
          height={NODE_SIZE}
          fill="none"
          stroke="#FFD060"
          strokeWidth={1.5}
          strokeDasharray="4 28"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))
  ), [nearbyNodes])

  // Water ripples — Water (blue) rooms. Three concentric circles
  // centered on the node, each scaled outward by CSS `transform: scale`
  // while fading. Staggered delays (0 / 0.7s / 1.4s over a 2.1s cycle)
  // produce a continuous wave of expanding rings.
  //
  // The stroke uses a LIGHT cyan (#a0d8ff), NOT the room's own #0000FF —
  // the rect's fill is full blue, so a same-color stroke would be
  // invisible inside the rect (where the ripple starts). Light cyan
  // reads against both the blue rect and the dark map background as
  // the ring grows past the rect edge.
  const ripples = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && RIPPLE_COLORS.has(n.color))
      .flatMap(n => [
        <circle
          key={`rip-${n.id}-0`}
          className="genie-ripple"
          cx={n.x} cy={n.y} r={5}
          fill="none"
          stroke="#a0d8ff"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />,
        <circle
          key={`rip-${n.id}-1`}
          className="genie-ripple genie-ripple--d1"
          cx={n.x} cy={n.y} r={5}
          fill="none"
          stroke="#a0d8ff"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />,
        <circle
          key={`rip-${n.id}-2`}
          className="genie-ripple genie-ripple--d2"
          cx={n.x} cy={n.y} r={5}
          fill="none"
          stroke="#a0d8ff"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />,
      ])
  ), [nearbyNodes])

  // Bubbles — Underwater (navy) rooms. Two small circles per node start
  // near the bottom of the rect, rise upward past the top edge, and pop
  // out of existence with a brief scale-up at the end. Cyan-white fill
  // (#a0d8ff) at low opacity so the bubble reads against the dark navy
  // fill of the room. Distinct from sparkles (slower, smaller, different
  // motion endpoint with the "pop") so underwater feels like a different
  // category from the magical 4.
  const bubbles = useMemo(() => (
    nearbyNodes
      .filter(n => n.color && BUBBLE_COLORS.has(n.color))
      .flatMap(n => [
        <circle
          key={`bub-${n.id}-0`}
          className="genie-bubble"
          cx={n.x - 1.8} cy={n.y + 3} r={1.8}
          fill="#ffffff"
          pointerEvents="none"
        />,
        <circle
          key={`bub-${n.id}-1`}
          className="genie-bubble genie-bubble--d1"
          cx={n.x + 1.8} cy={n.y + 3} r={1.8}
          fill="#ffffff"
          pointerEvents="none"
        />,
      ])
  ), [nearbyNodes])

  // Static-per-zone node rectangles. Critically: this memo's dep array
  // does NOT include `currentNodeId` or `selectedId`. Those used to
  // change the rect's stroke / draw a halo circle inline, which forced
  // the entire array (hundreds-thousands of <g> elements) to rebuild
  // every walk step. On rapid walks that produced the visible
  // stutter/tearing. Both highlights now render as separate single
  // elements layered on top (currentIndicator / selectedIndicator
  // below), so walking only re-renders one circle.
  const nodeRects = useMemo(() => (
    visibleNodes.map(node => {
      const stub = isStubNode(node)
      const fill = node.color ?? (stub ? 'var(--map-bg, #1a1a1a)' : 'var(--map-node-fill, #ccc)')
      // Node rectangles are CENTERED on the XML position. Genie computes
      // its draw origin as `ConvertPoint(n.Position, 4 * m_Scale)` which
      // subtracts the offset (MapForm.cs:187–193), then draws an 8×8 rect
      // from there. Net effect: rect top-left at `(pos − 4, pos − 4)`,
      // rect center at `(pos.x, pos.y)`. The Genie maps team places labels
      // assuming this center anchoring; using top-left here shifts every
      // node down-right by 4px and visibly misaligns clusters.
      return (
        <g
          key={`node-${node.id}`}
          onClick={() => onNodeClick(node)}
          onContextMenu={e => onNodeContextMenu(node, e)}
          onMouseEnter={e => onNodeHoverEnter(node, e)}
          onMouseLeave={onNodeHoverLeave}
          style={{ cursor: 'pointer' }}
        >
          <rect
            x={node.x - NODE_RADIUS}
            y={node.y - NODE_RADIUS}
            width={NODE_SIZE}
            height={NODE_SIZE}
            fill={fill}
            stroke={stub ? 'var(--map-arc-special, #ffb74d)' : 'var(--map-node-stroke, #444)'}
            strokeWidth={1}
            strokeDasharray={stub ? '2 1.5' : undefined}
            vectorEffect="non-scaling-stroke"
          />
          {stub && (
            // Cross-zone marker glyph — same ↗ shown in the legend.
            // Centered on the rect; small but readable at default zoom
            // and grows with the user's font-size setting. Drawn as a
            // child of the node `<g>` so hit-testing for hover/click
            // still works through the glyph (text inherits the parent's
            // cursor: pointer style).
            <text
              x={node.x}
              y={node.y}
              fontSize={NODE_SIZE + 2}
              fontWeight="bold"
              fill="var(--map-arc-special, #ffb74d)"
              textAnchor="middle"
              dominantBaseline="central"
              pointerEvents="none"
              style={{ userSelect: 'none' }}
            >↗</text>
          )}
          {!stub && node.color && TOOL_OF_COLOR[node.color] && (
            // Tool icon — pickaxe for Mining, axe for Lumberjacking.
            // About half the stub glyph's size so the tool reads as a
            // small inset marker, not a dominant category banner like
            // the cross-zone arrow. White so it reads on both the sienna
            // and green room colours (baked, like the room colours).
            // Stubs preempt this slot so a cross-zone exit in a mining
            // cluster shows ↗, not the pickaxe. Shapes, not text: see
            // TOOL_PATHS.
            <ToolIcon kind={TOOL_OF_COLOR[node.color]} x={node.x} y={node.y} color="#ffffff" />
          )}
        </g>
      )
    })
  ), [visibleNodes, isStubNode, onNodeClick, onNodeContextMenu, onNodeHoverEnter, onNodeHoverLeave])

  // ── Graph map layers (v1.1.0) ───────────────────────────────────────────
  // Drawn only for the zone they were built for, each as its own memo ABOVE
  // or below the node layer, never inside it. None takes pointer events, so
  // hover, pin and walk still land on the room underneath. Nothing here
  // animates. With no overlay all three are null.
  const ov = overlay && overlay.zoneId === currentZoneId ? overlay : undefined
  const ovLinks = ov?.links, ovTints = ov?.tints, ovBeyond = ov?.beyond, ovFade = !!ov?.fade, ovUnknown = ov?.unknown
  // The floor's painting: ONE <image>, its own memo, so a room change or a
  // hover never rebuilds it. It never takes pointer events and never animates.
  // Its own zone and floor only: the host clears a picture one render after
  // the zone changes, and two ground floors share a level.
  const ovPicture = ov?.picture && ov.picture.zoneId === currentZoneId && ov.picture.level === currentLevel ? ov.picture : null
  const graphPicture = useMemo(() => ovPicture && (
    <image href={ovPicture.href} x={ovPicture.x} y={ovPicture.y} width={ovPicture.w} height={ovPicture.h}
      preserveAspectRatio="none" pointerEvents="none" />
  ), [ovPicture])
  // Rooms over a painting (Damiza's rule, from the Da'Maps view of v1.1.2): a
  // grey square can sink into grey stone, so every room gets a dark rim under
  // it and a pale edge on top. It reads on light pavement and dark roofs
  // alike, on the picture as painted and on its brightened light-theme copy,
  // and nothing changes on a floor with no picture. Three <path>s for the
  // whole floor, beside the room layer, so `nodeRects` is not rebuilt when a
  // picture arrives (pitfall #106). Doorways to other maps keep their own
  // dashed edge. The colours are fixed on purpose: they sit on a painted
  // picture, whose colours are fixed too (Principle #4's baked-art exception).
  const hasPicture = !!ovPicture
  const graphOnArt = useMemo(() => {
    if (!hasPicture) return null
    const sq = (n: GenieNode) => `M${n.x - NODE_RADIUS},${n.y - NODE_RADIUS}h${NODE_SIZE}v${NODE_SIZE}h${-NODE_SIZE}z`
    let all = '', plain = '', filled = ''
    for (const n of visibleNodes) {
      all += sq(n)
      if (isStubNode(n)) continue
      if (n.color) filled += sq(n); else plain += sq(n)
    }
    if (!all) return null
    return {
      rim: <path d={all} className="genie-on-art-rim" vectorEffect="non-scaling-stroke" pointerEvents="none" />,
      edge: (
        <g pointerEvents="none">
          {plain && <path d={plain} className="genie-on-art-edge" vectorEffect="non-scaling-stroke" />}
          {filled && <path d={filled} className="genie-on-art-edge genie-on-art-edge--fill" vectorEffect="non-scaling-stroke" />}
        </g>
      ),
    }
  }, [hasPicture, visibleNodes, isStubNode])
  const graphLinks = useMemo(() => {
    if (!ovLinks?.length) return null
    let plain = '', cond = ''
    for (const l of ovLinks) {
      const a = visibleById.get(l.from), b = visibleById.get(l.to)
      if (!a || !b) continue
      const seg = `M${a.x},${a.y}L${b.x},${b.y}`
      if (l.conditional) cond += seg; else plain += seg
    }
    if (!plain && !cond) return null
    return (
      <g pointerEvents="none">
        {plain && <path d={plain} className="genie-graph-link" vectorEffect="non-scaling-stroke" />}
        {cond && <path d={cond} className="genie-graph-link genie-graph-link--cond" vectorEffect="non-scaling-stroke" />}
      </g>
    )
  }, [ovLinks, visibleById])
  const graphTints = useMemo(() => {
    if (!ovTints && !ovFade) return null
    const rects: React.ReactNode[] = []
    if (ovTints) for (const [id, colour] of ovTints) {
      const n = visibleById.get(id)
      if (!n) continue
      rects.push(
        <rect key={id} className="genie-graph-tint" x={n.x - NODE_RADIUS} y={n.y - NODE_RADIUS}
          width={NODE_SIZE} height={NODE_SIZE} style={{ fill: colour }} vectorEffect="non-scaling-stroke" />
      )
    }
    // The veil covers the drawn map and a margin, nothing more: the pan group is
    // its own compositor layer, and a veil thousands of map-widths across made
    // that layer (and its re-raster on every zoom step) as big as the veil.
    const pad = 60
    const veil = ovFade && zoneBbox
      ? { x: zoneBbox.minX - pad, y: zoneBbox.minY - pad, w: zoneBbox.maxX - zoneBbox.minX + pad * 2, h: zoneBbox.maxY - zoneBbox.minY + pad * 2 }
      : null
    return (
      <g pointerEvents="none">
        {/* One veil dims the whole map under the lens: a single element, where
            fading a thousand rooms one by one would restyle each of them. */}
        {veil && <rect className="genie-graph-veil" x={veil.x} y={veil.y} width={veil.w} height={veil.h} rx={8} />}
        {rects}
      </g>
    )
  }, [ovTints, ovFade, visibleById, zoneBbox])
  const graphBeyond = useMemo(() => {
    if (!ovBeyond?.size) return null
    const marks: React.ReactNode[] = []
    for (const [id, count] of ovBeyond) {
      const n = visibleById.get(id)
      if (!n) continue
      // The badge sits ON the room's top-right corner (mostly over the room),
      // and the room gets a frame in the same colour, so it can't be read as
      // belonging to a neighbour across the gap (Sekmeht's report: a badge
      // centred in the gap between rooms pointed at four of them at once).
      const bx = n.x + NODE_RADIUS - 1
      const by = n.y - NODE_RADIUS + 1
      marks.push(
        <g key={id} className="genie-graph-beyond">
          <rect className="genie-graph-beyond-frame" x={n.x - NODE_RADIUS - 1} y={n.y - NODE_RADIUS - 1}
            width={NODE_SIZE + 2} height={NODE_SIZE + 2} rx={1.5} vectorEffect="non-scaling-stroke" />
          <circle cx={bx} cy={by} r={2.6} vectorEffect="non-scaling-stroke" />
          <text x={bx} y={by} fontSize={3.2} textAnchor="middle" dominantBaseline="central">
            {count > 9 ? '+' : count}
          </text>
        </g>
      )
    }
    return marks.length ? <g pointerEvents="none">{marks}</g> : null
  }, [ovBeyond, visibleById])

  // Rooms Lich doesn't know (v1.2.0). THREE paths for the whole zone, however
  // many rooms: every dashed outline in one, and the "?"s in two (a dark
  // under-stroke, then the mark, so it reads on a red room and a pale one).
  // Drawn as shapes, never as the "?" character: text inside the zoomed map is
  // re-shaped on every zoom step (pitfall #204).
  const graphUnknown = useMemo(() => {
    if (!ovUnknown?.size) return null
    let frames = '', marks = ''
    for (const id of ovUnknown) {
      const n = visibleById.get(id)
      if (!n) continue
      frames += `M${n.x - NODE_RADIUS - 1},${n.y - NODE_RADIUS - 1}h${NODE_SIZE + 2}v${NODE_SIZE + 2}h${-NODE_SIZE - 2}z`
      // The hook of the "?", then its dot (a zero-length line with round caps).
      marks += `M${n.x - 1.4},${n.y - 1.3}c0,-1.7 2.8,-1.7 2.8,0c0,1.1 -1.4,1 -1.4,2.1M${n.x},${n.y + 2.3}h0.01`
    }
    if (!frames) return null
    return (
      <g pointerEvents="none">
        <path d={frames} className="genie-graph-unknown-frame" vectorEffect="non-scaling-stroke" />
        <path d={marks} className="genie-graph-unknown-mark genie-graph-unknown-mark--under" />
        <path d={marks} className="genie-graph-unknown-mark" />
      </g>
    )
  }, [ovUnknown, visibleById])

  // Selected-room outline — a single overlay <rect> drawn on top of
  // nodeRects. Re-renders only when `selectedId` or the underlying node
  // moves, not on every walk step.
  const selectedNode = selectedId != null ? visibleById.get(selectedId) : undefined
  const keptNode = kept ? visibleById.get(kept.id) : undefined
  const selectedIndicator = selectedNode && (
    <rect
      x={selectedNode.x - NODE_RADIUS}
      y={selectedNode.y - NODE_RADIUS}
      width={NODE_SIZE}
      height={NODE_SIZE}
      fill="none"
      stroke="var(--accent, gold)"
      strokeWidth={2}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  )

  // Hover indicator — a single overlay rect glowing white-ish on the
  // hovered room. Hoisted out of nodeRects (same pattern as selected /
  // current) so a mouse move over the canvas only re-renders this one
  // element instead of every room. Color distinct from gold (selected)
  // and green (current) so the three states coexist visually without
  // ambiguity. Skipped when the user is hovering the room they're
  // already on, or the room they've selected, since those highlights
  // already cover the spot.
  const hoverNode = hoveredId != null ? visibleById.get(hoveredId) : undefined
  const hoverIndicator = hoverNode && hoverNode.id !== currentNodeId && hoverNode.id !== selectedId && (
    <rect
      x={hoverNode.x - NODE_RADIUS - 1}
      y={hoverNode.y - NODE_RADIUS - 1}
      width={NODE_SIZE + 2}
      height={NODE_SIZE + 2}
      fill="none"
      stroke="rgba(255, 255, 255, 0.85)"
      strokeWidth={1.5}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  )

  // Path preview — when the user hovers a room they can walk to, run
  // BFS from the player to that room and draw the route as a brighter
  // line over the normal arcs. Recomputes only when the hovered room
  // (or player position) changes. Compact `M x,y L x,y M x,y L x,y…`
  // path string keeps the cost to a single SVG element regardless of
  // route length.
  const hoverPathSegs = useMemo(() => {
    if (hoveredId == null) return ''
    if (!currentLocation || currentLocation.zone.id !== currentZoneId) return ''
    if (currentLocation.node.id === hoveredId) return ''
    if (!activeZone) return ''
    const ids = bfsZoneRoomPath(activeZone, currentLocation.node.id, hoveredId)
    if (ids.length < 2) return ''
    const segs: string[] = []
    for (let i = 0; i < ids.length - 1; i++) {
      const a = visibleById.get(ids[i])
      const b = visibleById.get(ids[i + 1])
      if (!a || !b) continue
      segs.push(`M${a.x},${a.y}L${b.x},${b.y}`)
    }
    return segs.join('')
  }, [hoveredId, currentLocation, currentZoneId, activeZone, visibleById])

  const hoverPathIndicator = hoverPathSegs && (
    <path
      d={hoverPathSegs}
      stroke="var(--map-current-color, #4caf50)"
      strokeWidth={2.5}
      fill="none"
      opacity={0.85}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  )

  // Pinned path — drawn from the player to the LEFT-CLICKED node. Same
  // BFS routing as hover-path, but persists across mouse moves so users
  // can study a route before committing. Right-click the destination to
  // actually walk it. Gold to match the selected-node outline and stand
  // apart from the green hover-path.
  const pinnedPathSegs = useMemo(() => {
    if (selectedId == null) return ''
    if (!currentLocation || currentLocation.zone.id !== currentZoneId) return ''
    if (currentLocation.node.id === selectedId) return ''
    if (!activeZone) return ''
    const ids = bfsZoneRoomPath(activeZone, currentLocation.node.id, selectedId)
    if (ids.length < 2) return ''
    const segs: string[] = []
    for (let i = 0; i < ids.length - 1; i++) {
      const a = visibleById.get(ids[i])
      const b = visibleById.get(ids[i + 1])
      if (!a || !b) continue
      segs.push(`M${a.x},${a.y}L${b.x},${b.y}`)
    }
    return segs.join('')
  }, [selectedId, currentLocation, currentZoneId, activeZone, visibleById])

  const pinnedPathIndicator = pinnedPathSegs && (
    <path
      d={pinnedPathSegs}
      stroke="var(--accent, gold)"
      strokeWidth={2.5}
      fill="none"
      opacity={0.85}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  )

  // Current-room halo — a single overlay rendered as the LAST child of
  // the SVG transform group, so it paints on top of every other element
  // (rooms, labels, arcs, selection). Re-renders only when
  // `currentNodeId` changes — not on every drag/zoom.
  //
  // Two concentric circles: a translucent dark backdrop ring at the
  // outer radius gives contrast against bright/colored rooms (so the
  // green halo reads clearly even when surrounded by red shops or lime
  // economic-room markers), and a thicker bright stroke on top is the
  // halo itself. Without the backdrop, the halo dissolved into
  // similarly-colored adjacent rooms and "looked behind" them.
  const currentNode = currentNodeId != null ? visibleById.get(currentNodeId) : undefined

  // NO CAMERA GLIDE (removed v0.20.5, Sekmeht). The camera and the "you are
  // here" ring used to slide 150ms between rooms (`genie-pan-smooth`), with
  // snap rules for big jumps and, briefly, for running. The slide animated the
  // transform of an SVG group, which Chromium can't hand to the compositor, so
  // every frame of it redrew the whole zone: ~60 of ~280 frames over 20ms
  // during a 25-rooms/s run, none without it (tmp-mapperf). And with the
  // slide on, a slow map and a sliding map looked the same, so players
  // couldn't tell whether the client was lagging. Both now move instantly,
  // which also keeps them in step by construction. Don't reintroduce a
  // transition on the pan group; if a glide is ever wanted again, it needs
  // the pan on an HTML wrapper the compositor can move.

  // Locator ring radius — 1.3125× NODE_SIZE (was 1.75×; trimmed 25%
  // per tester feedback that the ring read too large around the room).
  // Sonar-ping base radius. The PINGS keep this larger radius — they're
  // translucent and fade as they expand, so they read through any text they
  // sweep over (Sekmeht). The SOLID ring below uses SOLID_R instead.
  const INDICATOR_R = NODE_SIZE * 1.3125
  // The opaque solid ring sits TIGHT on the node square (Sekmeht): at
  // INDICATOR_R its stroke band sprawled ~6px past the node and crossed
  // neighbouring room labels with no way to read through. Node-fitting radius
  // confines that opaque band to the node itself.
  const SOLID_R = NODE_SIZE * 0.5
  const currentIndicator = currentNode && (
    <g
      pointerEvents="none"
      style={{ transform: `translate(${currentNode.x}px, ${currentNode.y}px)` }}
    >
      {/* Sonar pings — two expanding rings staggered half a cycle apart
          so a fresh ring emanates every ~1s. Drawn FIRST so the crisp
          solid ring always paints on top and the exact room stays
          unambiguous. `non-scaling-stroke` keeps the expanding ring a
          thin constant-width line as it grows. The CSS-scale animates
          around the circle's own centre (cx/cy = 0). */}
      <circle
        className="genie-here-ping"
        cx={0} cy={0} r={INDICATOR_R}
        fill="none"
        stroke="var(--map-current-color, #4caf50)"
        strokeWidth={2.5}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        className="genie-here-ping genie-here-ping--delayed"
        cx={0} cy={0} r={INDICATOR_R}
        fill="none"
        stroke="var(--map-current-color, #4caf50)"
        strokeWidth={2.5}
        vectorEffect="non-scaling-stroke"
      />
      {/* Solid ring — dark backdrop stroke for contrast against bright
          rooms, bright green stroke on top. Always crisp, never moves. Sized
          to SOLID_R (the node square) + thinner strokes so it reads as a tight
          ring ON the node rather than an opaque band sprawling over labels. */}
      <circle
        cx={0}
        cy={0}
        r={SOLID_R}
        fill="none"
        stroke="rgba(0,0,0,0.55)"
        strokeWidth={3}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={0}
        cy={0}
        r={SOLID_R}
        fill="none"
        stroke="var(--map-current-color, #4caf50)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        opacity={1}
      />
      {/* v0.8.2: bullseye centre dot. In dense clusters where multiple
          rooms sit inside the same sonar ring radius, the dot pins the
          exact room at a glance. Dark backdrop dot + bright accent dot
          on top, same dual-contrast trick the ring uses. Radius scales
          with the indicator; at typical zooms this is a 3-4px dot. */}
      <circle cx={0} cy={0} r={2}   fill="rgba(0,0,0,0.55)" />
      <circle cx={0} cy={0} r={1.2} fill="var(--map-current-color, #4caf50)" />
    </g>
  )

  // ── Render ───────────────────────────────────────────────────────────
  // No early returns: the host (the Graph map) mounts this view only once a
  // set of maps is loaded, and shows its own screen until then. The stand-
  // alone setup, loading and "no zones" screens went with the Genie Maps
  // mode (v1.2.0). Keep every hook above this line all the same.

  // ── The legend's content ────────────────────────────────────────────────
  // One function, drawn in the floating box (no side panel) or in the docked
  // panel's Legend tab. Built only when it is shown.
  const renderLegendBody = () => (
    <div className="genie-legend">
    {/* Layout pattern for every row: swatch / icon on the left, all
        text in a single flex-1 column on the right. Putting name +
        description inside one container lets the text reflow as one
        wrapped block instead of fighting each other as siblings. */}

    {/* Which set of maps this is (Graph map): the legend is about
        the map on screen, and the two sets are different maps. */}
    {overlay?.legend && (
      <div className="genie-legend-set">
        {overlay.legend.title}
      </div>
    )}
    {/* Room colors */}
    {zoneColors.length > 0 && (
      <>
        <div className="genie-legend-head">
          Room colors
        </div>
        {zoneColors.map(color => {
          const entry = COLOR_LEGEND[color]
          return (
            <div key={color} className="genie-legend-row">
              <span className="genie-legend-swatch" style={{ background: color }} />
              <span className="genie-legend-text">
                <span className="genie-legend-name">{entry?.name}</span>
                <span className="genie-legend-desc"> — {entry?.desc}</span>
              </span>
            </div>
          )
        })}
      </>
    )}

    {/* Arc colors */}
    {arcCategories.length > 0 && (
      <>
        <div className="genie-legend-head">
          Arc types
        </div>
        {arcCategories.map(cat => (
          <div key={cat} className="genie-legend-row">
            <svg width={14} height={10} className="genie-legend-mark">
              <line x1={1} y1={5} x2={13} y2={5} stroke={ARC_COLOR_VAR[cat]} strokeWidth={1.5} />
            </svg>
            <span className="genie-legend-text">
              <span className="genie-legend-name">
                {cat === 'cardinal' ? 'Cardinal' : cat === 'climb' ? 'Climb' : 'Go / Door / Up / Down'}
              </span>
              <span className="genie-legend-desc">
                {cat === 'cardinal' ? ' — north/south/east/west/etc.'
                : cat === 'climb'    ? ' — ladders, stairs, climb exits'
                :                       ' — go-target rooms (doors, portals)'}
              </span>
            </span>
          </div>
        ))}
      </>
    )}

    {/* Cross-zone stub marker */}
    {hasStubs && (
      <>
        <div className="genie-legend-head">
          Cross-zone exits
        </div>
        <div className="genie-legend-row">
          <svg width={14} height={14} className="genie-legend-mark">
            <rect x={2} y={2} width={10} height={10} fill="none"
                  stroke="var(--map-arc-special, #ffb74d)" strokeWidth={1} strokeDasharray="2 1.5" />
            <text x={7} y={11} fontSize={9} fill="var(--map-arc-special, #ffb74d)" textAnchor="middle">↗</text>
          </svg>
          <span className="genie-legend-text genie-legend-desc">
            Left-click: switch to that zone · Right-click: walk to boundary
          </span>
        </div>
      </>
    )}

    {/* Room glyphs — small icons rendered ON the rect for
        specific gathering categories. Listed only when those
        rooms actually appear on the current floor (same
        contextual gating as the color/arc sections). */}
    {(() => {
      const showPickaxe = visibleNodes.some(n => n.color === '#993300')
      const showAxe     = visibleNodes.some(n => n.color === '#008000')
      if (!showPickaxe && !showAxe) return null
      return (
        <>
          <div className="genie-legend-head">
            Room glyphs
          </div>
          {showPickaxe && (
            <div className="genie-legend-row">
              <svg width={12} height={12} viewBox="-3 -3 6 6" className="genie-legend-mark" aria-hidden="true">
                <ToolIcon kind="pickaxe" x={0} y={0} color="var(--map-text, #ddd)" />
              </svg>
              <span className="genie-legend-text">
                <span className="genie-legend-name">Pickaxe</span>
                <span className="genie-legend-desc"> — Mining room</span>
              </span>
            </div>
          )}
          {showAxe && (
            <div className="genie-legend-row">
              <svg width={12} height={12} viewBox="-3 -3 6 6" className="genie-legend-mark" aria-hidden="true">
                <ToolIcon kind="axe" x={0} y={0} color="var(--map-text, #ddd)" />
              </svg>
              <span className="genie-legend-text">
                <span className="genie-legend-name">Axe</span>
                <span className="genie-legend-desc"> — Lumberjacking room</span>
              </span>
            </div>
          )}
        </>
      )
    })()}

    {/* Graph map: one entry per layer that is on and draws something
        on this map (Lich links, rooms beyond the map, "?" rooms, the
        painting, what Find lit). Off, or nothing here: no entry. */}
    {!!overlay?.legend?.items.length && (
      <>
        <div className="genie-legend-head">
          Layers
        </div>
        {overlay.legend.items.map(it => (
          <div key={it.key} className="genie-legend-row">
            <LegendMark mark={it.mark} />
            <span className="genie-legend-text">
              <span className="genie-legend-name">{it.name}</span>
              <span className="genie-legend-desc"> — {it.desc}</span>
            </span>
          </div>
        ))}
      </>
    )}
    </div>
  )

  // ── The room card ───────────────────────────────────────────────────────
  // One function, drawn twice: at the pointer while you hover a room, and for
  // the room you left-clicked, where it stays open (`keep`): every item listed,
  // scrollable, and it takes the pointer, so a long list can be read (Sekmeht:
  // "Here: … and 4 more" had no way to see the four).
  const renderRoomCard = (cardNode: GenieNode, posIn: { x: number; y: number } | null, keep: boolean, docked = false) => {
    const pos = posIn ?? { x: 0, y: 0 }
      const stub        = isStubNode(cardNode)
      const stubXml     = stub ? noteAliases(cardNode.note).find(a => a.toLowerCase().endsWith('.xml')) : undefined
      const stubTarget  = stubXml ? sourceFileToZoneId.get(stubXml.toLowerCase()) : undefined
      const stubZone    = stubTarget ? zones.get(stubTarget) : undefined
      const aliasNotes  = noteAliases(cardNode.note).filter(a => !a.toLowerCase().endsWith('.xml'))
      const colorEntry  = cardNode.color ? COLOR_LEGEND[cardNode.color] : undefined
      const exitsLine   = cardNode.arcs
        .filter(a => a.exit || a.move)
        .map(a => a.exit || a.move)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(', ')
      // Tooltip is anchored at the cursor + (12, 12), but on a small
      // panel (or near a canvas edge) that ideal position can push
      // it outside the canvas bounds. Strategy:
      //   1. Cap the tooltip's max width to the available canvas
      //      space (minus padding) — on narrow panels the tooltip
      //      shrinks so its content wraps tighter rather than
      //      overflowing.
      //   2. Flip to the opposite side of the cursor when the ideal
      //      position would still overflow.
      //   3. Clamp the final position so even when canvas < ideal
      //      tooltip width, the tooltip is pinned inside the canvas.
      // Heights are harder — content is variable and we don't
      // measure it — so we use a conservative estimate for the flip
      // decision and don't clamp the bottom edge (lets tall tooltips
      // run past on extreme cases rather than truncating content).
      const TT_MAX_W = 320
      const TT_MIN_W = 80
      const EDGE_PAD = CARD_PAD
      const canvas   = svgRef.current
      const canvasW  = canvas?.clientWidth  ?? Number.POSITIVE_INFINITY
      const canvasH  = canvas?.clientHeight ?? Number.POSITIVE_INFINITY
      const ttW = Math.max(TT_MIN_W, Math.min(TT_MAX_W, canvasW - 2 * EDGE_PAD))
      const flipX = pos.x + 12 + ttW > canvasW
      const idealLeft = flipX ? pos.x - 12 - ttW : pos.x + 12
      // Clamp left so the card stays inside the canvas regardless of cursor
      // position. `top` here is only where it starts: the card's real height
      // isn't known until it has rendered, so the layout effect above ("Room
      // card placement") measures it and moves it to fit. It used to be placed
      // by a guessed height, and a card taller than the guess (the Lich, Here
      // and Beyond rows made most of them taller) ran off the bottom of the
      // map and was cut (Sekmeht).
      const left = Math.max(EDGE_PAD, Math.min(idealLeft, canvasW - ttW - EDGE_PAD))
      const top  = Math.max(EDGE_PAD, pos.y + 12)
      const maxH = Number.isFinite(canvasH) ? Math.max(60, canvasH - 2 * EDGE_PAD) : undefined
      // The card has three blocks, split by hairlines (Sekmeht, v1.1.0: it
      // read as "a blob of text"): the Genie facts, Lich's facts (Graph
      // map only), and what a click does. Facts are a two-column grid, a
      // small muted label beside its value, so the eye can scan the labels.
      // The same facts on every card (Sekmeht): the hover card is the
      // reference, and pinning a room puts that same card beside the map. Only
      // what needs a click (Show all, Clear finds, the links) is pinned-only.
      const lichFacts = activeZone ? overlay?.hoverLines?.(activeZone, cardNode, true, keep) ?? [] : []
      // Graph map: right-click may be Lich's `;go2`, which works from
      // anywhere, so its hint shows even when you aren't on this map.
      const graphHint = activeZone && !stub ? overlay?.walkHint?.(activeZone, cardNode) ?? null : null
      const onThisMap = !!currentLocation && currentLocation.zone.id === currentZoneId && currentLocation.node.id !== cardNode.id
      // For the docked Room tab: the room's numbers, and whether a walk can start.
      const ids = activeZone && !stub ? overlay?.roomIds?.(activeZone, cardNode) ?? null : null
      // The Description fold: Lich's when it has one, else the map's own text
      // (Damiza, PR #19: a "?" room showed none, though her maps and Genie's
      // both carry descriptions). The map's is labelled with the set it came from.
      const mapDesc = stub ? '' : cardNode.descriptions.map(d => d.trim()).find(Boolean) ?? ''
      const desc = ids?.description ? { text: ids.description, from: '' }
        : mapDesc ? { text: mapDesc, from: overlay?.setName ?? 'the map' } : null
      // The hover card can't be pointed into: its chips are plain labels.
      const still = !docked && !keep
      const isHere = !!currentLocation && currentLocation.zone.id === currentZoneId && currentLocation.node.id === cardNode.id
      const canWalk = !isHere && (!!graphHint || onThisMap)
      const clicks: [string, string][] = graphHint
        ? [['Left-click', keep ? 'close this card' : overlay?.panel ? 'pin path, show in the side panel' : 'pin path, keep this card open'], ['Right-click', graphHint]]
        : !onThisMap ? (stub ? [] : [['Left-click', keep ? 'close this card' : overlay?.panel ? 'show in the side panel' : 'keep this card open']])
        : stub ? [['Left-click', `go to ${stubZone?.name ?? stubXml ?? 'next zone'}`], ['Right-click', 'walk to boundary']]
        : [['Left-click', keep ? 'close this card' : overlay?.panel ? 'pin path, show in the side panel' : 'pin path, keep this card open'], ['Right-click', 'walk here']]
      return (
        <div className={docked ? 'genie-card genie-card--docked' : `genie-card${keep ? ' genie-card--kept' : ''}`}
          ref={docked ? undefined : keep ? keptCardRef : hoverCardRef} data-y={docked ? undefined : pos.y}
          style={docked ? undefined : { left, top, maxWidth: ttW, maxHeight: maxH, fontSize: PANEL_FONT }}>
          {keep && !docked && (
            <button type="button" className="genie-card-x" onClick={() => setKept(null)} aria-label="Close this card"
              title="Close this card. The pinned path stays; click the room again to unpin it.">✕</button>
          )}
          {/* Room name, drawn as the game window draws one, then the map. */}
          {cardNode.name ? <RoomNameLine name={cardNode.name} /> : <div className="genie-card-title">(unnamed room)</div>}
          {/* The map, then the room's numbers as one row of chips, the same on
              the hover card and in the side panel (the hover card used to say
              "Genie room 377" here and "room 795 · game room 10067" in a
              Lich row). On the hover card they can't be clicked. */}
          <div className="genie-card-sub">Map {cardNode.zoneId || '?'} · {cardNode.zoneName || '?'}{overlay?.setName && <> · <span className="genie-card-set">{overlay.setName}</span></>}</div>
          {/* The room's description, folded (Sekmeht), in the side panel only:
              the hover card is tall enough. Lich's, else the map's own (`desc`
              above). Controlled, so a re-render or another room keeps it as
              you left it. */}
          {docked && desc && (
            <details className="genie-desc" open={descOpen}
              onToggle={e => setDescOpen((e.currentTarget as HTMLDetailsElement).open)}>
              <summary title={desc.from
                ? `This room's description as ${desc.from} stores it, because Lich's map gives none for it (the room isn't matched to Lich's map, Lich keeps no description for it, or there is no Lich map). It is the map maker's copy, which can be older or shorter than the game's.`
                : "The game's description of this room, as Lich's map stores it"}>
                Description{desc.from && <span className="genie-desc-from"> · from {desc.from}</span>}
              </summary>
              <p>{desc.text}</p>
            </details>
          )}
          {/* Lich, Genie, Game: Lich first, because this is a Lich-first
              client (Sekmeht). An unmatched room keeps Lich's place with a
              dashed "Lich ?". A cross-zone exit marker isn't a room: no row. */}
          {!stub && <div className="genie-ids">
            {ids ? (
              <RoomIdChip still={still} key={`lich-${ids.lich}`} kind="lich" label="Lich" value={ids.lich}
                title={`Lich's room number, the one its scripts use: ;go2 ${ids.lich} walks here from anywhere.`} />
            ) : overlay?.roomIds ? (
              <span className="genie-id genie-id--none" title="Not matched to a room on Lich's map. Lich may still have it: when two rooms fit equally well, neither is picked.">
                <span className="genie-id-k">Lich</span><span className="genie-id-v">?</span>
              </span>
            ) : null}
            {/* The Genie room id (Sekmeht). On Damiza's maps it is her map's
                room number, which is Genie's for every room the two share
                (measured: 12,729 of 12,749); the rooms she added have new ones. */}
            <RoomIdChip still={still} key={`map-${cardNode.zoneId}-${cardNode.id}`} kind="map" label="Genie" value={cardNode.id}
              title={daFloors
                ? `The Genie room id: this room's number on Damiza's map, the same as Genie's for every room taken from Genie's maps (a room she added has a number of its own). On this map, #goto ${cardNode.id} walks here.`
                : `The Genie room id: this room's number on Genie's map ${cardNode.zoneId}. On this map, #goto ${cardNode.id} walks here.`} />
            {ids?.game.slice(0, 2).map(g => (
              <RoomIdChip still={still} key={`game-${g}`} kind="game" label="Game" value={g}
                title="The game's own room number (Simutronics'), the one shown with the game's room-number flag and stored in Lich's map." />
            ))}
          </div>}
          {docked && (
            <>
              {/* Not in your own room: the panel's heading already says
                  "You are here" (Sekmeht). */}
              {!stub && !isHere && (
                <div className="genie-walk">
                  <button type="button" className="genie-walk-btn" disabled={!canWalk}
                    onClick={() => walkToNode(cardNode)}
                    title={!canWalk ? 'Walking here needs you to be on this map (or connected through Lich, which walks from anywhere).'
                      // How it walks lives in the tooltip, not beside the button
                      // (Sekmeht: the button is what matters).
                      : `Walk to this room, the same as right-clicking it on the map: ${graphHint ?? 'step by step along the map'}.`}>
                    Walk here ▸
                  </button>
                </div>
              )}
            </>
          )}

          {/* Stub: amber callout naming where the boundary leads. What a
              click does is in the last block, with the other hints. */}
          {stub && (
            <div className="genie-card-stub">
              ↗ Cross-zone exit{stubZone ? ` → ${stubZone.name}` : stubXml ? ` → ${stubXml}` : ''}
            </div>
          )}

          {/* ONE grid for all three blocks, so every value starts at the
              same column; a hairline row (spanning both columns) sits
              between blocks. Blocks: the Genie facts (Type: the Genie maps
              team's colour convention; Aliases: note-field names that aren't
              xml stub markers; Exits: from the room's arcs, hidden ones too),
              Lich's facts (Graph map), and what a click does (left-click
              pins a path or opens the next zone from a stub; right-click
              walks; pinning never moves the view across zones, arriving does). */}
          {(() => {
            const genie: [string, React.ReactNode, { title?: string; quiet?: boolean }?][] = []
            if (colorEntry) genie.push(['Type', <>
              <span className="genie-card-swatch" style={{ background: cardNode.color }} />
              {colorEntry.name}<span className="genie-card-muted"> · {colorEntry.desc}</span>
            </>])
            // Genie aliases and Lich tags are one kind of thing (the word a
            // map's walk command knows a room by: #goto for Genie, ;go2 for
            // Lich), so they share one look (Sekmeht): a chip each, a link where
            // a click can act. On the hover card they are plain chips.
            // Placed just under Lich tags (Sekmeht), with the other words.
            const aliasRow: [string, React.ReactNode, { title?: string; quiet?: boolean }?] | null = aliasNotes.length === 0 ? null : ['Genie aliases', (
              <WordChips still={still} chips={aliasNotes.map(a => ({
                text: a,
                // An alias walks you here, which is what typing `#goto <alias>`
                // does (it works from other maps too when Lich is walking).
                run: canWalk && !still ? () => walkToNode(cardNode) : undefined,
                title: isHere ? `You are here. From elsewhere on this map, #goto ${a} walks you back.`
                  : canWalk ? `Walk here. Typing #goto ${a} does the same when you are on this map.`
                  : `#goto ${a} walks here when you are on this map.`,
              }))} />
            ), { title: "This room's aliases on Genie's maps: the words #goto knows it by. On this map, #goto <alias> walks here." }]
            // Indoors, outdoors or aboard a ship (Damiza's Da'Maps showed it),
            // from Lich's map: right above Exits, because it is read from the
            // room's exits line (mapTypes roomEnvironment). Not on a "?" room.
            // Called Environment, not Setting, so it isn't read as the room's settings (Sekmeht).
            if (ids?.environment) genie.push(['Environment', ids.environment, { title: 'Indoors, Outdoors or Aboard ship: from the exits line Lich\'s map keeps for this room ("Obvious exits" indoors, "Obvious paths" outdoors, "Ship paths" on a ship)' }])
            if (exitsLine) genie.push(['Exits', exitsLine])
            // A row: label, value, and optionally the label's tooltip and a
            // quiet value (the least useful rows).
            type Row = [string, React.ReactNode, { title?: string; quiet?: boolean }?]
            // Docked and matched, Lich's numbers are the chips above.
            const lichRows: Row[] = lichFacts.filter(f => !(ids && f.label === 'Lich')).map(f => [f.label,
                // Words with a tooltip each (Lich tags), the Genie aliases' look.
                f.chips ? (
                  <WordChips still={still} more={f.chipsMore}
                    chips={still ? f.chips.map(c => ({ ...c, run: undefined })) : f.chips} />
                ) : f.list ? (
                  // A bulleted list (Damiza): Forage under its count, your
                  // Foraged finds. The pinned card's button (Show all, Clear
                  // finds) sits under it; the hover card says how many more.
                  <BulletList head={f.listHead ?? ''} items={f.list} oneColumn={!!f.listOneColumn} inline={!!f.listInline} still={still}
                    more={f.action && keep ? 0 : f.listMore ?? 0}
                    action={f.action && keep ? <button type="button" className="genie-card-act" onClick={f.action.run} title={f.action.title}>{f.action.label}</button> : null} />
                ) : f.action && keep
                ? <>{f.text} <button type="button" className="genie-card-act" onClick={f.action.run} title={f.action.title}>{f.action.label}</button></>
                : f.text, { title: f.title, quiet: f.quiet }] as Row)
            // Genie aliases go right after Lich tags; a room with no tags gets
            // them where the tags would be (after the note and Lich's number).
            if (aliasRow) {
              const tagsAt = lichRows.findIndex(r => r[0] === 'Lich tags')
              const at = tagsAt >= 0 ? tagsAt + 1 : lichRows.filter(r => r[0] === 'Note' || r[0] === 'Lich').length
              lichRows.splice(at, 0, aliasRow)
            }
            const blocks: { rows: Row[]; quiet?: boolean }[] = [
              { rows: genie },
              { rows: lichRows },
              // Docked, the Walk here button says what a click does.
              { rows: docked ? [] : clicks, quiet: true },
            ].filter(b => b.rows.length > 0)
            if (blocks.length === 0) return null
            return (
              <div className="genie-card-grid">
                {blocks.map((b, bi) => <Fragment key={bi}>
                  {bi > 0 && <span className="genie-card-sep" />}
                  {b.rows.map(([k, v, meta]) => <Fragment key={k}>
                    <span className="genie-card-k" title={meta?.title}>{k}</span>
                    <span className={`genie-card-v${b.quiet || meta?.quiet ? ' genie-card-muted' : ''}`}>{v}</span>
                  </Fragment>)}
                </Fragment>)}
              </div>
            )
          })()}
        </div>
      )
  }

  // The zone list and the navigation buttons, portaled into the host's bar
  // (overlay.navSlot; see the return).
  const zoneSelect = (
    <select
      className="map-select gx-zone-select"
      aria-label="Zone"
      title="Zone — follows you automatically as you move; pick one to browse it"
      value={currentZoneId}
      onChange={e => openZoneRef.current(e.target.value)}
    >
      <option value="">— Browse a zone —</option>
      {sortedZones.map(z => (
        <option key={z.id} value={z.id}>{z.id}: {z.name}</option>
      ))}
    </select>
  )
  const navButtons = (
    <>
      <button
        className={`map-btn${followPlayer && currentLocation ? ' map-btn--active' : ''}`}
        onClick={centerOnCurrent}
        disabled={!currentLocation}
        // B336: a disabled button says WHY it's disabled.
        title={!currentLocation
          ? 'Take me to my current room — unavailable until your room is matched on these Genie maps (move or LOOK)'
          : followPlayer ? 'Following you — pan or zoom to stop following' : 'Take me to my room, and follow me as I move'}
        aria-label="Take me to my room"
      ><MapIcon kind="locate" /></button>
      <button className="map-btn" onClick={fitToView} title="Show the whole map" aria-label="Show the whole map"><MapIcon kind="fit" /></button>
      {overlay?.panel ? (
        <button
          className={`map-btn${overlay.panel.open ? ' map-btn--active' : ''}`}
          onClick={() => overlay.panel!.setOpen(!overlay.panel!.open)}
          aria-pressed={overlay.panel.open}
          title={overlay.panel.open ? 'Hide the side panel' : 'Show the side panel: the room you clicked (or the one you are in), your notes, what Find found, your noted places and the legend'}
          aria-label={overlay.panel.open ? 'Hide the side panel' : 'Show the side panel'}
        ><MapIcon kind="panel" /></button>
      ) : (
        <button
          className={`map-btn${showLegend ? ' map-btn--active' : ''}`}
          onClick={() => setShowLegend(s => !s)}
          disabled={zoneColors.length === 0 && arcCategories.length === 0 && !hasStubs}
          title={zoneColors.length === 0 && arcCategories.length === 0 && !hasStubs
            ? 'Legend — nothing to explain on this level (no coloured rooms, path types or cross-zone exits)'
            : showLegend ? 'Hide the legend' : 'Show the legend (room colours, path types, cross-zone exits)'}
        >▤</button>
      )}
      {/* A walk's status is drawn by the host, in its footer: a bar must not
          change width as a walk starts and ends (pitfall #170). */}
      {/* A one-level zone keeps the chips' place (hidden), so the host's bar
          is the same width in every zone (pitfall #170). */}
      {zoneLevels.length <= 1 && (
        <span className="map-level-chips map-level-chips--placeholder" aria-hidden="true">
          {daFloors ? 'Floor' : 'z:'}<button className="map-chip" tabIndex={-1}>{floorChip(0, daFloors)}</button><button className="map-chip" tabIndex={-1}>{floorChip(1, daFloors)}</button>
        </span>
      )}
      {zoneLevels.length > 1 && (
        <span className="map-level-chips"
          title={daFloors ? 'Floors — this map has more than one (upstairs, underground). They are drawn in the same place, so switching keeps where you are looking.'
            : 'Map levels — this zone stacks some areas (upstairs, underground) on separate levels'}>
          {daFloors ? 'Floor' : 'z:'}
          {zoneLevels.map(z => {
            const what = daFloors ? (z === 0 ? 'the ground floor' : `floor ${floorChip(z, true)}`) : `level ${z}`
            return (
              <button
                key={z}
                className={`map-chip${z === currentLevel ? ' map-chip--active' : ''}`}
                onClick={() => setCurrentLevel(z)}
                title={z === currentLevel ? `Showing ${what}` : `Show ${what} of this map`}
                aria-pressed={z === currentLevel}
              >{floorChip(z, daFloors)}</button>
            )
          })}
        </span>
      )}
    </>
  )

  return (
    // `flex: 1; min-height: 0` is inherited from `.map-canvas-wrap` —
    // we add `display: flex; flex-direction: column` to lay out the
    // internal toolbar/subbar/canvas/footer. NO inline `height: 100%`:
    // it would override the CSS flex sizing and at narrow panel
    // heights pushes the MapPanel's outer toolbar (Lich/Genie tabs)
    // off-screen because the wrap tries to be 100% of the *parent*
    // before the parent has subtracted its own children's heights.
    <div className="map-canvas-wrap" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* This view draws no toolbar or footer of its own: the zone list and
          the navigation buttons go into the host's one bar (overlay.navSlot),
          and the host draws the footer. Getting and choosing maps is the
          host's job too (Graph settings). */}
      {overlay?.navSlot && createPortal(<>{zoneSelect}{navButtons}</>, overlay.navSlot)}
      {/* The docked side panel (Graph map): the room you left-clicked (or the
          one you stand in) and the legend, under two tabs, drawn into the slot
          the Graph map lays out beside or under the map. Nothing here floats
          over the map. */}
      {overlay?.panel?.open && overlay.panel.slot && createPortal((() => {
        const panel = overlay.panel!
        const mine = currentLocation && currentLocation.zone.id === currentZoneId ? currentLocation.node : undefined
        const shown = keptNode ?? mine
        // Room, Notes, the host's tabs (Found, Places), Legend. A tab that has
        // gone (Found, when nothing is being looked for) shows Room.
        const tabs: { id: string; label: string; title: string }[] = [
          { id: 'room', label: 'Room', title: 'The room you left-clicked, or the one you are standing in' },
          ...(overlay.noteKey ? [{ id: 'notes', label: 'Notes', title: 'Your own notes about that room' }] : []),
          ...(overlay.tabs ?? []),
          { id: 'legend', label: 'Legend', title: 'What the colours, lines and marks on this map mean' },
        ]
        const tab = tabs.some(t => t.id === panelTab) ? panelTab : 'room'
        const hostTab = overlay.tabs?.find(t => t.id === tab)
        return (
          <div className="genie-panel" style={{ fontSize: PANEL_FONT }}
            // Space on one of its buttons would go to the command bar (the
            // type-anywhere rule takes a printable key from a plain button):
            // it presses the button instead (pitfall #165, the B477 shape).
            onKeyDown={e => {
              if (e.key !== ' ') return
              const t = e.target
              // A <summary> too (the Description fold): a click toggles it.
              if (t instanceof HTMLButtonElement || (t instanceof HTMLElement && t.tagName === 'SUMMARY')) { e.preventDefault(); t.click() }
            }}>
            <div className="genie-panel-body">
              {/* Floated, so the first line of whatever tab is showing wraps round it. */}
              <button type="button" className="genie-card-x genie-panel-x" onClick={() => panel.setOpen(false)}
                aria-label="Close the side panel" title="Close the side panel. The side panel button on the bar, or a left-click on a room, opens it again.">✕</button>
              {hostTab ? hostTab.body : tab === 'legend' ? renderLegendBody() : shown ? (
                <>
                  <div className="genie-panel-src">
                    {!keptNode || keptNode.id === mine?.id ? 'You are here' : 'Selected room'}
                    {keptNode && keptNode.id !== mine?.id && (
                      <button type="button" className="genie-card-act" onClick={() => setKept(null)}
                        title="Let go of this room; the panel goes back to the room you are standing in. Its pinned path stays.">
                        {mine ? 'Show my room' : 'Clear'}
                      </button>
                    )}
                  </div>
                  {tab === 'notes' && overlay.noteKey && activeZone ? (() => {
                    const nk = overlay.noteKey(activeZone, shown)
                    return (
                      <>
                        {shown.name ? <RoomNameLine name={shown.name} /> : <div className="genie-card-title">(unnamed room)</div>}
                        {nk
                          // Keyed by the room, so one room's draft never shows for another.
                          // Typing in "your room" holds the panel on that room: if a script
                          // walks you on, the box would otherwise be swapped for the next
                          // room's and your keys would land in the command bar.
                          ? <RoomNoteEditor key={nk.key} noteKey={nk.key} oldKey={nk.old} roomName={shown.name || 'this room'}
                              onEditing={() => { if (!keptRef.current) setKept({ id: shown.id, x: 0, y: 0 }) }} />
                          // Which note is this room's depends on the match to Lich's map.
                          : <div className="genie-panel-empty">Notes open in a moment, when the map has finished matching its rooms to Lich's map.</div>}
                      </>
                    )
                  })() : renderRoomCard(shown, null, true, true)}
                </>
              ) : (
                <div className="genie-panel-empty">Left-click a room to see everything about it here.</div>
              )}
            </div>
            {/* The tabs sit at the BOTTOM, in the look of every other Lichborne
                panel's tabs (Sekmeht; the Da'Maps view had them there too). */}
            <div className="genie-panel-tabs" role="tablist" aria-label="Map side panel">
              {tabs.map(t => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                  className={`genie-panel-tab${tab === t.id ? ' genie-panel-tab--on' : ''}`}
                  onClick={() => setPanelTab(t.id)} title={t.title}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        )
      })(), overlay.panel.slot)}
      {/* Canvas */}
      <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
        {/* Waiting placeholder — shown when there's no active zone yet.
            Common case: Genie maps loaded but the player hasn't connected
            (or hasn't entered a room with a Genie match) and the user
            hasn't manually picked a zone from the dropdown.
            Uses the shared .map-empty-* classes rather than inline styles, so
            it is themed and sized by exactly the same rules as its sibling
            empty states ("No Genie maps folder set", "No zones loaded")
            instead of carrying its own copy of them. */}
        {!activeZone && (
          <div className="map-overlay" style={{ pointerEvents: 'none' }}>
            <div className="map-empty">
              <div className="map-empty-icon">🗺</div>
              <div className="map-empty-msg">{zones.size} zones loaded · waiting for game data</div>
              <div className="map-empty-sub">
                In the game, type <code>LOOK</code> and the map finds your room. Or pick a zone from the list above to browse.
              </div>
            </div>
          </div>
        )}
        <svg
          ref={setSvgRef}
          style={{ width: '100%', height: '100%', background: 'var(--map-bg, #1a1a1a)', cursor: isDragging ? 'grabbing' : 'grab' }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={endDrag}
          onMouseLeave={endDrag}
          onClick={onMapClick}
          onContextMenu={e => e.preventDefault()}
        >
          {/*
            Pan/zoom group.
            - `willChange: transform` promotes the subtree to its own
              composited layer so dragging doesn't force a full re-paint of
              the rest of the panel.
            - We do NOT toggle `pointer-events` here based on drag state:
              `isDragging` flips to true on mousedown, before `click` fires,
              and turning off pointer-events at that point makes the click
              target the SVG root instead of the inner node `<g>` — which
              silently breaks click-to-walk. Hover work is short-circuited
              inside `onNodeHoverEnter` instead (see dragRef check there).
          */}
          <g
            style={{
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
              willChange: 'transform',
            }}
            // Freeze classes (mutually exclusive). There is no transition
            // class any more: the camera never glides (see the NO CAMERA
            // GLIDE note above).
            //   1. `genie-anim-off` — persistent freeze when the player
            //      has turned off `mapAnimations` (Settings → Genie Map
            //      Animations). Pauses every room effect, but NOT the
            //      locator sonar ping: that is Lichborne's "you are here"
            //      marker, shared with the Lich map (v0.20.5). Epilepsy-safe
            //      hides it on both maps.
            //   2. `genie-pan-dragging` — transient freeze while
            //      panning/walking. Pauses category animations but
            //      EXEMPTS the ping (you still want to see yourself
            //      mid-walk). Only used when animations are on.
            className={
              !mapAnimations
                ? 'genie-anim-off'
                : (isDragging || inMotion || zooming) ? 'genie-pan-dragging' : undefined
            }
          >
            {/* Aura layer — soft translucent halos behind COLOR_LEGEND
                rooms (shops, healers, stat trainers, etc.). Drawn first
                so every other layer paints over them; auras are
                background "this room is special" signaling, not foreground. */}
            {/* Graph map, Da'Maps set: the floor's painted picture, under everything. */}
            {graphPicture}
            {auras}
            {fireAuras}
            {/* Arc UNDER-pass — full opacity. Drawn first so node rects
                paint on top; outside clusters this is the only arc layer
                you ever see. Inside clusters the rects hide this layer —
                that's where the over-pass takes over. */}
            {arcPathsUnder}
            {/* Graph map: links Lich has that Genie doesn't draw (dashed). */}
            {graphLinks}
            {/* Floating labels — landmark names like "Temple of Light",
                "Barber", etc. Below nodes so room markers paint on top. */}
            {labelTexts}
            {/* Over a painting: a dark rim under the rooms… */}
            {graphOnArt?.rim}
            {/* Nodes — base layer, memoized per zone. */}
            {nodeRects}
            {/* …and a pale edge on top of them. */}
            {graphOnArt?.edge}
            {/* Arc OVER-pass — faint trace drawn on top of rect fills so
                a line entering a dense cluster stays visible all the way
                to its endpoint. Outside clusters this is barely
                perceptible; inside clusters it answers "which room does
                this arc actually connect to?" */}
            {arcPathsOver}
            {/* Graph map: the "?" on rooms Lich doesn't know and the markers for
                rooms Lich knows beyond this map, both UNDER the lens's veil so
                Find dims them with the rest (the beyond markers were drawn on
                top and kept glowing through a Find: Sekmeht), then the lens (a
                veil, then the rooms it colours). */}
            {graphUnknown}
            {graphBeyond}
            {graphTints}
            {/* Healer heartbeats — PRIORITY effect: rendered whenever map
                animations are on at all (even mid-travel), zone-wide, so a
                healer is always findable. Cheap (healers are rare). */}
            {mapAnimations && heartbeats}
            {/* Animated per-category effects — sparkles, coin glints, ripples,
                bubbles, caution/implode rings, leaf/dirt falls, XP rises. Each
                animates `transform`/`opacity`, so each is its own compositor
                layer. Mounted ONLY when `showEffects` (animations on, not
                panning, not travelling) — during travel they're omitted
                entirely so there are no layers to churn. They re-mount once
                the player has been still for MOTION_QUIET_MS, and the set is
                viewport-culled (see `nearbyNodes`). */}
            {showEffects && (
              <>
                {sparkles}
                {coinGlints}
                {ripples}
                {bubbles}
                {cautionRings}
                {implodes}
                {leafFalls}
                {dirtFalls}
                {xpRises}
              </>
            )}
            {/* Hover path preview — bright line tracing the BFS route from
                the player to the hovered room. Sits above the arc layers
                so it visually wins over them, but below the indicators so
                the gold "selected" and green "you are here" markers still
                read clearly. */}
            {pinnedPathIndicator}
            {hoverPathIndicator}
            {/* Hover indicator — subtle white outline on the hovered
                room itself. Distinct from selected (gold) and current
                (green) so all three highlights coexist. */}
            {hoverIndicator}
            {/* Selection + current-room indicators are hoisted out of
                nodeRects so walking / clicking only re-renders these two
                elements instead of the entire node array. */}
            {selectedIndicator}
            {currentIndicator}
          </g>
          {/* While the wheel turns, a transparent cover sits over the map.
              Chromium re-checks what is under the cursor after every zoom step,
              and without the cover that search walks every room in the zone
              (measured about 9 ms a frame on a big zone); the cover is the
              topmost thing, so the search stops at it. It also ends the hover,
              which would otherwise fire room by room as the map slides under a
              still cursor. Gone 180 ms after the last notch. */}
          {zooming && <rect className="genie-zoom-cover" x={0} y={0} width="100%" height="100%" fill="transparent" />}
        </svg>

        {/* Hover tooltip. Floats at cursor in screen pixels (not SVG world
            coords). Skipped when hovering empty space or while the user is
            mid-drag. Built block-by-block from whatever node data is
            available — every section is conditional so unset fields don't
            render an empty line. */}
        {hoveredNode && tooltipPos && !isDragging && hoveredNode.id !== kept?.id && renderRoomCard(hoveredNode, tooltipPos, false)}
        {/* The card of the room you left-clicked stays open until you close it:
            every item listed, scrollable, and you can point into it. */}
        {!overlay?.panel && keptNode && kept && renderRoomCard(keptNode, kept, true)}

        {/* Legend overlay — only categories present in the current floor. */}
        {!overlay?.panel && showLegend && (zoneColors.length > 0 || arcCategories.length > 0 || hasStubs || !!overlay?.legend) && (
          <div
            style={{
              position: 'absolute',
              top: 8, right: 8, bottom: 8,   // bottom anchor so the box can't outgrow the canvas
              maxWidth: 260,
              padding: '6px 9px',
              background: 'var(--map-chrome-bg, rgba(20, 20, 22, 0.95))',
              border: '1px solid var(--map-border, #555)',
              borderRadius: 4,
              fontSize: PANEL_FONT,
              color: 'var(--map-text, #ddd)',
              zIndex: 5,
              overflowY: 'auto',              // scroll when content exceeds available height
              overscrollBehavior: 'contain',   // don't bubble wheel events to the map
            }}
          >
            {renderLegendBody()}
          </div>
        )}
      </div>
    </div>
  )
}
