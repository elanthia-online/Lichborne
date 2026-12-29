// ollamaProvider — the LOCAL text provider: Ollama on this computer (v2.0.0, DESIGN §10).
//
// Used by ./index.ts: ollamaChatStream() (one streamed chat call, `onDelta` per
// text chunk, resolves with usage and timing), ollamaStatus() (is Ollama there,
// and which models are installed), and the three that manage the model in
// memory: ollamaLoaded(), ollamaWarm() and ollamaUnload(). A raw-`fetch` NDJSON
// reader like claudeProvider's SSE one: no package, no SDK.
//
// Kept free of electron imports so a plain-node harness can drive it against a
// real Ollama (tmp-ollama/), the AttachConnection precedent.
//
// What must hold (each verified against Ollama 0.40.25, Knowledge.md "Ollama"):
//   - LOOPBACK ONLY. The address is always 127.0.0.1; only the port varies.
//     "Nothing leaves this computer" is a promise the privacy notice makes.
//   - `num_ctx` is sent on EVERY request. Ollama serves a model at a much
//     smaller context than its maximum, and a prompt over the limit is cut
//     silently from the FRONT, down to about half the context, and the SYSTEM
//     message goes with it (the model then ignores its instructions). Callers
//     size every prompt to fit (renderer ai/stagedSummary.ts); its
//     looksTruncated() is the after-the-fact check.
//   - `think: false` is sent. A thinking model otherwise streams its reasoning
//     in `message.thinking` first and can spend the whole answer budget there.
//     Only `message.content` is ever passed to `onDelta`.
//   - `keep_alive` is sent only when the caller asks (`keepAlive`, the "Keep
//     the model loaded" setting, off by default). Without it Ollama's own
//     timing applies: it unloads a model after 5 idle minutes unless the player
//     configured Ollama otherwise. Loading one took 7 to 21 s from a warm disk
//     and 44 s from a cold one. A model is loaded AT a context size: a preload
//     at another size is a second full load (measured), so ollamaWarm() takes
//     the same `numCtx` the chat calls use.
//   - A line carrying `error` mid-stream THROWS, as the Claude reader's `error`
//     frame does: otherwise a failed call ends as a short "successful" answer.
//     So does a stream that ends with no `done` line (Ollama went away).
import type { AIChatMessage, AIUsage, OllamaModelInfo, OllamaStatus } from '../../shared/types'

export const OLLAMA_DEFAULT_PORT = 11434

/** The one address this provider will ever talk to. */
export function ollamaBase(port: number): string {
  const p = Number.isInteger(port) && port >= 1 && port <= 65535 ? port : OLLAMA_DEFAULT_PORT
  return `http://127.0.0.1:${p}`
}

export interface OllamaChatOpts {
  port: number
  model: string
  system?: string
  messages: AIChatMessage[]
  /** The answer's token cap (`num_predict`). */
  maxTokens: number
  /** The context window to serve the model at (`num_ctx`). */
  numCtx: number
  /** Sampling temperature. Omitted = the model's own default (1 for Gemma, 0.6 for Qwen3). */
  temperature?: number
  /** How long Ollama should keep the model after this call (`keep_alive`). Omitted = Ollama's own timing. */
  keepAlive?: string
  signal?: AbortSignal
  onDelta: (text: string) => void
}

