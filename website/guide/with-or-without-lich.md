# Feature Matrix: With Lich vs Without Lich

Lich is the **recommended** way to play — it unlocks the map, timers, variables, and scripting features. But Lichborne is built so a **direct** (no-Lich) connection stays genuinely usable: everything either works the same or degrades gracefully. Lichborne's **native automation is itself the no-Lich fallback** for players who don't script.

| Feature | With Lich (recommended) | Direct / no Lich |
|---|---|---|
| Connect & play | ✅ | ✅ |
| Attach to a running Lich session | ✅ | — (needs Lich) |
| Themes, fonts, accessibility | ✅ | ✅ |
| Static / Windowed Panels | ✅ | ✅ |
| Highlights · Triggers · Macros · Aliases | ✅ | ✅ (native) |
| Mutes & Substitutes | ✅ | ✅ (native) |
| Groups & Modes | ✅ | ✅ |
| Contacts | ✅ | ✅ |
| Automation Analytics | ✅ | ✅ |
| Room window | ✅ | ✅ |
| Rich game stream (clickable names) | ✅ (Lich 5.23.0+) | ❌ (legacy stream) |
| Vitals & RT/CT/aim timers | ✅ | ✅ |
| Experience panel | ✅ | ✅ |
| Session logs | ✅ | ✅ |
| Slash commands | ✅ | ✅ |
| Command history · search · numpad · semicolons | ✅ | ✅ |
| Living Tableau Experience | ✅ | ✅ (reads game text) |
| AI — Catch Me Up | ✅ | ✅ (reads your log) |
| AI — Sage (DragonRealms) | ✅ adds your full skill list, character sheet, banks and `;go2` walks | ✅ the guide, your character as the game window shows it, your rules |
| Import wizard · Transfer | ✅ | ✅ |
| Moons Experience | ✅ (with `;moonwatch`) | ❌ waits for the moonwatch feed |
| Spell Monitor Experience | ✅ | ✅ |
| Injuries Doll Experience | ✅ | ✅ |
| Graph map (the hand-drawn map, with map walking) | ✅ | ✅ (download the maps from the map) |
| Lich Map · Graph's Find, world view and `go2` walking | ✅ | ⚠️ need Lich installed for its map; `go2` needs Lich running |
| Variables · Scripts · Profiles (Lich Dashboard) | ✅ | ❌ (Lich only) |
| Spell/buff timers, `go2` walking, repository | ✅ | ❌ (Lich only) |

*Legend: ✅ works · ⚠️ works in a reduced form · ❌ needs Lich. More detail in [Appendix B](lich-or-direct.md).*

*This table is about Lich, not the game. Some rows (the Graph map, Moons, Spell Monitor, Injuries Doll) are DragonRealms-only, and GemStone IV characters get their own Effects, Encumbrance and Creatures panels. See [DragonRealms and GemStone IV](games.md).*

> **A note on Lich-powered data.** Some features draw on things only **Lich** provides — the **map data**, community **scripts** (like `moonwatch`), Lich's **`drinfomon`** game-state modules, and **DRStat** variables. **Anything that relies on those may be reduced, degraded, or simply unavailable on a direct (no-Lich) connection** — and can also be affected if the underlying Lich script or a future Lich version changes. Lichborne always tries to degrade gracefully (fall back or hide, never crash), but if a feature depends on script- or Lich-provided data, treat full functionality as a **Lich** thing.
