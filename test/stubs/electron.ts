// A stand-in for the parts of Electron the tested main-process code uses
// (aliased as `electron` in vitest.config.mts). Add to it as tests need more.
//
// `safeStorage` imitates what was measured on real Electron 45.7.0 and
// 46.0.0-beta.8 (PR 24), including the trap secureStore.ts guards against: with
// no keyring on Linux, encryption still "works" and only the `v10` prefix tells.
// It is not encryption, and it can't show that real data survives an Electron
// upgrade; that needs a run in real Electron.
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

let userData = ''

export const app = {
  getPath: (_name: string) => userData,
}

type Handler = (event: unknown, ...args: never[]) => unknown
const handlers = new Map<string, Handler>()
const listeners = new Map<string, Handler>()

export const ipcMain = {
  handle: (channel: string, fn: Handler) => { handlers.set(channel, fn) },
  on: (channel: string, fn: Handler) => { listeners.set(channel, fn) },
}

/** Test controls. `reset()` before each test. */
export const fake = {
  prefix: 'v11',
  /** The player refused the Keychain prompt. */
  denied: false,
  shouldReEncrypt: false,
  /** How long each encryption takes, in order; 0 once used up. */
  encryptDelays: [] as number[],

  reset() {
    this.prefix = 'v11'; this.denied = false; this.shouldReEncrypt = false; this.encryptDelays = []
    handlers.clear(); listeners.clear()
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lichborne-test-'))
  },
  cleanup() { fs.rmSync(userData, { recursive: true, force: true }) },
  file: (name: string) => path.join(userData, name),

  /** What the renderer's ipcRenderer.invoke / send would do. */
  invoke: (channel: string, ...args: unknown[]) => Promise.resolve(handlers.get(channel)!({}, ...args as never[])),
  send: (channel: string, event: unknown, ...args: unknown[]) => listeners.get(channel)!(event, ...args as never[]),
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
let nonce = 0

export const safeStorage = {
  // True even when nothing protects the secret, as in real Electron.
  isAsyncEncryptionAvailable: async () => true,

  async encryptStringAsync(text: string): Promise<Buffer> {
    await wait(fake.encryptDelays.shift() ?? 0)
    if (fake.denied) throw new Error('denied')
    return Buffer.from(fake.prefix + JSON.stringify([nonce++, Buffer.from(text).toString('hex')]))
  },

  async decryptStringAsync(data: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }> {
    await wait(0)
    if (fake.denied) throw new Error('denied')
    const [, hex] = JSON.parse(data.toString().slice(3)) as [number, string]
    return { result: Buffer.from(hex, 'hex').toString(), shouldReEncrypt: fake.shouldReEncrypt }
  },
}
