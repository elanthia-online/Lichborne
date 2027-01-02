# Lichborne AI data catalog

> **Generated file.** Written by `node tools/gen-ai-datacatalog.mjs` from the code: the data points and picked questions (`sageCatalog.ts`), the free-chat sources (`sageSources.ts`), the subject words (`sageSubjects.ts`), the dr-scripts files and the books that read them (`shared/lichKnowledge.ts`, `sageKnowledge.ts`), and Catch Me Up's limits (`catchupPrompt.ts`). Do not edit it by hand: change the code and run the script. `--check` reports whether this file is out of date.

This is the full list of what Lichborne's AI features can read, written so it can be audited: every piece of data the helper **Sage** can read, and what **Catch Me Up** reads. Each entry says where the data lives, how current it is, whether it is about you (and so cleaned of account details before a model sees it), and what must be fetched to read it. For the privacy side (what is sent where, and the consent steps), see [AI and your privacy](ai-privacy.md).

Counts: **62 data points**, **86 picked questions** in **9 topics**, **11 free-chat sources**, **25 of 32 dr-scripts data files** read. Sage is for DragonRealms characters only for now.

## Rules that hold for every entry

- **AI is off until you turn it on** (Settings → AI). With it off, nothing here is read.
- **Nothing is read until you ask.** No data point is gathered, parsed or stored while Sage is idle.
- **Sage never sends a command to the game and never changes a file.** A command in an answer is typed into your command bar for you to send, or, when it only opens or shows something in Lichborne, run on your click.
- **Lichborne gathers; the model only words it.** The model is given the text below and nothing else. It calls no tools and has no access to your files, the game, or the network.
- **A local model stays on this computer.** With Ollama, Lichborne talks only to `127.0.0.1`. The model Lichborne recommends and is tested with is `gemma3:4b`. With a Claude key, the gathered text goes to Anthropic after you agree to it once per feature.
- **Personal data is cleaned first.** Entries marked "about you" pass through Lichborne's redaction (account names, passwords and PIN output are removed) before any model sees them. Guide text and map data ship with Lichborne or Lich and are sent as they are.
- **Every fact is stated, "none" and "not read yet" included.** A data point that can't be read says so with the reason (no Lich, no map data) instead of returning nothing.
- **Comparisons are made in code.** Which skill is lowest, which spell runs out first, which hunting ground fits, whether a character is busy or idle: Lichborne works these out and states the answer, so a small model is not asked to compare numbers.

## Where data comes from

| Origin | What it is |
|---|---|
| **Lich** | Lich's memory (DRInfomon), read with one quiet query |
| **Lich map** | Lich's map of the game world, on this computer |
| **dr-scripts** | dr-scripts' data files in Lich's scripts/data folder |
| **Game** | the game itself, as Lichborne is showing it right now |
| **Lichborne** | Lichborne itself: your setup, its guide, its own records |

## How current it is

| Freshness | Meaning |
|---|---|
| `live` | live: as of this moment |
| `asked` | read when you ask |
| `seen` | as last seen (it can be out of date) |
| `file` | from a file that changes only when it is updated |

## Data points

One entry per named thing Sage can read. "Used by" counts the picked questions that read it.

### From: Game

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `now.who` | Who you are playing | The character's name, guild as the game client knows it, and whether the connection is up. | character | `live` | yes | no | nothing (already in memory) | 0 |
| `now.room` | The room you are in | The room's name and description, its exits, and the players, creatures and things in it. | room, people, creatures | `live` | yes | no | nothing (already in memory) | 4 |
| `now.vitals` | Vitals and status | Health, mana, stamina, spirit and concentration, posture, and conditions such as bleeding, stunned or hidden. | condition | `live` | yes | no | nothing (already in memory) | 4 |
| `now.hands` | What is in your hands | What the right and left hand hold. | gear | `live` | yes | no | nothing (already in memory) | 1 |
| `now.spells` | Active spells and effects | The prepared spell, every active spell or effect with its time left, and which runs out first. | magic | `live` | yes | no | nothing (already in memory) | 2 |
| `now.injuries` | Wounds and scars | Every wounded or scarred body part from the game's injury window, and the last HEALTH reading. | condition, injuries | `live` | yes | no | nothing (already in memory) | 2 |
| `now.gear` | What you are wearing | The worn items from the game's inventory window. | gear | `seen` | yes | no | nothing (already in memory) | 1 |
| `now.group` | Your group | The members of the character's group and their state. | people | `seen` | yes | no | nothing (already in memory) | 1 |
| `now.fight` | The fight | Balance, position and range, and each creature in the fight: which is on you, which you face, how far each is. | fight, creatures | `live` | yes | no | nothing (already in memory) | 1 |
| `now.recent` | Recent game text | The newest lines of the game window and open stream windows. | moment | `live` | yes | no | nothing (already in memory) | 0 |

### From: Game + Lichborne

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `now.timers` | Roundtime and timers | Roundtime, cast time and aim time left, and commands Lichborne is holding until roundtime ends. | timers, fight | `live` | yes | no | nothing (already in memory) | 1 |
| `now.sky` | Weather, time and moons | The weather, the Elanthian date and time of day, and which moons are up, as last seen. | sky | `seen` | yes | no | nothing (already in memory) | 1 |
| `me.others` | Your other characters | Every other DragonRealms character open in this window, side by side: health, wounds, roundtime, what each holds and where each one is. | people, condition | `live` | yes | no | nothing (already in memory) | 1 |

### From: Lichborne + Game

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `now.doing` | What you are doing | Worked out from the last 5 minutes of the session log (the screen when logging is off): the command the character is on now and the game's reply, the commands just before it, how many were sent and of what kind, whether a Lich script sent them, and the scripts running. | moment, scripts | `asked` | yes | no | the last few minutes of the session log, read on this computer (its newest lines are handed over) | 1 |

