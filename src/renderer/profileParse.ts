// profileParse — reads the game's PROFILE reply into a contact (v1.3.2, Sekmeht:
// "profile could be a clickable thing in a contact too, it could help gather
// Spouse, Roleplay Stance and PVP Stance").
//
// The reply is right-aligned "Label: value" lines, sometimes two to a line
// (from Sekmeht's own, 2026-12-20; DragonRealms):
//
//                 Name: Sekmeht Usho
//                 Race: Gor'Tog                 Spouse: Uninterested
//      Roleplay Stance: Medium
//           PvP Stance: Guarded
//                   IM: DISCORD:   Sekmeht#0858
//                  URL: https://elanthipedia.play.net/Sekmeht
//                Quote: "If you are reading this, …"
//
// and Illiya's, with no Race line and "Spouse: No Info". Elanthipedia's
// Profile_command page (last edited 2015) lists the fields: Name, Race, Guild,
// Circle, Spouse, Citizenship, Prefered Location, Features, Roleplay Stance,
// PvP Stance, IM, URL, Quote. Race, Guild, Circle, Citizenship and Features
// show only when the player turns them on; Spouse (default "No Info"),
// Roleplay Stance (default "None") and PvP Stance (default "Closed") always
// have a value. No capture has a reply yet, so the reader is tolerant: any
// "Label:" line continues the block, so a field we haven't seen doesn't cut
// the stances off; a second field on a line is split only at a label we know.
// A block counts only when it carries Spouse or a stance: the INFO sheet's
// "Name: … Race: … Guild: …" starts the same way and has neither.
//
// Pure, no React: GameWindow feeds it main-window lines (ProfileCapture).

import type { Contact } from './contacts'
import { contactFieldOptions, contactGuildOptions, matchOption } from './contacts'

/** Labels a second field on a line can start with (Profile_command's list). */
const KNOWN = ['Name', 'Race', 'Guild', 'Circle', 'Spouse', 'Citizenship', 'Prefered Location', 'Features', 'Roleplay Stance', 'PvP Stance', 'IM', 'URL', 'Quote']
const SPLIT = new RegExp(`\\s{2,}(?=(?:${KNOWN.join('|')}):)`)
/** A line that starts (after its right-align padding) with "Label: ". */
const LEAD = /^\s*([A-Z][A-Za-z/ ]{0,24}?):(?:\s+|$)/

export interface ProfileReport {
  /** The first word of Name: the character's name (Name adds a surname). */
  name: string
  race?: string
  /** Shown only when the player turned them on. */
  guild?: string
  circle?: string
  spouse?: string
  roleplay?: string
  pvp?: string
}

/** The "Label: value" pairs on one line, or null when it isn't such a line. */
export function profilePairs(line: string): { label: string; value: string }[] | null {
  if (!LEAD.test(line)) return null
  const out: { label: string; value: string }[] = []
  for (const part of line.trim().split(SPLIT)) {
    const m = /^([A-Z][A-Za-z/ ]{0,24}?):\s*(.*)$/.exec(part.trim())
    if (m) out.push({ label: m[1].trim(), value: m[2].trim() })
  }
  return out.length ? out : null
}

/** Feeds of main-window lines in order; a finished reply comes back once. */
export class ProfileCapture {
  private cur: Map<string, string> | null = null

  /** One main-window line. Returns the reply this line ended, if any. */
  line(text: string): ProfileReport | null {
    const pairs = profilePairs(text)
    if (pairs && pairs[0].label === 'Name') {
      const done = this.finish()
      this.cur = new Map()
      for (const p of pairs) this.cur.set(p.label.toLowerCase(), p.value)
      return done
    }
    if (pairs && this.cur) {
      for (const p of pairs) if (!this.cur.has(p.label.toLowerCase())) this.cur.set(p.label.toLowerCase(), p.value)
      return null
    }
    return this.finish()
  }

  /** The prompt ends a reply. */
  prompt(): ProfileReport | null { return this.finish() }

  reset(): void { this.cur = null }

  /** A reply is being read (every line must reach line() to end it). */
  get open(): boolean { return this.cur !== null }

  private finish(): ProfileReport | null {
    const f = this.cur
    this.cur = null
    if (!f) return null
    const name = (f.get('name') ?? '').split(/\s+/)[0] ?? ''
    if (!/^[A-Za-z][A-Za-z'-]*$/.test(name)) return null
    if (!f.has('spouse') && !f.has('roleplay stance') && !f.has('pvp stance')) return null
    const r: ProfileReport = { name }
    const take = (k: string) => { const v = f.get(k)?.trim(); return v ? v : undefined }
    const race = take('race'); if (race) r.race = race
    const guild = take('guild'); if (guild) r.guild = guild
    const circle = take('circle'); if (circle) r.circle = circle
    const spouse = take('spouse'); if (spouse) r.spouse = spouse
    const rp = take('roleplay stance'); if (rp) r.roleplay = rp
    const pvp = take('pvp stance'); if (pvp) r.pvp = pvp
    return r
  }
}

/**
 * A contact with a PROFILE reply applied (a new object). The game's own answer
 * wins for every field it showed: Spouse and the stances, and Race, Guild and
 * Circle when the player has them turned on (Race and Guild matched to the
 * game's list, Guild only when it is on it). A field the reply didn't show is
 * left as it was.
 */
export function applyProfileReport(c: Contact, r: ProfileReport, gameCode: string, at = Date.now()): Contact {
  const out: Contact = { ...c, profileAt: at }
  if (r.race) out.race = matchOption(r.race, contactFieldOptions(gameCode).race)
  if (r.guild) {
    const g = contactGuildOptions(gameCode).find(o => o.toLowerCase() === r.guild!.toLowerCase())
    if (g) out.guild = g
  }
  if (r.circle) out.circle = r.circle
  if (r.spouse) out.spouse = r.spouse
  if (r.roleplay) out.roleplay = r.roleplay
  if (r.pvp) out.pvp = r.pvp
  return out
}
