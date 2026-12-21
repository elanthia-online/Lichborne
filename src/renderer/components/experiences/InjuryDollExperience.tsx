// Injuries Doll (Experience #4, DESIGN §34.9 / §32 G2) — the character as a
// pixel figure, front and back, with each wounded body part in its wound's
// colour and marked with cuts and blood, and healed parts carrying scars.
//
// A PURE VIEW. The figure comes from the rig (injuryDoll/dollRig.ts: race and
// gender → pixel paths, cached per body), the wound state from the game's
// injuries dialog through the shared `injuryStates` (injuryParse.ts, the same
// Lich-mirroring parse the Injuries panel and Overview card use — never a
// second copy, B224). Nothing here reads game text.
//
// How it draws:
//   • The figure's own colours (skin, hair, clothes) are its baked palette,
//     set on the root as custom properties; everything AROUND it, and the wound
//     colours, come from the theme (UX #9a). Each body part is one <g> whose
//     class carries its wound and scar rank; CSS turns that into a tint and a
//     coloured outline, so a theme change needs no redraw.
//   • Pixels stay square: the scale is a whole number of DEVICE pixels from
//     4× up (half steps below that), worked out from the measured stage (0×0
//     ignored — a hidden tab, pitfall #83). The figure is drawn at its own
//     cropped size (`rig.box`), so a slim body fills the space as well as a
//     Gor'Tog, and the two views go side by side or stacked, whichever is
//     larger.
//   • Marks (cuts, blood, tears, scars) are drawn after every part, so a drip
//     can fall over a neighbour.
//
//   • HEALTH (the `health` prop, the last reply; dollHealth.ts) adds what the
//     dialog doesn't say: blood running from a part bleeding outside (four
//     steps over the game's 22 bleeding levels, the level named in the list),
//     a bruise where it bleeds or is hurt inside, a bandage where a wound was
//     tended, and useless parts as the words say (a useless neck takes the
//     head; a stump arm ends at the elbow and a stump leg at the knee, raw or
//     healed; shattered is crushed, paralyzed greyed; the torso gets a hole
//     or cracks; an eye an empty socket or a blind white). dollHealth.ts.
//   • Hover lights a part (and a list chip lights its part): a state, so both
//     views and the list agree, drawn as a ring above the wound rings.
//
// Honesty rules:
//   • The game's dialog has three wound ranks and only the heavier scars, and
//     marks each part that is bleeding untended (its "tend" marker, verified
//     2026-12-08), but not how fast or whether inside or out. HEALTH says both,
//     but only when it is sent, so its detail is kept only while the dialog
//     still shows the part hurt, and the marker decides where blood runs
//     (dollHealth.ts withDialogBleeding). HEALTH bleeding alone is drawn only
//     while the game's Bleeding flag is on.
//   • DragonRealms has no feet but does have tails. The dialog is the same 15
//     slots for every race, so the tail reports through `rightFoot`, the slot
//     DR otherwise never fills (DR_TAIL_SLOT, injuryParse.ts; inferred, no
//     capture has a tail wound yet). Feet are drawn as part of the legs.
//   • An empty dialog is the normal state for an unhurt character (B422), so
//     the list says "No wounds." rather than waiting.
//
// Layout: the root anchors the em chain to --game-font-size (pitfall #58a);
// one list strip under the figure, one or two rows then scrollable (pitfall #109).
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import ContextMenu, { type CtxItem } from '../ContextMenu'
import { formatAgo } from '../../utils/formatAgo'
import type { ExperienceProps, InjurySource } from '../../experiences'
import { optionShown, experienceById } from '../../experiences'
import { injuryStates, injurySections, injuryPartLabel, DR_TAIL_SLOT, WOUND_LABEL, woundRankFromHealth } from '../../injuryParse'
import { buildDoll, woundMarks, healthMarks, lodgedMarks, ashPile, VIEW_PARTS, DOLL_W, type DollRig, type DollView, type DollPart, type DollLoss, type HealthMarkInput } from '../../injuryDoll/dollRig'
import { looksPalette, eyeOnSkin } from '../../injuryDoll/dollLooks'
import { bodyParams, raceFromGame, genderFromGame, DOLL_RACES, RACE_LABELS, type DollRace, type DollGender } from '../../injuryDoll/dollParams'
import { healthByPart, healthPartId, sourceWord, type LodgedItem } from '../../../shared/healthExtract'
import { reconcileHealth, withDialogBleeding, missingParts, healthMarkInput, hasHealthMarks, healthNotes, partLooks, uselessMark, HEALTH_LEVEL, type PartLook } from '../../injuryDoll/dollHealth'
import { iconArt, type StatusIcon } from '../../injuryDoll/dollIcons'
import { dollLayout, sceneFit } from '../../injuryDoll/dollLayout'
import { healthBand, SESSION_HEALTH_THRESHOLDS } from '../VitalsBar'
import '../../styles/experiences.css'

type PartState = { wound: number; scar: number }
const NO_HEALTH: Record<string, HealthMarkInput> = {}
const NO_LOOKS: Record<string, PartLook> = {}
const NO_LODGED: Record<string, LodgedItem[]> = {}
/** The body parts that must all be destroyed for ash (healthByPart ids). */
const ASH_PARTS = ['head', 'neck', 'rightEye', 'leftEye', 'chest', 'abdomen', 'back', 'rightArm', 'leftArm', 'rightHand', 'leftHand', 'rightLeg', 'leftLeg']
const NO_INPUT: HealthMarkInput = { bleed: 0, clotted: false, bandage: false, seep: false, bruise: 0 }

// How a useless part is drawn, for the list's tooltip.
function uselessNote(id: string, l: PartLook | undefined): string | undefined {
  if (!l) return undefined
  const name = label(id).toLowerCase()
  const lower = id.endsWith('Arm') ? 'at the elbow' : id.endsWith('Leg') ? 'at the knee' : 'at the wrist'
  switch (l.look) {
    case 'stump': return id === 'neck'
      ? 'HEALTH calls your neck useless, so the figure is drawn with no head.'
      : `HEALTH says your ${name} is ${l.healed ? 'a healed stump' : 'a stump'}, so the figure's ${name} ends ${lower}.`
    case 'crushed': return `HEALTH calls your ${name} useless (shattered or crushed), so it is drawn crushed.`
    case 'limp': return `HEALTH calls your ${name} useless (paralyzed or wasted), so it is drawn grey.`
    case 'hole': return `HEALTH says your ${name} is torn open, so it is drawn with ${l.healed ? 'a scarred-over hole' : 'a gaping hole'}.`
    case 'cracked': return `HEALTH says your ${name} is shattered inside, so it is drawn cracked and bruised.`
    case 'cavity': return `HEALTH says your ${name} is gone, so it is drawn as an empty socket.`
    case 'blind': return `HEALTH says your ${name} is blind, so it is drawn clouded white.`
  }
}

// The status icons beside the figure, and what each means (their tooltips).
const STATUS_TITLE: Record<StatusIcon, string> = {
  dead: 'You are dead.',
  stunned: "You are stunned. Commands won't go through until it wears off.",
  bleeding: 'You are bleeding. The injury window marks each part bleeding untended, and the figure draws it there; Refresh (HEALTH) adds how fast.',
  poisoned: "You are poisoned. It lasts until it is cured; the game doesn't say where on the body.",
  diseased: "You are diseased. It lasts until it is cured; the game doesn't say where on the body.",
  infected: 'Your wounds are infected.',
  burning: 'You are on fire.',
  // From the trap's spray line until 30 s after its last sizzle (GameWindow's acid state).
  acid: 'Acid is eating your armour.',
}

// The same icons while greyed out: what each one is waiting for.
const STATUS_OFF_TITLE: Record<StatusIcon, string> = {
  dead: 'Dead. Lights up when you die.',
  stunned: 'Stunned. Lights up while the game says you are stunned.',
  bleeding: 'Bleeding. Lights up while the game says you are bleeding.',
  poisoned: 'Poisoned. Lights up while the game says you are poisoned, or your last HEALTH does.',
  diseased: 'Diseased. Lights up while the game says you are diseased.',
  infected: 'Infection. Lights up when your HEALTH or LOOK says your wounds are infected; the game shows infection nowhere else.',
  burning: 'On fire. Lights up from the moment a part catches fire until the flames go out.',
  acid: 'Acid on your armour. Lights up when a box trap sprays you, and goes out when the sizzling stops.',
}

