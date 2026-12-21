// Injuries Doll rig (Experience #4, DESIGN §34.9) — turns a race/gender's
// body parameters (dollParams.ts) into a pixel figure, front and back, with
// every pixel owned by one of DragonRealms' wound locations.
//
// PURE and React-free, so a harness can rasterise every race and gender and
// write a contact sheet (tmp-injury-doll/). Nothing here knows about themes or
// the game feed: the component colours the result with CSS classes.
//
// How a figure is made:
//   1. PIECES — simple shapes (tapered capsules, ellipses, trapezoids), each
//      owned by a body part and a material (skin, hair, tunic, pants, …),
//      listed back to front.
//   2. RASTER — every pixel centre takes the LAST piece that covers it, so
//      later pieces draw over earlier ones (an arm over the torso).
//   3. OUTLINE — an empty pixel touching the body, or a body pixel touching a
//      piece in FRONT of it from another limb, becomes outline. Outline pixels
//      remember the part drawn in front of them. Separately, each part gets a
//      RIM: every outline pixel along its edge whoever owns it, which is what
//      takes the wound colour (so a chest behind the arms still gets a ring).
//   4. SHADE — a 1px rim light on each limb's left edge and shadow on its
//      right (light from the upper left), plus scale/fur texture.
//   5. PATHS — pixels grouped by (part, material, shade) into one SVG path
//      each, as `M x y h n v 1 h -n z` runs. A few dozen paths per view.
//
// Side convention: the FRONT view faces you, so the character's RIGHT arm is
// on your LEFT; the BACK view shows it on your right. The component labels
// both views so this never has to be guessed.
//
// The result is cached per race+gender (module scope — it is world data,
// identical for every character, pitfall #159).

import type { DollFace } from './dollLooks'
import { bodyParams, moonskinParams, type BodyParams, type DollGender, type DollRace } from './dollParams'

export const DOLL_W = 48
export const DOLL_H = 84
const CX = DOLL_W / 2
const TOP = 2
const BOTTOM = 81

/** Wound locations the game reports, plus the parts we draw that it doesn't. */
export type DollPart =
  | 'head' | 'neck' | 'rightEye' | 'leftEye' | 'chest' | 'abdomen' | 'back'
  | 'rightArm' | 'leftArm' | 'rightHand' | 'leftHand' | 'rightLeg' | 'leftLeg' | 'tail'

/** The lower half of a limb, cut away when HEALTH says the limb is a stump
 *  ("an ugly stump for a right arm"): the arm then ends at the elbow, the leg
 *  at the knee. A forearm takes its hand with it. */
export type DollCut = 'rightForearm' | 'leftForearm' | 'rightShin' | 'leftShin'
/** Anything a figure can be drawn without: a whole part or a limb's lower half. */
export type DollLoss = DollPart | DollCut

export type DollMat = 'skin' | 'hair' | 'tunic' | 'pants' | 'boot' | 'belt' | 'buckle' | 'eye' | 'mouth' | 'claw' | 'nose'
/** 'mark': a coat's markings (a moonskin Rakash's ruff and tail tip), coloured
 *  by the LOOK's second coat colour; 'mask': its face masking (the muzzle),
 *  coloured by the masking, else the markings. Both are drawn like 'light'
 *  until a LOOK names them. */
export type DollShade = 'base' | 'light' | 'dark' | 'tex' | 'deep' | 'hi' | 'mark' | 'mask'
export type DollView = 'front' | 'back'

// Limbs that outline each other. A hand is its own group so a cuff line shows.
const GROUP: Record<DollPart, number> = {
  head: 1, rightEye: 1, leftEye: 1, neck: 2, chest: 3, abdomen: 3, back: 3,
  rightArm: 4, leftArm: 5, rightHand: 6, leftHand: 7, rightLeg: 8, leftLeg: 9, tail: 10,
}

/** Which parts each view can show. */
export const VIEW_PARTS: Record<DollView, DollPart[]> = {
  front: ['head', 'rightEye', 'leftEye', 'neck', 'chest', 'abdomen', 'rightArm', 'leftArm',
    'rightHand', 'leftHand', 'rightLeg', 'leftLeg'],
  back: ['head', 'neck', 'back', 'rightArm', 'leftArm', 'rightHand', 'leftHand',
    'rightLeg', 'leftLeg', 'tail'],
}

type Prim =
  | { k: 'cap'; x1: number; y1: number; x2: number; y2: number; r1: number; r2: number }
  | { k: 'ell'; cx: number; cy: number; rx: number; ry: number }
  | { k: 'trap'; cx: number; y1: number; y2: number; w1: number; w2: number }

interface Piece { part: DollPart; mat: DollMat; prim: Prim; yMin?: number; yMax?: number; xMin?: number; xMax?: number }

function covers(p: Piece, x: number, y: number): boolean {
  if (p.yMin !== undefined && y < p.yMin) return false
  if (p.yMax !== undefined && y >= p.yMax) return false
  if (p.xMin !== undefined && x < p.xMin) return false
  if (p.xMax !== undefined && x >= p.xMax) return false
  const s = p.prim
  if (s.k === 'ell') {
    const dx = (x - s.cx) / s.rx, dy = (y - s.cy) / s.ry
    return dx * dx + dy * dy <= 1
  }
  if (s.k === 'trap') {
    if (y < s.y1 || y > s.y2) return false
    const t = s.y2 === s.y1 ? 0 : (y - s.y1) / (s.y2 - s.y1)
    return Math.abs(x - s.cx) <= s.w1 + (s.w2 - s.w1) * t
  }
  const vx = s.x2 - s.x1, vy = s.y2 - s.y1
  const len2 = vx * vx + vy * vy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.x1) * vx + (y - s.y1) * vy) / len2))
  const dx = x - (s.x1 + vx * t), dy = y - (s.y1 + vy * t)
  const r = s.r1 + (s.r2 - s.r1) * t
  return dx * dx + dy * dy <= r * r
}

const cap = (x1: number, y1: number, x2: number, y2: number, r1: number, r2 = r1): Prim => ({ k: 'cap', x1, y1, x2, y2, r1, r2 })
const ell = (cx: number, cy: number, rx: number, ry: number): Prim => ({ k: 'ell', cx, cy, rx, ry })
const trap = (y1: number, y2: number, w1: number, w2: number): Prim => ({ k: 'trap', cx: CX, y1, y2, w1, w2 })

/** Landmarks shared by both views. */
interface Frame {
  headTop: number; headBot: number; headCY: number
  shoulderY: number; chestBot: number; hipY: number; crotchY: number
  kneeY: number; ankleY: number; bootTop: number; elbowY: number; wristY: number
}

function frame(b: BodyParams): Frame {
  const earLift = b.ears === 'tall' || b.ears === 'tufted' ? 4 : 0
  const headTop = TOP + earLift
  const headBot = headTop + b.headH
  const shoulderY = headBot + b.neckH
  const hipY = Math.round(shoulderY + (BOTTOM - shoulderY) * b.torsoFrac)
  const crotchY = hipY + 3
  const legSpan = BOTTOM - crotchY
  const kneeY = crotchY + legSpan * 0.48
  const ankleY = BOTTOM - 4
  // The fingertips land `armReach` of the way to the knee; the hand hangs
  // 0.6 + 2.25 × handR below the wrist (its ellipse in pieces()).
  const wristY = crotchY + (kneeY - crotchY) * b.armReach - 0.6 - b.handR * 2.25
  return {
    headTop, headBot, headCY: headTop + b.headH / 2,
    shoulderY, chestBot: shoulderY + (hipY - shoulderY) * 0.55, hipY, crotchY,
    kneeY, ankleY, bootTop: kneeY + (ankleY - kneeY) * 0.45,
    elbowY: shoulderY + (wristY - shoulderY) * 0.46, wristY,
  }
}

// A woman's figure: where the bust sits, and the half widths through the bust,
// the bottom of the chest and the waist. The waist is drawn in a pixel and a
// half clear of the forearm's inner edge at that height (the forearm runs from
// the elbow to the wrist; see the arms in pieces()).
const ARM_OUT_CURVY = { shoulder: 0.7, elbow: 2.2, wrist: 3 }
function curves(b: BodyParams, f: Frame) {
  const bustY = f.shoulderY + (f.hipY - f.shoulderY) * 0.3
  const waistY = f.chestBot + (f.hipY - f.chestBot) * 0.35
  const sx = b.shoulderW - b.armR * 0.6 + ARM_OUT_CURVY.shoulder
  const ex = sx + ARM_OUT_CURVY.elbow, wx = ex + ARM_OUT_CURVY.wrist
  const t = Math.max(0, Math.min(1, (waistY - f.elbowY) / (f.wristY - f.elbowY)))
  const forearmInner = ex + (wx - ex) * t - b.forearmR * (1.05 - 0.2 * t)
  const waistW = Math.max(b.shoulderW * 0.45, Math.min(b.waistW, forearmInner - 3.2))
  const bustW = b.shoulderW * 0.96
  return { bustY, waistY, bustW, chestW: (bustW + waistW) / 2 + 0.6, waistW }
}

// `s`: +1 / -1, the screen side of a part. Front view: the character's right
// is the viewer's left.
function sideOf(part: 'right' | 'left', view: DollView): number {
  return (part === 'right') === (view === 'front') ? -1 : 1
}