// No bytes at all for this long means the call is stuck. Generous: a cold
// model took 44 s to load from disk in testing, and a slow disk takes longer.
const FIRST_BYTE_MS = 240_000
// Ollama sends nothing while it reads the prompt, and with no graphics card it
// can use (many Linux laptops, Intel Macs) that is slow. Measured 2026-12-28
// with `num_gpu: 0` on an 8-core desktop processor: an 8B model read 57 tokens
// a second (3,462 tokens in 61 s, after a 19 s load), so a full 8k prompt is
// about two and a half minutes there and several times that on a laptop. A
// flat four minutes would call such a machine "stuck" in the middle of a long
// Catch Me Up part. So the wait grows with the prompt: 20 ms a character is
// about four times slower than that measurement (the factor is an estimate).
const FIRST_BYTE_PER_CHAR_MS = 20
const FIRST_BYTE_MAX_MS = 20 * 60_000
/** How long to wait for the first byte of an answer to a prompt this long. */
export function firstByteMs(promptChars: number): number {
  const extra = Number.isFinite(promptChars) && promptChars > 0 ? promptChars * FIRST_BYTE_PER_CHAR_MS : 0
  return Math.min(FIRST_BYTE_MAX_MS, FIRST_BYTE_MS + extra)
}
// Between chunks while generating.
const IDLE_MS = 90_000

// How long Ollama keeps the model in memory after each request when "Keep the
// model loaded" is on, so an hour of play with a question now and then never
// pays the load twice. Lichborne unloads the model itself when AI is switched
// off, the model is changed, or the app closes (ai/index.ts releaseLocalModels).
export const OLLAMA_KEEP_ALIVE = '30m'

function temperatureOption(t: number | undefined): { temperature?: number } {
  return typeof t === 'number' && Number.isFinite(t) ? { temperature: Math.max(0, Math.min(2, t)) } : {}
}

// ── Local models only ───────────────────────────────────────────────────────
// A signed-in Ollama also lists CLOUD models (named "…:cloud", with
// `remote_host` / `remote_model` in /api/tags): the request goes to this
// computer's Ollama, which forwards it to ollama.com, where the model runs
// (docs.ollama.com, "Cloud"; read 2026-12-25, no cloud model was on hand to
// try). That would break "nothing leaves this computer", so such a model is
// never offered (ollamaStatus) and never called (assertLocalModel), whatever
// the saved setting says.
const CLOUD_NAME = /[:-]cloud$/i
export function isCloudModelName(name: string): boolean {
  return CLOUD_NAME.test(name.trim())
}
function cloudRefusal(model: string): Error {
  return new Error(`"${model}" is an Ollama cloud model: it runs on Ollama's servers, not on this computer, so Lichborne won't send it anything. Choose a model installed on this computer in Settings → AI.`)
}
// port/model → is it remote. Only a definite answer is kept.
const remoteByModel = new Map<string, boolean>()
async function assertLocalModel(port: number, model: string): Promise<void> {
  if (isCloudModelName(model)) throw cloudRefusal(model)
  const key = `${port}/${model}`
  let remote = remoteByModel.get(key)
  if (remote === undefined) {
    try {
      const res = await fetch(`${ollamaBase(port)}/api/tags`, { signal: AbortSignal.timeout(4000) })
      const tags = await res.json() as { models?: { name?: unknown; remote_host?: unknown; remote_model?: unknown }[] }
      const m = (tags.models ?? []).find(x => String(x.name) === model)
      if (m) { remote = !!(m.remote_host || m.remote_model); remoteByModel.set(key, remote) }
    } catch { /* Ollama isn't answering: the chat call below says so */ }
  }
  if (remote) throw cloudRefusal(model)
}

