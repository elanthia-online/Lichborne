// Sage's help corpus — what Sage knows about Lichborne itself (v2.0.0, DESIGN §10; pure, harnessed).
//
// Two sources, turned into one list of short documents the retrieval ranks:
//   - the User Guide's pages (guideDocs), which are the website's (website/guide):
//     split at their headings, long sections cut again at paragraph ends,
//     markdown noise removed;
//   - the slash command registry (commandDocs): one document per noun, built
//     from the SAME entries the palette and /help read, so command help can
//     never drift from the commands (Principle #11).
//
// Nothing here imports the guide or the registry: both arrive as arguments, so
// a Node harness can feed the real files. sage/helpGuide.ts does the importing.

export interface HelpDoc {
  id: string
  kind: 'guide' | 'command'
  /** The section's own heading, or "/noun". */
  title: string
  /** Where it sits: "Feature Tour › Maps". Shown as the source. */
  path: string
  text: string
  /** A guide section only: where it is on the website, from the site's root
   *  ("/guide/experiences/#moons"), so a link can open the guide right there. */
  link?: string
}

/** One page of the guide: its entry in website/guide/pages.json and its text. */
export interface GuidePage {
  file: string
  /** Where its title sits in the guide as a whole: 2 = a chapter, 3 = a part of
   *  the chapter before it (the Feature Tour's pages). */
  level: number
  md: string
}

/** A guide page's address on the website. The site's generator uses this too. */
export const guidePath = (file: string): string => `/guide/${file}/`

/**
 * A heading's anchor the way GitHub writes it: lower case, everything but
 * letters, digits, spaces, hyphens and underscores dropped, each space a
 * hyphen (so "Themes & accessibility" has two). A repeated heading gets "-1",
 * "-2"…: pass the same `seen` map for every heading of the page, in order.
 */
export function headingAnchor(title: string, seen: Map<string, number>): string {
  const base = title.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-')
  const n = seen.get(base) ?? 0
  seen.set(base, n + 1)
  return n ? `${base}-${n}` : base
}

/** A long section is cut into pieces of about this many characters. */
export const HELP_CHUNK_CHARS = 1600

// Sections that would only mislead an answer: the table of contents, the
// release snapshot and roadmap (they change every version and read as "how it
// works" out of context), and the licence.
const SKIP_SECTIONS = /^(contents|what's new in the latest version|on the horizon|license)\b/i

/** Markdown → plain text a model (and a player) can read. */
export function plainMarkdown(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, '')
    // A list of example QUESTIONS ("- *Where is the nearest bank?* · *…?*") is
    // not help text, and it matched those very questions when they were asked
    // (measured 2026-12-26: "What is a lava drake weak to?" found the Sage
    // section through its own examples).
    .replace(/^\s*[-*]\s+\*[^*\n]*\?\*(?:\s*·\s*\*[^*\n]*\?\*)*\s*$/gm, '')
    // The same in a table: a row that holds an example question (the guide's
    // "Pick a question" table). Measured 2026-12-27: with those rows in, "How
    // do I highlight the words lava drake in red?" found the Sage section first
    // and lost the /highlight command.
    .replace(/^\|.*\*[^*\n]*\?\*.*$/gm, '')
    .replace(/^\s*```.*$/gm, '')               // a code fence's own lines (its content stays)
    .replace(/<\/?(details|summary|br|kbd|sub|sup|p|div|img|a)\b[^>]*>/gi, '')
    .replace(/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/gim, '')
    .replace(/^>\s?/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/^\s*[-*_]{3,}\s*$/gm, '')
    .replace(/^\|?\s*:?-{3,}.*$/gm, '')          // a table's separator row
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function chunk(text: string, size: number): string[] {
  if (text.length <= size) return [text]
  const out: string[] = []
  let cur = ''
  for (const para of text.split(/\n\n+/)) {
    if (para.length > size) {
      // One huge paragraph (a long bullet list): cut at line ends, carrying on
      // from the short lead-in before it, so that sentence isn't a part of its own.
      let first = true
      for (const line of para.split('\n')) {
        if (cur && cur.length + line.length + 2 > size) { out.push(cur); cur = '' }
        cur += (cur ? (first ? '\n\n' : '\n') : '') + line.slice(0, size)
        first = false
      }
      continue
    }
    if (cur && cur.length + para.length + 2 > size) { out.push(cur); cur = '' }
    cur += (cur ? '\n\n' : '') + para
  }
  if (cur) out.push(cur)
  return out
}

/**
 * One section of the guide by its heading, as plain text: everything up to
 * the next heading of the same or a higher level. For a section the search
 * index leaves out on purpose ("What's New"), which is read whole instead.
 */
export function guideSectionText(md: string, heading: string): string {
  const want = heading.trim().toLowerCase()
  const out: string[] = []
  let depth = 0
  let fence = false
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) fence = !fence
    const h = fence ? null : /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line)
    if (h) {
      if (depth && h[1].length <= depth) break
      if (!depth && plainMarkdown(h[2]).replace(/`/g, '').trim().toLowerCase() === want) { depth = h[1].length; continue }
    }
    if (depth) out.push(line)
  }
  return plainMarkdown(out.join('\n')).trim()
}

