// ai/index — the AI IPC surface: the main-process half of the §10 AIProvider (v0.16.0).
//
// registerAIHandlers() (called once from main.ts) owns every `ai:*` channel:
// key management (set/clear/status — booleans out, never the secret), a tiny
// real-call key test, and the fire-and-stream chat path — the renderer sends
// `ai:chat`, main streams `ai:chat-chunk` / `-done` / `-error` back to the
// SAME webContents keyed by requestId, and `ai:chat-abort` cancels one
// in-flight request via its AbortController.
//
// ALL provider traffic runs here, in main — the renderer never holds a key and
// never talks to the provider directly. Feeds: aiKeys.ts (the safeStorage key
// store), claudeProvider.ts (the raw-fetch SSE client) and, since v2.0.0,
// ollamaProvider.ts (a model on this computer). Only the `text` capability is
// implemented; `embeddings` / `image` are declared and must keep failing with
// a clear message, never a crash (guardrail #3).
//
// v2.0.0: TEXT HAS TWO PROVIDERS. `req.provider` picks one per request ('ollama'
// = local, the recommended one; absent or 'claude' = the player's Anthropic
// key, so every older caller behaves as before). Local calls run ONE AT A TIME
// across the whole app (runLocal): a local model uses the whole graphics card,
// so a second generation would only slow both. A request that has to wait is
// told so on `ai:chat-status`.
//
// THE MODEL IN MEMORY.
//   - A chat that finds the model not loaded loads it first and says 'loading'
//     on `ai:chat-status`, then 'running'. Always, whatever the setting.
//   - "Keep the model loaded" (Settings → AI, OFF by default; `req.keepWarm`):
//     on, each call asks Ollama to hold the model for half an hour
//     (ollamaProvider OLLAMA_KEEP_ALIVE), and `ai:ollama-warm` loads it ahead
//     of a question (Sage asks when its box is clicked into). Off, nothing is
//     asked and Ollama's own timing applies.
//   - warmLocal() shares one load between everyone waiting on it.
//   - Lichborne gives the memory back itself: releaseLocalModels() unloads
//     every model THIS run loaded, except the one still in use. The renderer
//     calls it when AI is switched off or the model changes (`ai:ollama-release`),
//     and main calls it at quit. A model Lichborne never touched is left alone.
import { ipcMain } from 'electron'
import { setAIKey, getAIKey, clearAIKey, aiKeyStatus } from './aiKeys'
import { claudeChatStream } from './claudeProvider'
import { ollamaChatStream, ollamaStatus, ollamaLoaded, ollamaLoadedInfo, ollamaWarm, ollamaUnload, OLLAMA_DEFAULT_PORT, OLLAMA_KEEP_ALIVE, type OllamaWarmOutcome } from './ollamaProvider'
import type { AICapability, AIChatRequest, AITestResult, AIUsage, OllamaStatus, OllamaTestResult, OllamaWarmResult, OllamaLoadedResult } from '../../shared/types'

// The §10 AIProvider is CAPABILITY-ROUTED: only `text` (Claude) is implemented
// in v0.16.0. `embeddings` and `image` are declared capabilities that fail with
// a clear, helpful message (never a crash) so their feature tracks slot in later
// without a redesign — the graceful-degradation contract (guardrail #3).

// Main-side fallback if a request omits the model; the renderer normally passes
// the user's chosen tier (aiConfig.textModel). Keep in sync with
// aiConfig.DEFAULT_AI_MODEL.
const DEFAULT_TEXT_MODEL = 'claude-haiku-4-5'

// In-flight streaming requests, so ai:chat-abort can cancel a specific one.
const inFlight = new Map<string, AbortController>()

// ── One local generation at a time ───────────────────────────────────────────
// A module-level promise chain (the serializeLichLaunch shape). A job that was
// stopped while it waited never starts.
let localChain: Promise<unknown> = Promise.resolve()
let localWaiting = 0

function runLocal<T>(job: () => Promise<T>, signal: AbortSignal | undefined, onQueued: () => void, onStart: () => void): Promise<T> {
  if (localWaiting > 0) onQueued()
  localWaiting++
  const run = localChain.then(async () => {
    if (signal?.aborted) throw new DOMException('Stopped while waiting', 'AbortError')
    onStart()
    return job()
  })
  localChain = run.then(() => {}, () => {}).finally(() => { localWaiting-- })
  return run
}

// The context to serve a local model at. 8192 is what Ollama served by default
// in testing; the bounds only stop a hand-edited value doing something absurd.
const DEFAULT_NUM_CTX = 8192
function clampCtx(n: unknown): number {
  const v = Number(n)
  return Number.isFinite(v) ? Math.max(1024, Math.min(131072, Math.round(v))) : DEFAULT_NUM_CTX
}

