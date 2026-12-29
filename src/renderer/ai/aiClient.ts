// Renderer AI client (DESIGN §10) — the ONE renderer entry point for a streamed
// model call: `aiChatStream(opts, handlers)` → `window.api.aiChat` → main's
// capability-routed adapter, with deltas / done / error pushed back over three
// per-request IPC channels.
//
// Owns: the `requestId` that scopes every listener (concurrent calls never
// cross), the session token-usage accumulator behind the Settings cost meter,
// and the default model (the user's configured text model from `loadAIConfig`).
// Invariants: the API key NEVER reaches this process — only prompts go out and
// text + usage come back; `abort()` tears the listeners down BEFORE the cancel
// lands, so a cancelled request can never fire `onDone`/`onError` afterwards.
//
// v2.0.0: it also decides WHICH backend a call uses (currentAIBackend): Ollama
// on this computer or the player's Claude key, from the config plus whether a
// Claude key is saved. That key flag lives in main, so it is cached here and
// refreshed at load and on `lichborne:ai-key-changed`.
//
// THE LOCAL MODEL IN MEMORY (v2.0.0): with "Keep the model loaded" on,
// warmLocalModel() asks main to load the model ahead of a question; in either
// case this module tells main to unload it when the config stops wanting it
// (AI off, another model or provider): see "Keeping the local model ready".
import { loadAIConfig, aiBackend, AI_CONFIG_EVENT, type AIBackend } from '../aiConfig'
import type { AIChatMessage, AIUsage, AILocalStatus, OllamaWarmResult } from '../../shared/types'

// ── Temperature (Ollama only) ─────────────────────────────────────────────────
// A model's own default is tuned for chat (Gemma's is 1, Qwen3's 0.6), which
// makes an answer read off reference text vary from one asking to the next.
// Measured on the Gemma 12B (2026-12-25, tmp-sage/tempask.ts, 10 Sage
// questions × 4 askings): correctness was the same at the default, 0.2 and 0,
// and the number of different answers per question fell from 3.2 to 1.4 to 1.0.
// 0.2 is used for Sage and for Catch Me Up's part notes (which invented one
// number in nine runs at the default and none at 0.2).
// The Catch Me Up RECAP deliberately sends none: at 0.5 and 0.2 it was no more
// accurate, and a chosen voice came through weaker (tmp-ollama/recaptemp.ts).
export const AI_TEMP_FACTUAL = 0.2

// ── Which backend (v2.0.0) ────────────────────────────────────────────────────
let claudeKeyPresent = false
function refreshClaudeKey(): void {
  // The key flag decides which provider an unset choice means, so the local
  // model wanted in memory can change with it.
  window.api.aiKeyStatus().then(s => { claudeKeyPresent = s.text; syncLocalModel() }).catch(() => {})
}
// Guarded so a Node harness that bundles this module doesn't need window.api.
if (typeof window !== 'undefined' && window.api) {
  refreshClaudeKey()
  document.addEventListener('lichborne:ai-key-changed', refreshClaudeKey)
  // Every config save in this window (Settings, /ai on, /ai off).
  document.addEventListener(AI_CONFIG_EVENT, () => syncLocalModel())
  // That event stays in the window that saved or deleted the key. Another
  // window (a decoupled character) asks again when it is next brought forward,
  // because the flag now also decides WHICH provider an unset choice means.
  window.addEventListener('focus', refreshClaudeKey)
}

/** Whether a Claude key is saved, as last heard from main (Settings' first paint). */
export function claudeKeyCached(): boolean {
  return claudeKeyPresent
}

/** The backend an AI call would use right now, read fresh from the config. */
export function currentAIBackend(): AIBackend {
  return aiBackend(loadAIConfig(), claudeKeyPresent)
}

// Renderer-side AI client (DESIGN §10). Wraps the fire-and-stream IPC surface in
// a small callback interface and accumulates per-session token usage for the
// Settings cost meter. The API key lives in main's safeStorage and never reaches
// here — this module only sends prompts and receives streamed text + usage.

// ── Session usage accumulator (drives the Settings "usage this session" meter) ──
// `localRequests` = how many of the requests ran on this computer (Ollama):
// those cost nothing, and the meter says so per request, not from whichever
// provider happens to be selected when Settings is opened.
const sessionUsage = { inputTokens: 0, outputTokens: 0, requests: 0, localRequests: 0 }

export function aiSessionUsage(): { inputTokens: number; outputTokens: number; requests: number; localRequests: number } {
  return { ...sessionUsage }
}

let reqCounter = 0
function nextRequestId(): string {
  return `airq_${Date.now().toString(36)}_${reqCounter++}`
}

export interface AIStreamHandlers {
  onDelta: (text: string) => void
  onDone?: (usage?: AIUsage) => void
  onError?: (message: string) => void
  // A local request waiting behind another one ('queued'), loading the model
  // into memory ('loading'), then writing ('running').
  onStatus?: (status: AILocalStatus) => void
}