function pieces(b: BodyParams, view: DollView, missing: ReadonlySet<DollLoss> = NONE_MISSING): Piece[] {
  const f = frame(b)
  const out: Piece[] = []
  const headGone = missing.has('head')
  // A missing part draws nothing; with the head gone, its hair and beard go too
  // (hair down the back would otherwise hang from nothing).
  const add = (part: DollPart, mat: DollMat, prim: Prim, clip: Partial<Piece> = {}) => {
    if (missing.has(part) || (headGone && mat === 'hair')) return
    out.push({ part, mat, prim, ...clip })
  }
  const front = view === 'front'
  const torso: DollPart = front ? 'chest' : 'back'
  const belly: DollPart = front ? 'abdomen' : 'back'
  // Hair and beards take the body part they LIE OVER: a long beard over the
  // neck is the neck, long hair down the back is the back. Otherwise they hide
  // those parts (a Dwarf woman's neck from both sides) and their wounds.
  const overBody = (mat: DollMat, prim: Prim, clip: Partial<Piece> = {}) => {
    add('head', mat, prim, { ...clip, yMax: Math.min(clip.yMax ?? Infinity, f.headBot) })
    add('neck', mat, prim, { ...clip, yMin: Math.max(clip.yMin ?? -Infinity, f.headBot), yMax: Math.min(clip.yMax ?? Infinity, f.shoulderY) })
    add(torso, mat, prim, { ...clip, yMin: Math.max(clip.yMin ?? -Infinity, f.shoulderY) })
  }

  // ── Tail: drawn only from the BACK, over the legs. From the front it would
  // peek out beside a foot as a few stray pixels that read as debris. ──
  const tail = () => {
    const tx = sideOf('left', view) // swings to one side, the same side both views
    const base = f.hipY - 1
    if (b.tail === 'thick') {
      add('tail', 'skin', cap(CX, base, CX + tx * 9, BOTTOM - 4, 3.6, 1.2))
    } else if (b.tail === 'long') {
      add('tail', 'skin', cap(CX, base, CX + tx * 7, f.crotchY + 9, 1.6, 1.4))
      add('tail', 'skin', cap(CX + tx * 7, f.crotchY + 9, CX + tx * 11, BOTTOM - 12, 1.4, 1.2))
      add('tail', 'hair', cap(CX + tx * 11, BOTTOM - 12, CX + tx * 13, BOTTOM - 17, 1.2, 0.9))
    }
  }
  // ── Long hair behind the shoulders (front view) ──
  if (front && b.hair === 'long') overBody('hair', trap(f.headCY, f.shoulderY + 5, b.headW / 2 + 0.6, b.headW / 2 + 1.2))

  // ── Legs ──
  for (const s of ['right', 'left'] as const) {
    const part: DollPart = s === 'right' ? 'rightLeg' : 'leftLeg'
    const dx = sideOf(s, view)
    const hipX = CX + dx * Math.max(b.thighR, b.hipW * 0.5)
    const kneeX = CX + dx * Math.max(b.thighR * 0.9, b.hipW * 0.5)
    const footX = kneeX + dx * 0.6
    const legMat: DollMat = 'pants'
    const lowMat: DollMat = b.barefoot ? 'pants' : 'boot'
    // A woman's thigh is fuller at the hip and tapers to the knee, which is
    // where her hips show below the tunic (her hands hang beside it).
    const thigh = cap(hipX + (b.curvy ? dx * 0.6 : 0), f.crotchY - 3, kneeX, f.kneeY, b.thighR * (b.curvy ? 1.3 : 1), b.calfR * 1.05)
    const calf = cap(kneeX, f.kneeY, footX, f.ankleY, b.calfR * 1.05, b.calfR * 0.85)
    add(part, legMat, thigh)
    // A leg that is a stump ends at the knee: no shin, boot or foot.
    if (missing.has(s === 'right' ? 'rightShin' : 'leftShin')) continue
    add(part, legMat, calf, { yMax: f.bootTop })
    add(part, lowMat, calf, { yMin: f.bootTop })
    // Bare feet: the trousers stop short of the ankle, so a strip of skin shows
    // between the hem and the furry foot. Fur the same brown as the trousers,
    // straight on, read as a boot with a faded sole (Sekmeht, 2026-12-09).
    if (b.barefoot) add(part, 'skin', calf, { yMin: f.ankleY - 2 })
    const foot = ell(footX + dx * (front ? 0.8 : 0), BOTTOM - 2, b.calfR + 1.2, 2.2)
    // No wider on the inside than the ankle above it, so the two feet keep the
    // legs' gap instead of meeting in the middle (Sekmeht, 2026-12-09).
    const inner = footX - dx * b.calfR * 0.85
    const side: Partial<Piece> = dx < 0 ? { xMax: inner } : { xMin: inner }
    add(part, b.barefoot ? 'skin' : 'boot', foot, side)
    if (b.barefoot && b.furryFeet) add(part, 'hair', foot, { ...side, yMax: BOTTOM - 2 }) // furry tops of the feet
  }

  // ── Torso ──
  const waistAt = (y: number) => b.shoulderW + (b.waistW - b.shoulderW) * Math.min(1, (y - f.shoulderY) / (f.chestBot - f.shoulderY + 4))
  add(belly, 'pants', trap(f.hipY - 1, f.crotchY + 1, b.hipW, b.hipW - 1.2))
  if (b.curvy) {
    // A woman's figure (Sekmeht, 2026-12-08): full through the bust, a waist
    // drawn in clear of the forearms, so a sliver of gap shows between arm
    // and body, then hips flaring back out under the hands. The arms hang
    // over the torso's sides, so the waist is set from where the forearm's
    // inner edge is at that height, never from the race's own number alone.
    const c = curves(b, f)
    add(torso, 'tunic', trap(f.shoulderY, c.bustY + 2, b.shoulderW, c.bustW))
    add(torso, 'tunic', trap(c.bustY + 2, f.chestBot, c.bustW, c.chestW))
    add(belly, 'tunic', trap(f.chestBot, c.waistY, c.chestW, c.waistW))
    add(belly, 'tunic', trap(c.waistY, f.hipY, c.waistW, b.hipW + 0.4))
  } else {
    add(belly, 'tunic', trap(f.chestBot, f.hipY, waistAt(f.chestBot), b.hipW + 0.4))
  }
  // The tunic's skirt: a short hem below the belt, flaring a little.
  add(belly, 'tunic', trap(f.hipY, f.crotchY - 0.5, b.hipW + 0.5, b.hipW + (b.curvy ? 1.8 : 1.1)))
  if (!b.curvy) add(torso, 'tunic', trap(f.shoulderY, f.chestBot, b.shoulderW, waistAt(f.chestBot)))
  add(torso, 'tunic', cap(CX - b.shoulderW + 2.2, f.shoulderY + 2.2, CX + b.shoulderW - 2.2, f.shoulderY + 2.2, 2.4))
  // An open collar: a V of skin at the neckline (front only).
  if (front) add(torso, 'skin', trap(f.shoulderY - 0.5, f.shoulderY + 3, b.neckW + 0.4, 0.2))
  add(belly, 'belt', trap(f.hipY - 2, f.hipY, b.hipW + 0.4, b.hipW + 0.4))
  // A pouch on the character's left hip, seen from both sides.
  add(belly, 'belt', { k: 'trap', cx: CX + sideOf('left', view) * (b.hipW - 1.2), y1: f.hipY - 1, y2: f.hipY + 2.4, w1: 1.3, w2: 1.5 })

  // ── Neck ──
  add('neck', 'skin', trap(f.headBot - 2, f.shoulderY + 1, b.neckW, b.neckW + 0.4))

  // ── Arms ──
  for (const s of ['right', 'left'] as const) {
    const arm: DollPart = s === 'right' ? 'rightArm' : 'leftArm'
    const hand: DollPart = s === 'right' ? 'rightHand' : 'leftHand'
    const dx = sideOf(s, view)
    const sx = CX + dx * (b.shoulderW - b.armR * 0.6 + (b.curvy ? ARM_OUT_CURVY.shoulder : 0))
    // A woman's arms hang a little further from her body, which lets her
    // waist and hips show between them.
    const ex = sx + dx * (b.curvy ? ARM_OUT_CURVY.elbow : 1.4)
    const wx = ex + dx * (b.curvy ? ARM_OUT_CURVY.wrist : 1.1)
    add(arm, 'tunic', cap(sx, f.shoulderY + 2.4, ex, f.elbowY, b.armR, b.forearmR * 1.05))
    // An arm that is a stump ends at the elbow (its hand is gone with it).
    if (missing.has(s === 'right' ? 'rightForearm' : 'leftForearm')) continue
    add(arm, 'skin', cap(ex, f.elbowY, wx, f.wristY, b.forearmR * 1.05, b.forearmR * 0.85))
    add(hand, 'skin', ell(wx + dx * 0.2, f.wristY + b.handR + 0.6, b.handR * 0.95, b.handR * 1.25))
  }

  // ── Back view: the tail sits over the legs and torso ──
  if (!front) tail()

  // ── Head ──
  const hw = b.headW / 2
  if (b.ears === 'side') {
    for (const d of [-1, 1]) add('head', 'skin', ell(CX + d * hw, f.headCY + 0.5, 1.2, 1.7))
  } else if (b.ears === 'pointed') {
    for (const d of [-1, 1]) add('head', 'skin', cap(CX + d * (hw - 0.6), f.headCY + 0.5, CX + d * (hw + 2), f.headCY - 2.2, 1.3, 0.5))
  } else if (b.ears === 'tall') {
    // A wolf's ears (a Rakash in moonskin): wide triangles on the head's top
    // corners, leaning a little out. Thin upright stalks read as a rabbit's or
    // a hamster's (Sekmeht, 2026-12-18).
    for (const d of [-1, 1]) {
      add('head', 'skin', { k: 'trap', cx: CX + d * hw * 0.6, y1: f.headTop - 1.5, y2: f.headTop + 2.5, w1: 1.7, w2: 2.6 })
      add('head', 'skin', { k: 'trap', cx: CX + d * hw * 0.72, y1: f.headTop - 4, y2: f.headTop - 1.5, w1: 0.4, w2: 1.7 })
    }
  } else if (b.ears === 'tufted') {
    for (const d of [-1, 1]) {
      const tip = { x: CX + d * hw * 0.62, y: f.headTop - 3.4 }
      add('head', 'skin', cap(CX + d * hw * 0.5, f.headTop + 2.5, tip.x, tip.y, 2.1, 0.6))
      add('head', 'hair', ell(tip.x, tip.y, 0.9, 1.1))
    }
  }
  const head = ell(CX, f.headCY, hw, b.headH / 2)
  add('head', 'skin', head)
  // A werewolf's shaggy cheeks: fur hanging in two spikes at each jaw. Round
  // bumps sticking straight out read as a cat's whiskers or a hamster's
  // cheeks (Sekmeht, 2026-12-18); spikes pointing down read as a wolf's ruff.
  if (b.beastFace === 'wolf') {
    for (const d of [-1, 1]) {
      add('head', 'skin', { k: 'trap', cx: CX + d * (hw + 0.4), y1: f.headCY - 0.5, y2: f.headCY + 4, w1: 1.5, w2: 0.3 })
      add('head', 'skin', { k: 'trap', cx: CX + d * (hw - 0.8), y1: f.headCY + 3, y2: f.headCY + 7.5, w1: 1.6, w2: 0.3 })
    }
    // The snout's chin, below the jaw (front only: from behind it is hidden).
    if (front) add('head', 'skin', ell(CX, f.headBot + 0.2, 2.2, 1.7))
  }
  // A S'Kra Mur man's crest: a ridge along the top of the head, front to back.
  if (b.crest) {
    if (front) add('head', 'hair', ell(CX, f.headTop + 1.6, 1.0, 3.0))
    else add('head', 'hair', cap(CX, f.headTop - 0.4, CX, f.headBot - 2, 1.1, 0.8))
  }
  // A cat's ears are pink inside (front only).
  if (front && b.beastFace === 'cat' && b.ears === 'tufted') for (const d of [-1, 1])
    add('head', 'mouth', ell(CX + d * hw * 0.56, f.headTop - 0.4, 0.5, 1.0))
  if (b.hair !== 'none') {
    if (front) {
      // A high hairline leaves the forehead bare: only the crown's edge shows.
      add('head', 'hair', head, { yMax: f.headTop + b.headH * (b.hairline === 'high' ? 0.1 : 0.3) })
      add('head', 'hair', ell(CX, f.headCY - 0.5, hw + 0.4, b.headH / 2), { yMax: f.headCY + 1, xMax: CX - hw + 1.6 })
      add('head', 'hair', ell(CX, f.headCY - 0.5, hw + 0.4, b.headH / 2), { yMax: f.headCY + 1, xMin: CX + hw - 1.6 })
    } else {
      add('head', 'hair', ell(CX, f.headCY - 0.3, hw + 0.3, b.headH / 2 + 0.2), { yMax: f.headTop + b.headH * 0.9 })
      if (b.hair === 'long') overBody('hair', trap(f.headCY, f.shoulderY + 5, hw + 0.6, hw + 1.2))
    }
  }
  if (front) {
    const eyeY = Math.round(f.headTop + b.headH * 0.52)
    const eyeDX = Math.max(2, Math.round(hw * 0.45))
    for (const s of ['right', 'left'] as const) {
      const ex = CX + sideOf(s, 'front') * eyeDX
      // Mirror images about CX (2026-12-09: `- eyeW + 1` put the right eye a
      // pixel nearer the middle, so every face's eyes sat half a pixel right).
      const x0 = s === 'right' ? Math.floor(ex) - b.eyeW : Math.floor(ex)
      add(s === 'right' ? 'rightEye' : 'leftEye', 'eye',
        { k: 'trap', cx: x0 + b.eyeW / 2, y1: eyeY, y2: eyeY + b.eyeH - 0.01, w1: b.eyeW / 2, w2: b.eyeW / 2 })
    }
    // A wolf's mouth sits a row lower, under the nose at the end of its snout.
    const mouthY = Math.round(f.headTop + b.headH * 0.78) + (b.beastFace === 'wolf' ? 1 : 0)
    add('head', 'mouth', { k: 'trap', cx: CX, y1: mouthY, y2: mouthY + 0.99, w1: 1, w2: 1 })
    if (b.beard === 'short' || b.beard === 'long') {
      const long = b.beard === 'long'
      overBody('hair', ell(CX, f.headTop + b.headH * (long ? 0.95 : 0.88), hw * 0.8, b.headH * (long ? 0.42 : 0.24)),
        { yMin: f.headTop + b.headH * 0.66 })
      add('head', 'mouth', { k: 'trap', cx: CX, y1: mouthY, y2: mouthY + 0.99, w1: 1, w2: 1 })
    }
  } else if (b.beard === 'long') {
    // A long beard shows past the jaw from behind.
    for (const d of [-1, 1]) add('head', 'hair', ell(CX + d * (hw - 1), f.headBot, 1.4, 1.6))
  }
  return out
}

// ── Raster ──────────────────────────────────────────────────────────────────

const PARTS: DollPart[] = ['head', 'neck', 'rightEye', 'leftEye', 'chest', 'abdomen', 'back',
  'rightArm', 'leftArm', 'rightHand', 'leftHand', 'rightLeg', 'leftLeg', 'tail']