// One status icon, drawn on the doll's pixel grid at `px` CSS px per pixel.
// Off = the same art greyed out (UX #9: one artwork, two treatments), so the
// column never changes shape when a state comes or goes (Sekmeht, 2026-12-08).
function StatusIconArt({ icon, px, title, on = true }: { icon: StatusIcon; px: number; title?: string; on?: boolean }) {
  const a = iconArt(icon)
  const t = on ? (title ?? STATUS_TITLE[icon]) : STATUS_OFF_TITLE[icon]
  return (
    <svg className={`idoll-icon idoll-icon--${icon}${on ? '' : ' idoll-icon--off'}`} viewBox={`0 0 ${a.w} ${a.h}`} width={a.w * px} height={a.h * px}
      shapeRendering="crispEdges" role="img" aria-label={t}>
      <title>{t}</title>
      {a.layers.map(l => <path key={l.cls} className={`idoll-ic-${l.cls}`} d={l.d} />)}
    </svg>
  )
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// "Updated by": what last told the doll about your injuries, and how long ago.
const BY_LABEL: Record<InjurySource['by'], string> = { xml: 'Injuries XML', health: 'HEALTH', look: 'LOOK', perceive: 'PERCEIVE', healme: 'HEALME', tend: 'Tending', heal: 'Healing' }
const BY_TITLE: Record<InjurySource['by'], string> = {
  xml: "The game's injuries dialog. It is re-sent about once a minute while you are alive, but not after a death until you log in again; then HEALTH or LOOK is the only news.",
  health: 'Your HEALTH reply, which also rebuilt the wound list.',
  look: 'A LOOK at yourself, which also rebuilt the wound list.',
  perceive: "Your PERCEIVE HEALTH SELF (empaths), which lists every wound and scar, inside and out, and rebuilt the wound list. It has no bleeding table, so where you bleed comes from your last HEALTH and the injury window.",
  healme: 'HEALME ("You are healthy now!"), which cleared every wound.',
  tend: 'A tending line: a wound bandaged (by you or someone else), or a bandage soaking through. Only that bandage changed; Refresh reads the rest.',
  heal: 'A healing line: "The internal wounds to your … are fully healed." Those parts were cleared; Refresh reads the rest. ("… feel better" says no level, so it changes nothing.)',
}

// A leaf with its own clock, so only this label re-renders as the age ticks
// (pitfall #168). It wakes when the printed age next changes: every second for
// the first minute, then on each minute, then each hour. The tooltip gives a
// clock time, never the ticking age (pitfall #145).
function UpdatedBy({ by }: { by: InjurySource }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let t = 0
    const tick = () => {
      const n = Date.now()
      setNow(n)
      const age = Math.max(0, n - by.at)
      const step = age < 60_000 ? 1000 : age < 3_600_000 ? 60_000 : 3_600_000
      t = window.setTimeout(tick, step - (age % step) + 20)
    }
    tick()
    return () => clearTimeout(t)
  }, [by.at])
  return (
    <div className="idoll-updated" title={`${BY_TITLE[by.by]}${by.auto === 'hurt'
      ? ' Read by the doll itself when you started bleeding and the injury window showed no wound (⚙ Read HEALTH when hurt inside), with the reply hidden.'
      : by.auto === 'heal' ? ' Read by the doll itself when your Regenerate stopped naming inside wounds (⚙ Read HEALTH when hurt inside), with the reply hidden.'
      : by.auto === 'death' ? ' Read by the doll itself when you died (⚙ LOOK at yourself when you die), with the reply hidden: the game stops sending body parts at death.'
      : by.auto ? ' Read by the doll itself when it opened (⚙ Read HEALTH, INFO and LOOK when opened), with the reply hidden.' : ''} Last update at ${clock(by.at)}.`}>
      Updated by {BY_LABEL[by.by]}{by.auto === 'hurt' ? ' (hurt inside)' : by.auto === 'heal' ? ' (after healing)' : by.auto === 'death' ? ' (at death)' : by.auto ? ' (on open)' : ''} · {formatAgo(by.at, now)}
    </div>
  )
}

// Which side of the screen each of the character's sides is on, per view.
const SIDE_LABELS: Record<DollView, [string, string]> = { front: ['R', 'L'], back: ['L', 'R'] }

const SCAR_WORD = ['', 'light scar', 'moderate scar', 'heavy scar']

// The doll's part ids are the dialog's, except the tail ('tail', which the
// dialog reports as DR_TAIL_SLOT).
// ── Tending from the figure (Sekmeht, 2026-12-08) ──
// Clicking a part offers the game's TEND and UNWRAP for it. What the logs
// show (Knowledge.md, "Poison and fire"):
//   • a plain `tend my back` stays on that part: the outside first, then the
//     inside on the next use (Agan 17:17:24/25); a plain `unwrap my back` the
//     same (17:27:33 took only the back with the chest bandaged too);
//   • a side word at the end ignores the part: `tend my chest external` tended
//     the outside of the chest AND the back, `… internal` the inside of both
//     (17:26:14/16), i.e. TEND MY EXTERNAL / INTERNAL. Those are "Tend all";
//   • `tend my chest int`, `tend my int left hand`, `unwrap my int back` get
//     the help text, and `unwrap my back int` took the outside bandage.
// So the part's items are the plain commands, and since the game always does
// the outside first, each verb offers the ONE side it will act on next: the
// outside while it's open, then the inside.
const tendArea = (p: string) => p.replace(/([A-Z])/g, ' $1').toLowerCase()

// What a part has, per side, from the merged view (HEALTH, the window's
// marker, tending lines). Only open, untended bleeding can be tended ("That
// area is not bleeding.", "That area has already been tended to."); a marker
// with no HEALTH counts as outside (withDialogBleeding).
interface TendState {
  outside: boolean; inside: boolean; wrapOut: boolean; wrapIn: boolean
  /** The only evidence is the window's marker, which doesn't say which side:
   *  the item names no side (the game picks the outside first anyway). */
  sideUnknown?: boolean
}

/** Whole body: is anything bleeding untended on each side? null = we can't
 *  tell (no injuries window and no HEALTH yet, or the game says you bleed
 *  and nothing here explains it), so both stay offered. */
interface TendAll { external: boolean; internal: boolean }

function tendItems(p: string, t: TendState, all: TendAll | null, send: (cmd: string) => void): CtxItem[] {
  const area = tendArea(p)
  const items: CtxItem[] = []
  const tendSide = t.outside ? 'external' : t.inside ? 'internal' : null
  if (tendSide) items.push({ label: t.sideUnknown ? `Tend ${area}` : `Tend ${area} (${tendSide})`, onClick: () => send(`tend my ${area}`) })
  const wrapSide = t.wrapOut ? 'external' : t.wrapIn ? 'internal' : null
  if (wrapSide) items.push({ label: `Unwrap ${area} (${wrapSide})`, onClick: () => send(`unwrap my ${area}`) })
  if (items.length === 0) items.push({ label: `Nothing to tend on the ${area}`, onClick: () => {}, disabled: true })
  items.push({ label: null }, {
    label: 'Tend all',
    // Greyed with the reason in the label when nothing on that side bleeds
    // untended: the game only answers "There are no areas that are bleeding."
    // (Sekmeht, 2026-12-09). Objects always stays: a lodged item isn't in
    // what the doll knows. The menu has no tooltips, so the why is the label.
    submenu: [
      all && !all.external
        ? { label: 'External (nothing bleeding)', onClick: () => {}, disabled: true }
        : { label: 'External', onClick: () => send('tend my external') },
      all && !all.internal
        ? { label: 'Internal (nothing bleeding)', onClick: () => {}, disabled: true }
        : { label: 'Internal', onClick: () => send('tend my internal') },
      { label: 'Objects', onClick: () => send('tend my objects') },
    ],
  })
  return items
}

const label = (id: string) => (id === 'tail' ? 'Tail' : id === 'skin' ? 'Skin' : injuryPartLabel(id, 'DR'))

function partTitle(part: DollPart, st: PartState | undefined): string {
  const name = label(part)
  if (!st || (st.wound === 0 && st.scar === 0)) return `${name}: unhurt`
  if (st.wound > 0) return `${name}: ${WOUND_LABEL[st.wound].toLowerCase()} wound`
  return `${name}: ${SCAR_WORD[st.scar]}`
}

