// passwords — the saved-account-password store, encrypted at rest (see
// secureStore.ts for how, and for what happens when the system can't encrypt).
//
// One JSON file at {userData}/passwords.json (outside the repo/install tree),
// keyed by ACCOUNT — not character, since multiple characters share an account
// (which is also why deleting a character profile leaves its password alone).
// Consumers: the `password:*` IPC handlers in main.ts (the launcher/wizard
// prefill and login credentials), and main-side features that pull the password
// themselves without it crossing IPC at all (the SimuCoin runner).
import { createSecureStore } from './secureStore'

const store = createSecureStore('passwords.json', 'password')

export const savePassword = (account: string, password: string): Promise<void> => store.save(account, password)
export const loadPassword = (account: string): Promise<string | null> => store.load(account)
export const deletePassword = (account: string): Promise<void> => store.remove(account)