const MATS: DollMat[] = ['skin', 'hair', 'tunic', 'pants', 'boot', 'belt', 'buckle', 'eye', 'mouth', 'claw', 'nose']
// Eight at most: layerKey packs a shade into 3 bits.
const SHADES: DollShade[] = ['base', 'light', 'dark', 'tex', 'deep', 'hi', 'mark', 'mask']
const S_BASE = 0, S_LIGHT = 1, S_DARK = 2, S_TEX = 3, S_DEEP = 4, S_HI = 5, S_MARK = 6, S_MASK = 7
const NO_SHADE: ReadonlySet<DollMat> = new Set(['eye', 'mouth', 'buckle', 'claw', 'nose'])

export interface DollLayer { part: DollPart; mat: DollMat; shade: DollShade; d: string }
/** Outline runs owned by one part, coloured from the material they border
 *  (a "selective" outline: dark green round a tunic, dark brown round skin). */
/** `outer` = the silhouette (an empty pixel touching the body), drawn softer
 *  than a line inside the figure so the doll doesn't sit in a dark halo on a
 *  light theme (Sekmeht, 2026-12-09). */
export interface DollOutline { part: DollPart; mat: DollMat; d: string; outer?: boolean }

export interface DollViewRaster {
  view: DollView
  /** part index + 1 per pixel, 0 = empty (outline pixels are 0 here). */
  part: Uint8Array
  mat: Uint8Array
  shade: Uint8Array
  /** owner part index + 1 for outline pixels, else 0. */
  outline: Uint8Array
  layers: DollLayer[]
  outlines: DollOutline[]
  /** The ring each part shows when wounded, as one path per part: every
   *  outline pixel next to the part, whichever part owns it, plus the part's
   *  own pixels where it meets another part with no line between (chest and
   *  abdomen, an eye in the head, hair crossing from head to neck). */
  rims: Partial<Record<DollPart, string>>
  /** The same rim, every other pixel (a checkerboard): the dotted ring a
   *  scarred part shows, so a scar reads as quieter than a wound. */
  rimDots: Partial<Record<DollPart, string>>
  /** Pixels per part (body pixels only), y-major. */
  pixels: Partial<Record<DollPart, Array<[number, number]>>>
  /** The patch of floor under the feet, drawn behind the figure. Not a body
   *  part: it never takes a wound state. */
  ground: string
  /** Where a missing part was cut away: the parent part's raw end ("flesh")
   *  with one pale pixel of bone, per parent part (an arm whose hand is
   *  gone, the neck when the head is gone). */
  stumps: Partial<Record<DollPart, { flesh: string; bone: string }>>
}

export interface DollRig {
  race: DollRace; gender: DollGender; w: number; h: number
  /** race|gender|missing parts: identifies this figure for the mark caches. */
  key: string
  /** What this figure is drawn without: the head (a useless neck), a hand or
   *  a limb's lower half (a stump), and what goes with them. */
  missing: ReadonlySet<DollLoss>
  front: DollViewRaster; back: DollViewRaster
  /** The figure's extent over BOTH views, outline included, plus room for a
   *  drip under the feet. Draw this box, not the whole grid: the grid is wide
   *  enough for a Gor'Tog with a tail, so a slim body would be mostly margin. */
  box: { x: number; y: number; w: number; h: number }
}

function figureBox(views: DollViewRaster[]): DollRig['box'] {
  let x0 = DOLL_W, x1 = 0, y0 = DOLL_H, y1 = 0
  for (const v of views) for (let y = 0; y < DOLL_H; y++) for (let x = 0; x < DOLL_W; x++) {
    const i = y * DOLL_W + x
    if (!v.part[i] && !v.outline[i]) continue
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  // One pixel of air at the sides and top; the drip room below.
  const x = Math.max(0, x0 - 1), y = Math.max(0, y0 - 1)
  return { x, y, w: Math.min(DOLL_W, x1 + 2) - x, h: DOLL_H - y }
}

const PART_INDEX = new Map(PARTS.map((p, i) => [p, i + 1]))
const MAT_INDEX = new Map(MATS.map((m, i) => [m, i]))
const HAIR = MAT_INDEX.get('hair')!

export function partAt(i: number): DollPart { return PARTS[i - 1] }
export function matAt(i: number): DollMat { return MATS[i] }
export function shadeAt(i: number): DollShade { return SHADES[i] }

function rasterise(b: BodyParams, view: DollView, missing: ReadonlySet<DollLoss> = NONE_MISSING): DollViewRaster {
  const W = DOLL_W, H = DOLL_H, N = W * H
  const part = new Uint8Array(N), mat = new Uint8Array(N), shade = new Uint8Array(N)
  const z = new Int16Array(N).fill(-1)
  const outline = new Uint8Array(N)
  const list = pieces(b, view, missing)
  list.forEach((p, pi) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!covers(p, x + 0.5, y + 0.5)) continue
      const i = y * W + x
      part[i] = PART_INDEX.get(p.part)!
      mat[i] = MAT_INDEX.get(p.mat)!
      z[i] = pi
    }
  })
  const grp = (i: number) => (part[i] ? GROUP[PARTS[part[i] - 1]] : 0)
  const nb = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x)
  const DIRS: Array<[number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]]

  // Inner outline: a body pixel touching a DIFFERENT limb drawn in front of it.
  // It takes the colour of the material in front (olMat), like the outer one.
  const olMat = new Uint8Array(N)
  const inner: Array<[number, number, number]> = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!part[i]) continue
    for (const [dx, dy] of DIRS) {
      const j = nb(x + dx, y + dy)
      if (j < 0 || !part[j] || grp(j) === grp(i) || z[j] <= z[i]) continue
      // One lock of hair crossing from the head onto the neck or back is
      // still one lock: no line where the part changes.
      if (mat[i] === HAIR && mat[j] === HAIR) continue
      inner.push([i, part[j], j])
      break
    }
  }
  // Outer outline: an empty pixel touching the body.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (part[i]) continue
    let best = -1
    for (const [dx, dy] of DIRS) {
      const j = nb(x + dx, y + dy)
      if (j >= 0 && part[j] && (best < 0 || z[j] > z[best])) best = j
    }
    if (best >= 0) { outline[i] = part[best]; olMat[i] = mat[best] }
  }
  const innerSet = new Set<number>()
  for (const [i, owner, j] of inner) { outline[i] = owner; olMat[i] = mat[j]; part[i] = 0; innerSet.add(i) }

  shadeFigure(b, view, part, mat, shade, innerSet)

  // Paths.
  const layerKey = (i: number) => (part[i] - 1) * 128 + mat[i] * 8 + shade[i]
  const runs = new Map<number, string[]>()
  const olRuns = new Map<number, string[]>()
  const pixels: DollViewRaster['pixels'] = {}
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      const i = y * W + x
      if (part[i]) {
        const k = layerKey(i)
        let n = 1
        while (x + n < W && part[i + n] && layerKey(i + n) === k) n++
        let a = runs.get(k); if (!a) runs.set(k, a = [])
        a.push(`M${x} ${y}h${n}v1h-${n}z`)
        for (let q = 0; q < n; q++) {
          const pid = PARTS[part[i] - 1]
          ;(pixels[pid] ??= []).push([x + q, y])
        }
        x += n
      } else if (outline[i]) {
        // A narrow gap with the body on both sides (between the legs, an arm
        // and the waist) is a crease, not the silhouette: it keeps the dark
        // ink, or on a light theme it fills with a grey strip (Sekmeht,
        // 2026-12-09).
        const bodyAt = (xx: number, yy: number) => xx >= 0 && xx < W && (part[yy * W + xx] !== 0 || innerSet.has(yy * W + xx))
        const crease = (j: number) => {
          const jx = j % W, jy = Math.floor(j / W)
          const l = bodyAt(jx - 1, jy) || bodyAt(jx - 2, jy), r = bodyAt(jx + 1, jy) || bodyAt(jx + 2, jy)
          return l && r && (bodyAt(jx - 1, jy) || bodyAt(jx + 1, jy))
        }
        const olKey = (j: number) => (outline[j] * 16 + olMat[j]) * 2 + (innerSet.has(j) || crease(j) ? 0 : 1)
        const k = olKey(i)
        let n = 1
        while (x + n < W && !part[i + n] && outline[i + n] && olKey(i + n) === k) n++
        let a = olRuns.get(k); if (!a) olRuns.set(k, a = [])
        a.push(`M${x} ${y}h${n}v1h-${n}z`)
        x += n
      } else x++
    }
  }
  const layers: DollLayer[] = []
  for (const [k, a] of runs) {
    layers.push({ part: PARTS[Math.floor(k / 128)], mat: MATS[Math.floor((k % 128) / 8)], shade: SHADES[k % 8], d: a.join('') })
  }
  const outlines: DollOutline[] = []
  for (const [k2, a] of olRuns) {
    const k = Math.floor(k2 / 2)
    outlines.push({ part: PARTS[Math.floor(k / 16) - 1], mat: MATS[k % 16], d: a.join(''), ...(k2 % 2 ? { outer: true } : {}) })
  }

  // Rims. An outline pixel belongs to the part drawn in FRONT, so colouring
  // only a wounded part's own outline left the chest, back and abdomen (behind
  // the arms) and the neck (behind the head) almost unringed, and the eyes not
  // at all. A rim is everything along the part's edge instead.
  const rimSets = new Map<number, Set<number>>()
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!part[i]) continue
    for (const [dx, dy] of DIRS) {
      const j = nb(x + dx, y + dy)
      if (j < 0) continue
      let s = rimSets.get(part[i]); if (!s) rimSets.set(part[i], s = new Set())
      if (outline[j]) s.add(j)
      else if (part[j] && part[j] !== part[i]) s.add(i)
    }
  }
  // An eye sits inside the head with no line round it, so the rule above made
  // its ring the eye itself: a hover or wound colour painted over one or two
  // pixels, easy to miss (Sekmeht, 2026-12-09). Its ring is the skin round it
  // instead, all eight ways.
  for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
    const k = PART_INDEX.get(eye)!
    const ring = new Set<number>()
    for (let i = 0; i < N; i++) {
      if (part[i] !== k) continue
      const x = i % W, y = Math.floor(i / W)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = nb(x + dx, y + dy)
        if (j >= 0 && part[j] !== k) ring.add(j)
      }
    }
    if (ring.size) rimSets.set(k, ring)
  }
  const rims: DollViewRaster['rims'] = {}
  for (const [k, s] of rimSets) {
    const a: string[] = []
    for (let y = 0; y < H; y++) {
      let x = 0
      while (x < W) {
        if (!s.has(y * W + x)) { x++; continue }
        let n = 1
        while (x + n < W && s.has(y * W + x + n)) n++
        a.push(`M${x} ${y}h${n}v1h-${n}z`)
        x += n
      }
    }
    if (a.length) rims[PARTS[k - 1]] = a.join('')
  }
  const rimDots: DollViewRaster['rimDots'] = {}
  for (const [k, s] of rimSets) {
    const a: string[] = []
    for (const i of [...s].sort((p, q) => p - q)) {
      const x = i % W, y = Math.floor(i / W)
      if ((x + y) % 2 === 0) a.push(`M${x} ${y}h1v1h-1z`)
    }
    if (a.length) rimDots[PARTS[k - 1]] = a.join('')
  }
  return { view, part, mat, shade, outline, layers, outlines, rims, rimDots, pixels, ground: groundPath(pixels), stumps: stumpPaths(pixels, missing) }
}

const NONE_MISSING: ReadonlySet<DollLoss> = new Set()

/** What each missing part leaves behind, and on which part: the end of the
 *  part it hung from. A hand hangs from the bottom of its arm, the head from
 *  the top of the neck. */
const STUMP_OF: Partial<Record<DollLoss, { parent: DollPart; end: 'top' | 'bottom' }>> = {
  rightHand: { parent: 'rightArm', end: 'bottom' },
  leftHand: { parent: 'leftArm', end: 'bottom' },
  head: { parent: 'neck', end: 'top' },
  rightForearm: { parent: 'rightArm', end: 'bottom' },
  leftForearm: { parent: 'leftArm', end: 'bottom' },
  rightShin: { parent: 'rightLeg', end: 'bottom' },
  leftShin: { parent: 'leftLeg', end: 'bottom' },
}

