// templates.mjs — the HTML round every page, and the front page.
export const ORIGIN = 'https://lichborne.elanthia.online'
export const REPO = 'https://github.com/elanthia-online/Lichborne'
// Also in README.md, website/pages/download.md, credits.ts and main.ts: rotate them together.
const DISCORD = 'https://discord.gg/ZDkXCeR72J'
const LATEST = `${REPO}/releases/latest`

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Scripts and styles only from this site; the one outside call is GitHub's
// release list, for the current version and file names.
const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self' https://api.github.com; manifest-src 'self'; base-uri 'none'; form-action 'none'"

const head = (title, description, url) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0b0a09">
<link rel="canonical" href="${ORIGIN}${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Lichborne">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${ORIGIN}${url}">
<meta property="og:image" content="${ORIGIN}/img/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="stylesheet" href="/css/site.css">
<script src="/js/site.js" defer></script>
</head>`

const top = (at) => `<a class="skip" href="#main">Skip to content</a>
<header class="top">
<a class="brand" href="/"><img src="/img/icon-64.png" width="32" height="32" alt=""><span>Lich<b>borne</b></span></a>
<nav aria-label="Site">
${[['/guide/', 'Guide'], ['/download/', 'Download']].map(([u, t]) => `<a href="${u}"${at.startsWith(u) ? ' aria-current="page"' : ''}>${t}</a>`).join('\n')}
<a href="${DISCORD}">Discord</a>
<a href="${REPO}">GitHub</a>
</nav>
<div class="search" role="search">
<input id="q" type="search" placeholder="Search the guide" aria-label="Search the guide" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="hits" aria-autocomplete="list">
<ul id="hits" role="listbox" aria-label="Results" hidden></ul>
</div>
</header>`

const foot = `<footer class="foot">
<p><a href="/download/">Download</a> <a href="/guide/">User guide</a> <a href="/ai-privacy/">AI and privacy</a> <a href="/credits/">Credits and license</a> <a href="${REPO}">Source</a> <a href="https://elanthia.online/">Elanthia Online</a></p>
<p class="fine">DragonRealms, GemStone IV and Wrayth are trademarks of Simutronics Corp. Lichborne is an independent community project, not affiliated with or endorsed by Simutronics. You need your own Simutronics account to play.</p>
</footer>`

export function shell({ page, pages, body, headings, description, prev, next }) {
  const groups = [...new Set(pages.map(p => p.group))]
  const side = page.group || page.url === '/404.html' ? `<details class="side" id="side"><summary>Guide pages</summary><nav aria-label="Guide">
