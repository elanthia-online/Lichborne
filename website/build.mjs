// build.mjs — builds the website into website/dist.
//
//   npm run site         build it
//   npm run site:serve   build it and serve it at http://127.0.0.1:8080
//
// Markdown in, plain HTML out. Three folders go in:
//   guide/   the player guide. The app reads these same files (Sage and /guide),
//            so a page's address and heading links come from the app's own
//            helpCorpus.ts and can't drift from what /guide opens.
//   pages/   the other pages.
//   public/  copied as it is.
// Links between pages are written as links to the .md file, so they work on
// GitHub too. A link or picture that leads nowhere fails the build.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import markdownIt from 'markdown-it'
import { guidePath, headingAnchor, plainMarkdown } from '../src/renderer/sage/helpCorpus.ts'
import { home, shell, ORIGIN, REPO } from './templates.mjs'

const here = import.meta.dirname
const root = path.resolve(here, '..')
const read = (...p) => readFileSync(path.join(here, ...p), 'utf8')

/** Every page: its source file, address, title and place in the side list. */
export function sitePages() {
  const guide = JSON.parse(read('guide', 'pages.json'))
  const listed = new Set(['index', ...guide.map(p => p.file)])
  for (const f of readdirSync(path.join(here, 'guide'))) {
    if (f.endsWith('.md') && !listed.has(f.slice(0, -3))) throw new Error(`website/guide/${f} is not in pages.json`)
  }
  return [
    { src: 'guide/index.md', url: '/guide/', title: 'User guide', group: 'Start here' },
    ...guide.map(p => ({ src: `guide/${p.file}.md`, url: guidePath(p.file), title: p.title, group: p.group })),
    { src: 'pages/ai-privacy.md', url: '/ai-privacy/', title: 'AI and your privacy', group: 'Lich and AI' },
    { src: 'pages/ai-data-catalog.md', url: '/ai-data-catalog/', title: 'AI data catalog', group: 'Lich and AI' },
    { src: 'pages/download.md', url: '/download/', title: 'Download' },
    { src: 'pages/credits.md', url: '/credits/', title: 'Credits and license' },
  ]
}