### From: Lichborne

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `log.recent` | Your session log: the last 5 minutes | The newest lines of the last 5 minutes of this character's session log, every logged window included. With session logging off, the newest lines on screen. | moment | `asked` | yes | no | the last few minutes of the session log, read on this computer (its newest lines are handed over) | 3 |
| `me.session` | This play session | How long this session has run, ranks gained, deaths and rooms visited. | session, skills | `live` | yes | no | nothing (already in memory) | 1 |
| `log.hour` | Your session log: the last hour | Exact tallies from this character's session log for the last hour: deaths, skill ranks gained, hits taken (by what and where), work orders, bank changes, and who spoke nearby. The log's text itself is not given. | session, moment, skills, fight, money | `asked` | yes | no | the session log for that stretch, read and counted on this computer (no log text is handed over) | 1 |
| `log.day` | Your session log: the last day | The same exact tallies from this character's session log for the last 24 hours. | session, skills, fight, money | `asked` | yes | no | the session log for that stretch, read and counted on this computer (no log text is handed over) | 1 |
| `log.hits` | What hit you in the last hour | From the session log, counted: how many hits landed on the character in the last hour, the worst, what landed them, on which body parts, and any deaths. | injuries, fight, condition | `asked` | yes | no | the session log for that stretch, read and counted on this computer (no log text is handed over) | 1 |
| `log.spoke` | Who spoke near you in the last hour | From the session log, counted: the people who spoke near the character in the last hour, most talkative first, with how many lines each. What they said is not included. | people, moment | `asked` | yes | no | the session log for that stretch, read and counted on this computer (no log text is handed over) | 1 |
| `me.connection` | How you are connected | Whether the character is connected through Lich, directly or attached, and the player's other characters that are logged in. | connection | `live` | yes | no | nothing (already in memory) | 1 |
| `me.characters` | Your characters that are logged in | Every character of yours that is open in Lichborne, the one asking included, and which of them are connected. | connection | `live` | yes | no | nothing (already in memory) | 1 |
| `me.people` | People you know here | What the contact list says about the people in the room. | people | `seen` | yes | no | nothing (already in memory) | 2 |
| `rules.highlight` | Your highlights | Every highlight the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.trigger` | Your triggers | Every trigger the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.macro` | Your macros | Every macro the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.alias` | Your aliases | Every alias the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.mute` | Your mutes | Every mute the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.substitute` | Your substitutes | Every substitute the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `rules.groups` | Your rule groups | The rule groups, which are on, and the active Group Mode. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `help.guide` | Lichborne's guide and commands | The parts of the User Guide and the slash commands that cover a topic. | help | `file` | no | no | nothing (already in memory) | 14 |
| `app.about` | About Lichborne | Lichborne's version, the system it runs on, who made it, and where its source and Discord are. | help, app | `file` | no | no | Lichborne's version and platform | 1 |
| `app.triggerActions` | What a trigger can do | Every action a trigger can have (command, echo, toast, notify, sound, flash, beep, log, webhook, variable), what each does, and how a trigger is made. | rules, help | `file` | no | no | nothing (already in memory) | 2 |
| `app.variables` | Variables a rule can use | The $variables a trigger, a macro and an alias can use, and what each one stands for. | rules, help | `file` | no | no | nothing (already in memory) | 1 |
| `rules.usage` | How often your rules fire | Which rules have fired most and which have never fired, when Automation Analytics is counting. | rules | `live` | yes | no | your rules, read from this character's setup | 1 |
| `app.catchup` | Catch Me Up | How to get a recap of what happened while you were away, with the command for common lengths of time. | moment, help | `file` | no | no | nothing (already in memory) | 1 |
| `app.whatsNew` | What is new in this version | The guide's list of what changed in the version you are running. | help, app | `file` | no | no | nothing (already in memory) | 1 |
| `app.commands` | Every kind of slash command | One line for each kind of slash command Lichborne has. | help | `file` | no | no | nothing (already in memory) | 1 |
| `sage.catalog` | What Sage can read | This list: every piece of data Sage can read and where each one lives. | help | `file` | no | no | nothing (already in memory) | 1 |

### From: Lich

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `lich.sheet` | Character sheet | Guild, circle, race, gender and age, the eight stats, TDPs, favors and encumbrance. | character, sheet | `asked` | yes | no | one read-only query to Lich | 2 |
| `lich.skills` | Every skill | Every skill with its ranks, percent to the next rank and learning pool, which are mind locked, which are not learning, and the lowest and highest in each skill set. | skills | `asked` | yes | no | one read-only query to Lich | 2 |
| `lich.gains` | Ranks gained this session | Each skill's ranks gained since Lich started tracking this session. | skills, session | `asked` | yes | yes | one read-only query to Lich | 1 |
| `lich.rested` | Rested experience | Rested experience stored, usable this cycle, and when the cycle refreshes. | skills | `asked` | yes | yes | one read-only query to Lich | 1 |
| `lich.magic` | Spells and abilities known | Every spell, ability and feat the character has learned. | magic | `asked` | yes | yes | one read-only query to Lich | 1 |
| `lich.banks` | Bank balances | The balance in each town's bank as Lich last saw it, in that town's currency. | money | `seen` | yes | yes | one read-only query to Lich | 1 |
| `lich.scripts` | Lich scripts running | The Lich scripts running now, with what each was started with, and which are paused or hidden. | scripts | `asked` | yes | no | one read-only query to Lich | 1 |

### From: Lich + Lich map

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `lich.room` | The room, as Lich has it | The area the map gives the room, indoors or outdoors, living and dead creatures, players lying down or sitting, and group members here. | room, people, creatures | `asked` | yes | yes | one read-only query to Lich | 3 |

### From: dr-scripts + Lich + Lich map

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `map.hunting` | Hunting grounds for your ranks | The hunting grounds whose rank range suits the character's weapon and defence ranks, best fit first then nearest, with what dr-scripts notes about each. | hunting, skills, places | `asked` | no | no | one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 1 |
| `ds.town` | This town: its coin and services | The town the character is in (or one you name): its currency, the money exchange and its fee, every service dr-scripts lists with its room, the guild leaders, and the attribute training rooms. | places, money | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 1 |
| `ds.recipes` | Crafting recipes | A recipe named in the question: its craft and discipline, the chapter of the craft book, how much material it takes, its parts and herbs, whether it can be a work order, where each part is sold, and for an alchemy herb what it prepares into and the Outdoorsmanship it takes to forage. | crafting, places | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 0 |
| `ds.stealing` | What can be stolen at your ranks | The items dr-scripts lists to steal whose recorded Thievery range holds the character's ranks, nearest first, each with its room; or the nearest ones above and below when none fits. | skills, places | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 1 |

### From: Lich map + dr-scripts

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `map.here` | What the map lists for this room | The room's place on Lich's map, and the services, shops, hunting ground and forage dr-scripts files under it. | room, places | `file` | no | no | one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 2 |
| `map.find` | Where something is | The rooms where a named service, shop, hunting ground or forage item is, nearest first, each with its walk command. | places | `file` | no | no | one read-only query to Lich; Lich's map and dr-scripts' data files, loaded from disk | 20 |

### From: dr-scripts + Lich map

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `ds.remedies` | What heals each wound | For each wounded or scarred body part (the character's own, or one you name): the herbs and made remedies dr-scripts uses for it, and the nearest shop selling each herb with its listed price. | injuries, places | `file` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; Lich's map and dr-scripts' data files, loaded from disk | 1 |
| `ds.theurgy` | Immortals, altars and theurgy supplies | An Immortal named in the question: its aspect and the favor altars to it, nearest first. A theurgy supply named: where it is sold and its listed price. With neither: the nearest town's altars and supply shops. | places | `file` | no | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; Lich's map and dr-scripts' data files, loaded from disk | 0 |

### From: dr-scripts + Lich

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `ds.scripthelp` | dr-scripts settings | dr-scripts' own description of a script setting named in the question (what it does, an example, which scripts read it), the settings a named script reads, or the settings read by the scripts running now. | scripts | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich | 1 |
| `ds.spells` | Spell and ability data | A spell or ability named in the question: guild, skill, mana type, spellbook and tier, abbreviation, cyclic or ritual, and whether the character knows it. With none named: everything the character knows, sorted by skill. Not what a spell does. | magic | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich | 1 |
| `ds.charts` | Anatomy charts for your Scholarship | How many anatomy charts the character's Scholarship reaches, the hardest within reach, the next to open up, and the requirement of any chart named. | skills | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich | 1 |
| `ds.constellations` | What can be observed at your circle | The suns, moons, planets and constellations a Moon Mage of the character's circle can observe, with and without a telescope, the next to open up, and the circle, telescope need and prediction pools of any one named. | skills, sky | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich | 1 |
| `ds.reference` | Skill sets and creature kinds | Which skill set a skill belongs to, the skills in a set, what a guild's primary magic is called, and which creature names dr-scripts counts as undead or constructs. | skills, creatures | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; one read-only query to Lich | 0 |

### From: dr-scripts + Game

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `ds.picking` | The trap or lock in front of you | Which kind of trap the newest trap description in the game text matches, and where the game's last appraisal of a lock or trap sits on its ladder from easiest to hardest. Lockpick prices by town when asked. | moment | `asked` | yes | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk; the last few minutes of the session log, read on this computer (its newest lines are handed over) | 1 |

### From: dr-scripts

| Id | Name | What it gives | About | Freshness | About you (redacted) | Needs Lich | Fetched first | Used by |
|---|---|---|---|---|---|---|---|---|
| `ds.files` | The dr-scripts data files Sage reads | Every base data file in Lich's scripts/data folder: what it holds, what Lichborne takes from it, what is left out, and whether it could be read just now. | help | `file` | no | no | dr-scripts' data files (remedies, recipes, script settings and the rest), read from disk | 1 |

## dr-scripts data files

dr-scripts keeps what its scripts know in `base-*.yaml` files in Lich's `scripts/data` folder. This is every one of them: what it holds, whether it is read, and what is left out. A file is read two ways. As **places** it gives a name and its rooms to the Graph map's Find and to Sage's place search. As **knowledge** it is read by one of the books below, which looks up what a question names and states it; a file is never handed to a model whole. Lichborne only reads these files, on this computer, when a question or a map needs them. They are public game data and hold nothing about you.

**Nothing from these files is written into Lichborne.** Each time a question needs them, Lichborne checks every file's size and modified time and reads them again when any changed, so a dr-scripts update shows in the next answer with no restart. An entry dr-scripts adds to a file that is read (a new town service, a new spell) is found without a change to Lichborne. What IS fixed in Lichborne: which files are read (the table below), which fields of an entry are taken (the "Left out" column), and how an answer is laid out. A new file, or a new field on an entry, is not read until Lichborne is taught it.

| File | What it holds | Read as places | Knowledge book | Left out |
|---|---|---|---|---|
| `base-town.yaml` | Each town's services with their rooms: bank, exchange, vault, repairers, gem shop, pawn shop, tannery, empath, locksmith, guild leaders, attribute trainers, favor altars. Also the town's currency and the exchange fee. | yes | `ds.town` | The room lists scripts wander through (attunement rooms, perceive-health rooms, wandering NPC rooms) are counted, not listed. |
| `base-hunting.yaml` | Every hunting ground with its rooms, and in comments its rank range and notes. | yes | none | How an escort script enters a ground. |
| `base-forage.yaml` | Every forage item with the rooms it is found in. | yes | none |  |
| `base-shrines.yaml` | Shrines by town. | yes | none | The steps a script takes to enter and pray. |
| `base-mining.yaml` | Mining areas and their rooms. | yes | none |  |
| `base-lumber.yaml` | Lumberjacking areas and their rooms. | yes | none |  |
| `base-athletics.yaml` | Climbing and swimming practice spots, with Athletics ranges in comments. | yes | none | Whether a script hides first. |
| `base-crafting.yaml` | Each crafting society by town (work-order NPC, anvils, looms, supply rooms), and for recipes: what each stock material costs and where each recipe part is sold. | yes | `ds.recipes` | Order numbers on shop menus, the replies a repair NPC gives, and where scripts idle or drop trash. |
| `base-consumables.yaml` | Ammunition and a few other consumables: shop room and price by town. | yes | none |  |
| `base-healingherbs.yaml` | Healing herbs sold in each town: shop room and price. | yes | `ds.remedies` |  |
| `base-art.yaml` | Art to study for Appraisal and Scholarship. | yes | none |  |
| `base-remedies.yaml` | Which made remedy (salve, potion, ointment…) treats which body part, for wounds and for scars. | no | `ds.remedies` |  |
| `base-herbs.yaml` | Which raw herb treats which body part, for wounds and for scars. | no | `ds.remedies` |  |
| `base-help.yaml` | dr-scripts' own description of each script setting: what it does, an example, and which scripts read it. | no | `ds.scripthelp` |  |
| `base-recipes.yaml` | Every crafting recipe dr-scripts knows: its craft, the chapter of the craft book it is in, how much material it takes, the parts and herbs it needs, and whether it can be a work order. | no | `ds.recipes` |  |
| `base-ingredients.yaml` | Alchemy herbs: what each dries or crushes into, the Outdoorsmanship ranks needed to forage it, and a room for it by town. | no | `ds.recipes` |  |
| `base-spells.yaml` | Every spell with its guild, skill, mana type and abbreviation, whether it is cyclic, a ritual or metamagic; and the Barbarian abilities with their commands. | no | `ds.spells` | How much mana a script prepares and when it recasts (script tuning, not game facts), and the game messages scripts wait for. |
| `base-textsubs.yaml` | Each spell's spellbook, tier and type. | no | `ds.spells` | The link-writing rules for the textsubs script. |
| `base-stealing.yaml` | Items that can be stolen, by town and room, with the Thievery ranks at which each one teaches. | no | `ds.stealing` |  |
| `base-anatomy-charts.yaml` | Each anatomy chart with the Scholarship ranks needed to study it. | no | `ds.charts` |  |
| `base-constellations.yaml` | Each sun, moon, planet and constellation: the circle at which it can be observed, whether a telescope is needed, and which prediction pools it feeds. | no | `ds.constellations` | The game messages scripts wait for. |
| `base-theurgy.yaml` | Each Immortal's aspect, and by town the favor altars and the shops for theurgy supplies with prices. | no | `ds.theurgy` | How a script buys each supply. |
| `base-picking.yaml` | The game's wording for how hard a lock or trap is, easiest to hardest; what each kind of trap looks like; and lockpick prices by town. | no | `ds.picking` | The messages for a trap going off or a pick failing. |
| `base-skills.yaml` | The five skill sets and the skills in each, and what each guild's primary magic is called. | no | `ds.reference` |  |
| `base-mobs.yaml` | Which creature names are undead and which are constructs. | no | `ds.reference` |  |
| `base-sigils.yaml` | Rooms where each sigil can be found, by town and season. | no | none | Not read: it is written as a Ruby object only Ruby can load safely. |
| `base-capture.yaml` | Rooms and creature names for festival capture games. | no | none | Not read: script internals for events that are not always running. |
| `base-perform.yaml` | The order a script steps through songs, and which song it plays while climbing. | no | none | Not read: script internals. |
| `base-items.yaml` | Word lists a looting script matches against: gem nouns, box nouns, scroll names, metal, stone and wood names. | no | none | Not read: script internals. |
| `base-filters.yaml` | Text patterns a script hides from the game window. | no | none | Not read: script internals. |
| `base-sorting.yaml` | How an inventory-sorting script groups items. | no | none | Not read: script internals. |
| `base-aesthene.yaml` | A word list and guess table for a puzzle script. | no | none | Not read: a 12,000-word dictionary for one puzzle. |

### The knowledge books

Each book is one data point (`ds.<id>`, listed above under dr-scripts) and one part of the free-chat source "dr-scripts' data files". What it joins with is fetched only for a question the book might be for.

In free chat a book is reached in two steps. First its words are looked for in the question, loosely, before any file is read. Then the book itself decides: it gives a reading only when the question names something it holds (a herb, a recipe, a spell, a setting, an Immortal) or is plainly about its subject, and otherwise says nothing. "What is the bank for?" matches the remedy book's words and gets no reading from it. A picked question always gets the book's default reading. At most two books answer one question.

| Book | Files | What it gives | Joined with | Names rooms itself | Typed questions that reach it, for example |
|---|---|---|---|---|---|
| This town: its coin and services (`ds.town`) | `base-town.yaml` | The town the character is in (or one you name): its currency, the money exchange and its fee, every service dr-scripts lists with its room, the guild leaders, and the attribute training rooms. | The character's room on Lich's map (to tell which town it is and the nearest room of each service) and the character's guild (to point out its guild leader). | yes | "What currency does Shard use?"; "What services does this town have?" |
| What heals each wound (`ds.remedies`) | `base-healingherbs.yaml`, `base-remedies.yaml`, `base-herbs.yaml` | For each wounded or scarred body part (the character's own, or one you name): the herbs and made remedies dr-scripts uses for it, and the nearest shop selling each herb with its listed price. | The character's wounds and scars as the game client shows them, and the map's shop list (base-healingherbs.yaml) for the nearest shop selling each herb. | yes | "What heals my arm?"; "What is jadice flower used for?" |
| dr-scripts settings (`ds.scripthelp`) | `base-help.yaml` | dr-scripts' own description of a script setting named in the question (what it does, an example, which scripts read it), the settings a named script reads, or the settings read by the scripts running now. | The Lich scripts running now (from Lich, else the Lich Scripts panel). | no | "What does the safe_room setting do?"; "What settings does combat-trainer use?" |
| Crafting recipes (`ds.recipes`) | `base-crafting.yaml`, `base-recipes.yaml`, `base-ingredients.yaml` | A recipe named in the question: its craft and discipline, the chapter of the craft book, how much material it takes, its parts and herbs, whether it can be a work order, where each part is sold, and for an alchemy herb what it prepares into and the Outdoorsmanship it takes to forage. | The map, for the nearest shop selling each part, and the character's Outdoorsmanship ranks for an alchemy herb. | no | "What do I need to make a metal broadsword?"; "What is the recipe for blister cream?" |
| Spell and ability data (`ds.spells`) | `base-spells.yaml`, `base-textsubs.yaml` | A spell or ability named in the question: guild, skill, mana type, spellbook and tier, abbreviation, cyclic or ritual, and whether the character knows it. With none named: everything the character knows, sorted by skill. Not what a spell does. | The spells and abilities the character knows, from Lich. | no | "Is Abandoned Heart a cyclic spell?"; "What spellbook is Shadows in?" |
| What can be stolen at your ranks (`ds.stealing`) | `base-stealing.yaml` | The items dr-scripts lists to steal whose recorded Thievery range holds the character's ranks, nearest first, each with its room; or the nearest ones above and below when none fits. | The character's Thievery ranks (from Lich, else the Experience window) and the map, to put the nearest first. | yes | "What can I steal?"; "What can I steal in Shard?" |
| Anatomy charts for your Scholarship (`ds.charts`) | `base-anatomy-charts.yaml` | How many anatomy charts the character's Scholarship reaches, the hardest within reach, the next to open up, and the requirement of any chart named. | The character's Scholarship ranks (from Lich, else the Experience window). | no | "Which anatomy charts can I study?" |
| What can be observed at your circle (`ds.constellations`) | `base-constellations.yaml` | The suns, moons, planets and constellations a Moon Mage of the character's circle can observe, with and without a telescope, the next to open up, and the circle, telescope need and prediction pools of any one named. | The character's circle and guild, from Lich. | no | "What can I observe?"; "When can I observe Morleena?" |
| Immortals, altars and theurgy supplies (`ds.theurgy`) | `base-theurgy.yaml` | An Immortal named in the question: its aspect and the favor altars to it, nearest first. A theurgy supply named: where it is sold and its listed price. With neither: the nearest town's altars and supply shops. | The map, for the nearest altar or shop. | yes | "Where is Kertigen's favor altar?"; "Where do I buy incense for theurgy?" |
| The trap or lock in front of you (`ds.picking`) | `base-picking.yaml` | Which kind of trap the newest trap description in the game text matches, and where the game's last appraisal of a lock or trap sits on its ladder from easiest to hardest. Lockpick prices by town when asked. | The last few minutes of game text, for the trap's description and the game's appraisal of the lock or trap. | no | "What trap is this?"; "How much are lockpicks?" |
| Skill sets and creature kinds (`ds.reference`) | `base-skills.yaml`, `base-mobs.yaml` | Which skill set a skill belongs to, the skills in a set, what a guild's primary magic is called, and which creature names dr-scripts counts as undead or constructs. | The character's guild (for its primary magic) and the creatures in the room. | no | "What skill set is Evasion in?"; "Is a skeleton undead?" |

A game-lore question ("what does X do") that names a spell, a herb or a remedy is answered with what these files hold on it, shown as read with no model, and a button that looks the rest up on the game's wiki.

## Pick a question

The default way to ask. Each question names the data points that answer it, so nothing is guessed from wording. "Shown as read" questions are never sent to a model: their data is already a list. That is why their answers appear at once. The data is still read from its source at the moment of the click, never from an answer stored in Lichborne. A question that needs Lich is greyed out, with the reason, for a character not connected through Lich. With no model set up, or when the model fails, every picked question shows its data as it is.

### My character

*Your sheet, your condition, what you carry, your money and magic.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| What guild and circle am I? | Character sheet (`lich.sheet`) |  | no | no |
| What have I done in the last day? | Your session log: the last day (`log.day`) |  | yes | no |
| How am I doing right now? | Vitals and status (`now.vitals`); Wounds and scars (`now.injuries`); Active spells and effects (`now.spells`); Roundtime and timers (`now.timers`) |  | no | no |
| Am I hurt, and where? | Wounds and scars (`now.injuries`); Vitals and status (`now.vitals`); What hit you in the last hour (`log.hits`) |  | no | no |
| What heals my wounds, and where do I get it? | What heals each wound (`ds.remedies`) |  | yes | no |
| What am I holding and wearing? | What is in your hands (`now.hands`); What you are wearing (`now.gear`) |  | no | no |
| What is active on me, and what runs out first? | Active spells and effects (`now.spells`) |  | no | no |
| What spells and abilities do I know? | Spells and abilities known (`lich.magic`) |  | no | yes |
| What do I know, sorted by skill? | Spell and ability data (`ds.spells`) |  | yes | no |
| How much money do I have in the bank? | Bank balances (`lich.banks`) |  | no | yes |
| What are my stats, TDPs and favors? | Character sheet (`lich.sheet`) |  | no | no |

### Skills

*Ranks, what is learning, what you gained.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| Which skills are mind locked, and which are not learning? | Every skill (`lich.skills`) |  | no | no |
| What are my highest and lowest skills? | Every skill (`lich.skills`) |  | no | no |
| What have I gained this session? | Ranks gained this session (`lich.gains`); This play session (`me.session`) |  | no | no |
| How much rested experience do I have? | Rested experience (`lich.rested`) |  | no | yes |

### Hunting

*Where your ranks fit, and the fight you are in.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| What should I hunt next? | Hunting grounds for your ranks (`map.hunting`) |  | no | no |
| What is in this fight, and what is on me? | The fight (`now.fight`); The room you are in (`now.room`); Vitals and status (`now.vitals`); Your session log: the last 5 minutes (`log.recent`) |  | no | no |

### Here and now

*The room, who is in it, what just happened, the sky.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| Where am I? | The room you are in (`now.room`); The room, as Lich has it (`lich.room`); What the map lists for this room (`map.here`) |  | no | no |
| Who and what is here? | The room you are in (`now.room`); The room, as Lich has it (`lich.room`); People you know here (`me.people`) |  | no | no |
| What just happened? | Your session log: the last 5 minutes (`log.recent`); Vitals and status (`now.vitals`) |  | no | no |
| What am I doing right now? | What you are doing (`now.doing`); Your session log: the last 5 minutes (`log.recent`) |  | no | no |
| What have I done in the last hour? | Your session log: the last hour (`log.hour`) |  | yes | no |
| What is the weather, the time, and which moons are up? | Weather, time and moons (`now.sky`) |  | no | no |
| Catch me up on what I missed | Catch Me Up (`app.catchup`) |  | yes | no |
| What does the map list for this room? | What the map lists for this room (`map.here`) |  | no | no |
| What trap or lock is this? | The trap or lock in front of you (`ds.picking`) |  | yes | no |

### Find a place

*The nearest bank, repairer, empath or your guild leader, with a Walk button.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| What does this town have, and what coin does it use? | This town: its coin and services (`ds.town`) |  | yes | no |
| Where is the nearest bank? | Where something is (`map.find`) | bank | no | no |
| Where can I get my gear repaired? | Where something is (`map.find`) | repairers | no | no |
| Where is the nearest empath? | Where something is (`map.find`) | npc empath | no | no |
| Where is my guild leader? | Where something is (`map.find`) | guild leaders {guild} | no | no |
| Where is the nearest vault? | Where something is (`map.find`) | vault | no | no |
| Where can I sell gems? | Where something is (`map.find`) | gemshop | no | no |
| Where is the nearest pawn shop? | Where something is (`map.find`) | pawnshop | no | no |
| Where can I exchange coins? | Where something is (`map.find`) | exchange | no | no |
| Where is the nearest favor altar? | Where something is (`map.find`) | favor altar | no | no |
| Where is the nearest locksmith? | Where something is (`map.find`) | locksmith | no | no |
| Where can I sell skins and hides? | Where something is (`map.find`) | tannery | no | no |
| Where can I buy healing herbs? | Where something is (`map.find`) | healing herbs | no | no |

### Train and craft

*Where to climb or swim, the nearest forge and crafting societies, and what your ranks let you steal, study or observe.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| Where can I practice climbing? | Where something is (`map.find`) | climbing | no | no |
| Where can I practice swimming? | Where something is (`map.find`) | swimming | no | no |
| Where is the nearest forge? | Where something is (`map.find`) | forge | no | no |
| Where is the Forging Society? | Where something is (`map.find`) | forging society | no | no |
| Where is the Engineering Society? | Where something is (`map.find`) | engineering society | no | no |
| Where is the Outfitting Society? | Where something is (`map.find`) | outfitting society | no | no |
| Where is the Alchemy Society? | Where something is (`map.find`) | alchemy society | no | no |
| Where is the Enchanting Society? | Where something is (`map.find`) | enchanting society | no | no |
| What can I steal at my ranks? | What can be stolen at your ranks (`ds.stealing`) |  | yes | no |
| Which anatomy charts can I study? | Anatomy charts for your Scholarship (`ds.charts`) |  | yes | no |
| What can I observe at my circle? | What can be observed at your circle (`ds.constellations`) |  | yes | no |

### People

*Who you know here, your group, your other characters.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| Who here do I know? | The room you are in (`now.room`); People you know here (`me.people`) |  | no | no |
| Who has been talking near me? | Who spoke near you in the last hour (`log.spoke`) |  | yes | no |
| Who is in my group? | Your group (`now.group`); The room, as Lich has it (`lich.room`) |  | no | no |
| Which of my characters are logged in? | Your characters that are logged in (`me.characters`) |  | yes | no |
| How are my other characters doing? | Your other characters (`me.others`) |  | no | no |

### My setup

*Your macros, highlights, triggers and the Lich scripts running.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| What macros do I have? | Your macros (`rules.macro`) |  | no | no |
| What highlights do I have? | Your highlights (`rules.highlight`) |  | no | no |
| What triggers do I have? | Your triggers (`rules.trigger`) |  | no | no |
| What aliases do I have? | Your aliases (`rules.alias`) |  | no | no |
| What text am I muting or replacing? | Your mutes (`rules.mute`); Your substitutes (`rules.substitute`) |  | no | no |
| Which rule groups are on? | Your rule groups (`rules.groups`) |  | yes | no |
| What Lich scripts are running? | Lich scripts running (`lich.scripts`) |  | no | no |
| What settings do my running scripts read? | dr-scripts settings (`ds.scripthelp`) |  | yes | no |
| Which rules fire most, and which never fire? | How often your rules fire (`rules.usage`) |  | no | no |
| How am I connected? | How you are connected (`me.connection`) |  | no | no |

### Lichborne help

*How to do things in the client.*

| Question | Reads | Search words | Shown as read (no model) | Needs Lich |
|---|---|---|---|---|
| How do I make a highlight? | Lichborne's guide and commands (`help.guide`) |  | no | no |
| How do I make a trigger? | Lichborne's guide and commands (`help.guide`); What a trigger can do (`app.triggerActions`) |  | no | no |
| What can a trigger do when it fires? | What a trigger can do (`app.triggerActions`) |  | yes | no |
| What variables can my rules use? | Variables a rule can use (`app.variables`) |  | yes | no |
| How do I make a macro? | Lichborne's guide and commands (`help.guide`) | macros key | no | no |
| How do I log in my whole team at once? | Lichborne's guide and commands (`help.guide`) | Team Login | no | no |
| How do I change the text size or the theme? | Lichborne's guide and commands (`help.guide`) | font size theme | no | no |
| How do I use the map? | Lichborne's guide and commands (`help.guide`) | Graph map | no | no |
| How do I move my settings to another character? | Lichborne's guide and commands (`help.guide`) | Profile Transfer | no | no |
| How do I set up Lich and connect? | Lichborne's guide and commands (`help.guide`) | Set up Lich recommended | no | no |
| How do I add a contact and color a name? | Lichborne's guide and commands (`help.guide`) | Contacts | no | no |
| How do I see all my characters at once? | Lichborne's guide and commands (`help.guide`) | Overview | no | no |
| How do I move or float my panels? | Lichborne's guide and commands (`help.guide`) | Windowed Panels | no | no |
| How do I search my log? | Lichborne's guide and commands (`help.guide`) | Session Log search | no | no |
| How do I hold a command until roundtime ends? | Lichborne's guide and commands (`help.guide`) | queue roundtime | no | no |
| How do I set up an AI model? | Lichborne's guide and commands (`help.guide`) | Ollama AI model | no | no |
| What slash commands are there? | Every kind of slash command (`app.commands`) |  | yes | no |
| What is new in this version? | What is new in this version (`app.whatsNew`) |  | yes | no |
| What can Sage read? | What Sage can read (`sage.catalog`) |  | yes | no |
| Which dr-scripts data files does Sage read? | The dr-scripts data files Sage reads (`ds.files`) |  | yes | no |
| What version of Lichborne is this, and who made it? | About Lichborne (`app.about`) |  | no | no |

## Free chat

A typed question is sorted once in code (about Lichborne, about your character, about what is happening, about a place, small talk, or a general game question), and each source below then decides from that whether it applies. The same builders write the text as for picked questions, so the two modes state a fact the same way. In the Overview, a question that names no character is answered from every open DragonRealms character's live state (the "Your character right now" data, one block per character); a named character is answered exactly as that character's own Sage would.

| Source | What it reads | About you (redacted) |
|---|---|---|
| Your character right now | The room, vitals, status, hands, timers, active spells and injuries the game client is showing, and of those only the parts your question is about (all of them when it names no subject). The room's description goes only with a question about the place or what is happening. None of it goes with a question about Lichborne itself. | yes |
| More about your character | When the question is about them: the last HEALTH reading, skills, your group, the sky and date, combat and the creatures in it, running scripts, people from your contact list, this play session, what you are wearing, and how you are connected. | yes |
| Recent game text | When the question is about what is happening: the newest lines of the last 5 minutes of this character's session log (or, with session logging off, of your game window and open stream windows). For "what is my character doing", the commands in those lines are listed too: what was sent, whether a Lich script sent it, and how long ago. | yes |
| Lich (DRInfomon) | When the question is about your character and you play through Lich: your character sheet, every skill, known spells, bank balances, who in the room is dead, lying down or sitting, and the scripts running. | yes |
| Your note on this room | The note you wrote on the map for the room you are in, when Lich says which room that is. | yes |
| What a rule can do | When you ask for a trigger, macro or alias to be made: the list of trigger actions (command, echo, toast, notify, sound, flash, beep, log, webhook, variable) and the $variables a rule can use. They ship with Lichborne. | no |
| Your rules | When the question is about them: your highlights, triggers, macros, aliases, mutes and substitutes, your rule groups, and whether each rule is on, broken, or matching recent game text. A webhook address is never included. | yes |
| dr-scripts' data files | When the question is about one of them: the town's currency and services, what heals a wound and where the herb is sold, a dr-scripts script setting, a crafting recipe, a spell's guild and skill, what your Thievery lets you steal, the anatomy charts and constellations your ranks reach, an Immortal's altar, or the trap in front of you. Looked up in the files in Lich's scripts/data folder on this computer; only the entries the question names are handed over. | yes |
| Map data | When the question is about a place: Lich's map and dr-scripts' lists of shops, services, hunting grounds, forage, crafting and training rooms, on this computer. For "what should I hunt", your weapon and defence ranks are held against the rank range dr-scripts gives each hunting ground. | no |
| About Lichborne | When the question is about Lichborne itself: its version, the system it is running on, and the credits from the About window. | no |
| Lichborne's guide and commands | The parts of the User Guide and the slash commands that match the question. They ship with Lichborne. | no |

### How the sources stay out of each other's way

Each source gathers only for its own kind of question, even when another source had the same data fetched:

- The **dr-scripts books** are read first. What a book answered also says what the question is about, which narrows the parts of **Your character right now** that are sent.
- **Recent game text** is left out beside a book's answer, unless the question is about what is happening or the book itself reads that text (the trap on the box).
- **Map data** (the general place search) is left out only when a book named the rooms itself: the wound's herb with its nearest shop, the town's bank and exchange, what can be stolen and where. A book that named no room leaves the place search in.
- **Lich (DRInfomon)** sends the sheet and skills only for a question about the character, never because a book needed a rank from it.
- **Lichborne's guide** is left out when a dr-scripts script setting was named: "setting" sorts the question as one about Lichborne, and the guide's pages on Lichborne's own Settings do not belong beside it.

### Typed questions that never reach a model

| Question | What Lichborne does |
|---|---|
| A highlight, mute or trigger to be made, with the text in quotes and every part named | Writes the whole command itself, checks it with its own command reader, and shows it with a button. Tagged "Answered by Lichborne". |
| Game lore that names a spell, a herb or a remedy in dr-scripts' data | Shows what the data holds on it (a spell's guild, skill and spellbook; what a herb treats), says the rest is not in the data, and offers the wiki button. |
| Other game lore (what a creature is weak to, what an ability does, what a thing is) | Says Lichborne does not hold that, and offers a button that looks it up on the game's wiki. A dr-scripts setting ("what does safe_room do") is not lore: it goes to the model with the setting's own description. |
| "Catch me up", "what did I miss" | Shows the Catch Me Up command on buttons. |
| "How many ranks did I gain today?" and the like | Shows the exact counts from the session log. |

### Subjects: how a typed question is matched to the data

Every data point above is tagged with the subjects it is about (the "About" column). A typed question is matched to those same subjects by its words, and by the character's own names: an active spell, a player or creature in the room, or a contact named in the question names its subject. Of **Your character right now**, only the parts tagged with a subject the question named are sent, plus the line saying who the character is. A question that names no subject gets every part. A question about Lichborne itself gets none of the character's state.

In the word lists, `*` stands for any ending, `?` makes the letter before it optional, and `(a|b)` means either.

| Subject | Words that name it | Parts of the character's state it brings |
|---|---|---|
| character | `who am i`, `my name`, `which character`, `what character`, `guild`, `race`, `gender`, `barbarians?`, `bards?`, `clerics?`, `empaths?`, `moon mages?`, `necromancers?`, `paladins?`, `rangers?`, `thie(f\|ves)`, `traders?`, `warrior mages?`, `commoners?` | who you are |
| sheet | `circle`, `stats?`, `strength`, `reflex`, `agility`, `charisma`, `discipline`, `wisdom`, `intelligence`, `tdps?`, `favors?`, `encumb*`, `burden*`, `sheet` | none (other data points carry it) |
| condition | `health`, `vitals?`, `mana`, `stamina`, `fatigue`, `spirit`, `concentration`, `bleed*`, `stun*`, `poison*`, `diseas*`, `hidden`, `hiding`, `invisible`, `webbed`, `standing`, `sitting`, `kneeling`, `prone`, `lying`, `posture`, `status`, `condition`, `am i (ok\|okay\|alright\|fine\|safe\|dead\|alive\|dying\|hurt)`, `how am i`, `hurt` | vitals, posture and conditions, wounds and scars |
| timers | `roundtime`, `rt`, `act`, `busy`, `ready`, `yet`, `can i (cast\|attack\|move\|go\|walk\|swing\|fire\|shoot\|hide\|stand)`, `wait*`, `cast ?time`, `held`, `holding (a \|my \|the )?commands?`, `queue*`, `gone through`, `go(es)? through` | roundtime and held commands |
| injuries | `wound*`, `injur*`, `hurt`, `scar(s\|red)?`, `heal*`, `tend*`, `bandage*`, `lodged`, `infect*` | wounds and scars |
| skills | `skills?`, `ranks?`, `exp(erience)?`, `learn*`, `train*`, `mind ?lock*`, `mindstates?`, `rested`, `rexp` | none (other data points carry it) |
| magic | `spells?`, `magic`, `cast*`, `prepar*`, `buffs?`, `effects?`, `wear(s\|ing)? off`, `wore off`, `runs? out`, `running out`, `ran out`, `expir*`, `roars?`, `forms?`, `berserks?`, `meditations?`, `khri`, `cyclics?`, `abilit*`, `feats?`, `do i know` | active spells |
| money | `money`, `coins?`, `bank*`, `wealth`, `plat*`, `kronars?`, `lirums?`, `dokoras?`, `afford`, `rich`, `broke`, `funds` | none (other data points carry it) |
| gear | `hold*`, `held`, `hands?`, `wield*`, `weapons?`, `shield`, `wear(ing)?(not  off)`, `worn`, `carry*`, `armou?r`, `gear`, `equip*`, `inventory`, `backpacks?`, `containers?`, `cloth*` | hands |
| room | `rooms?`, `here`, `where am i`, `where are we`, `exits?`, `paths?`, `area`, `place`, `look*`, `descri*`, `around`, `surround*`, `town`, `city`, `outside`, `inside`, `indoors?`, `outdoors?`, `ground`, `floor`, `location`, `nearby`, `with me`, `near me`, `next to me`, `beside me` | the room |
| creatures | `creatures?`, `critters?`, `monsters?`, `mobs?`, `npcs?`, `enem(y\|ies)`, `dead`, `corpses?`, `loot*`, `skin*`, `kill*` | the room |
| fight | `fight*`, `combat`, `attack*`, `target*`, `engag*`, `melee`, `range`, `balance`, `position`, `fac(e\|ing)`, `flank*`, `behind me`, `advanc*`, `closing`, `how (far\|close)`, `assess*`, `stance`, `aim*`, `dodge`, `parry`, `on me` | posture and conditions, roundtime and held commands |
| people | `who('s)?(not  (else )?of mine\| am i\| made\| wrote\| created\| built)`, `whom`, `whose`, `anyone`, `anybody`, `someone`, `somebody`, `everyone`, `everybody`, `nobody`, `players?`, `people`, `person`, `group`, `party`, `leader`, `follow*`, `join*`, `friends?`, `contacts?`, `do i know (any\|some)(one\|body)`, `met`, `seen`, `last saw` | the room |
| sky | `weather`, `rain*`, `snow*`, `sky`, `moons?`, `katamba`, `xibar`, `yavash`, `sun(rise\|set)?`, `time of day`, `what time`, `the time`, `time is it`, `day`, `daytime`, `daylight`, `dark`, `date`, `night`, `season`, `month`, `year` | none (other data points carry it) |
| session | `session`, `today`, `so far`, `play(ed\|ing)`, `how long have i`, `logged`, `deaths?`, `died`, `gain*`, `earned`, `progress` | none (other data points carry it) |
| connection | `lich`, `streams?`, `connect*`, `direct(ly)?`, `attach*`, `instance`, `prime`, `platinum`, `logged in`, `online`, `other characters?`, `of mine`, `alts?`, `multibox*` | none (other data points carry it) |
| scripts | `scripts?`, `lich`, `running`, `paused?` | none (other data points carry it) |
| crafting | `craft*`, `recipes?`, `forg(e\|ing)`, `smith*`, `tailor*`, `carv*`, `alchemy`, `enchant*`, `work ?orders?`, `ingredients?` | none (other data points carry it) |
| moment | *decided by the question sorter or the place search, not by a word list* | every part, when no other subject is named |
| rules | *decided by the question sorter or the place search, not by a word list* | none (other data points carry it) |
| hunting | *decided by the question sorter or the place search, not by a word list* | the room |
| places | *decided by the question sorter or the place search, not by a word list* | the room |
| help | *decided by the question sorter or the place search, not by a word list* | none (other data points carry it) |
| app | *decided by the question sorter or the place search, not by a word list* | none (other data points carry it) |

## Catch Me Up

The other AI feature, `/ai catchup <length>` (30 minutes when no length is given). It writes a recap of what happened to ONE character over the time you name. It runs only when you type the command; a "catch me up" typed to Sage is answered with the command on buttons, never by a model guessing.

| What | Detail |
|---|---|
| Where the text comes from | This character's **session log** for the time range, read on this computer. With session logging off, or when the log can't be read, what is on screen (the game window and the open stream windows) is used instead, and the recap's header says so. |
| Left out | Lichborne's own notices, earlier AI output (a recap is never summarized again), and windows that hold a table and not events: experience, inventory, spells, active spells, the moon window, the Lich scripts list, debug and raw. |
| Counted in code, before any model | Ranks gained (from the game's own "gained a new rank" line), hits taken by attacker and body part, deaths, things said to you, work orders handed in, and money in and out of the bank. These exact tallies are given to the model beside the text, so numbers are not left to it. |
| Shortened how | Repeated lines are collapsed (after counting). If the text is still over the limit for its length of time, the most recent part is kept and the header says so. |
| Cleaned | The text passes through the same redaction as Sage's: account names, passwords and PIN output are removed before a model sees it. The log on disk is not changed. |
| On a local model | A long log is read in parts (at most 12), each fitted to the model's context size; the recap is then written from the tallies and the notes on each part. |
| Where the recap goes | The game window, or the lbAI panel when that tab is showing. It is not written to the session log. |
| Your "response voice" | If you set one in Settings → AI, it is sent with the request. It changes how the recap is worded, not what it says. |

The limit for each length of time. The model is asked for the length in the third column; the cap in the fourth is only a backstop, about twice as long. A recap that still reaches the cap is ended at its last whole sentence, and says so.

| Time asked for | Most text given to the model | Recap length asked for | Hard cap on the recap |
|---|---|---|---|
| up to 45 minutes | 45,000 characters | about 250 words | 750 tokens |
| up to 3 hours | 90,000 characters | about 320 words | 900 tokens |
| up to 12 hours | 140,000 characters | about 380 words | 1000 tokens |
| up to 36 hours | 170,000 characters | about 420 words | 1100 tokens |
| up to 14 days | 200,000 characters | about 480 words | 1300 tokens |
| longer (up to a year) | 240,000 characters | about 560 words | 1500 tokens |

Code: `buildCatchupDigest` in [sessionLog.ts](../../src/main/sessionLog.ts) (the reading and counting, in the main process), [catchupPrompt.ts](../../src/renderer/ai/catchupPrompt.ts) (the limits and wording), [stagedSummary.ts](../../src/renderer/ai/stagedSummary.ts) (reading in parts). [AI and your privacy](ai-privacy.md) has the privacy side.

## Auditing this file

- The data points are `SAGE_DATA`, the questions `SAGE_GUIDED`, the topics `SAGE_TOPICS` in [sageCatalog.ts](../../src/renderer/sage/sageCatalog.ts). The free-chat sources are `SAGE_SOURCES` in [sageSources.ts](../../src/renderer/sage/sageSources.ts).
- The dr-scripts files are `LICH_DATA_FILES` in [lichKnowledge.ts](../../src/shared/lichKnowledge.ts); they are read by [lichKnowledge.ts](../../src/main/lichKnowledge.ts) and [lichMapData.ts](../../src/main/lichMapData.ts) in the main process, and turned into answers by the books in [sageKnowledge.ts](../../src/renderer/sage/sageKnowledge.ts). The picked question "Which dr-scripts data files does Sage read?" prints the list with whether each file could be read just now.
- In the app, **Sources** under each answer names what was read, and **Show what Sage was given** shows the exact text the model received.
- The picked question "What can Sage read?" (Lichborne help) prints the data-point list from the same code.
