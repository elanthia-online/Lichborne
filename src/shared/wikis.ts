// wikis — the two game wikis, which one serves a character, and plain-text
// readers for their character and creature pages (v1.3.2, Sekmeht).
//
// DragonRealms uses Elanthipedia, GemStone IV uses the GemStone IV Wiki
// (Sekmeht's two front pages, 2026-12-20). Both are MediaWiki 1.39 with an open
// api.php; main asks them (src/main/wiki.ts), the renderer only builds links.
// A character's wiki always follows its GAME; never hardcode Elanthipedia.
//
// LICENCES (read 2026-12-20): Elanthipedia text is CC BY-SA 3.0+; the GemStone
// wiki says its content is copyright Simutronics unless marked. So Lichborne
// only links and looks things up when the player asks; it never ships wiki
// text and never shows wiki images.
//
// CHARACTER PAGES (measured on the live wikis):
//   - Elanthipedia: `{{PC}}` (newer) or `{{Player character}}` (deprecated,
//     still on about half the pages): name, race, gender, guild, instance,
//     status (a / d / r), relatives. Filed under "Player Characters" and
//     "Player Prime" / "Player Platinum" / "Player Fallen". Title: the name.
//   - GemStone IV Wiki: `{{characterprofile}}`, a roleplay profile (race,
//     culture, hometown, class, religion, affiliations, traits, likes…, instance,
//     town). Filed under "Player Characters" and "<Instance> player characters";
//     the title is the name, or "Name (prime)" when names clash.
// A page is only taken as a character when it is in one of those categories
// AND its instance matches the character asking (the same name can be two
// people on Prime and Platinum). Pure: no DOM, no network.

import { gameFamilyFromCode, type GameFamily } from './types'

export interface WikiSite {
  family: GameFamily
  name:   string
  host:   string
  /** The front page Sekmeht picked for each wiki. */
  home:   string
}

export const WIKIS: Record<GameFamily, WikiSite> = {
  DR:  { family: 'DR',  name: 'Elanthipedia',     host: 'elanthipedia.play.net', home: 'https://elanthipedia.play.net/Main_Page' },
  GS4: { family: 'GS4', name: 'GemStone IV Wiki', host: 'gswiki.play.net',       home: 'https://gswiki.play.net/Elanthia' },
}

/** The wiki for a game code (DR, DRX, GS3, …). */
export function wikiFor(gameCode: string): WikiSite {
  return WIKIS[gameFamilyFromCode(gameCode)]
}

/** The instance a game code plays on, as the wikis name it. */
export function wikiInstance(gameCode: string): string {
  const c = gameCode.toUpperCase()
  if (c === 'DRX') return 'Platinum'
  if (c === 'DRF') return 'Fallen'
  if (c === 'GSF') return 'Shattered'
  if (c === 'GSX') return 'Platinum'
  return 'Prime'  // DR, DRT, GS3, GST (a test shard is its Prime's)
}

/** A page's address: spaces as underscores, as MediaWiki writes them. */
export function wikiPageUrl(site: WikiSite, title: string): string {
  return `https://${site.host}/${encodeURIComponent(title.trim().replace(/\s+/g, '_')).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2F/g, '/')}`
}

/** The wiki's own search for some words: the answer when no page matches. */
export function wikiSearchUrl(site: WikiSite, words: string): string {
  return `https://${site.host}/index.php?title=Special:Search&search=${encodeURIComponent(words.trim())}`
}

// ── Names → page titles ───────────────────────────────────────────────────────
// Measured on 828 names from Sekmeht's captures: 50% have a page exactly, 70%
// (89% of what is seen) once the head of a long name is trimmed ("red bear orc
// raider" → "orc raider"). Only the HEAD is trimmed, the part before the
// description ("… accented with …"), or "headband arrayed with a centaur"
// became "centaur". Elanthipedia keeps items in their own namespaces, titled by
// the item's short description ("Item:Golden silk pouch").

const ARTICLE = /^(?:a|an|some|the|several|a pair of|a set of|a bunch of)\s+/i
const DESC = / (?:with|accented|arrayed|clutched|inlaid|etched|painted|adorned|depicting|filled|sealed|covered|shaped|set|bearing|featuring|trimmed|edged|bound|wrapped|stamped|embroidered|decorated|engraved|carved|studded|lined|topped|tipped|surrounded|illustrated|draped|hung|fitted|crafted|made|manifested|casting|radiating|holding|carrying|wearing|perched|resting|across|of|on|in|from|to|for|and|that|which|whose)\b/

