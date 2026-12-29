// The game's own link menus: types and the setting, shared by main (which talks
// to the game, main/gameMenus.ts) and the renderer (which draws the rows,
// renderer/gameMenus.ts). DESIGN §58.

/** When to ask the game for a clicked name's menu. */
//  - auto: GemStone IV always; DragonRealms once its server shows it has menus
//  - on:   always ask, whatever the game (how to try DragonRealms early)
//  - off:  never ask; only Lichborne's own items
export type GameMenuMode = 'auto' | 'on' | 'off'

export const GAME_MENU_DEFAULT: GameMenuMode = 'auto'

export function coerceGameMenuMode(raw: unknown): GameMenuMode | undefined {
  return raw === 'auto' || raw === 'on' || raw === 'off' ? raw : undefined
}

/** One verb the game offers for the clicked thing, ready to show and send. */
export interface GameMenuEntry {
  label: string
  command: string
  /** The game's category: `N` or `N_name` (`5_roleplay-swear`); '' when it gave none. */
  cat: string
}
