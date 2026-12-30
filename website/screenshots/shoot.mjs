// shoot.mjs — takes every screenshot on the website from the real app.
//
//   npm run build && npm run site:shots
//
// Needs a display (on a server: xvfb-run -a -s "-screen 0 3000x2000x24" …), and
// ImageMagick for the .webp files. Pass names to redo only some:
//   npm run site:shots -- hero overview
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { launch, sleep } from './app.mjs'
import { startGames, CHARACTERS } from './demo-game.mjs'

const OUT = path.resolve(import.meta.dirname, '../public/img/shots')
mkdirSync(OUT, { recursive: true })
const only = process.argv.slice(2)
const want = (n) => !only.length || only.includes(n)

const tab = (id, label) => ({ id, type: id.startsWith('exp:') ? 'experience' : id, label })
const win = (id, kind, x, y, w, h, tabs) => ({
  id, kind, z: 1, showTitle: false, rect: { x, y, w, h },
  ...(tabs ? { tabs, activeId: tabs[0].id, title: tabs[0].label } : {}),
})
// The hero: a windowed layout, locked, so no drag handles show.
const heroLayout = [
  win('icon', 'icon', 0, 0, 1, 0.045),
  win('main', 'main', 0, 0.047, 0.5, 0.843),
  win('tableau', 'panel', 0.503, 0.047, 0.497, 0.45, [tab('exp:tableau', 'Living Tableau')]),
  win('moons', 'panel', 0.503, 0.5, 0.29, 0.39, [tab('exp:moons', 'Moons')]),
  win('exp', 'panel', 0.796, 0.5, 0.204, 0.39, [tab('exp', 'Experience'), tab('thoughts', 'Thoughts')]),
  win('vitals', 'vitals', 0, 0.893, 1, 0.045),
  win('command', 'command', 0, 0.94, 1, 0.058),
]
const settle = 1800

async function shot(app, name, selector) {
  const png = path.join(OUT, `${name}.png`)
  await app.shot(png, selector)
  const webp = (file, ...size) => execFileSync('convert', [png, ...size, '-quality', '84', '-define', 'webp:method=6', path.join(OUT, file)])
  webp(`${name}.webp`); webp(`${name}-small.webp`, '-resize', '50%')
  rmSync(png)
  console.log('  ' + name)
}
async function connect(app, game, name) {
  await app.run(`[...document.querySelectorAll('.launcher-card')].find(e=>e.offsetParent&&e.textContent.includes(${JSON.stringify(name)})).querySelector('.launcher-card-connect').click()`)
  await sleep(3200)
  await game.scene(name)
  await sleep(settle)
}
async function rules(app) {
  for (const c of ['/template add "Friends" #7fc97f tag="[F]"', '/contact add "Bramwick" Friends', '/contact add "Sellane" Friends',
    '/highlight add "jadice" #ffd75f', '/highlight add "stone fountain" #8fd3ff', '/clear']) await app.type(c)
}
/** Run one app from start to finish; a failure leaves a picture of what it saw. */
async function session(names, opts, fn) {
  if (!names.some(want)) return
  const game = await startGames(); const app = await launch(opts)
  try { await sleep(2500); await fn(app, game) }
  catch (e) {
    const at = path.join(tmpdir(), `shots-failed-${names[0]}.png`)
    await app.shot(at).catch(() => {})
    console.error(`FAILED (${names.join(', ')}): ${e.message}\n  what it looked like: ${at}`)
    process.exitCode = 1
  }
  finally { app.close(); game.stop(); await sleep(700) }
}

await session(['launcher', 'hero', 'light'], { state: { Ashwyn: { layoutMode: 'free', freeWindows: heroLayout, freeLayoutLocked: true } } }, async (app, game) => {
  if (want('launcher')) await shot(app, 'launcher')
  await connect(app, game, 'Ashwyn')
  await rules(app)
  await game.scene('Ashwyn'); await sleep(settle)
  if (want('hero')) await shot(app, 'hero')
  if (want('light')) { await app.type('/theme parchment'); await game.scene('Ashwyn'); await sleep(settle); await shot(app, 'light') }
})

const big = { settings: { fontSize: 14 } }
const xp = (id, w, h, hidden) => ({ experiences: [{ id, rect: { x: 0.02, y: 0.02, w, h }, z: 5, showTitle: false, open: true, ...(hidden ? { hidden } : {}) }] })

await session(['overview'], { state: { all: big } }, async (app, game) => {
  for (const n of Object.keys(CHARACTERS)) {
    await connect(app, game, n)
    if (n !== 'Fenrook') { await app.click('.character-tab-add'); await sleep(900) }
  }
  await app.type('/view overview'); await sleep(settle)
  for (const n of Object.keys(CHARACTERS)) await game.scene(n)
  await sleep(settle); await shot(app, 'overview')
})
// Each Experience on its own, cropped to its window.
const scene = (name, who, id, w, h, hidden) => session([name], { state: { [who]: { ...big, ...xp(id, w, h, hidden) } } }, async (app, game) => {
  await connect(app, game, who)
  if (name === 'tableau') { await rules(app); await game.scene(who); await sleep(700) }
  if (name === 'combat') { await game.scene(who); await sleep(1500) }
  // The window's drag strip lies over the scene's first line until you lock the layout.
  await app.run(`document.head.insertAdjacentHTML('beforeend','<style>.experience-layer :is(.fl-titlebar,.fl-grip){display:none!important}</style>')`)
  await shot(app, name, '.experience-layer .fl-window')
})
await scene('tableau', 'Ashwyn', 'tableau', 0.62, 0.62)
await scene('combat', 'Corvane', 'tableau', 0.62, 0.7, { battle: false, hands: false })
await scene('moons', 'Ashwyn', 'moons', 0.74, 0.62)
await scene('spells', 'Ashwyn', 'spellmonitor', 0.62, 0.22, { badges: false })
await scene('doll', 'Corvane', 'injurydoll', 0.4, 0.8, { tint: false })
await session(['automations', 'slash'], { state: { all: big } }, async (app, game) => {
  await connect(app, game, 'Ashwyn'); await rules(app)
  for (const c of ['/highlight add "caravan" #ff9f6b', '/highlight add "herbs" #a5e075', '/trigger add "fully rested" do "stand"', '/alias add "hh" "health;heal"', '/mute add "vendor begins folding"']) await app.type(c)
  await app.type('/clear'); await game.scene('Ashwyn'); await sleep(settle)
  await app.type('/high', false); await sleep(600); await shot(app, 'slash'); await app.type('/clear')
  await app.action('toggle-automations'); await sleep(900)
  await app.click('.hp-list-item', 'jadice'); await sleep(300)
  await shot(app, 'automations', '[role=dialog]')
})
await session(['map'], { state: { all: big } }, async (app, game) => {
  await connect(app, game, 'Ashwyn')
  await app.action('toggle-maps'); await sleep(1500)
  await app.click('button', 'Download maps')
  for (let i = 0; i < 90 && await app.run(`[...document.querySelectorAll('button')].some(b=>/Downloading/.test(b.textContent))||!!document.querySelector('.map-btn--primary')`); i++) await sleep(1000)
  await game.scene('Ashwyn'); await sleep(6000); await shot(app, 'map', '[role=dialog]')
})
process.exit()
