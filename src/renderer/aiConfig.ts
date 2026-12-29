// AI feature config — app-wide (DESIGN §10, v0.16.0; two text providers since v2.0.0).
//
// v2.0.0: the text capability has TWO providers. `provider` picks one: 'ollama'
// (a model installed in Ollama on this computer, the recommended one) or
// 'claude' (the player's own Anthropic key). It is OPTIONAL and stored only once
// the player chooses (B544's rule); absent, effectiveProvider() decides — Claude
// when a key is already saved, so nobody's working setup changes, else Ollama.
//
// This is the NON-SECRET config only: the master enable flag, the chosen text
// model, and per-feature consent flags. The API KEY itself never lives here (or
// in YAML) — it's stored in main's safeStorage (ai-keys.json, the passwords.json
// precedent) and never crosses IPC. This module is the localStorage working copy
// (key `lichborne.ai`), a single JSON blob; buildSharedProfile()/importSharedProfile()
// round-trip it into `_shared.yaml` (SharedProfile.ai), exactly like the Session
// Log settings — so AI config follows the machine, not a character, and is
// deliberately NOT in a Profile Transfer category (machine-local; the
// automationStats precedent).

import type { AIProviderId } from '../shared/types'

// Ollama on this computer. The address is always 127.0.0.1 (main enforces it);
// only the port is a setting.
export interface OllamaSettings {
  port: number
  model: string    // an installed model's name; '' = none chosen yet
  numCtx: number   // the context to serve the model at
  // "Keep the model loaded" (off by default). On: Lichborne asks Ollama to hold
  // the model in memory for half an hour after each use, and loads it when Sage
  // is clicked into. Off: Ollama's own timing, as before the setting existed.
  keepWarm: boolean
}
export const OLLAMA_DEFAULTS: OllamaSettings = { port: 11434, model: '', numCtx: 8192, keepWarm: false }
// The model Lichborne recommends and is tested with (Sekmeht, 2026-12-27:
// "I want gemma3:4b to be the official model for Lichborne. Any suggestion
// should mention this model and testing should benchmark with this model").
// It is small enough for most graphics cards and Apple-silicon Macs, and Sage's packs are written so
// a model this size can answer from them. Every place that suggests a model
// reads these, and the Sage harnesses default to it. Lichborne still never
// downloads a model: this is only the name it shows.
export const RECOMMENDED_OLLAMA_MODEL = 'gemma3:4b'
export const RECOMMENDED_OLLAMA_PULL = `ollama pull ${RECOMMENDED_OLLAMA_MODEL}`
/** Its download size, in words. */
export const RECOMMENDED_OLLAMA_SIZE = 'about 3.3 GB'
/** Is this installed model the recommended one (any tag spelling of it)? */
export function isRecommendedModel(name: string): boolean {
  return name.toLowerCase() === RECOMMENDED_OLLAMA_MODEL
}
// Where Ollama's installers are: one page for Windows, macOS and Linux.
export const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/download'
/**
 * How to start an Ollama that is installed but not answering, as a clause for
 * "If it is installed, …". Ollama runs differently on each system (read from
 * docs.ollama.com/windows, /macos, /linux and /faq, 2026-12-28): a tray app
 * relaunched from the Start menu on Windows, an app in Applications with a
 * menu bar item on macOS, and on Linux `ollama serve` or a systemd service
 * named `ollama`.
 * `platform` is Node's name for the system (window.api.platform).
 */
export function ollamaStartHint(platform: string): string {
  return platform === 'win32' ? 'open Ollama from the Start menu (its icon sits in the system tray)'
    : platform === 'darwin' ? 'open Ollama from your Applications folder (its icon sits in the menu bar)'
    : 'run "ollama serve" in a terminal, or "sudo systemctl start ollama" if it is set up as a service'
}
// Offered in Settings. 8k is what Ollama served by default in testing; bigger
// reads more per call but needs more memory, and a change reloads the model.
export const OLLAMA_CTX_CHOICES = [4096, 8192, 16384, 32768]

