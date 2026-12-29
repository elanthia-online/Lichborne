// aiKeys — encrypted-at-rest store for the BYOK AI API keys (DESIGN §10, v0.16.0).
//
// One JSON file, {userData}/ai-keys.json, keyed by AI capability
// (`text` / `embeddings` / `image`) rather than by account — the same
// secureStore.ts as passwords.ts, in its own file so AI keys never mingle with
// account passwords. Consumed only by ./index.ts (the AI IPC handlers), which is
// the single place a decrypted key is ever read; the key is handed straight to
// the provider client and only the boolean `aiKeyStatus()` map crosses IPC.
//
// Invariants: never expose getAIKey() over an IPC handler; and note that
// setAIKey() saves nothing and getAIKey() resolves null when the system can't
// encrypt — callers must treat "no key" as the normal degraded state, not an
// error. The Settings panel re-queries after a save and reports a key that
// wasn't kept (B595).
import { createSecureStore } from '../secureStore'
import type { AICapability, AIKeyStatus } from '../../shared/types'

const store = createSecureStore('ai-keys.json', 'AI key')

export const setAIKey = (cap: AICapability, key: string): Promise<void> => store.save(cap, key)
export const getAIKey = (cap: AICapability): Promise<string | null> => store.load(cap)
export const clearAIKey = (cap: AICapability): Promise<void> => store.remove(cap)

export function aiKeyStatus(): AIKeyStatus {
  const saved = store.keys()
  return { text: saved.includes('text'), embeddings: saved.includes('embeddings'), image: saved.includes('image') }
}