function stumpPaths(pixels: DollViewRaster['pixels'], missing: ReadonlySet<DollLoss>): DollViewRaster['stumps'] {
  const out: DollViewRaster['stumps'] = {}
  for (const gone of missing) {
    const s = STUMP_OF[gone]
    const px = s && pixels[s.parent]
    if (!s || !px || px.length === 0) continue
    const ys = px.map(p => p[1])
    const edge = s.end === 'bottom' ? Math.max(...ys) : Math.min(...ys)
    // The raw end is the edge row and the row next to it, so it reads at a glance.
    const rows = new Set([edge, s.end === 'bottom' ? edge - 1 : edge + 1])
    const end = px.filter(([, y]) => rows.has(y))
    const row = end.filter(([, y]) => y === edge).map(([x]) => x).sort((a, b) => a - b)
    const bx = row[Math.floor(row.length / 2)]
    out[s.parent] = { flesh: runPath(end), bone: `M${bx} ${edge}h1v1h-1z` }
  }
  return out
}

/** Pixels as one path of horizontal runs. */
function runPath(px: Array<[number, number]>): string {
  const sorted = [...px].sort((a, b) => a[1] - b[1] || a[0] - b[0])
  let d = '', i = 0
  while (i < sorted.length) {
    const [x, y] = sorted[i]
    let n = 1
    while (i + n < sorted.length && sorted[i + n][1] === y && sorted[i + n][0] === x + n) n++
    d += `M${x} ${y}h${n}v1h-${n}z`
    i += n
  }
  return d
}

/** A flat ellipse of floor under the feet, as pixel runs. */
function groundPath(pixels: DollViewRaster['pixels']): string {
  let x0 = DOLL_W, x1 = -1
  for (const p of ['rightLeg', 'leftLeg'] as DollPart[]) {
    for (const [x, y] of pixels[p] ?? []) if (y >= BOTTOM - 3) { if (x < x0) x0 = x; if (x > x1) x1 = x }
  }
  if (x1 < 0) return ''
  const cx = (x0 + x1 + 1) / 2, rx = (x1 - x0 + 1) / 2 + 2, cy = BOTTOM + 1, ry = 1.6
  let d = ''
  for (let y = cy - 2; y <= cy + 2; y++) {
    if (y < 0 || y >= DOLL_H) continue
    let run = -1
    for (let x = 0; x <= DOLL_W; x++) {
      const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
      const inside = x < DOLL_W && dx * dx + dy * dy <= 1
      if (inside && run < 0) run = x
      if (!inside && run >= 0) { d += `M${run} ${y}h${x - run}v1h-${x - run}z`; run = -1 }
    }
  }
  return d
}

// ── Shading ─────────────────────────────────────────────────────────────────
// Light comes from the upper left. Each limb (one GROUP) is shaded as a
// cylinder across each row: a highlight one pixel in from its left edge, the
// middle in its own colour, the right third in shadow and the rightmost pixel
// deepest. A pixel right under a part drawn in front of it (the neck under the
// chin, a thigh under the tunic) is in that part's shadow; a pixel with open
// air above it catches the light. Then garment and face details, which only
// change a pixel's shade or material, never which part owns it.

