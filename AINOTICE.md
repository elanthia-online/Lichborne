# Lichborne — AI Processing & Privacy Notice

This document explains **how Lichborne uses AI, what data is involved, and how your
private information is protected.** It covers only the AI-related parts of Lichborne.
It grows as AI features are added.

_Last updated: v2.0.0._

---

## The short version

- **AI is off by default and completely optional.** Nothing is read for AI and nothing
  is sent anywhere until you turn AI on in **Settings → AI**.
- **AI can run on your own computer.** The recommended setup is a model installed in
  [Ollama](https://ollama.com) on your computer, on Windows, macOS or Linux (Lichborne recommends `gemma3:4b` and is tested
  with it; you install it yourself, Lichborne never downloads a model). With it, **nothing you play leaves your
  machine**: Lichborne only ever talks to Ollama at `127.0.0.1` (this computer).
- **Or bring your own key.** You can use **your** Anthropic (Claude) API key instead.
  There is no Lichborne server in the middle: requests go directly from your machine to
  Anthropic, and Lichborne asks you first with a one-time disclosure for each feature.
- **Credentials and account identifiers are scrubbed** from text about you before it is
  handed to a model: your account **PIN / identification numbers**, **passwords** and
  **account username**.
- **AI advises and summarizes. It never plays the game.** It cannot send a command to
  the game, ever. A command Sage suggests is typed into your command bar for you to
  read and send yourself.

---

## Where AI runs

| | Ollama on this computer (recommended) | Your Claude API key |
|---|---|---|
| Where your text goes | Nowhere. The model runs on your computer. | To Anthropic (`https://api.anthropic.com`), directly, with your key. |
| Asks before sending | Nothing is sent, so there is nothing to ask. Settings says so. | Yes: a one-time disclosure per feature (Catch Me Up, Sage). |
| Cost | Free. | Billed to your own Anthropic account. |
| Address used | Always `127.0.0.1`. Only the port can be changed. | Anthropic's API. |

**Ollama's cloud models are never used.** If you sign Ollama in to an ollama.com account it can also list models that run on Ollama's servers (their names end in `:cloud`). Lichborne leaves them out of its list and refuses to call one, so a local setup stays local.

Lichborne does not install or start Ollama, and never downloads a model. You install
Ollama and choose a model yourself; Lichborne lists the models it finds. It does ask
Ollama to load the model you chose into memory and to unload it again (when you turn AI
off, choose another model, or close Lichborne). Those requests carry the model's name
and nothing else: no game text.

A model's answers can be wrong, on either setup. Sage shows what it was given to answer
from so you can check.

---

## What AI features exist today

| Feature | What it does | What it reads |
|---|---|---|
| **Catch Me Up** (`/ai catchup`) | Summarizes what you missed over a time window | Your session **log** for that character across the window (or, if logging is off, the text on your screen) |
| **Sage** (the chat icon in the app bar, or `/sage`) | Answers questions about Lichborne, your character and where things are. DragonRealms characters only for now. | Only what your question needs, listed below |

---

## Catch Me Up: what is read and sent

Nothing is read until you ask (for example `/ai catchup 2h`). Then:

- The slice of **that one character's** game text for the window is gathered (in the
  main process), **de-duplicated**, and **redacted** (see below).
- That text, plus a small factual summary of it ("3 ranks gained, 2 deaths"), goes to
  the model you chose, and the summary streams back.
- State readouts that are only tables (inventory list, spell list, experience table)
  are **left out**.
- **On a local model** a long window doesn't fit in one request, so Lichborne reads the
  log in parts, takes short notes on each, and writes the recap from the exact totals
  plus those notes. All of it stays on your computer.
- If you set a **Response voice** (Settings → AI), that short text you typed is included
  so the summary is written in that voice.

The header on every summary says what window and how much text it covered, and which
model wrote it.

---

## Sage: what is read and sent

Sage gathers nothing while it sits idle. When you ask a question, Lichborne collects
reference text for **that question only** and hands it to the model together with your
question and the last few turns of the conversation. The model cannot look anything up
itself.

What may be gathered, and when:

