// What the Injuries Doll draws from a HEALTH reply (DESIGN §34.9 item 5,
// phase 3) — turns the parsed reply (shared/healthExtract.ts) into the rig's
// health-mark inputs, the parts the figure is drawn without, and the words the
// list shows.
//
// Rules (Sekmeht, 2026-12-07):
//   • A useless neck means no head (whatever the words), ending in a stump.
//   • Any other useless part follows HEALTH's words (healthExtract.ts tags
//     each level-8 wording with a look). A stump or torn-away arm ends at the
//     elbow and takes its hand; a leg ends at the knee; a hand cut off on its
//     own ends at the wrist (a hand on a cut arm is simply gone: in the game it
//     doesn't bleed then). Shattered = crushed, paralyzed = limp and greyed,
//     both left in place. The torso can't go: torn = a gaping hole (scarred
//     over when healed), shattered inside = cracked and bruised, paralysis or
//     pallor = greyed. An eye: an empty socket, or clouded white when blind.
//   • Bleeding outside is red blood, in four steps over the game's 22 bleeding
//     levels; bleeding inside is bruising. Tended outside is a bandage (blood
//     seeping through while it still bleeds); tended inside is still a bruise.
//
// The reply is a snapshot, so `reconcileHealth` keeps a part's detail only
// while the injuries dialog (live) still shows that part hurt or scarred, and
// open bleeding only while the game's Bleeding flag is on. A part the dialog
// healed loses its blood and bandage at once.
//
// Pure, so tmp-injury-doll can test it.
import type { HealthBleeder, PartHealth } from '../../shared/healthExtract'
import type { DollLoss, HealthMarkInput, UselessMark } from './dollRig'

/** How the doll shows one useless part. */
export type DollLook = 'stump' | 'crushed' | 'limp' | 'hole' | 'cracked' | 'cavity' | 'blind'
export interface PartLook { look: DollLook; healed: boolean }

const LIMBS = new Set(['rightArm', 'leftArm', 'rightLeg', 'leftLeg', 'rightHand', 'leftHand'])
const TORSO = new Set(['chest', 'abdomen', 'back'])

/** What a useless part looks like on this body part, or null if it isn't
 *  useless. `healed` = the wound that made it so is a scar. */
export function partLook(id: string, p: PartHealth): PartLook | null {
  if (!p.useless) return null
  const w = p.uselessLook ?? 'crushed'
  const healed = !!p.uselessScar
  let look: DollLook
  if (id === 'neck') look = 'stump'   // the head goes, whatever the words
  else if (id === 'rightEye' || id === 'leftEye') look = w === 'blind' || w === 'limp' ? 'blind' : 'cavity'
  else if (LIMBS.has(id)) look = w === 'torn' ? 'stump' : w === 'limp' ? 'limp' : 'crushed'
  else if (TORSO.has(id)) look = w === 'torn' || w === 'cavity' ? 'hole' : w === 'limp' || w === 'blind' ? 'limp' : 'cracked'
  else if (id === 'skin') return null
  // Head, tail. A torn head ("a pulpy stump for a head", and the LOOK's "You
  // have no head at the moment.") still draws as crushed, never missing:
  // the head must stay on the doll so it can be clicked (Sekmeht, 2026-12-10).
  // Only a useless NECK removes the head.
  else look = w === 'limp' || w === 'blind' ? 'limp' : 'crushed'
  return { look, healed }
}

/** Every useless part's look. */
export function partLooks(byPart: Record<string, PartHealth>): Record<string, PartLook> {
  const out: Record<string, PartLook> = {}
  for (const [id, p] of Object.entries(byPart)) { const l = partLook(id, p); if (l) out[id] = l }
  return out
}

/** The mark a look draws on the part, if it draws one. */
export function uselessMark(l: PartLook | undefined): UselessMark | undefined {
  if (!l) return undefined
  switch (l.look) {
    case 'crushed': case 'cracked': case 'blind': return l.look
    case 'hole': return l.healed ? 'holeHealed' : 'hole'
    case 'cavity': return l.healed ? 'cavityHealed' : 'cavity'
    default: return undefined   // stump: a cut; limp: greyed in CSS
  }
}

/** The words for a look, for the list ("useless: shattered"). */
export function lookWords(id: string, l: PartLook): string {
  switch (l.look) {
    case 'stump':
      if (id === 'neck') return 'useless'
      return l.healed ? 'useless: stump, healed' : 'useless: stump'
    case 'crushed': return 'useless: shattered'
    case 'limp': return TORSO.has(id) || id === 'head' ? 'useless' : 'useless: paralyzed'
    case 'hole': return l.healed ? 'useless: scarred hole' : 'useless: gaping hole'
    case 'cracked': return 'useless: shattered inside'
    case 'cavity': return 'useless: empty socket'
    case 'blind': return 'blind'
  }
}