// Characters a page title can't hold: `|` would split one asked title into two
// (the API's separator: "Gem pouch|Rat" matched Rat), `#` starts a section,
// brackets and braces are markup. A contact's name is typed freely.
const norm = (s: string) => s.replace(/[|#<>[\]{}]/g, ' ').replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** What a name might be titled, best first: as written, singular, then the head trimmed. */
export function thingCandidates(name: string): { title: string; exact: boolean }[] {
  const n = norm(name).replace(ARTICLE, '').toLowerCase()
  if (!n) return []
  const out: { title: string; exact: boolean }[] = [{ title: n, exact: true }]
  if (n.length > 4 && n.endsWith('s') && !n.endsWith('ss')) out.push({ title: n.slice(0, -1), exact: true })
  const head = n.split(DESC)[0].split(' ')
  for (let i = 1; i < head.length; i++) {
    const t = head.slice(i).join(' ')
    if (t.length < 4) break
    out.push({ title: t, exact: false })
  }
  const seen = new Set<string>()
  return out.filter(c => (seen.has(c.title) ? false : (seen.add(c.title), true)))
}

/** Namespaces a thing may live in, per wiki: Elanthipedia files items apart. */
export const THING_NAMESPACES: Record<GameFamily, string[]> = {
  DR:  ['', 'Item:', 'Weapon:', 'Armor:', 'Shield:'],
  GS4: [''],
}

/** The titles to ask about for a thing, in order of preference (≤ 50, one request). */
export function thingTitles(family: GameFamily, name: string): { title: string; exact: boolean }[] {
  const out: { title: string; exact: boolean }[] = []
  for (const c of thingCandidates(name)) for (const p of THING_NAMESPACES[family]) out.push({ title: p + cap(c.title), exact: c.exact })
  return out.slice(0, 50)
}

/** The titles to ask about for a person: GemStone may add the instance. */
export function personTitles(family: GameFamily, name: string, instance: string): string[] {
  const n = cap(norm(name))
  return family === 'GS4' ? [`${n} (${instance.toLowerCase()})`, n] : [n]
}

// ── Reading a page's template ─────────────────────────────────────────────────

/** Wikitext to plain text: links to their words, markup and comments gone. */
export function wikiPlain(s: string): string {
  return s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/\[https?:\/\/[^\]]+\]/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<br\s*\/?>/gi, ', ')
    .replace(/<[^>]+>/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s*,\s*(?:,\s*)+/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;*]+|[\s,;*]+$/g, '')
}

/** The named fields of the first `{{name …}}` in some wikitext (names lower-cased). */
export function templateFields(text: string, names: readonly string[]): Map<string, string> | null {
  const want = new Set(names.map(n => n.toLowerCase()))
  for (const m of text.matchAll(/\{\{\s*([^|}\n]+?)\s*(?=[|}\n])/g)) {
    if (!want.has(m[1].toLowerCase())) continue
    // Walk to the matching }}, counting nested {{ }} and [[ ]].
    let i = m.index! + 2, depth = 1
    const start = i
    while (i < text.length && depth > 0) {
      if (text.startsWith('{{', i)) { depth++; i += 2 } else if (text.startsWith('}}', i)) { depth--; i += 2 } else i++
    }
    const body = text.slice(start, depth === 0 ? i - 2 : i)
    const out = new Map<string, string>()
    // Split on | at nesting depth 0.
    let d = 0, cur = ''
    const parts: string[] = []
    for (let k = 0; k < body.length; k++) {
      const two = body.slice(k, k + 2)
      if (two === '{{' || two === '[[') { d++; cur += two; k++; continue }
      if ((two === '}}' || two === ']]') && d > 0) { d--; cur += two; k++; continue }
      if (body[k] === '|' && d === 0) { parts.push(cur); cur = ''; continue }
      cur += body[k]
    }
    parts.push(cur)
    for (const p of parts.slice(1)) {
      const eq = p.indexOf('=')
      if (eq < 0) continue
      const k = p.slice(0, eq).trim().toLowerCase()
      const v = wikiPlain(p.slice(eq + 1))
      if (k && v && v !== '?' && v !== '-') out.set(k, v)
    }
    return out
  }
  return null
}

export interface WikiField { label: string; value: string }

export interface WikiPerson {
  title:     string
  url:       string
  /** The instance the page states, if any. */
  instance?: string
  race?:     string
  gender?:   string
  /** DR guild, or GemStone class / profession. */
  guild?:    string
  /** Active / Dead / Retired (Elanthipedia only). */
  status?:   string
  /** Everything worth showing, in display order (labels are Lichborne's). */
  fields:    WikiField[]
  /** When the page was last edited (epoch ms), if the wiki said. */
  editedAt?: number
}

const DR_STATUS: Record<string, string> = { a: 'Active', d: 'Dead', r: 'Retired' }

