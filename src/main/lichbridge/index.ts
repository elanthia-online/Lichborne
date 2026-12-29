// LichBridge — per-session script-list tracking over the shared Lich socket.
//
// One instance per Session, created in main.ts with that session's
// `connection.send`, and the ONLY filter that sits between the connection's
// raw line events and StormFrontParser.parse: main's line handler calls
// interceptLine() first, and a `false` return skips the parser entirely.
//
// What it owns: the CommandInjector (the `;listall` / `;pause` / `;unpause` /
// `;kill` / `;start` sends, routed to it by main's `lich:*` IPC handlers), and
// the `--- Lich: …` response intercept — a recognised script list ALWAYS
// refreshes the Lich Scripts panel (`lich:scripts-update` to the owner window,
// keyed by sessionId) but is HIDDEN from the game window only when it answers
// our own auto-poll. The 4s `expectAutoListUntil` window is what tells the two
// apart, so: issue the auto-poll through LichBridge.pollScriptList(), never
// through `injector.pollScriptList()` directly, or a player's typed `;list`
// output disappears. The renderer's useLichBridge hook drives that poll on a
// 5s interval, gated on a Lich Scripts panel actually being open.
//
// THE FEED (v1.1.3, Lich 5.24.0+): when ConnectionManager declared
// `script_list`, Lich pushes `<lichScripts v="1" … list="…"/>` on a line of its
// own whenever the list changes. The first one switches this bridge to the
// feed for the rest of the connection: payloads go out with `source: 'feed'`,
// pollScriptList() re-sends the cached list instead of injecting, and `;listall`
// replies stop feeding the panel (they include hidden scripts; the feed, like
// `;list`, leaves them out — Sekmeht's call). resetFeed() on a re-attach.
//
// THE DRINFOMON READ (v2.0.0, infomon.ts): queryInfomon() sends one fixed quiet
// exec and resolves with what Lich's DRStats / DRSkill / DRSpells / DRRoom /
// DRBanking hold. Its reply is a marked line of its own (`LBQ <nonce> …`), and
// EVERY line of that shape is hidden, answered or not: a reply that arrives
// after its timeout is still ours, and is several thousand characters of base64.
// Sent only when asked (Sage, for a question that needs it); never on a timer,
// because a script's upstream hook sees what we inject as typed (pitfall #76).
//
// SCRIPT_LIST_RE is pinned to Lich core's exact `;listall` format — keep it
// narrow; every other `--- Lich:` message must pass through untouched.
import type { BrowserWindow } from 'electron'
import { CommandInjector, DEFAULT_LICH_CHAR } from './commandInjector'
import { infomonRuby, INFOMON_LINE_RE, decodeInfomon } from './infomon'
import type { InfomonData, LichScriptsUpdatePayload, SessionId } from '../../shared/types'

// How long a DRInfomon read may take. Lich answers in a few milliseconds; the
// bank balances are a database read, which can wait on another session.
const INFOMON_TIMEOUT_MS = 4000

// Matches ONLY the `;listall` response format from Lich core (global_defs.rb:2286).
// Accepts "no active scripts" OR a comma-separated list of script names with optional
// " (paused)" suffixes.  Free-form Lich messages ("no scripts to kill", etc.) do NOT
// match and are intentionally left to pass through to the main game window.
//
// A script name is "any run of non-space, non-comma, non-paren characters" — NOT
// just [a-zA-Z0-9_-]. v0.11.0: the old strict class meant ONE script whose name
// contained any other character (e.g. a dot) made the WHOLE line fail to match,
// so the panel silently stopped updating and a running script (per `;listall`)
// never appeared (Sekmeht). Widened so one odd name can't blank the list. The
// no-space/no-comma rule still excludes Lich's space-containing free-form
// messages; parens are reserved for the " (paused)" suffix.
const NAME = String.raw`[^\s,()]+(?:\s+\(paused\))?`
const SCRIPT_LIST_RE = new RegExp(String.raw`^--- Lich: (?:no active scripts|(${NAME}(?:,\s*${NAME})*))\s*[\r\n]*$`)

