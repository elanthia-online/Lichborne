// Injuries Doll layout — how big the figure is drawn, and where the status
// icons go so they never sit on it (Sekmeht, 2026-12-09: in a narrow panel the
// bottom icons covered the figure's arm).
//
// Pure, no DOM: InjuryDollExperience calls it with the measured stage and the
// harness (tmp-injury-doll/layout.ts) calls it for every race, gender and
// panel shape. The stage centres its views both ways (experiences.css,
// .idoll-stage), and this file mirrors that arithmetic; change one, change the
// other.
//
// The icons are tested against the figure's real outline, row by row, not its
// box: beside the head there is room the box doesn't show. In order:
//   1. one column in the top-left corner (the old place);
//   2. split, three in each top corner;
//   3. the figure a little smaller, until one column fits.
// If nothing fits (a tiny panel), the column stays top-left over the figure.
import { DOLL_W, type DollRig } from './dollRig'

export const VIEW_GAP = 10    // CSS px between the two views (.idoll-stage gap)
export const LABEL_EM = 1.7   // a view label's height, in the scene's em
const FIT_PAD = 8             // keep the figure off the stage's edges
export const ICON_INSET = 4   // the icon columns' distance from the stage edge
export const ICON_GAP = 4     // between icons in a column (.idoll-status gap)
const CLEAR = 2               // CSS px kept between an icon and the figure

// The scene's text follows the window (Sekmeht, 2026-12-11: the health bar and
// the Front/Back labels stayed small while the figure grew with the window, the
// Tableau's fit-to-container model). A factor on the game font: 1 at a typical
// panel and smaller (never below the text size the player chose), growing with
// the window up to FIT_MAX. Taken from the SCENE's size, which its contents
// can't change, never the stage's, which the text itself shrinks: that would
// feed back. Rounded to 0.05 so a drag doesn't re-render on every pixel.
export const FIT_REF_W = 340, FIT_REF_H = 400, FIT_MAX = 2.2
export function sceneFit(w: number, h: number): number {
  if (!(w > 0) || !(h > 0)) return 1
  const f = Math.min(w / FIT_REF_W, h / FIT_REF_H)
  return Math.round(Math.max(1, Math.min(FIT_MAX, f)) * 20) / 20
}

/** Fit the figure: whole device pixels per figure pixel, the larger of the
 *  side-by-side and stacked layouts. */
export function fitLayout(w: number, h: number, views: number, fontPx: number, bw: number, bh: number, dpr = 1): { scale: number; stacked: boolean } {
  const label = fontPx * LABEL_EM
  w -= FIT_PAD; h -= FIT_PAD
  const row = Math.min((w - VIEW_GAP * (views - 1)) / (bw * views), (h - label) / bh)
  const col = Math.min(w / bw, (h - views * label - VIEW_GAP * (views - 1)) / (bh * views))
  const stacked = views > 1 && col > row
  const raw = Math.max(0.25, stacked ? col : row)
  const device = raw * dpr
  // Whole device pixels from 4× up, so every figure pixel is the same size.
  // Below that, rounding down to a whole number costs too much (2.9× → 2×), so
  // half steps: cells then alternate a pixel wider, which barely shows.
  const snapped = device >= 4 ? Math.floor(device) : Math.floor(device * 2) / 2
  return { scale: snapped >= 1 ? snapped / dpr : raw, stacked }
}

/** The figure's outline per grid row: leftmost and rightmost drawn column of
 *  a view (-1 where the row is empty). Cached per rig. */
const profiles = new WeakMap<DollRig, Record<'front' | 'back', { l: Int16Array; r: Int16Array }>>()
function profile(rig: DollRig, view: 'front' | 'back'): { l: Int16Array; r: Int16Array } {
  let p = profiles.get(rig)
  if (!p) {
    const make = (v: 'front' | 'back') => {
      const ras = rig[v], l = new Int16Array(rig.h).fill(-1), r = new Int16Array(rig.h).fill(-1)
      for (let y = 0; y < rig.h; y++) for (let x = 0; x < DOLL_W; x++) {
        const i = y * DOLL_W + x
        if (!ras.part[i] && !ras.outline[i]) continue
        if (l[y] < 0) l[y] = x
        r[y] = x
      }
      return { l, r }
    }
    p = { front: make('front'), back: make('back') }
    profiles.set(rig, p)
  }
  return p[view]
}

export interface IconBox { w: number; h: number }
export type StatusPlace = 'left' | 'split' | 'top' | 'over'
export interface DollLayout {
  scale: number
  stacked: boolean
  /** left: one column top-left. split: the first half top-left, the rest
   *  top-right. top: rows across the top, the figure moved down below them.
   *  over: one column top-left that still touches the figure. */
  place: StatusPlace
  /** How many icons go in the left column (all of them unless split). */
  leftCount: number
  /** CSS px kept clear at the top of the stage for the icon rows ('top'). */
  topReserve: number
}

/** Does a column of icons at the stage's top-left (or top-right) touch the
 *  figure? Icon sizes in CSS px. */
