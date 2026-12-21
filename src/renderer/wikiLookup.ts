// wikiLookup — "Look up on Elanthipedia / GemStone IV Wiki" (v1.3.2, Sekmeht).
//
// Every surface's Look up runs this: main asks the character's game wiki what
// the name is (wikiClient.ts) and the best answer opens in the browser, through
// the same openUrl every link uses (pitfall #185). The answer is always
// something to open: the name's own page, the page of a shorter form of it
// ("red bear orc raider" → Orc raider), or the wiki's search. Whenever it isn't
// the name's own page, a toast says so, so a trimmed guess never passes as the
// real page; for a guess the toast offers the search instead.

import { showToast } from './toasts'
import { wikiFor, wikiSearchUrl } from '../shared/wikis'

export async function lookUpOnWiki(gameCode: string, name: string, kind: 'thing' | 'person'): Promise<void> {
  const words = name.replace(/\s+/g, ' ').trim()
  if (!words) return
  const site = wikiFor(gameCode)
  let r
  try {
    r = await window.api.wikiLookup(gameCode, words, kind)
  } catch {
    r = { wiki: site.name, url: wikiSearchUrl(site, words), how: 'search' as const, offline: true }
  }
  window.api.openUrl(r.url)
  const key = 'wiki-lookup'
  if (r.offline) {
    showToast({ key, kind: 'warning', message: `Couldn't reach ${r.wiki}, so its search for "${words}" opened instead.` })
  } else if (r.how === 'closest') {
    showToast({
      key, title: `No page for "${words}"`,
      message: `Opened "${r.title}" on ${r.wiki}, the closest page. Click to search for the full name instead.`,
      onClick: () => window.api.openUrl(wikiSearchUrl(site, words)), clickHint: `Search ${r.wiki} for "${words}"`,
    })
  } else if (r.how === 'search') {
    showToast({ key, message: kind === 'person'
      ? `${r.wiki} has no character page for ${words} on this instance, so its search opened.`
      : `${r.wiki} has no page by that name, so its search for "${words}" opened.` })
  }
}
