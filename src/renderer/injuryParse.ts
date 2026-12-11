// Injury/scar parsing — extracted from InjuriesPanel.tsx (v0.19.0) so the
// Overview card can summarise a character's wounds without re-implementing the
// protocol. B224 is exactly what happens when this logic is duplicated or
// guessed at, so there is ONE copy and the reasoning travels with it.

import type { InjuryState, BodyPartState, GameFamily } from '../shared/types'
import { healthByPart, healthPartId, type HealthReport, type TendEvent, type HealEvent, type PartHealth } from '../shared/healthExtract'

// Body parts in display order, grouped by section
export const SECTIONS: Array<{ label: string; ids: string[] }> = [
  { label: 'Head',  ids: ['head', 'neck', 'rightEye', 'leftEye'] },
  { label: 'Torso', ids: ['chest', 'abdomen', 'back'] },
  { label: 'Arms',  ids: ['rightArm', 'rightHand', 'leftArm', 'leftHand'] },
  { label: 'Legs',  ids: ['rightLeg', 'rightFoot', 'leftLeg'] },
  { label: 'Other', ids: ['nsys'] },
]

export const PART_LABELS: Record<string, string> = {
  head: 'Head', neck: 'Neck', rightEye: 'Right Eye', leftEye: 'Left Eye',
  chest: 'Chest', abdomen: 'Abdomen', back: 'Back',
  rightArm: 'Right Arm', rightHand: 'Right Hand',
  leftArm: 'Left Arm', leftHand: 'Left Hand',
  rightLeg: 'Right Leg', rightFoot: 'Right Foot', leftLeg: 'Left Leg',
  nsys: 'Nerves',
}

// DragonRealms has no feet but does have tails (Sekmeht: a tail wound is rare
// but real). The dialog is the same 15 slots for every race, a Rakash's
// included (Squabbles' capture), so a tail can only be reported through a slot
// DR doesn't otherwise use: `rightFoot`, the one never filled on a tailless
// character. INFERRED, not seen: no capture has a tail wound (Knowledge.md).
// GemStone has real feet, so this applies to DragonRealms only.
export const DR_TAIL_SLOT = 'rightFoot'

const DR_SECTIONS: Array<{ label: string; ids: string[] }> = [
  SECTIONS[0], SECTIONS[1], SECTIONS[2],
  { label: 'Legs',  ids: ['rightLeg', 'leftLeg'] },
  { label: 'Other', ids: [DR_TAIL_SLOT, 'nsys'] },
]

/** The section table for a game: DragonRealms lists `rightFoot` as the tail. */
export function injurySections(family?: GameFamily): Array<{ label: string; ids: string[] }> {
  return family === 'DR' ? DR_SECTIONS : SECTIONS
}

/** A part's display name for a game: `rightFoot` is "Tail" on DragonRealms. */
export function injuryPartLabel(id: string, family?: GameFamily): string {
  if (family === 'DR' && id === DR_TAIL_SLOT) return 'Tail'
  return PART_LABELS[id] ?? id
}

// DR encodes a body part's state in the <image name>, and a WOUND and a SCAR are
// NOT the same thing. Mirrors Lich's parser VERBATIM (lib/common/xmlparser.rb
// ~681-690), which is the authority on this protocol:
//   name =~ /Injury(\d)/  → an ACTIVE wound of that rank
//   name =~ /Scar(\d)/    → the wound HEALED (wound = 0); a scar of that rank remains
//   name =~ /Nsys(\d)/    → nerve damage of that rank (active)
//   anything else         → healthy (covers `name === id`, "Body", "Injury0", …)
// B224: the old code treated ANY name !== the part id as a wound and took its
// trailing digit as severity — so a healed-to-scar chest ("Scar2") rendered as a
// permanent "Moderate" WOUND. That's why the panel kept showing wounds after death
// while HEAL correctly reported "no significant injuries": those rows were SCARS.
// Deriving "healthy" from the absence of Injury/Scar/Nsys (rather than `name === id`)
// also makes this robust to whichever sentinel DR uses for an unhurt part.
export function parseInjury(name: string): { wound: number; scar: number } {
  const m = /^(injury|scar|nsys)(\d)/i.exec(name ?? '')
  if (!m) return { wound: 0, scar: 0 }
  const rank = Math.min(3, parseInt(m[2], 10))
  return m[1].toLowerCase() === 'scar' ? { wound: 0, scar: rank } : { wound: rank, scar: 0 }
}

/** Same parts in the same state? The game re-sends the whole dialog about once
 *  a minute with nothing changed; this lets a setter keep the old object. */