/** The bleeding rate's own words, without "(tended)". */
export function bleedWords(b: HealthBleeder): string {
  return b.rate.replace(/\s*\(tended\)\s*$/, '').replace(/^\(tended\)$/, '').trim()
}

/** The 22 game levels in four drawn steps. Lich counts a tended wound one
 *  higher than the same rate untended, so that is taken back first. */
export function bleedStep(b: HealthBleeder | undefined): 0 | 1 | 2 | 3 | 4 {
  if (!b || !b.bleeding) return 0
  const s = b.severity - (b.tended ? 1 : 0)
  if (s >= 15) return 4   // massive … death awaits
  if (s >= 10) return 3   // severe … very profuse
  if (s >= 6) return 2    // bad … very heavy
  return 1                // slight … moderate
}

/** How dark the bruise is, 0–3: an internal wound alone 1, bleeding inside 2,
 *  bleeding inside at severe or worse 3. Tended inside still bruises. */
export function bruiseStep(p: PartHealth): 0 | 1 | 2 | 3 {
  const b = p.bleedInternal
  if (b) {
    const s = b.severity - (b.tended ? 1 : 0)
    if (b.bleeding && s >= 10) return 3
    if (b.bleeding) return 2
    return 1
  }
  return p.internal > 0 ? 1 : 0
}

/** One part's health marks. `bleedingOn` is the game's Bleeding flag: with it
 *  off, nothing is drawn as running blood. */
export function healthMarkInput(p: PartHealth, bleedingOn: boolean): HealthMarkInput {
  const b = p.bleedExternal
  const tended = !!b && b.tended
  const step = bleedingOn ? bleedStep(b) : 0
  return {
    bleed: tended ? 0 : step,
    clotted: !!b && b.clotted && !tended,
    bandage: tended,
    seep: tended && bleedingOn && !!b?.bleeding,
    bruise: bruiseStep(p),
  }
}

export function hasHealthMarks(m: HealthMarkInput): boolean {
  return m.bleed > 0 || m.clotted || m.bandage || m.seep || m.bruise > 0 || !!m.useless || !!m.fire
}

/** What a figure is drawn without, from the useless parts: the head for a
 *  useless neck, a forearm (and its hand) for an arm that is a stump, a shin
 *  for a leg that is a stump, and a hand cut off on its own. */
export function missingParts(byPart: Record<string, PartHealth>): DollLoss[] {
  const out: DollLoss[] = []
  const stump = (id: string) => { const p = byPart[id]; return !!p && partLook(id, p)?.look === 'stump' }
  if (byPart.neck?.useless) out.push('head')
  for (const side of ['right', 'left'] as const) {
    if (stump(side + 'Arm')) out.push(side === 'right' ? 'rightForearm' : 'leftForearm')
    else if (stump(side + 'Hand')) out.push(side === 'right' ? 'rightHand' : 'leftHand')
    if (stump(side + 'Leg')) out.push(side === 'right' ? 'rightShin' : 'leftShin')
  }
  return out
}

/** Keep a part's HEALTH detail only while the injuries dialog still shows it
 *  hurt or scarred. No dialog yet (an empty map: DR sends none until something
 *  changes) keeps everything. A dialog with every part healthy is the game
 *  saying "all clear" (15 healthy images, Knowledge.md), so it drops
 *  everything: before this, a full heal left the last reply's bandages,
 *  bruises and missing head on a healed figure. Skin has no dialog slot and is
 *  always kept, and so are nerves (healthByPart's 'nerves'): the dialog's own
 *  nerve slot stayed healthy while HEALTH reported nerve damage, so it can't
 *  vouch either way. The same goes for INSIDE wounds (2026-12-10): a part the
 *  window called healthy but kept for an inside wound (`inside`, set by
 *  injuryParse.ts withInsideWounds) keeps only its inside detail, so an outside
 *  wound the window has since healed there still goes. */
export function reconcileHealth(
  byPart: Record<string, PartHealth>,
  dialog: Record<string, { wound: number; scar: number; inside?: boolean }>,
): Record<string, PartHealth> {
  if (Object.keys(dialog).length === 0) return byPart
  const out: Record<string, PartHealth> = {}
  for (const [id, p] of Object.entries(byPart)) {
    const st = dialog[id]
    if (st?.inside) out[id] = insideOnly(p)
    else if (id === 'skin' || id === 'nerves' || (st && (st.wound > 0 || st.scar > 0))) out[id] = p
  }
  return out
}

/** A part's inside wound, inside scar and inside bleeding, nothing from
 *  outside. A level-8 inside wound (or, healed, inside scar) keeps the part
 *  useless; its look is the part's (healthByPart picks one look per part, so a
 *  worse outside one there could win it). */