${groups.map(g => `<h2>${esc(g)}</h2>\n<ul>${pages.filter(p => p.group === g).map(p => `<li><a href="${p.url}"${p === page ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`).join('')}</ul>`).join('\n')}
</nav></details>` : ''
  const inPage = headings.filter(h => h.level < 4)
  const toc = page.group && inPage.length > 2 ? `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ul>${inPage.map(h => `<li class="l${h.level}"><a href="#${h.id}">${esc(h.title)}</a></li>`).join('')}</ul></nav>` : ''
  const turn = prev || next ? `<nav class="turn" aria-label="Next and previous page">${prev ? `<a rel="prev" href="${prev.url}"><small>Previous</small>${esc(prev.title)}</a>` : '<span></span>'}${next ? `<a rel="next" href="${next.url}"><small>Next</small>${esc(next.title)}</a>` : ''}</nav>` : ''
  const edit = page.src ? `<p class="edit"><a href="${REPO}/blob/main/website/${page.src}">Suggest a change to this page</a></p>` : ''
  return `${head(`${page.title} · Lichborne`, description, page.url)}
<body>
${top(page.url)}
<div class="${side ? 'doc' : 'doc doc-plain'}">
${side}
<main id="main">
${body.replace('<!-- downloads -->', downloads('h2'))}
${turn}
${edit}
</main>
${toc}
</div>
${foot}
</body>
</html>
`
}

// The three Linux files keep one name, so they can be linked straight to. The
// Windows and Mac names carry the version: site.js fills those in, and without
// it they open the release page.
const file = (f) => `${LATEST}/download/${f}`
const downloads = (h) => `<ul class="downloads">
<li><${h} class="os">Windows</${h}><p>64-bit Windows</p><a class="btn" data-file="-setup.exe" href="${LATEST}">Download for Windows</a></li>
<li><${h} class="os">macOS</${h}><p>Apple Silicon (M1 and later)</p><a class="btn" data-file="-mac-arm64.dmg" href="${LATEST}">Download for Mac</a></li>
<li><${h} class="os">Linux</${h}><p>64-bit Intel or AMD</p><a class="btn" href="${file('Lichborne.deb')}">.deb</a> <a class="btn" href="${file('Lichborne.rpm')}">.rpm</a> <a class="btn" href="${file('Lichborne.AppImage')}">AppImage</a></li>
</ul>`

export function home({ picture }) {
  const wide = '(max-width: 1240px) 96vw, 1180px'; const half = '(max-width: 900px) 96vw, 640px'
  const row = (id, h, body, name, alt, flip) => `<section class="row${flip ? ' flip' : ''}" aria-labelledby="${id}">
<div><h2 id="${id}">${h}</h2>
${body}</div>
${picture(name, alt, { sizes: half })}
</section>`
  return `${head('Lichborne: a game client for DragonRealms and GemStone IV', 'A free, open-source game client for DragonRealms and GemStone IV on Windows, macOS and Linux. Play all your characters in one window, with maps, panels, themes and live scenes.', '/')}
<body class="home">
${top('/')}
<main id="main">
<section class="hero">
<img class="logo" src="/img/logo.webp" width="720" height="737" alt="Lichborne" fetchpriority="high">
<h1>A game client for DragonRealms and GemStone IV</h1>
<p class="lead">Free, open source, and built by players who've used Wrayth, Genie and Frostbite for years. It works with <a href="https://github.com/elanthia-online/lich-5">Lich</a>, or straight to the game without it.</p>
<p class="cta"><a class="btn btn-main" id="get" href="/download/">Download Lichborne</a> <a class="btn" href="/guide/getting-started/">Getting started</a></p>
<p class="fine" id="version">Windows, macOS and Linux</p>
</section>
<div class="wide">${picture('hero', 'Lichborne playing DragonRealms: game text with highlighted names, the Living Tableau scene, the Moons sky and the Experience panel', { eager: true, sizes: wide })}</div>

${row('team', 'All your characters, one window', `<p>Every character is a tab. The <a href="/guide/views/">Overview</a> shows them side by side as live cards: health, what's wrong, where they are and what they just saw. Type to one of them, or to all of them.</p>
<ul><li>Save a team and log everyone in with one click.</li><li>Send a command to another character without leaving yours.</li><li>Attach to a Lich that's already running, and closing Lichborne no longer logs you out.</li></ul>`, 'overview', 'The Overview with four characters as live cards')}

${row('maps', 'Maps that follow you', `<p>The <a href="/guide/maps/">Graph map</a> draws DragonRealms zone by zone, by hand, and keeps up as you move. Right-click a room to walk there. It works with or without Lich, and downloads its maps for you.</p>
<p>With Lich's map as well, type "bank" or "jadice flower" and every room that has it lights up. GemStone IV uses the Lich Map.</p>`, 'map', "The Graph map of The Crossing, drawn with Damiza's Da'Maps", true)}

<section class="band" aria-labelledby="scenes">
<h2 id="scenes">See what the text is telling you</h2>
<p><a href="/guide/experiences/">Experiences</a> read the game text you already have and draw it. Open one as a window or keep it in a panel. The text is always still there.</p>
<div class="scenes">
<figure>${picture('tableau', 'Four people on a town green, two of them speaking', { sizes: half })}<figcaption><b>Living Tableau.</b> The room and everyone in it, with speech, arrivals and departures.</figcaption></figure>
<figure>${picture('combat', 'A boar facing the player and another flanking', { sizes: half })}<figcaption><b>Combat view.</b> After an ASSESS: who faces you, who's flanking, and your balance and position.</figcaption></figure>
<figure>${picture('moons', 'Dawn over a lake with red Yavash in the sky', { sizes: half })}<figcaption><b>Moons.</b> Elanthia's sky, moon phases, weather and seasons. Uses Lich's moonwatch script.</figcaption></figure>
<figure class="tall">${picture('doll', 'An elf with a wounded arm, seen from the front and back', { sizes: '320px' })}<figcaption><b>Injuries Doll.</b> Your wounds on a figure of your own race and looks.</figcaption></figure>
</div>
<p class="fine">Moons, Spell Monitor and the Injuries Doll are for DragonRealms.</p>
</section>

${row('looks', 'Make it look the way you want', `<p>Dock your panels neatly, or float every window wherever you like and lock the layout. There are 21 <a href="/guide/themes/">themes</a>, light and dark, and an editor for making your own.</p>
<p>High contrast, colour-blind palettes, large print and an epilepsy-safe mode work everywhere.</p>`, 'light', 'The same layout in the Parchment theme')}

${row('rules', 'Power without writing scripts', `<p><a href="/guide/automations/">Highlights, triggers, macros and aliases</a> are set up with forms, or typed: <code>/highlight add "goblin" red</code>. Type <code>/</code> to see every command.</p>
<p>Coming from Genie, Frostbite or Wrayth? The <a href="/guide/import/">import wizard</a> brings your highlights, macros and name lists with you.</p>`, 'automations', 'The highlight editor', true)}

<section class="cards" aria-label="More about Lichborne">
<div><h2>Better with Lich, fine without</h2><p>Lich adds scripts, variables and its own map. Without it, everything else still works. <a href="/guide/with-or-without-lich/">Compare the two</a></p></div>
<div><h2>AI that stays home</h2><p>Ask Sage how something works, or catch up on what you missed. It's off until you turn it on, can run entirely on your own computer, and never sends a command to the game. <a href="/ai-privacy/">What it reads</a></p></div>
<div><h2>Your setup is yours</h2><p>Layouts, rules and themes are plain files you can back up, move or copy to another character. <a href="/guide/settings-files/">Where they live</a></p></div>
</section>

<section class="get" aria-labelledby="download">
<h2 id="download">Download</h2>
${downloads('h3')}
<p>Install it once and it updates itself. Windows and macOS show a warning the first time; the <a href="/download/">install steps</a> cover it. Questions? Ask on <a href="${DISCORD}">Discord</a>.</p>
</section>
</main>
${foot}
</body>
</html>
`
}