export interface AIConfig {
  enabled: boolean
  // Which backend answers (v2.0.0). Absent = not chosen: see effectiveProvider.
  provider?: AIProviderId
  // Stored only once something in it was chosen. Read through ollamaSettings().
  ollama?: Partial<OllamaSettings>
  // The CLAUDE model tier (the Ollama model is ollama.model).
  textModel: string
  // Per-feature one-time consent (feature id → accepted). Empty until a feature
  // (Phase 1: Catch Me Up) asks for it. A missing entry === not yet consented.
  consent: Record<string, boolean>
  // Free-text VOICE/PERSONA for AI output (e.g. "a 90s TV news anchor", "a salty
  // pirate"). Blank = the default warm-companion voice. It flavours only HOW the
  // AI speaks, never the facts (the prompt keeps every statement grounded in the
  // log). App-wide like the rest of this config. Capped in the UI so it can't
  // bloat the prompt.
  persona: string
}

// Text model tiers offered in Settings. Haiku is the default workhorse (cheap,
// fast, bounded-input jobs); Sonnet is the quality tier for config-gen /
// coaching; Opus is the top tier for anyone who wants it; Fable 5 is offered as
// a premium tier above Opus. (DESIGN §10.1.) Adding a model is a one-liner here:
// the Settings dropdown, modelLabel(), and the /ai + Catch Me Up header all read
// this list, and main passes the id straight to the API (no allowlist).
export const AI_TEXT_MODELS: { id: string; label: string }[] = [
  { id: 'claude-haiku-4-5', label: 'Haiku 4.5 — fast & cheap (default)' },
  { id: 'claude-sonnet-5',  label: 'Sonnet 5 — higher quality' },
  { id: 'claude-opus-4-8',  label: 'Opus 4.8 — top tier' },
  { id: 'claude-fable-5',   label: 'Fable 5 — premium' },
]

export const DEFAULT_AI_MODEL = 'claude-haiku-4-5'

/** The Ollama settings in force: stored values where valid, defaults elsewhere. */
export function ollamaSettings(cfg: AIConfig): OllamaSettings {
  const o = cfg.ollama ?? {}
  const port = Number(o.port)
  const ctx = Number(o.numCtx)
  return {
    port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : OLLAMA_DEFAULTS.port,
    model: typeof o.model === 'string' ? o.model : OLLAMA_DEFAULTS.model,
    numCtx: Number.isFinite(ctx) && ctx >= 1024 && ctx <= 131072 ? Math.round(ctx) : OLLAMA_DEFAULTS.numCtx,
    keepWarm: o.keepWarm === true,
  }
}

/**
 * Which provider answers. A stored choice wins. With none: Claude when a key
 * is already saved (a pre-2.0.0 setup keeps working untouched), else Ollama.
 */
export function effectiveProvider(cfg: AIConfig, claudeKeyPresent: boolean): AIProviderId {
  if (cfg.provider === 'ollama' || cfg.provider === 'claude') return cfg.provider
  return claudeKeyPresent ? 'claude' : 'ollama'
}

export interface AIBackend {
  provider: AIProviderId
  model: string         // the id sent to the provider ('' = none chosen)
  label: string         // for headers and /ai: "gemma3:4b (local)" / "Haiku 4.5"
  ready: boolean
  why?: string          // when not ready: what the player should do
  numCtx?: number       // Ollama only
  port?: number         // Ollama only
  keepWarm?: boolean    // Ollama only: the "Keep the model loaded" setting
}

/** The backend a request would use right now, and whether it can run. */
export function aiBackend(cfg: AIConfig, claudeKeyPresent: boolean): AIBackend {
  const provider = effectiveProvider(cfg, claudeKeyPresent)
  if (provider === 'ollama') {
    const o = ollamaSettings(cfg)
    return {
      provider, model: o.model, numCtx: o.numCtx, port: o.port, keepWarm: o.keepWarm,
      label: o.model ? `${o.model} (local)` : 'no model chosen',
      ready: !!o.model,
      // Said so it also fits a computer with no Ollama at all: Settings → AI
      // shows whichever step is next (get Ollama, get the model, pick it).
      ...(o.model ? {} : { why: `No AI model is set up yet. Settings → AI walks you through it: install Ollama, get ${RECOMMENDED_OLLAMA_MODEL}, and pick it (or add a Claude key).` }),
    }
  }
  return {
    provider, model: cfg.textModel, label: modelLabel(cfg.textModel),
    ready: claudeKeyPresent,
    ...(claudeKeyPresent ? {} : { why: 'No API key yet. Add one in Settings → AI, or switch to Ollama there.' }),
  }
}