function insideOnly(p: PartHealth): PartHealth {
  const useless = p.internal >= 8 || p.scarInternal >= 8
  return {
    external: 0, internal: p.internal, scar: p.scarInternal, scarInternal: p.scarInternal, useless,
    ...(useless && p.uselessLook ? { uselessLook: p.uselessLook, uselessScar: p.internal < 8 } : {}),
    ...(p.bleedInternal ? { bleedInternal: p.bleedInternal } : {}),
  }
}

/**
 * The injuries dialog's "bleeding, untended" marker (BodyPartState.tend),
 * folded into the last HEALTH. The window is re-sent about once a minute, and
 * GameWindow keeps its parts the newest of the window, HEALTH and tending
 * lines, so the marker is the current word on WHERE you are bleeding:
 *  • marked, and HEALTH has untended bleeding there: HEALTH's (it has the rate);
 *  • marked, and HEALTH doesn't (no reply yet, or it said tended): bleeding
 *    at the lowest step, rate unknown (`fromDialog`). Outside, unless the
 *    outside is known bandaged and the inside isn't, in which case it is the
 *    inside that bleeds (we see every tending line, so a re-mark after a tend
 *    of the outside is the inside). A bandage that gave out while you weren't
 *    watching shows up this way;
 *  • not marked, and HEALTH says bleeding untended: it isn't any more (the
 *    window is newer). It shows as stopped: no running blood.
 * Only when the window has reported at all (`hasDialog`); `tendIds` uses the
 * doll's part ids (the tail as 'tail').
 */
export function withDialogBleeding(
  byPart: Record<string, PartHealth>,
  tendIds: ReadonlySet<string>,
  hasDialog: boolean,
): Record<string, PartHealth> {
  if (!hasDialog) return byPart
  const out: Record<string, PartHealth> = { ...byPart }
  const open = (b: HealthBleeder | undefined) => !!b && b.bleeding && !b.tended
  for (const id of tendIds) {
    const p = out[id] ?? { external: 0, internal: 0, scar: 0, useless: false }
    if (open(p.bleedExternal) || open(p.bleedInternal)) continue
    const inside = !!p.bleedExternal?.tended && !p.bleedInternal?.tended
    const old = inside ? p.bleedInternal : p.bleedExternal
    const b: HealthBleeder = {
      part: id, rate: '', severity: Math.max(2, (old?.severity ?? 2) - (old?.tended ? 1 : 0)),
      bleeding: true, tended: false, clotted: false, internal: inside, fromDialog: true,
    }
    out[id] = inside ? { ...p, bleedInternal: b } : { ...p, bleedExternal: b }
  }
  for (const [id, p] of Object.entries(out)) {
    if (tendIds.has(id) || id === 'skin' || id === 'nerves') continue
    const e = p.bleedExternal, i = p.bleedInternal
    if (!open(e) && !open(i)) continue
    out[id] = {
      ...p,
      ...(open(e) ? { bleedExternal: { ...e!, bleeding: false } } : {}),
      ...(open(i) ? { bleedInternal: { ...i!, bleeding: false } } : {}),
    }
  }
  return out
}

/** HEALTH's eight wound levels, in Lich's words. */
export const HEALTH_LEVEL = ['', 'insignificant', 'negligible', 'minor', 'harmful', 'damaging', 'severe', 'devastating', 'useless']

/** The extra words a part's list chip carries from HEALTH, e.g.
 *  "useless: shattered", "bleeding: very heavy", "bandaged", "bleeding
 *  inside". Pass the part's id for the useless words. */
export function healthNotes(p: PartHealth, bleedingOn: boolean, id = ''): string[] {
  const out: string[] = []
  const look = id ? partLook(id, p) : null
  if (look) out.push(lookWords(id, look))
  else if (p.useless) out.push('useless')
  const b = p.bleedExternal
  if (b) {
    const words = bleedWords(b)
    if (b.tended) out.push(b.bleeding && bleedingOn && words ? `bandaged, bleeding: ${words}` : 'bandaged')
    else if (b.clotted) out.push('clotted')
    // The window's marker with no HEALTH rate: Refresh names the rate.
    else if (b.fromDialog) out.push('bleeding, not tended')
    // No words: a bandage that soaked through, which doesn't say how fast
    // (healthExtract.ts applyTend).
    else if (b.bleeding && bleedingOn) out.push(words ? `bleeding: ${words}` : 'bleeding again')
  }
  const i = p.bleedInternal
  if (i && i.bleeding && bleedingOn) out.push(i.fromDialog ? 'bleeding inside, not tended' : bleedWords(i) ? `bleeding inside: ${bleedWords(i)}` : 'bleeding inside again')
  else if (i || p.internal > 0) out.push('bruised inside')
  return out
}
