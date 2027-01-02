# Appendix A — Slash Command Reference

Type `/` for the live palette; type `/help` in-game for the always-current list, or `/help <command>` for a command's exact arguments. The highlights:

**Automation**
- `/highlight add "pattern" <color>` · `/highlight edit "pattern"` · `/highlight list`
- `/trigger add "pattern" do "command"` (add `rt=now` to send without waiting for roundtime) · `/trigger new "pattern" action=webhook` (opens the editor with any action chosen: command, echo, toast, notify, sound, flash, beep, log, webhook, variable) · `/trigger edit …` · `/trigger list`
- `/alias add "hh" "health;heal"` · `/alias list`
- `/mute add "pattern"` · `/sub add "find" "replace"` (with a live before→after preview)
- `/contact add "Name" <Template>` (also `guild=`, `race=`, `gender=`, `instance=`, `status=`, `notes=`) · `/template add "Name" <color> tag="[T]"`

**Client control**
- `/mode <Name>` (bare `/mode` lists modes) · `/group on|off <Name>`
- `/panel open|close <stream>` · `/theme <name>` · `/clear`
- `/timestamps on|off` · `/log search "text"`
- `/vitals` (what the vitals bars show) · `/vitals text percent|numbers|name`
- `/compass` (settings) · `/compass on|off` · `/compass size small|medium|large` · `/compass corner br|bl|tr|tl` · `/compass backing none|subtle|solid` · `/compass dim 25` · `/compass click on|off`
- `/notices on|off` (toasts when your other characters come in, drop, or reconnect)
- `/history` (status) · `/history min N` (skip remembering commands shorter than N characters)
- `/queue` (status) · `/queue on` · `/queue off` · `/queue clear` · `/queue size N` (hold a command the game refuses during roundtime and send it when the roundtime ends, up to N typed lines at once)
- `/view` (switch Session / Overview) · `/view status` · `/view sort` · `/view set` · `/view stream` (see [Views](views.md))
- `/lich install` (which Lich install this character uses, and where that choice comes from)
- `/richstream` (which game stream you're getting) · `/richstream auto|on|off|default` (from your next connect)
- `/gamemenus` (are the game's own verbs in clicked-name menus) · `/gamemenus auto|on|off|default`
- `/log xml on|off` (write everything the game sends, time-stamped, to `Logs/raw` for a bug report; stops at logout) · `/log xml` (status)
- `/colors` (shows every named color) · `/colors add "Buff drop" #ff9040` · `/colors rename "Buff drop" "Buffs"` · `/colors remove "Buffs"` · `/colors manage` (opens the Colors tab)

**AI**
- `/ai` (status) · `/ai on|off` · `/ai key` (where to set AI up) · `/ai catchup [30m|2h|7d|1y]` · `/ai stop`
- `/sage` (open or close Sage) · `/sage ask <question>` · `/sage clear` · `/sage mode pick|chat`

**Help**
- `/help` · `/help <command>` · `/guide` (opens this guide in your browser) · `/guide <topic>` (opens it at that section, such as `/guide maps`)

**Account**
- `/simucoin` (balance + whether free coins are waiting) · `/simucoin check` · `/simucoin claim` — short form `/sc`

Notes: `edit` on any rule jumps straight to it in the editor; your real mode/group/stream/theme/template names appear as clickable chips as you type; `//text` sends a literal `/text` to the game.