// Friendly tier name for a model id (e.g. 'claude-haiku-4-5' → 'Haiku 4.5'), for
// /ai status AND the Catch Me Up recap header. The AI_TEXT_MODELS labels carry a
// trailing "— …" blurb; keep the name only. Falls back to the raw id if it's not
// a known tier.
export function modelLabel(id: string): string {
  const full = AI_TEXT_MODELS.find(m => m.id === id)?.label
  return full ? full.split(' — ')[0] : id
}

// AI output stream (LichborneAI). A first-class named stream the user can add to
// any window/panel; AI feature output routes THERE when it's open, else falls back
// to the main game window. Lives here (not in GameWindow) so PanelFrame can give
// it a real empty state without importing the game component.
export const AI_STREAM = 'lbAI'

// Friendly display label for a stream id (panel tabs + the add-stream menus).
// A game-supplied title wins; otherwise the id with a capitalized first letter —
// EXCEPT lbAI, which is client-seeded (no game title) and would otherwise be
// mangled to "LbAI" by the generic capitalize. Keep its intended casing.
export function streamLabel(id: string, title?: string): string {
  if (id === AI_STREAM) return AI_STREAM
  const raw = title ?? id
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}
export const AI_STREAM_EMPTY =
  'Lichborne AI output appears here.\n\n' +
  'Try /ai catchup to summarize what you missed while you were away. ' +
  'Set it up in Settings → AI (a model in Ollama on this computer, or your own Claude key), then /ai on.'

export const DEFAULT_AI_CONFIG: AIConfig = {
  enabled: false,        // opt-in by design (guardrail #2 — nothing leaves the machine unless enabled)
  textModel: DEFAULT_AI_MODEL,
  consent: {},
  persona: '',           // blank = default voice
}

const KEY = 'lichborne.ai'
/** The storage key, for a cross-window `storage` listener (ai/useAIEnabled.ts). */
export const AI_CONFIG_KEY = KEY
/** Fired in THIS window after every save (a `storage` event never fires in the
 *  window that wrote). Listeners re-read the config; the event carries nothing. */
export const AI_CONFIG_EVENT = 'lichborne:ai-config-changed'

export function loadAIConfig(): AIConfig {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return {
      ...DEFAULT_AI_CONFIG,
      ...parsed,
      // AI is OFF unless a stored `true` says otherwise (Sekmeht, 2026-12-27:
      // "AI settings are off by default, it's shipped this way"). No shared
      // profile ships with Lichborne, so a new install has no `ai` block and
      // gets the default; a hand-edited "yes" or 1 must not read as on either.
      enabled: parsed?.enabled === true,
      // consent must always be an object even if a hand-edited file nulls it
      consent: parsed && typeof parsed.consent === 'object' && parsed.consent ? parsed.consent : {},
      // persona must always be a string (a hand-edited file could null/retype it)
      persona: typeof parsed?.persona === 'string' ? parsed.persona : '',
      // v2.0.0: a provider that isn't one of the two reads as "not chosen", and
      // a non-object `ollama` is dropped (ollamaSettings() validates each field).
      provider: parsed?.provider === 'ollama' || parsed?.provider === 'claude' ? parsed.provider : undefined,
      ollama: parsed?.ollama && typeof parsed.ollama === 'object' && !Array.isArray(parsed.ollama) ? parsed.ollama : undefined,
    }
  } catch {
    return { ...DEFAULT_AI_CONFIG }
  }
}

export function saveAIConfig(cfg: AIConfig): void {
  localStorage.setItem(KEY, JSON.stringify(cfg))
  if (typeof document !== 'undefined') {
    try { document.dispatchEvent(new CustomEvent(AI_CONFIG_EVENT)) } catch { /* a harness with no DOM */ }
  }
}