export async function ollamaChatStream(opts: OllamaChatOpts): Promise<AIUsage> {
  await assertLocalModel(opts.port, opts.model)
  // Our own controller, so the watchdog can end a stuck call; the caller's
  // signal (a user Stop) is chained into it.
  const ctl = new AbortController()
  // Which wait ran out: for the first byte ('start') or between chunks ('idle').
  let stuck: 'start' | 'idle' | null = null
  let waiting: 'start' | 'idle' = 'start'
  const onAbort = () => ctl.abort()
  if (opts.signal) {
    if (opts.signal.aborted) ctl.abort()
    else opts.signal.addEventListener('abort', onAbort, { once: true })
  }
  let watchdog: ReturnType<typeof setTimeout> | null = null
  const arm = (ms: number) => {
    if (watchdog) clearTimeout(watchdog)
    watchdog = setTimeout(() => { stuck = waiting; ctl.abort() }, ms)
  }

  const messages = [
    ...(opts.system ? [{ role: 'system', content: opts.system }] : []),
    ...opts.messages,
  ]
  const promptChars = messages.reduce((n, m) => n + (typeof m.content === 'string' ? m.content.length : 0), 0)
  const startMs = firstByteMs(promptChars)
  const usage: AIUsage = { inputTokens: 0, outputTokens: 0 }
  try {
    arm(startMs)
    let res: Response
    try {
      res = await fetch(ollamaBase(opts.port) + '/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: opts.model,
          messages,
          stream: true,
          think: false,
          ...(opts.keepAlive ? { keep_alive: opts.keepAlive } : {}),
          options: { num_ctx: opts.numCtx, num_predict: opts.maxTokens, ...temperatureOption(opts.temperature) },
        }),
        signal: ctl.signal,
      })
    } catch (err) {
      throw new Error(describeFetchError(err, opts.port))
    }
    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => '')
      throw new Error(describeHttpError(res.status, body, opts.model))
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buf = ''
    let finished = false
    const handle = (line: string) => {
      const t = line.trim()
      if (!t) return
      let j: any
      try { j = JSON.parse(t) } catch { return }
      if (j.error) throw new Error(describeModelError(String(j.error), opts.model))
      const piece = j.message?.content
      if (typeof piece === 'string' && piece) opts.onDelta(piece)
      if (j.done) {
        finished = true
        usage.inputTokens = j.prompt_eval_count ?? 0
        usage.outputTokens = j.eval_count ?? 0
        // Durations arrive in nanoseconds.
        usage.loadMs = Math.round((j.load_duration ?? 0) / 1e6)
        usage.promptMs = Math.round((j.prompt_eval_duration ?? 0) / 1e6)
        usage.evalMs = Math.round((j.eval_duration ?? 0) / 1e6)
        usage.stoppedAtLimit = j.done_reason === 'length'
      }
    }
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      waiting = 'idle'
      arm(IDLE_MS)
      buf += decoder.decode(value, { stream: true })
      let nl: number
      while ((nl = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        handle(line)
      }
    }
    if (buf.trim()) handle(buf)
    // Every complete answer ends with a `done` line. Without one the stream
    // was cut short (Ollama closed or crashed part-way): a partial answer must
    // not pass as a whole one.
    if (!finished) throw new Error('Ollama stopped before it finished answering. Check that Ollama is still running, then try again.')
    return usage
  } catch (err) {
    // Two different failures. No first byte: the model never got through
    // loading and reading the prompt, which on a computer with no graphics
    // card it can use may simply be slowness. Silence part-way: it was writing
    // and stopped.
    if (stuck === 'start') throw new Error(`Ollama didn't start answering within ${Math.round(startMs / 60_000)} minutes. Without a graphics card it can use, a model reads a long prompt slowly; try a smaller model or a smaller context size in Settings → AI, and check that Ollama is still running.`)
    if (stuck) throw new Error('Ollama stopped answering part-way. The model may have run out of memory; try a smaller model or a smaller context size.')
    throw err
  } finally {
    if (watchdog) clearTimeout(watchdog)
    opts.signal?.removeEventListener('abort', onAbort)
    // Release the connection on every way out (a thrown `error` line leaves
    // the body unread). A no-op after a complete read.
    ctl.abort()
  }
}

// ── The model in memory ─────────────────────────────────────────────────────
// Measured against Ollama 0.40.25 (tmp-ollama/warm.cjs): a chat request with
// no messages loads the model and answers `done_reason: "load"`; one with
// `keep_alive: 0` unloads it (`"unload"`, 12 ms, also when it wasn't loaded);
// an unknown model is a 404.