// One LichBridge instance per active session. Each owns a CommandInjector
// bound to that session's ConnectionManager.send so ;listall / ;pause / ;kill
// reach the correct character's Lich process. The SessionStore creates these;
// IPC handler registration is owned by the main process and routes by sessionId.
export class LichBridge {
  readonly injector: CommandInjector

  // Timestamp until which a script-list response is treated as ours (an
  // auto-poll to refresh the Lich Scripts panel) and consumed silently.
  // Armed by `pollScriptList()`; a matching line arriving while disarmed
  // is a player-typed `;list` / `;listall` and is let through so the
  // player sees the normal output. 4s is a generous round-trip window;
  // it expires so a lost response can't silently eat a later manual list.
  private expectAutoListUntil = 0

  // The script-list feed (v1.1.3, Lich 5.24.0+): set once Lich has sent a
  // `<lichScripts>` tag on this connection, with the list it carried. While
  // set, nothing injects `;listall` and the feed is the panel's ONLY source.
  private feedEntries: Array<{ name: string; paused: boolean }> | null = null

  // The DRInfomon read in flight, if any. One at a time: a second caller
  // shares the first one's answer.
  private infomon: { nonce: string; promise: Promise<InfomonData | null>; settle: (d: InfomonData | null) => void } | null = null

  constructor(send: (cmd: string) => void) {
    this.injector = new CommandInjector(send)
  }

