# Appendix C — Where your settings live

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

Because it's all plain text, nothing is locked in. You almost never need to touch these by hand — Lichborne saves automatically, and [Transfer](transfer.md) is the friendly way to move a setup between your own characters. But here's what's where:

## Your character profile (`{Name}@{SHARD}.yaml`)

One file per character, holding everything that's *about that character*:

- **Who it is** — account, character name, game/shard, whether it uses Lich, plus launcher extras: favorite, hidden, guild (or profession), circle (or level), your free-text **notes**, and the character's own Lich install if you gave it one.
- **Its theme.**
- **Everything you've set up for it** — panel layout & sizes, fonts & accessibility, all your highlights / triggers / macros / aliases / mutes / substitutes, contacts, groups & modes, your Experience scene options, map view preferences, and even your per-character command history.

## The shared profile (`_shared.yaml`)

One file, for the things that make sense **app-wide** rather than per character:

- **Your Lich setup** — the Lich path, Ruby path, port, and frontend, plus any per-game installs.
- **Where your map folders are** (the Lich and Genie map directories).
- **Session-log preferences** (see below).
- **Custom themes** you've made and your **named colors**.
- **All-Characters (global) rules** — the highlights/triggers/macros/aliases/mutes/substitutes you set to apply to your whole roster.
- **AI settings** (your model choice and consent flags — *not* your API key; see below).
- **App preferences** — "open each character in its own window," whether Analytics is on, whether you get character status toasts, each character's **colour** (from Edit profile), and the "Reconnect Last" roster.

> Your **API key** (if you use AI) is stored **separately and encrypted** by your operating system (DPAPI on Windows, the Keychain on macOS, libsecret or KWallet on Linux) — it's never part of these YAML files and never leaves your machine except to talk to Anthropic. See [AI and your privacy](../pages/ai-privacy.md).

*(Heads up: these are **Lichborne's** profiles. Your **Lich script** profiles are different files, inside your Lich installation — edit those from the [Lich Dashboard → Profiles](lich-dashboard.md).)*

## Logging

Lichborne keeps a clean, dated **plain-text log** of every session — the game text, side-channels, the commands you typed, and connect/disconnect notices. Files are organized one **folder per character**, one **file per day** (`Logs\{Name}@{SHARD}\`), so they're easy to browse or archive. They're yours: plain text, nothing proprietary.

- **On by default**, and fully configurable in **Settings → Session Log** — what gets captured, how long logs are kept, and whether older days are compressed to save space.
- Read them without leaving the app via the **[Logs button](session-logs.md)** (recent tail, search across days, jump-to-line), and build a clean transcript with the **Export** tool.
- Logs are kept **pristine** — features that transform your view (like [Mutes & Substitutes](mutes.md)) and the AI redaction that protects your private info **never** alter what's written to disk.