function shadeFigure(b: BodyParams, view: DollView, part: Uint8Array, mat: Uint8Array, shade: Uint8Array, innerSet: Set<number>): void {
  const W = DOLL_W, H = DOLL_H
  const f = frame(b)
  const nb = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x)
  const grp = (i: number) => (part[i] ? GROUP[PARTS[part[i] - 1]] : 0)
  const same = (i: number, j: number) => j >= 0 && part[j] !== 0 && grp(j) === grp(i)
  const M = (m: DollMat) => MAT_INDEX.get(m)!
  const SKIN = M('skin'), TUNIC = M('tunic'), PANTS = M('pants'), BOOT = M('boot'), BELT = M('belt')
  const isMat = (i: number, m: number) => i >= 0 && part[i] !== 0 && mat[i] === m
  const partIs = (i: number, p: DollPart) => i >= 0 && part[i] !== 0 && PARTS[part[i] - 1] === p
  // The lips, read ONCE before any face detail recolours pixels: every face
  // feature below anchors on them. A Halfling's blush and a cat's pink ears use
  // the mouth colour too, and a search made later found those (bug check,
  // 2026-12-11: a Halfling's mustache spanned its whole face).
  const lips = { x0: W, x1: -1, y: -1 }
  if (view === 'front') for (let i = 0; i < W * H; i++) if (partIs(i, 'head') && mat[i] === M('mouth') && i / W > f.headCY) {
    const x = i % W
    if (x < lips.x0) lips.x0 = x
    if (x > lips.x1) lips.x1 = x
    lips.y = Math.floor(i / W)
  }

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!part[i] || NO_SHADE.has(MATS[mat[i]])) continue
    let l = 0; while (same(i, nb(x - l - 1, y))) l++
    let r = 0; while (same(i, nb(x + r + 1, y))) r++
    const w = l + r + 1
    const u = w > 1 ? l / (w - 1) : 0
    let s = S_BASE
    if (w >= 5) {
      // The shadow side is a band of about a fifth of the width, at least two
      // pixels: wide enough to turn a limb, narrow enough not to darken half
      // a face.
      const band = Math.max(2, Math.round(w * 0.2))
      if (l === 1) s = S_LIGHT
      else if (r === 0) s = S_DEEP
      else if (r < band) s = S_DARK
    } else if (w >= 2) {
      if (l === 0) s = S_LIGHT
      else if (r === 0) s = S_DARK
    }
    const up = nb(x, y - 1)
    if (up >= 0 && innerSet.has(up) && s !== S_LIGHT) s = s === S_BASE ? S_DARK : S_DEEP
    else if (s === S_BASE && u < 0.5 && (up < 0 || (!part[up] && !innerSet.has(up)))) s = S_LIGHT
    // Texture on the mid-tones only, so it never fights the edges.
    if (s === S_BASE) {
      const m = mat[i]
      if (m === SKIN && b.texture === 'scales' && ((x + y) % 5 === 0 || (x - y + 500) % 5 === 0)) s = S_TEX
      else if (m === SKIN && b.texture === 'fur' && (x + 2 * Math.floor(y / 2)) % 4 === 0) s = S_TEX
      else if (m === HAIR && (b.curly ? (x + y) % 2 === 0 && y % 2 === 0 : (x + Math.floor(y / 3)) % 3 === 0)) s = S_TEX
    }
    shade[i] = s
  }

  // Garments. A row of shadow where a tunic ends over skin or trousers (sleeve
  // cuffs, the skirt's hem), round the open collar, a turned-down fold at the
  // top of each boot and a dark sole.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!part[i]) continue
    const dn = nb(x, y + 1), up = nb(x, y - 1)
    if (mat[i] === TUNIC) {
      if (dn >= 0 && part[dn] && part[dn] === part[i] && (mat[dn] === SKIN || mat[dn] === PANTS)) shade[i] = S_DEEP
      if (view === 'front' && partIs(i, 'chest')) {
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const j = nb(x + dx, y + dy)
          // Dark, not deepest: a deepest ring read as a choker (2026-12-18).
          if (isMat(j, SKIN) && partIs(j, 'chest')) { shade[i] = S_DARK; break }
        }
      }
    } else if (mat[i] === PANTS && b.barefoot) {
      // The trouser hem over a bare ankle.
      if (dn >= 0 && part[dn] === part[i] && mat[dn] === SKIN) shade[i] = S_DEEP
    } else if (mat[i] === BOOT) {
      if (isMat(up, PANTS) && part[up] === part[i]) shade[i] = S_LIGHT
      else if (dn < 0 || !part[dn]) shade[i] = S_DEEP
    } else if (mat[i] === BELT) {
      // The pouch: its flap catches the light, its bottom is in shadow.
      if (up >= 0 && part[up] && mat[up] !== BELT && y > f.hipY - 2) shade[i] = S_LIGHT
    }
  }

  // ── Finishing details (2026-12-18, Sekmeht: "polish them up"). Shade only,
  // never a pixel's part or material, so the wound rings and marks are as before.
  // Rows of one part and material: y → [min x, max x].
  const spans = (p: DollPart, m: number) => {
    const out = new Map<number, [number, number]>()
    for (let i = 0; i < W * H; i++) {
      if (!partIs(i, p) || mat[i] !== m) continue
      const x = i % W, y = Math.floor(i / W), r = out.get(y)
      if (r) { r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x) } else out.set(y, [x, x])
    }
    return out
  }
  const setIf = (x: number, y: number, p: DollPart, m: number, s: number, only?: number[]) => {
    const i = nb(x, y)
    if (i >= 0 && partIs(i, p) && mat[i] === m && (!only || only.includes(shade[i]))) shade[i] = s
  }
  // Trouser knees and folds were tried and read as holes at this size: the
  // trousers stay plain.
  for (const leg of ['rightLeg', 'leftLeg'] as DollPart[]) {
    // Boots (front): laces down the shin, and a shine on the toe.
    if (view === 'front') {
      const br = spans(leg, BOOT)
      const bys = [...br.keys()].sort((a, b) => a - b)
      if (bys.length >= 6) {
        const r0 = br.get(bys[0])!, mid = Math.round((r0[0] + r0[1]) / 2)
        for (let k = 2; k <= Math.min(6, bys.length - 4); k += 2) setIf(mid, bys[k], leg, BOOT, S_DEEP, [S_BASE, S_LIGHT, S_DARK])
        const toeY = bys[bys.length - 2], tr = br.get(toeY)!
        const outward = (tr[0] + tr[1]) / 2 < CX ? -1 : 1
        setIf(outward < 0 ? tr[0] + 1 : tr[1] - 1, toeY, leg, BOOT, S_LIGHT, [S_BASE, S_DARK])
      }
    }
  }
  // A catchlight in each eye: its top-left pixel lit, as the light comes from
  // the upper left everywhere on the figure. A flat dot of one colour reads as
  // a button. Only on an eye two or more pixels wide: on a one-pixel eye it
  // lit half the eye and read as grey eyes looking down. Not on a slit
  // pupil's middle column (the cat and the lizard).
  if (view === 'front' && b.eyeW >= 2) for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
    let first = -1
    for (let i = 0; i < W * H; i++) if (partIs(i, eye) && mat[i] === M('eye')) { first = i; break }
    if (first >= 0 && shade[first] !== S_DEEP) shade[first] = S_HI
  }
  // Hands: the thumb parted from the fingers on the side toward the body, and
  // a line between the fingers at the tip.
  for (const hand of ['rightHand', 'leftHand'] as DollPart[]) {
    const hr = spans(hand, SKIN)
    const hys = [...hr.keys()].sort((a, b) => a - b)
    if (hys.length < 4) continue
    const ty = hys[Math.floor(hys.length / 2)], tr = hr.get(ty)!
    if (tr[1] - tr[0] < 3) continue
    const inward = (tr[0] + tr[1]) / 2 < CX ? 1 : -1
    setIf(inward > 0 ? tr[1] - 1 : tr[0] + 1, ty, hand, SKIN, S_DEEP, [S_BASE, S_LIGHT, S_DARK, S_TEX])
    const fy = hys[hys.length - 2], fr = hr.get(fy)!
    if (fr[1] - fr[0] >= 3) setIf(Math.round((fr[0] + fr[1]) / 2), fy, hand, SKIN, S_DARK, [S_BASE, S_LIGHT, S_TEX])
  }
  // The tunic: the cloth gathered by the belt, and pleats in the skirt below
  // it (both views). Laces at the collar were tried and didn't show.
  {
    const torso: DollPart = view === 'front' ? 'chest' : 'back'
    const belly: DollPart = view === 'front' ? 'abdomen' : 'back'
    const beltTop = Math.round(f.hipY - 2)
    for (const p of [torso, belly]) {
      const above = spans(p, TUNIC).get(beltTop - 1)
      if (above) for (let x = above[0] + 2; x <= above[1] - 2; x += 3) setIf(x, beltTop - 1, p, TUNIC, S_DARK, [S_BASE, S_LIGHT])
      const sr = spans(p, TUNIC)
      for (const [y, r] of sr) {
        if (y <= f.hipY || y >= f.crotchY + 1) continue
        for (let x = r[0] + 2; x <= r[1] - 2; x += 3) setIf(x, y, p, TUNIC, S_DARK, [S_BASE, S_LIGHT])
      }
    }
  }

  // A woman's bust (front only, Sekmeht 2026-12-08): two rounded shapes, each
  // a light catch on its upper left and a curved shadow under it, meeting in a
  // shadow between them. Sized from the chest that shows between the arms.
  if (view === 'front' && b.bust) {
    const c = curves(b, f)
    const inner = b.shoulderW - b.armR * 0.6 + ARM_OUT_CURVY.shoulder - b.armR
    // Each breast is an ellipse centred `off` from the middle: its upper
    // left catches the light, its lower half is in shade, and a one-pixel
    // curve of deeper shadow runs under it. Rounded shading, not lines, is
    // what reads as a shape at this size.
    const off = Math.max(2.5, inner * 0.46)
    const rx = Math.max(2, inner * 0.42), ry = rx * 0.8
    const cy = c.bustY + 1.5
    const set = (x: number, y: number, s: number) => {
      const i = y * W + x
      if (x >= 0 && x < W && y >= 0 && y < H && partIs(i, 'chest') && mat[i] === TUNIC) shade[i] = s
    }
    for (const cx of [CX - off, CX + off]) {
      for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
        for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
          const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry
          const d = dx * dx + dy * dy
          if (d <= 1) {
            if (dy > 0.25) set(x, y, S_DARK)
            else if (dy < -0.2 && dx < 0.2) set(x, y, S_LIGHT)
          } else if (d <= 1.9 && dy > 0.45) set(x, y, S_DEEP)
        }
      }
    }
  }
  // Belt buckle (front).
  if (view === 'front') {
    for (const y of [f.hipY - 2, f.hipY - 1]) for (const x of [CX - 1, CX]) {
      const i = y * W + x
      if (part[i] && mat[i] === BELT) { mat[i] = M('buckle'); shade[i] = S_BASE }
    }
  }

  // The face (front): brows above the eyes, a shadow beside the nose, and a
  // glint of light in the hair over the brow.
  if (view === 'front') {
    const hairy = b.hair !== 'none' || b.beard !== 'none'
    for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
      let ex0 = W, ex1 = -1, ey0 = H
      for (let i = 0; i < W * H; i++) {
        if (!partIs(i, eye)) continue
        const x = i % W, y = Math.floor(i / W)
        if (x < ex0) ex0 = x
        if (x > ex1) ex1 = x
        if (y < ey0) ey0 = y
      }
      if (ex1 < 0) continue
      // Scales or fur stop at the eye: a clean pixel of skin all round, or a
      // textured face swallows a small eye (a S'Kra Mur's did).
      if (b.texture !== 'none') {
        for (let y = ey0 - 1; y <= ey0 + b.eyeH; y++) for (let x = ex0 - 1; x <= ex1 + 1; x++) {
          const i = nb(x, y)
          if (partIs(i, 'head') && mat[i] === SKIN && shade[i] === S_TEX) shade[i] = S_BASE
        }
      }
      const outward = ex0 + ex1 < W - 1 ? -1 : 1   // away from the middle of the face
      // One row of skin between brow and eye where there is room, so the eye
      // doesn't read as one tall smudge.
      const skinAt = (y: number) => { const i = nb(ex0, y); return partIs(i, 'head') && mat[i] === SKIN }
      const by = skinAt(ey0 - 2) && skinAt(ey0 - 1) ? ey0 - 2 : ey0 - 1
      for (let x = Math.min(ex0, ex0 + outward); x <= Math.max(ex1, ex1 + outward); x++) {
        const i = nb(x, by)
        if (!partIs(i, 'head') || mat[i] !== SKIN) continue
        if (hairy) { mat[i] = HAIR; shade[i] = S_DARK } else shade[i] = S_DEEP
      }
    }
    // Nose: one pixel of shadow on its right side, between eyes and mouth.
    const eyeY = Math.round(f.headTop + b.headH * 0.52)
    const mouthY = Math.round(f.headTop + b.headH * 0.78)
    const ny = Math.min(mouthY - 1, eyeY + b.eyeH + 1)
    const ni = nb(CX, ny)
    if (partIs(ni, 'head') && mat[ni] === SKIN) shade[ni] = S_DARK
    // A beast's face. The mouth row is the anchor (mx0..mx1 at my), the nose row ny.
    if (b.beastFace !== 'none') {
      const MOUTH = M('mouth'), CLAW = M('claw')
      const mx0 = lips.x0, mx1 = lips.x1, my = lips.y
      const skinAt = (x: number, y: number) => { const i = nb(x, y); return partIs(i, 'head') && mat[i] === SKIN ? i : -1 }
      if (mx1 >= 0 && b.beastFace === 'wolf') {
        // A werewolf's face (Sekmeht, 2026-12-18: the first one read as a
        // hamster). The snout from the nose to the chin in the coat's masking;
        // a black nose shaped like a wolf's (a wide row over a narrow one) that
        // runs down into the mouth line; and a snarl one row deep with a fang
        // at each side, set between dark pixels so it shows on a white snout.
        // (A mouth two rows deep read as a scream, a lone wide nose as a grin.)
        const NOSE = M('nose')
        for (let y = ny; y <= my + 3; y++) for (let x = mx0 - 2; x <= mx1 + 2; x++) { const i = skinAt(x, y); if (i >= 0) shade[i] = S_MASK }
        for (let x = mx0 - 1; x <= mx1 + 1; x++) { const i = skinAt(x, ny); if (i >= 0) mat[i] = NOSE }
        // A wet shine on the nose, so it still reads on a black coat.
        { const i = nb(mx0, ny); if (partIs(i, 'head') && mat[i] === NOSE) shade[i] = S_HI }
        for (let y = ny + 1; y < my; y++) for (let x = mx0; x <= mx1; x++) { const i = skinAt(x, y); if (i >= 0) mat[i] = NOSE }
        for (let x = mx0 - 2; x <= mx1 + 2; x++) { const i = nb(x, my); if (partIs(i, 'head') && (mat[i] === SKIN || mat[i] === MOUTH)) mat[i] = MOUTH }
        for (const x of [mx0 - 1, mx1 + 1]) { const i = nb(x, my); if (partIs(i, 'head') && mat[i] === MOUTH) mat[i] = CLAW }
        // An angry brow: each eye's brow drops toward the middle of the face.
        for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
          let ex0 = W, ex1 = -1, ey0 = H
          for (let i = 0; i < W * H; i++) if (partIs(i, eye)) { const x = i % W; ex0 = Math.min(ex0, x); ex1 = Math.max(ex1, x); ey0 = Math.min(ey0, Math.floor(i / W)) }
          if (ex1 < 0) continue
          const toMid = ex0 + ex1 < W - 1 ? 1 : -1
          const inner = toMid > 0 ? ex1 : ex0, outer = toMid > 0 ? ex0 : ex1
          for (let x = 0; x < W; x++) { const i = nb(x, ey0 - 1); if (i >= 0 && partIs(i, 'head') && mat[i] === SKIN && shade[i] === S_DEEP) shade[i] = S_BASE }
          for (const [x, y] of [[outer - toMid, ey0 - 2], [outer, ey0 - 2], [inner, ey0 - 1], [inner + toMid, ey0 - 1]]) {
            const i = skinAt(x, y); if (i >= 0) shade[i] = S_DEEP
          }
        }
        // A smooth face: no fur stripes below the brow (they read as a tabby's).
        let browY = H
        for (let i = 0; i < W * H; i++) if (partIs(i, 'rightEye')) browY = Math.min(browY, Math.floor(i / W) - 2)
        for (let i = 0; i < W * H; i++) if (partIs(i, 'head') && mat[i] === SKIN && shade[i] === S_TEX && Math.floor(i / W) >= browY) shade[i] = S_BASE
      } else if (mx1 >= 0 && b.beastFace === 'lizard') {
        // A reptile's face: two nostrils apart on the nose row, a long thin
        // mouth, and a pale chin under it.
        for (const x of [mx0 - 1, mx1 + 1]) { const i = skinAt(x, ny); if (i >= 0) shade[i] = S_DEEP }
        for (let x = mx0 - 3; x <= mx1 + 3; x++) { const i = skinAt(x, my); if (i >= 0) { mat[i] = MOUTH; shade[i] = S_BASE } }
        for (let x = mx0 - 2; x <= mx1 + 2; x++) { const i = skinAt(x, my + 1); if (i >= 0) shade[i] = S_LIGHT }
      } else if (mx1 >= 0 && b.beastFace === 'cat') {
        // A cat's face: a small pink nose, the mouth's two ends dropping away
        // from it (the "fixed smile"), whiskers on the cheeks, and a dark slit
        // down the middle of each eye.
        for (let y = ny; y <= my; y++) for (let x = mx0 - 1; x <= mx1 + 1; x++) { const i = skinAt(x, y); if (i >= 0) shade[i] = S_LIGHT }
        for (let x = mx0; x <= mx1; x++) { const i = skinAt(x, ny); if (i >= 0) { mat[i] = MOUTH; shade[i] = S_BASE } }
        for (let x = mx0; x <= mx1; x++) { const i = nb(x, my); if (partIs(i, 'head') && mat[i] === MOUTH) { mat[i] = SKIN; shade[i] = S_LIGHT } }
        for (const x of [mx0 - 1, mx1 + 1]) { const i = skinAt(x, my); if (i >= 0) mat[i] = MOUTH }
        for (const [x, y] of [[mx0 - 3, ny], [mx0 - 4, ny], [mx0 - 3, my], [mx0 - 4, my + 1], [mx1 + 3, ny], [mx1 + 4, ny], [mx1 + 3, my], [mx1 + 4, my + 1]]) {
          const i = skinAt(x, y); if (i >= 0) mat[i] = CLAW
        }
      }
    }
    // Rosy cheeks (Halflings): a pixel of the lips' colour under each eye.
    if (b.blush) for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
      let ex0 = W, ey1 = -1
      for (let i = 0; i < W * H; i++) if (partIs(i, eye)) { ex0 = Math.min(ex0, i % W); ey1 = Math.max(ey1, Math.floor(i / W)) }
      if (ey1 < 0) continue
      const outward = ex0 < CX ? -1 : 1
      for (const dx of [0, outward]) { const i = nb(ex0 + (outward < 0 ? 0 : b.eyeW - 1) + dx, ey1 + 2); if (partIs(i, 'head') && mat[i] === SKIN) { mat[i] = M('mouth'); shade[i] = S_BASE } }
    }
    // A big round nose (Gnomes): two columns over two rows, lit left, shaded right.
    if (b.bigNose) for (const [dx, dy, s] of [[-1, -1, S_LIGHT], [0, -1, S_DARK], [-1, 0, S_LIGHT], [0, 0, S_DEEP]] as const) {
      const i = nb(CX + dx, ny + dy)
      if (partIs(i, 'head') && mat[i] === SKIN) shade[i] = s
    }
    // Slit pupils (a cat's or a S'Kra Mur's 3-wide eye): the middle column, dark.
    if (b.beastFace === 'cat' || b.beastFace === 'lizard') for (const eye of ['rightEye', 'leftEye'] as DollPart[]) {
      let ex0 = W, ex1 = -1
      for (let i = 0; i < W * H; i++) if (partIs(i, eye)) { const x = i % W; if (x < ex0) ex0 = x; if (x > ex1) ex1 = x }
      if (ex1 - ex0 !== 2) continue
      for (let i = 0; i < W * H; i++) if (partIs(i, eye) && i % W === ex0 + 1) shade[i] = S_DEEP
    }
  }
  // Facial hair (front). The mouth row is the anchor: a mustache sits on the
  // row above it (over the nose's shadow, which is under the mustache anyway),
  // a full one also takes the mouth's two corners, a drooping one hangs a
  // pixel or two below them. Darker than the hair, so it shows over a beard.
  // A sparse beard lets the skin through in a checker on the face.
  if (view === 'front' && (b.mustache !== 'none' || b.beardSparse || b.beard === 'goatee')) {
    const mx0 = lips.x0, mx1 = lips.x1, my = lips.y
    if (mx1 >= 0) {
      const paint = (x: number, y: number) => {
        const i = nb(x, y)
        if (partIs(i, 'head') && (mat[i] === SKIN || mat[i] === HAIR)) { mat[i] = HAIR; shade[i] = S_DARK }
      }
      // The beard is the hair in the middle of the face and over the neck and
      // chest below it (head hair falls at the sides), all of it sparse.
      if (b.beardSparse) {
        const half = b.headW / 2 * 0.8
        for (let i = 0; i < W * H; i++) {
          if (mat[i] !== HAIR || !(partIs(i, 'head') || partIs(i, 'neck') || partIs(i, 'chest'))) continue
          const x = i % W, y = Math.floor(i / W)
          if (y >= my - 1 && Math.abs(x + 0.5 - CX) <= half && (x + y) % 2 === 0) { mat[i] = SKIN; shade[i] = S_BASE }
        }
      }
      // A goatee: the chin only, from under the mouth down to the jaw.
      if (b.beard === 'goatee') for (let y = my + 1; y <= my + 3; y++) for (let x = mx0 - 1; x <= mx1 + 1; x++) {
        const i = nb(x, y)
        if (!partIs(i, 'head') || mat[i] !== SKIN || (b.beardSparse && (x + y) % 2 === 0)) continue
        mat[i] = HAIR; shade[i] = S_BASE
      }
      if (b.mustache !== 'none') {
        const wide = b.mustache === 'thin' ? 1 : 2
        for (let x = mx0 - wide; x <= mx1 + wide; x++) paint(x, my - 1)
        if (b.mustache !== 'thin') { paint(mx0 - 2, my); paint(mx1 + 2, my) }
        if (b.mustache === 'droop') for (const dy of [1, 2]) { paint(mx0 - 2, my + dy); paint(mx1 + 2, my + dy) }
      }
    }
  }
  // A reptile's pale throat: the middle of the neck, front only.
  if (view === 'front' && b.beastFace === 'lizard') for (let i = 0; i < W * H; i++) {
    if (!partIs(i, 'neck') || mat[i] !== SKIN) continue
    if (Math.abs((i % W) + 0.5 - CX) <= b.neckW * 0.5) shade[i] = S_LIGHT
  }
  // A werewolf's ruff: ragged fur over the collar and shoulders, both views.
  if (b.beastFace === 'wolf') {
    const torso: DollPart = view === 'front' ? 'chest' : 'back'
    const reach = b.neckW + 4
    for (let x = Math.floor(CX - reach); x <= Math.ceil(CX + reach); x++) {
      const depth = 1 + ((x * 7 + 3) % 3)   // 1–3 pixels, ragged
      for (let y = Math.floor(f.shoulderY) - 1; y < Math.floor(f.shoulderY) + depth; y++) {
        const i = nb(x, y)
        // Pale, like a wolf's throat and chest (the coat's marking colour).
        if (partIs(i, torso) && mat[i] === TUNIC) { mat[i] = SKIN; shade[i] = (x + y) % 3 === 0 ? S_BASE : S_MARK }
      }
    }
    // The inside of each ear, front only: every ear pixel above the head with
    // ear on both sides of it. Strictly above: the head's own top row counted
    // too drew a dark band between the ears on a bald wolf (bug check, 2026-12-18).
    if (view === 'front') for (let i = 0; i < W * H; i++) {
      if (!partIs(i, 'head') || mat[i] !== SKIN || Math.floor(i / W) >= f.headTop) continue
      if (partIs(i - 1, 'head') && partIs(i + 1, 'head')) shade[i] = S_DEEP
    }
    // The tail's tip, the bottom three rows of its fur (back view only: the
    // tail is drawn only from the back).
    let tipY = -1
    for (let i = 0; i < W * H; i++) if (partIs(i, 'tail') && mat[i] === SKIN) tipY = Math.max(tipY, Math.floor(i / W))
    if (tipY >= 0) for (let i = 0; i < W * H; i++) if (partIs(i, 'tail') && mat[i] === SKIN && Math.floor(i / W) > tipY - 3) shade[i] = S_MARK
  }
  // Claws (moonskin): the bottom row of each hand, every other pixel.
  if (b.claws) {
    const CLAW = M('claw')
    for (const hand of ['rightHand', 'leftHand'] as DollPart[]) {
      let by = -1
      for (let i = 0; i < W * H; i++) if (partIs(i, hand) && mat[i] === SKIN) by = Math.max(by, Math.floor(i / W))
      if (by < 0) continue
      let n = 0
      for (let x = 0; x < W; x++) {
        const i = nb(x, by)
        if (!partIs(i, hand) || mat[i] !== SKIN) continue
        if (n++ % 2 === 0) mat[i] = CLAW
      }
    }
  }
  // A material with no shading (a nose, a fang, the mouth) painted over the
  // snout or ruff keeps no coat colour: in CSS a shade class sets the fill,
  // so a 'mask' shade would paint the nose in the masking colour.
  for (let i = 0; i < W * H; i++) if ((shade[i] === S_MARK || shade[i] === S_MASK) && NO_SHADE.has(MATS[mat[i]])) shade[i] = S_BASE
  // Hair sheen: the highlit pixels along the top of the hair glint.
  for (let i = 0; i < W * H; i++) {
    if (part[i] && mat[i] === HAIR && shade[i] === S_LIGHT) {
      const up = i - W
      if (up < 0 || !part[up]) shade[i] = S_HI
    }
  }
}