// One view of the figure. Hoisted to module scope (UX #4) and memo'd on its
// inputs: the paths are cached per body, so a render is cheap, but there is no
// reason to redo it for an unrelated prop change.
/** Grid pixels added round each eye for hover and click. */
const EYE_HIT_PAD = 2
/** The body list's moonskin entry: stored as this label (raceFromGame reads it
 *  as Rakash, the word moonskin draws the wolf-man form). */
const MOON_PICK = 'rakash-moonskin'
const MOON_LABEL = 'Rakash (moonskin)'

/** A disintegrated character: a heap of ash in place of the figure, in the
 *  same box so nothing around it moves (dollRig.ts ashPile). */
const AshFigure = memo(function AshFigure({ rig, view, scale, title }: { rig: DollRig; view: DollView; scale: number; title: string }) {
  const viewBox = `${rig.box.x} ${rig.box.y} ${rig.box.w} ${rig.box.h}`
  return (
    <div className="idoll-fig" style={{ width: rig.box.w * scale, height: rig.box.h * scale }} title={title}>
      <svg className="idoll-svg" viewBox={viewBox} width={rig.box.w * scale} height={rig.box.h * scale} shapeRendering="crispEdges" role="img" aria-label={title}>
        {ashPile(rig, view).map(m => <path key={m.kind} className={`idoll-ash idoll-ash-${m.kind}`} d={m.d} />)}
      </svg>
    </div>
  )
})

const DollFigure = memo(function DollFigure({ rig, view, states, scale, showMarks, showScars, health, lodged, notes, healed, limp, hover, onHover, onPick }: {
  rig: DollRig; view: DollView; states: Record<string, PartState>; scale: number
  showMarks: boolean; showScars: boolean
  health: Record<string, HealthMarkInput>
  /** Things stuck in each part (HEALTH's lodged line). */
  lodged: Record<string, LodgedItem[]>
  notes: Record<string, string[]>
  /** Stumps (keyed by the part they end) healed over: useless only as a scar. */
  healed: Record<string, boolean>
  /** Useless and paralyzed or wasted: drawn greyed. */
  limp: Record<string, boolean>
  hover: string | null
  onHover: (part: string | null) => void
  /** Click or right-click on a part, or Enter/Space on a focused one: the tend
   *  menu (`keyboard` puts focus in it). Stable (a useCallback). */
  onPick?: (part: string, x: number, y: number, keyboard?: boolean) => void
}) {
  const r = rig[view]
  const parts = VIEW_PARTS[view].filter(p => r.pixels[p])
  const byPart = (p: DollPart) => r.layers.filter(l => l.part === p)
  const outlines = (p: DollPart) => r.outlines.filter(o => o.part === p)
  const viewBox = `${rig.box.x} ${rig.box.y} ${rig.box.w} ${rig.box.h}`
  const w = rig.box.w * scale, h = rig.box.h * scale
  const ringed = parts.filter(p => (states[p]?.wound ?? 0) > 0 && r.rims[p])
  const severe = ringed.filter(p => states[p].wound >= 3)
  const hoverRim = hover ? r.rims[hover as DollPart] : undefined
  // Severe rings and the hover ring are drawn in their own small SVGs laid
  // over the figure. The severe pulse is a timer flipping `idoll--dim` on the
  // scene every 800 ms, which brightens THAT element through CSS: never a CSS
  // animation, which kept Chromium making frames for as long as a doll was open
  // (about 1% of a core in the renderer and the GPU each, measured 2026-12-08,
  // tmp-injury-doll/perf/idle.js; pitfall #205). The hover ring stays on top.
  return (
    <div className="idoll-fig" style={{ width: w, height: h }}>
    <svg
      className={`idoll-svg${onPick ? ' idoll-svg--tend' : ''}`}
      viewBox={viewBox}
      width={w}
      height={h}
      shapeRendering="crispEdges"
      role={onPick ? 'group' : 'img'}
      aria-label={view === 'front' ? 'Front view' : 'Back view'}
    >
      {r.ground && <path className="idoll-ground" d={r.ground} aria-hidden="true" />}
      {parts.map(p => {
        const st = states[p]
        const w = st?.wound ?? 0
        const s = w === 0 ? (showScars ? st?.scar ?? 0 : 0) : 0
        // Keyboard parity with the Tableau's figures (pitfall #142): Tab reaches
        // each part once (from the front; the back view only adds what the front
        // doesn't draw), focus lights it like hover, and Enter/Space opens the
        // same tend menu with focus in it. A keypress never tends by itself:
        // that still takes a choice in the menu (Sekmeht, 2026-12-11).
        const tabbable = !!onPick && (view === 'front' || !rig.front.pixels[p])
        return (
          <g key={p} className={`idoll-part idoll-w${w} idoll-sc${s}${limp[p] ? ' idoll-limp' : ''}${hover === p ? ' idoll-part--hover' : ''}`} data-part={p}
            onPointerEnter={() => onHover(p)} onPointerLeave={() => onHover(null)}
            {...(tabbable ? {
              role: 'button', tabIndex: 0, 'aria-haspopup': 'menu' as const, 'aria-label': `${label(p)}, tend options`,
              onFocus: () => onHover(p), onBlur: () => onHover(null),
              onKeyDown: (e: KeyboardEvent<SVGGElement>) => {
                if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                onPick!(p, r.left + r.width / 2, r.bottom, true)
              },
            } : {})}
            onClick={onPick ? (e => onPick(p, e.clientX, e.clientY)) : undefined}
            onContextMenu={onPick ? (e => { e.preventDefault(); onPick(p, e.clientX, e.clientY) }) : undefined}>
            <title>{notes[p]?.length && !(st?.wound || st?.scar)
              ? `${label(p)}: ${notes[p].join(' · ')}`
              : partTitle(p, st) + (notes[p]?.length ? ` · ${notes[p].join(' · ')}` : '')}{onPick ? ' (click to tend)' : ''}</title>
            {byPart(p).map(l => (
              <path key={l.mat + l.shade} className={`idoll-px idoll-m-${l.mat} idoll-sh-${l.shade}`} d={l.d} />
            ))}
            {outlines(p).map((o, i) => <path key={'o' + i} className={`idoll-ol idoll-m-${o.mat}${o.outer ? ' idoll-ol--outer' : ''}`} d={o.d} />)}
            {/* An eye is a pixel or two: give it two pixels more all round to
                point at and click (Sekmeht, 2026-12-09; one wasn't enough).
                Invisible; it sits over the head, which is drawn first, and
                stops at the middle of the face so the two eyes never overlap. */}
            {(p === 'rightEye' || p === 'leftEye') && (() => {
              const px = r.pixels[p]!
              const xs = px.map(q => q[0]), ys = px.map(q => q[1])
              const mid = DOLL_W / 2
              const onLeft = Math.max(...xs) < mid
              let x0 = Math.min(...xs) - EYE_HIT_PAD, x1 = Math.max(...xs) + 1 + EYE_HIT_PAD
              if (onLeft) x1 = Math.min(x1, mid); else x0 = Math.max(x0, mid)
              const y0 = Math.min(...ys) - EYE_HIT_PAD, y1 = Math.max(...ys) + 1 + EYE_HIT_PAD
              return <rect className="idoll-hit" x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
            })()}
          </g>
        )
      })}
      {/* Outlines that belong to no drawn part of this view (rare) still draw. */}
      {r.outlines.filter(o => !parts.includes(o.part)).map((o, i) => <path key={'x' + i} className={`idoll-ol idoll-m-${o.mat}${o.outer ? ' idoll-ol--outer' : ''}`} d={o.d} />)}
      {/* Where a missing part was: the raw end of the arm or neck, with bone. */}
      {(Object.keys(r.stumps) as DollPart[]).map(p => (
        <g key={'s' + p} className={`idoll-stump${healed[p] ? ' idoll-stump--healed' : ''}`} aria-hidden="true">
          <path className="idoll-stump-flesh" d={r.stumps[p]!.flesh} />
          <path className="idoll-stump-bone" d={r.stumps[p]!.bone} />
        </g>
      ))}
      {parts.map(p => {
        const st = states[p]
        if (!st) return null
        const w = showMarks ? st.wound : 0
        const s = st.wound === 0 && showScars ? st.scar : 0
        if (w === 0 && s === 0) return null
        return (
          <g key={'m' + p} className="idoll-marks" aria-hidden="true">
            {woundMarks(rig, view, p, w, s).map(m => <path key={m.kind} className={`idoll-mk idoll-mk-${m.kind}`} d={m.d} />)}
          </g>
        )
      })}
      {/* HEALTH: blood, clots, bandages and bruising, over the wound marks. */}
      {parts.filter(p => health[p]).map(p => (
        <g key={'h' + p} className="idoll-marks" aria-hidden="true">
          {healthMarks(rig, view, p, health[p]).map(m => <path key={m.kind} className={`idoll-hm idoll-hm-${m.kind}`} d={m.d} />)}
        </g>
      ))}
      {/* Lodged items (a crossbow bolt): a shaft sticking out of the part,
          longer the shallower it sits, fletched for an arrow or bolt. */}
      {parts.filter(p => lodged[p]).map(p => (
        <g key={'l' + p} className="idoll-marks" aria-hidden="true">
          {lodged[p].flatMap((l, i) => lodgedMarks(rig, view, p, l.depth, /\b(?:arrow|bolt|quarrel)s?\b/.test(l.item), i)
            .map(m => <path key={i + m.kind} className={`idoll-lg idoll-lg-${m.kind}`} d={m.d} />))}
        </g>
      ))}
      {/* A wounded part's ring in its wound colour, above every part so a part
          behind an arm (chest, back) or the head (neck) is still ringed whole,
          and above the cuts, blood and bandages so they can't break it up
          (2026-12-08 bug check). Worst last, so where two wounded parts meet
          the worse colour shows. Severe rings are in their own SVG on top. */}
      {/* A scarred part with no open wound: a DOTTED ring in the scar's rank
          colour. Scars are drawn as marks only on bare skin, so a scarred
          sleeve or leg showed nothing, and a heavy scar (a partially
          paralyzed hand) still costs you (Sekmeht, 2026-12-10). Dotted, and
          under the wound rings, so it reads quieter than a wound. */}
      {showScars && parts.filter(p => (states[p]?.wound ?? 0) === 0 && (states[p]?.scar ?? 0) > 0 && r.rimDots[p])
        .sort((a, b) => states[a].scar - states[b].scar)
        .map(p => <path key={'s' + p} className={`idoll-rim idoll-rim-sc${states[p].scar}`} d={r.rimDots[p]} />)}
      {ringed.filter(p => states[p].wound < 3)
        .sort((a, b) => states[a].wound - states[b].wound)
        .map(p => <path key={'r' + p} className={`idoll-rim idoll-rim-w${states[p].wound}`} d={r.rims[p]} />)}
    </svg>
    {severe.length > 0 && (
      <svg className="idoll-svg idoll-svg--severe" viewBox={viewBox} width={w} height={h} shapeRendering="crispEdges" aria-hidden="true">
        {severe.map(p => <path key={'r' + p} className="idoll-rim idoll-rim-w3" d={r.rims[p]} />)}
      </svg>
    )}
    {/* The hovered part's ring, above everything, so it stands out even on a
        part already ringed in its wound colour. */}
    {hoverRim && (
      <svg className="idoll-svg idoll-svg--hover" viewBox={viewBox} width={w} height={h} shapeRendering="crispEdges" aria-hidden="true">
        <path className="idoll-hover-rim" d={hoverRim} />
      </svg>
    )}
    </div>
  )
})