// ── The model in memory ──────────────────────────────────────────────────────
// Every model a call of ours loaded or used this run, so it can be unloaded.
const usedLocal = new Map<string, { port: number; model: string }>()
function noteUsed(port: number, model: string): void {
  usedLocal.set(`${port}/${model}`, { port, model })
}

// One load per (port, model, context), shared by everyone who asks while it
// runs. `keep` = the "Keep the model loaded" setting.
const warming = new Map<string, Promise<OllamaWarmOutcome>>()
function warmLocal(port: number, model: string, numCtx: number, keep: boolean): Promise<OllamaWarmOutcome> {
  const key = `${port}/${model}/${numCtx}`
  const going = warming.get(key)
  if (going) return going
  noteUsed(port, model)
  const p = ollamaWarm(port, model, numCtx, keep ? OLLAMA_KEEP_ALIVE : undefined).finally(() => { warming.delete(key) })
  warming.set(key, p)
  return p
}

/**
 * Unload every model this run loaded, except `keep`. Bounded by `timeoutMs`
 * per model, never throws. A model with a request in flight is unloaded by
 * Ollama when that request ends.
 */
export async function releaseLocalModels(keep?: { port: number; model: string } | null, timeoutMs = 4000): Promise<void> {
  const keepKey = keep ? `${keep.port}/${keep.model}` : ''
  const drop = Array.from(usedLocal.entries()).filter(([key]) => key !== keepKey)
  await Promise.all(drop.map(async ([key, m]) => {
    usedLocal.delete(key)
    await ollamaUnload(m.port, m.model, timeoutMs)
  }))
}

// Resolves when the signal aborts; never rejects.
function aborted(signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    if (signal.aborted) resolve()
    else signal.addEventListener('abort', () => resolve(), { once: true })
  })
}