export interface AIChatOpts {
  system?: string
  messages: AIChatMessage[]
  maxTokens?: number
  // Sampling temperature, local models only (the Claude path sends none).
  // Omitted = the model's own default.
  temperature?: number
  // The backend to use. Pass the one you sized the prompt for (a caller that
  // budgets by context must not have it change under it); omitted = current.
  backend?: AIBackend
}

// Starts a streaming chat. Returns an `abort()` to cancel it (and tear down the
// per-request listeners). Listeners are scoped to this requestId so concurrent
// calls never cross.
export function aiChatStream(opts: AIChatOpts, handlers: AIStreamHandlers): { abort: () => void } {
  const requestId = nextRequestId()
  const backend = opts.backend ?? currentAIBackend()
  let settled = false

  const offChunk = window.api.onAIChatChunk(c => {
    if (c.requestId === requestId) handlers.onDelta(c.delta)
  })
  const offDone = window.api.onAIChatDone(d => {
    if (d.requestId !== requestId) return
    if (d.usage) {
      sessionUsage.inputTokens += d.usage.inputTokens
      sessionUsage.outputTokens += d.usage.outputTokens
      sessionUsage.requests += 1
      if (backend.provider === 'ollama') sessionUsage.localRequests += 1
    }
    settle()
    handlers.onDone?.(d.usage)
  })
  const offError = window.api.onAIChatError(er => {
    if (er.requestId !== requestId) return
    settle()
    handlers.onError?.(er.message)
  })

  // The light in Sage's footer follows the request: amber while main loads
  // the model for it, and a fresh look at what is in memory once it is
  // writing and again when it ends.
  let markedLoading = false
  const offStatus = window.api.onAIChatStatus(s => {
    if (s.requestId !== requestId) return
    if (s.status === 'loading' && !markedLoading) { markedLoading = true; lightLoading(1) }
    if (s.status === 'running') {
      if (markedLoading) { markedLoading = false; lightLoading(-1) }
      refreshLocalModelLight()
    }
    handlers.onStatus?.(s.status)
  })

  function settle() {
    if (settled) return
    settled = true
    offChunk(); offDone(); offError(); offStatus()
    if (markedLoading) { markedLoading = false; lightLoading(-1) }
    if (backend.provider === 'ollama') refreshLocalModelLight()
  }

  window.api.aiChat({
    requestId,
    system: opts.system,
    messages: opts.messages,
    model: backend.model,
    maxTokens: opts.maxTokens,
    provider: backend.provider,
    ...(backend.provider === 'ollama' ? {
      ollamaPort: backend.port, numCtx: backend.numCtx,
      ...(typeof opts.temperature === 'number' ? { temperature: opts.temperature } : {}),
      ...(backend.keepWarm ? { keepWarm: true } : {}),
    } : {}),
  })

  return {
    abort: () => {
      window.api.aiChatAbort(requestId)
      settle()
    },
  }
}

// ── Keeping the local model ready (v2.0.0) ────────────────────────────────────
// "Keep the model loaded" (Settings → AI, OFF by default) decides how long a
// model stays in memory. On: main asks Ollama to hold it for half an hour
// after each call, and warmLocalModel() loads it BEFORE a question (Sage calls
// it when its box is clicked into). Off: nothing is asked, and Ollama's own
// timing applies, as before the setting existed.
// In both cases syncLocalModel() gives memory back: when the config stops
// wanting a model (AI switched off, Claude chosen, another model picked, or
// the setting turned off), main unloads what this run loaded. Main also
// unloads at quit.
// Nothing here runs on a timer, and nothing is loaded until something asks.

interface WantedLocal { port: number; model: string; numCtx: number; keepWarm: boolean }

/** The Ollama model the config uses right now, or null (AI off, Claude, none chosen). */
function wantedLocal(): WantedLocal | null {
  if (!loadAIConfig().enabled) return null
  const b = currentAIBackend()
  return b.provider === 'ollama' && b.ready && b.model
    ? { port: b.port ?? 11434, model: b.model, numCtx: b.numCtx ?? 8192, keepWarm: !!b.keepWarm }
    : null
}
const localKey = (w: WantedLocal | null) => (w ? `${w.port}/${w.model}/${w.keepWarm ? 'keep' : ''}` : '')

// Starts as "whatever is wanted now": nothing is released at load, and the
// first real change is what speaks. (At load the Claude-key flag is not known
// yet; its answer runs syncLocalModel once more.)
let lastWanted: WantedLocal | null | undefined
function syncLocalModel(): void {
  const want = wantedLocal()
  if (lastWanted === undefined) { lastWanted = want; return }
  if (localKey(want) === localKey(lastWanted)) return
  // The setting was just turned off for the same model: Ollama would go on
  // holding it for the half hour it was last given (measured), so let it go.
  const turnedOff = !!want && !!lastWanted && lastWanted.keepWarm && !want.keepWarm
  lastWanted = want
  lastWarm = null
  window.api.aiOllamaRelease(want && !turnedOff ? { port: want.port, model: want.model } : null).catch(() => {}).then(refreshLocalModelLight)
}

