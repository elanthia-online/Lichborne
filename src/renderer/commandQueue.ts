// Command queue — hold commands typed during roundtime and send them when it
// ends (F147, v1.3.3; Qij, after Avalon). DESIGN §38.8.
//
// DR refuses a command sent during roundtime ("...wait N seconds."), so a
// player who pops in on a running script to tend or appraise has to watch the
// timer. With this on, a line typed in the command bar (or aimed at the
// character from the Overview bar or Quick Send) during roundtime is held, the
// whole line as one entry, and sent through the same path as typing once the
// roundtime is over.
//
// APP-WIDE setting, the command-history precedent (commandHistorySettings.ts):
// `SharedProfile.commandQueue` → `_shared.yaml`. OFF by default: Qij found
// Avalon's always-on version a pain. Each character keeps its OWN queue
// (GameWindow), emptied by a disconnect or reconnect.
//
// What is never held: slash commands and `#goto` (handled before this),
// Lich `;` lines (they never wait, like trigger commands), macros (Sekmeht:
// typed only), and anything typed with no roundtime running.
//
// Release follows the trigger queue's rules (useTriggerEngine, F120): the
// expiry is anchored on the server's clock, so it lands at or after the real
// end, never early, and no retry is needed. After one entry goes, the next
// waits for the prompt answering it (or SETTLE_CAP_MS), so it can't land in
// the roundtime the first one starts.

export const CMD_QUEUE_MAX = 5
const CMD_QUEUE_MAX_SAFE = 20

export interface CommandQueueSettings {
  /** Hold commands typed during roundtime. */
  enabled: boolean
  /** How many held lines a character may have waiting (1–5). */
  size: number
}

export const CMD_QUEUE_DEFAULTS: CommandQueueSettings = { enabled: false, size: 1 }

const KEY = 'lichborne.commandQueueSettings'
export const COMMAND_QUEUE_KEY = KEY

/** Same-window change notice: every open character re-reads its chip. */
export const COMMAND_QUEUE_CHANGED_EVENT = 'lichborne:command-queue-changed'

function coerce(raw: unknown): CommandQueueSettings {
  const r = (raw ?? {}) as Partial<CommandQueueSettings>
  const n = typeof r.size === 'number' && Number.isFinite(r.size) ? Math.round(r.size) : CMD_QUEUE_DEFAULTS.size
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : CMD_QUEUE_DEFAULTS.enabled,
    size: Math.max(1, Math.min(CMD_QUEUE_MAX_SAFE, n)),
  }
}

export function loadCommandQueueSettings(): CommandQueueSettings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? coerce(JSON.parse(raw)) : { ...CMD_QUEUE_DEFAULTS }
  } catch { return { ...CMD_QUEUE_DEFAULTS } }
}

export function saveCommandQueueSettings(s: CommandQueueSettings): void {
  try { localStorage.setItem(KEY, JSON.stringify(coerce(s))) }
  catch (e) { console.error('[cmd-queue] settings write failed:', e) }
  try { document.dispatchEvent(new CustomEvent(COMMAND_QUEUE_CHANGED_EVENT)) }
  catch { /* never throw from a notification */ }
}

/** The setting only if the player has made a choice; undefined otherwise, so
 *  buildSharedProfile never stores the default as if it were one (B544's rule:
 *  a stored default means a later change of default reaches nobody). */
export function storedCommandQueueSettings(): CommandQueueSettings | undefined {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? coerce(JSON.parse(raw)) : undefined
  } catch { return undefined }
}

/** For importSharedProfile: coerce whatever the YAML held. */
export function coerceCommandQueueSettings(raw: unknown): CommandQueueSettings {
  return coerce(raw)
}

// ── The queue (pure) ─────────────────────────────────────────────────────────

/** One held line. `since`/`seq` mark when it started waiting for a prompt;
 *  the first entry is already settled (seq -1): it was typed with a roundtime
 *  the game had already reported. */
export interface HeldCommand {
  text: string
  since: number
  seq: number
}

/** Esc, then Q within this long, clears the queue (a thanks to Qij). */
export const ESC_Q_MS = 1000

/** The wait after a release for the prompt that answers it. */
export const SETTLE_CAP_MS = 1000

/** Should a typed line be held rather than sent now? */
export function shouldHold(text: string, now: number, rtEnd: number, enabled: boolean): boolean {
  if (!enabled || now >= rtEnd) return false
  const t = text.trimStart()
  if (!t) return false
  // Lich commands never wait (the trigger queue's actionWaitsForRt rule).
  return !t.startsWith(';')
}

/** What to do about the head of the queue right now. */
export type ReleaseStep =
  | { kind: 'idle' }
  | { kind: 'wait'; ms: number }
  | { kind: 'release' }

export function nextRelease(queue: HeldCommand[], now: number, rtEnd: number, promptSeq: number): ReleaseStep {
  const head = queue[0]
  if (!head) return { kind: 'idle' }
  const settled = promptSeq > head.seq || now - head.since >= SETTLE_CAP_MS
  if (!settled) return { kind: 'wait', ms: head.since + SETTLE_CAP_MS - now }
  if (now < rtEnd) return { kind: 'wait', ms: rtEnd - now }
  return { kind: 'release' }
}

/** Text for the queue-full refusal, shared by the bar and the harness. */
/** The line under a held command's `>command` echo: which slot it took. */
export function queuedText(pos: number, size: number): string {
  return `Added to the queue (${pos} of ${size}); it will be sent when your roundtime ends. Esc then Q clears the queue.`
}

export function queueFullText(size: number, text: string): string {
  return `Already holding ${size === 1 ? 'a command' : `${size} commands`} until roundtime ends, so "${text}" wasn't sent. Esc then Q clears the queue.`
}