/** The User Guide as documents: one per heading, long ones in parts. The pages
 *  read as one document, so a page's own headings are shifted to its level. */
export function guideDocs(pages: GuidePage[]): HelpDoc[] {
  const docs: HelpDoc[] = []
  const trail: string[] = []   // heading titles by level (index 0 = "#")
  let title = ''
  let link = ''
  let level = 0
  let buf: string[] = []
  let fence = false
  const flush = () => {
    const body = plainMarkdown(buf.join('\n'))
    buf = []
    if (!title || level < 2 || body.length < 40) return
    const top = trail[1] ?? ''
    if (SKIP_SECTIONS.test(top) || SKIP_SECTIONS.test(title)) return
    const path = trail.slice(1, level).filter(Boolean).join(' › ')
    const parts = chunk(body, HELP_CHUNK_CHARS)
    parts.forEach((text, i) => docs.push({
      id: `guide:${docs.length}`,
      kind: 'guide',
      title,
      path: parts.length > 1 ? `${path} (part ${i + 1} of ${parts.length})` : path,
      text,
      link,
    }))
  }
  for (const page of pages) {
    const seenAnchors = new Map<string, number>()   // a repeat is numbered within its page
    for (const line of page.md.split(/\r?\n/)) {
      if (/^\s*```/.test(line)) fence = !fence
      const h = fence ? null : /^(#{1,4})\s+(.*?)\s*#*\s*$/.exec(line)
      if (!h) { buf.push(line); continue }
      flush()
      level = h[1].length + page.level - 1
      title = plainMarkdown(h[2]).replace(/`/g, '')
      const anchor = headingAnchor(title, seenAnchors)
      link = guidePath(page.file) + (h[1].length > 1 ? `#${anchor}` : '')
      trail.length = level - 1
      trail[level - 1] = title
    }
    flush()
  }
  return docs
}

/** The least of a slash command the corpus needs (SlashCommandSpec satisfies it). */
export interface HelpCommand {
  noun: string
  nounAliases: string[]
  verb: string
  description: string
  example: string
  args: { name: string; hint?: string }[]
  options: { key: string; hint?: string; values?: string[] }[]
}

/** One document per slash noun: what it is for, then each form with its hints. */
export function commandDocs(
  commands: HelpCommand[],
  nounHelp: Record<string, string>,
  signatureOf: (c: any) => string,
): HelpDoc[] {
  const byNoun = new Map<string, HelpCommand[]>()
  for (const c of commands) {
    const list = byNoun.get(c.noun)
    if (list) list.push(c); else byNoun.set(c.noun, [c])
  }
  const docs: HelpDoc[] = []
  for (const [noun, list] of byNoun) {
    const lines: string[] = []
    const blurb = Object.prototype.hasOwnProperty.call(nounHelp, noun) ? nounHelp[noun] : ''
    if (blurb) lines.push(blurb)
    const aliases = list[0].nounAliases
    if (aliases.length) lines.push(`Also typed as: ${aliases.map(a => '/' + a).join(', ')}`)
    for (const c of list) {
      lines.push(`${signatureOf(c)} — ${c.description}`)
      for (const a of c.args) if (a.hint) lines.push(`  ${a.name}: ${a.hint}`)
      for (const o of c.options) if (o.hint) lines.push(`  ${o.key}=${o.values?.length ? o.values.join("|") : "…"}: ${o.hint}`)
      if (c.example) lines.push(`  Example: ${c.example}`)
    }
    const text = lines.join('\n')
    chunk(text, HELP_CHUNK_CHARS * 2).forEach((part, i, all) => docs.push({
      id: `cmd:${noun}:${i}`,
      kind: 'command',
      title: `/${noun}`,
      path: all.length > 1 ? `Slash commands › /${noun} (part ${i + 1} of ${all.length})` : `Slash commands › /${noun}`,
      text: part,
    }))
  }
  return docs
}