export function registerAIHandlers(): void {
  // ── Key management (secret never crosses back — only booleans do) ──────────
  ipcMain.handle('ai:set-key',    (_e, cap: AICapability, key: string) => setAIKey(cap, key))
  ipcMain.handle('ai:clear-key',  (_e, cap: AICapability)              => clearAIKey(cap))
  ipcMain.handle('ai:key-status', ()                                   => aiKeyStatus())

  // ── Test a stored key with a tiny real call ────────────────────────────────
  ipcMain.handle('ai:test-key', async (_e, cap: AICapability, model?: string): Promise<AITestResult> => {
    if (cap !== 'text') return { ok: false, error: 'Only the text capability is available in this version.' }
    const key = await getAIKey('text')
    if (!key) return { ok: false, error: 'No key stored — save a key first.' }
    try {
      await claudeChatStream({
        apiKey: key,
        model: model || DEFAULT_TEXT_MODEL,
        maxTokens: 16,
        messages: [{ role: 'user', content: 'ping' }],
        onDelta: () => { /* discard */ },
      })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ── Ollama on this computer (v2.0.0) ───────────────────────────────────────
  ipcMain.handle('ai:ollama-status', (_e, port?: number): Promise<OllamaStatus> => ollamaStatus(port ?? OLLAMA_DEFAULT_PORT))

  // A tiny real call: proves the model loads and answers, and reports how long
  // loading took and how fast it writes.
  ipcMain.handle('ai:ollama-test', async (_e, port: number | undefined, model: string, numCtx?: number, keepWarm?: boolean): Promise<OllamaTestResult> => {
    if (!model) return { ok: false, error: 'Pick a model first.' }
    try {
      noteUsed(port ?? OLLAMA_DEFAULT_PORT, model)
      const usage = await runLocal(() => ollamaChatStream({
        port: port ?? OLLAMA_DEFAULT_PORT,
        model,
        numCtx: clampCtx(numCtx),
        keepAlive: keepWarm ? OLLAMA_KEEP_ALIVE : undefined,
        maxTokens: 32,
        messages: [{ role: 'user', content: 'Reply with one short sentence saying you are ready.' }],
        onDelta: () => { /* discard */ },
      }), undefined, () => {}, () => {})
      const secs = (usage.evalMs ?? 0) / 1000
      return {
        ok: true,
        loadMs: usage.loadMs ?? 0,
        ...(secs > 0 ? { tokensPerSecond: Math.round(usage.outputTokens / secs) } : {}),
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // Is the chosen model in memory? For the light in Sage's footer. Reads
  // Ollama's list of loaded models; it never loads one.
  ipcMain.handle('ai:ollama-loaded', (_e, port: number | undefined, model: string, numCtx?: number): Promise<OllamaLoadedResult> =>
    model ? ollamaLoadedInfo(port ?? OLLAMA_DEFAULT_PORT, model, clampCtx(numCtx)) : Promise.resolve({ running: false, loaded: false }))

  // Load the model ahead of a question, and keep it. The renderer asks only
  // with "Keep the model loaded" on. Skipped while a generation is running or
  // waiting: that call loads the model itself, and a second model loading
  // beside it would only slow it.
  ipcMain.handle('ai:ollama-warm', async (_e, port: number | undefined, model: string, numCtx?: number): Promise<OllamaWarmResult> => {
    if (!model) return { ok: false, error: 'No model chosen.' }
    if (localWaiting > 0) return { ok: true, busy: true }
    return warmLocal(port ?? OLLAMA_DEFAULT_PORT, model, clampCtx(numCtx), true)
  })

  // Give graphics memory back: AI was switched off, or another model or
  // provider was chosen. `keep` is the model still in use, if any.
  ipcMain.handle('ai:ollama-release', async (_e, keep?: { port?: number; model?: string } | null): Promise<void> => {
    await releaseLocalModels(keep?.model ? { port: keep.port ?? OLLAMA_DEFAULT_PORT, model: keep.model } : null)
  })

  // ── Streaming chat (text) ──────────────────────────────────────────────────
  // Fire-and-stream: renderer sends ai:chat, main streams ai:chat-chunk/-done/
  // -error back to the SAME webContents, keyed by requestId so multiple
  // in-flight calls and multiple windows never cross.
  ipcMain.on('ai:chat', async (e, req: AIChatRequest) => {
    const send = (channel: string, payload: unknown) => {
      if (!e.sender.isDestroyed()) e.sender.send(channel, payload)
    }

    const local = req.provider === 'ollama'
    if (local && !req.model) {
      send('ai:chat-error', { requestId: req.requestId, message: 'No Ollama model chosen. Pick one in Settings → AI.' })
      return
    }

    // Registered before the key is read, so an abort that arrives meanwhile
    // finds this request (the signal then stops the call below).
    const controller = new AbortController()
    inFlight.set(req.requestId, controller)
    // A local generation holds the graphics card and the one-at-a-time queue:
    // if the window that asked closes, stop it instead of finishing for nobody.
    const onGone = () => controller.abort()
    if (local) e.sender.once('destroyed', onGone)
    const onDelta = (delta: string) => send('ai:chat-chunk', { requestId: req.requestId, delta })
    try {
      let usage: AIUsage
      if (local) {
        const port = req.ollamaPort ?? OLLAMA_DEFAULT_PORT
        const model = req.model!
        const numCtx = clampCtx(req.numCtx)
        const status = (s: 'queued' | 'loading' | 'running') => send('ai:chat-status', { requestId: req.requestId, status: s })
        usage = await runLocal(async () => {
          noteUsed(port, model)
          // Not in memory at this size: load it first, so the caller can say
          // "loading the model" for that stretch and "thinking" after it. A
          // Stop during the load ends the wait (the load itself finishes, and
          // the model is ready next time). A failed load is left for the chat
          // call below to report, in its own words.
          // When nothing is answering on the port there is nothing to load:
          // the chat call below fails at once and says Ollama isn't running.
          // "Loading the model…" for that would be untrue.
          const mem = await ollamaLoadedInfo(port, model, numCtx)
          if (mem.running && !mem.loaded) {
            status('loading')
            await Promise.race([warmLocal(port, model, numCtx, !!req.keepWarm), aborted(controller.signal)])
            if (controller.signal.aborted) throw new DOMException('Stopped while loading', 'AbortError')
          }
          status('running')
          return ollamaChatStream({
            port, model, numCtx,
            system: req.system,
            messages: req.messages,
            maxTokens: req.maxTokens ?? 1024,
            temperature: req.temperature,
            keepAlive: req.keepWarm ? OLLAMA_KEEP_ALIVE : undefined,
            signal: controller.signal,
            onDelta,
          })
        }, controller.signal, () => status('queued'), () => {})
      } else {
        const key = await getAIKey('text')
        if (!key) {
          send('ai:chat-error', { requestId: req.requestId, message: 'No AI text key configured.' })
          return
        }
        usage = await claudeChatStream({
          apiKey: key,
          model: req.model || DEFAULT_TEXT_MODEL,
          system: req.system,
          messages: req.messages,
          maxTokens: req.maxTokens ?? 1024,
          signal: controller.signal,
          onDelta,
        })
      }
      send('ai:chat-done', { requestId: req.requestId, usage })
    } catch (err) {
      // An abort is a clean stop, not an error.
      if (controller.signal.aborted) send('ai:chat-done', { requestId: req.requestId })
      else send('ai:chat-error', { requestId: req.requestId, message: err instanceof Error ? err.message : String(err) })
    } finally {
      inFlight.delete(req.requestId)
      if (local && !e.sender.isDestroyed()) e.sender.removeListener('destroyed', onGone)
    }
  })

  ipcMain.on('ai:chat-abort', (_e, requestId: string) => {
    inFlight.get(requestId)?.abort()
  })
}
