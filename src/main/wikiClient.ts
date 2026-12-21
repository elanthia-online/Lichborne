// wikiClient — asks the game wikis what a name is (v1.3.2, Sekmeht).
//
// Main's side of wiki lookups (the renderer only builds links). No electron
// import: main passes `net.fetch`, a harness passes node's fetch.
//
// Rules, because these are someone else's servers and every character shares
// this one client:
//   - nothing is asked until the player asks (a right-click, a button, adding a
//     contact): no background requests, no crawling;
//   - ONE request at a time across every window and character, at least
//     GAP_MS apart, with MediaWiki's `maxlag` so a busy wiki can say "later";
//   - answers are remembered (CACHE_MS, at most CACHE_MAX) and a name being
//     looked up is not asked twice at once;
//   - a plain user-agent naming Lichborne, nothing about the player;
//   - when the wiki can't be reached the answer is its search page, so a click
//     still does something.
// A thing is one batched `titles=` query (every candidate title at once); a
// person is one query that also returns the page text and categories, read by
// readPerson in shared/wikis.ts (instance check included). `people` checks up
// to 50 names per request (Contacts → Check all).

import {
  wikiFor, wikiInstance, wikiPageUrl, wikiSearchUrl, thingTitles, personTitles, readPerson,
  type WikiLookup, type WikiPerson, type WikiSite,
} from '../shared/wikis'

type FetchFn = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

const GAP_MS = 250
const CACHE_MS = 6 * 3600_000
const CACHE_MAX = 600
const UA = 'Lichborne (game client; wiki lookups on request)'
// Every lookup waits behind the one in front of it, so one that never answers
// would stall them all: give each request this long, then call it unreachable.
const TIMEOUT_MS = 15_000

interface ApiPage {
  title: string
  missing?: string
  invalid?: string
  categories?: { title: string }[]
  revisions?: { timestamp?: string; slots?: { main?: { '*'?: string } } }[]
}
interface ApiQuery {
  query?: { pages?: Record<string, ApiPage>; normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] }
  error?: { code?: string }
}

export interface WikiClient {
  lookupThing(gameCode: string, name: string): Promise<WikiLookup>
  lookupPerson(gameCode: string, name: string): Promise<WikiLookup>
  /** Character pages for several names (missing names → null). Throws when the wiki can't be reached. */
  people(gameCode: string, names: string[]): Promise<Record<string, WikiPerson | null>>
}

