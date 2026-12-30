# Command-line niceties

The little things your fingers already know:

- **Repeat keys** — `Ctrl+Enter` re-sends your last command, `Alt+Enter` the one before, `NumpadEnter` sends what you've typed (or repeats the last if empty). Rebindable like any macro.
- **Numpad movement** — set up automatically per character: `Num8/2/4/6` = N/S/W/E, corners are diagonals, `Num5` = out, `Num0` = down, `Num.` = up. Any key you've already bound is left alone.
- **Hold commands during roundtime** — turn on **Settings → Behavior → Hold commands refused during roundtime** (or `/queue on`). When the game answers a command you typed with "...wait 2 seconds.", Lichborne holds that command and sends it again when your roundtime ends. Commands the game takes during roundtime, like `exp` or `look`, go through as usual and are never held. Under the game's "...wait" line you get a line saying what was queued and which slot it took (for example "2 of 3"), and a **Queued** chip on the command bar shows what's waiting; **Esc then Q** (or the chip's ✕) drops it. You can let up to five typed lines wait. Handy for slipping in a tend or an appraise while a script runs. Thanks to Qij for the idea.
- **Semicolon chaining** — type `n;n;e` on one line like Genie. Anything starting with `;` goes to Lich untouched; `\;` sends a literal semicolon.
- **History that survives restarts** — ↑/↓ recall per character, ↑ keeps the half-typed line you were on (↓ brings it back), and **Esc** clears the bar.
- **Just start typing** — printable keys land in the command bar wherever your focus is, so no keystrokes are lost mid-hunt.
- **Ctrl+F** searches the live game window itself — land on the latest match, walk older/newer with Enter / Shift+Enter, Esc back to play.
