# Lichborne — User Guide

*Your friendly primer for getting Lichborne up and running, and making it your own.*

Welcome! Lichborne is a modern DragonRealms and GemStone IV client for Windows, Linux, and macOS. Whether you're brand new or you've been playing since Wrayth was called StormFront, this guide walks you from **download** to **fully set up** — and then tours everything the client can do. You don't need to read it front to back; jump to what you need using the contents below.

> **Stuck or something looks wrong?** Come say hi on **Discord**. The invite is inside Lichborne: [download it](#getting-started) first, then choose **Help → Discord**. (**Help → About Lichborne** shows your version, which is handy to mention.) We're a friendly bunch and love a good bug report.

> ℹ️ **Heads up:** this guide was **written with the help of AI**, so it may contain the occasional mistake or a detail that's drifted out of date. If something here doesn't match what you see in the app, trust the app — and please let us know on Discord (**Help → Discord** in the app) so we can fix it.

---

## Contents

- [What is Lichborne?](#what-is-lichborne)
- [What's New in the Latest Version](#whats-new-in-the-latest-version)
- [On the Horizon (Roadmap)](#on-the-horizon-roadmap)
- [Getting Started](#getting-started)
  - [1. Install](#1-install)
  - [2. Set up Lich (recommended)](#2-set-up-lich-recommended)
  - [3. Log in](#3-log-in)
  - [3b. Or: attach to a running Lich](#3b-or-attach-to-a-lich-thats-already-running)
  - [4. One-time in-game setup](#4-one-time-in-game-setup)
- [Connecting & Playing Your Whole Team](#connecting--playing-your-whole-team)
- [Feature Tour](#feature-tour)
  - [DragonRealms and GemStone IV](#dragonrealms-and-gemstone-iv)
  - [Views: Session and Overview](#views-session-and-overview)
  - [Your layout: Static vs Windowed Panels](#your-layout-static-vs-windowed-panels)
  - [Themes & accessibility](#themes--accessibility)
  - [Automations: highlights, triggers, macros, aliases](#automations-highlights-triggers-macros-aliases)
  - [Mutes & Substitutes](#mutes--substitutes)
  - [Groups & Modes](#groups--modes)
  - [Automation Analytics](#automation-analytics)
  - [Contacts](#contacts)
  - [Looking things up on the wiki](#looking-things-up-on-the-wiki)
  - [Maps](#maps)
  - [The Room window](#the-room-window)
  - [The game stream: rich or legacy](#the-game-stream-rich-or-legacy)
  - [Vitals & timers](#vitals--timers)
  - [The Experience panel](#the-experience-panel)
  - [Session logs](#session-logs)
  - [Slash commands](#slash-commands)
  - [Lichborne Experiences](#lichborne-experiences)
  - [AI: local models, Catch Me Up and Sage](#ai-local-models-catch-me-up-and-sage)
  - [The Lich Dashboard](#the-lich-dashboard)
  - [Coming from another client](#coming-from-another-client)
  - [Transfer a setup between your characters](#transfer-a-setup-between-your-characters)
  - [Command-line niceties](#command-line-niceties)
  - [Free SimuCoins, claimed for you](#free-simucoins-claimed-for-you)
- [Feature Matrix: With Lich vs Without Lich](#feature-matrix-with-lich-vs-without-lich)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Getting Help](#getting-help)
- [Appendix A — Slash Command Reference](#appendix-a--slash-command-reference)
- [Appendix B — Lich vs Direct, in depth](#appendix-b--lich-vs-direct-in-depth)
- [Appendix C — Where your settings live](#appendix-c--where-your-settings-live)
- [Appendix D — Troubleshooting & known limits](#appendix-d--troubleshooting--known-limits)

---

## What is Lichborne?

Lichborne is a DragonRealms and GemStone IV client inspired by **Wrayth**, **Genie**, and **Frostbite** — built for players who've had opinions about all three. If you've used any of them, you'll feel at home in minutes.

A few ideas shape everything:

- **It's a beautiful window onto the game, and a great place to configure it.** Lichborne owns how the game *looks and feels* — themes, panels, maps, contacts, your highlights and macros, and a growing set of graphical "Experiences." It works hand-in-hand with **Lich** (see below) rather than replacing it.
- **Your setup follows you.** Every panel move, color tweak, and contact edit saves automatically to plain files you own. Restart, switch characters, or move to a new PC — it's all exactly where you left it.
- **Lich is recommended, but not required.** Lichborne shines brightest connected through [Lich5](https://github.com/elanthia-online/lich-5), which unlocks maps, spell timers, variables, and scripts. But you can connect **straight to the game** with no Lich at all, and Lichborne stays genuinely usable — the features that need Lich simply fall back gracefully. See the [Feature Matrix](#feature-matrix-with-lich-vs-without-lich).

**Current state:** Lichborne reached **general release** with 1.0.0 — the core experience is solid and still improving fast. It runs on **Windows (x64)**, **Linux (deb, rpm or AppImage)** and **macOS (Apple Silicon)** — see [Install](#1-install) for the per-platform notes.

---

## What's New in the Latest Version

**v2.0.0**

- **AI on your own computer.** AI can now run on a model installed in [Ollama](https://ollama.com) on your computer (Windows, macOS or Linux): free, and nothing you play is sent anywhere. Pick it in **Settings → AI**. A Claude API key still works if you prefer one. See [Setting AI up](#setting-ai-up).
- **Sage, a helper you can ask.** Click the chat icon in the app bar (or type `/sage`) and ask in plain words: how something in Lichborne works, what is going on with your character, where the nearest bank is, what's on F5, why a highlight didn't fire. It opens on **Pick a question** (topics, then questions, each read from exactly the data it needs), with **Free chat** one click away. It answers from the guide, your character, Lich, the map data and your own rules, and its answers come with buttons you can act on. For DragonRealms characters for now. See [Sage](#sage).
- **Sage in the Overview answers about all your characters.** "Is anyone hurt?" or "What is Agan holding?" from one place. See [Sage](#sage).
- **Sage reads your session log.** "What am I doing?" looks at the last 5 minutes, newest first; "What have I done in the last hour?" shows exact counts (deaths, ranks gained, hits taken, who spoke).
- **gemma3:4b is the recommended model.** It is what Lichborne is built and tested with, and Settings → AI shows the one command that gets it. See [Setting AI up](#setting-ai-up).
- **Everything Sage can read is listed** in the [AI data catalog](Lichborne-AI-Datacatalog.md), generated from the code.
- **Sage builds rules and finds places.** Ask for a trigger that posts to Discord and it picks the Webhook action and opens the editor on it. Ask what to hunt and each hunting ground comes with its own walk command. Ask where something is and the nearest one is named first.
- **Sage knows what dr-scripts knows.** With Lich's dr-scripts on this computer, Sage looks things up in their data files: what heals your wounds and where the herb is sold, what a recipe takes, what a script setting does, your town's coin and services, what your ranks let you steal or study. See [Sage](#sage).
- **`/trigger new "text" action=webhook`** opens the trigger editor on a new trigger with any action already chosen. And a value only one option has can be typed alone: `/highlight add "dove" regex`.
- **Catch Me Up works on a local model.** A long window is read in parts and then written up. See [Catch Me Up](#catch-me-up).
- **Keep the model loaded** (optional, off by default) makes a local model answer sooner; Sage and Catch Me Up say when a model is loading. See [Setting AI up](#setting-ai-up).
- **`/guide [topic]`** opens this guide in your browser at the section you name.
- **The game's own menus on clicked names** (GemStone IV today): clicking a name also lists what the game lets you do with that exact thing. **Settings → Behavior**, or `/gamemenus`.
- **Linux: a `.deb` and an `.rpm`** beside the AppImage. See [Install](#1-install).

Earlier versions are on the [releases page](https://github.com/elanthia-online/Lichborne/releases).

## On the Horizon (Roadmap)

Lichborne is actively developed. A few things we're heading toward — directional, not promises with dates:

- **Windowed Panels becomes the default.** The floating-window layout is the future; the older docked "Static Panels" mode will eventually retire, with an automatic one-time conversion so no layout is ever lost.
- **The rich stream everywhere.** v0.21.0 takes DragonRealms' rich stream through Lich 5.23 by default (switch back with **Lich Setup → Game stream → Legacy stream**); direct (no-Lich) connections follow once it has soaked with testers. The extra detail it carries (every name linked to the exact thing it names, the whole inventory tree) is what the next Experiences build on.
- **More Lichborne Experiences.** The graphical scenes (Living Tableau, Moons, Spell Monitor, Injuries Doll) are the first of a larger set of "graphics for text players".
- **A sharper Sage.** Sage will learn to read more: your settings and layout, and your own script setup file (to say why a script isn't running right). More slash commands are coming so more of its answers are one click. GemStone IV support for Sage is planned separately. Always optional, always with a working non-AI baseline, and always privacy-first.
- **A proper Discord community** for feedback and bug reports (join from **Help → Discord** in the app).
- **Code signing**, to remove the first-install warnings (Windows SmartScreen now; Apple's paid certificate on a Mac if demand shows).

---

## Getting Started

Three steps and a one-time in-game command, and you're playing.

### 1. Install

All downloads are on the **[Releases page](https://github.com/elanthia-online/Lichborne/releases/latest)**.

**Windows:** run `Lichborne-X.Y.Z-setup.exe` — no admin rights needed. Windows may show a **SmartScreen** warning (no code-signing certificate yet); click **More info → Run anyway**. It's safe. Auto-updates with one click when a new version lands. The installer asks whether to put a shortcut on your desktop (ticked by default); when you install a newer version over an old one, a shortcut you already have stays where you put it.

**Linux, installed (recommended on Ubuntu, Debian, Mint and Fedora):** download `Lichborne.deb` and run `sudo apt install ./Lichborne.deb`, or download `Lichborne.rpm` and run `sudo dnf install ./Lichborne.rpm`. Lichborne then appears in your applications menu. Updates still arrive in the app; installing one asks for your password, and Lichborne pauses until you answer, so do it when your characters are somewhere safe.

**Linux, AppImage (any distro, nothing installed):** download the `.AppImage`, `chmod +x` it, run it. Two tips:

- **It keeps one name: `Lichborne.AppImage`.** Auto-update replaces that file in place, so desktop shortcuts and dock favourites keep working. Downloads before v0.19.7 had the version number in the name (`Lichborne-0.19.6.AppImage`); if yours does, rename it once to `Lichborne.AppImage`. Otherwise the next update switches it to the new name itself, and any shortcut to the old name stops working.
- **If it won't start on Ubuntu 22.04 or newer**, install FUSE 2, which AppImages need: `sudo apt install libfuse2t64` on 24.04, or `sudo apt install libfuse2` on 22.04. Running it from a terminal shows the FUSE error if that's the cause.

If "Remember password" is greyed out, your desktop lacks a keyring service — install GNOME Keyring or KWallet, or just type the password each session.

**macOS (Apple Silicon):** open the `.dmg`, drag Lichborne to Applications. **The first launch needs one Terminal command** — open Terminal and paste:

```bash
xattr -cr /Applications/Lichborne.app
```

Then open Lichborne normally. You won't need it again: from v0.21.1 on, Lichborne updates itself on a Mac too. If macOS instead offers **System Settings → Privacy & Security → "Open Anyway"**, that route works too.

**Why?** Apple charges $99/yr for the certificate that makes this warning go away, and Lichborne is a free project. Without it macOS quarantines the download — and on Apple Silicon it phrases that as **"Lichborne is damaged and can't be opened. You should move it to the Trash."** Nothing is damaged and nothing needs trashing: that's simply how macOS says "not notarized by Apple." The app is safe and the source is public, and once it's installed it updates itself.

### 2. Set up Lich (recommended)

**Lich** is a separate, community-maintained proxy that supercharges any DragonRealms or GemStone IV client. It's what unlocks maps, spell timers, variables, and scripts in Lichborne.

- Install it per the **[official Lich install guide](https://github.com/elanthia-online/lich-5/wiki/Documentation-for-Installing-and-Upgrading-Lich)** — Windows has a one-click installer; Linux/Mac follow the wiki's steps (Lich in `~/Lich5`, Ruby 4.0+ via rbenv or your distro).
- **Already running Lich** for Genie, Profanity, or another client? You're set — no reinstall.
- In Lichborne, open **Lich Setup** (the **⚙ Lich Setup** button on the launcher, or **Settings → Lich Setup → Open Lich Setup…**) and hit **↺ Auto-detect**. Green checkmarks mean you're good. It knows each platform's standard install spots (on a Mac, the first detect asks permission to look at your Desktop folder — that's where the wiki's install lands). If your Ruby is older than 4.0, the dialog warns you — current Lich won't start on it. On Windows, Lichborne uses `C:\Ruby4Lich5\current`, a shortcut the Ruby for Lich installer keeps pointed at your newest Ruby, so updating Ruby needs no change in Lichborne. That works for Ruby for Lich in any folder, not just on `C:`.

**One Lich for both games, or one each.** Every character uses the install you just set up, unless you say otherwise. Under **Lich install by game** in Lich Setup, set DragonRealms or GemStone IV to **Its own install** to run that game's characters from a different Lich folder (**Same as the install above** puts it back). A single character can have its own too: on its tile, ⋯ → **Edit profile…** → **Lich install**. Changes apply from the next connect, and `/lich install` tells you which install the character in front of you is using.

*Prefer no Lich? You can skip this entirely — see [Connecting](#connecting--playing-your-whole-team).*

### 3. Log in

1. On the launcher, click **+ Add account**. Enter your **account name** and **password**, then pick a **Game**: the shards are grouped under **DragonRealms** (Prime, Platinum, The Fallen) and **GemStone IV** (Prime, Shattered). Click **Next →**.
2. Lichborne lists the characters on that account for that game. Tick the ones you want and it makes a tile for each. Play both games on one account? Run **+ Add account** once for each game.
3. On a tile, choose **LICH** or **DIRECT**, then click **Connect →**. Each tile names its shard (for example *GemStone IV Shattered*).

The test instances aren't in the Game list: they mirror Prime, so pick Prime and flip the tile's **TEST** pill when you want the test server. The character keeps the same settings either way.

Once your saved characters span both games, an **All** / **DR** / **GS** filter appears on the launcher to show one game at a time.

### 3b. Or: attach to a Lich that's already running

There's a third way to connect, and it changes what closing Lichborne means.

Normally your game session belongs to the client — quit Lichborne and you log
out. But if you start Lich **headless**, the session belongs to *Lich*, and
Lichborne can simply attach to it:

```
lich --login Yourcharacter --headless 8001
```

Then in Lichborne click **⇋ Attach** in the launcher's top bar and fill in four
fields — character name, the game it's playing (filled in for you when the
character already has a tile), host (`127.0.0.1` if it's the same machine), and
the port you used. No account name, no password: the headless Lich already logged
itself in.

Why you might want this:

- **Close Lichborne without logging out.** Reopen later and pick up where you were.
- **Survive a crash** with your login intact.
- **Play from another machine** — attach to the same session from your laptop.
- **Watch a session from a second front-end** alongside the first.

Lichborne remembers the host and port, so next time it's one click on the
character's tile.

**Two things worth knowing.** *Disconnect detaches* — closing Lichborne or
clicking Disconnect leaves the session running, which is the point. But typing
**`exit`** in the game shuts the whole session down; that's Lich's own rule for
attached clients, not something Lichborne can change. And if your connection
drops, Lichborne **re-attaches by itself**, retrying for as long as you leave the
tab open.

*Use plain `--headless`. A `--genie`-flavoured headless Lich doesn't send the
state refresh on attach, so your vitals would come up blank.*

### 4. One-time in-game setup

Once you're in, run this **once**:

```
SET STATUSPROMPT
```

This tells DragonRealms to put your current state (stunned, prone, unconscious and so on) in front of every `>` prompt. Lichborne reads it for the **Unconscious** marker on the icon bar and the `$unconscious` trigger variable, which DragonRealms reports nowhere else. Your vitals and roundtime don't depend on it. If you've used Wrayth, you've likely done this already.

*(EXPBRIEF works either way — the Experience panel handles it on or off.)*

---

## Connecting & Playing Your Whole Team

- **One app, every character.** Each character is a tab. Switch with `Ctrl+Tab` or `Ctrl+1–9`.
- **Quick Send** (`Ctrl+Shift+Enter`) fires a command at *another* character without leaving the one you're on.
- **Pop a character into its own window** — right-click its tab, use the **Window** menu, or tick "open each in its own window" when bulk-connecting. It's still one app, so Quick Send and Lich coordination keep working. (You can also launch the app more than once to keep two teams fully separate.)
- **Add a character while you play.** With someone already open, **Connect** from the **+** window logs the next character in **behind you**: a dashed tab shows it connecting (click it for details or to cancel), and it arrives as a tab without pulling you away. A toast says when it's in.
- **Dropped?** The button at the right end of the top bar turns into **Reconnect** — one click logs that character back in, in the same tab, with its scrollback intact. Reconnecting a tab you aren't looking at leaves you where you are.
- **Right-click any tab** for quick actions — Reconnect, Disconnect, or move it between windows (only the choices that apply are shown). **Reconnect** works even when the character still looks connected: it logs out and back in, in one step.
- **Windows remember where you left them** — size, position, and whether they were maximized, for the main window and for any character you've moved into its own window. If a window's monitor isn't connected any more, it opens on your main screen instead.
- **⟲ Reconnect Last** on the launcher brings your whole crew back in one click. If an account already has a different character on, Lichborne asks which you want rather than bouncing anyone.
- **Team Login** logs several characters in at once (an account can have one character on at a time, across both games, so it's one from each). Tick only the accounts you want, and tick **Save this line-up as a team** to remember it. Characters log in from the top down: drag an account by its ⠿ handle, or use its ↑ ↓ buttons, to change the order, and a saved team keeps it. Saved teams appear in a **Teams** section on the logon screen and in the **+** window, and at the top of **File → Team Login** — each one shows who is on it, and a single Connect logs the whole team in, skipping anyone already playing. Afterwards the team's tabs are put in the team's order (your other tabs stay where they are); when everyone is already on, the button says **Order tabs** and does just that. In Team Login, **Edit** loads a team into the list to change it. Pin a team with the heart and it joins **Favorites** at the top; the ⋯ menu edits its name and notes, or deletes it. While the team logs in, a panel shows a tile for every character — waiting, connecting, ready, or what went wrong. **You don't have to wait for all of them:** click a ready character to choose it and press **Play** (or just double-click it), and the rest keep logging in behind you, appearing as tabs without pulling you away. The panel shrinks to a small pill in the top bar; click it to bring the panel back. A character that fails can be **retried** once the others finish. A long team run can be **stopped** part-way: whoever is connecting finishes, and the rest are skipped and listed so you can start them whenever you like.
- **Arrange your character tabs.** Drag a tab to a new spot in the top bar, or right-click it and choose **Move tab left** or **Move tab right**. Ctrl+1–9 and Ctrl+Tab follow the new order, and **Reconnect Last** brings your characters back in it.
- **Give each character a colour.** On the launcher, a character's ⋯ → **Edit profile…** has a **Color**. It marks that character everywhere: their tab, their toasts, their Team Login tile, their Overview card and their figure in the Living Tableau. Pick one of your named colours to keep it linked, or leave it on **Automatic**.
- **Know what your other characters are up to.** When another character comes into the game, disconnects, or reconnects, a toast appears in the window you're using — click it to jump to that character, even in another window. Turn these off under **Settings → Character status notifications** or with `/notices off`.

---

## Feature Tour

High-level tours of what each feature does and where to configure it. Most things live behind the buttons along the top **app bar** (Panels · Maps · Automations · Lich · Settings, with more under the **⋯** menu) or the **Experiences** shelf.

### DragonRealms and GemStone IV

Lichborne plays both games. Most of this guide applies to either one. A few panels and views read something only one game sends, so Lichborne offers them only for characters in that game:

- **GemStone IV only:** the **Effects** panel (your Buffs, Debuffs, Cooldowns and Active Spells, with time left), the **Encumbrance** panel, and the **Creatures** panel (each creature in the room with its health; click one to target it). Add them from a panel's **+** button.
- **DragonRealms only:** the **Active Spells** panel, the **Graph** map view, with the Genie maps and Da'Maps it draws, its **Map animations** and **Map walking** settings, and `#goto` (there are no hand-drawn maps for GemStone IV; the **Lich Map** is the map there, and it works for both games), and the **Moons**, **Spell Monitor** and **Injuries Doll** Experiences.
- **Different in each game:** the **Experience** panel shows skills and learning for DragonRealms, and level, experience and training points for GemStone IV. In **Edit profile…**, a GemStone IV character has a **Profession** and **Level** where a DragonRealms one has a **Guild** and **Circle**.

The character tab and the window title show each shard by its game code, the one Simutronics' login uses: **GS3** is GemStone IV Prime, **GSF** Shattered and **GST** Test (and **DR**, **DRX**, **DRF**, **DRT** for DragonRealms). The launcher tiles spell the names out.

### Views: Session and Overview

A **view** is the biggest switch in Lichborne — it decides what the whole window
shows. There are two, and you swap between them with the control in the top bar
next to the Lichborne wordmark (or `/view`, or **View → Session / Overview View**).

**Session** is the normal way to play, and the default: one character filling the
window, with the tabs along the top to move between them. Everything else in this
guide — panels, maps, automations, Experiences — lives here.

**Overview** replaces that with a grid of cards, one per character. It's built for
playing several characters at once, which in DragonRealms means several accounts.
Each card shows:

- **vitals** and a health percentage
- **what's wrong** — bleeding, stunned, poisoned, dead, webbed and so on
- **stance, hands and prepared spell**
- **roundtime and cast time**, ticking
- **the room** and who's in it with them
- **the worst active wound** (scars are healed history, so they aren't counted)
- **how the session has gone** — uptime, how long since anything happened, lines
  per minute, ranks gained, rooms visited, deaths, skills at mind lock
- **a live feed** of that character's game text — with your highlights, contacts
  and timestamps applied, exactly as the game window renders it

Every card also has a **showing** dropdown that changes which stream its feed
displays — the game window by default, or `conversation` to watch for somebody
talking to that character. It is per character, so a crafter can sit on the game
window while another watches conversation.

The grid sizes itself to how many characters you have: one fills the screen, two
split it, four go 2×2, and thirty stay readable (scrolling rather than shrinking
into illegibility). **Tile size** in Settings overrides that if you would rather
force them small or large.

Cards sit in **tab order** by default, matching the character tabs above them, so
they stay where you put them. `/view sort attention` reorders them instead so
whoever is worst off rises to the top — useful when things are busy, at the cost
of cards moving while you watch. Either way the Overview button carries a
**count** while you're in Session view, so you find out a character is in trouble
without having to be watching.

That number is **how many characters have something wrong** — not how many things
are wrong. A character who is both bleeding and stunned counts once. It counts
anything actually asking for you: Dead, Offline, Critical, Bleeding, Stunned,
Poisoned, Diseased, Hurt, Webbed, or Spoken to. **Idle** and **Mind locked** are
deliberately not counted — they are the normal states of a character you parked
and of one grinding a skill, and a number that is always lit is one you stop
reading. Both still show on the cards. It appears only while
you're in Session view — there is no point badging the view you are already
looking at — and only when the count is above zero, so a healthy roster shows no
badge at all. A character with nothing wrong reads a quiet **✓ calm** on its card
rather than a row of zeroes.

Clicking a card selects that character: the input bar aims at it and its tab
becomes the active one, while you stay in the Overview. Pick **All characters**
from the bar's **send to** button (it reads **All · 2 ▾** or the character's
name) or click empty space to aim at everyone again — every connected
card and tab lights up, so you can see exactly who a command will reach. **Double-clicking** a
card (or **Go to … 's game session** in its menu) opens that character
full-screen. Cards
are read-only on
purpose: to send a command to someone else, use **Quick Send**
(Ctrl/Cmd+Shift+Enter), which already does exactly that. While the Overview is up,
typing goes to the bar at the bottom, never to an invisible command line underneath.

**Macros in the Overview.** Macro keys do nothing here unless you turn them on,
one macro at a time: in Automations → Macros, tick **Works in the Overview**. That
key then goes to whoever the bar is sending to, one character or all of them, and
each character runs its own macro for it. Bind Num− to `exp` on all your
characters, tick the box, and one press in the Overview checks everyone's
experience. A macro with `@` types into the bar instead, so you can finish the
command before sending.

**Tuning it** — Settings → Overview, or `/view set`:

| Command | Does |
|---|---|
| `/view` | Switch back and forth |
| `/view status` | Every character and what's wrong with them, as text |
| `/view sort tab` | Stop the cards moving; keep them in tab order |
| `/view set feed=0` | Turn the text feed off (makes cards much shorter) |
| `/view set tiles=small` | Force small tiles (auto fills the space by default) |
| `/view stream conversation` | What THIS character's card shows |
| `/view set density=compact` | Tighter cards, more of them on screen |
| `/view set idle=120` | Seconds of quiet before a character reads as idle (only the game's main-window text counts; chat channels like thoughts and LNet don't, wherever they show) |

You can also hide any part of a card you don't want. One option is off by default
on purpose — **"flag when someone speaks to a character"** does a little extra
work for every connected character, so you opt into it rather than paying for it
unasked.

A couple of things worth knowing: the Overview shows the characters **in that
window**, so a character you've moved into its own window has its own switch over
there; and Lichborne always starts in Session view.

### Your layout: Static vs Windowed Panels

Lichborne shows the game plus side "panels" (streams like Thoughts, Combat, Room, Experience, Maps…).

- **Static Panels** (default) — panels sit docked in tidy zones.
- **Windowed Panels** — flip this in the **Layout** manager (**Layout** on the top bar → *Layout Manager*) and your *whole* layout floats: main text, input bar, vitals, status icons, and every panel become independent windows you can drag, resize, and **snap together** (they click flush to each other and the screen edges, with guide lines). Add as many panel windows as you like, hide a window's title bar for a compact look, and **lock** the layout when it's just right — locking hides every window's drag handle and border chrome, so a locked layout reads like the docked one. The drag handle sits *over* your content rather than taking a slice of it, so what you arrange is exactly what you get once locked. **Point at that thin strip and it opens into a readable title bar** with the window's name and its collapse (⌃) and close (✕) buttons; double-click the name to rename the window. The vitals, input and status windows show their strip only when you hover them, so it never covers the line you're typing in. A bar window is never drawn shorter than its bar, so the bars don't get cut off on a smaller screen. If the vitals / status / command bars look taller than their contents, **Fit bars to content** in the Panels manager snaps them down in one click.

Either way, **drag a stream tab along its bar to reorder it**, and add streams with a panel's **+** button. Your layout is per-character and saved across launches. *(Windowed Panels is where Lichborne is heading — see [Roadmap](#on-the-horizon-roadmap).)*

### Themes & accessibility

Open the **Theme** picker for a gallery of built-in light and dark themes, or craft your own in the **Theme Editor** (every color is adjustable). **Settings** holds font size, line height, and the accessibility options. Each setting has one short line under it; point at the small **(i)** beside its name (or Tab to it) for the full explanation. Font size is this character's game text; **Window zoom** (also Ctrl+= / Ctrl+− / Ctrl+0) scales the whole window, every window, and is remembered when you restart. The accessibility options are high-contrast, color-blind palettes, large print, and an epilepsy-safe mode that calms animations. **Settings → Text styles** gives each kind of game text its own look — a font, size, bold/italic, capitals and a text effect for room names, descriptions, speech, whispers, thoughts, bold text and your own commands (sizes are a percentage of your game font, so they follow it). Room descriptions offer only the calm effects, since a moving effect over whole paragraphs is heavy on your computer, and a row tells you when an effect with its own pale colours would be hard to read on your light theme. Everything you build or pick is yours and travels with [Transfer](#transfer-a-setup-between-your-characters).

### Automations: highlights, triggers, macros, aliases

The **Automations** window (the **Automations** button on the app bar) is home base for the client's native automation — **all of it works with or without Lich.** It's tabbed by rule type:

- **Highlights** — color words, names, or patterns wherever they appear in game text. Match a plain word, a phrase, or a full regex; choose whether it paints just the match or the whole line; give it a text color, background, bold, or a **text effect** — Glow, Shimmer, Rainbow, Pulse, Gold, Gradient, Fire, Frost, and more (animated effects hold still when epilepsy-safe mode is on). Overlapping highlights are resolved automatically (the most specific one wins per color property), so you never manage a priority list. Contact templates support the same effects — on the name, on the **tag**, or each with its own — and the template editor previews them live as you pick.
- **Triggers** — "when I see X, do Y." The action can send a command, play a sound, echo a note to a stream (which you can colour, bold, give a background or a text effect, just like a highlight), pop up a **Toast** in Lichborne, and more. **Commands wait for your roundtime to clear** before they send, so a trigger's `stand` or `attack` doesn't get thrown away mid-fight — untick **Wait for roundtime** on a command that should go immediately (Lich `;` commands never wait). Hover over any field in the editor to see what it does, and use the **$** button to insert a variable like `$health` or `$rt`. Add **gates** (only while a Group/Mode is active) and a **cooldown** so a trigger can't spam. There's a quick form (`"pattern" do "command"`) for the common case and the full editor for multi-step triggers.
  - **What a trigger can do (its actions):** **Command** sends a command to the game · **Echo** shows a message in a Lichborne window · **Toast** shows a Lichborne notification · **Notify** pops up a desktop notification, for when Lichborne is in the background · **Sound** plays a sound · **Flash** flashes the taskbar · **Beep** · **Log** adds a line to a text file · **Webhook** posts a message to a web address, such as a Discord channel webhook · **Variable** remembers a value as `$name`. A trigger can have several.
  - **`/trigger new "tiny white dove" action=webhook`** opens the editor on a new trigger with that action already chosen; fill it in and click Save. Use any action's name.
  - **Variables** in an action's text are replaced when it fires: `$line` (the line that matched), `$match`, `$1` (a regex group), `$characterName`, `$time`, `$health`, `$rt`, `$room`, `$right`, `$stunned` and the rest of the **$** menu.
- **Macros** — bind a key (F1–F12, Ctrl/Alt/Shift combos, the numpad) to a command or a whole sequence (with optional delays between steps). Put an **`@`** anywhere in the command to drop your cursor there — perfect for fill-in-the-blank macros like `get @ from my pack`.
- **Aliases** — typed shortcuts that expand as you send them: `hh` → `health;heal`. Use `$1`, `$2`, `$rest` to pass along whatever you typed after the alias.
- **Mutes & Substitutes** — two more tabs, covered [just above](#mutes--substitutes).
- **Colors** — name the colors you use again and again, like "Buff drop" or "Danger". Pick one anywhere you choose a color (highlights, trigger echoes, contact templates, groups) and it stays linked: **change the color once and everything using it changes with it.** Click the **▾** beside any color box to choose one, or start typing a color's name and pick it from the suggestions. You can also pick any color and choose **Save as a color…** from that same list. Your colors are shared by all your characters, and the tab shows what uses each one. **The Theme Editor is the one exception:** you can pick your colors there too, but a theme **copies** the color instead of following it — so the theme still looks right when you share the file with someone who doesn't have your palette. Change that color later and your highlights update while the theme keeps the shade it took; re-pick it if you want the new one.

**How to create them — two ways, identical result:**
1. **The editors** — open the tab, click **New**, fill in the fields, save.
2. **[Slash commands](#slash-commands)** — `/highlight add "goblin" red`, `/trigger add "fully rested" do "stand"`, `/alias add "hh" "health;heal"`. A rule made this way is byte-for-byte the same as an editor-made one, and `/highlight edit "goblin"` jumps straight to it.

**"Applies to" — this character or all of them.** Every rule editor has an **Applies to** switch: keep a rule on *This Character*, or flip it to **All Characters** so it applies to your whole roster (more on that just below). After a move, the editor takes you to the rule in its new home. If an identical rule already exists on the other side, Lichborne tells you instead of making a duplicate; if a *different* rule there uses the same pattern, the move is refused so neither one is lost.

Rules are saved per character (or globally), respect your [Groups & Modes](#groups--modes), and travel with [Transfer](#transfer-a-setup-between-your-characters). Drowning in rules after an import? See [Automation Analytics](#automation-analytics).

**Set one rule, every character gets it.** Switch the Automations window's scope to **All Characters** and your highlights, triggers, macros, aliases, mutes, and substitutes apply everywhere, on every account — living right alongside each character's own rules (a character's own rule wins any conflict). Already built the perfect highlight on one character? Use its **Applies to** switch to move it to *All Characters* in one click.

### Mutes & Substitutes

Two display-layer text tools, also in **Automations**:

- **Mutes** hide lines you're tired of (arrival spam, ambient weather, a chatty NPC) — drop the whole line or strip just the matched text.
- **Substitutes** rewrite matching text into something shorter or clearer (capture groups and all).

Both are per-character, respect [Groups & Modes](#groups--modes), apply everywhere by default (or pin one to a single stream like Combat), and are **display-only** — your [Session Log](#session-logs) always keeps the original. **Right-click** any game text to mute or substitute it on the spot.

### Groups & Modes

Organize your highlights, triggers, macros, and contacts into **groups**, then flip **modes** from the toolbar to turn whole sets on and off at once — one click from *hunting* to *town*. Great for "enemy colors only in PvP" or "combat macros only while hunting."

### Automation Analytics

Got hundreds of rules (especially after importing) and no idea which still matter? Turn it on from **Automations → ⋯ → Automation Analytics** (the ⋯ sits beside the ✕; it shows a dot while Analytics is on) and Lichborne shows you, per rule: which are **broken**, exact **duplicates**, **obsolete** (already covered by a broader rule), **conflicting** (two macros on one key), **do nothing**, your **heavy hitters**, and which have gone **quiet**. Each category explains itself with an example, a one-click **Delete duplicate copies** clears the cruft, and clicking a rule jumps to it. It's **off by default** and tracks nothing until you turn it on.

### Contacts

Tag player names with **colors, prefixes, and notes**. Their name then lights up everywhere it appears in game text, and you can click it for their card. Contacts respect your active **Mode** (friend colors in town, enemy colors in PvP). Group people under reusable **templates** ("Friends," "Watchlist") so recoloring a whole crowd is one edit.

**Their wiki page.** Many players keep a character page on their game's wiki: **Elanthipedia** for DragonRealms, the **GemStone IV Wiki** for GemStone. When you add a contact, Lichborne looks theirs up and fills in their **Race**, **Gender**, **Guild** (or Profession), **Instance** and **Status** (Active, Dead or Retired). Those are dropdowns on the contact, so you can set them yourself too: a check fills a field that's blank, or that still says what the wiki said last time, and never changes one you picked. **Circle** and **Notes** are yours alone. The rest of the page (relatives, and on GemStone their hometown, culture, religion, likes and dislikes…) shows under **From Elanthipedia**, with **Check again** to refresh. **Check all on …** under **+ New contact** checks your whole list at once, and `/contact wiki` does the same from the command bar. Rename a contact and the old name's page goes away, and the new name is looked up. Checking sends the names to the wiki. A GemStone character's contacts have a **Profession** and a **Level** rather than a guild and circle.

**Their PROFILE** (DragonRealms). The game's `PROFILE` shows a player's spouse and their roleplay and PvP stances. Click **Profile** on a contact's card or in the Contacts window, or choose **Profile *Name*** when you right-click them, and the reply fills those in (plus their race, guild and circle if they show them). Typing `profile Name` yourself does the same. They're read-only, since only the game can change them.

**The card** you get by clicking a contact's name shows who they are in one line ("Human Cleric · Circle 200", with *Retired* if they are), their spouse and stances once read, when you last saw them, and buttons for their wiki page, **Profile** and **Edit contact**.

### Looking things up on the wiki

Right-click a creature, an item, a person, or any word in the game window or a stream panel, and choose **Look up on Elanthipedia** (DragonRealms) or **Look up on the GemStone IV Wiki** (GemStone). The best page opens in your browser: the thing's own page, or for a long name like "red bear orc raider" the closest one ("Orc raider", and Lichborne says so, with the full-name search one click away), or the wiki's search when there's no page. For a person it opens their character page when they have one on your instance. Or type `/wiki` and what you're after: `/wiki agresh bear`. Nothing is sent to the wiki until you ask.

### Maps

Open the **Maps** button for two map views. Both track your current room live and are best with Lich (see the notes below each).

**Which one opens first.** The first time you open the map, Lichborne starts you on the one that works for you: the **Lich Map** if Lich is on your computer, otherwise **Graph**, which needs no Lich and downloads its maps in one click. A map that's missing something has a greyed button; click it anyway to see what it needs and the button to add it. After that, the map remembers whichever view you last picked.

**Lich Map — native, zero setup.** Lichborne reads Lich's built-in map **artwork** straight out of your Lich installation's `maps` folder — so once your [Lich path is set](#2-set-up-lich-recommended), it just works. It shows the real map image with your current room highlighted, and it's the **most reliable tracker** because it matches by room **id**. Tip: turn on DragonRealms' room-number display (so room titles show a number like `[Town Square] (12345)`) and your marker stays locked on.

**Graph — the hand-drawn map (DragonRealms only).** Graph draws hand-made maps of DragonRealms, one zone at a time, with every room placed by hand. It follows you as you walk and switches zones as you cross boundaries, with a pulsing "you are here" ring that's easy to find. It can draw two sets of maps: **Da'Maps**, Damiza's own maps (side maps folded into their towns, extra rooms, and painted pictures on the maps she has painted), and the community **Genie maps** from [github.com/GenieClient/Maps](https://github.com/GenieClient/Maps). It draws Da'Maps when they're on your computer and the Genie maps otherwise. (Until v1.2.0 these were separate **Genie Maps** and **Da'Maps** views; if you used either, your character opens Graph now.) The first time, the screen says **The Graph map needs its maps**: click **⇩ Download maps** and Lichborne fetches both sets into its own folder and opens the map when it finishes. If you already keep Genie's maps somewhere, click **Use a folder…** instead. To get newer maps later, point at the map, click the small **⚙** in its bottom-right corner and choose **Update maps**: each set is replaced with a fresh copy only once the new one has downloaded, and a folder you picked yourself is never changed. With **Lich's map** on your computer Graph does much more (your exact room, Find, the world view, walking with `go2`); that part is described below.

**Rooms are color-coded by what they are — and each color has its own tiny animation** so you can recognize a room type at a glance without reading the legend:

- 🟡 **Shops** glint with gold along their edge
- ❤️ **Healers** pulse with a heartbeat
- 💧 **Water** rooms ripple outward; **underwater** rooms bubble upward
- 🍃 **Lumber** rooms drop leaves
- ⛏️ **Mining** rooms shower rusty dirt
- ✦ **Guildmaster / stat-trainer** rooms rise with XP particles
- 🌀 **Transports** swirl with magical motes

…and more. Arcs between rooms are colored by exit kind (cardinal / climb / door), and floating labels mark landmarks. A **legend (▤)** spells out every color and glyph. The room effects are controlled by the **Map animations** setting (Epilepsy safe mode always stops them), which is off by default; turn it on for a livelier map. Either way, the map follows you instantly as you move, and the ring marking where you are keeps pulsing, on this map and the Lich map alike (**Epilepsy safe mode** stops the pulse).

**Getting around:** **left-click** a room to pin its route on the map (study it, no walking); **right-click** to actually walk there. On the Lich Map, and on Graph for a room Lich knows, Lich's `go2` walks you. Otherwise Lichborne walks you itself, one step at a time: the moves echo in your game window, each step waits for the game to show the room before the next goes out, and if a step fails (a shut door, you need to stand) the walk stops and tells you which step and why. A few spots that need a Genie script stop in the room before, with a note on what to do. The line under the map shows where you're headed, with **■** to stop, and taking a step yourself stops it too. Type `#goto bank` (a room's note) or `#goto 302` (its number) in the command bar to walk there on the map you're on. The walk options are in **Settings → Behavior** (**Map walking**): steps ahead, a pause after each room, retry a failed step once, and whether each step shows in the game window. Cross-zone exits are marked **↗**: left-click to peek at the neighbouring zone, right-click to walk through (the map switches only once you've truly arrived, never racing ahead). Hover any room for its id, exits, category, and a preview of the path you'd take.

**Graph with Lich's map — the two maps joined.** The Genie maps know where every room is drawn. Lich's map knows the room numbers, what is in each room and how to get there. When Lich's map is on your computer (it comes with Lich), Graph puts the two together. Without it, **World** and **Find** are greyed out and say why, and everything above still works. It works on a direct connection too; only `go2` walking needs Lich running.

**Da'Maps and its paintings.** Damiza's maps come from her own repository on GitHub, so they are fixed and added without a new Lichborne; **Update maps** gets the latest. A map she has painted (roads, bridges, roofs) shows its picture under the rooms. Each picture is downloaded the first time you open its map, and **Paintings** under ⚙ → Layers turns them off. The pictures are tuned for your theme: brightened on a light one so roads, paths and water stay easy to tell apart, and lifted and sharpened on a dark one so walls, roofs and brickwork are crisp. The sharpening is matched to your screen (gentler on a 4K monitor, where the painting is drawn larger), and follows the window if you drag it to another monitor. Rooms on a painted floor get a dark rim and a pale edge so they stand out. When you open a painted floor the rooms are drawn first and the picture follows; the first time in a session that takes a few seconds, and after that it is quick. A map with more than one floor shows **Floor: Ground -1 +1** on the bar; a map opens on its ground floor, and switching floor keeps where you were looking, since the floors are drawn one above the other. Rather use the Genie maps? Under ⚙ → Map data, **Drawn from** switches between the two for this character. What you **FORAGE** in a room while Graph is open is remembered and listed on that room's card as **Foraged**; left-click the room and **Clear finds**, in the side panel, forgets that room's list.

**When the maps update.** Lich's map, Lich's data files and the Genie maps all get updated often. An open map notices: when Lich loads a new map, when you switch map views, when you come back to the window, and (for the Graph map's Find) when you click into the Find box. It re-reads only what changed. Lich updates its files from its repository as it starts, which can be after the map has already read them; if something new doesn't show up yet, press **↺** on the map toolbar. It re-reads everything from disk: Lich's map, and on Graph the Genie maps and Lich's data files too. **Update maps** (under the map's **⚙**) is different: it downloads the latest Genie maps and Da'Maps.

The row above the map picks which map you see. The line under the map is for finding things: the Find box, then **Go ▸** and what Find found (and a Genie walk in progress). The Find box searches forage, hunting grounds, shops, services, crafting and training places, Lich's room tags (**Lich tag**) and the drawn maps' Genie aliases (**Genie alias**: type "Mauriga" to find Mauriga's Botanicals). What's drawn on the map is under the **⚙** in the bottom-right corner, with the A− / A+ text size buttons. It has two levels, switched at the left of the top row:

- **Zone** is one map, with more on top when Lich's map is there:
  - **Your marker is placed by room number**, so it can't land on the wrong one of forty rooms with the same name.
  - **Find.** Type what you're after ("jadice flower", "rats", "bank", "gem shop crossing") and pick it from the list. Every room that has it lights up, the rest of the map dims, and the line under the map says how many there are and which is nearest. Something found in many towns is one line ("Gemshop · 17 towns"): pick it to light them all, or click **▸** (or press →) to pick one town; adding the town to what you type ("gemshop crossing") goes straight there. Results on the map you're on come first, the letters you typed are in bold, and a near miss ("jadise") shows the closest spelling. Click into the empty box to see your recent finds. It knows forage items, hunting grounds (with rank ranges where Lich's files give them), town services, shrines, mining and lumber areas, and climbing and swimming spots. Click the ✕ on the name to stop.
  - **Go ▸** (beside the name you found) has Lich walk you there with `go2`: to the nearest one if there are several, judged by Lich's own route times. It needs a Lich connection, and Lich has to know where you are (move or LOOK if it's greyed out). Type `;k go2` to stop.
  - The **⚙** in the bottom-right corner (it brightens when you point at the map) opens **Graph settings**. Under **Layers** are the switches. **Lich links** draws dashed lines for ways Lich knows that Genie doesn't draw. **Rooms beyond the map** frames a room that leads to rooms Lich has mapped past the edge of this map and puts how many on its corner. **"?" rooms** puts a dashed outline and a **?** on rooms that aren't matched to Lich's map (Lich may still have some of them: when two rooms look the same, Lichborne leaves it unmatched and doesn't guess). **Paintings** (on Da'Maps) shows the painted picture under the rooms. A tick means it's on, and a dot on the ⚙ means something is switched off. Under **Map data** are **Update maps**, when each set of maps was last updated, which set is drawn, and the choice to use your own Genie folder.
  - The zone list, ◆ (follow me), ⊡ (fit) and ▤ (side panel) are on the same bar.
  - **Opening a map** works the same however you do it (the zone list, a bubble on World, **Elsewhere**, or an exit marker to another map). Your own map shows where you are and follows you. Any other map keeps the zoom you were using and centres on its rooms (the very first map you open fits the whole map). **⊡** fits a map whenever you want to see all of it, and **◆** brings you back to yourself.
  - **Point at a room** for a quick card: its Lich room number, its Lich tags, what's there sorted by kind (Services, Hunting, Training, Gathering, Forage), your note and what you've foraged there. It's the same information the side panel shows, so you don't have to click a room to see what's in it; clicking just pins that card beside the map, with its links and buttons.
  - **The bar's buttons**, after the map list: the target (take me to my room, and follow me as I move), the corners (show the whole map), and the side panel. The **⚙** in the map's bottom-right corner holds the layers and **Update maps**.
  - **Click anything on a room's card to find it everywhere.** Forage, your finds, a shop's goods, services, hunting, training and crafting places are links: click one and every room that has it lights up (jadice flower lights the forage rooms AND every shop selling it, by dr-scripts' lists, never by Lich's tags), and **Go** in the footer walks you to the nearest. One of your own finds that isn't in dr-scripts' lists is plain text. Lich tags and Genie aliases still walk you instead.
  - **Found** lists every room of what Find is showing (picking something in the Find box opens the side panel on it), grouped by map: your map first, the nearest marked, five rooms per map ("and 120 more on this map" when a town has lots). Click a room's name to open it on the map, or **Go ▸** to walk there.
  - **Places** lists every room you've written a note about, by map, with the note under it: open one, or **Go ▸**. Notes are shared by all your characters, so this is everyone's list of bookmarks.
  - **■ for every walk.** Whatever started a walk (right-click, Walk here, Go, a tag, Found, Places), the footer shows where you're headed with **■** to stop it, including when Lich's go2 is doing the walking.
  - **The side panel.** **Left-click a room** (the one you're standing in too), or click the side panel button on the bar, and a panel opens beside the map: to the right when the map is wide, underneath when it's narrow, so it never covers the map. Its tabs run along its bottom edge, like every other Lichborne panel: **Room**, **Notes**, **Found** (while Find is showing something), **Places** and **Legend**. **Room** shows the room you clicked, or with none clicked the room you're in. Its name is drawn the way your game window draws room names, so your Room name text style, colours and highlights apply. Under it are the room's three numbers, Lich's first: **Lich** (Lich's room number, the one `;go2` and scripts use), **Genie** (the Genie room id, the one `#goto 130` uses; on Damiza's maps it's the same number for every room taken from Genie's) and **Game** (the game's own number); click any of them to copy it. **Walk here ▸** (small, beside the numbers) walks you to the room, the same as right-clicking it; point at it to see how (Lich's `;go2`, or a route). In the room you're standing in there's no button: the panel's heading says **You are here**. A **Genie alias** is a link that walks you there too, which is what typing `#goto <alias>` does. Below that are **Lich tags**, the room's own tags in Lich's map: the words `;go2` and dr-scripts know it by, as a **Genie alias** is the word Genie's `#goto` knows it by. Click a tag (connected through Lich) to send `;go2 <tag>`: it takes you to the *nearest* room with that tag, which may be another one (point at a tag for a reminder). **■** in the footer stops it (go2 doesn't stop to ask, even for a far one). Forage items are left out of this row. **Genie aliases** come right under them and are drawn the same way, as small chips; on the hover card they're just labels. The line under the room's name gives the map and which set you're looking at: **Da'Maps** or **Genie Maps**, as set by **Drawn from** in Graph settings. Under the map line, **Description** unfolds the game's description of the room (from Lich's map). Then the room's rows, all from dr-scripts' data files (the lists the community keeps up to date; Lich's own tags stay in the Lich tags row): **Services** (guild leaders with their names, the town's **Empath (healer)**), **Sells** (what a shop sells and the price it asks, in that province's coin, first dozen then **Show all**), **Crafting** (by craft: work orders and the NPC who gives them, anvils, looms, braziers and the like, where to buy supplies and tools), **Hunting** (with the ranks a ground suits), **Training** (a bulleted list of what you can train there, like "Climb the oak tree (Athletics 30+)" or "Attunement"), **Gathering**, **Forage** (what dr-scripts' forage list says grows there: a count and the first dozen as a bulleted list; **Show all** lists the rest) with what you've **Foraged** yourself under it, bulleted too (**Clear finds** forgets that). Above the exits, **Environment** says whether the room is **Indoors**, **Outdoors** or **Aboard ship** (from Lich's map, so not on a "?" room). Point at a row's name to see where it comes from. **Notes** is a box to type whatever you want to remember about that room. **Legend** is about what's on screen: it names the maps being drawn (Da'Maps or Genie), explains the room colours and lines on this floor, and lists each layer that is switched on. Close it with **✕** or **▤**; it remembers whether it was open. (Left-click also pins the route to that room, as before.)
  - **Notes** are saved as you type. They show as the first line of the room's card, are shared by all your characters, and travel with **Transfer** (tick **Room Notes**).
  - **Right-click a room to go there.** If you're connected through Lich, Lich's `go2` walks you, across maps too (type `;k go2` to stop it). For a **?** room, `go2` takes you to the nearest room Lich knows and Lichborne walks the last steps itself; if you're standing in a **?** room, it first walks you out to one Lich knows. The line under the map shows which leg it's on, with **■** to stop, and it keeps going if you close the Maps window. The room card says how it will get you there ("go2, then 3 steps"). Without Lich, Lichborne walks you step by step on the map you're on. (The go2-then-walk idea is Damiza's, from Da'Maps.)
- **World** shows every map as a bubble where it really sits in Elanthia, on a drawing of the five provinces.
  - **The circles.** Each bubble is one Genie map: the more rooms it has, the bigger it is, and its colour is its province. The big faint circles are islands, with the island's town on top. The green rings are you.
  - **The lines** are roads between towns, one line for each pair. A town's own gates, tunnels and temple count as part of the town, so the roads inside a town only appear once you zoom in. Boats and other rides (named, like the *Skirr'lolasu*) are thin dashed curves; a swim or climb that needs Athletics is a blue dashed line. Point at a map to see every one of its own connections, portals included.
  - **The key** along the bottom says what each circle and line means.
  - The **⚙** in the bottom-right corner turns parts of the world off and on: Roads, Boats & rides, Side maps, Town names, Map names, Water & regions, Provinces and the Key. **Side maps** starts off, for a clean picture of just the towns and the big maps; turn it on to see the small maps round each town (gates, tunnels, temples). Everything else starts on, and your choices are kept for that character.
  - Point at a map to see how many zones away it is and in which direction, and click it to open it. The Find box lights up the maps that have what you're looking for. Scroll to zoom (zooming in spreads the maps apart, town names appear, and further in each map shows its name), drag to move, and click a place name to open its Elanthipedia page. Maps with no place on the land (event grounds, arenas) are under **Elsewhere**.

Lich's map doesn't have every room the Genie maps do (about one in six is missing, mostly places Lich hasn't mapped and mazes of identical rooms). Those are the **?** rooms: you can still see them, hover them, read their description in the side panel (taken from the map itself) and walk to them. The world's layout follows Elanthipedia's Zone map and Travel map; it's a picture of the world, not a survey, so treat "3 zones away" as a guide.

*(The Lich Map needs Lich's map data; Graph needs only its own maps and uses Lich's when it's there. Coming from Genie? Point Graph at your Genie Maps folder with **Use my own Genie folder…** under the map's ⚙.)*

### The Room window

A **Room** panel that reads like the game itself — title, description, "You also see…", and "Also here:" lines, always visible and never scrolling away — plus a clickable **"Obvious paths: north, east."** line and a small ⚔ count when creatures are present. Your contact colors, highlights, and mutes paint it exactly like the main window.

In the "You also see" line, a **dead** creature is greyed and not bold, a **sleeping** one is in italics, and a **prone** one is underlined. Hover the ⚔ count for a summary and what each look means.

The **compass** in the corner of the game window lights up the exits from your room. In **Settings → Layout** you can hide it, resize it, move it to another corner, give it a backing so it reads over busy text, set how faint the unavailable exits are, and turn on **click to walk** (click an arrow to go that way — unlit ones too, for exits a spell has hidden). `/compass` does the same from the command bar.

### The game's own menus on clicked names

In **GemStone IV**, clicking a creature, item or person also lists what the game itself lets you do with that exact thing, under Lichborne's own items: inspect, read, wave, give, combat maneuvers, roleplay verbs and more. Long lists are grouped (Look, Use, Roleplay, Combat…). If the game has nothing to offer, or doesn't answer, you get Lichborne's items alone. Verbs that open one of the game's own dialog windows aren't listed, because Lichborne doesn't draw those windows.

**DragonRealms** will join in by itself when its server starts offering menus; until then its menus are unchanged and nothing extra is sent. To try it early, type `/gamemenus on` and click a name (if the game doesn't know the request, it may answer with an error line; `/gamemenus default` puts it back).

**Settings → Behavior → Game menus on clicked names**, or `/gamemenus auto|on|off|default`. It applies to all characters.

### The game stream: rich or legacy

DragonRealms has two versions of its game stream: the **legacy** one every client has always read, and a newer **rich** one, made for the Saga client. Lich 5.23.0 takes the rich one from the game. Lichborne reads both, and with Lich 5.23.0 or later it asks Lich to pass the rich one through.

**What the rich stream adds:**
- **Clickable names.** Click a creature, an item or a player in game text (main window, stream panels, the Room panel) for a small menu: **Look** and **Face** for creatures, **Look** and **Get** for items, and for players **View contact card** (or **Add as a contact**) and **Profile *Name*** first, then **Say to…**, **Whisper to…** and **Look** (plus **Touch** for empaths). Edit and delete a contact from their card. On the rich stream a contact's name opens this menu too; on the older stream it opens the contact card, as before. Each one targets exactly what you clicked, even with several identical creatures in the room. Right-click a name for the same items above the usual text menu. Names stay their usual colour; a dotted underline appears on hover.
- **Creatures matched by the game's own id**, so the Living Tableau and the Room panel always know which creature is dead, asleep or engaged.
- **Creature names in bold** in combat and action lines.
- **Room descriptions follow your `FLAG DESCRIPTION` setting**, handled by Lichborne.

Room views, the compass, click-to-walk, the maps, your highlights, mutes, substitutes and triggers all work the same on either stream.

**Choosing it:** **Lich Setup → Game stream** (the ⚙ on the launcher, or **Settings → Lich Setup → Open Lich Setup…**):
- **Rich (Saga) stream (default)**: on whenever your Lich is 5.23.0 or later; an older Lich keeps the legacy stream. The line under the setting says whether yours supports it.
- **Legacy stream**: the older stream, as before v0.21.0. Pick this if you want to switch back.
- **Rich (Saga) always**: also for an attach to a Lich on another machine, which Lichborne can't check. On an older Lich the game answers the request once as an unknown command.

A change applies from your next connect, a manual **Reconnect**, or the next time an attached session re-attaches by itself. **`/richstream`** shows the setting and which stream your current session is getting; `/richstream auto|on|off|default` changes it. Direct connections (no Lich) always use the legacy stream for now.

### Vitals & timers

Your health/mana/etc. show in the **vitals bar** (there's a **Compact Vitals** option in Settings). **Settings → Layout → Vitals bar text** chooses what each bar says beside its name, as Wrayth does: a **Percentage** (`Health 87%`, the default), the game's **Numbers** (`Health 310/355`, GemStone IV only, since DragonRealms sends percentages), or the **Name only** (`Health`, with the bar's fill showing the level). Hover a bar for whatever it isn't showing. `/vitals text percent|numbers|name` does the same. **Roundtime** and **cast-time** live right inside the command box as a draining bar or per-second chips (your pick in Settings). DR's **aim timer** (`toggle aim`) rides there too in green. Colors are yours in the Theme Editor.

### The Experience panel

Your skills, ranks, and learning-rate. Turn on **Compact Experience** in Settings for a dense, text-forward readout (Skill · Ranks · % · learning-rate per row, colored by how close each is to mind-lock), with a tidy summary on top. Pin your circle-up skills to the top.

On a GemStone IV character the same panel shows your level, experience and training points instead.

### Session logs

Lichborne keeps a clean, dated **plain-text log** of every character's session — game text, channels, commands you typed, connect/disconnect notices — one file per character per day, that you own. The **Logs** button opens an in-client viewer: scroll the recent tail, filter stream layers, search across days, and right-click any game line to jump to it. The **Export** builder turns any date range and stream selection into a clean transcript (keep or strip timestamps and tags) and saves it or copies it to the clipboard. Logging is **on by default** and configurable in Settings.

### Slash commands

Type `/` in the command bar and a completion **palette** opens, listing every client command with what it does (**Tab** completes, **Enter** runs, **Esc** closes). It's the fastest way to configure things without opening an editor:

`/highlight add "goblin" red` · `/mute add "swirling fog"` · `/sub add "a musty odor" "STINK"` · `/contact add "Bob" Friends` · `/alias add "hh" "health;heal"` · `/trigger add "fully rested" do "stand"` · `/mode Hunting` · `/panel open thoughts` · `/theme parchment` · `/log search "wedding"` · `/clear`

Client commands **never reach the game** — a typo gets a hint instead of leaking to DR, and `//` sends a literal `/` line. Extras are written `key=value` (`mode=regex`); a value only one option has can be typed alone, so `/highlight add "dove" regex` works too. Type `/help` for a plain-language overview, or `/help highlight` (or any command) for its exact arguments. `/guide maps` opens this guide in your browser at that section. Rules made this way are identical to editor-made ones. Full list in [Appendix A](#appendix-a--slash-command-reference).

### Lichborne Experiences

**Experiences** are graphical scenes — "graphics for a text game" — that render *over* your layout without touching your panels or streams. They read the same game text you already see and turn it into something visual. They're the newest, most playful part of Lichborne, and there are more on the way ([Roadmap](#on-the-horizon-roadmap)).

**How they work:**

- Open the **Experiences** button for a shelf of them. Each opens as a **floating window** you can move, resize, and snap like any other.
- Prefer a tidy layout? **Host an Experience as a regular panel tab** instead — every panel's **+** menu lists Experiences below a separator, marked with an **[e]** badge. Tuck the sky in next to your Thoughts tab and save the screen space.
- Each Experience **costs nothing until you open it**, respects your **theme** and **epilepsy-safe** setting, and always treats the game text as the source of truth.
- Hover an Experience for its own controls: **A− / A+** sizes all its text, and **⚙ "Show in this scene"** ticks exactly which layers you want to see. Your choices are remembered **per character**.

There are five Experiences today, all **[Beta]**. Moons, Spell Monitor and the Injuries Doll read DragonRealms' sky, spells and wounds, so they're offered to DragonRealms characters only. The fifth, **Sage**, is the chat helper described under [AI](#ai-local-models-catch-me-up-and-sage); it appears on the shelf only while AI is turned on.

#### Living Tableau

Your room, rendered as a living scene.

- **Everyone becomes an avatar** in their [Contact](#contacts) colors. Your Contacts wear a ✦. **Right-click anyone** for the same menu as their name in game text: **View contact card** (or **Add as a contact**) and **Profile** first, then **Say to…** or **Whisper to…**, which types `say @Name ` or `whisper Name ` into your command bar for you to finish (anything you'd already typed becomes the message). **Empaths** also get **Touch**, which starts healing that person (Lichborne knows your guild once you've typed `info`, or from the Guild in Edit Profile). Your own avatar shows your condition (hidden, bleeding, dead, and the rest).
- **Speech blooms as comic bubbles** — whispers dotted and private, emotes as action captions. **Telepathic thoughts collect in a quiet log in the bottom-left corner** (newest at the bottom, older ones fading up) so they never cover the scene.
- **Arrivals slide in** from the direction they came; **departures walk out** as fading ghosts. Hiders and the invisible show as shadows; the dead lie greyed until a resurrection stands them up.
- **The seating tells the story** — talkers gather toward the middle (you included), pairs in conversation drift together, and a crowd spreads into an amphitheater.
- **Creatures stand as their own figures** in the game's monsterbold color (four blademasters are four monsters). One that's unconscious or knocked down says so; one you kill **stays where it fell, greyed with a skull**, until its body decays or is skinned.
- **The place is drawn behind everyone**, read from the room's description: what's on the horizon (peaks, hills, dunes, the sea, a distant town), what stands in front of it (pines, palms, jungle, rooftops, castle walls, ruins, a farm, gravestones, reeds), and water or a road nearer still. **Towns have their own look** (Shard's crystal spires, Muspar'i's domes, Ratha's terraces, Mer'Kresh on the water, the clans' longhouses), and a building whose name doesn't say the town keeps the look of the one you're in. **Indoors** you see the walls' material, the light, up to three furnishings the room describes, and in a shop what it sells. **Outdoors and in caves** up to four things the room describes stand in the scene: a fountain, a well, stalls, huts, a pond, standing stones, a campfire, grazing animals and more. Only things the room is actually talking about are drawn: "cobblestones flecked with crystals" draws no crystals, and "an oak door" is not a tree. Caves are drawn by kind (cavern, tunnel, mine, sewer, ice). The same room always looks the same, and a sky follows the time of day. Turn it off with ⚙ **Scenery**. If your last look at the sky (`WEATHER`, or glancing up) was within half an hour and you're outdoors, **rain and snow fall** over the scene and clouds gather. Clear skies change nothing.
- **Your group stands beside you**, the leader marked. When someone is hurt, a small **health meter** shows how badly, using the game's own words (bruised, battered, badly hurt…).
- **When you fight, it can become a battlefield** (off to start: switch it on with ⚙ **Combat view**). Run **`ASSESS`** and everyone moves to where the fight really puts them: you low in the middle facing up, what's in front of you above you, flankers at your sides, your group's fights beside yours and other people's fights above. **Lines** join each fighter to what it's fighting (solid at melee, dashed further out), with **arrows** for who faces whom, and a **crosshair** marks each person's target in their own colour. Anyone not fighting moves to a quiet column on the left. It returns to the social scene about 30 seconds after your last assess, once nothing is still on you. Your target **flashes when it hits you**; words float off you as you **dodge, block, parry or get hit**.
- **Fighting another player**: they take centre stage, joined to you by a line that shows the range and who's closing. If they hide, a **?** keeps their place; right-click to **Search** or **Assess**. Right-click anyone you're fighting to **Face** them.
- **The cockpit**: three **readiness rings** wrap your avatar (roundtime, cast, aim), your avatar **pulses** when you're stunned or bleeding, and a small panel reads your **balance**, **position** and **range** as gauges. They wake on the first blow either way and stay while the fight goes on. **Click a creature to turn and face it.**
- **Under your figure**: your conditions (bleeding, stunned, hidden, joined…) on one line, including whether you're **sitting, kneeling or prone** (in your icon bar's colours), and, if you switch on ⚙ **Your hands**, what you're holding on another, left hand on the left. Neither line changes height, so your figure never bobs. When you're hidden or invisible your figure fades, but these words stay readable.
- **Not sure what something means?** Click the **?** beside the room title for a key to every line, arrow, ring and colour.
- **Out of the box** every layer is on except **Combat view** and **Your hands**.

#### Moons

Elanthia's night sky and world, alive.

- The **three moons** — sooty **Katamba**, ruby **Yavash**, ice-blue **Xibar** — and the **sun** arc across a living sky, positioned by how long each has left, then travel a shallow path underground back to where they'll rise (nothing ever just blinks out).
- The **whole sky lives**: bright at midday, warm glows at sunrise and sunset, deepening night with **stars that fade in** through twilight and multiply toward midnight, the odd **shooting star**, seasonal **aurora** and **fireflies**, and a mountain silhouette on the horizon. Each **moon is lit from the sun's direction** so you watch it wax and wane in its own colors.
- Below the horizon, a little **wilderness** — distant forest, foreground trees, a winding stream and a **lake that mirrors the sun and moons** — that **dresses itself by season** (snow and ice in winter, blossoms in spring, lush summer, falling leaves in autumn) and casts **sun-following shadows**.
- **Header and footer strips** read the sky at a glance: day/night with the sun's countdown, the next moon, and the current **weather** up top; the **Elanthian date** and **Moonskin** below. **Moonskin** says when Rakash next take their moonskin form and how long it lasts ("Mon 12:55 AM · in 21h · lasts 28h 11m"), or when the one in progress ends. It lasts exactly while Katamba is full and is shown to everyone, in the footer and in Katamba's hover; turn it off with ⚙ **Moonskin**. Each moon's hover also says when it's next full. **Hover any body for its lore** and its next rise/set time, with live "sets in 88m" countdowns throughout. A single **⟳** silently refreshes the weather and date (it sends `WEATHER`/`TIME` behind the scenes — nothing clutters your game window).
- **Powered by the community `moonwatch` script** — run `;moonwatch window` on a Lich character to feed it the moons. Until that feed arrives, Moons shows a short "Waiting for moon data…" note instead of the sky, so without Lich there is no Moons view yet (phases and Moonskin are computed by Lichborne itself, but they appear inside that view).

#### Spell Monitor

Everything currently on you, as live countdowns.

- **One cell per effect**, in a grid that reflows to whatever shape you give the window. By default they appear in the order the game itself lists them, which stays put as timers tick; flip on **Soonest first** in the **⚙** if you'd rather have whatever is about to run out lead the grid.
- Each cell carries a **duration bar** that drains as the effect does. Lichborne isn't told how long a spell lasts, so the bar learns it: the longest you've ever seen an effect run becomes its full mark, and a recast visibly refills it.
- Each effect runs **green while it's full, amber past the halfway mark, and red as it nears its end**, with an optional pulse on the red ones. The colors adapt to your theme — deepening on light ones, brightening on dark — and follow your color-blind setting if you have one. (Epilepsy-safe turns off the pulse and keeps the colors, so you lose nothing.)
- Because the game never tells a client how long a spell *should* last, a freshly-noticed effect can't be judged as a percentage yet — so an effect with only a minute or two left always shows as ending regardless, rather than pretending to be full.
- **Times read in whole minutes** — `28m`, then `<1m` at the end. The game reports your effects to the minute, so showing you a ticking `28:04` would be inventing precision that was never there.
- **An effect ends in two steps, and you see both**, because they tell you different things:
  1. **"expired"** — the time the game gave you has run out. The cell stays lit and red, ringed to catch your eye. This is the moment to act, but it isn't the last word: the game counts in whole minutes, so an effect at `1m` may have almost another minute left, and a refresh can put an expired cell straight back to counting down.
  2. **"ended"** — the game has stopped listing the effect, which is the one thing that settles it. The cell greys out and drains of colour, so you can see exactly what lapsed and needs recasting rather than watching it vanish. **It counts down to its own removal** — `ended 45s`, with its bar draining alongside — so you can see how long you've still got to notice it. It clears when you recast it, or when that countdown runs out. (⚙ **Ended effects**, on by default — turn it off and a spell simply disappears when it's done.)

  Hover any cell and the tooltip tells you which of the two you're looking at.
- Effects the game lists **without** a countdown — a Trabe Chalice reading *"intact, fading"*, say — are shown too, quietly, after everything that has a timer. Nothing that's on you is ever hidden just because Lichborne didn't recognize the wording. Anything the game marks as *Fading* goes to the very top instead — that's it telling you an effect is about to lapse.
- **Skill badges** put a letter chip on each effect for its magic skill or ability type — **[A]**ugmentation, **[U]**tility, **[T]**argeted Magic, **[D]**ebilitation, **[W]**arding, **[C]**antrip, **[X]** metamagic, and for Barbarians and Bards **[F]**orm, **[B]**erserk, **[M]**editation, **[R]**oar and **[S]**cream. Each has its own colour, so one kind is easy to pick out; hover for the full name and guild.
- **Abbreviations** switch the display to the game's short names — **ECRY** rather than *Eillie's Cry* — so what you see about to expire is what you type to renew it. Anything without a known abbreviation keeps its full name. (Thief Khri have no badge or abbreviation: they aren't in the reference data Lich publishes.)
- **Group by skill** gathers effects under a heading for their skill or ability type — all your Wards together, all your Augmentations together. For a Barbarian that means Forms, Berserks, Roars and Meditations each in their own block. It combines with Soonest first, which then orders within each group. (Thieves get one "Other" block: Khri aren't in the reference data.)
- **Abbreviations**, **Soonest first** and **Group by skill** all start **off** — the window opens with full names in the order the game itself lists them, which stays put as timers tick. Turn on whichever you want from the **⚙**. Your choices are remembered per character and travel with a [Profile Transfer](#transfer-a-setup-between-your-characters).
- Every colour here — the twelve badges and the three countdown states — is editable in the **Theme Editor** under **HUD**, if you want your own scheme.
- **The header bar shows the feed's status** — *updated 3s ago · every ~6s* — when DragonRealms last sent the list, and roughly how often it's been sending it. It answers the question a motionless grid otherwise raises: the list only changes when your effects do, so a number ticking up beside a still grid means everything is working and nothing has changed. The cadence appears once Lichborne has seen enough refreshes to say so honestly, and it's measured rather than assumed — DragonRealms decides when to send, and there's no command known to ask it for one. (⚙ **Feed status**, on by default; it lives in the header bar, so hiding that hides this too.)
- **It shrinks to a strip.** The window can be dragged down to roughly the height of a single row of cells, so it can sit as a thin band across the top of your layout rather than a box — turn off the header bar in the **⚙** for the tightest fit.
- **No Lich required** — this reads DragonRealms' own spell readout, so it works exactly the same on a direct connection. The same information in text form is the **Active Spells** panel.

#### Injuries Doll

Your character as a little pixel figure, front and back, showing where you're hurt.

- **Shaped like you.** Each of the 11 races has its own build: a stocky bearded Dwarf, a towering green Gor'Tog, a big-headed Gnome, a scaled S'Kra Mur with a tail, a furry Prydaen with tufted ears, a barefoot Halfling, and so on, in male and female versions. (S'Kra Mur have no hair or breasts, as in the game's lore.) The doll reads your race and gender from your character sheet: if it doesn't know them yet, it quietly sends **`INFO`** when you open it. The **Body** menus at the top start on your sheet's answer, and you can pick another body to draw; **Use INFO** puts them back. Typing `INFO` yourself also puts them back. Hide the menus in ⚙ **Body picker**.
- **Wounds show where they are.** A hurt body part gets scratches, cuts or a dripping gash to match how bad it is. An eye is too small for that, so a light eye wound is a dark scuff beside the eye, a moderate one reddens it a little, and only a severe one turns it red. Turn on **Wound colours** under **⚙** (it starts off) and each hurt part is also outlined and tinted in the same colours as the **Injuries** panel: yellow for light, orange for moderate, red for severe, with a severe wound's outline pulsing brighter.
- **Scars stay.** A healed part gets a dotted outline in the scar's colour (yellow, orange or red, like a wound), plus pale scar lines on bare skin. Bad scars still matter: a "partially paralyzed hand" or "constant twitching" is a scar. The game's injury window only reports the heavier outside scars; `HEALTH` lists the rest, inside scars included.
- **Things stuck in you.** After a `HEALTH`, a bolt or arrow lodged in you shows as a shaft sticking out of that part, shorter the deeper it's in. Hover the part to see what it is. Pulling it out with `TEND` removes it from the doll right away.
- **Acid and ash.** An acid trap lights the Acid icon while it eats your armour (it goes out when the sizzling stops). If you're disintegrated, the doll shows a heap of ash with your own eyes peeking out of it and blinking now and then, until someone starts healing what's left of you.
- **When you die,** the game stops reporting your wounds, so the doll looks at you itself (you won't see it) and draws what killed you did. You can turn this off in the ⚙ menu.
- **It looks like you.** The figure takes your skin colour, hair colour and length, and eye colour from a `LOOK` at yourself, so not every Gor'Tog is green. Any time you `LOOK` at yourself it updates, and with the doll open it takes a quiet look once each login. Eyes close to your skin colour are drawn a little darker so they still show. If you pick another body in the doll's picker, that body keeps its race's usual colours.
- **Moonskin.** A Rakash in moonskin is drawn as a wolf-man, with fur, wolf's ears, fangs, claws and a bushy tail (outside moonskin, a Rakash looks Human, with no tail), and a "Moonskin" tag beside the body picker. Anyone can see it by picking "Rakash (moonskin)" in the body list. It follows the game's own change messages and your LOOK at yourself, which also gives its colours: "a grey and white coat" is grey fur with white markings (on the ruff and tail tip), and "… with grey masking" colours the snout.
- **Beards and mustaches.** Your LOOK sets them too: long, short or patchy beards, a goatee, a thin, full or drooping mustache. Trim or shave and the next LOOK shows it.
- **Every race looks like itself.** Prydaen are cat-like, S'Kra Mur reptile-like (the men with a crest), Elotheans have high foreheads, Halflings curls and furry feet, Gnomes big noses. The colours are always yours, from your LOOK.
- **Front and back.** Back wounds only show from behind. **R** and **L** under each view mark your character's right and left, so the front view has your right on the left side, as if you were facing yourself.
- **Nerve damage** outlines the whole figure in violet, brighter the worse it is. The injury window doesn't always report it (twitching or paralysis), so `HEALTH` counts too. **Dead**, **Stunned**, **Bleeding**, **On fire**, **Poisoned**, **Diseased** and **Infected** show as little pictures in a column beside the figure (a skull and crossbones, stars, a drop of blood, a flame, a flask, a germ, a purple bacterium). All seven are always there, greyed out, and each lights up in colour when it applies, so nothing moves; hover one for what it means and as tags in the wound list if you turn it on. The figure stays in full colour when you're dead. Your **health** shows as a bar under the figure, in the same colours as the vitals bar. The injury window doesn't say *where* any of these are, so on its own the doll doesn't guess.
- **It reads `HEALTH` for you once.** When the doll is open at login, or the first time you open it, it quietly sends `HEALTH` (`LOOK` while you're dead) and hides the reply, so bandages and bleeding show from the start, plus `INFO` if it doesn't know your race and gender yet, and a `LOOK` at you if it hasn't seen what you look like. "Updated by" says **HEALTH (on open)**. Turn it off in ⚙ **Read HEALTH, INFO and LOOK when opened**.
- **Click a body part to tend it** (or Tab to it and press Enter; nothing is sent until you pick an item). The menu offers only what that part needs next: **Tend right arm (external)** while the outside bleeds, then **(internal)** once that's done; **Unwrap right arm (external)**, then **(internal)**, for bandages; and **Tend all ▸ External / Internal / Objects** (the game's `TEND MY EXTERNAL`, `INTERNAL` and `OBJECTS`). External and Internal are greyed out, marked "nothing bleeding", when nothing on that side needs tending.
- **Bleeding shows where it is.** The game marks each part that's bleeding and not bandaged, about once a minute, so blood runs from those parts without you doing anything. The **Injuries** panel says "· bleeding" next to them too.
- **`HEALTH` fills in the rest.** The game's injury window only says how bad each wound is and where you bleed. Press **Refresh**, at the top right (or type `HEALTH`). From its reply the doll draws:
  - **how fast you bleed:** more blood the faster it runs, and the list names the game's level ("bleeding: very heavy");
  - a **bruise** where you bleed or are hurt inside;
  - a **bandage** on a tended wound, with blood seeping through if it still bleeds (tended inside stays bruised);
  - **useless parts, as HEALTH words them:** a useless neck has no head; an arm that's a stump ends at the elbow (and has no hand), a leg at the knee, a hand cut off at the wrist; a shattered limb looks crushed, a paralyzed one goes grey; a torn-open chest, abdomen or back has a gaping hole, a shattered one cracks; a lost eye is an empty socket, a blind one clouded white. Stumps and holes heal over once only a scar is left.

  - **infection:** when `HEALTH` says "Your wounds are infected.", the purple bacterium shows beside the figure until a later `HEALTH` stops saying it. The game doesn't show infection anywhere else.
- **disease:** a box trap's "You are diseased!" lights the **Diseased** icon straight away, and so does `HEALTH`'s "Your body is covered in open oozing sores." It stays until a later `HEALTH` or `LOOK` stops saying it.
  - **fire:** when a part catches fire, flames rise off it and the flame icon lights up, until "The flames extinguish themselves." `HEALTH` and `LOOK` say it too ("Your neck is on fire."), so a fire that started before you logged in still shows.
  - **poison:** when `HEALTH` says something like "You have a critically poisoned chest.", the poison flask lights up even if the game's own Poisoned icon doesn't (it often doesn't), until a later `HEALTH` stops saying it.

  **Tending shows right away.** When you or someone else tends one of your wounds, the doll bandages that part as it happens, without waiting for `HEALTH`. Bandages wear out after about half an hour (or when someone unwraps them): the game says so, the bandage comes off and the part bleeds again, inside or out. Press **Refresh** to see how fast.

  Hover **Refresh** to see when you last checked. It's a snapshot: once the injury window shows a part healed, its blood and bandage go, and no blood runs while you aren't bleeding.

  **Empaths** can use `PERCEIVE HEALTH SELF` too: it lists every wound and scar, inside and out, and updates the doll the same way.

  **Inside wounds** (a crushed hand, a concussion from a box trap) never show in the game's injury window, only in `HEALTH`, `LOOK` and an empath's `PERCEIVE HEALTH SELF`. The doll and the **Injuries** panel keep them from your last `HEALTH`, `LOOK` or perceive (the panel marks them "· inside") until a newer one no longer lists them. When a heal finishes ("The internal wounds to your head are fully healed."), the doll clears it right away, and when the game turns off your Bleeding indicator, the doll stops showing bleeding. "… feel better" doesn't say how far a wound has healed, so perceive again (or `HEALTH`) to see that. Regenerate sometimes says only that your inside *scars* are fully healed; the doll takes that to mean the wound there is gone too. If Regenerate stops naming your wounds without saying they're healed, the doll says *Healing may be done*: press **Refresh** to check. If you are bleeding or hurt and the doll shows no wound (a box trap does this), the line by **Refresh** says *Hurt where the window can't show*: press Refresh. With ⚙ **Read HEALTH when hurt inside** on (it is to start with), the doll reads `HEALTH` for you whenever a new bleed starts that the window doesn't show.

  **After you die**, the game stops updating the injury window, even after you're back on your feet. So on DragonRealms a `HEALTH`, or a `LOOK` at yourself, also updates the **Injuries** panel and the doll: wounds it lists are shown, wounds it no longer lists are cleared. While you're dead `HEALTH` doesn't work, so **Refresh** sends `LOOK` at you by name (`look Agan`) instead. `HEALME`'s "You are healthy now!" clears every wound.
- **Tails** are drawn from behind, and a wounded tail lights up like any other part. Tail wounds are rare. The **Injuries** panel lists it as **Tail** too.
- **"Updated by"**, at the top right above **Refresh**, says what last told the doll about your injuries (the game's **Injuries XML**, your **HEALTH**, a **LOOK** at yourself, **HEALME**, or **Tending**) and how long ago. The game re-sends its injuries about once a minute while you're alive, so a long gap usually means you died: press **Refresh** to bring it up to date. While you're disconnected it says so and stops counting.
- **Hover a body part** to light it up and see its name and everything known about it: its wound, what `HEALTH` said, whether it's useless, and nerve damage. If you'd rather read every wound at once, turn on **Wound list** under **⚙**: it lists them under the figure, worst first (off by default, since a long list squeezes the figure).
- **No Lich required.** It reads the game's own injury window and `HEALTH`. The same information in text form is the **Injuries** panel.

*(Every layer above — bubbles, thoughts, combat rings, weather effects, seasons, and more — is an individual **⚙** toggle, so you can dial each Experience to taste.)*

### AI: local models, Catch Me Up and Sage

Lichborne has two AI helpers: **Catch Me Up**, which tells you what you missed, and **Sage**, which you can ask questions. Both are optional, and both can run on your own computer.

**The ground rules (they never change):**

- **Off by default, completely optional.** Nothing happens until you turn on **Enable AI features** in **Settings → AI** (or type `/ai on`).
- **AI advises and summarizes. It never plays the game.** It **cannot** send a command to the game, ever. A command Sage suggests is typed into your command bar for you to read and send.
- **Your private info is protected.** Your account **PIN / identification numbers, passwords, and account username** are scrubbed from the text about you before a model sees it, while your log on disk stays untouched. Full details in **[AINOTICE.md](../AINOTICE.md)** (also linked in Help → About). Every piece of data Sage can read, and every question that reads it, is listed in the **[AI data catalog](Lichborne-AI-Datacatalog.md)**.
- **AI helps; it is never required.** Everything it does has a way to do it without AI.

#### Setting AI up

**Settings → AI → AI runs on** has two choices:

- **Ollama on this computer (recommended).** [Ollama](https://ollama.com) is a free program for Windows, macOS and Linux that runs AI models on your own computer. Nothing you play is sent anywhere, and there is nothing to pay.
  1. Install Ollama from [ollama.com/download](https://ollama.com/download) (the page has it for Windows, macOS and Linux) and run it. On Windows it sits in the system tray, on a Mac in the menu bar; on Linux start it with `ollama serve`, or `sudo systemctl start ollama` when it is set up as a service.
  2. Get a model: open a terminal and run `ollama pull gemma3:4b` (about 3.3 GB). **gemma3:4b is the model Lichborne recommends and is tested with**; it runs on most graphics cards and on Apple-silicon Macs, and Settings marks it "(recommended)" in the list. Any other chat model you install in Ollama works too.
  3. In **Settings → AI**, press **Refresh**, pick the model from the list, and press **Test**. It tells you that it works and how fast.
  - **No Ollama yet?** Nothing breaks and nothing waits. Settings → AI says Ollama wasn't found and shows the download link and the model command, and Sage's footer shows **Set up…**, which opens that page. Until a model is ready, Sage's picked questions still answer from your data.
  - **Port** is where Ollama answers on this computer: 11434 unless you changed it (Ollama's `OLLAMA_HOST` setting). Lichborne never talks to Ollama on another computer.
  - **Context size** is how much the model reads at once. 8k is the default; a bigger size reads more but needs more memory.
  - A model has to load into memory before its first answer, which takes several seconds (longer for a big model). Sage and Catch Me Up say **Loading the model…** while that happens. Answers arrive faster with a recent graphics card or an Apple-silicon Mac. With no graphics card Ollama can use (an Intel Mac, for one), the model runs on the processor: it works, but a long Catch Me Up can take many minutes.
  - **Keep the model loaded** (off by default). Ollama normally unloads a model after about five idle minutes, so a question now and then waits for the load each time. Turn this on and Lichborne asks Ollama to keep the model for 30 minutes after each use, and loads it when you click into Sage, so answers start sooner. A loaded model holds several GB of memory (graphics memory, where there is a graphics card), so leave it off if you need that memory for something else.
  - Either way, Lichborne unloads the model it loaded when you turn AI off, choose another model, or close Lichborne.
  - Lichborne only ever talks to Ollama on this computer. It does not install Ollama or download models for you.
  - If you sign Ollama in to an ollama.com account it may also list **cloud models** (names ending in `:cloud`). Those run on Ollama's servers, so Lichborne leaves them out and won't use them.
- **Claude API key (advanced).** Plug in *your own* Anthropic API key, stored **encrypted on your machine** (never in your profile files, never sent to any Lichborne server, because there isn't one). Pick your model there too: **Haiku 4.5** (fast and cheap, the default), **Sonnet 5**, **Opus 4.8**, or **Fable 5**; higher tiers cost more per request, billed to your key. Each feature asks once before it sends anything to Anthropic.

If you already had a Claude key saved, Lichborne keeps using it until you choose otherwise.

#### Catch Me Up

Wandered off and came back? Type **`/ai catchup`** and it fills you in like a companion sitting in your client.

- **Ask for any window.** Bare `/ai catchup` covers the **last 30 minutes**; or give it a span: `/ai catchup 27m`, `1.5h`, `2.5h`, `7d`, even `1y` (units: `m` minutes · `h` hours · `d` days · `mo` months · `y` years).
- **It reads your session log** for that character across the exact window you asked for, and pays attention to what you care about coming back: **ranks and skills gained, what was attacking you and any wounds, deaths, who spoke to you and how it went, work orders finished, and money earned or banked.**
- **It tunes itself to the window**: a quick "what did I miss" for 30 minutes, a proper retrospective for a year. It shows a **"Working on it…"** note while it reads, then writes the recap. It always says honestly what it covered.
- **On a local model, long windows are read in parts.** A model on your computer reads less at once than a cloud one, so Lichborne reads the log a part at a time ("part 3 of 7"), then writes the recap from the exact totals and its notes. A long window takes a few minutes.
- **Logging off? It still works.** It falls back to summarizing what's on your screen, and tells you it did.
- **Give it a personality (optional).** Set a **Response voice** in Settings → AI, such as *a 90s TV news anchor* or *a salty pirate*, and your recaps are delivered in that voice. It changes only *how* the summary reads, never the facts.
- **It tells you how it was made.** Every recap header gives the **start–end time** it covered, tidy counts, the **model** that wrote it, and the **voice** if you set one.
- **Give it a home.** Add the **`lbAI`** stream to any panel or window and recaps go there while it is showing, so they stay out of your game scroll.

#### Sage

**Sage** is a helper you can ask in plain words. Click the **chat icon** in the app bar, or type `/sage`. It is for DragonRealms characters for now.

Ask it things like:

- *How do I make a highlight?* · *How do I log in my whole team at once?*
- *What just happened?* · *Am I bleeding?* · *Who is here with me?*
- *How many ranks do I have in Evasion?* · *How much money is in my banks?* (through Lich)
- *Where is the nearest bank?* · *Where can I forage for jadice flowers?*
- *What's on F5?* · *Why didn't my lava drake highlight fire?*

**Two ways to ask.** Sage opens on **Pick a question**: choose a topic, then a question.

| Topic | For example |
|---|---|
| My character | *What guild and circle am I?* · *Am I hurt, and where?* · *What heals my wounds, and where do I get it?* · *How much money do I have in the bank?* · *What have I done in the last day?* (exact counts from your session log) |
| Skills | *Which skills are mind locked?* · *What have I gained this session?* |
| Hunting | *What should I hunt next?* · *What is in this fight, and what is on me?* |
| Here and now | *Where am I?* · *What just happened?* · *What am I doing right now?* · *What have I done in the last hour?* · *What trap or lock is this?* · *What is the weather, the time, and which moons are up?* |
| Find a place | *What does this town have, and what coin does it use?* · *Where is the nearest bank?* · *Where is my guild leader?* · *Where can I sell skins and hides?* (each with a Walk button) |
| Train and craft | *Where can I practice climbing?* · *Where is the nearest forge?* · *Where is the Engineering Society?* · *What can I steal at my ranks?* · *Which anatomy charts can I study?* |
| People | *Who here do I know?* · *Who is in my group?* · *Who has been talking near me?* · *How are my other characters doing?* |
| My setup | *What macros do I have?* · *Which rule groups are on?* · *Which rules fire most, and which never fire?* · *What Lich scripts are running?* · *What settings do my running scripts read?* |
| Lichborne help | *How do I make a highlight?* · *How do I set up Lich and connect?* · *What slash commands are there?* · *What is new in this version?* |

Each question's button says where its answer is read from (**Lich**, **Game**, **dr-scripts**, **Lich map**, **Lichborne**), and Lichborne reads exactly that when you click. After an answer, **Next** offers questions that follow on. A question that only Lich can answer is greyed out on a character that isn't connected through Lich.

Some answers are already a list when Lichborne reads them: which rule groups are on, the slash commands, the counts from your session log, who has been talking near you. Those are shown exactly as read, at once, and the model isn't asked.

**Free chat** is the other tab: type anything in your own words. Lichborne then works out from your wording what to gather, which usually works and can miss. The answer itself is written by the AI model you run, so free chat is only as good as that model. Lichborne is built and tested with **gemma3:4b**; any model can misread the facts in front of it, and a bigger one can do better (the [Ollama library](https://ollama.com/library) lists what you can run). A note says this the first time you open Free chat. If a typed question gets a poor answer, look for it under **Pick a question**. `/sage mode pick` or `/sage mode chat` sets which one Sage starts in.

**How it answers.** For each question Lichborne gathers the facts itself and hands them to the model: the matching parts of this guide and the slash commands, your character right now, what Lich knows about your character, the map data, your own rules, and your session log. From the log it reads the last 5 minutes for a question about what is happening ("What am I doing?", "What just happened?"), and exact counts for the last hour or day ("What have I done today?"); with session logging off it uses what is on screen. Asking Sage to "catch me up" gives you the Catch Me Up command on buttons, since a recap is that feature's job. Sage only reads what your question needs, and nothing while it sits idle. It first works out what the question is about: one about Lichborne gets the guide, one about your character or what just happened gets the game's own facts, and Lich is asked only when it holds the answer.

Some answers come straight from Lichborne, with no model involved, and are tagged **Answered by Lichborne**. Ask it to make a rule and name every part, with the text to match in quotes, and Lichborne writes the command itself and gives you a button for it. Ask about game lore it doesn't hold, and it says so and offers the wiki.

It does best with plain, direct questions. "Why am I bleeding?", "Which of my weapon skills is lowest?", "What is about to wear off?", "Which drake is on me?" and "What do I know about Qij?" are all things it can answer from what is in front of it. It does not know game lore (what a creature is weak to, what a spell does); for those it points you to the wiki. The model can't look anything up itself, so it can't wander off and make things up about your character.

**Acting on an answer.**

- A command in an answer has a small button. A **play** button runs a Lichborne command that only opens or shows something (the guide, a list of your highlights). A **return-arrow** button types the command into your command bar and stops: you press Enter. Every game command and Lich script is typed, never sent.
- Under an answer there may be buttons made from the data: **Walk to** a place (types `;go2` and the room), **Guide:** a section (opens it in your browser), **All /highlight commands**, **Open "…" in the editor**, or **Look up … on the wiki**.
- A command Lichborne doesn't have, one that won't run as written, or a room number Sage was never given, is marked with a warning triangle and gets no button. Every Lichborne command in an answer is run through the real command reader first, so `regex` is shown as `mode=regex`.
- **Ask it to build a rule.** "Build me a trigger for "the dove" and send it to Discord" gets the **Webhook** action and a button that opens the trigger editor with it chosen; "send "stand" when I see "You fall"" gets the one-line **Command** trigger. Sage knows every trigger action and every `$variable` a trigger, macro or alias can use.

**Checking an answer.** Sage can be wrong. **Sources** under each answer lists what it was given, and clicking a guide or command source opens it. **Show what Sage was given** shows the exact text the model saw.

**Where it lives.** The app-bar icon opens a popup that stays open while you play. Sage is also a [Lichborne Experience](#lichborne-experiences): open it from the Experiences shelf as a floating window, or add it to a panel from the **+** menu. All of them show the same conversation. Each character has its own, kept between sessions (the last 40 messages); **New question** (**New chat** in free chat) starts over and forgets it.

**In the Overview: ask about any of your characters.** In Session view Sage answers about the character whose tab you are on, and each character keeps its own conversation. Open the [Overview](#views-session-and-overview) and the same button opens one conversation about **all** your DragonRealms characters in that window:

- **Name a character** ("What is Agan holding?") and the answer is about that one, read from that character's own data, Lich and map included.
- **Select a card** and questions that name no one are about that character, the same way the Overview's input bar aims at it. Click empty space to go back to everyone.
- **Otherwise it is about everyone.** "Is anyone hurt?", "Who is free to act?", "Where is everyone?" are answered from every character's state side by side, and Lichborne works out the comparing itself (who is hurt, who is in roundtime, who is in the same room).
- A question that only makes sense for one character, like the nearest bank or what to hunt, asks you to name one.
- In **Pick a question**, choose **Everyone** or a name first, then the question.
- A button under an answer goes to the character the answer was about: a command to type lands in the Overview's input bar, aimed at that character.

The quiet line under each answer says who it was about. GemStone characters are left out for now.

**The light at the bottom left** shows whether your model is ready: **green** when it is loaded in memory and will answer at once, **yellow** while it is loading, **red** when it is not loaded (your next question loads it first, which takes a little while) or when Ollama is not running. With a Claude key there is nothing to load, so it is green whenever the key is set up. Turn on **Keep the model loaded** in **Settings → AI** if you want it to stay green.

**Finding a place.** Ask where something is ("Where is the Barbarian guild?", "Where can I repair my armor?") and Sage names the nearest one first, by Lich's own routes from the room you are in, then the others. Each room is listed once, with its walk command.

**What to hunt.** Ask "What should I hunt next?" and Sage compares your weapon and defence ranks with the rank range dr-scripts lists for each hunting ground. It names the best fits, says which of your skills each one suits, passes on any note about the place ("Estate Holder Only"), and gives each ground its own walk command (`;go2` to the first room dr-scripts lists for it) with a Walk button for each. "What should I hunt at 400 ranks?" lists the grounds whose range holds that number the same way. "Can I hunt lava drakes?" and "Am I too strong for lava drakes?" are answered the same way. Through Lich it uses your whole skill list; without Lich it uses the skills your Experience window is showing, so type `EXP ALL` first. The ranges are a guide to where your skills still learn, not a promise that a fight is safe.

**What dr-scripts knows.** dr-scripts (the script collection most Lich players use) keeps data files in Lich's `scripts/data` folder, and Sage looks things up in them. The files only have to be on this computer; walk commands and your full skill list still need a character connected through Lich.

- **Your town**: its coin, the money exchange and its fee, and every service with its room.
- **Healing**: the herb for each wounded or scarred part, and the nearest shop that sells it.
- **Script settings**: what a dr-scripts setting does when you ask by its name (`safe_room`), or which settings a script reads.
- **Recipes**: what an item takes to craft, the chapter of the craft book it is in, and where its parts are sold. Ask by the item: "What do I need to make a broadsword?"
- **Spells and abilities**: guild, skill, mana type, spellbook, and whether it is cyclic or a ritual.
- **Your ranks against the lists**: what your Thievery lets you steal, which anatomy charts your Scholarship reaches, and what a Moon Mage of your circle can observe.
- **Immortals**: an Immortal's aspect and the favor altars to it, nearest first.
- **The box in front of you**: which kind of trap the game just described, and how hard it said the lock is.

These files hold what scripts need, so they don't say everything. A spell's entry has its guild and skill, not what the spell does; Sage says so and offers the wiki. Some entries can be out of date. The files are read each time you ask, so after a dr-scripts update the next answer has the new data, with no restart. An answer that is already a list appears at once: it is shown as read, without asking the model. Under Lichborne help, the picked question about dr-scripts data files lists every file and what is taken from it.

**Good to know.**

- **Enter** asks; **Shift+Enter** starts a new line. The **up arrow** in an empty box brings back your earlier questions.
- A question you were typing is still there when you close the popup and come back.
- Scroll up to read and a **Latest** button appears; it reads **New below** when more has been written since.
- You can ask, close the popup and keep playing. The app-bar icon shows a **ring** while Sage is answering and a **dot** when an answer is waiting.
- **Ask again** appears under an answer you stopped, or one the guide gave because the model couldn't be reached.
- Point at an answer to get its **copy** button. Point at its time for the date.

**Without a model.** If AI is on but no model is ready, a picked question shows the data it read, as it is, and free chat answers with the matching parts of this guide. The footer says so and shows **Set up…**, which opens Settings → AI. The light there is green when your model is loaded, yellow while it loads, and red when it isn't loaded or Ollama isn't running. If AI is off, Sage isn't there at all.

**Slash commands:** `/ai` (status) · `/ai on` / `/ai off` · `/ai key` (where to set AI up) · `/ai catchup [window]` · `/ai stop` · `/sage` (open or close) · `/sage ask <question>` · `/sage clear` · `/sage mode pick` / `/sage mode chat`.

### The Lich Dashboard

The **Lich** button opens a dashboard for the Lich features Lichborne surfaces (Lich required). It lets you tweak your Lich setup **without leaving Lichborne** or hunting through files:

- **Variables** — view, add, edit, and delete your Lich `Vars` right in the app. It's a friendly, reliable replacement for `;vars setup` (no fiddly script window). Changes are written safely through Lich itself, so scripts pick them up correctly. *(You can only edit the variables of the character that's currently connected; other characters' scopes are browse-only.)*
- **Scripts** — see which Lich scripts are running at a glance. You can also add a **Lich Scripts** panel to your layout to keep that list in view while you play. On Lich 5.24 or newer, Lich tells the panel whenever a script starts, stops or pauses, and its footer reads **live from Lich**. Like `;list`, it then leaves out scripts that hide themselves (go2, lnet, log…); type `;listall` to see those.
- **Profiles — quick edits to your character's Lich YAML.** This is where your Lich *scripts* read their per-character settings (hometown, safe room, health thresholds, hunting lists, and so on — the `{Character}-setup.yaml`-style files). The dashboard shows them with a proper YAML editor and line numbers, so you can **make a quick change to a character's Lich profile right inside Lichborne** instead of opening the file by hand. Press **Validate** to check the YAML as you go; **Save** checks it too and won't write a file with a YAML mistake in it (it tells you the line). Lich re-reads the file the next time a script starts.

> **Two different "profiles" — don't mix them up.** The **Lich profiles** here are the YAML files your **Lich scripts** use. Your **Lichborne profile** (your themes, panels, highlights, and the rest) is separate and saved automatically — see [Appendix C](#appendix-c--where-your-settings-live).

### Coming from another client

Switching from **Genie**, **Frostbite**, or **Wrayth**? The **import wizard** brings your setup with you. Open it from **Automations → ⋯ → "Import from another client…"** (the ⋯ sits beside the ✕), pick your old client, and point it at that client's config files.

**What maps to what:**

| From your old client | Becomes in Lichborne |
|---|---|
| Text **highlights** (with their colors) | [Highlights](#automations-highlights-triggers-macros-aliases) |
| Your **name list** | [Contacts](#contacts) — each name-color becomes a reusable **template** you can rename ("Friends," "Enemies") so recoloring a whole group is one edit |
| **Macros** / key bindings | [Macros](#automations-highlights-triggers-macros-aliases) (all of Wrayth's macro sets, not just the default one) |
| **Aliases** *(Genie)* | [Aliases](#automations-highlights-triggers-macros-aliases) |
| **Triggers** *(Genie)* | [Triggers](#automations-highlights-triggers-macros-aliases) |
| **Gags / ignores** | [Mutes](#mutes--substitutes) (hide lines) |
| **Substitutions** | [Substitutes](#mutes--substitutes) (rewrite text) |
| **Color presets** | a ready-made custom **theme** |

**Which files to point it at:**

- **Genie** — the `.cfg` files (`highlights.cfg`, `names.cfg`, `macros.cfg`, `aliases.cfg`, `triggers.cfg`, `presets.cfg`, `gags.cfg`, `substitutes.cfg`).
- **Frostbite** — the `.ini` files (`highlights.ini`, `macros.ini`, `ignores.ini`, `substitutes.ini`, `general.ini`).
- **Wrayth** — your Wrayth XML export.

**The workflow:** a **preview screen** shows exactly what will import — with real color **swatches** — so there are no surprises. Anything that really belongs in Lich (like variables) is **counted and flagged** rather than imported. Choose **Append** (add alongside what you have, skipping duplicates) or **Replace** (swap in the imported set), and you're done. You can re-run it any time.

*(Moving a setup between two **Lichborne** characters instead? That's [Transfer](#transfer-a-setup-between-your-characters), below — not this wizard.)*

### Transfer a setup between your characters

Got one character configured just right and want your others to match? The **Transfer** button on the **launcher** does exactly that. It's one window with two tabs:

**Export** — pick **any** character (even one that's disconnected — it reads the saved setup, not the live session), tick the pieces you want to include, and Lichborne writes a portable **`.lb.yaml` bundle** into your `Exports\` folder.

**Import** — pick a bundle (from `Exports\`, or **Browse…** to anywhere), tick which pieces to apply, and tick **which of your characters** to apply them to — as many as you like at once.

**What you can transfer** (tick exactly what you want):

- **Display & Accessibility** — fonts, contrast, color-blind, large-print, epilepsy-safe
- **Panel Layout** + **Panel View Preferences** — your zones/windows, sizes, and per-panel view options
- **Theme** and **Named Colors**
- **Highlights · Triggers · Macros · Aliases · Mutes · Substitutes**
- **Groups & Modes**
- **Contacts** (and their templates)
- **Experiences** (your scene options)
- **Global Rules (All Characters)** — your whole-roster rules travel as their own category
- **Room Notes** — the notes you typed about rooms on the Graph map; importing adds them, and the newer note wins where both have one

**How the merge works:** choose **Append** (add alongside what the target already has, skipping duplicates — and listing any rule it skipped because the target already has a *different* rule with the same pattern) or **Replace** (overwrite that rule type on the target). Either way it's **non-destructive to identity** — a character's name, account, game, guild, favorites, and notes are *never* touched.

**When it takes effect:** connected characters update **live**; the rest pick it up the next time you open them.

*(This is the tool for moving a setup between your **Lichborne** characters. Coming from Genie/Frostbite/Wrayth instead? That's the [import wizard](#coming-from-another-client), above.)*

### Command-line niceties

The little things your fingers already know:

- **Repeat keys** — `Ctrl+Enter` re-sends your last command, `Alt+Enter` the one before, `NumpadEnter` sends what you've typed (or repeats the last if empty). Rebindable like any macro.
- **Numpad movement** — set up automatically per character: `Num8/2/4/6` = N/S/W/E, corners are diagonals, `Num5` = out, `Num0` = down, `Num.` = up. Any key you've already bound is left alone.
- **Hold commands during roundtime** — turn on **Settings → Behavior → Hold commands refused during roundtime** (or `/queue on`). When the game answers a command you typed with "...wait 2 seconds.", Lichborne holds that command and sends it again when your roundtime ends. Commands the game takes during roundtime, like `exp` or `look`, go through as usual and are never held. Under the game's "...wait" line you get a line saying what was queued and which slot it took (for example "2 of 3"), and a **Queued** chip on the command bar shows what's waiting; **Esc then Q** (or the chip's ✕) drops it. You can let up to five typed lines wait. Handy for slipping in a tend or an appraise while a script runs. Thanks to Qij for the idea.
- **Semicolon chaining** — type `n;n;e` on one line like Genie. Anything starting with `;` goes to Lich untouched; `\;` sends a literal semicolon.
- **History that survives restarts** — ↑/↓ recall per character, ↑ keeps the half-typed line you were on (↓ brings it back), and **Esc** clears the bar.
- **Just start typing** — printable keys land in the command bar wherever your focus is, so no keystrokes are lost mid-hunt.
- **Ctrl+F** searches the live game window itself — land on the latest match, walk older/newer with Enter / Shift+Enter, Esc back to play.

### Free SimuCoins, claimed for you

Simutronics gives subscribers **free SimuCoins every month — but only if you claim them.** Lichborne can watch for them.

- **Turn it on per account**: **Settings → SimuCoins**, and flip the switch next to the account. Everything about setup lives there — which accounts are watched, Auto-claim, and each account's current status. (Only accounts whose password you've saved can be watched; there's nothing else to sign in with.)
- **When coins are waiting** the **coin** in the top bar lights up as **polished gold with a shine sweeping across it**, showing the count — click it, then **Collect available coins** to take them from every watched account at once. Prefer hands-off? Tick **Auto-claim** for that account and Lichborne claims them the next time it checks. (Epilepsy-safe mode keeps the gold and drops the shimmer.)
- **When there's nothing to claim** the coin sits **dull and quiet**, and the popover shows the store's own countdown to your next allotment.
- **By keyboard**: `/simucoin` (status), `/simucoin check`, `/simucoin claim` — or just `/sc`.
- **Checked once when you start the client**, plus whenever you press *Check now*. There's no background polling.

**What it does with your password:** nothing at all until you enable it for an account — and **Settings → SimuCoins** spells out exactly what will happen, right above the switch that does it. Once enabled, Lichborne signs in to **store.play.net** (Simutronics' own store) over HTTPS using the account password you already saved in Lichborne, reads your balance, claims if you asked it to, and signs out. Nothing goes anywhere else, and no store data is written to disk. You can turn any account back off in the same place. *(Thanks to Thires, whose [Genie SimuCoins plugin](https://github.com/Thires/SimuCoins) showed how this works.)*

---

## Feature Matrix: With Lich vs Without Lich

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

*Legend: ✅ works · ⚠️ works in a reduced form · ❌ needs Lich. More detail in [Appendix B](#appendix-b--lich-vs-direct-in-depth).*

*This table is about Lich, not the game. Some rows (the Graph map, Moons, Spell Monitor, Injuries Doll) are DragonRealms-only, and GemStone IV characters get their own Effects, Encumbrance and Creatures panels. See [DragonRealms and GemStone IV](#dragonrealms-and-gemstone-iv).*

> **A note on Lich-powered data.** Some features draw on things only **Lich** provides — the **map data**, community **scripts** (like `moonwatch`), Lich's **`drinfomon`** game-state modules, and **DRStat** variables. **Anything that relies on those may be reduced, degraded, or simply unavailable on a direct (no-Lich) connection** — and can also be affected if the underlying Lich script or a future Lich version changes. Lichborne always tries to degrade gracefully (fall back or hide, never crash), but if a feature depends on script- or Lich-provided data, treat full functionality as a **Lich** thing.

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `PageUp` / `PageDown` | Scroll the text window up / down a page |
| `Home` / `End` | Move the cursor to the start / end of your typed command |
| `Ctrl+Home` | Jump to the top of your text history |
| `Ctrl+End` | Jump back to the bottom and resume auto-scroll |
| `Ctrl+1` … `Ctrl+9` | Switch to character tab by slot |
| `Ctrl+Tab` | Cycle to the next character tab |
| `Ctrl+Shift+Enter` | Quick-Send — sends to **all** connected characters by default; untick to pick specific ones (pre-filled from the active command bar) |
| `Ctrl+F` | Search the live game window |
| `Ctrl+Enter` / `Alt+Enter` / `NumpadEnter` | Repeat last / second-to-last / send-or-repeat |
| `Esc` | Close the dialog on top — only that one. In the command line, clear it (or close the slash palette) |
| `Tab` / `Shift+Tab` | Move between buttons, tabs, list rows and switches; `Enter` or `Space` uses the one in focus |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom the whole window in / out / reset (every window; remembered on restart; also in Settings → Window zoom). A macro you bind to one of these keys takes over that key |

Plain `Home`/`End` edit the command box (where your cursor usually is); hold `Ctrl` to scroll the story window instead. Macro hotkeys (F1–F12, Ctrl/Alt combos) are set up in the Automations panel.

**On a Mac**, the Cmd key also works for the Lichborne chords — `Cmd+1…9`, `Cmd+Tab` isn't available (macOS owns it) but `Ctrl+Tab` works, `Cmd+Shift+Enter`, `Cmd+F` — and the Ctrl versions all keep working. The exception is zoom, which is Cmd only on a Mac: `Cmd+=` / `Cmd+-` / `Cmd+0`. Cmd+C/V/X/A always stay native, and Cmd combos can't be bound as macros (they belong to the OS).

---

## Getting Help

> **Reporting a bug?** Open **Help → About Lichborne** and include the line under
> the logo — it reads something like `v0.18.3 · macOS arm64` and tells us which
> build you're on. Windows, macOS and Linux behave differently in a few places,
> so that one line often saves a round-trip.


- **Discord** — the friendliest place for questions, bug reports, and chat. The invite is inside Lichborne, so download it first, then choose **Help → Discord**.
- **Help → About Lichborne** — shows your exact version, the credits, and links to the project on GitHub and the Discord. Handy to have open when reporting an issue (mention your version!).
- **GitHub** — [issues and releases](https://github.com/elanthia-online/Lichborne) live here.

When something looks off, a quick note with **your version number** and **what you were doing** is gold. Thank you!

---

## Appendix A — Slash Command Reference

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
- `/view` (switch Session / Overview) · `/view status` · `/view sort` · `/view set` · `/view stream` (see [Views](#views-session-and-overview))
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

---

## Appendix B — Lich vs Direct, in depth

**Why Lich is recommended.** Lich is a community proxy that sits between you and the game. It owns the heavy lifting: the **map data** Lichborne draws, **spell/buff timers**, persistent **variables**, and the whole **scripting** ecosystem (including `go2` travel and the repository). Connecting through Lich lets Lichborne surface all of that.

**What still works direct.** Everything that's about *display and configuration* is native to Lichborne and needs no Lich: themes, panels, the full automation suite (highlights/triggers/macros/aliases/mutes/substitutes), groups & modes, contacts, the room window, vitals, RT/CT/aim timers, the experience panel, session logs, slash commands, the Living Tableau, and even Catch Me Up (it reads your session log, not Lich). Lichborne's native automation is deliberately the **fallback** that makes a no-Lich connection viable — it's finite and GUI-configured by design, not a scripting engine (that's Lich's job).

**What degrades or needs Lich.** The **maps** need Lich's map files. The **Moons** Experience is powered by the community `moonwatch` script (Lich); without it, Moons waits for that feed and shows no sky. **Variables, scripts, profiles**, spell timers, and `go2` walking are Lich features by nature. More broadly: **any feature that draws on Lich scripts, Lich's `drinfomon` game-state modules, or DRStat variables can lose functionality on a direct connection** (and may be affected if the underlying script or a future Lich version changes). Lichborne degrades gracefully wherever it can — falling back to what the raw game stream provides, or hiding a piece rather than breaking — but if something depends on script- or Lich-supplied data, count on it being a Lich feature.

**The bottom line:** you can absolutely play direct, and it's a good experience — you'll just be missing the map and the script-powered extras. Most players run Lich.

---

## Appendix C — Where your settings live

Your setup is saved as plain **YAML** files you own — back them up, copy them to another machine, or share them. Everything lives in Lichborne's app-data folder:

| System | Folder |
|---|---|
| Windows | `%APPDATA%\lichborne\` |
| macOS | `~/Library/Application Support/lichborne/` |
| Linux | `~/.config/lichborne/` (or `$XDG_CONFIG_HOME/lichborne/` if you've set it) |

```
lichborne/
  profiles/
    {Name}@{SHARD}.yaml — one file per character (your per-character setup)
    _shared.yaml       — app-wide settings shared by every character
  Exports/             — Transfer bundles (.lb.yaml) you export
  Logs/
    {Name}@{SHARD}/    — session logs, one folder per character
  TriggerLogs/         — files written by a trigger's "log to file" action
  GenieMaps/           — the Genie maps, if you downloaded them (Update maps on the Graph map)
  DaMaps/              — Da'Maps (Damiza's maps), downloaded the same way; its paintings are kept in DaMaps/art
  window-state.json    — where each window was last placed (this computer only)
```

A character is its name on a shard, so `Tysong@GS3.yaml` and `Tysong@GSF.yaml` are two characters with their own setups. The shard is the game code (`DR`, `DRX`, `DRF`, `GS3`, `GSF`); a test server uses its Prime's file, so a character on DRT or GST keeps its `@DR` or `@GS3` setup. Files from before this naming (`{Character}.yaml`, `Logs/{Character}/`) are renamed once, the first time a newer Lichborne starts, and a copy of each old profile is kept in `profiles/PreKeyBackup/`.

Because it's all plain text, nothing is locked in. You almost never need to touch these by hand — Lichborne saves automatically, and [Transfer](#transfer-a-setup-between-your-characters) is the friendly way to move a setup between your own characters. But here's what's where:

### Your character profile (`{Name}@{SHARD}.yaml`)

One file per character, holding everything that's *about that character*:

- **Who it is** — account, character name, game/shard, whether it uses Lich, plus launcher extras: favorite, hidden, guild (or profession), circle (or level), your free-text **notes**, and the character's own Lich install if you gave it one.
- **Its theme.**
- **Everything you've set up for it** — panel layout & sizes, fonts & accessibility, all your highlights / triggers / macros / aliases / mutes / substitutes, contacts, groups & modes, your Experience scene options, map view preferences, and even your per-character command history.

### The shared profile (`_shared.yaml`)

One file, for the things that make sense **app-wide** rather than per character:

- **Your Lich setup** — the Lich path, Ruby path, port, and frontend, plus any per-game installs.
- **Where your map folders are** (the Lich and Genie map directories).
- **Session-log preferences** (see below).
- **Custom themes** you've made and your **named colors**.
- **All-Characters (global) rules** — the highlights/triggers/macros/aliases/mutes/substitutes you set to apply to your whole roster.
- **AI settings** (your model choice and consent flags — *not* your API key; see below).
- **App preferences** — "open each character in its own window," whether Analytics is on, whether you get character status toasts, each character's **colour** (from Edit profile), and the "Reconnect Last" roster.

> Your **API key** (if you use AI) is stored **separately and encrypted** by your operating system (DPAPI on Windows, the Keychain on macOS, libsecret or KWallet on Linux) — it's never part of these YAML files and never leaves your machine except to talk to Anthropic. See [AINOTICE.md](../AINOTICE.md).

*(Heads up: these are **Lichborne's** profiles. Your **Lich script** profiles are different files, inside your Lich installation — edit those from the [Lich Dashboard → Profiles](#the-lich-dashboard).)*

### Logging

Lichborne keeps a clean, dated **plain-text log** of every session — the game text, side-channels, the commands you typed, and connect/disconnect notices. Files are organized one **folder per character**, one **file per day** (`Logs\{Name}@{SHARD}\`), so they're easy to browse or archive. They're yours: plain text, nothing proprietary.

- **On by default**, and fully configurable in **Settings → Session Log** — what gets captured, how long logs are kept, and whether older days are compressed to save space.
- Read them without leaving the app via the **[Logs button](#session-logs)** (recent tail, search across days, jump-to-line), and build a clean transcript with the **Export** tool.
- Logs are kept **pristine** — features that transform your view (like [Mutes & Substitutes](#mutes--substitutes)) and the AI redaction that protects your private info **never** alter what's written to disk.

---

## Appendix D — Troubleshooting & known limits

- **Platforms:** Windows x64, Linux x64 (deb, rpm, AppImage) and macOS Apple Silicon, all in general release since 1.0.0. Report anything odd on Discord (**Help → Discord**).
- **First-install warnings** — expected on two platforms (no code-signing certs): Windows SmartScreen → **More info → Run anyway**. On macOS the download is quarantined, and Apple Silicon words that as **"Lichborne is damaged and can't be opened"** — it isn't damaged, that's Apple's phrasing for "not notarized". Clear it once with `xattr -cr /Applications/Lichborne.app` (or use **System Settings → Privacy & Security → Open Anyway** if macOS offers that instead).
- **Mac: updates need v0.21.1 or later.** Earlier Mac builds can't update themselves, so get v0.21.1 from the Releases page once. After that, updates arrive in the app, as on Windows and Linux.
- **Mac: "Lichborne wants to access your Desktop"?** That's the Lich **Auto-detect** looking for the wiki-standard `~/Desktop/Lich5` install — allow it (or browse to Lich manually).
- **Mac: the Keychain asks for your password?** Choose **Always Allow**. It can ask once when you first install v0.21.1, because the app's signature changed; updates after that keep the same one. If you deny it, Lichborne still connects, but your password isn't saved and you type it each time.
- **Linux: the Lich Dashboard shows "Couldn't read Lich's database"?** The message gives the reason. If it mentions `GLIBC`, your Linux is older than this build supports (Ubuntu 22.04, Debian 12 and Mint 21 are fine from v0.21.0 on).
- **Linux: "Remember password" greyed out?** No keyring service found — install GNOME Keyring or KWallet; until then, type the password each session.
- **Lich won't launch and says the Ruby and Lich paths look swapped (or, in older builds, `spawn EFTYPE`)?** The Ruby path must point at the Ruby program (`rubyw.exe` or `ruby.exe` on Windows) and the Lich path at `lich.rbw`. Wherever a pair is reversed, the editor shows a warning and a **Swap them** button: the default install and each **Lich install by game** row in **⚙ Lich Setup**, and a character's own install under its tile's **⋯ → Edit profile… → Lich install**. The launch message says which of those the character uses.
- **Windows: "Ruby was not found at …\current\bin\ruby.exe"?** `current` is the shortcut the Ruby for Lich installer keeps to your newest Ruby, and it's missing (installs older than the 4.0.9 installer don't have it) or points at a Ruby that was removed. Open **⚙ Lich Setup** and click **↺ Auto-detect**, which picks your newest Ruby folder instead, or reinstall Ruby for Lich to put the shortcut back. If Auto-detect finds nothing, its warning links the Lich install guide.
- **Linux/Mac: Lich won't launch from Lichborne but runs in a terminal?** Point the Ruby path at the **full rbenv path** (`~/.rbenv/shims/ruby`) — apps launched from the desktop don't see your shell's PATH. Auto-detect does this for you.
- **Map marker stuck?** The Lich Map tracks by room id and is most reliable — turn on DR's room-number display so titles show a number like `[Town Square] (12345)`. The **Graph** map places you by room number when Lich knows the room. Without Lich's map, or in a **?** room, it matches by room name + description + exits (the hand-drawn maps have no ids), so in areas full of identically-named rooms it can briefly lag. A **`LOOK`** resyncs any of them.
- **Hand bar says "Empty" but you're holding something?** The common cause was fixed in v0.13.3. For rare genuine gaps (e.g. spell-summoned items DR doesn't announce), a **`GLANCE`** always resyncs your hands.
- **Room descriptions came back after updating Lich to 5.23.0?** Lichborne follows your `FLAG DESCRIPTION` setting on either stream, but it learns it from the game's answer — type `FLAG` (or `FLAG DESCRIPTION OFF`) once after logging in and they stay off. Lich's `;display descflag on` also works, and the two don't fight.
- **A door, a sign or a moon offered "Add as a contact"?** Fixed in v0.21.0: only players get the people items; everything else gets Look.
- **Names aren't clickable?** `/richstream` tells you the setting and which stream this session is actually getting. Lich started with `--keep-fe-string` sends the older stream whatever you set.
- **Something looks wrong and you want to report it well?** Open the Debug panel and press **Capture XML** (or type `/log xml on`), reproduce the problem, note the time, then send the file from the `Logs/raw` folder (**File → Open Data Folder**, then `Logs/raw`) with that time. Each capture is its own file, named for your character and the time you started it (for example `Agan@DR_2026-12-09_15-42-26.xml`), so a short capture stays small. It records exactly what the game sent, time-stamped, plus the first word of each command you send (so `health`, never what follows it). It includes your whispers and anything else the game showed you and isn't redacted, so look it over before sharing it; it stops when you log out or press the button again.
- **Something looks wrong on the rich stream?** Set **Lich Setup → Game stream** back to **Legacy stream** (or type `/richstream off`) and reconnect, then tell us on Discord. `/richstream` says which stream you're on.
- **Lich won't start after updating Lich?** Recent Lich versions require a newer **Ruby** — check your Ruby version first. And if a very recent Lich shows raw protocol "garbage" instead of the normal game feed, update Lich to its latest patch (a known Lich-side hiccup fixed upstream).
- **A message says a file "was kept as `….unreadable-…`"?** Lichborne found a settings file it couldn't read (damaged by a crash, or edited by hand) and set it aside in the same folder instead of overwriting it. If it was a character's file, that character leaves the launcher until you add it again (**+ Add account**); when you then connect, its settings come back from the copy Lichborne keeps while you play. If you'd rather restore the old file, fix it (or rename the copy back) while Lichborne is closed. Saved passwords and AI keys work the same way; you may need to enter them again.
- **"No reply from the game for 15 seconds"?** The game answers every command, so this usually means the connection has dropped. Lich takes up to about a minute to shut down after that, and the tab stays connected until it does. Right-click the tab (or the Overview card) and choose **Reconnect**: it logs out and back in, in one step.
- **A command seems to hang while other text keeps coming, every so often?** If you use a VPN, try a session with it off. With NordVPN's NordLynx connected, one player's text stalled for 3–4 seconds about every 20 seconds, and the stalls stopped with it off. A reply is often just queued behind the stall, so `health` can look slow when it's the connection. Capture XML can measure this if you send us a file.
- **The Injuries panel doesn't match `health`?** Two things are normal. The game updates the panel on its own schedule, so it can take about 10 seconds to catch up after healing. And `health` can list faint scars that the game doesn't send to the panel. If a wound is still wrong about 15 seconds later, send a Capture XML with the time.
- **Ruby GTK script windows** (e.g. `kill-counter.lic`, `;vars setup`) are supported as of v0.9.1 (Lichborne now launches Lich the way Frostbite/Genie do). For variables specifically, the **Lich Dashboard → Variables** editor does the job in-app with no script window needed.

Still stuck? **Join us on Discord** (**Help → Discord** in the app) — we're happy to help.

---

## License

Lichborne is free, open-source software under the [BSD 3-Clause License](../LICENSE) (© 2026 Sekmeht and Binu) — the same license as Lich itself. DragonRealms, GemStone IV and Wrayth (formerly StormFront) are trademarks of Simutronics Corp.; Lichborne is an independent community project, not affiliated with or endorsed by Simutronics, and playing through it requires your own Simutronics account under Simutronics' terms of service.

---

*Happy adventuring in Elanthia! 🐉*