export function createWikiClient(fetchFn: FetchFn, log: (msg: string) => void = () => {}, timeoutMs = TIMEOUT_MS): WikiClient {
  // One queue for every request.
  let chain: Promise<unknown> = Promise.resolve()
  let lastAt = 0
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  function api(site: WikiSite, params: Record<string, string>): Promise<ApiQuery> {
    const run = async (): Promise<ApiQuery> => {
      const wait = lastAt + GAP_MS - Date.now()
      if (wait > 0) await sleep(wait)
      const qs = new URLSearchParams({ format: 'json', maxlag: '5', ...params }).toString()
      for (let attempt = 0; attempt < 3; attempt++) {
        lastAt = Date.now()
        const ac = new AbortController()
        const timer = setTimeout(() => ac.abort(), timeoutMs)
        let j: ApiQuery
        try {
          const res = await fetchFn(`https://${site.host}/api.php?${qs}`, { headers: { 'User-Agent': UA }, signal: ac.signal })
          if (!res.ok) throw new Error(`${site.name} answered ${res.status}`)
          j = await res.json() as ApiQuery
        } catch (e) {
          throw ac.signal.aborted ? new Error(`${site.name} didn't answer in ${timeoutMs / 1000}s`) : e
        } finally {
          clearTimeout(timer)
        }
        if (j.error?.code === 'maxlag') { await sleep(2000); continue }
        return j
      }
      throw new Error(`${site.name} is busy`)
    }
    const p = chain.then(run, run)
    chain = p.catch(() => undefined)
    return p
  }

  const cache = new Map<string, { at: number; value: WikiLookup }>()
  const inflight = new Map<string, Promise<WikiLookup>>()
  function remember(key: string, value: WikiLookup) {
    cache.delete(key)
    cache.set(key, { at: Date.now(), value })
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!)
  }
  function cached(key: string, make: () => Promise<WikiLookup>): Promise<WikiLookup> {
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < CACHE_MS) return Promise.resolve(hit.value)
    const running = inflight.get(key)
    if (running) return running
    const p = make().then(v => {
      // An offline answer is not remembered: next time may reach the wiki.
      if (!v.offline) remember(key, v)
      return v
    }).finally(() => inflight.delete(key))
    inflight.set(key, p)
    return p
  }

  /** Which asked titles exist, following the wiki's normalising and redirects. */
  function existing(j: ApiQuery): (asked: string) => string | null {
    const norm = new Map((j.query?.normalized ?? []).map(x => [x.from, x.to]))
    const redir = new Map((j.query?.redirects ?? []).map(x => [x.from, x.to]))
    const there = new Set(Object.values(j.query?.pages ?? {}).filter(p => p.missing === undefined && p.invalid === undefined).map(p => p.title))
    return asked => {
      const t = norm.get(asked) ?? asked
      const final = redir.get(t) ?? t
      return there.has(final) ? final : null
    }
  }

  function readPages(site: WikiSite, gameCode: string, j: ApiQuery): Map<string, WikiPerson> {
    const out = new Map<string, WikiPerson>()
    for (const p of Object.values(j.query?.pages ?? {})) {
      if (p.missing !== undefined || p.invalid !== undefined) continue
      const rev = p.revisions?.[0]
      const person = readPerson(site.family, wikiInstance(gameCode), p.title, wikiPageUrl(site, p.title),
        rev?.slots?.main?.['*'] ?? '', (p.categories ?? []).map(c => c.title), rev?.timestamp ? Date.parse(rev.timestamp) : undefined)
      if (person) out.set(p.title, person)
    }
    return out
  }
  const personQuery = (titles: string[]) => ({
    action: 'query', redirects: '1', prop: 'categories|revisions', rvprop: 'content|timestamp', rvslots: 'main',
    cllimit: 'max', titles: titles.join('|'),
  })

  return {
    lookupThing(gameCode, name) {
      const site = wikiFor(gameCode)
      const search = wikiSearchUrl(site, name)
      return cached(`${site.host}|thing|${name.toLowerCase()}`, async () => {
        const cands = thingTitles(site.family, name)
        if (!cands.length) return { wiki: site.name, url: search, how: 'search' }
        try {
          const j = await api(site, { action: 'query', redirects: '1', titles: cands.map(c => c.title).join('|') })
          const has = existing(j)
          for (const c of cands) {
            const t = has(c.title)
            if (t) return { wiki: site.name, url: wikiPageUrl(site, t), title: t, how: c.exact ? 'exact' : 'closest' }
          }
          return { wiki: site.name, url: search, how: 'search' }
        } catch (e) {
          log(`[wiki] ${site.name} lookup failed for "${name}": ${(e as Error).message}`)
          return { wiki: site.name, url: search, how: 'search', offline: true }
        }
      })
    },

    lookupPerson(gameCode, name) {
      const site = wikiFor(gameCode)
      const inst = wikiInstance(gameCode)
      const search = wikiSearchUrl(site, name)
      return cached(`${site.host}|person|${inst}|${name.toLowerCase()}`, async () => {
        const titles = personTitles(site.family, name, inst)
        try {
          const j = await api(site, personQuery(titles))
          const people = readPages(site, gameCode, j)
          const has = existing(j)
          for (const t of titles) {
            const final = has(t)
            const person = final ? people.get(final) : undefined
            if (person) return { wiki: site.name, url: person.url, title: person.title, how: 'exact', person }
          }
          return { wiki: site.name, url: search, how: 'search' }
        } catch (e) {
          log(`[wiki] ${site.name} person lookup failed for "${name}": ${(e as Error).message}`)
          return { wiki: site.name, url: search, how: 'search', offline: true }
        }
      })
    },

    async people(gameCode, names) {
      const site = wikiFor(gameCode)
      const inst = wikiInstance(gameCode)
      const out: Record<string, WikiPerson | null> = {}
      const asks = names.map(n => ({ name: n, titles: personTitles(site.family, n, inst) }))
      // Batches of at most 50 titles (GemStone asks two per name).
      for (let i = 0; i < asks.length;) {
        const batch: typeof asks = []
        let count = 0
        while (i < asks.length && count + asks[i].titles.length <= 50) { batch.push(asks[i]); count += asks[i].titles.length; i++ }
        const j = await api(site, personQuery(batch.flatMap(b => b.titles)))
        const people = readPages(site, gameCode, j)
        const has = existing(j)
        for (const b of batch) {
          let found: WikiPerson | null = null
          for (const t of b.titles) { const f = has(t); const p = f ? people.get(f) : undefined; if (p) { found = p; break } }
          out[b.name] = found
          // A Check all also fills the single-name cache.
          remember(`${site.host}|person|${inst}|${b.name.toLowerCase()}`, found
            ? { wiki: site.name, url: found.url, title: found.title, how: 'exact', person: found }
            : { wiki: site.name, url: wikiSearchUrl(site, b.name), how: 'search' })
        }
      }
      return out
    },
  }
}