const rigCache = new Map<string, DollRig>()

/**
 * The figure for a race and gender, optionally without some parts (a useless
 * neck takes the head and both eyes; a useless arm takes its hand). A figure
 * with parts missing keeps the WHOLE figure's box, so it doesn't jump in size.
 */
/** `hair` overrides the race's hair shape (a LOOK at yourself, dollLooks.ts);
 *  a race drawn without hair (Gor'Tog, S'Kra Mur, Prydaen) never grows any.
 *  `moonskin` draws a Rakash in moonskin (moonskinParams); other races ignore it. */
export function buildDoll(race: DollRace, gender: DollGender, missing: readonly DollLoss[] = [], hair?: 'none' | 'short' | 'long', moonskin = false, face?: DollFace): DollRig {
  const gone = new Set<DollLoss>(missing)
  if (gone.has('head')) { gone.add('rightEye'); gone.add('leftEye') }
  if (gone.has('rightForearm')) gone.add('rightHand')
  if (gone.has('leftForearm')) gone.add('leftHand')
  const moon = moonskin && race === 'rakash'
  const b = moon ? moonskinParams(bodyParams(race, gender)) : bodyParams(race, gender)
  if (hair && b.hair !== 'none') b.hair = hair
  // Facial hair from a LOOK (dollLooks.ts), any gender; never on a race
  // without it (Sekmeht: Gor'Tog and S'Kra Mur; Elanthipedia "Facial Hair":
  // "all races except Gor'Togs, Prydaen, and S'Kra Mur").
  // Not in moonskin either: the fur and the muzzle take over the face (bug
  // check, 2026-12-11: a stored mustache painted over the wolf's nose).
  if (face && !moon && race !== 'gortog' && race !== 'skramur' && race !== 'prydaen') {
    b.beard = face.beard; b.beardSparse = face.beard !== 'none' && face.sparse; b.mustache = face.mustache
  }
  const key = race + '|' + gender + '|' + [...gone].sort().join(',') + '|' + b.hair + (moon ? '|moon' : '')
    + '|' + b.beard + (b.beardSparse ? 's' : '') + '|' + b.mustache
  const hit = rigCache.get(key)
  if (hit) return hit
  const front = rasterise(b, 'front', gone), back = rasterise(b, 'back', gone)
  const box = gone.size ? buildDoll(race, gender, [], hair, moon, face).box : figureBox([front, back])
  const rig: DollRig = { race, gender, key, missing: gone, w: DOLL_W, h: DOLL_H, front, back, box }
  rigCache.set(key, rig)
  return rig
}

// ── Wound marks ─────────────────────────────────────────────────────────────
// Deterministic pixel marks for a wound or scar on one part in one view. The
// same seed gives the same marks every render, and a heavier wound EXTENDS a
// lighter one's marks (a scratch grows into a cut in the same place) rather
// than reshuffling them, so a change of severity reads as "worse".

export type MarkKind = 'cut' | 'blood' | 'tear' | 'scar'
export interface DollMarks { kind: MarkKind; d: string }

function seeded(str: string): () => number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const markCache = new Map<string, DollMarks[]>()

/**
 * Marks for `part` at wound rank `wound` (1–3) or, when `wound` is 0, scar
 * rank `scar` (1–3). Empty when the part isn't drawn in this view.
 */
export function woundMarks(rig: DollRig, view: DollView, part: DollPart, wound: number, scar: number): DollMarks[] {
  if (wound <= 0 && scar <= 0) return []
  const key = `${rig.key}|${view}|${part}|${wound}|${scar}`
  const hit = markCache.get(key)
  if (hit) return hit
  const r = rig[view]
  const px = r.pixels[part]
  const out: DollMarks[] = []
  markCache.set(key, out)
  if (!px || px.length === 0) return out
  const W = rig.w
  const inPart = new Set(px.map(([x, y]) => y * W + x))
  const pid = PART_INDEX.get(part)!
  const cells: Record<MarkKind, Set<number>> = { cut: new Set(), blood: new Set(), tear: new Set(), scar: new Set() }
  const put = (k: MarkKind, x: number, y: number, inside = true) => {
    const i = y * W + x
    if (x < 0 || y < 0 || x >= W || y >= rig.h) return
    if (inside && !inPart.has(i)) return
    cells[k].add(i)
  }

  if (part === 'rightEye' || part === 'leftEye') {
    // An eye is a pixel or two, so the wound is graded around it (Sekmeht,
    // 2026-12-11: Valadus' "faint scuffing to the right eye" filled the eye in
    // blood red and read as bleeding). Light: the eye keeps its colour and gets
    // a dark scuff on the skin at its outer corner. Moderate: scuffs above and
    // below, and the eye's bottom row reddened. Severe: the whole eye red, with
    // blood running below it.
    const [ex, ey] = px.reduce((a, p) => (p[1] > a[1] ? p : a))
    if (wound > 0) {
      const skinAt = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < rig.h
        && !inPart.has(y * W + x) && !!r.part[y * W + x] && MATS[r.mat[y * W + x]] === 'skin'
      const minY = Math.min(...px.map(p => p[1])), maxY = Math.max(...px.map(p => p[1]))
      // The outer corner: the eye pixel farthest from the figure's middle.
      const ox = px.reduce((a, p) => (Math.abs(p[0] - W / 2) > Math.abs(a - W / 2) ? p[0] : a), px[0][0])
      const scuff = (y: number) => { if (skinAt(ox, y)) { put('cut', ox, y, false); return true } return false }
      if (wound === 1) { if (!scuff(maxY + 1)) scuff(minY - 1) }
      else if (wound === 2) {
        scuff(maxY + 1); scuff(minY - 1)
        for (const [x, y] of px) if (y === maxY) put('blood', x, y)
      } else {
        for (const [x, y] of px) put('blood', x, y)
        for (let d = 1; d <= 2; d++) put('blood', ex, ey + d, false)
      }
    } else {
      // The scar sits on the brow above the eye, if that is skin (not hair).
      const by = px[0][1] - 1
      if (by >= 0 && MATS[r.mat[by * W + ex]] === 'skin' && r.part[by * W + ex]) put('scar', ex, by, false)
    }
    return finish(out, cells, W)
  }

  // Candidate centres in a stable order, away from the very edge if possible.
  const rnd = seeded(`${rig.race}|${rig.gender}|${view}|${part}`)
  const inner = px.filter(([x, y]) => inPart.has(y * W + x - 1) && inPart.has(y * W + x + 1))
  const pool = (inner.length >= 3 ? inner : px).slice()
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
  const area = px.length
  const count = (per: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(area / per)))
  const isCloth = (x: number, y: number) => {
    const m = r.mat[y * W + x]
    return r.part[y * W + x] === pid && (MATS[m] === 'tunic' || MATS[m] === 'pants')
  }

  if (wound > 0) {
    const n = wound === 1 ? count(45, 1, 3) : wound === 2 ? count(30, 1, 4) : count(22, 2, 6)
    const len = wound === 1 ? 2 : wound === 2 ? 3 : 4
    for (let m = 0; m < n && m < pool.length; m++) {
      const [cx, cy] = pool[m]
      const dir = rnd() < 0.5 ? 1 : -1
      for (let k = 0; k < len; k++) put('cut', cx + dir * k, cy + k)
      if (wound >= 2) {
        if (isCloth(cx, cy)) put('tear', cx - dir, cy)
        put('blood', cx + dir * (len - 1), cy + len)
      }
      if (wound >= 3) {
        put('blood', cx + dir, cy)
        put('blood', cx, cy + 1 + (len >> 1))
      }
    }
    if (wound >= 3) {
      // A drip off the part's lowest pixel, falling outside the body.
      const low = px.reduce((a, p) => (p[1] > a[1] ? p : a))
      for (let d = 1; d <= 3; d++) put('blood', low[0], low[1] + d, false)
    }
  } else {
    // A scar is on the skin, so only bare skin shows one (Sekmeht's review:
    // scar lines on a tunic or boots read as paint). A part with no skin in
    // this view (a clothed chest or back, legs in trousers) shows none; the
    // list's scar chip still names it.
    const isSkin = (x: number, y: number) => {
      const i = y * W + x
      return r.part[i] === pid && MATS[r.mat[i]] === 'skin'
    }
    // Prefer skin away from the edge; a long-haired head from behind has only
    // an ear or two of skin, all edge, so fall back to any skin pixel.
    let skin = pool.filter(([x, y]) => isSkin(x, y))
    if (skin.length === 0) skin = px.filter(([x, y]) => isSkin(x, y))
    const n = Math.min(scar + (skin.length > 60 ? 1 : 0), skin.length)
    for (let m = 0; m < n; m++) {
      const [cx, cy] = skin[m]
      const len = scar + 1
      for (let k = 0; k < len; k++) {
        const x = cx + k, y = cy - (k >> 1)
        if (isSkin(x, y)) put('scar', x, y)
      }
    }
  }
  return finish(out, cells, W)
}

