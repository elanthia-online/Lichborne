// useLocalModelLight — is the local model in memory, live (v2.0.0, DESIGN §10.5).
//
// For the light in Sage's footer: green when the model is loaded and ready,
// amber while it loads, red when it isn't in memory. The state lives in
// aiClient.ts (which also hears every request start and end); this file is
// only the React subscription, kept out of aiClient so that module stays free
// of React. The snapshot is a cached string (pitfall #129).
import { useSyncExternalStore } from 'react'
import { getLocalModelLight, subscribeLocalModelLight, type LocalModelLight } from './aiClient'

export function useLocalModelLight(): LocalModelLight {
  return useSyncExternalStore(subscribeLocalModelLight, getLocalModelLight, getLocalModelLight)
}
