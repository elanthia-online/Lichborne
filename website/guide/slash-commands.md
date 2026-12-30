# Slash commands

Type `/` in the command bar and a completion **palette** opens, listing every client command with what it does (**Tab** completes, **Enter** runs, **Esc** closes). It's the fastest way to configure things without opening an editor:

![The command palette open over the game window after typing /high](../public/img/shots/slash.webp)

`/highlight add "goblin" red` · `/mute add "swirling fog"` · `/sub add "a musty odor" "STINK"` · `/contact add "Bob" Friends` · `/alias add "hh" "health;heal"` · `/trigger add "fully rested" do "stand"` · `/mode Hunting` · `/panel open thoughts` · `/theme parchment` · `/log search "wedding"` · `/clear`

Client commands **never reach the game** — a typo gets a hint instead of leaking to DR, and `//` sends a literal `/` line. Extras are written `key=value` (`mode=regex`); a value only one option has can be typed alone, so `/highlight add "dove" regex` works too. Type `/help` for a plain-language overview, or `/help highlight` (or any command) for its exact arguments. `/guide maps` opens this guide in your browser at that section. Rules made this way are identical to editor-made ones. Full list in [Appendix A](slash-command-reference.md).