| Source | When | What |
|---|---|---|
| Your character right now | a question about your character or the game, never one about Lichborne itself | The room's name, exits and who is in it, vitals, status, hands, timers, commands being held, active spells and injuries the game window is showing. Only the parts your question is about are sent (your hands for "what am I holding"); all of them when the question names no subject. The room's description goes only with a question about the place or what is happening. |
| More about your character | when the question is about them | The last HEALTH reading, skills, your group, the sky and date, combat and the creatures in it, running scripts, people **from your contact list** who are in the room or named in the question (with your notes on them), this play session, what you are wearing, and how you are connected (through Lich or not, the game instance, and the **names of your other characters open in Lichborne**) |
| Recent game text, from your session log | when the question is about what is happening ("what just happened", "what am I doing") | The newest lines of the **last 5 minutes of this character's session log** (every logged window; Lichborne's own notices and table-like windows such as experience and inventory are left out). With session logging off, the newest lines of your game window and open stream windows instead. For "what is my character doing", the commands in those lines are also listed: what was sent, which Lich script sent it, and how long ago |
| Lich (DRInfomon) | when the question is about your character and you play through Lich; never for a question about Lichborne itself | Your character sheet and stats, every skill, known spells, **bank balances**, where Lich places the room and who in it is dead, lying down or sitting, and the Lich scripts running (their names and what they were started with) |
| Your session log, the last hour or day (tallies only) | when you ask what you did over the last hour or day, whether you are hurt (what hit you), or who has been talking near you | Counts made on your computer from this character's session log: deaths, skill ranks gained, hits taken (by what, and where), work orders, bank changes, and the names of people who spoke nearby. **The log's text is not included.** |
| Your note on this room | when Lich says which room you are in | The note you wrote for it on the map |
| Your rules | when the question is about them | Your highlights, triggers, macros, aliases, mutes and substitutes, your rule groups, and whether each is on or broken. **A webhook address is never included.** |
| Map data | when the question is about a place, or about what to hunt | Lich's map and dr-scripts' lists of shops, services and hunting grounds on this computer. For a hunting question, your weapon and defence ranks (the same ones the Lich row sends) are listed beside the hunting grounds they fit. |
| dr-scripts' data files | when the question is about something they hold: a town's coin and services, what heals a wound, a script setting, a recipe, a spell, what your ranks let you steal, study or observe, an Immortal's altar, or the trap in front of you | Looked up in the `base-*.yaml` files in Lich's `scripts/data` folder on this computer. **Only the entries your question names are handed over, never a whole file.** Beside them go the facts they are held against: your wounds, your Thievery, Scholarship or Outdoorsmanship ranks, your circle and guild, the names of the Lich scripts running, and for the trap question the last few minutes of game text. The files are public game data and hold nothing about you; Lichborne only reads them. |
| Your other characters | when you ask in the Overview about everyone or about several characters, or pick "How are my other characters doing?" | For each DragonRealms character open in that window: the same "right now" state as above (room, vitals, status, hands, roundtime, active spells, wounds), plus who is hurt, in roundtime, disconnected or in the same room, worked out by Lichborne. Every account name is removed first |
| How often your rules fire | when you pick "Which rules fire most, and which never fire?" | Each rule's fire count, when Automation Analytics is on |
| What a rule can do | when you ask for a trigger, macro or alias to be made | The list of trigger actions and the `$variables` a rule can use. They ship with Lichborne. Nothing about you. |
| About Lichborne | when the question is about Lichborne itself | Its version, the system it runs on, and the credits from the About window. Nothing about you. |
| Lichborne's guide and commands | when the question is about Lichborne | Parts of the User Guide and the slash command list. They ship with Lichborne. |

**Picking a question** (Sage's default way to ask) sends less, not more: only the data that one
question names, from the same sources as the table above, and none of the earlier conversation. Each block
of it is labelled with where it came from and how current it is. The question *What can Sage read?*,
under Lichborne help, lists every piece of data Sage can read; that one is shown without a model.

**Some typed questions never reach a model at all.** When you ask Sage to make a highlight,
mute or trigger and your question names every part of it, Lichborne writes the command itself
and shows it. When you ask about game lore it doesn't hold (what a creature is weak to, what a
spell does), it says so and offers a wiki button; when dr-scripts' data names the thing (a
spell's guild, skill and spellbook, or what a herb treats), it shows what the data holds first. Those answers are
tagged **Answered by Lichborne**, and nothing is sent anywhere for them.