function columnHits(rig: DollRig, side: 'left' | 'right', icons: IconBox[], stageW: number, stageH: number,
  scale: number, stacked: boolean, views: number, label: number): boolean {
  if (icons.length === 0) return false
  const figW = rig.box.w * scale, figH = rig.box.h * scale
  const contentW = stacked ? figW : views * figW + VIEW_GAP * (views - 1)
  const contentH = stacked ? views * (figH + label) + VIEW_GAP * (views - 1) : figH + label
  const left0 = (stageW - contentW) / 2
  const top = (stageH - contentH) / 2
  // The view in that corner: the front at the left, the last view at the
  // right when side by side; the top (front) view when stacked.
  const view: 'front' | 'back' = side === 'right' && !stacked && views > 1 ? 'back' : 'front'
  const figLeft = side === 'right' && !stacked ? left0 + (views - 1) * (figW + VIEW_GAP) : left0
  const p = profile(rig, view)
  const colW = Math.max(...icons.map(i => i.w))
  let y = ICON_INSET
  for (const ic of icons) {
    const x0 = side === 'left' ? ICON_INSET + (colW - ic.w) / 2 : stageW - ICON_INSET - colW + (colW - ic.w) / 2
    const x1 = x0 + ic.w
    // Grid rows this icon's band covers, CLEAR px either way.
    const g0 = Math.floor((y - CLEAR - top) / scale) + rig.box.y
    const g1 = Math.ceil((y + ic.h + CLEAR - top) / scale) + rig.box.y
    for (let g = Math.max(rig.box.y, g0); g < Math.min(rig.box.y + rig.box.h, g1); g++) {
      if (p.l[g] < 0) continue
      const fx0 = figLeft + (p.l[g] - rig.box.x) * scale
      const fx1 = figLeft + (p.r[g] + 1 - rig.box.x) * scale
      if (fx0 < x1 + CLEAR && fx1 > x0 - CLEAR) return true
    }
    y += ic.h + ICON_GAP
  }
  return false
}

/** Size the figure and place the status icons. `iconsAt(scale)` gives the
 *  icons' sizes in CSS px at a figure scale (they grow with the figure). */
export function dollLayout(rig: DollRig, stageW: number, stageH: number, views: number, fontPx: number,
  iconsAt: (scale: number) => IconBox[], dpr = 1): DollLayout {
  const label = fontPx * LABEL_EM
  const fit = (w: number, h = stageH) => fitLayout(w, h, views, fontPx, rig.box.w, rig.box.h, dpr)
  const first = fit(stageW)
  const icons = iconsAt(first.scale)
  const all = icons.length
  if (!columnHits(rig, 'left', icons, stageW, stageH, first.scale, first.stacked, views, label))
    return { ...first, place: 'left', leftCount: all, topReserve: 0 }
  const half = Math.ceil(all / 2)
  if (!columnHits(rig, 'left', icons.slice(0, half), stageW, stageH, first.scale, first.stacked, views, label)
    && !columnHits(rig, 'right', icons.slice(half), stageW, stageH, first.scale, first.stacked, views, label))
    return { ...first, place: 'split', leftCount: half, topReserve: 0 }
  // Rows across the top, the figure fitted into the height below them. Free
  // in a narrow, tall panel, where the figure is limited by the width. The
  // icons are sized for the figure they end up beside, so settle that first.
  let top: DollLayout | null = null
  {
    let s = first.scale
    for (let k = 0; k < 4; k++) {
      const ic = iconsAt(s)
      const colW = Math.max(...ic.map(i => i.w)), rowH = Math.max(...ic.map(i => i.h))
      const perRow = Math.max(1, Math.floor((stageW - 2 * ICON_INSET + ICON_GAP) / (colW + ICON_GAP)))
      const rows = Math.ceil(ic.length / perRow)
      const reserve = Math.ceil(ICON_INSET + rows * rowH + (rows - 1) * ICON_GAP + CLEAR)
      const f = fit(stageW, stageH - reserve)
      top = { ...f, place: 'top', leftCount: all, topReserve: reserve }
      if (f.scale === s) break
      s = f.scale
    }
  }
  // Or one column with the figure a little smaller: fit it into less width
  // until the column clears it, never below two thirds of its size.
  let shrunk: DollLayout | null = null
  for (let w = stageW - 4; w > 0; w -= 4) {
    const f = fit(w)
    if (f.scale < first.scale * 2 / 3) break
    if (f.scale >= first.scale) continue
    if (!columnHits(rig, 'left', iconsAt(f.scale), stageW, stageH, f.scale, f.stacked, views, label)) {
      shrunk = { ...f, place: 'left', leftCount: all, topReserve: 0 }
      break
    }
  }
  // Whichever keeps the figure bigger; the column on a tie (it moves nothing).
  if (top && top.scale >= first.scale * 2 / 3 && (!shrunk || top.scale > shrunk.scale)) return top
  if (shrunk) return shrunk
  return { ...first, place: 'over', leftCount: all, topReserve: 0 }
}