export function sameInjuries(a: InjuryState, b: InjuryState): boolean {
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  for (const k of ka) if (b[k]?.name !== a[k].name || !b[k]?.tend !== !a[k].tend || !b[k]?.inside !== !a[k].inside) return false
  return true
}

// DragonRealms' 15 dialog slots (Knowledge.md).
export const DR_INJURY_IDS = ['head', 'neck', 'rightEye', 'leftEye', 'chest', 'abdomen', 'back', 'rightArm', 'leftArm',
  'rightHand', 'leftHand', 'rightLeg', 'leftLeg', DR_TAIL_SLOT, 'nsys']

/** HEALTH's 8 levels → the dialog's 3 wound ranks. Seen together in captures:
 *  levels 1–2 and 3 → Injury1 (3: Sekmeht's lightning trap, 2026-12-10, a
 *  TOUCH saying "minor" on five outside wounds the window ranked Injury1), 6 →
 *  Injury3. 4–5 as moderate and 7–8 as severe are still a guess. */
export function woundRankFromHealth(level: number): number {
  return level <= 0 ? 0 : level <= 3 ? 1 : level <= 5 ? 2 : 3
}

/**
 * The dialog's slots as a HEALTH (or self-LOOK) reply newer than the game's
 * last update describes them (Sekmeht, 2026-12-07: after a death the game
 * stops sending body parts, so a reply is the only news). DragonRealms only.
 *  • a part the reply lists as wounded: wounded. Levels 1–2 are light and 6–8
 *    severe for certain (seen next to Injury1 / Injury3; ranks only rise with
 *    the level), so those set the rank; for 3–5 the window's own rank is kept
 *    if it shows one, else `woundRankFromHealth`. (After a death the window is
 *    stale: Agan's back sat at moderate while LOOK called it useless.)
 *  • a part it doesn't list: its wound cleared. A scar stays if HEALTH lists a
 *    scar there, or always for a LOOK (LOOK may not mention scars);
 *  • nerves: unchanged (HEALTH words them as the whole body);
 *  • a reply with a wording we couldn't read (`unknown` > 0) clears nothing;
 *  • `tend` (bleeding untended): what HEALTH's bleeding table says. A LOOK or
 *    an empath's PERCEIVE has no table, so it keeps the window's. PERCEIVE
 *    lists scars, so it clears an unlisted scar the way HEALTH does.
 * Light scars are never added: the window doesn't show them (Knowledge.md).
 */
export function injuriesFromHealth(prev: InjuryState, r: HealthReport): InjuryState {
  const hp = healthByPart(r)
  const canClear = !r.unknown
  const look = r.source === 'look'
  // No bleeding table: LOOK, and an empath's PERCEIVE (which does list scars,
  // so it clears them like HEALTH).
  const noTable = look || r.source === 'perceive'
  const out: InjuryState = {}
  for (const id of DR_INJURY_IDS) {
    const old = prev[id] ?? { name: id, height: 0, width: 0 }
    if (id === 'nsys') { out[id] = old; continue }
    const p = hp[id === DR_TAIL_SLOT ? 'tail' : id]
    const st = parseInjury(old.name)
    const level = p ? Math.max(p.external, p.internal) : 0
    let name = old.name
    const sure = level >= 6 || level <= 2
    if (level > 0) name = 'Injury' + (st.wound > 0 && !sure ? st.wound : woundRankFromHealth(level))
    else if (canClear && st.wound > 0) name = id
    else if (canClear && st.scar > 0 && !look && !(p && p.scar > 0)) name = id
    const tend = noTable ? !!old.tend : openBleeding(p)
    out[id] = name === old.name && tend === !!old.tend ? old : withTend({ ...old, name }, tend)
  }
  return out
}

/**
 * The window's parts plus the INSIDE wounds it doesn't report (Sekmeht,
 * 2026-12-10). A box trap left "a ghastly bloated head with bleeding from the
 * ears" and both hands "severely swollen and shattered … completely useless"
 * (inside wounds at levels 7 and 8 in Lich's table) and inside bleeding, and
 * for four minutes, alive, the window's update every minute said all 15 parts
 * were healthy. So a LOOK drew them and the next update wiped them, over and
 * over. Every earlier capture had inside wounds only beside outside ones on the
 * same part ("… compounded by deep cuts"), so they never told the two apart.
 * Confirmed twice more by Squabbles the same morning (an inside-only wound and
 * inside bleeding "very bad", window healthy with no tend marker throughout):
 * the window shows outside wounds only (Knowledge.md).
 *
 * So, like nerves (dollHealth.ts reconcileHealth), the window can't vouch
 * for an inside wound either way: a part it calls healthy keeps the last
 * reply's inside wound, ranked from that reply, marked `inside`, with the tend
 * marker when that reply has it bleeding inside untended. It goes when a newer
 * HEALTH or LOOK no longer lists it, or a HEALME (which empties the reply). A
 * part the window shows wounded is the window's. No window yet (empty map):
 * unchanged, injuriesFromHealth already built the parts from the reply.
 * Returns `parts` itself when nothing is added, so a memo keeps its identity.
 */