function finish<K extends string>(out: Array<{ kind: K; d: string }>, cells: Record<K, Set<number>>, W: number,
  order: readonly K[] = ['scar', 'tear', 'cut', 'blood'] as unknown as K[]): Array<{ kind: K; d: string }> {
  // Later kinds draw over earlier: a cut over a tear, blood over both.
  for (const kind of order) {
    const s = cells[kind]
    if (s.size === 0) continue
    const sorted = [...s].sort((a, b) => a - b)
    let d = '', i = 0
    while (i < sorted.length) {
      let n = 1
      while (i + n < sorted.length && sorted[i + n] === sorted[i] + n && (sorted[i] % W) + n < W) n++
      d += `M${sorted[i] % W} ${Math.floor(sorted[i] / W)}h${n}v1h-${n}z`
      i += n
    }
    out.push({ kind, d })
  }
  return out
}

// ── Lodged items ────────────────────────────────────────────────────────────
// Something stuck in a part (HEALTH's lodged line, healthExtract.ts
// parseLodged): a dark entry pixel on the part and a short shaft sticking out
// of it, up and away from the figure's middle, with a dark edge. The shallower
// it sits, the more shaft shows (loosely hanging 8 pixels … savagely 3). An arrow, bolt or
// quarrel gets fletching at the tail. The shaft may leave the part (it sticks
// out), never the grid.

export type LodgedMarkKind = 'edge' | 'entry' | 'shaft' | 'fletch'
const lodgedCache = new Map<string, Array<{ kind: LodgedMarkKind; d: string }>>()

export function lodgedMarks(rig: DollRig, view: DollView, part: DollPart, depth: number, fletched: boolean, index = 0): Array<{ kind: LodgedMarkKind; d: string }> {
  const key = `${rig.key}|${view}|${part}|${depth}|${fletched ? 1 : 0}|${index}`
  const hit = lodgedCache.get(key)
  if (hit) return hit
  const out: Array<{ kind: LodgedMarkKind; d: string }> = []
  lodgedCache.set(key, out)
  const r = rig[view]
  const px = r.pixels[part]
  if (!px || px.length === 0) return out
  const W = rig.w, H = rig.h
  // The anchor: the part pixel nearest its middle, stepping out a little per
  // extra item so two bolts in one part don't overlap.
  const cx = px.reduce((s, p) => s + p[0], 0) / px.length, cy = px.reduce((s, p) => s + p[1], 0) / px.length
  const byDist = px.slice().sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy))
  const [ax, ay] = byDist[Math.min(byDist.length - 1, index * 3)]
  // Away from the figure's middle (the body's mean x), up. A part on the
  // middle line (chest, abdomen, back, head, neck) leans right.
  let sx = 0, n = 0
  for (const ps of Object.values(r.pixels)) for (const p of ps ?? []) { sx += p[0]; n++ }
  const mid = n ? sx / n : W / 2
  const dx = Math.abs(ax - mid) < 3 ? (index % 2 ? -1 : 1) : ax > mid ? 1 : -1
  const len = [8, 8, 7, 5, 4, 3][Math.max(1, Math.min(5, depth))]
  const cells: Record<LodgedMarkKind, Set<number>> = { edge: new Set(), entry: new Set(), shaft: new Set(), fletch: new Set() }
  const put = (k: LodgedMarkKind, x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) cells[k].add(y * W + x) }
  put('entry', ax, ay)
  for (let i = 1; i <= len; i++) put('shaft', ax + dx * i, ay - i)
  if (fletched) {
    // Vanes either side of the last two shaft pixels, square to the shaft
    // (the shaft runs (dx, -1), so the sides are (dx, 1) and (-dx, -1)).
    for (const k of [len, len - 1]) {
      if (k < 2) continue
      const x = ax + dx * k, y = ay - k
      put('fletch', x + dx, y + 1); put('fletch', x - dx, y - 1)
    }
  }
  // A dark edge round the shaft and feathers (4 ways), so they stand off a
  // shirt, skin or the scene behind them on any theme.
  const solid = new Set([...cells.shaft, ...cells.fletch])
  for (const i of solid) {
    const x = i % W, y = Math.floor(i / W)
    for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + ex, ny = y + ey
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue
      const j = ny * W + nx
      if (!solid.has(j) && !cells.entry.has(j)) cells.edge.add(j)
    }
  }
  return finish(out, cells, W, ['edge', 'entry', 'shaft', 'fletch'])
}

// ── Ash ─────────────────────────────────────────────────────────────────────
// A disintegrated character (Sekmeht, 2026-12-10: a teleport trap with its
// moon down) is drawn as a heap of ash where the feet were, in place of the
// figure: a mound (lighter on top, darker at the floor), dark specks, two
// faint embers and a few flecks drifting above. Seeded, so the same body
// always leaves the same heap. Width follows the figure's, so a Gor'Tog
// leaves more ash than a Halfling. From the front, a pair of eyes pokes out of
// the top of the heap, in the character's own eye colour, and blinks now and
// then (Sekmeht, 2026-12-11; the blink is the doll's timer, `idoll-ash--blink`):
// each eye a 2×2 white with its iris in the lower right, the lower row sunk in
// the ash; `eyeLid` is the closed eye, shown only while blinking.

export type AshKind = 'ashDark' | 'ash' | 'ashLight' | 'speck' | 'ember' | 'fleck' | 'eyeWhite' | 'eyeIris' | 'eyeLid'
const ashCache = new Map<string, Array<{ kind: AshKind; d: string }>>()

export function ashPile(rig: DollRig, view: DollView): Array<{ kind: AshKind; d: string }> {
  const key = `${rig.key}|${view}`
  const hit = ashCache.get(key)
  if (hit) return hit
  const out: Array<{ kind: AshKind; d: string }> = []
  ashCache.set(key, out)
  const r = rig[view]
  const W = rig.w, H = rig.h
  let minX = W, maxX = 0, maxY = 0, sx = 0, n = 0
  for (const ps of Object.values(r.pixels)) for (const [x, y] of ps ?? []) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); sx += x; n++ }
  if (!n) return out
  const cx = Math.round(sx / n), floor = maxY
  const R = Math.max(6, Math.round((maxX - minX) * 0.42)), top = Math.max(3, Math.round(R * 0.5))
  const rnd = seeded(`${rig.race}|${rig.gender}|${view}|ash`)
  const cells: Record<AshKind, Set<number>> = { ashDark: new Set(), ash: new Set(), ashLight: new Set(), speck: new Set(), ember: new Set(), fleck: new Set(), eyeWhite: new Set(), eyeIris: new Set(), eyeLid: new Set() }
  const put = (k: AshKind, x: number, y: number) => { if (x >= 0 && y >= 0 && x < W && y < H) cells[k].add(y * W + x) }
  const tops: Array<[number, number]> = []
  for (let dx = -R; dx <= R; dx++) {
    const t = Math.abs(dx) / R
    const h = Math.max(1, Math.round(top * Math.sqrt(1 - t * t) + (rnd() - 0.5) * 1.2))
    const x = cx + dx
    for (let k = 0; k < h; k++) {
      const y = floor - k
      put(k === h - 1 ? 'ashLight' : k === 0 ? 'ashDark' : 'ash', x, y)
      if (k > 0 && k < h - 1 && rnd() < 0.18) put('speck', x, y)
    }
    tops.push([x, floor - h + 1])
  }
  // Two embers near the top of the heap, a few flecks drifting above it.
  const mid = tops.filter(([x]) => Math.abs(x - cx) <= R / 2)
  for (let e = 0; e < 2 && mid.length; e++) { const [x, y] = mid[Math.floor(rnd() * mid.length)]; put('ember', x, y + 1) }
  for (let f = 0; f < 5; f++) put('fleck', cx + Math.round((rnd() - 0.5) * R * 1.6), floor - top - 2 - Math.floor(rnd() * top * 2))
  for (const k of ['ash', 'ashLight', 'ashDark'] as AshKind[]) for (const i of cells.speck) cells[k].delete(i)
  for (const k of ['ash', 'ashLight', 'ashDark', 'speck'] as AshKind[]) for (const i of cells.ember) cells[k].delete(i)
  if (view === 'front') {
    // The highest point of the heap's middle: the lower row of each eye sits on it.
    const yTop = Math.min(...tops.filter(([x]) => Math.abs(x - cx) <= 2).map(([, y]) => y))
    for (const ex of [cx - 2, cx + 1]) {
      for (const [x, y] of [[ex, yTop - 1], [ex + 1, yTop - 1], [ex, yTop]] as Array<[number, number]>) put('eyeWhite', x, y)
      put('eyeIris', ex + 1, yTop)
      put('eyeLid', ex, yTop); put('eyeLid', ex + 1, yTop)
    }
    const eyes = new Set([...cells.eyeWhite, ...cells.eyeIris])
    for (const k of ['ash', 'ashLight', 'ashDark', 'speck', 'ember', 'fleck'] as AshKind[]) for (const i of eyes) cells[k].delete(i)
  }
  return finish(out, cells, W, ['ashDark', 'ash', 'ashLight', 'speck', 'ember', 'fleck', 'eyeWhite', 'eyeIris', 'eyeLid'])
}

// ── HEALTH marks ────────────────────────────────────────────────────────────
// What the HEALTH reply adds on top of the injury window's ranks: blood running
// from a part that bleeds outside, bruising where it bleeds (or is hurt)
// inside, and bandages where a wound was tended. Deterministic, like the
// wound marks, and seeded on their own so they never move the cuts.

export type HealthMarkKind = 'crush' | 'bruise' | 'bruiseCore' | 'crack' | 'holeRim' | 'hole' | 'scarRim' | 'scarHole'
  | 'socket' | 'blind' | 'clot' | 'bleedDark' | 'bleed' | 'bandage' | 'bandageShade' | 'seep'
  | 'flame' | 'flameMid' | 'flameCore'

/** A useless part that stays on the figure (dollHealth.ts partLook): a limb,
 *  hand or head CRUSHED; a torso part CRACKED inside (shattered ribs, spine) or
 *  holed outside (raw, or healed over as scar); an eye an empty socket (raw or
 *  healed) or BLIND. A stump is a cut (DollCut), and a paralyzed part only
 *  greys (CSS), so neither is a mark. */
export type UselessMark = 'crushed' | 'cracked' | 'hole' | 'holeHealed' | 'cavity' | 'cavityHealed' | 'blind'
export interface DollHealthMarks { kind: HealthMarkKind; d: string }

export interface HealthMarkInput {
  /** Open bleeding outside, in four steps over the game's 22 levels
   *  (bleedStep): 0 none, 1 slight–moderate, 2 bad–very heavy,
   *  3 severe–very profuse, 4 massive–death awaits. */
  bleed: 0 | 1 | 2 | 3 | 4
  /** Clotted outside (not tended, not bleeding): dried blood. */
  clotted: boolean
  /** Tended outside: a bandage. */
  bandage: boolean
  /** Tended but still bleeding: blood seeping through the bandage. */
  seep: boolean
  /** Inside: 0 none, 1 an internal wound, 2 bleeding inside, 3 heavy bleeding inside. */
  bruise: 0 | 1 | 2 | 3
  /** Useless, and drawn as such (absent: not useless, or shown another way). */
  useless?: UselessMark
  /** On fire: flames rising off the part, drawn over everything else. */
  fire?: boolean
}