  /**
   * Reads DRInfomon's memory through one quiet exec. Null when Lich doesn't
   * answer in time or answers with an error (no DRInfomon: GemStone, or Lich
   * still starting). Never rejects.
   */
  queryInfomon(): Promise<InfomonData | null> {
    if (this.infomon) return this.infomon.promise
    const nonce = Array.from({ length: 12 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
    let settle!: (d: InfomonData | null) => void
    const promise = new Promise<InfomonData | null>(resolve => { settle = resolve })
    const timer = setTimeout(() => finish(null), INFOMON_TIMEOUT_MS)
    const finish = (d: InfomonData | null) => {
      clearTimeout(timer)
      if (this.infomon?.nonce === nonce) this.infomon = null
      settle(d)
    }
    this.infomon = { nonce, promise, settle: finish }
    try { this.injector.quietExec(infomonRuby(nonce)) } catch { finish(null) }
    return promise
  }

  // A re-attach reuses the Session (and this bridge) for a new connection,
  // which may reach a Lich without the feed. Forget it until a tag arrives.
  resetFeed(): void {
    this.feedEntries = null
    this.injector.setLichChar(DEFAULT_LICH_CHAR)
  }

  // Auto-poll entry point — arms the silent-consume window, then issues
  // `;listall`. Used by the 5s panel refresh. Player-typed list commands
  // do NOT go through here, so their responses stay visible.
  //
  // With the feed live it injects NOTHING and re-sends the last list instead:
  // a window that mounted after Lich sent it (every login — the tag answers
  // the declaration, before the game window exists) pulls it this way.
  pollScriptList(sessionId: SessionId, win: BrowserWindow | null): void {
    if (this.feedEntries) {
      this.push(sessionId, win, this.feedEntries, 'feed')
      return
    }
    this.expectAutoListUntil = Date.now() + 4000
    this.injector.pollScriptList()
  }

  private push(sessionId: SessionId, win: BrowserWindow | null,
               entries: Array<{ name: string; paused: boolean }>, source: 'feed' | 'poll'): void {
    const payload: LichScriptsUpdatePayload = { sessionId, entries, source }
    win?.webContents.send('lich:scripts-update', payload)
  }

  // Returns false when the line was consumed and should be skipped by the parser.
  // Returns true when the line should proceed through normal parsing.
  interceptLine(line: string, sessionId: SessionId, win: BrowserWindow | null): boolean {
    // A DRInfomon reply. The cheap test first: this runs on every game line.
    if (line.charCodeAt(0) === 76 /* L */ && line.startsWith('LBQ ')) {
      const m = INFOMON_LINE_RE.exec(line)
      if (m) {
        if (this.infomon?.nonce === m[1]) this.infomon.settle(decodeInfomon(m[3], m[2] === '!'))
        return false
      }
    }
    if (line.includes('<lichScripts')) {
      const entries = parseScriptListTag(line)
      if (entries) {
        this.feedEntries = entries
        // The tag carries Lich's command character; the panel's buttons use it.
        this.injector.setLichChar(parseScriptListChar(line) ?? DEFAULT_LICH_CHAR)
        this.push(sessionId, win, entries, 'feed')
      }
      // Lich writes the tag on a line of its own (puts_main_stream, deferred
      // while a game stream is open). Consume that line; anything else on it
      // goes on to the parser, which drops the unknown tag.
      return !/^\s*<lichScripts\b[^>]*\/?>\s*$/.test(line)
    }

    if (!line.startsWith('--- Lich: ')) return true

    const m = SCRIPT_LIST_RE.exec(line)
    if (!m) return true  // unrecognised format — let it through

    const ours = Date.now() < this.expectAutoListUntil
    if (ours) this.expectAutoListUntil = 0  // disarm — one poll, one consumed response
    // With the feed live, a `;listall` reply is not a panel source: it
    // includes hidden scripts the feed leaves out, so mixing the two would
    // flicker them in and out. Still hide our own late reply (a poll sent
    // just before the first tag arrived); a typed one shows as usual.
    if (this.feedEntries) return !ours

    // m[1] is undefined when "no active scripts" matched (it's in the non-capturing branch)
    const body = (m[1] ?? '').trim()
    const entries: Array<{ name: string; paused: boolean }> = []

    if (body) {
      for (const part of body.split(',')) {
        const trimmed = part.trim()
        if (!trimmed) continue
        const paused = trimmed.endsWith('(paused)')
        const name   = paused ? trimmed.slice(0, -8).trim() : trimmed
        if (name) entries.push({ name, paused })
      }
    }

    // Always refresh the panel — a player-typed `;list` is just as good
    // a source of truth as our auto-poll.
    this.push(sessionId, win, entries, 'poll')

    // Consume (hide) the line ONLY if this response is from our own
    // auto-poll. A response arriving with the window disarmed is a
    // player-typed list command — let it through so they see output.
    return !ours
  }
}

// The command character a `<lichScripts>` tag carries (`char`, percent-encoded),
// or null when it is missing, undecodable, empty or contains whitespace (a
// command built on it would not reach Lich). Exported for the harness.
export function parseScriptListChar(line: string): string | null {
  const tag = /<lichScripts\b([^>]*)>/.exec(line)
  if (!tag) return null
  const m = /\bchar\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(tag[1])
  if (!m) return null
  let c: string
  try { c = decodeURIComponent(m[1] ?? m[2] ?? '') } catch { return null }
  return c && !/\s/.test(c) ? c : null
}

// `<lichScripts v="1" char="%3B" list="bigshot:0,go2:1"/>` → entries, or null
// for a tag we don't understand (another version, or no `list`), which leaves
// the panel on the `;listall` poll. Names are percent-encoded (`,` and `:`
// included), so splitting on the raw separators is safe. Exported for the
// harness.
export function parseScriptListTag(line: string): Array<{ name: string; paused: boolean }> | null {
  const tag = /<lichScripts\b([^>]*)>/.exec(line)
  if (!tag) return null
  const attrs = new Map<string, string>()
  for (const a of tag[1].matchAll(/([A-Za-z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs.set(a[1], a[2] ?? a[3] ?? '')
  }
  if (attrs.get('v') !== '1' || !attrs.has('list')) return null
  const list = attrs.get('list')!
  const entries: Array<{ name: string; paused: boolean }> = []
  if (!list) return entries
  for (const part of list.split(',')) {
    const colon = part.lastIndexOf(':')
    if (colon <= 0) continue
    let name: string
    try { name = decodeURIComponent(part.slice(0, colon)) } catch { continue }
    if (name) entries.push({ name, paused: part.slice(colon + 1) === '1' })
  }
  return entries
}