// GemStone profile fields in the order a card shows them, with our labels.
const GS_FIELDS: [string, string][] = [
  ['race', 'Race'], ['culture', 'Culture'], ['culture2', 'Culture'], ['class', 'Profession'], ['profession', 'Profession'],
  ['hometown', 'Hometown'], ['town', 'Town'], ['town2', 'Town'], ['religion', 'Religion'], ['affiliations', 'Affiliations'],
  ['spouse', 'Spouse'], ['children', 'Children'], ['friend', 'Friends'], ['loved', 'Loved ones'], ['loyalties', 'Loyalties'],
  ['disposition', 'Disposition'], ['demeanor', 'Demeanor'], ['ptrait', 'Primary trait'], ['strait', 'Secondary trait'],
  ['flaw', 'Flaw'], ['strength', 'Strength'], ['weakness', 'Weakness'], ['habits', 'Habits'], ['hobbies', 'Hobbies'],
  ['likes', 'Likes'], ['dislikes', 'Dislikes'], ['fears', 'Fears'], ['word', 'Word'],
]

/**
 * Read a character page. Null when it isn't one, or is someone on another
 * instance. `categories` are the page's category titles (with "Category:").
 */
export function readPerson(family: GameFamily, instance: string, title: string, url: string, text: string, categories: readonly string[], editedAt?: number): WikiPerson | null {
  const cats = categories.map(c => c.replace(/^Category:/i, '').toLowerCase())
  const inst = instance.toLowerCase()
  if (family === 'DR') {
    if (!cats.includes('player characters')) return null
    const f = templateFields(text, ['PC', 'Player character'])
    if (!f) return null
    const pageInst = (f.get('instance') ?? '').trim()
    const catInst = ['prime', 'platinum', 'fallen'].find(i => cats.includes(`player ${i}`))
    const stated = pageInst || catInst || ''
    if (stated && stated.toLowerCase() !== inst) return null
    const race = f.get('race'), gender = f.get('gender'), guild = f.get('guild')
    const status = DR_STATUS[(f.get('status') ?? '').toLowerCase()]
    const relatives = f.get('relat') ?? f.get('relative')
    const fields: WikiField[] = []
    if (race) fields.push({ label: 'Race', value: race })
    if (gender) fields.push({ label: 'Gender', value: gender })
    if (guild) fields.push({ label: 'Guild', value: guild })
    if (stated) fields.push({ label: 'Instance', value: cap(stated.toLowerCase()) })
    if (status) fields.push({ label: 'Status', value: status })
    if (relatives) fields.push({ label: 'Relatives', value: relatives })
    return { title, url, instance: stated ? cap(stated.toLowerCase()) : undefined, race, gender, guild, status, fields, editedAt }
  }
  // GemStone IV
  if (!cats.some(c => c === 'player characters' || c.endsWith(' player characters'))) return null
  const f = templateFields(text, ['characterprofile'])
  if (!f) return null
  const pageInst = (f.get('instance') ?? '').trim()
  const catInst = ['prime', 'platinum', 'shattered'].find(i => cats.includes(`${i} player characters`))
  // "Abilene (prime)": many pages leave the field blank and say it in the title.
  const titleInst = /\((prime|platinum|shattered)\)\s*$/i.exec(title)?.[1]
  const stated = pageInst || catInst || titleInst || ''
  if (stated && stated.toLowerCase() !== inst) return null
  const fields: WikiField[] = []
  const seenLabel = new Map<string, WikiField>()
  for (const [k, label] of GS_FIELDS) {
    const v = f.get(k)
    if (!v) continue
    const had = seenLabel.get(label)
    if (had) { if (!had.value.toLowerCase().includes(v.toLowerCase())) had.value += `, ${v}` } else { const fld = { label, value: v }; fields.push(fld); seenLabel.set(label, fld) }
  }
  if (stated) fields.push({ label: 'Instance', value: cap(stated.toLowerCase()) })
  return {
    title, url, instance: stated ? cap(stated.toLowerCase()) : undefined,
    race: f.get('race'), guild: f.get('class') ?? f.get('profession'), fields, editedAt,
  }
}

// ── What a lookup answers ─────────────────────────────────────────────────────

export interface WikiLookup {
  wiki:    string
  /** The page to open: a page, or the wiki's search when nothing matched. */
  url:     string
  /** The page found; absent for a search. */
  title?:  string
  /** exact: the name's own page; closest: a shorter form of it; search: none. */
  how:     'exact' | 'closest' | 'search'
  /** A person's page, read. */
  person?: WikiPerson
  /** The lookup couldn't reach the wiki (offline): the url is its search. */
  offline?: boolean
}
