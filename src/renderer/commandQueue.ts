// Command queue — a typed command the game refuses for roundtime is held and
// sent when the roundtime ends (F147, v1.3.3; Qij, after Avalon; reworked in
// v2.0.0, B698). DESIGN §38.8.
//
// DR answers a command it won't take during roundtime with "...wait N
// seconds." Plenty of commands are taken during roundtime (EXP, LOOK, HEALTH,
// talking), and nothing lists which, so the game's own refusal is the signal:
// with the queue on, a typed command is SENT as usual and watched; if its
// first reply is that refusal, it is held and sent again once the roundtime
// is over. A command the game accepts is never held. (v1.3.3 held every line
// typed during roundtime without asking the game, so EXP waited for nothing.)
//
// Whose refusal is it? Scripts get refused too (99 of the 137 refusals in
// Sekmeht's captures answered no typed command). A refusal is ours only when
// it comes before any prompt after our send: every one that answered a typed
// command arrived 72-201 ms after it, with no prompt between. So a prompt
// retires the oldest watched command, and a refusal takes the oldest one still
// waiting. Noise from other activity can only retire a watch early, which
// means the command isn't held (what happens with the queue off).
//
// APP-WIDE setting, the command-history precedent (commandHistorySettings.ts):
// `SharedProfile.commandQueue` → `_shared.yaml`. OFF by default: Qij found
// Avalon's always-on version a pain. Each character keeps its OWN queue
// (GameWindow), emptied by a disconnect or reconnect.
//
// What is never watched: slash commands and `#goto` (they never reach the
// game), Lich `;` lines, macros and trigger commands (Sekmeht: typed only).
//
// Release follows the trigger queue's rules (useTriggerEngine, F120): a held
// command waits for the prompt after its refusal, then for the roundtime to
// end, and the next one waits for the prompt answering it. A released command
// is watched again, so one that loses a race with a script's command and is
// refused goes back to the front of the queue (up to MAX_TRIES sends).

export const CMD_QUEUE_MAX = 5
const CMD_QUEUE_MAX_SAFE = 20

export interface CommandQueueSettings {
  /** Hold a typed command the game refuses for roundtime, and send it after. */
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

/** One held command, exactly as it was sent. `since`/`seq` mark when it
 *  started waiting for a prompt. `group` is the typed line it came from: the
 *  queue's size counts lines, so `n;n;e` refused three times takes one slot.
 *  `after` is the earliest send time the refusal itself gave ("wait N"). */
export interface HeldCommand {
  text: string
  since: number
  seq: number
  group: number
  tries: number
  after: number
}

/** A command just sent, waiting to see whether its first reply is a refusal. */
export interface SentWatch {
  text: string
  at: number
  group: number
  /** How many times it has been sent before this one. */
  tries: number
  /** Its refusal has been read; it stays until its prompt retires it. */
  refused: boolean
}

/** Esc, then Q within this long, clears the queue (a thanks to Qij). */
export const ESC_Q_MS = 1000

/** The wait after a release for the prompt that answers it. */
export const SETTLE_CAP_MS = 1000

/** A watch with no prompt after this long is dropped. A refusal has always
 *  come within about 200 ms; the cap only bounds how long a command whose
 *  reply had no prompt of its own could be mistaken for a script's refusal. */
export const WATCH_CAP_MS = 2000

/** Sends of one command before the queue gives up on it. */
export const MAX_TRIES = 5

/** Is this sent command one to watch for a refusal? */
export function shouldWatch(text: string, enabled: boolean): boolean {
  if (!enabled) return false
  const t = text.trimStart()
  // Lich commands never reach the game's roundtime check.
  return t.length > 0 && !t.startsWith(';')
}

/** "...wait 2 seconds." → 2; anything else → null. The whole line, as the
 *  parser hands it over (a refusal cut into another line arrives alone). */
export function refusalSeconds(line: string): number | null {
  const m = /^\.\.\.wait (\d+) seconds?\.$/.exec(line.trim())
  return m ? Number(m[1]) : null
}

function prune(watches: SentWatch[], now: number): void {
  while (watches.length > 0 && now - watches[0].at > WATCH_CAP_MS) watches.shift()
}

/** Remember a command that was just sent. */
export function watchSent(watches: SentWatch[], text: string, now: number, group: number, tries = 0): void {
  prune(watches, now)
  watches.push({ text, at: now, group, tries, refused: false })
}

/** A prompt ends one reply: the oldest watched command has been answered. */
export function notePrompt(watches: SentWatch[], now: number): void {
  prune(watches, now)
  watches.shift()
}

/** A refusal arrived: the oldest watched command not yet refused is the one
 *  it answers. Null when nothing of ours is waiting (a script's refusal). */
export function noteRefusal(watches: SentWatch[], now: number): SentWatch | null {
  prune(watches, now)
  const w = watches.find(x => !x.refused)
  if (!w) return null
  w.refused = true
  return w
}

/** How many typed lines the queue is holding (its size counts lines). */
export function heldLines(queue: HeldCommand[]): number {
  return new Set(queue.map(h => h.group)).size
}

/** Room for a command of this line? A line already holding a slot keeps it. */
export function canHold(queue: HeldCommand[], group: number, size: number): boolean {
  return queue.some(h => h.group === group) || heldLines(queue) < size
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
  const end = Math.max(rtEnd, head.after)
  if (now < end) return { kind: 'wait', ms: end - now }
  return { kind: 'release' }
}

/** The line under a refusal: the command was held, and which slot it took. */
export function queuedText(text: string, pos: number, size: number): string {
  return `Queued "${text}" (${pos} of ${size}); it will be sent when your roundtime ends. Esc then Q clears the queue.`
}

/** The queue had no room for a refused command. */
export function queueFullText(size: number, text: string): string {
  return `The queue is full (${size === 1 ? 'one line' : `${size} lines`} held), so "${text}" wasn't queued. Esc then Q clears the queue.`
}

/** A command refused on every send. */
export function gaveUpText(text: string): string {
  return `"${text}" was refused ${MAX_TRIES} times in a row, so it was dropped from the queue.`
}