// One flame tongue, 5 wide: r = red edge, o = orange, Y = yellow core. Two
// leaning ways, picked per tongue.
const FLAME: readonly string[][] = [
  ['..r..', '..rr.', '.ror.', '.roor', 'roYor', 'rYYYr', '.rYr.'],
  ['..r..', '.rr..', '.ror.', 'roor.', 'roYor', 'rYYYr', '.rYr.'],
]

const HEALTH_ORDER: readonly HealthMarkKind[] = ['crush', 'bruise', 'bruiseCore', 'crack', 'holeRim', 'hole', 'scarRim', 'scarHole',
  'socket', 'blind', 'clot', 'bleedDark', 'bleed', 'bandage', 'bandageShade', 'seep', 'flame', 'flameMid', 'flameCore']
const healthCache = new Map<string, DollHealthMarks[]>()

export function healthMarks(rig: DollRig, view: DollView, part: DollPart, m: HealthMarkInput): DollHealthMarks[] {
  const key = `${rig.key}|${view}|${part}|${m.bleed}|${m.clotted}|${m.bandage}|${m.seep}|${m.bruise}|${m.useless ?? ''}|${m.fire ? 1 : 0}`
  const hit = healthCache.get(key)
  if (hit) return hit
  const out: DollHealthMarks[] = []
  healthCache.set(key, out)
  const r = rig[view]
  const px = r.pixels[part]
  if (!px || px.length === 0) return out
  const W = rig.w, H = rig.h
  const inPart = new Set(px.map(([x, y]) => y * W + x))
  const cells = Object.fromEntries(HEALTH_ORDER.map(k => [k, new Set<number>()])) as Record<HealthMarkKind, Set<number>>
  // where: 'part' = only this part's pixels, 'body' = any body pixel, 'any' = also empty space (a drip).
  const put = (k: HealthMarkKind, x: number, y: number, where: 'part' | 'body' | 'any' = 'part') => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false
    const i = y * W + x
    if (where === 'part' && !inPart.has(i)) return false
    if (where === 'body' && !r.part[i]) return false
    cells[k].add(i)
    return true
  }
  const xs = px.map(p => p[0]), ys = px.map(p => p[1])
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const isEye = part === 'rightEye' || part === 'leftEye'
  const rnd = seeded(`${rig.race}|${rig.gender}|${view}|${part}|health`)
  const inner = px.filter(([x, y]) => inPart.has(y * W + x - 1) && inPart.has(y * W + x + 1))
  const pool = (inner.length >= 3 ? inner : px).slice()
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]] }
  const headPx = (x: number, y: number) => { const i = y * W + x; return x >= 0 && x < W && y >= 0 && y < H && r.part[i] === PART_INDEX.get('head') }

  // Bruising (inside): soft blotches, a darker core.
  if (m.bruise > 0) {
    if (isEye) {
      // A black eye: the skin around the eye.
      for (const [x, y] of px) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (headPx(x + dx, y + dy)) put(m.bruise >= 2 ? 'bruiseCore' : 'bruise', x + dx, y + dy, 'body')
      }
    } else {
      const blobs = m.bruise === 1 ? 1 : m.bruise === 2 ? 2 : 3
      const rad = m.bruise === 1 ? 1.6 : m.bruise === 2 ? 2.3 : 2.9
      for (let b = 0; b < blobs && b < pool.length; b++) {
        const [cx, cy] = pool[b]
        for (const [x, y] of px) {
          const d = Math.hypot(x - cx, (y - cy) * 0.85)
          if (d <= rad * 0.5) put('bruiseCore', x, y)
          else if (d <= rad) put('bruise', x, y)
        }
      }
    }
  }

  // Useless, drawn on the part (cuts and greying are done elsewhere).
  if (m.useless) {
    const u = m.useless
    // Jagged crack lines across the part: from its left edge to its right,
    // stepping up and down a pixel, at a few heights.
    const cracks = (n: number) => {
      const span = maxY - minY
      for (let c = 0; c < n; c++) {
        const y0 = minY + Math.round(span * (n === 1 ? 0.5 : 0.2 + (0.6 * c) / (n - 1)))
        let y = y0
        for (let x = minX; x <= maxX; x++) {
          put('crack', x, y)
          // Step towards a jitter around y0, so the line stays near its height.
          const want = y0 + (rnd() < 0.5 ? -1 : 1)
          if (rnd() < 0.55) y += want > y ? 1 : want < y ? -1 : 0
          if (Math.abs(y - y0) > 1) y = y0 + Math.sign(y - y0)
        }
      }
    }
    // A hole near the middle of the part: dark inside, a ring of flesh round it.
    const hole = (healed: boolean) => {
      const cx = (minX + maxX) / 2, cy = minY + (maxY - minY) * 0.45
      const rx = Math.max(1.6, Math.min(4.5, (maxX - minX) * 0.24)), ry = Math.max(1.4, Math.min(4, (maxY - minY) * 0.18))
      for (const [x, y] of px) {
        const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry)
        if (d <= 1) put(healed ? 'scarHole' : 'hole', x, y)
        else if (d <= 1.55) put(healed ? 'scarRim' : 'holeRim', x, y)
      }
    }
    if (isEye) {
      if (u === 'blind') for (const [x, y] of px) put('blind', x, y)
      else {
        // An empty socket: the eye dark, the skin round it raw (or scarred).
        const healed = u === 'cavityHealed'
        for (const [x, y] of px) put('socket', x, y)
        for (const [x, y] of px) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (headPx(x + dx, y + dy) && !inPart.has((y + dy) * W + x + dx)) put(healed ? 'scarRim' : 'holeRim', x + dx, y + dy, 'body')
        }
      }
    } else if (u === 'crushed') {
      for (const [x, y] of px) put('crush', x, y)
      cracks(maxY - minY > 14 ? 3 : 2)
    } else if (u === 'cracked') {
      for (const [x, y] of px) put('bruise', x, y)
      for (let b = 0; b < 2 && b < pool.length; b++) {
        const [cx, cy] = pool[b]
        for (const [x, y] of px) if (Math.hypot(x - cx, (y - cy) * 0.85) <= 2.6) put('bruiseCore', x, y)
      }
      cracks(3)
    } else if (u === 'hole' || u === 'holeHealed') {
      hole(u === 'holeHealed')
    }
  }

  // Bandage (tended outside).
  if (m.bandage) {
    const band = (y: number) => {
      for (const [x, py] of px) if (py === y) put((x + y) % 4 === 0 ? 'bandageShade' : 'bandage', x, y)
    }
    if (isEye) {
      // A patch over the eye, and a strap across the head at the eye's top row.
      for (const [x, y] of px) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (headPx(x + dx, y + dy) || inPart.has((y + dy) * W + x + dx)) put('bandage', x + dx, y + dy, 'body')
      }
      for (let x = 0; x < W; x++) if (headPx(x, minY - 1)) put('bandageShade', x, minY - 1, 'body')
    } else if (part === 'rightHand' || part === 'leftHand' || part === 'neck') {
      // Wrapped whole; the bottom row in shade, unless that is the only row.
      // A row is one with at least three pixels, so a stray pixel or two of
      // hair beside a short neck (a Gnome woman's) can't make one row two.
      const perRow = new Map<number, number>()
      for (const [, y] of px) perRow.set(y, (perRow.get(y) ?? 0) + 1)
      const rows = [...perRow].filter(([, n]) => n >= 3).length
      for (const [x, y] of px) put((y === maxY && rows > 1) || (x + y) % 3 === 0 ? 'bandageShade' : 'bandage', x, y)
    } else if (part === 'head') {
      const y0 = minY + Math.round((maxY - minY) * 0.26)
      band(y0); band(y0 + 1)
      for (const [x, y] of px) if (y === y0 + 2) put('bandageShade', x, y)
    } else if (part === 'chest' || part === 'abdomen' || part === 'back') {
      // A sash from the left shoulder down to the right hip.
      const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY)
      for (const [x, y] of px) {
        const d = Math.abs((x - minX) / w - (y - minY) / h)
        if (d < 0.11) put('bandage', x, y)
        else if (d < 0.15) put('bandageShade', x, y)
      }
    } else {
      // Limbs and the tail: wraps across, on the lower half for an arm (the
      // forearm), lower thigh and knee for a leg.
      const span = maxY - minY
      const at = part === 'rightArm' || part === 'leftArm'
        ? (span > 22 ? [0.5, 0.78] : [0.7])
        : (span > 22 ? [0.32, 0.6] : [0.5])
      for (const f of at) {
        const c = minY + Math.round(span * f)
        band(c - 1); band(c)
        for (const [x, y] of px) if (y === c + 1) put('bandageShade', x, y)
      }
    }
    if (m.seep) {
      // Blood soaking through: a spot in the middle of the bandage.
      const bandPx = [...cells.bandage].sort((a, b) => a - b)
      const mid = bandPx[Math.floor(bandPx.length / 2)]
      if (mid !== undefined) {
        const x = mid % W, y = Math.floor(mid / W)
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) if (cells.bandage.has((y + dy) * W + x + dx)) put('seep', x + dx, y + dy, 'body')
      }
    }
  }

  // Open bleeding (outside): streaks running down, and drips off the part.
  if (m.bleed > 0 && !m.bandage) {
    // Each step adds streaks, makes them longer, and from step 3 two pixels wide.
    const n = [0, 2, 3, 5, 7][m.bleed]
    const len = [0, 3, 5, 7, 10][m.bleed]
    const wide = m.bleed >= 3
    if (isEye) {
      const [ex, ey] = px.reduce((a, p) => (p[1] > a[1] ? p : a))
      for (const [x, y] of px) put('bleed', x, y)
      for (let d = 1; d <= m.bleed + 1; d++) put(d === 1 ? 'bleed' : 'bleedDark', ex, ey + d, 'body')
    } else {
      for (let s = 0; s < n && s < pool.length; s++) {
        const [sx, sy] = pool[s]
        for (let k = 0; k < len; k++) {
          if (!put(k < 2 ? 'bleed' : 'bleedDark', sx, sy + k, 'body')) break
          if (wide) put(k < 2 ? 'bleed' : 'bleedDark', sx + 1, sy + k, 'body')
        }
      }
      if (m.bleed >= 2) {
        // Drips off the bottom of the part, falling clear of the body; from
        // step 4 a second stream off the other side.
        const bottom = px.filter(([, y]) => y === maxY).sort((a, b) => a[0] - b[0])
        const streams = m.bleed >= 4 ? [bottom[0][0], bottom[bottom.length - 1][0]] : [bottom[Math.floor(bottom.length / 2)][0]]
        const drops = m.bleed === 2 ? [1, 2] : m.bleed === 3 ? [1, 2, 4, 5] : [1, 2, 3, 5, 6, 8]
        for (const dx of streams) for (const d of drops) put(d === 1 ? 'bleed' : 'bleedDark', dx, maxY + d, 'any')
      }
    }
  } else if (m.clotted && !m.bandage) {
    for (let s = 0; s < 2 && s < pool.length; s++) {
      const [x, y] = pool[s]
      put('clot', x, y); put('clot', x + 1, y); put('clot', x, y + 1)
    }
  }

  // On fire: a few small flame tongues rising off the part (FLAME, below),
  // more on a bigger part, spread across it, each with its root on the part
  // and its tip above. Drawn last, so they cover bandages and blood; they may
  // rise over a neighbour or into empty space.
  if (m.fire) {
    const n = Math.max(1, Math.min(4, Math.round(px.length / 45)))
    const byX = pool.slice(0, Math.max(n * 3, n)).sort((a, b) => a[0] - b[0])
    const seeds = n === 1
      ? [[Math.round((minX + maxX) / 2), maxY] as const]
      : Array.from({ length: n }, (_, i) => byX[Math.min(byX.length - 1, Math.round((i + 0.5) * byX.length / n - 0.5))])
    seeds.forEach(([sx, sy], i) => {
      const art = FLAME[(i + (rnd() < 0.5 ? 1 : 0)) % FLAME.length]
      const h = art.length
      art.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          const k = row[c] === 'r' ? 'flame' : row[c] === 'o' ? 'flameMid' : row[c] === 'Y' ? 'flameCore' : null
          if (k) put(k, sx - 2 + c, sy - (h - 1) + r, 'any')
        }
      })
    })
  }
  return finish(out, cells, W, HEALTH_ORDER)
}
