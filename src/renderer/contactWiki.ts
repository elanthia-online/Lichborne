// contactWiki — a contact's character page from the game's wiki (v1.3.2, Sekmeht:
// "if you have a contact for sekmeht it checks their profile and imports
// information into it").
//
// Measured on Sekmeht's own list: 32 of 41 contacts have a character page on
// Elanthipedia, and one request checks up to 50. A check is always the player's
// doing: the Check buttons in Contacts, `/contact wiki`, or adding a contact.
//
// What a check writes: `contact.wiki` (the page read, or "none found", and
// when), and the contact's Race, Gender, Guild, Instance and Status dropdowns
// (Sekmeht, v1.3.2: "Elanthipedia just imports the data into them"). A field is
// filled when it is blank, or still holds what the previous check said; a value
// the player changed is kept (applyWikiResult). Circle and Notes are never
// touched. Every write goes through the caller's usual contact commit
// (pitfall #36).

import type { Contact } from './contacts'
import { contactGuildOptions, contactFieldOptions, matchOption } from './contacts'
import { wikiFor } from '../shared/wikis'
import type { WikiPerson } from '../shared/wikis'

/** The contact fields a page fills (v1.3.2), each with how to read it off the
 *  page. Guild takes only a value on the game's own list (it always did); the
 *  others take a list match, else the page's own words. */
type FilledField = 'race' | 'gender' | 'guild' | 'instance' | 'status'
const FILLED: FilledField[] = ['race', 'gender', 'guild', 'instance', 'status']

function pageValue(f: FilledField, p: WikiPerson | undefined, gameCode: string): string {
  if (!p) return ''
  if (f === 'guild') {
    const g = (p.guild ?? '').trim().toLowerCase()
    return g ? contactGuildOptions(gameCode).find(o => o.toLowerCase() === g) ?? '' : ''
  }
  return matchOption(p[f], contactFieldOptions(gameCode)[f])
}

const blankValue = (v: string | undefined) => !v || v === 'Unknown'
const sameValue = (a: string | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.toLowerCase()

/**
 * The contact with a check's result applied (a new object; the input is
 * untouched). Each of Race, Gender, Guild, Instance and Status is filled from
 * the page when the contact's own is blank (or "Unknown"), or still holds what
 * the PREVIOUS check said, so the page's updates come through; a value the
 * player changed is theirs and is kept. A page that says nothing changes
 * nothing, and "none found" clears nothing.
 */
export function applyWikiResult(c: Contact, person: WikiPerson | null, wiki: string, gameCode: string, at = Date.now()): Contact {
  const out: Contact = { ...c, wiki: { checkedAt: at, wiki, ...(person ? { person } : {}) } }
  if (!person) return out
  for (const f of FILLED) {
    const next = pageValue(f, person, gameCode)
    if (!next) continue
    const mine = c[f]
    const before = pageValue(f, c.wiki?.person, gameCode)
    if (blankValue(mine) || (before && sameValue(mine, before))) out[f] = next
  }
  return out
}

/** Check these contacts' names on the character's game wiki. */
export async function checkContactsOnWiki(gameCode: string, contacts: readonly Contact[]): Promise<{ results: Map<string, WikiPerson | null>; wiki: string; error?: string }> {
  const wiki = wikiFor(gameCode).name
  const named = contacts.filter(c => c.name.trim())
  if (!named.length) return { results: new Map(), wiki }
  const reply = await window.api.wikiPeople(gameCode, [...new Set(named.map(c => c.name.trim()))])
  if (reply.error || !reply.people) return { results: new Map(), wiki, error: reply.error ?? 'no answer' }
  const byName = new Map(Object.entries(reply.people).map(([k, v]) => [k.toLowerCase(), v]))
  const results = new Map<string, WikiPerson | null>()
  for (const c of named) results.set(c.id, byName.get(c.name.trim().toLowerCase()) ?? null)
  return { results, wiki }
}

/** Apply results to a list: only the contacts that were checked change. */
export function withWikiResults(list: readonly Contact[], results: ReadonlyMap<string, WikiPerson | null>, wiki: string, gameCode: string): Contact[] {
  const at = Date.now()
  return list.map(c => (results.has(c.id) ? applyWikiResult(c, results.get(c.id) ?? null, wiki, gameCode, at) : c))
}

/** The page's fields the contact's own dropdowns don't already hold (shown
 *  under "From Elanthipedia"): Relatives, GemStone's culture, hometown, … */
const FILLED_LABELS = new Set(['race', 'gender', 'guild', 'profession', 'instance', 'status'])
export function wikiExtraFields(p: WikiPerson): WikiPerson['fields'] {
  return p.fields.filter(f => !FILLED_LABELS.has(f.label.toLowerCase()))
}

/** A status worth saying: "Dead" or "Retired". Active is the normal state, so
 *  it says nothing (UX #1). */
export function wikiStatusNote(p: WikiPerson | undefined): string | undefined {
  return p?.status && p.status.toLowerCase() !== 'active' ? p.status : undefined
}

/** "Gor'Tog Barbarian" (+ " · Retired"): the page in one line, for `/contact
 *  wiki`. No instance: a page on another instance is never read (readPerson),
 *  so it would only repeat your own. */
export function wikiSummary(p: WikiPerson): string {
  const who = [p.race, p.guild].filter(Boolean).join(' ')
  return [who, wikiStatusNote(p)].filter(Boolean).join(' · ')
}

/** A contact card's one identity line, from the contact's own fields (which a
 *  wiki check fills): race and guild, the circle or level, then the instance
 *  only when it isn't yours. "Human Cleric · Circle 200". Empty when nothing
 *  is known. */
export function contactIdentity(c: Contact, circleWord: string, ownInstance: string): string {
  const guild = c.guild && c.guild !== 'Unknown' ? c.guild : undefined
  const who = [c.race, guild].filter(Boolean).join(' ')
  const circle = c.circle ? `${circleWord} ${c.circle}` : ''
  const inst = c.instance && c.instance.toLowerCase() !== ownInstance.toLowerCase() ? c.instance : ''
  return [who, circle, inst].filter(Boolean).join(' · ')
}

/** A contact's status worth saying: Dead or Retired (Active says nothing). */
export function contactStatusNote(c: Contact): string | undefined {
  return c.status && c.status.toLowerCase() !== 'active' ? c.status : undefined
}

/** "Dec 14, 2026" for an edit or check time. */
export function wikiDate(ms: number | undefined): string {
  return ms ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''
}