export function withInsideWounds(parts: InjuryState, r: HealthReport | null | undefined): InjuryState {
  if (!r || Object.keys(parts).length === 0) return parts
  const hp = healthByPart(r)
  let out: InjuryState | null = null
  for (const id of DR_INJURY_IDS) {
    if (id === 'nsys') continue
    const part = parts[id]
    if (!part) continue
    const st = parseInjury(part.name)
    const p = hp[id === DR_TAIL_SLOT ? 'tail' : id]
    if (!p) continue
    if (st.wound > 0) {
      // The window ranks the OUTSIDE wound only. When the reply's inside wound
      // on the part is worse, the part shows that (Sekmeht's lightning trap,
      // 2026-12-10: the window said head Injury1 for "cuts and bruises about
      // the head" while the inside was "a ghastly bloated head with bleeding
      // from the ears", very devastating). Not marked `inside`: the part has
      // outside wounds too, and reconcileHealth must keep both sides' detail.
      const inner = p.internal > 0 ? woundRankFromHealth(p.internal) : 0
      if (inner > st.wound) { out ??= { ...parts }; out[id] = { ...part, name: 'Injury' + inner } }
      continue
    }
    const i = p.bleedInternal
    const bleedsInside = !!(i && i.bleeding && !i.tended)
    // Bleeding inside counts on its own: a wording no rule reads leaves the
    // part with no wound level while the table still lists it (Squabbles'
    // "a badly bruised and swollen head", 2026-12-10, before that wording was
    // added), and losing the bleeding with the wording would hide a real bleed.
    if (p.internal > 0 || bleedsInside) {
      const tend = !!part.tend || bleedsInside
      out ??= { ...parts }
      out[id] = { ...withTend(part, tend), name: 'Injury' + woundRankFromHealth(Math.max(1, p.internal)), inside: true }
    } else if (p.scarInternal > 0 && st.scar === 0) {
      // An inside SCAR the window can't show either (Squabbles, 2026-12-10:
      // "a confused look with sporadic twitching of the forehead", level 7,
      // after a concussion trap; the window said healthy). A part holds one
      // state, so an inside wound on the part wins over it.
      out ??= { ...parts }
      out[id] = { ...part, name: 'Scar' + woundRankFromHealth(p.scarInternal), inside: true }
    }
  }
  return out ?? parts
}

/**
 * The game's Bleeding flag is off and you are alive: nothing is bleeding, so
 * no part is marked to tend (Sekmeht's Squabbles, 2026-12-10: the flag went
 * off at 09:59:16.9 while the HEALTH 0.7 s earlier still said "inside head
 * light", and an inside-only part never gets the window's own marker, so the
 * doll said bleeding until the next HEALTH). The rule the doll already draws
 * by ("no running blood while the flag is off"), applied to the marks. Not
 * while dead: a corpse keeps bleeding with the flag off (Knowledge.md).
 * Returns `parts` itself when nothing changes.
 */
export function withBleedingFlag(parts: InjuryState, flagOn: boolean, dead: boolean): InjuryState {
  if (flagOn || dead) return parts
  let out: InjuryState | null = null
  for (const [id, p] of Object.entries(parts)) {
    if (!p.tend) continue
    out ??= { ...parts }
    out[id] = withTend(p, false)
  }
  return out ?? parts
}

/**
 * A "… are fully healed." line (healthExtract.ts parseHealLine) on the
 * window's parts, ahead of the next reply. A part whose wound the last reply
 * put on that side only (inside wounds healed and nothing outside, or the
 * reverse) goes back to healthy, its bleeding marker with it. A part hurt on
 * the other side too, or one the reply never mentioned, is left for the
 * window or the next reply. Scars healing changes no part here: the window
 * shows outside scars itself, and inside ones live in the reply. `before` is
 * the reply as it was before the heal was applied.
 */