/** Width and height from a .webp header, so pictures don't move the page as they load. */
function webpSize(file) {
  const b = readFileSync(file)
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  const n = b.readUInt32LE(21)
  return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A screenshot, small for the page and full size behind a click. */
export function picture(name, alt, { eager = false, zoom = true, sizes = '(max-width: 900px) 100vw, 860px' } = {}) {
  const file = (n) => path.join(here, 'public/img/shots', `${n}.webp`)
  if (!existsSync(file(name))) throw new Error(`no screenshot called ${name}`)
  const [w, h] = webpSize(file(name)); const [sw] = webpSize(file(`${name}-small`))
  const img = `<img src="/img/shots/${name}-small.webp" srcset="/img/shots/${name}-small.webp ${sw}w, /img/shots/${name}.webp ${w}w" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(alt)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`
  return zoom ? `<a class="shot" href="/img/shots/${name}.webp" title="Open full size">${img}</a>` : img
}

function renderer(pages, problems) {
  const md = markdownIt({ html: true, linkify: false, typographer: false })
  const bySrc = new Map(pages.map(p => [p.src, p]))
  const rule = md.renderer.rules

  md.core.ruler.push('site', (state) => {
    const env = state.env; const seen = new Map(); let h2 = ''
    const t = state.tokens
    for (let i = 0; i < t.length; i++) {
      if (t[i].type === 'heading_open') {
        const title = plainMarkdown(t[i + 1].content).replace(/`/g, '')
        const id = headingAnchor(title, seen)
        t[i].attrSet('id', id)
        const level = Number(t[i].tag[1])
        if (level > 1) env.headings.push({ level, id, title })
        if (level === 2) h2 = title
        env.sections.push({ id: level > 1 ? id : '', title: level > 1 ? title : '', in: level > 2 ? h2 : '', text: [] })
        i += 2
      } else if (t[i].type === 'inline' || t[i].type === 'fence') {
        env.sections.at(-1)?.text.push(plainMarkdown(t[i].content))
      }
      // GitHub's "> [!NOTE]" boxes.
      if (t[i].type === 'blockquote_open') {
        const line = t[i + 2]
        const m = line?.type === 'inline' && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(line.content)
        if (m) {
          t[i].attrSet('class', `note note-${m[1].toLowerCase()}`)
          line.children = line.children.slice(line.children[1]?.type === 'softbreak' ? 2 : 1)
        }
      }
    }
  })
  rule.link_open = (t, i, o, env, self) => {
    const href = t[i].attrGet('href')
    if (!/^(https?:|#|mailto:)/.test(href)) {
      const [file, hash] = href.split('#')
      const src = path.posix.normalize(path.posix.join(path.posix.dirname(env.page.src), file))
      const page = bySrc.get(src)
      if (page) { t[i].attrSet('href', page.url + (hash ? `#${hash}` : '')) }
      else if (src.startsWith('../') && existsSync(path.join(here, src))) t[i].attrSet('href', `${REPO}/blob/main/${src.slice(3)}`)
      else problems.push(`${env.page.src}: the link ${href} leads nowhere`)
    }
    return self.renderToken(t, i, o)
  }
  rule.image = (t, i, o, env) => {
    const m = /^\.\.\/public\/img\/shots\/([\w-]+)\.webp$/.exec(t[i].attrGet('src'))
    if (!m) { problems.push(`${env.page.src}: pictures live in public/img/shots, not ${t[i].attrGet('src')}`); return '' }
    if (!t[i].content) problems.push(`${env.page.src}: ${m[1]} has no description`)
    try { return picture(m[1], t[i].content) } catch (e) { problems.push(`${env.page.src}: ${e.message}`); return '' }
  }
  // Wide tables and code scroll sideways, so the keyboard has to be able to reach them.
  rule.table_open = (t, i, o, env) => {
    const under = t.slice(0, i).findLast(x => x.type === 'heading_open')?.attrGet('id') ?? 'page'
    env.tables = (env.tables ?? 0) + 1
    return `<div class="table" tabindex="0" role="region" aria-label="Table ${env.tables}: ${esc(under.replace(/-+/g, ' '))}"><table>\n`
  }
  const fence = rule.fence.bind(rule)
  rule.fence = (...a) => fence(...a).replace('<pre', '<pre tabindex="0"')
  rule.table_close = () => '</table></div>\n'
  rule.heading_close = (t, i) => {
    const id = t[i].tag === 'h1' ? null : t.slice(0, i).findLast(x => x.type === 'heading_open').attrGet('id')
    return (id ? ` <a class="anchor" href="#${id}" aria-label="Link to this section">#</a>` : '') + `</${t[i].tag}>\n`
  }
  return md
}

export function build(out = path.join(here, 'dist')) {
  const pages = sitePages(); const problems = []
  const md = renderer(pages, problems)
  rmSync(out, { recursive: true, force: true })
  cpSync(path.join(here, 'public'), out, { recursive: true })
  const write = (url, html) => {
    const file = path.join(out, url.endsWith('/') ? url + 'index.html' : url)
    mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, html)
  }
  const search = []; const html = new Map()
  const chain = pages.filter(p => p.group).sort((a, b) => groupRank(pages, a) - groupRank(pages, b))
  for (const page of pages) {
    const env = { page, headings: [], sections: [] }
    const text = read(page.src)
    let body = md.render(text, env)
    body = body.replace(/<th([^>]*)><\/th>/g, '<td$1></td>')   // a table's empty corner
    // The site's own title, where the guide's reads oddly alone ("Appendix A — …").
    body = body.replace(/<h1 id="[^"]*">.*?<\/h1>/s, `<h1>${esc(page.title)}</h1>`)
    const first = plainMarkdown(text.split('\n').slice(1).join('\n')).split(/\n\n+/).find(x => x.length > 40 && !/^[|#-]/.test(x)) ?? page.title
    const at = chain.indexOf(page)
    html.set(page.url, shell({
      page, pages: chain, body, headings: env.headings, description: first.replace(/\s+/g, ' ').slice(0, 200),
      prev: at > 0 ? chain[at - 1] : null, next: at >= 0 ? chain[at + 1] ?? null : null,
    }))
    for (const s of env.sections) {
      search.push({ p: page.title, t: s.title, u: page.url + (s.id ? `#${s.id}` : ''), x: s.text.join(' ').replace(/\s+/g, ' ') })
    }
  }
  html.set('/', home({ picture }))
  html.set('/404.html', shell({ page: { url: '/404.html', title: 'Page not found' }, pages: chain, headings: [], description: 'Page not found', body: '<h1>Page not found</h1>\n<p>That page doesn\'t exist, or it moved. Try the <a href="/guide/">user guide</a>, or search from the top of the page.</p>' }))

  // Every link and picture on every page must lead somewhere.
  const ids = new Map([...html].map(([u, h]) => [u, new Set([...h.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]))]))
  for (const [url, h] of html) {
    for (const [, ref] of h.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:)/.test(ref)) continue
      const [p, hash] = ref.split('#'); const to = p === '' ? url : p
      if (ids.has(to)) { if (hash && !ids.get(to).has(hash)) problems.push(`${url}: ${ref} has no such heading`) }
      else if (!existsSync(path.join(out, to)) || to.endsWith('/')) problems.push(`${url}: ${ref} leads nowhere`)
    }
    write(url, h)
  }
  writeFileSync(path.join(out, 'search.json'), JSON.stringify(search))
  writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...html.keys()].filter(u => u !== '/404.html').map(u => `  <url><loc>${ORIGIN}${u}</loc></url>`).join('\n')}\n</urlset>\n`)
  if (problems.length) throw new Error(`The website has broken links:\n  ${[...new Set(problems)].join('\n  ')}`)
  return { out, count: html.size, ids }
}
function groupRank(pages, p) {
  const groups = [...new Set(pages.map(x => x.group).filter(Boolean))]
  return groups.indexOf(p.group) * 1000 + pages.indexOf(p)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { out, count } = build()
  console.log(`${count} pages in ${path.relative(root, out)}`)
  if (process.argv.includes('--serve')) {
    const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.xml': 'application/xml', '.txt': 'text/plain' }
    createServer((req, res) => {
      const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
      let file = path.join(out, p.endsWith(path.sep) ? path.join(p, 'index.html') : p)
      const found = file.startsWith(out) && existsSync(file) && path.extname(file)
      if (!found) file = path.join(out, '404.html')
      res.writeHead(found ? 200 : 404, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
      res.end(readFileSync(file))
    }).listen(8080, '127.0.0.1', () => console.log('http://127.0.0.1:8080'))
  }
}