/** Unload every local model this run loaded except the one the config uses (none when AI is off). */
export function releaseUnwantedLocalModels(): void {
  const want = wantedLocal()
  window.api.aiOllamaRelease(want ? { port: want.port, model: want.model } : null).catch(() => {})
}

// One warm at a time per model and size, and not again within a minute of a
// good one (a click back into the box shouldn't cost a round trip each time).
const WARM_AGAIN_MS = 60_000
let lastWarm: { key: string; at: number } | null = null
let warmGoing: { key: string; p: Promise<OllamaWarmResult | null> } | null = null

/**
 * Ask Ollama to load the model the config uses, or to keep it loaded longer.
 * Resolves with null when there is nothing to do ("Keep the model loaded" is
 * off, AI is off, Claude is in use, no model is chosen, or it was warmed a
 * moment ago), else with main's answer. Never throws.
 */
export function warmLocalModel(): Promise<OllamaWarmResult | null> {
  const want = wantedLocal()
  if (!want || !want.keepWarm) return Promise.resolve(null)
  const key = `${localKey(want)}/${want.numCtx}`
  if (warmGoing?.key === key) return warmGoing.p
  if (lastWarm?.key === key && Date.now() - lastWarm.at < WARM_AGAIN_MS) return Promise.resolve(null)
  // Amber only when it takes a moment: a model already in memory answers in
  // milliseconds, and the light shouldn't blink for that.
  let marked = false
  const slow = setTimeout(() => { marked = true; lightLoading(1) }, 400)
  const p = window.api.aiOllamaWarm(want.port, want.model, want.numCtx)
    .then(r => { if (r.ok && !r.busy) lastWarm = { key, at: Date.now() }; return r })
    .catch((): OllamaWarmResult => ({ ok: false, error: 'Lichborne could not ask Ollama to load the model.' }))
    .finally(() => {
      clearTimeout(slow)
      if (marked) lightLoading(-1)
      if (warmGoing?.p === p) warmGoing = null
      refreshLocalModelLight()
    })
  warmGoing = { key, p }
  return p
}

// ── Is the local model in memory? (the light in Sage's footer) ───────────────
// 'ready' = in memory at the size Lichborne uses, so an answer starts at once.
// 'loading' = Lichborne is loading it now (a question that found it missing,
// or a pre-load). 'unloaded' = Ollama is running but the model isn't in
// memory; the next question loads it. 'offline' = nothing answers on the
// port. 'unknown' = not asked yet, or no local model is in use.
//
// Nothing polls. The answer is fetched when something asks (Sage opening, the
// window gaining focus, a setting changing, a request starting or ending) and
// ONCE more at the moment Ollama said it would unload the model (`until`), so
// the light goes red when the model actually leaves memory. Another program
// using or unloading the model in between is picked up at the next of those.
export type LocalModelLight = 'ready' | 'loading' | 'unloaded' | 'offline' | 'unknown'

let lightChecked: Exclude<LocalModelLight, 'loading'> = 'unknown'
let lightLoadingCount = 0
let lightNow: LocalModelLight = 'unknown'
let lightSeq = 0
let lightTimer: ReturnType<typeof setTimeout> | null = null
const lightListeners = new Set<() => void>()

function publishLight(): void {
  const next: LocalModelLight = lightLoadingCount > 0 ? 'loading' : lightChecked
  if (next === lightNow) return
  lightNow = next
  for (const l of lightListeners) l()
}

function lightLoading(by: 1 | -1): void {
  lightLoadingCount = Math.max(0, lightLoadingCount + by)
  publishLight()
}

export function getLocalModelLight(): LocalModelLight { return lightNow }

export function subscribeLocalModelLight(cb: () => void): () => void {
  lightListeners.add(cb)
  return () => { lightListeners.delete(cb) }
}

/** Ask main what Ollama has in memory, and update the light. Never throws. */
export function refreshLocalModelLight(): void {
  const want = wantedLocal()
  const seq = ++lightSeq
  if (lightTimer !== null) { clearTimeout(lightTimer); lightTimer = null }
  if (!want) { lightChecked = 'unknown'; publishLight(); return }
  window.api.aiOllamaLoaded(want.port, want.model, want.numCtx).then(r => {
    if (seq !== lightSeq) return
    lightChecked = !r.running ? 'offline' : r.loaded ? 'ready' : 'unloaded'
    // One look again just after Ollama's own unload time. A model kept
    // forever has a date centuries out: no timer for that.
    const ms = r.loaded && r.until ? r.until - Date.now() + 1500 : 0
    if (ms > 0 && ms < 24 * 3600_000) lightTimer = setTimeout(refreshLocalModelLight, ms)
    publishLight()
  }).catch(() => {})
}
