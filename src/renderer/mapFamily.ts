// Map features by game family — the ONE rule for which maps a character gets
// (v1.2.0, Sekmeht).
//
// GemStone IV gets the Lich Map only, the map that is supported there today.
// The Genie maps, the Graph map (its world view, Find, routes, room notes) and
// Da'Maps (paintings, forage notes) are DragonRealms features: their data is
// DragonRealms data, and none of it may reach a GemStone character. Every gate
// asks `hasDrMaps`, so widening or narrowing these features later is a change
// here, not a hunt through the code.
//
// An absent family reads as DragonRealms, matching gameFamilyFromCode (an
// empty shard code is DR) and the call sites that predate GemStone support.
import type { GameFamily } from '../shared/types'

/** Does this character get the DragonRealms map features (Genie, Graph, Da'Maps)? */
export function hasDrMaps(family: GameFamily | undefined): boolean {
  return (family ?? 'DR') === 'DR'
}

/** Per-character keys that only DragonRealms map views read. Profile Transfer
 *  leaves them out for a GemStone target, so DR map state never lands there.
 *  (`mapViewMode` is here because GemStone has one view, the Lich Map.) */
export const DR_ONLY_MAP_KEYS: readonly string[] = ['mapViewMode', 'graphMapPrefs', 'graphMapSet']
