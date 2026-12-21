// Deletes that retry — every file or folder the main process removes goes
// through here (B686).
//
// On Sekmeht's PC (Windows 11 26H2, build 26300, Malwarebytes active,
// 2026-12-18) 20–33% of ordinary deletes failed with "The handle is invalid"
// (Node: EBADF; fs.rmSync: an empty code), from Electron, from plain Node and
// from PowerShell alike, while writes, reads and renames never failed. The
// cause is outside Lichborne (the antivirus's file filter, or the Windows
// build; not settled), and a retry a moment later succeeds. So a delete here
// tries up to MAX times with short waits on the codes such a hiccup produces,
// treats "already gone" as done, and throws anything else at once.
//
// No electron import, so a plain-node harness can drive it.

import * as fs from 'fs'
import * as fsp from 'fs/promises'
import * as path from 'path'

const MAX = 10
// The async versions still delete with the SYNC calls (a delete is quick) and
// only wait asynchronously: measured in Electron's main process, the async
// fs.promises.unlink/rm failed more often (up to ~20%) and its failures
// persisted across retries, where a sync retry nearly always went through.
/** Codes a momentary hiccup produces. '' is fs.rmSync's code for "The handle
 *  is invalid" (Node 24's native rm reports no errno name). EPERM/EACCES/EBUSY
 *  are Windows' usual "something has it open for a moment"; on Linux and macOS
 *  they mean a real permission problem, which is reported after the retries. */
const TRANSIENT = new Set(['EBADF', 'EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY', 'UNKNOWN', ''])

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException)?.code ?? ''

/** Block the thread for `ms` (sync callers only, and only after a failure). */
function pauseSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}
const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** Delete a file. Missing is fine. */
export function unlinkSyncRetrying(p: string): void {
  for (let i = 0; ; i++) {
    try { fs.unlinkSync(p); return } catch (e) {
      const code = codeOf(e)
      if (code === 'ENOENT') return
      if (i >= MAX - 1 || !TRANSIENT.has(code)) throw e
      pauseSync(10 * (i + 1))
    }
  }
}

/** fs.rmSync with force (missing is fine), retried. */
export function rmSyncRetrying(p: string, opts: { recursive?: boolean } = {}): void {
  for (let i = 0; ; i++) {
    try { fs.rmSync(p, { force: true, recursive: !!opts.recursive }); return } catch (e) {
      if (i >= MAX - 1 || !TRANSIENT.has(codeOf(e))) throw e
      pauseSync(10 * (i + 1))
    }
  }
}

/** Delete a file, waiting between tries without blocking. Missing is fine. */
export async function unlinkRetrying(p: string): Promise<void> {
  for (let i = 0; ; i++) {
    try { fs.unlinkSync(p); return } catch (e) {
      const code = codeOf(e)
      if (code === 'ENOENT') return
      if (i >= MAX - 1 || !TRANSIENT.has(code)) throw e
      await pause(20 * (i + 1))
    }
  }
}

/** Remove a file or folder (recursively) without blocking. Missing is fine.
 *  Walks the folder itself so every file gets its own retries: fs.rm's
 *  recursive removal starts over on any failure, and with a few percent of
 *  deletes failing, a folder of a few hundred files almost never finished in
 *  eight tries (measured, 2026-12-18). A symlink is removed, never followed. */
export async function rmRetrying(p: string): Promise<void> {
  let st: fs.Stats
  try { st = await fsp.lstat(p) } catch (e) { if (codeOf(e) === 'ENOENT') return; throw e }
  if (!st.isDirectory()) return unlinkRetrying(p)
  for (const name of await fsp.readdir(p)) await rmRetrying(path.join(p, name))
  for (let i = 0; ; i++) {
    try { fs.rmdirSync(p); return } catch (e) {
      const code = codeOf(e)
      if (code === 'ENOENT') return
      if (i >= MAX - 1 || !TRANSIENT.has(code)) throw e
      await pause(20 * (i + 1))
    }
  }
}
