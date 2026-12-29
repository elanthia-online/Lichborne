// Game menus, renderer side: the setting, and the game's verbs as menu rows
// (DESIGN §58). Main asks the game and resolves the answer (main/gameMenus.ts).
//
// The rows go BELOW Lichborne's own (gameLinks.ts), which never change or move:
// contacts, the wiki and the ids-only Look/Get/Face keep their place, and a verb
// Lichborne already lists is not repeated.
import type { CtxItem } from './components/ContextMenu'
import { GAME_MENU_DEFAULT, coerceGameMenuMode, type GameMenuEntry, type GameMenuMode } from '../shared/gameMenus'

// ── The setting (app-wide: SharedProfile.gameMenus → _shared.yaml) ───────────

export const GAME_MENU_KEY = 'lichborne.gameMenus'
/** Same-window change notice; another window's change is a storage event. */
export const GAME_MENU_CHANGED_EVENT = 'lichborne:game-menus-changed'

/** The player's choice, or undefined when they made none (B544: a stored
 *  default would keep a later change of default from reaching them). */
export function storedGameMenuMode(): GameMenuMode | undefined {
  try { return coerceGameMenuMode(localStorage.getItem(GAME_MENU_KEY)) } catch { return undefined }
}

export function gameMenuMode(): GameMenuMode { return storedGameMenuMode() ?? GAME_MENU_DEFAULT }

export function saveGameMenuMode(mode: GameMenuMode | undefined): void {
  try {
    if (mode) localStorage.setItem(GAME_MENU_KEY, mode)
    else localStorage.removeItem(GAME_MENU_KEY)
  } catch (e) { console.error('[game-menus] settings write failed:', e) }
  document.dispatchEvent(new CustomEvent(GAME_MENU_CHANGED_EVENT))
}

/** Call `cb` when the setting changes, in this window or another. */
export function onGameMenuModeChange(cb: () => void): () => void {
  const onStorage = (e: StorageEvent) => { if (e.key === GAME_MENU_KEY) cb() }
  document.addEventListener(GAME_MENU_CHANGED_EVENT, cb)
  window.addEventListener('storage', onStorage)
  return () => {
    document.removeEventListener(GAME_MENU_CHANGED_EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

export function gameMenuModeText(mode: GameMenuMode): string {
  switch (mode) {
    case 'auto': return 'Automatic: GemStone IV always; DragonRealms once its server offers menus.'
    case 'on':   return "Always ask, in either game. DragonRealms may answer with an error line if it doesn't have menus yet."
    case 'off':  return "Off: only Lichborne's own menu items."
  }
}

// ── The rows ─────────────────────────────────────────────────────────────────

// The game numbers its categories and never names them; these names describe
// what its verb list files under each.
const GROUP_NAMES: Record<number, string> = {
  1: 'Look', 2: 'Get and stow', 3: 'Use', 4: 'Move', 5: 'Roleplay', 6: 'Combat', 7: 'Group',
  8: 'Give and heal', 9: 'Talk', 10: 'Skin and bundle', 11: 'Mentor',
}
const LAST = 1000

/** Up to this many verbs are listed straight in the menu; more are grouped. */
const FLAT_MAX = 8
/** A group this small is listed rather than hidden behind a submenu. */
const INLINE_MAX = 2
/** A submenu that itself has submenus can't scroll (ContextMenu's menuClass), so a
 *  group with more verbs than this lists its named parts beside it instead. */
const NESTED_MAX = 14

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** `5_roleplay-swear` → group 5, sub "Swear". A name that only repeats the
 *  group's (`5_roleplay`) is no sub. A category that isn't a number (another
 *  game's) is a group of its own. */
function placeOf(cat: string): { order: number; group: string; sub: string } {
  const m = /^(\d+)(?:_(.*))?$/.exec(cat)
  if (!m) return cat && cat !== 'drag' ? { order: LAST - 1, group: capital(cat.replace(/_/g, ' ')), sub: '' } : { order: LAST, group: 'Other', sub: '' }
  const n = Number(m[1])
  const group = GROUP_NAMES[n]
  if (!group) return { order: LAST, group: 'Other', sub: '' }
  const sub = capital((m[2] ?? '').split('-').pop()!.trim())
  return { order: n, group, sub: sub === group || sub === 'RP' ? '' : sub }
}

function bucket<T>(list: T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>()
  for (const t of list) {
    const k = key(t)
    const b = out.get(k)
    if (b) b.push(t)
    else out.set(k, [t])
  }
  return out
}

/**
 * The game's verbs as menu rows, starting with a divider; [] when there are none.
 * `shown` holds the commands the menu already offers.
 */
export function gameMenuItems(entries: GameMenuEntry[], shown: ReadonlySet<string>, send: (cmd: string) => void): CtxItem[] {
  // For a container's item the game adds where it is (`get #1 in #2`); `#1` alone
  // already names the one item, so that is the same verb as ours.
  const bare = (cmd: string) => cmd.replace(/^(\S+ #-?\d+) (?:in|on|under|behind) #-?\d+$/, '$1')
  const placed = entries.filter(e => !shown.has(bare(e.command))).map(e => ({ ...e, ...placeOf(e.cat) }))
  if (placed.length === 0) return []
  placed.sort((a, b) => a.order - b.order)   // stable: the game's order within a group
  type Placed = typeof placed[number]
  const row = (e: Placed): CtxItem => ({ label: capital(e.label), onClick: () => send(e.command) })
  if (placed.length <= FLAT_MAX) return [{ label: null }, ...placed.map(row)]

  const items: CtxItem[] = [{ label: null }]
  for (const [group, list] of bucket(placed, e => e.group)) {
    if (list.length <= INLINE_MAX) { items.push(...list.map(row)); continue }
    const subs: CtxItem[] = []
    const plain: Placed[] = []
    for (const [sub, part] of bucket(list, e => e.sub)) {
      if (sub && part.length > INLINE_MAX && part.length < list.length) subs.push({ label: sub, submenu: part.map(row) })
      else plain.push(...part)
    }
    if (plain.length > NESTED_MAX) items.push({ label: group, submenu: plain.map(row) }, ...subs)
    else items.push({ label: group, submenu: [...subs, ...plain.map(row)] })
  }
  return items
}