// `context_length` in /api/ps is what tells one loaded size from another. A
// reply without it (an older Ollama, which some Linux packages still ship;
// not on hand to try, so this is a precaution) is matched by name alone:
// otherwise the model would read as "not loaded" for ever, the light would
// stay red, and every question would say "Loading the model…" first.
function sameSize(m: { context_length?: unknown }, numCtx: number): boolean {
  const c = Number(m.context_length)
  return !Number.isFinite(c) || c <= 0 || c === numCtx
}

/** Is this model in memory right now, at this context size? Never throws. */
export async function ollamaLoaded(port: number, model: string, numCtx: number): Promise<boolean> {
  try {
    const res = await fetch(`${ollamaBase(port)}/api/ps`, { signal: AbortSignal.timeout(3000) })
    if (!res.ok) return false
    const ps = await res.json() as { models?: { name?: unknown; context_length?: unknown }[] }
    return (ps.models ?? []).some(m => String(m.name) === model && sameSize(m, numCtx))
  } catch {
    return false
  }
}

/**
 * The same question for the UI's light: is Ollama answering, is the model in
 * memory at this size, and until when (Ollama's own `expires_at`). One GET to
 * the loopback port; it loads nothing. Never throws.
 */
export async function ollamaLoadedInfo(port: number, model: string, numCtx: number): Promise<{ running: boolean; loaded: boolean; until?: number }> {
  try {
    const res = await fetch(`${ollamaBase(port)}/api/ps`, { signal: AbortSignal.timeout(3000) })
    if (!res.ok) return { running: true, loaded: false }
    const ps = await res.json() as { models?: { name?: unknown; context_length?: unknown; expires_at?: unknown }[] }
    const m = (ps.models ?? []).find(x => String(x.name) === model && sameSize(x, numCtx))
    if (!m) return { running: true, loaded: false }
    const until = typeof m.expires_at === 'string' ? Date.parse(m.expires_at) : NaN
    return { running: true, loaded: true, ...(Number.isFinite(until) ? { until } : {}) }
  } catch {
    return { running: false, loaded: false }
  }
}

export interface OllamaWarmOutcome {
  ok: boolean
  /** It was already in memory at this size: the call only reset its idle timer. */
  already?: boolean
  ms?: number
  error?: string
}

/**
 * Load the model into memory (or, when it is there already and `keepAlive` is
 * given, restart its idle timer). Generates nothing. Never throws: a failure
 * is `ok: false`, and the chat call that follows reports the real reason.
 */
