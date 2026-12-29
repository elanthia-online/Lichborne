// secureStore — a small JSON key→secret file in userData, encrypted at rest via
// Electron's async safeStorage (F138, DESIGN §18.8). passwords.ts and
// ai/aiKeys.ts are the two stores built on it.
//
// Values are encrypted then base64'd. When the system can't protect a secret,
// save() writes nothing and load() returns null: plaintext is never written to
// disk. No method here rejects because of encryption; "no value" is a normal
// answer every caller handles.
//
// The sync safeStorage calls this replaced (removed in Electron 46) wrote the
// same format, so values saved by older versions still load.
import { app, safeStorage } from 'electron'
import * as path from 'path'
import * as fs from 'fs'
import { writeFileAtomic, readJsonStore } from './atomicWrite'

/**
 * Encrypts `text`, or throws when the result wouldn't be protected.
 *
 * Don't replace the prefix check with isAsyncEncryptionAvailable(): that
 * resolves true once the encryptor has loaded, keyring or not. On Linux with no
 * keyring, encryptStringAsync then SUCCEEDS using Chromium's hardcoded key,
 * which anyone can decrypt. Such a value starts with "v10"; a keyring's doesn't.
 * getSelectedStorageBackend() is no substitute: it names the backend picked for
 * the desktop, even when nothing answers there. (On Windows and macOS "v10" is
 * the normal, protected format.)
 */
async function encrypt(text: string): Promise<string> {
  const data = await safeStorage.encryptStringAsync(text)
  if (process.platform === 'linux' && data.subarray(0, 3).toString('latin1') === 'v10') {
    throw new Error('no keyring service (GNOME Keyring or KWallet) to protect it')
  }
  return data.toString('base64')
}

/** Whether a secret saved now would really be protected. */
export async function secureStorageAvailable(): Promise<boolean> {
  try { await encrypt('probe'); return true } catch { return false }
}

export interface SecureStore {
  save(key: string, secret: string): Promise<void>
  load(key: string): Promise<string | null>
  remove(key: string): Promise<void>
  /** Which keys have a stored value. Decrypts nothing. */
  keys(): string[]
}

/** `label` names the secret in log lines ("password", "AI key"). */
export function createSecureStore(fileName: string, label: string): SecureStore {
  const filePath = () => path.join(app.getPath('userData'), fileName)

  // v0.20.4: a file that exists but won't parse used to read as an EMPTY store,
  // and the next save then wrote back only the one entry being saved, silently
  // deleting every other one. readJsonStore moves a damaged file aside first
  // (Principle #3), and returns null when the file can't be read RIGHT NOW (a
  // lock), in which case nothing may be written. Reads treat null as empty.
  const readStore = () => readJsonStore(filePath())

  function writeStore(store: Record<string, string>) {
    const p = filePath()
    // Owner-only (B366d, hardening — the values are already encrypted). `mode`
    // applies only when the file is CREATED, so an existing file is chmod'ed
    // too; Windows keeps its ACL-based defaults.
    // Crash-safe (v0.20.4): a power loss mid-write can no longer leave a
    // truncated file that reads as empty.
    writeFileAtomic(p, JSON.stringify(store), { mode: 0o600 })
    if (process.platform !== 'win32') { try { fs.chmodSync(p, 0o600) } catch { /* best effort */ } }
  }

  // One operation at a time, in the order asked. Encrypting takes a moment (a
  // keyring may even be waiting for the player to unlock it), so without this a
  // delete could finish before an earlier save and the save would bring the
  // secret back, or a re-save below could overwrite a newer one.
  let queue: Promise<unknown> = Promise.resolve()
  function inOrder<T>(op: () => Promise<T>): Promise<T> {
    const run = queue.then(op)
    queue = run.catch(() => undefined)
    return run
  }

  async function put(key: string, secret: string): Promise<void> {
    let encrypted: string
    // B595: a Keychain prompt the player denied throws here. Connecting must
    // still work, so the secret just isn't saved.
    try { encrypted = await encrypt(secret) }
    catch (err) { console.error(`[persist] ${label} not saved:`, err); return }
    // Read AFTER encrypting, so the write below can't put back a stale copy.
    const store = readStore()
    if (!store) { console.error('[persist] not saving: the store file can\'t be read right now'); return }
    store[key] = encrypted
    writeStore(store)
  }

  return {
    save: (key, secret) => inOrder(() => put(key, secret)),

    load: (key) => inOrder(async () => {
      const encrypted = (readStore() ?? {})[key]
      if (!encrypted) return null
      let secret: string, shouldReEncrypt: boolean
      try {
        ({ result: secret, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64')))
      } catch (err) { console.error(`[persist] ${label} not readable:`, err); return null }
      // The system changed its key: save again under the new one. The value in
      // hand is good either way, so a failure here must not lose it.
      if (shouldReEncrypt) {
        try { await put(key, secret) } catch (err) { console.error(`[persist] ${label} not re-saved:`, err) }
      }
      return secret
    }),

    remove: (key) => inOrder(async () => {
      const store = readStore()
      if (!store) { console.error('[persist] not deleting: the store file can\'t be read right now'); return }
      if (!(key in store)) return
      delete store[key]
      writeStore(store)
    }),

    keys: () => Object.entries(readStore() ?? {}).filter(([, v]) => !!v).map(([k]) => k),
  }
}
