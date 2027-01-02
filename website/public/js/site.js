// site.js — search, the page list on wide screens, and direct download links.
// Every page works without it.
'use strict'

// ── The guide's page list: open beside the page when there is room for it.
const side = document.getElementById('side')
if (side) {
  const wide = matchMedia('(min-width: 961px)')
  const set = () => { side.open = wide.matches }
  set(); wide.addEventListener('change', set)
  const here = side.querySelector('[aria-current]')
  if (wide.matches && here) side.scrollTop = here.offsetTop - side.clientHeight / 2
}

// ── Search. The index is fetched the first time the box is used.
const q = document.getElementById('q'); const hits = document.getElementById('hits')
let index = null; let picked = -1
const load = () => (index ??= fetch('/search.json').then(r => r.json()).then(list => list.map(d => ({ ...d, lt: `${d.t || d.p}`.toLowerCase(), lp: d.p.toLowerCase(), lx: d.x.toLowerCase() }))))
function find(list, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const out = []
  for (const d of list) {
    let score = 0
    for (const w of words) {
      const s = d.lt.includes(w) ? (d.lt.startsWith(w) ? 14 : 10) : d.lp.includes(w) ? 6 : d.lx.includes(w) ? 1 + Math.min(3, (d.lx.split(w).length - 1) * 400 / d.lx.length) : 0
      if (!s) { score = 0; break }
      score += s
    }
    // The AI data catalog mentions nearly everything; the guide comes first.
    if (d.u.startsWith('/ai-data-catalog/')) score *= 0.3
    if (score) out.push([score, d])
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, 8).map(x => [x[1], words])
}
function snippet(d, words) {
  const at = Math.max(0, d.lx.indexOf(words[0]) - 40)
  return (at ? '…' : '') + d.x.slice(at, at + 120) + (d.x.length > at + 120 ? '…' : '')
}
function pick(n) {
  const li = [...hits.querySelectorAll('[role=option]')]
  if (!li.length) return
  picked = (n + li.length) % li.length
  li.forEach((e, i) => e.setAttribute('aria-selected', i === picked))
  q.setAttribute('aria-activedescendant', li[picked].id)
  li[picked].scrollIntoView({ block: 'nearest' })
}
function close() { hits.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); picked = -1 }
q.addEventListener('focus', load, { once: true })
q.addEventListener('input', async () => {
  const text = q.value.trim()
  if (text.length < 2) return close()
  const list = await load()
  if (q.value.trim() !== text) return
  const found = find(list, text)
  hits.replaceChildren(...found.map(([d, words], i) => {
    const li = document.createElement('li'); li.id = `hit-${i}`; li.setAttribute('role', 'option'); li.dataset.url = d.u
    const b = document.createElement('b'); b.textContent = d.t || d.p
    const s = document.createElement('small'); s.textContent = (d.t ? `${d.p} · ` : '') + snippet(d, words)
    li.append(b, s); return li
  }))
  if (!found.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'Nothing found.'; hits.append(li) }
  hits.hidden = false; q.setAttribute('aria-expanded', 'true'); picked = -1
})
const go = (li) => { if (li?.dataset.url) { location.href = li.dataset.url; close() } }
q.addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') { e.preventDefault(); pick(picked + 1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); pick(picked - 1) }
  else if (e.key === 'Enter') go(hits.querySelectorAll('[role=option]')[Math.max(0, picked)])
  else if (e.key === 'Escape') close()
})
hits.addEventListener('mousedown', e => { e.preventDefault(); go(e.target.closest('li')) })
q.addEventListener('blur', close)

// ── Direct links to the Windows and Mac installers, whose names carry the version.
const buttons = [...document.querySelectorAll('[data-file]')]; const get = document.getElementById('get')
if (buttons.length) {
  fetch('https://api.github.com/repos/elanthia-online/Lichborne/releases/latest').then(r => r.ok ? r.json() : null).then(rel => {
    if (!rel) return
    const url = (end) => rel.assets.find(a => a.name.endsWith(end))?.browser_download_url
    for (const b of buttons) { const u = url(b.dataset.file); if (u) b.href = u }
    const version = document.getElementById('version')
    if (version) version.textContent = `Version ${rel.tag_name.replace(/^v/, '')} for Windows, macOS and Linux`
  }).catch(() => { /* the links still open the release page */ })
}
// Name the visitor's system on the front page's button; it still opens the
// download page, where the first-run steps are.
if (get) {
  const ua = navigator.userAgent
  const os = /Android|iPhone|iPad/.test(ua) ? '' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : ''
  if (os) { get.textContent = `Download for ${os}`; get.href = `/download/#${{ Windows: 'windows', Mac: 'macos', Linux: 'linux' }[os]}` }
}