export async function ollamaWarm(port: number, model: string, numCtx: number, keepAlive?: string): Promise<OllamaWarmOutcome> {
  const t0 = Date.now()
  try {
    await assertLocalModel(port, model)
    const already = await ollamaLoaded(port, model, numCtx)
    const res = await fetch(`${ollamaBase(port)}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: [], stream: false, ...(keepAlive ? { keep_alive: keepAlive } : {}), options: { num_ctx: numCtx } }),
      signal: AbortSignal.timeout(FIRST_BYTE_MS),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return { ok: false, error: describeHttpError(res.status, body, model) }
    }
    await res.text().catch(() => '')
    return { ok: true, already, ms: Date.now() - t0 }
  } catch (err) {
    const e = err as { name?: string; message?: string; cause?: { code?: string } }
    if (e?.cause?.code === 'ECONNREFUSED') return { ok: false, error: `Ollama isn't running on this computer (nothing answered on port ${port}).` }
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return { ok: false, error: 'Ollama took too long to load the model.' }
    return { ok: false, error: e?.message ?? String(err) }
  }
}

/** Ask Ollama to drop the model from memory now. Never throws; true when Ollama agreed. */
export async function ollamaUnload(port: number, model: string, timeoutMs = 4000): Promise<boolean> {
  // Never a cloud model: this request would be forwarded like any other.
  if (isCloudModelName(model)) return false
  try {
    const res = await fetch(`${ollamaBase(port)}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages: [], stream: false, keep_alive: 0 }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    await res.text().catch(() => '')
    return res.ok
  } catch {
    return false
  }
}

/**
 * Is Ollama running on this port, and what is installed? Never throws: a
 * closed port is `running: false`, which is an ordinary state (not installed,
 * or not started), not an error.
 */
export async function ollamaStatus(port: number): Promise<OllamaStatus> {
  const base = ollamaBase(port)
  const get = async (path: string) => {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(4000) })
    if (!res.ok) throw new Error(`${path} answered ${res.status}`)
    return res.json() as Promise<any>
  }
  let version: string
  try {
    version = String((await get('/api/version')).version ?? '')
  } catch {
    return { running: false, models: [] }
  }
  try {
    const [tags, ps] = await Promise.all([get('/api/tags'), get('/api/ps').catch(() => ({ models: [] }))])
    const loaded = new Map<string, number>()
    for (const m of ps.models ?? []) loaded.set(String(m.name), Number(m.context_length) || 0)
    const models: OllamaModelInfo[] = (tags.models ?? []).map((m: any) => {
      const caps: string[] = Array.isArray(m.capabilities) ? m.capabilities.map(String) : []
      const name = String(m.name)
      // A cloud model runs on Ollama's servers: listed, flagged, never offered.
      const remote = !!(m.remote_host || m.remote_model) || isCloudModelName(name)
      return {
        name,
        ...(remote ? { remote: true } : {}),
        sizeBytes: Number(m.size) || 0,
        parameterSize: String(m.details?.parameter_size ?? ''),
        quantization: String(m.details?.quantization_level ?? ''),
        maxContext: Number(m.details?.context_length) || 0,
        capabilities: caps,
        // An older Ollama lists no capabilities: treat that as a text model
        // unless its family says embedding.
        text: !remote && (caps.length ? caps.includes('completion') : !/embed/i.test(name)),
        ...(loaded.has(name) ? { loadedContext: loaded.get(name)! } : {}),
      }
    })
    return { running: true, version, models }
  } catch (err) {
    return { running: true, version, models: [], error: err instanceof Error ? err.message : String(err) }
  }
}

function describeFetchError(err: unknown, port: number): string {
  const e = err as { name?: string; message?: string; cause?: { code?: string } }
  if (e?.name === 'AbortError') throw err   // a Stop, or the watchdog: the caller words it
  if (e?.cause?.code === 'ECONNREFUSED') {
    return `Ollama isn't running on this computer (nothing answered on port ${port}). Start Ollama and try again.`
  }
  return `Couldn't reach Ollama: ${e?.message ?? String(err)}`
}

function describeHttpError(status: number, body: string, model: string): string {
  let msg = ''
  try { msg = String(JSON.parse(body)?.error ?? '') } catch { /* not JSON */ }
  if (status === 404) return `The model "${model}" isn't installed in Ollama. Pick an installed model in Settings → AI.`
  return msg ? describeModelError(msg, model) : `Ollama request failed (${status}).`
}

// Ollama's own error text, with the next step where the cause is known. Out of
// memory reads differently per system: "requires more system memory", CUDA or
// Metal allocation failures, and on Linux a model process the system's
// out-of-memory killer ended ("llama runner process has terminated: signal:
// killed"). The wordings other than the first are as remembered, not
// reproduced here: a wrong guess only loses the hint, the text is shown either way.
function describeModelError(msg: string, model: string): string {
  if (/memory|vram|cuda|metal|allocate|signal: killed|out of/i.test(msg)) return `Ollama couldn't run "${model}": ${msg.replace(/[.\s]+$/, '')}. Try a smaller model or a smaller context size.`
  if (/runner process (?:has terminated|no longer running)|unexpected(?:ly)? (?:stopped|eof)/i.test(msg)) return `Ollama's model process stopped: ${msg.replace(/[.\s]+$/, '')}. That is often memory running out; try again, or try a smaller model or a smaller context size.`
  return `Ollama: ${msg}`
}
