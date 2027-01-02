// app.mjs — runs the built app for the screenshots and drives it over CDP.
// No extra dependency: Electron's own debugging port and Node's WebSocket.
import { spawn } from 'node:child_process'
import { copyFileSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import * as yaml from 'js-yaml'
import { CHARACTERS } from './demo-game.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const PORT = 19333
export const sleep = (ms) => new Promise(r => setTimeout(r, ms))

export async function launch({ width = 1440, height = 900, scale = 2, state = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'lichborne-shots-'))
  // An unpackaged build keeps its profiles beside package.json. Run it from an
  // empty app folder, so a developer's own characters are never in a screenshot.
  const appDir = path.join(dir, 'app')
  mkdirSync(path.join(appDir, 'profiles'), { recursive: true })
  copyFileSync(path.join(root, 'package.json'), path.join(appDir, 'package.json'))
  for (const d of ['dist', 'node_modules', 'build']) symlinkSync(path.join(root, d), path.join(appDir, d), 'junction')
  for (const [name, c] of Object.entries(CHARACTERS)) {
    writeFileSync(path.join(appDir, 'profiles', `${name}@DR.yaml`), yaml.dump({
      profileVersion: 2, account: `DEMO${c.port - 18700}`, character: name, game: 'DR', useLich: true, theme: 'classic',
      favorite: true, guild: c.guild, circle: c.circle, attach: { host: '127.0.0.1', port: c.port }, state: { ...state.all, ...state[name] },
    }))
  }
  writeFileSync(path.join(dir, 'window-state.json'), JSON.stringify({ main: { x: 0, y: 0, width, height, maximized: false } }))
  const electron = createRequire(import.meta.url)('electron')
  const proc = spawn(electron, [appDir, `--user-data-dir=${dir}`, `--remote-debugging-port=${PORT}`, `--force-device-scale-factor=${scale}`, '--no-sandbox'],
    { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, LICHBORNE_DEVTOOLS: '0' } })
  let log = ''; proc.stdout.on('data', d => { log += d }); proc.stderr.on('data', d => { log += d })
  let target
  for (let i = 0; i < 80 && !target; i++) {
    await sleep(250)
    try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page' && !t.url.startsWith('devtools:')) } catch { /* starting */ }
  }
  if (!target) { proc.kill(); throw new Error('Lichborne did not start:\n' + log) }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r, { once: true }))
  let id = 0; const waiting = new Map()
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); waiting.delete(d.id) })
  const cdp = (method, params = {}) => new Promise((res, rej) => {
    waiting.set(++id, d => d.error ? rej(new Error(`${method}: ${d.error.message}`)) : res(d.result))
    ws.send(JSON.stringify({ id, method, params }))
  })
  const run = async (expr) => {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
  return {
    dir, run, cdp, log: () => log,
    action: (a) => run(`document.dispatchEvent(new CustomEvent('lichborne:session-action',{detail:{action:${JSON.stringify(a)}}}))`),
    async type(text, enter = true) {
      await run(`(()=>{const i=[...document.querySelectorAll('.command-input')].find(e=>e.offsetParent);i.focus();i.select()})()`)
      await cdp('Input.insertText', { text })
      if (enter) for (const type of ['rawKeyDown', 'char', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'char' ? '\r' : undefined })
      await sleep(150)
    },
    async click(selector, text) {
      const p = await run(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.offsetParent&&(${JSON.stringify(text ?? '')}===''||e.textContent.includes(${JSON.stringify(text ?? '')})));if(!e)return null;e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`)
      if (!p) throw new Error(`nothing to click: ${selector} ${text ?? ''}`)
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
      await sleep(250)
    },
    async shot(file, selector) {
      const clip = selector ? await run(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.offsetParent);const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,scale:1}})()`) : undefined
      const { data } = await cdp('Page.captureScreenshot', { format: 'png', clip })
      writeFileSync(file, Buffer.from(data, 'base64'))
    },
    close() { ws.close(); proc.kill('SIGKILL') },
  }
}