**The Lich read** is one fixed, read-only question to the Lich already running your
session. It changes nothing, and it is asked only when a question needs it.

**With Ollama** all of this stays on your computer. **With a Claude key**, whatever was
gathered for the question is sent to Anthropic with it. Sage asks once before the first
time, and until you agree it answers from the guide alone and sends nothing.

Under each answer, **Sources** lists what Sage was given, and **Show what Sage was
given** shows the exact text. That text is kept in memory for the newest answers only
and is gone when Lichborne closes.

**Your conversation with Sage** is saved with that character's profile on your computer
(the last 40 messages) so it is still there next time. **New question** or **New chat** in Sage, or
`/sage clear`, deletes it. It is never written to your session log.

**Buttons and commands in an answer.** A Lichborne command that only opens or shows
something (the guide, a list of your highlights) runs when you click it. Anything else,
including every game command and Lich script, is typed into your command bar and waits
for you. **Look up … on the wiki** opens the game's wiki in your browser, which sends
those few words to the wiki.

**With AI turned off, Sage is not there at all**: no button and no window, and `/sage` only tells you AI is off.

---

## What is NOT sent — PII & credentials

**Your private information is removed from text about you before it is handed to a
model**, local or not. Specifically:

- **Passwords** are never part of the game text in the first place. Logging in uses a
  separate channel, and a saved password is stored **locally, encrypted by your
  operating system** (DPAPI on Windows, the Keychain on macOS, libsecret or KWallet on
  Linux). Any text that *looks* like a labelled password is also redacted as a safety net.
- **Your Simutronics account PIN / identification numbers** (the output of the in-game
  `PIN` command) are **redacted**.
- **Your account username** is **redacted**.
- **Card-length / long identifier numbers** are redacted defensively.

This happens **only on the copy handed to the model**. Your **session log on disk stays
untouched**, and so does what you see on screen. Text that ships with Lichborne or Lich
(the guide, the map data) is passed as it is.

> **Honest limitation:** the redaction targets *known* sensitive shapes (the PIN
> output, labelled credentials, your account name, card-length numbers). A secret typed
> as ordinary text with no label looks like any other sentence and cannot be detected.
> Treat this as a strong safety net, not an absolute guarantee, and don't paste secrets
> into the game.

## Your API key (Claude only)

- Stored **on your machine only**, encrypted by the operating system (Electron's
  **safeStorage**). If your system has no secure storage, the key is not saved at all.
- **Never leaves your machine except to authenticate directly with Anthropic.** It is
  not sent to any Lichborne server (there isn't one), and it never crosses into the
  display side of the app.

Ollama needs no key.

## What the AI can and cannot do

- It can **advise, summarize, compose, and decorate**.
- It **cannot issue game commands**. No AI output is ever sent to the game. This keeps
  every AI feature within Simutronics' policies.

## Your data at Anthropic (Claude only)

Because this is **your** API key talking **directly** to Anthropic, the handling of that
request is governed by **your agreement with Anthropic** (their API terms and privacy
policies), not by Lichborne. Lichborne adds no server, no logging of your prompts, and
no third party.

## Turning it off

- `/ai off`, or **Settings → AI → Enable AI features**, turns every AI feature off at
  once. Sage disappears with it.
- Remove your Claude key in **Settings → AI**; with no key, nothing can be sent to
  Anthropic.

The full list of what Sage can read, entry by entry (where each piece of data lives, how current it
is, whether it is cleaned of account details, and which questions read it), is in the
[AI data catalog](docs/Lichborne-AI-Datacatalog.md). It is generated from the code.

---

_Questions or concerns about AI data handling? Raise them with the developer on Discord (the
invite is inside Lichborne: **Help → Discord**) or on GitHub._