function InjuryDollExperience({ character, injuries, health, injuriesBy, healCheckAt, hurtCheckAt, acid, disintegratedAt, healthPct, body, onPickBody, indicators, hidden, onCommand, connected, settings, isActive }: ExperienceProps) {
  const def = experienceById('injurydoll')
  const shown = (id: string) => {
    const opt = def?.options?.find(o => o.id === id)
    return opt ? optionShown(hidden, opt) : true
  }
  const showBack = shown('back')
  const showBleeding = shown('bleeding')
  const showMissing = shown('missing')
  const bleedingOn = !!indicators.bleeding

  const race: DollRace = raceFromGame(body?.race) ?? 'human'
  const gender: DollGender = genderFromGame(body?.gender) ?? 'male'
  // Your own skin, hair and eyes (a LOOK at yourself), only while the doll
  // draws the race your INFO sheet names: a picked body keeps its race's own.
  const own = !!body?.looks && raceFromGame(body?.sheetRace) === race
  const looksKey = own ? JSON.stringify(body!.looks) : ''
  const ownLooks = useMemo(() => looksPalette(looksKey ? JSON.parse(looksKey) : null), [looksKey])
  // A Rakash in moonskin: the character's own body while the game says so, or
  // "Rakash (moonskin)" picked in the body list (to see it any time).
  const pickedMoon = race === 'rakash' && /moonskin/i.test(body?.race ?? '')
  const moon = pickedMoon || (race === 'rakash' && !!body?.moonskin && raceFromGame(body?.sheetRace) === 'rakash')
  const palette = useMemo(() => {
    const p = bodyParams(race, gender).palette
    // In moonskin the body is fur: its colour from a moonskin LOOK, else the
    // race's own until one is read. A Prydaen's coat is fur too.
    const skin = moon ? (ownLooks.fur ?? p.skin)
      : race === 'prydaen' ? (ownLooks.fur ?? ownLooks.skin ?? p.skin)
      : (ownLooks.skin ?? p.skin)
    // A two-colour coat ("a grey and white coat") paints its second colour on
    // the wolf's ruff and tail tip, and its masking ("… with grey masking") on
    // the muzzle (the markings there when no masking is named); with neither
    // they stay a paler fur.
    const furMark = moon ? ownLooks.furMark : undefined
    const furMask = moon ? ownLooks.furMask : undefined
    // A tiny eye with no outline vanishes on skin of the same brightness.
    return { ...p, skin, furMark, furMask, hair: ownLooks.hair ?? p.hair, eye: eyeOnSkin(ownLooks.eye ?? p.eye, skin) }
  }, [race, gender, ownLooks, moon])
  const states = useMemo(() => {
    const s = injuryStates(injuries ?? {})
    if (s[DR_TAIL_SLOT]) { s.tail = s[DR_TAIL_SLOT]; delete s[DR_TAIL_SLOT] }
    return s
  }, [injuries])

  // Where the game's window says you are bleeding untended (its "tend"
  // marker), in the doll's part ids.
  const tendIds = useMemo(() => {
    const s = new Set<string>()
    for (const [id, p] of Object.entries(injuries ?? {})) if (p.tend) s.add(id === DR_TAIL_SLOT ? 'tail' : id)
    return s
  }, [injuries])
  const hasDialog = Object.keys(injuries ?? {}).length > 0
  // Parts on fire (the fire lines, or HEALTH/LOOK's "Your neck is on fire."),
  // in the doll's part ids. Not while dead: the LOOK right after Agan died
  // burning (2026-12-08, 15:39:37) no longer said it, while a LOOK when alive
  // and burning did (16:04:24).
  const dead = !!indicators.dead
  const fireKey = dead ? '' : (health?.burning ?? []).map(healthPartId).filter(Boolean).join(',')
  const burning = useMemo(() => new Set(fireKey ? fireKey.split(',') : []), [fireKey])
  const showFire = shown('fire')
  // Hurt, and nothing on the doll says where (Sekmeht's second box trap,
  // 2026-12-10: health 100 → 89 and the Bleeding flag on, every injury window
  // after it all healthy). Inside wounds are only in HEALTH, LOOK or an
  // empath's PERCEIVE, so the doll says so and lights Refresh. Hidden again
  // once a reply read since then still found nothing.
  const anyWound = Object.values(states).some(s => s.wound > 0)
  const hurtNow = !dead && connected !== false && !anyWound
    && (bleedingOn || (healthPct != null && healthPct < 100))
  const [hurtSince, setHurtSince] = useState<number | null>(null)
  useEffect(() => { setHurtSince(hurtNow ? Date.now() : null) }, [hurtNow])
  // Or Regenerate healed inside wounds the doll doesn't know about
  // (GameWindow's hurtCheckAt): shown even with the bleeding stopped.
  const regenHurt = !dead && connected !== false && !anyWound && hurtCheckAt != null
    && !(health?.source && health.at >= hurtCheckAt)
  const hurtHint = (hurtNow && hurtSince != null && !(health?.source && health.at >= hurtSince)) || regenHurt
  // A Regenerate pulse named no inside wound the last reply still had: the
  // healing may be done, but a weaker cast skips wounded parts too, so the
  // doll asks rather than clears (GameWindow's healCheckAt). Until a newer reply.
  const healHint = !hurtHint && !dead && connected !== false && healCheckAt != null
    && !!health?.wounds.some(w => w.internal && !w.scar) && !(health.source && health.at >= healCheckAt)
  const hintText = hurtHint ? 'Hurt where the window can’t show' : healHint ? 'Healing may be done' : null
  // The last HEALTH reply, by part, kept only where the live dialog still
  // shows the part hurt (dollHealth.ts reconcileHealth), with the window's
  // bleeding marker folded in (withDialogBleeding).
  const hp = useMemo(() => withDialogBleeding(reconcileHealth(healthByPart(health), states), tendIds, hasDialog),
    [health, states, tendIds, hasDialog])
  // Useless parts as the words say (dollHealth.ts). All of it hangs on the
  // "Useless parts" layer: cuts, greying and the marks on the part.
  const allLooks = useMemo(() => partLooks(hp), [hp])
  const looks = showMissing ? allLooks : NO_LOOKS
  const missing = showMissing ? missingParts(hp) : []
  const missingKey = missing.join(',')
  const rig = useMemo(() => buildDoll(race, gender, missingKey ? (missingKey.split(',') as DollLoss[]) : [], ownLooks.hairShape, moon, ownLooks.face), [race, gender, missingKey, ownLooks.hairShape, moon, ownLooks.face])
  const healthInputs = useMemo(() => {
    if (!showBleeding && looks === NO_LOOKS && !(showFire && burning.size)) return NO_HEALTH
    const out: Record<string, HealthMarkInput> = {}
    if (showFire) for (const id of burning) out[id] = { ...NO_INPUT, fire: true }
    for (const [id, p] of Object.entries(hp)) {
      if (id === 'nerves') continue   // the whole body: the nerve outline, not marks
      // A part the window marks is bleeding whatever the Bleeding flag says
      // (the flag goes off at death; the corpse still bleeds, LOOK says so).
      const base = showBleeding ? healthMarkInput(p, bleedingOn || tendIds.has(id)) : NO_INPUT
      const u = uselessMark(looks[id])
      const m0 = u ? { ...base, useless: u } : base
      const m = showFire && burning.has(id) ? { ...m0, fire: true } : m0
      if (hasHealthMarks(m)) out[id] = m
    }
    return out
  }, [hp, bleedingOn, showBleeding, looks, tendIds, showFire, burning])
  // Things stuck in you (HEALTH's lodged line), by doll part. Cleared by the
  // removal line as it happens (GameWindow, healthExtract applyRemove).
  const lodged = useMemo(() => {
    const out: Record<string, LodgedItem[]> = {}
    for (const l of health?.lodged ?? []) { const id = healthPartId(l.part); if (id) (out[id] ??= []).push(l) }
    return out
  }, [health])
  const notes = useMemo(() => {
    const out: Record<string, string[]> = {}
    for (const [id, p] of Object.entries(hp)) { if (id === 'nerves') continue; const n = healthNotes(p, bleedingOn || tendIds.has(id), id); if (n.length) out[id] = n }
    for (const id of burning) (out[id] ??= []).unshift('on fire')
    for (const [id, items] of Object.entries(lodged)) for (const l of items) (out[id] ??= []).push(`${l.item} lodged ${l.depthWord} (tend to pull it out)`)
    const acidId = acid?.part ? healthPartId(acid.part) : null
    if (acidId) (out[acidId] ??= []).push('acid eating the armour here')
    return out
  }, [hp, bleedingOn, tendIds, burning, lodged, acid])
  // Nerve damage: the dialog's nerve slot, or HEALTH's inside-skin wording
  // (healthByPart's 'nerves'), whichever is worse. The dialog's slot stayed
  // healthy while HEALTH said "partial paralysis of the entire body" (Agan,
  // 2026-12-08), so HEALTH is the signal that actually arrives. Its 8 levels
  // map onto the 3 ranks with injuryParse's (partly inferred) table.
  const nerveFromHealth = hp.nerves ? woundRankFromHealth(Math.max(hp.nerves.internal, hp.nerves.external)) : 0
  const nerve = Math.max(states.nsys?.wound ?? 0, nerveFromHealth)
  const nerveTitle = 'Nerve damage affects the whole body.'
    + (nerveFromHealth > (states.nsys?.wound ?? 0) && health?.source
      ? ` From your last ${sourceWord(health)} (${clock(health.at)}): ${HEALTH_LEVEL[Math.max(hp.nerves!.internal, hp.nerves!.external)]}. The injury window doesn't report it.`
      : '')
  // The figure's hover tips: everything the wound list says about a part, so
  // the list can stay off (Sekmeht: the chips were distracting and moved the
  // figure). A part HEALTH hurts that the dialog doesn't, its useless note,
  // and nerve damage, which is the whole body. A hand cut off isn't drawn, so
  // its note rides on its arm.
  const tips = useMemo(() => {
    const out: Record<string, string[]> = {}
    const add = (id: string, t: string) => { (out[id] ??= []).push(t) }
    for (const [id, p] of Object.entries(hp)) {
      if (id === 'nerves') continue   // added to every part below
      const lvl = Math.max(p.external, p.internal)
      if (!(states[id]?.wound > 0) && lvl > 0 && !p.useless) add(id, `${HEALTH_LEVEL[lvl]} (from your last HEALTH)`)
      // Kept for an inside wound the injury window doesn't show
      // (injuryParse.ts withInsideWounds).
      if (states[id]?.inside && health) add(id, states[id].wound > 0
        ? `inside wound: ${HEALTH_LEVEL[p.internal]}, from your last ${sourceWord(health)} (${clock(health.at)}); the injury window doesn't show inside wounds`
        : `inside scar: ${HEALTH_LEVEL[p.scarInternal]}, from your last ${sourceWord(health)} (${clock(health.at)}); the injury window doesn't show inside scars`)
    }
    for (const [id, n] of Object.entries(notes)) for (const t of n) add(id, t)
    for (const [id, l] of Object.entries(looks)) {
      const t = uselessNote(id, l)
      if (!t) continue
      add(l.look === 'stump' && id.endsWith('Hand') ? id.replace('Hand', 'Arm') : id, t)
    }
    if (nerve > 0) for (const id of new Set([...VIEW_PARTS.front, ...VIEW_PARTS.back])) add(id, `nerve damage (${WOUND_LABEL[nerve].toLowerCase()}, whole body)`)
    return out
  }, [hp, states, notes, looks, nerve, health])
  // Stumps are keyed by the part they end: the neck (no head), an arm (its
  // forearm or just its hand gone), a leg. Healed over when only a scar made
  // it useless ("an ugly flesh stump for a right arm").
  const healed = useMemo(() => {
    const out: Record<string, boolean> = {}
    const lk = (id: string) => looks[id]?.look === 'stump' && looks[id].healed
    if (lk('neck')) out.neck = true
    for (const side of ['right', 'left']) {
      const arm = side + 'Arm', hand = side + 'Hand', leg = side + 'Leg'
      if (looks[arm]?.look === 'stump' ? lk(arm) : lk(hand)) out[arm] = true
      if (lk(leg)) out[leg] = true
    }
    return out
  }, [looks])
  const limp = useMemo(() => {
    const out: Record<string, boolean> = {}
    for (const [id, l] of Object.entries(looks)) if (l.look === 'limp') out[id] = true
    return out
  }, [looks])
  // One hovered part, shared by both views and the list (hovering a chip
  // lights its part on the figure).
  const [hover, setHover] = useState<string | null>(null)
  // The tend menu: which part, where it opened. Only while connected.
  const [tendMenu, setTendMenu] = useState<{ part: string; x: number; y: number; keyboard: boolean } | null>(null)
  const canTend = !!onCommand && connected !== false
  const onPick = useCallback((part: string, x: number, y: number, keyboard = false) => setTendMenu({ part, x, y, keyboard }), [])
  const closeTendMenu = useCallback(() => setTendMenu(null), [])
  // Portaled to <body>: don't leave it over another character's window.
  useEffect(() => { if (!isActive || !canTend) setTendMenu(null) }, [isActive, canTend])

  // ── Measure the stage ──
  const stageRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0, font: 12 })
  // The scene's text size factor (dollLayout.ts sceneFit), set from the scene's
  // own size below. The stage is re-measured when it changes: its font (the
  // view labels' height in the layout) changes with it.
  const [fit, setFit] = useState(1)
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (w === 0 || h === 0) return   // a hidden tab measures 0×0: keep the last size
      const font = parseFloat(getComputedStyle(el).fontSize) || 12
      setSize(prev => (prev.w === w && prev.h === h && prev.font === font ? prev : { w, h, font }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])
  const views: DollView[] = showBack ? ['front', 'back'] : ['front']

  // ── The list: wounds worst first, then scars, in body order within a rank ──
  // The tail is listed even for a tailless race: if the game reports it, show it.
  const order = injurySections('DR').flatMap(s => s.ids).map(id => (id === DR_TAIL_SLOT ? 'tail' : id))
  const wounds = order.filter(id => states[id]?.wound > 0 && id !== 'nsys')
    .sort((a, b) => states[b].wound - states[a].wound)
  const scars = order.filter(id => (states[id]?.wound ?? 0) === 0 && (states[id]?.scar ?? 0) > 0 && !notes[id])
  // Parts HEALTH has something to say about that the dialog doesn't list as a
  // wound (skin; or anything, while the dialog is empty). Worst first.
  // A part can have NOTES and no HEALTH entry: a bolt still lodged in a part
  // whose wounds have healed (Sekmeht, 2026-12-10: reading hp[id] there threw
  // during render and blanked the whole window). So every read is guarded.
  const hpLevel = (id: string) => Math.max(hp[id]?.external ?? 0, hp[id]?.internal ?? 0)
  const extra = Object.keys(notes).concat(Object.keys(hp).filter(id => !notes[id]))
    .filter((id, i, a) => a.indexOf(id) === i && !wounds.includes(id) && id !== 'nsys' && id !== 'nerves'
      && (notes[id] || hpLevel(id) > 0))
    .sort((a, b) => hpLevel(b) - hpLevel(a))
  // The flag, or the window marking a part (the flag goes off at death while
  // the corpse still bleeds: LOOK says so).
  const bleeding = bleedingOn || tendIds.size > 0
  const chipHover = (id: string) => ({ onMouseEnter: () => setHover(id), onMouseLeave: () => setHover(null) })
  const chipNotes = (id: string) => (notes[id]?.length ? ` · ${notes[id].join(' · ')}` : '')
  // Poison and disease are whole-body flags like Bleeding (the same icons the
  // Icon Bar shows): chips, never a guess at a body part. Poison also from
  // HEALTH: the game's Poisoned flag stayed off while HEALTH said "You have a
  // critically poisoned chest." (Agan, 2026-12-08), like infection. HEALTH's
  // own words go in the tooltip.
  const poisonFromHealth = !!health?.poisoned
  const poisoned = !!indicators.poisoned || poisonFromHealth
  const poisonTitle = poisonFromHealth && health
    ? `${(health.poisonLines ?? []).join(' ')} (your ${sourceWord(health)} at ${clock(health.at)}). The game's own Poisoned flag doesn't always come on, so this stays until a newer HEALTH no longer says it, or HEALME.`
    : undefined
  // Disease: the game's Diseased flag (never seen to come on), or the text:
  // "You are diseased!" and HEALTH's "covered in open oozing sores"
  // (Sekmeht's box trap, 2026-12-10). Until a newer HEALTH or PERCEIVE no
  // longer says it.
  const diseaseFromHealth = !!health?.diseased
  const diseased = !!indicators.diseased || diseaseFromHealth
  const diseaseTitle = diseaseFromHealth && health
    ? (health.source
      ? `Your ${sourceWord(health)} at ${clock(health.at)} said you are covered in open oozing sores. The game's own Diseased flag doesn't come on for it, so this stays until a newer HEALTH or LOOK no longer says it, or HEALME.`
      : 'The game said you are diseased ("You are diseased!", or a disease you took from a patient). Refresh (HEALTH) shows it as open oozing sores; it stays until a HEALTH or LOOK no longer says it, a cure says it is gone, or HEALME.')
    : undefined
  // Infection: the game's Diseased flag stayed off for infected wounds
  // (Agan's capture, 2026-12-08), so only HEALTH or LOOK says it. Shown until
  // a newer reply no longer does (Sekmeht: a bacterium, apart from Diseased).
  const infected = !!health?.infected
  // Whole-body states as icons beside the figure, worst first. The figure
  // stays in full colour when dead (Sekmeht): the skull says it instead.
  // All eight are always drawn, greyed until they apply, so one coming or
  // going never shifts the others (Sekmeht, 2026-12-08). Stunned sits under
  // the skull (Sekmeht, 2026-12-10) and reads the game's own Stunned flag.
  // Ash, the final state (Sekmeht, 2026-12-10): only after "* Sekmeht just
  // disintegrated!", and only while the body is still completely destroyed,
  // i.e. nothing newer has come, or the newer reply still has every body part
  // at the useless level (his LOOK after the disintegration did). An empath
  // can heal a corpse, so once anything heals (a heal line, a reply that
  // isn't all useless) the destroyed figure comes back: stumps, holes, empty
  // sockets, healing from there. All parts useless WITHOUT the message is
  // just that figure, never ash.
  const rawParts = useMemo(() => healthByPart(health), [health])
  const allGone = !!health && ASH_PARTS.every(id => Math.max(rawParts[id]?.external ?? 0, rawParts[id]?.internal ?? 0) >= 8)
  const newerNews = disintegratedAt != null && ((health?.at ?? 0) > disintegratedAt
    || (injuriesBy != null && injuriesBy.at > disintegratedAt && (injuriesBy.by === 'heal' || injuriesBy.by === 'tend')))
  const ash = dead && disintegratedAt != null && (!newerNews || allGone)
  const ashTitle = 'Disintegrated: nothing is left but ash. Once the body starts to heal (an empath, herbs), it comes back as what is left of it.'
  const onFire = burning.size > 0
  const stunned = !!indicators.stunned
  // Acid: lit from a box trap's spray until its sizzles stop (GameWindow).
  const acidOn = !!acid && !dead
  const statusOn: Record<'dead' | 'stunned' | 'bleeding' | 'burning' | 'acid' | 'poisoned' | 'diseased' | 'infected', boolean> = { dead, stunned, bleeding, burning: onFire, acid: acidOn, poisoned, diseased, infected }
  const statusIcons: StatusIcon[] = shown('status')
    ? ['dead', 'stunned', 'bleeding', 'burning', 'acid', 'poisoned', 'diseased', 'infected']
    : []
  const acidTitle = acidOn
    ? `Acid is eating the armour on your ${acid!.part ?? 'body'}. The game says so only with the spray and a sizzle every 20 seconds, never when it stops, so this goes out when a sizzle is overdue.`
    : undefined
  const fireTitle = onFire
    ? `Your ${[...burning].map(id => injuryPartLabel(id === 'tail' ? DR_TAIL_SLOT : id, 'DR').toLowerCase()).join(' and ')} ${burning.size > 1 ? 'are' : 'is'} on fire, until "The flames extinguish themselves."`
    : undefined
  const infectedTitle = health
    ? `Your ${sourceWord(health)} at ${clock(health.at)} said your wounds are infected. The game shows infection only there, so this stays until a newer HEALTH or LOOK no longer says it.`
    : undefined
  // Icon pixels a little smaller than the figure's, still whole device pixels.
  const dprNow = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
  const iconPxAt = (s: number) => Math.max(1, Math.round(s * dprNow * 0.6)) / dprNow
  // The figure's size and where the icons go, so they never sit on it
  // (dollLayout.ts: one column, else split between the top corners, else a
  // slightly smaller figure).
  const layout = size.w > 0
    ? dollLayout(rig, size.w, size.h, views.length, size.font,
        s => statusIcons.map(k => { const a = iconArt(k), px = iconPxAt(s); return { w: a.w * px, h: a.h * px } }), dprNow)
    : null
  const scale = layout?.scale ?? 0
  const stacked = layout?.stacked ?? false
  const iconPx = iconPxAt(scale)
  const iconCol = (icons: StatusIcon[], where: 'left' | 'right' | 'top') => (
    <div className={`idoll-status${where === 'left' ? '' : ` idoll-status--${where}`}`} aria-label={where === 'right' ? undefined : 'Status'}>
      {icons.map(k => <StatusIconArt key={k} icon={k} px={iconPx} on={statusOn[k as keyof typeof statusOn]}
        title={k === 'infected' ? infectedTitle : k === 'poisoned' ? poisonTitle : k === 'burning' ? fireTitle : k === 'acid' && acidOn ? acidTitle : k === 'diseased' ? diseaseTitle : undefined} />)}
    </div>
  )

  const rootStyle = {
    '--idoll-skin': palette.skin, '--idoll-hair': palette.hair, '--idoll-tunic': palette.tunic,
    '--idoll-pants': palette.pants, '--idoll-boot': palette.boot, '--idoll-belt': palette.belt,
    '--idoll-buckle': palette.buckle, '--idoll-eye': palette.eye, '--idoll-mouth': palette.mouth,
    ...(palette.furMark ? { '--idoll-mark': palette.furMark } : {}),
    ...(palette.furMask ? { '--idoll-mask': palette.furMask } : {}),
    '--idoll-fit': fit,
  } as CSSProperties

  // The severe-wound pulse: a timer flips one class on the scene twice a
  // cycle, and CSS dims the severe rings' own SVG (.idoll-svg--severe) while
  // it is on. Measured against a CSS animation (2026-12-08,
  // tmp-injury-doll/perf/idle.js): ANY infinite CSS animation, even a
  // composited opacity one in steps, kept Chromium producing frames, about 1%
  // of a core in the renderer and 1% in the GPU process per open doll; the
  // timer is about a third of that. It runs only while a severe wound is shown
  // with the layer on, writes the DOM directly (no React render), and skips
  // while the window is minimized or epilepsy-safe is on.
  const sceneRef = useRef<HTMLDivElement>(null)
  // The text follows the window: measure the whole scene (its size is the
  // window's, whatever is inside) and set the factor. A hidden tab measures 0×0
  // and keeps the last one.
  useLayoutEffect(() => {
    const el = sceneRef.current
    if (!el) return
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (w === 0 || h === 0) return
      const f = sceneFit(w, h)
      setFit(prev => (prev === f ? prev : f))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Only while a severe ring is actually drawn: a severe back with the back
  // view off, or a part this body has no pixels for, has nothing to blink.
  const pulseOn = shown('pulse') && shown('tint') && !settings?.epilepsySafe
    && views.some(v => VIEW_PARTS[v].some(p => (states[p]?.wound ?? 0) >= 3 && !!rig[v].rims[p]))
  useEffect(() => {
    const el = sceneRef.current
    if (!pulseOn || !el) return
    const root = document.documentElement
    let dim = false
    const id = window.setInterval(() => {
      const still = root.dataset.windowHidden === 'true' || root.dataset.epilepsySafe === 'true'
      dim = still ? false : !dim
      el.classList.toggle('idoll--dim', dim)
    }, 800)
    return () => { clearInterval(id); el.classList.remove('idoll--dim') }
  }, [pulseOn])
  // The eyes in the ash blink now and then: a timer adds `idoll-ash--blink` to
  // the scene for 160 ms every 3.5–7 s (Sekmeht, 2026-12-11). Not while the
  // window is minimized or epilepsy-safe is on, where the eyes just stay open.
  const blinkOn = ash && !settings?.epilepsySafe
  useEffect(() => {
    const el = sceneRef.current
    if (!blinkOn || !el) return
    const root = document.documentElement
    let t = 0, t2 = 0
    const next = () => {
      t = window.setTimeout(() => {
        const still = root.dataset.windowHidden === 'true' || root.dataset.epilepsySafe === 'true'
        if (!still) {
          el.classList.add('idoll-ash--blink')
          t2 = window.setTimeout(() => el.classList.remove('idoll-ash--blink'), 160)
        }
        next()
      }, 3500 + Math.random() * 3500)
    }
    next()
    return () => { clearTimeout(t); clearTimeout(t2); el.classList.remove('idoll-ash--blink') }
  }, [blinkOn])

  const cls = [
    'idoll-scene',
    shown('tint') ? '' : 'idoll--notint',
    shown('nerves') && nerve > 0 ? `idoll--nerve idoll--nerve${nerve}` : '',
    dead ? 'idoll--dead' : '',
    palette.furMark ? 'idoll--marked' : '',
    palette.furMask ? 'idoll--masked' : '',
  ].filter(Boolean).join(' ')

  return (
    // Leaving the doll clears the hover: a chip or part that unmounts under
    // the pointer (a wound healing) never gets its own leave event.
    <div ref={sceneRef} className={cls} style={rootStyle} onMouseLeave={() => setHover(null)}>
      {onPickBody && (shown('picker') || !body?.race) && (() => {
        // INFO starts it; a pick changes it (Sekmeht, 2026-12-08). "Use INFO"
        // shows only when the drawn body isn't the sheet's, or no sheet is known.
        const sheetRace = raceFromGame(body?.sheetRace)
        const sheetGender = genderFromGame(body?.sheetGender)
        const known = !!sheetRace && !!sheetGender
        const onSheet = known && sheetRace === race && sheetGender === gender && !pickedMoon
        const g = (v: DollGender) => (v === 'female' ? 'Female' : 'Male')
        return (
          <div className="idoll-pick" title={known
            ? `The figure takes its shape from your race and gender. Your INFO sheet says ${RACE_LABELS[sheetRace!]}, ${sheetGender}; pick another body here to draw that instead.`
            : 'The figure takes its shape from your race and gender. Your INFO sheet sets them; until it has been seen, pick them here.'}>
            <span className="idoll-pick-label">Body</span>
            <select className="idoll-pick-select" value={pickedMoon ? MOON_PICK : race} aria-label="Race"
              onChange={e => onPickBody(e.target.value === MOON_PICK ? MOON_LABEL : RACE_LABELS[e.target.value as DollRace], g(gender))}>
              {DOLL_RACES.flatMap(r => r === 'rakash'
                ? [<option key={r} value={r}>{RACE_LABELS[r]}</option>, <option key={MOON_PICK} value={MOON_PICK}>{MOON_LABEL}</option>]
                : [<option key={r} value={r}>{RACE_LABELS[r]}</option>])}
            </select>
            <select className="idoll-pick-select" value={gender} aria-label="Gender"
              onChange={e => onPickBody(pickedMoon ? MOON_LABEL : RACE_LABELS[race], g(e.target.value as DollGender))}>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
            {moon && !pickedMoon && (
              <span className="idoll-pick-label" title="In moonskin while Katamba is full: fur, a muzzle, fangs and claws. The game's own lines change it, and so does a LOOK at yourself.">
                Moonskin
              </span>
            )}
            {known && !onSheet && (
              <button type="button" className="idoll-pick-info" onClick={() => onPickBody(RACE_LABELS[sheetRace!], g(sheetGender!))}
                title={`Draw the body your INFO sheet names: ${RACE_LABELS[sheetRace!]}, ${sheetGender}.`}>
                Use INFO
              </button>
            )}
            {!known && onCommand && (
              <button type="button" className="idoll-pick-info" onClick={() => onCommand('info')}
                title="Send INFO: your character sheet names your race and gender, and the figure follows it.">
                Use INFO
              </button>
            )}
          </div>
        )
      })()}
      {/* Top right: what last updated the doll, with Refresh on the
          line under it (Sekmeht, 2026-12-08). The game's dialog only gives
          each part's wound level; HEALTH (LOOK while dead, when HEALTH is
          refused with "You are a ghost!") fills in bleeding, bandages, inside
          wounds and infection, so the button is named for what it does.
          Always rendered, one line each, so a reply can never move the figure. */}
      {(onCommand || shown('updated')) && (
        <div className="idoll-top">
          {/* Disconnected: the age stops (no clock runs), since nothing can
              update the doll until you reconnect (Sekmeht, 2026-12-08). */}
          {shown('updated') && (connected === false
            ? <span className="idoll-updated" title="The connection dropped, so nothing can update your injuries until you reconnect.">
                {injuriesBy ? `Disconnected · last update by ${BY_LABEL[injuriesBy.by]} at ${clock(injuriesBy.at)}` : 'Disconnected'}
              </span>
            : injuriesBy
              ? <UpdatedBy by={injuriesBy} />
              : <span className="idoll-updated" title="Nothing has updated your injuries since you connected.">No update yet</span>)}
          {onCommand && (
            <div className="idoll-refresh-row">
            {/* On the Refresh line, never a line of its own, so it can't move
                the figure; cut short with "…" when the panel is narrow. */}
            {hintText && (
              <span className="idoll-hurt-hint"
                title={(hurtHint
                  ? 'You are ' + (bleedingOn ? 'bleeding' : 'hurt') + ', but the game’s injury window shows no wound. Inside wounds (a box trap, a concussion) never appear there; only HEALTH, LOOK or an empath’s PERCEIVE says where they are. Press Refresh to read HEALTH.'
                  : 'Your Regenerate stopped naming inside wounds, so they may be healed, but the game didn’t say so and the injury window can’t show inside wounds. The doll keeps them until HEALTH says otherwise: press Refresh to check.')
                  + (shown('autoread') ? ' (⚙ Read HEALTH when hurt inside is on: the doll checks by itself.)' : ' Or turn on ⚙ Read HEALTH when hurt inside to have the doll check by itself.')}>
                {hintText}
              </span>
            )}
            <button type="button" className={`idoll-health-btn${hintText ? ' idoll-health-btn--lit' : ''}`} disabled={connected === false}
              onClick={() => onCommand(dead ? `look ${character}` : 'health')}
              title={connected === false ? 'Not connected: reconnect to read your injuries again.' : (dead
                ? `Send LOOK ${character}. While you are dead the game refuses HEALTH, but LOOK lists your wounds and infection, and the figure draws them. LOOK has no bleeding table, so bandages and bleeding stay as they were.`
                : 'Send HEALTH. The injuries dialog only gives the level of each wound; HEALTH adds where you bleed, what is bandaged, what is hurt inside, which parts are useless and whether your wounds are infected. While you are dead this sends LOOK instead.')
                + (health?.source ? ` Last read from ${sourceWord(health)} at ${clock(health.at)}.` : ' Not read since you connected.')
                + (shown('autohealth') ? ' The doll also reads it once by itself when it opens.' : '')}>
              Refresh
            </button>
            </div>
          )}
        </div>
      )}
      <div ref={stageRef} className={`idoll-stage${stacked ? ' idoll-stage--stacked' : ''}`}
        style={layout?.topReserve ? { paddingTop: layout.topReserve } : undefined}>
        {scale > 0 && statusIcons.length > 0 && layout && iconCol(statusIcons.slice(0, layout.leftCount), layout.place === 'top' ? 'top' : 'left')}
        {scale > 0 && layout && layout.leftCount < statusIcons.length && iconCol(statusIcons.slice(layout.leftCount), 'right')}
        {scale > 0 && views.map(v => (
          <div key={v} className="idoll-view">
            {ash
              ? <AshFigure rig={rig} view={v} scale={scale} title={ashTitle} />
              : <DollFigure rig={rig} view={v} states={states} scale={scale}
                  showMarks={shown('marks')} showScars={shown('scars')}
                  health={healthInputs} lodged={shown('marks') ? lodged : NO_LODGED} notes={tips} healed={healed} limp={limp} hover={hover} onHover={setHover}
                  onPick={canTend ? onPick : undefined} />}
            <div className="idoll-view-label" style={{ width: rig.box.w * scale }}>
              <span className="idoll-side" title="The character's right side">{SIDE_LABELS[v][0]}</span>
              <span>{v === 'front' ? 'Front' : 'Back'}</span>
              <span className="idoll-side" title="The character's left side">{SIDE_LABELS[v][1]}</span>
            </div>
          </div>
        ))}
      </div>
      {/* The health bar spans the width (Sekmeht, 2026-12-07). It uses the
          vitals bar's own classes and colour bands (healthBand, the same
          thresholds), so the two bars can never disagree. */}
      {shown('healthbar') && healthPct != null && (
        <div className="idoll-healthbar" title={`Health ${healthPct}%`}>
          <div className="vital-bar">
            <div className="vital-track">
              <div className={`vital-fill vital-fill--health-${healthBand(healthPct, SESSION_HEALTH_THRESHOLDS)}`}
                style={{ width: `${Math.max(0, Math.min(100, healthPct))}%` }} />
            </div>
            <span className="vital-text">Health {healthPct}%</span>
          </div>
        </div>
      )}
      {shown('list') && (
        <div className="idoll-list">
          {dead && <span className="idoll-chip idoll-chip--dead">Dead</span>}
          {bleeding && <span className="idoll-chip idoll-chip--bleed" title={STATUS_TITLE.bleeding}>Bleeding</span>}
          {poisoned && <span className="idoll-chip idoll-chip--poison" title={poisonTitle ?? STATUS_TITLE.poisoned}>Poisoned</span>}
          {diseased && <span className="idoll-chip idoll-chip--disease" title={diseaseTitle ?? "You are diseased. It lasts until it is cured; the game doesn't say where on the body."}>Diseased</span>}
          {infected && <span className="idoll-chip idoll-chip--disease" title={infectedTitle}>Infected</span>}
          {nerve > 0 && <span className="idoll-chip idoll-chip--nerve" title={nerveTitle}>Nerves · {WOUND_LABEL[nerve].toLowerCase()}</span>}
          {wounds.map(id => (
            <span key={id} className={`idoll-chip idoll-chip--w${states[id].wound}${hover === id ? ' idoll-chip--hover' : ''}`}
              title={uselessNote(id, allLooks[id])} {...chipHover(id)}>
              {label(id)} · {WOUND_LABEL[states[id].wound].toLowerCase()}{chipNotes(id)}
            </span>
          ))}
          {extra.map(id => {
            const useless = !!hp[id]?.useless
            const lvl = Math.max(hpLevel(id), useless ? 8 : 0)
            return (
              <span key={'x' + id} className={`idoll-chip idoll-chip--health${hover === id ? ' idoll-chip--hover' : ''}`}
                title={(allLooks[id] ? uselessNote(id, allLooks[id]) + ' ' : '') + 'From your last HEALTH.'} {...chipHover(id)}>
                {label(id)}{lvl > 0 && !useless ? ` · ${HEALTH_LEVEL[lvl]}` : ''}{/* The scar list skips a part with notes (`scars` above), so its scar shows here instead. */}{shown('scars') && notes[id] && (states[id]?.scar ?? 0) > 0 && !(states[id]?.wound) ? ` · ${SCAR_WORD[states[id].scar]}` : ''}{chipNotes(id)}
              </span>
            )
          })}
          {shown('scars') && scars.map(id => (
            <span key={id} className={`idoll-chip idoll-chip--scar${hover === id ? ' idoll-chip--hover' : ''}`} {...chipHover(id)}>{label(id)} · {SCAR_WORD[states[id].scar]}</span>
          ))}
          {wounds.length === 0 && extra.length === 0 && nerve === 0 && !dead && (
            <span className="idoll-clear" title="Wounds appear here as the game reports them.">No wounds.</span>
          )}
        </div>
      )}
      {tendMenu && onCommand && (() => {
        // Bandaged, outside or in, per the last HEALTH and the tending lines
        // since (UNWRAP takes the outside one first, the game's help says).
        const p = hp[tendMenu.part]
        const e = p?.bleedExternal, i = p?.bleedInternal
        const t: TendState = {
          outside: !!(e && e.bleeding && !e.tended),
          inside: !!(i && i.bleeding && !i.tended),
          wrapOut: !!e?.tended,
          wrapIn: !!i?.tended,
          sideUnknown: !!(e?.fromDialog && !i),
        }
        // The same picture, over every part (hp already folds in the
        // window's bleeding marker).
        let ext = false, int = false
        // Not the skin: it can't be tended (Sekmeht, 2026-12-10: HEALTH's
        // table had "skin slight" after a lightning trap), so a skin bleed
        // alone must not offer "Tend all ▸ External".
        for (const [qid, q] of Object.entries(hp)) {
          if (qid === 'skin' || qid === 'nerves') continue
          if (q?.bleedExternal?.bleeding && !q.bleedExternal.tended) ext = true
          if (q?.bleedInternal?.bleeding && !q.bleedInternal.tended) int = true
          // Only the window's marker, which doesn't say which side: drawn as
          // the outside, but it may be the inside (bug check), so both.
          if (q?.bleedExternal?.fromDialog && !q.bleedInternal) int = true
        }
        const known = (hasDialog || !!health?.source) && !(bleedingOn && !ext && !int)
        // Keyed per opening, so a second keyboard-opened menu mounts afresh and
        // focusFirst runs again (the Tableau's rule).
        return <ContextMenu key={`${tendMenu.part}:${tendMenu.x}:${tendMenu.y}`} x={tendMenu.x} y={tendMenu.y}
          items={tendItems(tendMenu.part, t, known ? { external: ext, internal: int } : null, onCommand)} onClose={closeTendMenu} focusFirst={tendMenu.keyboard} />
      })()}
    </div>
  )
}

export default memo(InjuryDollExperience)
