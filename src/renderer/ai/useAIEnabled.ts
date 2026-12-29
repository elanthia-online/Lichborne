// useAIEnabled — is the master "Enable AI features" switch on, live (v2.0.0, DESIGN §10).
//
// For surfaces that must appear and disappear with the switch: Sage's app-bar
// button, its popup, and its place on the Experiences shelf and in the + menu
// (Sekmeht, 2026-12-25: with AI off, Sage must not be reachable at all).
//
// The switch lives in localStorage (aiConfig.ts). saveAIConfig announces a
// change in its own window; another window hears the `storage` event. The
// snapshot is a cached boolean, re-read only when one of those fires
// (pitfall #129: getSnapshot must not compute a fresh value per call).
// Kept out of aiConfig.ts so that module stays free of React.
import { useSyncExternalStore } from 'react'
import { loadAIConfig, AI_CONFIG_EVENT, AI_CONFIG_KEY } from '../aiConfig'

let cached: boolean | null = null
const listeners = new Set<() => void>()
let wired = false

function refresh(): void {
  const next = loadAIConfig().enabled
  if (next === cached) return
  cached = next
  for (const l of listeners) l()
}

function wire(): void {
  if (wired) return
  wired = true
  document.addEventListener(AI_CONFIG_EVENT, refresh)
  window.addEventListener('storage', e => { if (e.key === AI_CONFIG_KEY || e.key === null) refresh() })
}

/** The switch right now (for code outside React). */
export function aiEnabledNow(): boolean {
  return loadAIConfig().enabled
}

export function useAIEnabled(): boolean {
  return useSyncExternalStore(
    cb => { wire(); listeners.add(cb); return () => { listeners.delete(cb) } },
    () => { if (cached === null) cached = loadAIConfig().enabled; return cached },
  )
}