export function healInjuries(prev: InjuryState, ev: HealEvent, before: HealthReport | null): InjuryState {
  if (ev.scar) return prev
  const hp = healthByPart(before)
  let out: InjuryState | null = null
  for (const word of ev.parts) {
    const hid = healthPartId(word)
    if (!hid) continue
    const id = hid === 'tail' ? DR_TAIL_SLOT : hid
    const old = prev[id], h = hp[hid]
    if (!old || !h) continue
    const otherSide = ev.internal ? h.external : h.internal
    if (otherSide > 0) continue
    if (parseInjury(old.name).wound === 0 && !old.tend) continue
    out ??= { ...prev }
    const { inside: _i, ...rest } = withTend(old, false)
    out[id] = { ...rest, name: id }
  }
  return out ?? prev
}

/** HEALTH lists the part bleeding, outside or in, and not tended. */
function openBleeding(p: PartHealth | undefined): boolean {
  const e = p?.bleedExternal, i = p?.bleedInternal
  return !!(e && e.bleeding && !e.tended) || !!(i && i.bleeding && !i.tended)
}

function withTend(p: BodyPartState, tend: boolean): BodyPartState {
  const { tend: _old, ...rest } = p
  return tend ? { ...rest, tend: true } : rest
}

/**
 * A tending line, applied to the window's parts at once rather than at its
 * next re-send (up to a minute). A bandage coming off means bleeding again. A
 * bandage going on clears the marker only when nothing else on that part is
 * left bleeding untended: `report` is the last reply WITH this tend applied
 * (applyTend), so tending the outside of a part that also bleeds inside keeps
 * the marker (Sekmeht, 2026-12-08: tending the outside lost the inside
 * option). DragonRealms only.
 */
export function tendInjuries(prev: InjuryState, ev: TendEvent, report?: HealthReport | null): InjuryState {
  const hid = healthPartId(ev.part)
  if (!hid) return prev
  const id = hid === 'tail' ? DR_TAIL_SLOT : hid
  const old = prev[id]
  if (!old) return prev
  const tend = ev.on ? openBleeding(healthByPart(report)[hid]) : true
  if (!!old.tend === tend) return prev
  return { ...prev, [id]: withTend(old, tend) }
}

/** Every part's parsed state, keyed by the game's part id. */
export function injuryStates(parts: InjuryState): Record<string, { wound: number; scar: number; inside?: boolean }> {
  const out: Record<string, { wound: number; scar: number; inside?: boolean }> = {}
  for (const [id, p] of Object.entries(parts)) out[id] = p.inside ? { ...parseInjury(p.name), inside: true } : parseInjury(p.name)
  return out
}

export const WOUND_CLASS = ['', 'injury-wound-1', 'injury-wound-2', 'injury-wound-3'] as const
export const WOUND_LABEL = ['', 'Light', 'Moderate', 'Severe'] as const
export const SCAR_LABEL  = ['', 'Light scar', 'Moderate scar', 'Severe scar'] as const

export interface InjurySummary {
  /** Highest ACTIVE wound rank, 0 = unhurt. Scars never raise this (B224). */
  worstWound: number
  /** How many parts carry an active wound. */
  woundCount: number
  /** How many parts carry a scar and no active wound — healed history. */
  scarCount: number
  /** Display labels of the parts holding `worstWound`, in SECTIONS order. */
  worstParts: string[]
  /** Nerve damage rank, surfaced separately — it is not a limb wound. */
  nsys: number
}

// One pass for a glanceable chip. Callers MUST memoize on `parts` — a card
// re-renders on every game line.
export function summarizeInjuries(parts: InjuryState, family?: GameFamily): InjurySummary {
  let worstWound = 0, woundCount = 0, scarCount = 0, nsys = 0
  for (const [id, p] of Object.entries(parts)) {
    const { wound, scar } = parseInjury(p.name)
    if (id === 'nsys') { nsys = Math.max(nsys, wound); if (wound > 0) woundCount++; continue }
    if (wound > 0) { woundCount++; if (wound > worstWound) worstWound = wound }
    else if (scar > 0) scarCount++
  }
  // Ordered by SECTIONS so the readout matches the panel a user would open next.
  const worstParts: string[] = []
  if (worstWound > 0) {
    for (const { ids } of injurySections(family)) {
      for (const id of ids) {
        // B300: nsys is EXCLUDED from `worstWound` above (nerve damage is not a
        // limb wound — it has its own field), so it must be excluded from the
        // parts labelled WITH that severity too, or a nerve rank that happens to
        // equal the worst limb wound lists "Nerves" under a label that
        // deliberately left nerves out. (It still counts into `woundCount` on
        // purpose — nerve damage IS active damage the chip should tally.)
        if (id === 'nsys') continue
        const p = parts[id]
        if (p && parseInjury(p.name).wound === worstWound) worstParts.push(injuryPartLabel(id, family))
      }
    }
  }
  return { worstWound, woundCount, scarCount, worstParts, nsys }
}
