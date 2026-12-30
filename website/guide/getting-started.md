# Getting Started

Three steps and a one-time in-game command, and you're playing.

## 1. Install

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

## 2. Set up Lich (recommended)

**Lich** is a separate, community-maintained proxy that supercharges any DragonRealms or GemStone IV client. It's what unlocks maps, spell timers, variables, and scripts in Lichborne.

- Install it per the **[official Lich install guide](https://github.com/elanthia-online/lich-5/wiki/Documentation-for-Installing-and-Upgrading-Lich)** — Windows has a one-click installer; Linux/Mac follow the wiki's steps (Lich in `~/Lich5`, Ruby 4.0+ via rbenv or your distro).
- **Already running Lich** for Genie, Profanity, or another client? You're set — no reinstall.
- In Lichborne, open **Lich Setup** (the **⚙ Lich Setup** button on the launcher, or **Settings → Lich Setup → Open Lich Setup…**) and hit **↺ Auto-detect**. Green checkmarks mean you're good. It knows each platform's standard install spots (on a Mac, the first detect asks permission to look at your Desktop folder — that's where the wiki's install lands). If your Ruby is older than 4.0, the dialog warns you — current Lich won't start on it. On Windows, Lichborne uses `C:\Ruby4Lich5\current`, a shortcut the Ruby for Lich installer keeps pointed at your newest Ruby, so updating Ruby needs no change in Lichborne. That works for Ruby for Lich in any folder, not just on `C:`.

**One Lich for both games, or one each.** Every character uses the install you just set up, unless you say otherwise. Under **Lich install by game** in Lich Setup, set DragonRealms or GemStone IV to **Its own install** to run that game's characters from a different Lich folder (**Same as the install above** puts it back). A single character can have its own too: on its tile, ⋯ → **Edit profile…** → **Lich install**. Changes apply from the next connect, and `/lich install` tells you which install the character in front of you is using.

*Prefer no Lich? You can skip this entirely — see [Connecting](playing-a-team.md).*

## 3. Log in

![The Lichborne launcher, with a tile for each of four characters and an Attach button on each](../public/img/shots/launcher.webp)

1. On the launcher, click **+ Add account**. Enter your **account name** and **password**, then pick a **Game**: the shards are grouped under **DragonRealms** (Prime, Platinum, The Fallen) and **GemStone IV** (Prime, Shattered). Click **Next →**.
2. Lichborne lists the characters on that account for that game. Tick the ones you want and it makes a tile for each. Play both games on one account? Run **+ Add account** once for each game.
3. On a tile, choose **LICH** or **DIRECT**, then click **Connect →**. Each tile names its shard (for example *GemStone IV Shattered*).

The test instances aren't in the Game list: they mirror Prime, so pick Prime and flip the tile's **TEST** pill when you want the test server. The character keeps the same settings either way.

Once your saved characters span both games, an **All** / **DR** / **GS** filter appears on the launcher to show one game at a time.

## 3b. Or: attach to a Lich that's already running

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

## 4. One-time in-game setup

Once you're in, run this **once**:

```
SET STATUSPROMPT
```

This tells DragonRealms to put your current state (stunned, prone, unconscious and so on) in front of every `>` prompt. Lichborne reads it for the **Unconscious** marker on the icon bar and the `$unconscious` trigger variable, which DragonRealms reports nowhere else. Your vitals and roundtime don't depend on it. If you've used Wrayth, you've likely done this already.

*(EXPBRIEF works either way — the Experience panel handles it on or off.)*
