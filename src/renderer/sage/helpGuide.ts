// Sage's help index for THIS build (v2.0.0, DESIGN §10).
//
// The one place that imports the two sources: the User Guide's pages, which are
// the website's own files (website/guide, inlined at build time, so there is no
// generated copy to drift), and the live slash command registry. The index is built once per app, on the
// first question, and shared by every character (world data, pitfall #159).
//
// Kept apart from helpCorpus.ts / sageRetrieval.ts so those stay pure: a Node
// harness can't resolve `import.meta.glob`, and feeds them the real files itself.
import guidePages from '../../../website/guide/pages.json'
import { SLASH_COMMANDS, NOUN_HELP, signatureOf } from '../slashCommands'
import { guideDocs, commandDocs, guideSectionText, type GuidePage } from './helpCorpus'
import { buildHelpIndex, searchHelp, type HelpIndex } from './sageRetrieval'
import { SITE_URL } from '../credits'

/** The published guide. The site follows `main`, so it can be a little ahead of
 *  the text this build's index was made from. */
export const GUIDE_URL = `${SITE_URL}/guide/`

const texts = import.meta.glob<string>('../../../website/guide/*.md', { query: '?raw', import: 'default', eager: true })
const pages: GuidePage[] = guidePages.map(p => ({ ...p, md: texts[`../../../website/guide/${p.file}.md`] }))

/**
 * The guide section that best fits `topic`: a section of exactly that name
 * first, then the best match for the words. '' asks for the top of the guide.
 * Null when nothing fits. Shared by /guide and Sage's "read more" links, so
 * both open the same place.
 */
export function findGuideSection(topic: string): { title: string; url: string } | null {
  const want = topic.trim().toLowerCase()
  if (!want) return { title: '', url: GUIDE_URL }
  const guide = helpIndex().docs.filter(d => d.kind === 'guide' && d.link)
  const exact = guide.find(d => d.title.toLowerCase() === want)
  const doc = exact ?? searchHelp(helpIndex(), topic, 8).find(h => h.doc.kind === 'guide' && h.doc.link)?.doc
  return doc ? { title: doc.title, url: SITE_URL + doc.link } : null
}

/** The guide's "What's New" list for this build. The search index leaves
 *  that section out (it changes every release), so it is read whole. */
export function whatsNewText(): string {
  return guideSectionText(pages.find(p => p.file === 'whats-new')?.md ?? '', "What's New in the Latest Version")
}

let index: HelpIndex | null = null

/** The help index, built on first use (about 20 ms) and kept. */
export function helpIndex(): HelpIndex {
  if (!index) {
    index = buildHelpIndex([
      ...guideDocs(pages),
      ...commandDocs(SLASH_COMMANDS, NOUN_HELP, signatureOf),
    ])
  }
  return index
}
