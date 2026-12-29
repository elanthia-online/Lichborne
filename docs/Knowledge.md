# Lichborne — Lich & DragonRealms Knowledge Base

> Internal reference document. Captures what we've learned about **Lich5 internals, the DragonRealms protocol, and the live installation** — the verified facts we mirror or depend on, so they aren't re-derived. Each fact cites its source `file:line`.
> Sources: Lich5 source tree (`C:\temp\lich-dev\lich-5`, live install `C:\Ruby4Lich5`), the DR `drinfomon` scripts, and captured game XML.
> This is the LICH/DR *fact* layer — how Lich and DR actually behave. Lichborne's own implementation (how we consume these facts) lives in CLAUDE.md and DESIGN.md; each Lichborne pitfall that came from a Lich/DR fact points back here.
> Scope: written DragonRealms-first. Facts that differ for GemStone IV are marked, and the GS4 wire facts the client relies on are in [GemStone IV — shards, room titles and creature tags](#gemstone-iv--shards-room-titles-and-creature-tags-verified-2026-11-03) (fuller captured-wire evidence: DESIGN §56).
> Updated: 2026-12-04 (`go2` at the edges: an unknown start room, a go2 to the room you're in, and why a room with no game number can't be waited on; Da'Maps' `.damap` files as data); 2026-11-21 (the Genie maps team's other helper scripts); 2026-11-20 (places checked with Sekmeht: Tref Bain and Tref Dinta, the Zoluren coast, the wiki's city and geography categories; the other dr-scripts data files and the `custom/` folder; the Genie maps team's travel.cmd; earlier, 2026-11-19, map data: Lich's map JSON fields, the dr-scripts data files, Genie's file numbers and Transports map, the wiki's zone grid; earlier: GemStone IV shards, room titles and creature tags, 2026-11-03).

---

## Table of Contents

1. [What Lich Is](#1-what-lich-is)
2. [Directory Layout](#2-directory-layout)
3. [lich.db3 — Schema Reference](#3-lichdb3--schema-reference)
4. [uservars — Vars Storage](#4-uservars--vars-storage)
5. [Ruby Marshal Format](#5-ruby-marshal-format)
6. [lich_settings — Feature Flags & Config](#6-lich_settings--feature-flags--config)
7. [session_summary_state — Multi-Session Tracking](#7-session_summary_state--multi-session-tracking)
8. [Script Profile YAML System](#8-script-profile-yaml-system)
9. [Script Control Commands](#9-script-control-commands)
10. [Connection & Frontend Modes](#10-connection--frontend-modes)
11. [IPC Architecture (Lich ↔ Client)](#11-ipc-architecture-lich--client)
12. [alias.db3](#12-aliasdb3)
13. [Live Installation Notes](#13-live-installation-notes)
14. [Integration Constraints for Lichborne](#14-integration-constraints-for-lichborne)
15. [Downstream / Upstream Hooks (Lich rewrites the stream)](#15-downstream--upstream-hooks-lich-rewrites-the-stream)
16. [DragonRealms Protocol & drinfomon Parse Reference](#16-dragonrealms-protocol--drinfomon-parse-reference)
17. [Lich Version Log](#17-lich-version-log)
18. [Lich on Linux & macOS — Install Layouts](#18-lich-on-linux--macos--install-layouts)
19. [Detachable Client — the Attach Protocol](#19-detachable-client--the-attach-protocol)
20. [DR player settings — FLAG, TOGGLE and SET](#20-dr-player-settings--flag-toggle-and-set-started-2026-12-10)

---

## 1. What Lich Is

Lich5 is a Ruby scripting proxy that sits between the game server and the client. It:

- Authenticates with SimuCo's SGE (Simutronics Game Entry) and proxies the game XML stream
- Provides a scripting runtime — scripts run as Ruby threads with full access to parsed game state
- Intercepts all upstream (client → server) and downstream (server → client) traffic via hooks
- Maintains persistent character state, variables, and settings in `lich.db3` (SQLite3)

**Process model:** Each Lich instance is a single OS process. Multiple characters require multiple Lich processes. Each process has its own PID and manages its own connection. The `session_summary_state` table in `lich.db3` is how processes announce themselves to each other (and to Lichborne).

**Frontend flag:** Lich is told which client protocol to speak via a command-line flag. Lichborne uses `--stormfront`, which makes Lich speak the Wrayth XML protocol that the game server natively sends. (Simutronics renamed its StormFront client to Wrayth; Lich's flag, and Lichborne's `StormFrontParser`, keep the old name.)

---

## 2. Directory Layout

```
{LichInstallDir}\
├── lich.rbw                    — Main entry point (Ruby script)
├── Gemfile                     — Ruby gem dependencies
├── data/
│   ├── lich.db3                — Primary SQLite database
│   ├── alias.db3               — Alias script database
│   ├── lich.db3.maint.lock     — Advisory OS file lock for VACUUM maintenance
│   ├── entry.yaml              — SGE account/character login registry
│   ├── entry.yaml.bak          — Backup of entry.yaml
│   ├── login_gui_settings.yml  — Lich GUI login preferences
│   ├── simu.pem                — Simutronics TLS certificate
│   ├── effect-list.xml         — Cached game effect definitions (versioned by timestamp)
│   ├── DR/                     — Per-character data dirs for DragonRealms Prime
│   └── DRT/                    — Per-character data dirs for DragonRealms Test
├── scripts/
│   ├── *.lic                   — Runnable Lich scripts (500+ in live install)
│   ├── custom/                 — User-customized script overrides
│   ├── profiles/               — YAML configuration files (see §8)
│   │   ├── base.yaml           — Universal defaults
│   │   ├── base-empty.yaml     — Empty baseline
│   │   ├── CharName-setup.yaml — Character-specific profile
│   │   └── ...                 — Other character profiles and include files
│   └── data/                   — Reference data files used by scripts
├── lib/                        — Core Lich library
├── maps/                       — Pre-loaded game world maps
├── logs/                       — Session and script output logs
├── backup/                     — Automated DB/config backups
└── temp/                       — Temporary working files
```

**Source layout** (`{LichSourceDir}/lib/`):
```
lib/
├── lich.rb                     — Core module: db init, db_mutex, maintenance helpers
├── init.rb                     — Startup initialization
├── global_defs.rb              — Global convenience methods and ;listall handling
├── common/
│   ├── vars.rb                 — Vars / uservars read/write/save
│   ├── uservars.rb             — UserVars (character-scoped alias for Vars)
│   ├── feature_flags.rb        — FeatureFlags module (lich_settings reads)
│   ├── setup_files.rb          — YAML profile loading and cascading merge
│   ├── db_store.rb             — Generic DB store utilities
│   └── settings/
│       ├── database_adapter.rb       — Generic settings DB adapter
│       └── session_database_adapter.rb — session_summary_state row adapter
├── dragonrealms/
│   └── drinfomon/
│       └── drskill.rb          — DRSkill.listall (skills, NOT scripts)
└── main/                       — CLI entry point and argument parsing
```

---

## 3. lich.db3 — Schema Reference

**Location:** `{LichDir}/data/lich.db3`
**Engine:** SQLite3, WAL journal mode
**Access:** Mutex-protected (`Lich.db_mutex`) for thread safety across scripts

All tables are created by `Lich.init_db` in `lib/lich.rb` lines 175–214.

### Tables

#### `uservars`
| Column | Type | Notes |
|--------|------|-------|
| `scope` | TEXT PK | `"GAME:CharacterName"` e.g. `"DR:Aldric"` |
| `hash` | BLOB | Ruby `Marshal.dump(Hash)` — string keys, any Marshal-safe values |

One row per character per game. See §4 for full details.

#### `lich_settings`
| Column | Type | Notes |
|--------|------|-------|
| `name` | TEXT PK | Key name. Feature flags use `feature_flag:` prefix. |
| `value` | TEXT | Always a plain string. Booleans stored as `"true"`/`"false"`. |

See §6 for known keys and the feature flag system.

#### `session_summary_state`
| Column | Type | Notes |
|--------|------|-------|
| `pid` | INTEGER PK | OS process ID of the Lich instance |
| `session_name` | TEXT | Character name (format `"DR:Sekmeht"` or just `"Sekmeht"`) |
| `role` | TEXT | Usually `"session"` |
| `state` | TEXT | `"starting"` / `"running"` / `"exited"` |
| `frontend` | TEXT | `"stormfront"` / `"wizard"` / `"wrayth"` etc. |
| `game_code` | TEXT | `"DR"` / `"DRT"` / `"GS"` etc. |
| `hidden` | INTEGER | `0` = visible, `1` = hidden from session list. DEFAULT 0. |
| `started_at` | INTEGER | Unix timestamp (seconds) |
| `last_heartbeat_at` | INTEGER | Unix timestamp; updated periodically while running |
| `os_seen_at` | INTEGER | Unix timestamp; when OS process was last confirmed alive |
| `os_seen` | INTEGER | `1` = process alive, `0` = gone |
| `os_name` | INTEGER | OS process name identifier |
| `last_utilization_at` | INTEGER | Unix timestamp of last resource utilization update |
| `metadata_json` | TEXT | JSON string with additional session metadata |

**Indexes:** `idx_session_summary_state_session_name` (on `session_name`), `idx_session_summary_state_heartbeat` (on `last_heartbeat_at`).

**Active session query for Lichborne:**
```sql
SELECT * FROM session_summary_state
WHERE COALESCE(state, '') != 'exited'
  AND last_heartbeat_at > (strftime('%s', 'now') - 60)
ORDER BY pid ASC;
```

The table **always exists** even when the `session_summary_store_and_reporting` feature flag is off — it is created in `init_db` unconditionally. The flag controls whether rows are inserted, not whether the table exists.

#### `script_setting`
| Column | Type | Notes |
|--------|------|-------|
| `script` | TEXT | Script name |
| `name` | TEXT | Setting key |
| `value` | BLOB | Ruby Marshal BLOB |
PK: `(script, name)`. Per-script private settings. Not user-facing; do not surface in Lichborne.

#### `script_auto_settings`
| Column | Type | Notes |
|--------|------|-------|
| `script` | TEXT | Script name |
| `scope` | TEXT | Scope identifier (usually character name) |
| `hash` | BLOB | Ruby Marshal BLOB (Hash) |
PK: `(script, scope)`. Auto-saved script settings. Not user-facing.

#### `simu_game_entry`
| Column | Type | Notes |
|--------|------|-------|
| `character` | TEXT | Character name |
| `game_code` | TEXT | Game code |
| `data` | BLOB | Ruby Marshal BLOB |
PK: `(character, game_code)`. SGE authentication blobs. Do not read or expose.

#### `enable_inventory_boxes`
| Column | Type | Notes |
|--------|------|-------|
| `player_id` | INTEGER PK | Player ID |
Tracks inventory box feature opt-in per player. Not useful for Lichborne.

#### `trusted_scripts`
| Column | Type |
|--------|------|
| `name` | TEXT |
Only created on Ruby < 2.0.3. Ignore.

---

## 4. uservars — Vars Storage

**Source:** `lib/common/vars.rb`

### Scope Key

```
"#{XMLData.game}:#{XMLData.name}"
```

Examples: `"DR:Aldric"`, `"DRT:AltChar"`, `"GS:GsChar"`

### Key Normalization

All keys are normalized to strings via `key.to_s` before storage. Accessing `Vars[:weapon]` and `Vars["weapon"]` return the same value. This means the BLOB always contains a Hash with string keys — **no symbol keys**.

### Read/Write Lifecycle

- **Read:** Triggered lazily on first access via `@@load` proc. Fetches BLOB, calls `Marshal.load(h)`, normalizes all keys to strings, stores in `@@vars` Hash. Thread-safe via `Lich.db_mutex`.
- **Write:** Background thread calls `@@save` every **300 seconds** (5 minutes). Computes `MD5` of `@@vars.to_s`; only writes if changed. Uses `Marshal.dump(@@vars)` → `SQLite3::Blob`.
- **Force save:** `Vars.save` triggers immediate write. Scripts call this after critical changes.

### What Types Are Actually Stored

In practice, scripts store:
- **Strings** — the most common type (`$weapon`, `$buddy`, `$target`, `$hometown`)
- **Integers** — thresholds, counts, room IDs (`health_threshold: 65`, `safe_room: 2562`)
- **Booleans** — feature toggles (`skip_repair: false`, `depart_on_death: false`)
- **Floats** — rare, sometimes percentages
- **Arrays of strings** — buddy lists, skill lists (`hunting_buddies: ["Friend1", "Friend2"]`)
- **Hashes** — nested config (`stances: { sling: [...] }`)
- **nil** — deleted keys

Custom Ruby objects are never stored in `uservars` by well-behaved scripts.

---

## 5. Ruby Marshal Format

Ruby Marshal version 4.8 (`\x04\x08` header). All `uservars` BLOBs start with these two bytes.

### Type Codes (relevant to uservars)

| Byte | Code | Type | Notes |
|------|------|------|-------|
| `0x30` | `0` | nil | No payload |
| `0x54` | `T` | true | No payload |
| `0x46` | `F` | false | No payload |
| `0x69` | `i` | Integer | Variable-length encoding (see below) |
| `0x66` | `f` | Float | Length-prefixed string representation e.g. `"65.0"` |
| `0x22` | `"` | String | Length + raw bytes (UTF-8) |
| `0x49` | `I` | IVAR (instance vars) | Wraps a string with encoding annotation — treat as string |
| `0x5b` | `[` | Array | 4-byte count followed by N elements |
| `0x7b` | `{` | Hash | 4-byte count followed by N key-value pairs |
| `0x7d` | `}` | Hash w/ default | Same as Hash but followed by one extra default value to discard |
| `0x3a` | `:` | Symbol | Length + bytes; stored in symbol cache |
| `0x3b` | `;` | Symbol link | Index into symbol cache (subsequent refs to same symbol) |
| `0x40` | `@` | Object link | Index into object cache (for shared object references) |
| `0x6c` | `l` | Bignum | Sign byte (`+`/`-`) + word count + 16-bit little-endian words |
| `0x6f` | `o` | Object | Class symbol + ivar count + key/value pairs |
| `0x75` | `u` | UserDefined | Class symbol + raw byte length + raw bytes (e.g. Ruby `Time`) |
| `0x55` | `U` | MarshalObject | Class symbol + marshal_load data value |
| `0x65` | `e` | Extended | Module symbol (discard) + actual object |
| `0x43` | `C` | Subclass | Class name symbol (discard) + wrapped object |
| `0x2f` | `/` | Regexp | Source bytes + flags byte |
| `0x64` | `d` | Data | Ruby 3.2+ immutable value object; same structure as `o` |

### Integer Encoding

The prefix byte must be read as a **signed** C `char` (i.e. if `b > 127`, interpret as `b - 256`). Let `sb = b > 127 ? b - 256 : b`:

- `sb == 0` → value is 0
- `sb > 4` → value is `sb - 5` (range 0..122)
- `sb < -4` → value is `sb + 5` (range -123..-1)
- `sb == 1..4` → read `sb` bytes little-endian, unsigned
- `sb == -1..-4` → read `-sb` bytes little-endian, sign-extended from -1

**Common mistake:** treating the prefix byte as unsigned before comparing — this breaks all negative integers and integers > 122.

### Ruby Time Binary Format (`0x75` UserDefined, class = `"Time"`, 8 bytes)

Ruby's `Time#_dump` stores two 32-bit words in **little-endian** order (LSB first, regardless of platform):

```
bytes[0..3] → word1 (read as: data[0] | data[1]<<8 | data[2]<<16 | data[3]<<24)
bytes[4..7] → word2 (read as: data[4] | data[5]<<8 | data[6]<<16 | data[7]<<24)
```

**New format** (bit 31 of word1 set = 1):
- bit 31: always 1 (new format marker)
- bit 30: 1 = UTC, 0 = local
- bits 29–14 (16 bits): `year - 1900`
- bits 13–10 (4 bits): month (0-based, 0=January)
- bits 9–5 (5 bits): day of month
- bits 4–0 (5 bits): hour
- word2 bits 31–26 (6 bits): minute
- word2 bits 25–20 (6 bits): second
- word2 bits 19–0 (20 bits): microseconds

**Old format** (bit 31 = 0, Ruby 1.8):
- word1: seconds since Unix epoch (big-endian in this case)
- word2: microseconds

### String Encoding

After `\x22` (or inside `\x49` IVAR wrapper):
- Next: Marshal-encoded length (integer encoding above)
- Then: raw bytes

For `\x49` (IVAR): after the string bytes, a count of instance variables follows. The only one that appears in practice is `@encoding` → `"UTF-8"`. Treat the same as a plain string and discard the IVAR annotations.

### Symbol Caching

The first occurrence of a symbol is `\x3a` + length + bytes. Subsequent uses of the same symbol are `\x3b` + index (0-based index into the order they were first seen). Since `uservars` uses string keys (not symbols), symbol codes appear only inside nested hashes that scripts may store — handle them for completeness.

### Object Link Table (`\x40` `@`) — the registration rules that MUST match Ruby exactly

Marshal has TWO back-reference tables: the **symbol** table (above, `\x3b`) and the **object** table (`\x40` `@`, index into every non-trivial object in first-seen order). A decoder MUST register objects into the object table in the EXACT set and order Ruby's `marshal.c` does (`r_entry` call sites), or every later `@` link resolves to the wrong (but plausible, same-typed) object — corruption that VARIES per blob and substitutes a sibling value, never an error. This bit Lichborne as **B202** (moonwatch's `UserVars.sun` decoded with one var's value under another's key; had silently corrupted link-heavy blobs since v0.5.0). The non-obvious rules:

- **`\x49` `I` (IVAR wrapper) gets NO object-table slot of its own** — Ruby registers the INNER value (the wrapped String), not the wrapper. A decoder that pushes a placeholder for the `I` AND lets the inner string self-register adds ONE extra slot, shifting every subsequent `@N` by one.
- **`\x75` `U` (UserDefined, e.g. `Time`) and `\x6f` `o` (Object) register BEFORE reading their payload**, not after (so a self-referential object can link to itself).
- **Trivial immediates do NOT register**: `nil` / `true` / `false` / `Integer` / `Symbol` (symbols use their own table). Strings, Arrays, Hashes, Floats, Bignums, Objects, UserDefined, Regexps DO.
- **The tell for a desync bug:** decoded output where a repeated/shared/frozen value shows up under the wrong key, differing per blob — that's an object-table offset, not bad data. Verify a Marshal decoder by re-dumping REAL link-heavy blobs (all of `uservars`), not synthetic cases (which rarely have enough repeated objects to exercise `@` links).

Reference: Lichborne's decoder is `src/main/lichbridge/marshalParser.ts` (mirrors `r_entry`); the authority is Ruby's `marshal.c`.

### The Outer Shape of a uservars BLOB

```
\x04\x08              — Marshal version header
\x7b                  — Hash type
<integer>             — Number of key-value pairs
  \x22 <len> <bytes>  — String key (e.g. "weapon")
  <value>             — Any of the above types
  ...
```

Keys are always `\x22` (String) due to Lich's `normalize_key` normalization. No symbol keys in the outer hash.

---

## 6. lich_settings — Feature Flags & Config

**Source:** `lib/common/feature_flags.rb`

### Feature Flag Storage

Feature flags are stored in `lich_settings` with the prefix `feature_flag:`:

```sql
SELECT name, value FROM lich_settings WHERE name LIKE 'feature_flag:%';
```

Strip the prefix to get the flag name. Interpret value as truthy if it matches `/\A(?:1|true|on|yes)\z/i`.

**`DEFAULTS = {}.freeze`** — all flags default to `false` if not in the table. No flag is on by default.

### Known lich_settings Keys

| Key | Type | Notes |
|-----|------|-------|
| `db_maint_last_at` | ISO8601 string | Timestamp of last VACUUM maintenance |
| `db_maint_last_note` | string | Human-readable VACUUM result summary |
| `feature_flag:session_summary_store_and_reporting` | boolean string | Controls whether `session_summary_state` rows are written. OFF by default. |
| `feature_flag:log_enabled` | boolean string | Script logging |
| `feature_flag:display_inline_exp` | boolean string | Show inline exp gains (DR-specific) |
| `feature_flag:display_lichid` | boolean string | Show Lich room IDs in output |
| `feature_flag:display_uid` | boolean string | Show SimuCo UIDs |
| `feature_flag:display_exits` | boolean string | Show exit information |
| `feature_flag:debug_messaging` | boolean string | Debug output |
| `feature_flag:win32_launch_method` | string | Windows launch method |
| `feature_flag:did_trusted_defaults` | boolean string | Whether trusted script defaults were initialized |

**Important:** Because `DEFAULTS` is empty, any key absent from the table evaluates to `false`. Lichborne should treat missing rows as `false` — same as Lich does.

### Reading lich_settings from Lichborne

```typescript
// Get all settings in one query
const rows = db.prepare('SELECT name, value FROM lich_settings ORDER BY name ASC').all()

// Separate feature flags from other settings
const featureFlags = rows.filter(r => r.name.startsWith('feature_flag:'))
  .map(r => ({ name: r.name.slice('feature_flag:'.length), value: r.value }))
const otherSettings = rows.filter(r => !r.name.startsWith('feature_flag:'))
```

---

## 7. session_summary_state — Multi-Session Tracking

**Source:** `lib/common/settings/session_database_adapter.rb`

### When Rows Exist

Only when the `session_summary_store_and_reporting` feature flag is explicitly enabled (off by default). In the live installation this table is almost certainly empty. The table schema is always created — only row writes are gated.

### Active Session Query for Lichborne

```sql
SELECT pid, session_name, game_code, frontend, state, started_at, last_heartbeat_at
FROM session_summary_state
WHERE COALESCE(state, '') != 'exited'
  AND last_heartbeat_at > (CAST(strftime('%s', 'now') AS INTEGER) - 60)
ORDER BY started_at ASC;
```

The 60-second heartbeat window ensures stale rows from crashed sessions don't show as active.

### session_name Format

The `session_name` column contains the character identifier. Format varies — may be `"DR:Aldric"` or just `"Aldric"`. Strip any `GAME:` prefix before displaying. Map to `game_code` column for the game label.

### Lichborne Usage

- Query on every connection and on Lich Dashboard open
- Show multi-session badge in Dashboard header if > 1 active row
- Show toolbar dot badge on "Lich" button as secondary signal
- If table is empty or all rows expired: show nothing — no error, no notice

---

## 8. Script Profile YAML System

**Source:** `lib/common/setup_files.rb`
**Location:** `{LichDir}/scripts/profiles/`

### File Naming Convention

| Pattern | Purpose |
|---------|---------|
| `base.yaml` | Universal defaults — all characters inherit these |
| `base-empty.yaml` | Empty baseline for comparison/reset |
| `include-{suffix}.yaml` | Shared include files, merged recursively |
| `{Character}-setup.yaml` | Primary character profile (loaded by `get_settings(['setup'])`) |
| `{Character}-{suffix}.yaml` | Character variant profiles (e.g. `CharName-back.yaml`, `CharName-Boxes.yaml`) |

### Load and Merge Order

`SetupFiles.get_settings(['setup'])` loads in this order and deep-merges:

1. `base.yaml` — universal defaults
2. `base-empty.yaml` — empty baseline
3. Resolved `include-*.yaml` files (recursive; circular refs protected)
4. `{Character}-setup.yaml` — character-specific overrides

**Merge rule:** Later files overwrite earlier ones. Exception: keys listed in `union_keys` (an array in any profile) are merged via array union (`(old + new).uniq`) instead of overwrite. This lets `base.yaml` and character profiles both contribute to `training_list` without clobbering each other.

### Key Format

YAML is loaded via `YAML.unsafe_load_file` then wrapped in `OpenStruct.new(...).to_h`. Properties are accessed as method calls (`settings.hometown`, `settings.training_list`). Scripts receive a **deep clone** — mutations to the returned object don't affect the cache.

### Well-Known Top-Level Keys

These appear in virtually every character setup file:

| Key | Type | Example |
|-----|------|---------|
| `hometown` | string | `"Crossing"` |
| `safe_room` | integer | `1234` (Lich room ID) |
| `health_threshold` | integer | `65` (percentage) |
| `repair_timer` | integer | `14400` (seconds) or `0` to disable |
| `skip_repair` | boolean | `false` |
| `depart_on_death` | boolean | `false` |
| `dump_junk` | boolean | `true` |
| `combat_teaching_skill` | string | `"Evasion"` |
| `hunting_buddies` | array of strings | `["Friend1", "Friend2"]` |
| `find_empty_room_first` | boolean | `true` |
| `training_list` | array of objects | See below |
| `union_keys` | array of strings | Keys to merge rather than overwrite |

### `training_list` Structure

Each element is a hash with:
```yaml
- skill:
  - Evasion
  start: 20
  scripts:
  - get2 2879
  - evasion 5
```
- `skill` — array of skill names for this training block
- `start` — minimum rank before this block activates
- `scripts` — array of script invocations to run (script name + args as a single string)

### Writing Profiles from Lichborne

- Read with `lich:read-profile` IPC (already implemented in Release B)
- Write with `lich:write-profile` IPC (new in Release D): parse as YAML before writing to validate, write to `{filename}.tmp`, then rename — never write directly so a crash mid-write doesn't corrupt the original
- Lich re-reads profiles when a script calls `get_settings()` — changes take effect on the next script start or on explicit reload. No live-reload mechanism exists.

---

## 9. Script Control Commands

These are commands Lichborne injects upstream (client → server) through the Lich socket to control scripts.

| Command | Effect | Response format |
|---------|--------|-----------------|
| `;listall` | List all running scripts | `--- Lich: no active scripts` OR `--- Lich: script1, script2 (paused), script3` |
| `;pause name` | Pause a running script | Free-form Lich message in main stream |
| `;resume name` | Resume a paused script | Free-form Lich message |
| `;kill name` | Kill a running script | Free-form Lich message |
| `;name args` | Start a script | Free-form Lich message or silence |

### `;listall` Response Parsing

The ONLY line Lichborne intercepts and suppresses from the main game window is the `--- Lich: ` response to `;listall`. The strict regex in `LichBridge.interceptLine()`:

```typescript
/^--- Lich: (?:no active scripts|((?:[a-zA-Z0-9_-]+(?:\s+\(paused\))?)(?:,\s*[a-zA-Z0-9_-]+(?:\s+\(paused\))?)*))\s*[\r\n]*$/
```

Free-form Lich messages like `--- Lich: no scripts to kill` do **not** match and pass through to the main window as normal text.

### Important: `DRSkill.listall` is Different

`DRSkill.listall` (in `drskill.rb`) lists the character's **trained skills** with ranks/mindstate. It outputs lines like:
```
DRSkill: Evasion: 500.45% [12/34]
```
This is unrelated to the script list. Do not confuse with `;listall`.

---

## 10. Connection & Frontend Modes

### How Lichborne Connects via Lich

1. Lichborne spawns Lich as a child process with `--stormfront` (or whatever `lichClientFlag` is set to)
2. Lich authenticates with SGE for the specified character
3. Lich opens a local TCP listener on `lichPort`: in this force mode Lich binds the shard's own GAME port on `127.0.0.1` (`lib/main/main.rb:621` binds `@argv_options[:game_port]`), so the port follows the shard flag — 11024 for DR Prime, 10024 for GS4 Prime (table below)
4. Lichborne connects to `127.0.0.1:lichPort` as if it were a Wrayth client
5. Lich proxies the full XML game stream to Lichborne, with its own output injected as `--- Lich:` prefixed lines

### Port Assignments (from `_shared.yaml` / profile)

| Game | Default Port | Lich Flag |
|------|-------------|-----------|
| DR Prime | 11024 | `--dragonrealms` |
| DR Test | 11624 | `--test --dragonrealms` |
| DR Platinum | 11124 | `--platinum --dragonrealms` |
| DR The Fallen | 11324 | `--fallen` |
| GS4 Prime (GS3) | 10024 | `--gemstone` |
| GS4 Test (GST) | 10624 | `--gemstone --test` |
| GS4 Shattered (GSF) | 10324 | `--shattered` |

Ports per `lib/main/argv_options.rb` `handle_dragonrealms_connection` (:397), `handle_fallen_connection` (:380), `handle_gemstone_connection` (:341) and `handle_shattered_connection` (:367). GS4 details: [GemStone IV — shards, room titles and creature tags](#gemstone-iv--shards-room-titles-and-creature-tags-verified-2026-11-03).

### How Lich Injects Output

Lich injects its own messages as lines beginning with `--- Lich: `. These are NOT XML — they are plain text lines that arrive in the game stream between XML tags. The StormFrontParser in Lichborne processes them as `stream-text` events on the `main` stream unless intercepted first by `LichBridge.interceptLine()`.

---

## 11. IPC Architecture (Lich ↔ Client)

### What Lich Sends to Lichborne

- The game's Wrayth XML stream (DragonRealms or GemStone IV), with Lich's own rewrites applied (§15 hooks; the room-number and rich-stream rewrites in §16/§17)
- Script output echoed to named streams via `<pushStream id="...">` / `popStream`
- The `LichScripts` stream — populated by the `script-watch.lic` script when running (clearStream + pushStream with script list)
- `--- Lich: ` prefixed lines for control responses
- `moonWindow`, `atmospherics`, and other game/script-driven streams

### What Lichborne Sends to Lich

- Game commands (typed by player, macros, triggers, alias expansions)
- `;listall`, `;pause`, `;kill`, `;resume`, `;scriptname args` for script control
- `QUIT` / `EXIT` commands for graceful shutdown

### No Direct IPC Channel

There is no dedicated JSON or structured IPC channel between Lichborne and Lich. All communication happens over the single TCP socket using the same text protocol the game uses. Lichborne injects plain-text commands upstream; Lich responds via plain-text `--- Lich:` lines downstream. The `;listall` polling pattern exploits this.

---

## 12. alias.db3

**Location:** `{LichDir}/data/alias.db3`
**Manager:** The `alias.lic` script

Contains command aliases — expansions from short input to longer command sequences. Managed entirely by `alias.lic`. Schema is not defined in Lich core source (`init_db` does not touch this file). Do not read or expose this in Lichborne — it is a script-private database, not a user configuration surface.

---

## 13. Live Installation Notes

**Install path:** Configured by the user in Lichborne's Advanced Settings (auto-detected from `C:\Ruby4Lich5` on Windows).
**Ruby path:** Set alongside the Lich path; typically the Ruby executable bundled with the Lich installer.

**Profile highlights:**
- `base.yaml` — large universal defaults file; all characters inherit from it
- `CharName-setup.yaml` — primary character profile; overrides base.yaml keys for that character
- Additional variant profiles (`CharName-back.yaml`, etc.) for alternate configurations

**`lich.db3` live state:** Actively written by Lich when connected. Always open by Lich while running — `better-sqlite3` must open read-only to avoid locking conflicts. SQLite WAL mode means concurrent reads are safe without blocking Lich's writes.

**`session_summary_state`:** Expected to be empty or have stale rows since the `session_summary_store_and_reporting` flag defaults to off.

**`data/DR/` and `data/DRT/`:** Per-character subdirectories for map data, cached state, and game-specific files. Not directly relevant to the Lich Dashboard.

---

## 14. Integration Constraints for Lichborne

### Read-Only SQLite Access

Open `lich.db3` with `better-sqlite3` in read-only mode:
```typescript
import Database from 'better-sqlite3'
const db = new Database(lichDbPath, { readonly: true, fileMustExist: true })
```

SQLite WAL mode allows concurrent reads without blocking Lich's writes. Never open the DB for writing — Lichborne is a consumer only.

### Variable Staleness

`uservars` is written every **5 minutes** if changed, or on `Vars.save` calls by scripts. A Variable Inspector opened mid-session may show values up to 5 minutes stale. Always show a staleness indicator and a Refresh button.

### Profile Write Safety

Write profiles atomically:
1. Write to `{filename}.tmp`
2. Parse the written content as YAML to validate
3. Rename `.tmp` → target filename

Lich re-reads profiles when scripts call `get_settings()`. Changes take effect on next script start — no live reload.

### Never Write uservars

Writing `uservars` from Lichborne would race with Lich's 5-minute save cycle and corrupt script state. The Variable Inspector is read-only by design.

### `;listall` Polling Frequency

The existing `useLichBridge` hook polls every 5 seconds. This is acceptable — the game server's roundtime mechanism means commands are rate-limited already, and `;listall` is lightweight. Do not poll more frequently.

### Lich Must Be Running

All Lich-specific features (Variable Inspector, Settings Viewer, Session Awareness) require `lich.db3` to exist at the configured path. If Lich is not installed or the path is wrong, surface a clear "Lich database not found — check your Lich path in Advanced Settings" message rather than errors or empty content.

---

## 15. Downstream / Upstream Hooks (Lich rewrites the stream)

Lich can transparently REWRITE the game stream in both directions via `DownstreamHook` (server→client) and `UpstreamHook` (client→server). A hook is a named Ruby proc; every line passes through every registered hook before it reaches the front-end (downstream) or the game (upstream). **This is invisible from Lichborne's side** — we see the post-hook stream — so when the parser is proven correct but data still goes missing, a Lich hook is the next suspect. Grep `DownstreamHook.add` / `UpstreamHook.add` in the Lich source.

### `inventory_boxes_off` — a DEFAULT downstream hook that can EAT hand tags

Lich installs this hook **by default** for stormfront-style front-ends (`lib/main/main.rb:639`, `DownstreamHook.add('inventory_boxes_off', inv_off_proc, persist: true)`). Its proc strips any line **starting** with `<container`/`<clearContainer`/`<exposeContainer` via:

```ruby
gsub(/<(?:container|clearContainer|exposeContainer)[^>]*>|<inv.+\/inv>/, '')
```

The `<inv.+\/inv>` alternative is **greedy** — it spans from the FIRST `<inv` to the LAST `/inv>` on the line, swallowing anything between two inv blocks. When the player's game-side "display all inventory and container windows" account flag is ON, a GET from a container emits a line where a `<right>`/`<left>` **hand tag sits between two inv blocks** → the hook eats the hand tag → the front-end's hand display goes stale (this was Lichborne **B169**; the `_flag` fix is #80).

**The disarm (what Wrayth does, and Lichborne mimics on Lich connections):** send `_flag Display Inventory Boxes 1` once at bootstrap. Lich's UPSTREAM hook (`main.rb:641`, matches `^(?:<c>)?_flag Display Inventory Boxes ([01])`) **consumes** the command (it NEVER reaches DR), `DownstreamHook.remove('inventory_boxes_off')`s the eater, and persists `player_id` in `enable_inventory_boxes` so `xmlparser.rb` auto-removes it at every future login. **Only send it on a LICH connection** — on direct-SGE there's no hook to disarm and the `_flag` would flip the player's real account flag at the game. The now-flowing container XML is harmless to absorb (container tags are silent, `<inv>` is capture-discarded).

### UpstreamHook runs BEFORE the `;command` check — injected commands are visible to scripts

Lich's `do_client` runs `UpstreamHook.run(client_string)` on every client line **before** it checks for a leading `;` (`lib/global_defs.rb`, the `do_client` path). So any command Lichborne injects over the socket — including a `;listall` poll — is seen **byte-for-byte, as if the player typed it**, by any script with an upstream hook (e.g. dr-scripts automap recording "last command → this room"). **There is NO side channel** — one socket, hooks first — so a "synthetic" injected command is impossible. This is why Lichborne's `;listall` auto-poll is gated on a Lich Scripts panel being OPEN (Lichborne #163): don't inject when nobody's watching, because the injection isn't invisible.

---

## 16. DragonRealms Protocol & drinfomon Parse Reference

The DR-specific state (skills, banking, combat, injuries) is parsed by Lich's `lib/dragonrealms/drinfomon/` modules and `lib/common/xmlparser.rb`. When Lichborne needs the same value, **mirror Lich's verified regex/constant VERBATIM** rather than inventing DR math — each `drinfomon` module ships a `_spec.rb` file whose cases are the verified inputs. `DRStats`/`DRSkill` etc. are **in-memory Ruby class vars with no client push**, so a front-end can't READ them — but running Lich's exact parse in the front-end produces the identical value, live, and works direct-SGE too.

### Coin ratios (banking) — `drbanking.rb:56-62`

```ruby
DENOMINATION_VALUES = { 'platinum' => 10_000, 'gold' => 1_000, 'silver' => 100, 'bronze' => 10, 'copper' => 1 }.freeze
```

To compare/sum money, convert every denomination to **copper** with these multipliers. Never guess the ratios. **Game-native deposit/withdraw messages** (script-independent, the port target for anything currently keying on a `DRBanking:` script line): `The clerk slides a small metal box across the counter into which you drop (?<amount>\d+) (?<denomination>\w+) (?<currency>Kronars|Lirums|Dokoras)` (`drbanking.rb:25`, `DEPOSIT_PORTION`); the withdraw form is `The clerk counts|You count out (?<amount>\d+) (?<denomination>…)` (`drbanking.rb:38`). Currency is per-province (Kronars / Lirums / Dokoras) but the denomination ratios are universal.

### Injuries — `xmlparser.rb:683-688` (the encoding B224 mirrored)

DR encodes each body part's state in the `<image name>` inside `<dialogData id='injuries'>`. Three DISTINCT states — a wound and a scar are NOT the same:

| `<image name>` | Meaning |
|---|---|
| `Injury<n>` | ACTIVE wound of rank `n` (1–3) |
| `Scar<n>` | the wound HEALED — Lich sets `wound = 0` and records a scar of rank `n` (scars persist through death/healing) |
| `Nsys<n>` | nerve/system damage of rank `n` |

A part with none of these markers is HEALTHY. **Derive healthy from the ABSENCE of `/^(injury|scar|nsys)(\d)/i`, never from `name === partId`** (the sentinel for an unhurt part varies). Reading any non-id name as a wound and scraping its digit for severity is exactly the B224 bug (a `Scar2` shown as a permanent "Moderate" wound while `HEAL` correctly reports no injuries).

**Receiving nothing is a normal reading (verified 2026-09-15), but the dialog is not purely change-driven (corrected 2026-11-01).** It is not part of the login burst, and DR sends it when a part's state changes, though not at once: see "The injuries dialog around a heal" in §17. A full captured DR-through-Lich session (the B165 corpus, `<playerID>` and `<app char=…>` included) contains **zero** injuries dialogs, against 25 `minivitals` and 3 `spellChoose`. A front-end that has received none therefore knows only "nothing has been reported", which for an unhurt character is the whole session.

- **Lichborne consequence (B422):** an empty part map reads as "No active wounds.", not "waiting for data" — a waiting state there would never resolve. The caveat lives in the panel's tooltip.
- **Answered by a capture around a heal (2026-11-01):** "all clear" is a full dialog of 15 healthy images, not an empty one. The image-less `dialogData id="injuries"` that follows each update holds only the health bar (`<skin>` + `<progressBar id="health2">`), so Lichborne's parser is right to emit no `injury-update` for it.

### The status prompt carries state that NO indicator tag reports (verified 2026-09-15)

With `set statusprompt` on, DR writes the character's current state as letters before the `>` in `<prompt>` — `SUP>` is stunned + unconscious + prone, and the letters track live (Binu: the `S` vanished the moment `<indicator id='IconSTUNNED' visible='n'/>` arrived, and the `U` went as soon as the waking message printed).

**UNCONSCIOUS exists only here.** There is no `IconUNCONSCIOUS`:

- Lich's `ICONMAP` (`lib/constants.rb:72-84`) lists 11 icons — kneeling, prone, sitting, standing, stunned, hidden, invisible, dead, webbed, joined, bleeding — and no unconscious.
- Genie handles 13 `case "IconX"` labels (those 11 plus poisoned and diseased); Frostbite's DR status indicator handles the same 11; Profanity accepts any `Icon[A-Z]+` generically, so it enumerates nothing.
- The word "unconscious" appears **zero** times across all three sibling clients. None of them surfaces this state, and none decodes the prompt letters.

**Consequences for a front-end:**
- The only way to show unconscious is to decode the prompt letter, which is what Lichborne does (B426) — and it is therefore blank for any player who has not enabled `statusprompt`.
- **Only `U` is confirmed by a player's report.** The rest of the alphabet is unverified here: `H`, `R` and `s` appear in captures, and `J` is believed to be joined, but nothing has been tested. Don't map a letter on a guess — the game states it plainly or we don't claim it.
- **Matched against indicator tags (Sekmeht's capture 2026-12-10, `tmp-injury-doll/prompt-letters.ts`, 272 prompts):** `S` = stunned (on all 13 prompts with `IconSTUNNED` on, none of the other 259); `R` = roundtime (148 of 150 prompts inside a `<roundTime>`, the other two within 3 s of it ending); `P` = prone; **`!` = bleeding** (verified in Sekmeht's second capture, `Sekmeht@DR_2026-12-10_10-29-18.xml`: after a HEALME at 10:29:26 turned `IconBLEEDING` off, the prompt was `P>`, prone with no `!`; the box trap at 10:29:33 turned `IconBLEEDING` and `IconSTUNNED` on and the prompt became `!SPR>`, then `!SP>`, then `!P>` when the stun ended). **While dead the prompt is the word `DEAD>`** (10:29:19–:24, before the HEALME). Order seen: `!SPR>`. Elanthipedia's Flags, Toggle and Set pages (read 2026-12-10) name `StatusPrompt` ("displays status information in front of the prompt") but list no letters, and so does the game's own `SET` output.
- **Other options that touch what a front-end receives** (Elanthipedia read 2026-12-10, and the game's own `SET`, `TOGGLE LIST` and `FLAG` output in the same capture):
  - **`TOGGLE HEALTH`** ("Controls whether you see numeric values for HEALTH and combat messaging", on for Sekmeht): HEALTH's first two lines gain a percentage, `Your body feels slightly battered. (91%)` and `Your spirit feels full of life. (100%)`. **The wound line and the bleeding table are unchanged**, so HEALTH readers keep working (Lichborne's `HEALTH_START_RE` is `/^Your body feels\b/`; replay read every wording). A `You're stunned!` line can also sit after the table.
  - **The `Dialogs` flag does NOT stop the injuries dialog.** Sekmeht's `FLAG` output says `Dialogs  OFF  Do not display most dialog boxes.`, and the body-part dialog still came every minute in the same capture.
  - `FLAG` (alone) prints the full table with ON/OFF; `SET` (alone) prints the older flag list, `!` before a flag that is off (`!RoomBrief`); `TOGGLE LIST` prints a boxed table with an `X` (or a letter, e.g. `W`, `A`, `O`) in the first column for an option that is on. Also seen: `Inventory ON` (B169), `ShowRoomID ON`, `MonsterBold ON`, `Description ON`, `RoomBrief OFF`, `BattleBrief OFF`, `CombatBrief OFF`.
- The letters are a mirror of state DR reports elsewhere, so decoding one that ALSO has an indicator tag would duplicate a signal we already receive.

### Combat — position / balance / range / assess (mirrored in `combatExtract.ts`)

- **Assess:** `xmlparser.rb`'s `parse_assess_line` (upstream PR #1413) yields per-creature records — relation (facing/flank/behind/advancing) + range + status + creature id. The creature **id is identity; the small targeting NUMBER is a reusable slot** (a dead creature's slot recycles). Assess is on-demand/script-driven (no passive push); it's cleared by `clearStream 'assess'`.
- **Combat narration is ANONYMOUS** — attack/close/advance lines carry NO creature id (only assess/look/face do), so per-attack→creature attribution is impossible; don't fake it. Melee range = "engaged" is the honest all-attackers signal.
- **Posture** `(prone)/(sitting)` (PR #1442) and combat-position (PR #1400) land in the same parse.

### Room id in the subtitle — Lich rewrites `[Title] (uid)`

DR's `<streamWindow id='main' subtitle='…'>` carries the room title, and the room id can appear in TWO forms; Lich may REWRITE them based on feature flags:

- `[Whistling Wood, Barrows - 9479]` — id inside the brackets after ` - ` (Lich `display_lichid` injects the LICH id this way as bare digits).
- `[Arthelun Ruins, Courtyard] (56107)` — the Wrayth-standard `[Title] (uid)`, DR's own room-id-flag display. With Lich's `display_uid` on, Lich rewrites this to a **`u`-prefixed** `(u12345)` (same game uid). `(**)` / `(unknown)` = no id.

> **Current lich-5 (main `804cadda`, checked 2026-11-03): the trailing `(u12345)` rewrite is now GemStone's.** GS4's `modify_room_display` (`lib/games.rb:1535-1550`, in `Lich::Gemstone::GameInstance`) does exactly the rewrite above. DR's (`lib/games.rb:1649-1659`) instead strips the game's `] (NNN)` when `display_uid` is on and puts Lich's id/uid INSIDE the brackets (`[Name - 2072 - (u230007)]`, title placement) or on a `Room Number:` line below the room (see the Locate section below and §17, 5.20.0). Keep parsing every form. GS4's subtitle carries no brackets at all: [GemStone IV — shards, room titles and creature tags](#gemstone-iv--shards-room-titles-and-creature-tags-verified-2026-11-03).

Parse BOTH (regex `\]\s*\(u?(\d+)\)` for the parens form, `u?` optional). **Absence of an id must stay a no-op** — the flag is optional; never make a parsed room id load-bearing (Lichborne #65). The companion source is `<nav rm='X'/>` (some transitions send ONLY `<nav>`, no `<streamWindow>` — Lichborne #46). **How Lich combines the two (verified 2026-12-20, lich-5 `e1682aff`, `spec/lib/common/xmlparser_spec.rb` ~823-900, `lib/common/xmlparser.rb` `@nav_uid_pending`):** `<nav rm>` is authoritative within an arrival and sets a pending flag; the arrival's subtitle consumes it. A subtitle with **no** number marker (the game's ShowRoomID flag off) never touches the room id, so the nav id stands. A subtitle number is used only when that arrival had no `<nav>`, and a subtitle disagreeing with the same arrival's nav loses to the nav. `(**)` clears a stale id, and a bare `<nav/>` sets it to 0 (a room with no number). Since v1.3.2 (B645, pitfall #65) Lichborne follows the marker-less and `(**)` rules. Two differences remain: a subtitle number still replaces the id (it normally equals the same arrival's nav, B559), and a bare `<nav/>` clears the id only when the next subtitle names a new room with no number.

### Native room-number / exits injection (5.18+)

Lich core now natively injects the room-number + obvious-exits display (`;display roomlinks`/`roommono`, upstream #1438), **replacing the retired dr-script `roomnumbers.lic`**. DR defaults to **mono + plain text** (not `<d>` command links). A tester seeing room-number/exit lines they didn't before is this, gated on the game room-number flag / `display_uid`/`display_lichid` — not a bug.

### Moon sidereal periods + phase math — the DR CLIENT's own constants

Mined from **moonwatch.lic v4.5.0** (`Moons.phase`, ~line 933), which took them from the **DR client's hard-coded `DR_MOONS`** — the script is explicit that these are the *client's* constants, **not** moonwatch's calibrated calendar, and that they are therefore identical on every instance (Prime / Platinum / Fallen / Test).

| Constant | Value | Source |
|---|---|---|
| Sidereal period, Katamba | **14 847** roisaen (60s each) | client `DR_MOONS` |
| Sidereal period, Xibar | **9 983** roisaen | client `DR_MOONS` |
| Sidereal period, Yavash | **16 171** roisaen | client `DR_MOONS` |
| Phase epoch skew | **80 895** roisaen (= `DR_EPOCH_SKEW_SECONDS` 4 853 700 / 60) | client |
| Days per year | **400** | DR calendar |

Phase, with **integer** division throughout, against the 8 names in cycle order (`new`, `waxing crescent`, `first quarter`, `waxing gibbous`, `full`, `waning gibbous`, `third quarter`, `waning crescent`):

```
min     = unixSeconds / 60
orbital = ((min % sidereal) * 360) / sidereal
doy     = ((min + 80895) / 360) % 400
angle   = (orbital + (doy * 360) / 400) % 360
index   = (angle * 8) / 360
```

**Verified** (ported to JS and sampled a 400-day year, 2026-07-28): all 8 buckets reachable for all three moons, each dwelling ~28h — matching the script's "roughly a real day".

Two caveats the script states itself: phase is **model-only** (DR broadcasts no passive phase event to self-correct against), and the wordings of the `observe <moon>` verb confirm it. As of v4.5.0 only 4 of 8 were mapped (*growing crescent* → waxing crescent, *nearly turned its full face* → waxing gibbous, *perfect circle* → full, *waned to a narrow crescent* → waning crescent). **moonwatch v4.5.4 (read 2026-10-04, `scripts/moonwatch.lic` changelog lines 64–95) maps 7 of 8 for every guild and 8 of 8 for Moon Mages**, validated against ~2,700 logged observe responses:
- v4.5.1: "beginning to wane, travels slowly through the sky" → waning gibbous; "moves across the skies" → third quarter.
- v4.5.2: "Waxing still, half of the … moon <M> looks down from above" → first quarter. The wording was there all along; the script's pattern had anchored on a leading "The".
- **A new moon does rise, but DR broadcasts no rise for it** (0 rises at the model's new across ~2,700 logged rises, against ~130 per other phase). So a rise-triggered observe never fires while new, and non-Moon-Mages get only "nowhere to be seen".
- A **Moon Mage** can still sense it: "…moon <M> turns up fruitless" (below the horizon, 40/42 = new, v4.5.3) and "<M> is hidden from you, but its energy is quite strong" (up, 45/45 = new, v4.5.4).

### Moonskin — Rakash change while Katamba is full

**Verified 2026-10-04** (Elanthipedia "Moonskin"; Mahtra's DRMoonWatch, github.com/MahtraDR/DRMoonWatch `index.html`; reproduced in `tmp-moon-harness/moonskin.ts`). Rakash take their moonskin form (claws, fangs, sharper senses) for exactly as long as **Katamba is full**: from the minute the phase math above first gives index 4 until the minute it leaves 4. With the client constants that reproduces Elanthipedia's observed Moonskin table **to the minute**: 2012-03-13 05:05Z → 03-14 08:34Z, and 03-22 13:10Z → 03-23 17:20Z (the table lists CDT). A window lasts about 27.5–28.2 hours and comes roughly every 8–9 days, so it is a pure function of time, with no feed and no Lich needed. DRMoonWatch labels the length "(~28h)", which is a fixed string, not a measurement. The repository carries **no license** (the GitHub API reports none), so Lichborne re-derives the algorithm from the client constants it already had rather than copying code. Consumed in DESIGN §52.11.

Separately, moonwatch's **synodic** cycle constants (its own OLS fits, used for rise/set timers — `cycle` / `visible` seconds per moon) are NOT client constants and carry per-character calibration offsets; **v4.2+ requires `;moonwatch reset` once per character after updating** or the timers drift. Lichborne consumes those timers via the `moonWindow` stream, so a tester who skipped the reset will see our moon positions drift too.

Consumed by Lichborne in DESIGN §34.9 **F64a**.

---

## 17. Lich Version Log

A running record of Lich releases we've reviewed: **what changed, whether it affects Lichborne, and why any fix matters** (esp. for tester support — a "Lich broke after updating" report usually maps to a specific release here). **Lichborne presents as `--stormfront` permanently** and the integration surface (force-mode loopback bind → one front-end → close listener; XML passthrough; `;eq`/Marshal vars; `;listall` poll) is version-agnostic — and the parser **degrades gracefully on any unknown tag** (the tokenizer strips every `<…>`, an unhandled tag is ignored, its inner text still shows). So a new Lich/DR *tag* can't break the client; only a whole-protocol swap away from XML could (a `$frontend`-mode problem, not a parser gap). **Backwards-compat rule (Sekmeht, 2026-07-20): stay compatible with at least the previous major Lich.**

### Lich 5.18.0 — verified 2026-07-16 (integration holds unchanged)

- **⚠️ Ruby 4.0 now REQUIRED** (was 2.6/3.2). Lich alerts and refuses to launch on older Ruby — which surfaces in Lichborne's launch-log error banner as a failed launch. **Tester support: a "Lich won't start after updating" report on 5.18+ ⇒ check the tester's Ruby version FIRST.**
- **Native room-number/exits injection** (#1438) — see §16; replaces `roomnumbers.lic`. Testers may just SEE new room-number/exit lines.
- **`inventory_boxes_off` hook now carries `persist: true`** (§15) — still installed for stormfront/GSL FEs; the `_flag Display Inventory Boxes 1` disarm is unchanged.
- **The `(u12345)` `display_uid` subtitle** (§16) — pre-existing (not a 5.18 regression), but re-confirmed here.
- Everything else we touch (force-mode bind model, `vars.rb` Marshal read + `;eq … Vars.save` write, `;listall` format, `<d>`/`<output class="mono">`/inline `<dialogData>` handling) verified **unchanged**.

### Lich 5.19.0 — a stormfront-BREAKING bug (5.19.0 ONLY)

- **#1443 rewrote the ARGV frontend-flag checks to `a == /regex/`, and `String == Regexp` is ALWAYS false in Ruby** — so `--stormfront` (which Lichborne passes) never matched → `$frontend` fell through to `'wizard'` → **GSL/Wizard-protocol tokens leaked into the client instead of XML** (a tester hit exactly this: raw protocol garbage / unformatted tokens instead of the normal feed). **This is Lich-side, on 5.19.0 only.**

### Lich 5.19.1 — verified 2026-07-21 (current; the fix + safe deltas)

- **#1456 FIXES the 5.19.0 GSL leak** (`==`→`=~`, `lib/main/argv_options.rb:283-290`: `a =~ /^--stormfront$/i` → `$frontend='stormfront'`). **Tester support: a tester on 5.19.x seeing raw protocol garbage is on 5.19.0 — have them update to 5.19.1+.** Lich-side bug, Lich-side fix; no Lichborne change.
- **#1452** — resilient ActiveSessions ownership + a shutdown watchdog (`shutdown_watchdog.rb`): hardens Lich's TEARDOWN so a hung `Vars.save`/socket-close can't leave the process holding port 11024. Mildly BENEFICIAL for us (faster port release on Lich exit); does not touch the force-mode FE listener.
- **#1449** — lowers the GAME socket's TCP keepalive idle 120s→30s (`lib/games.rb`); the commit states "No effect on the [FE] socket."
- **#1437** — bind-host keywords for `--detachable-client`/`--headless` (Lichborne uses neither; the FE listener still defaults to `127.0.0.1`).
- **GS-only / Lich-internal (never reaches a DR front-end):** GS creature XML/templates (#1425/#1427), GS climate/terrain (#1388), a `reserve` pushStream id (#1379), and the **REXML→Ox** parser migration (#1396 — Lich's own state parse; the FE still gets the raw XML passthrough). *If DR ever exposes `<roommeta weather>` (#1450 added GS-only weather codes), that'd be a STRUCTURED weather signal worth revisiting Lichborne's "no passive weather feed" conclusion — GS-only today.*

### Lich 5.20.0 — verified 2026-08-16 (no break; surfaced a Lichborne bug)

- **Integration surface holds.** `parse_assess_line` unchanged (#1485 only *additionally* feeds entries to Lich's own `Creature` tracker — the rule Lichborne mirrors verbatim is intact); `--stormfront` still `a =~ /^--stormfront$/i` → `$frontend='stormfront'` (the 5.19.0 `==` bug stays fixed); the map JSON keeps its shape and `map-*.json` is still written (#1495 dropped OTHER legacy mapdb formats, not JSON).
- **⚠️ DR now emits `<nav rm='NNNN'/>` on EVERY arrival** (#1491), matching GemStone — a bare `<nav/>` for a room with no UID. Lich adopted it as the authoritative DR room-UID source **instead of scraping the `streamWindow` subtitle**, and **stopped forcing the game's `ShowRoomID` flag**. Net effect for a front-end: the room UID is now reliably present on every move, where before it depended on the player having that flag on.
- **NEW opt-in title placements** (#1491 + #1500). Defaults are unchanged — nothing is embedded in the title unless the player opts in — but `;display roomid title` can now produce shapes no earlier Lich emitted:
  - `[Town Square - 1234] (230008)` — Lich's own id in the dash slot, the game's RealID in parens.
  - `[Town Square - 1234 - (u230008)]` — **the UID INSIDE the brackets**, which is the one that broke Lichborne's subtitle parser (the dash pattern needs digits at the end; this ends with `)`, and the parens pattern needs them after the `]`). Fixed in v0.19.1; all 8 shapes are covered.
- **The "map loaded" message names the script that triggered the load** (#1495, found 2026-11-19, missed by the 2026-08-16 review). `Map.load_json` (`lib/common/map/map_base.rb:466`) announces a loaded database with `map_loaded_message(filename)` (`:533`): `"--- #{Script.current.name} Map loaded #{filename}"` when a script is running, else `"--- Map loaded #{filename}"`. `filename` is the full path of the `map-*.json`. Before 5.20.0, DR's map code (`map_dr.rb`) always printed `--- Map loaded …` (GemStone's already named the script). The load is lazy and once per Lich session (`return true if loaded?`), so the line appears the first time anything asks for the map (usually a script, so with its name) and again after a reload. Lichborne matched only the unnamed form until v1.1.0.

### Lich 5.20.1 — verified 2026-09-14 (no break; one fix that HELPS Lichborne)

- **#1530 / #1532: `quiet:` output no longer strands the front-end in mono.** `Lich::Util.issue_command(…, quiet: true)` drops the matched range in a DownstreamHook, and that hook runs on the raw, unsplit socket chunk. DR can bundle the mono-closing `<output class=""/>` onto a chunk being discarded (Lich's example: after `spell active`), so every front-end was left in mono until some unrelated later mono tag. Now `preserve_quiet_state_tags` forwards just that tag, newline-terminated (`lib/util/util.rb`, `QUIET_STATE_TAGS`; today only the `<output class="…"/>` pattern).
  - **Lichborne impact:** the tag arrives on a line of its own. `StormFrontParser` toggles `monoMode` and emits nothing, so there is no spacer row: `isBlankLine` tests the raw line, and a tag-only line leaves no pending segments.
  - **On Lich < 5.20.1, Lichborne was exposed too:** `monoMode` only resets on another `<output>` tag or `parser.reset()`. **Tester support: "text went monospaced/columnar after a script ran" on older Lich ⇒ update to 5.20.1+.**
  - Corpus note (2026-09-14): 39 mono blocks in the Frostbite `mock.xml` capture, none containing a `<prompt>`, which suggests a prompt-time `monoMode` reset would be safe. That is one session's evidence, not proof.
- **#1502:** EAccess auth is now bounded by a timeout. Lichborne's own `SGEConnection` already bounds connect and read at 5s, so there is nothing to adopt.
- **#1517:** Linux WINE / Wrayth front-end detection, which only matters when Lich launches the front-end. The rest of the release is GemStone combat work.

### Lich 5.21.0 (+ unreleased main through f8ea1f20) — verified 2026-09-14 (integration holds unchanged)

**Integration surface, all unchanged:**
- `--stormfront` is still matched with `a =~ /^--stormfront$/i` → `$frontend='stormfront'` (`lib/main/argv_options.rb:277-351`).
- **Force-mode front-end listener:** every `main.rb` change sits in the path where LICH launches a front-end (`custom_launch` can now be an argv array; `FrontendLauncher.render_connection` substitutes `%host%`/`%port%`/`%key%`), not the listener Lichborne connects to. A stormfront-style front-end still sends exactly two lines, the login key then the client ID (`main.rb:837-842`), which is what `LichConnection` sends (`loginKey` + `CLIENT_ID`).
- The `inventory_boxes_off` hook and the `_flag Display Inventory Boxes 1` disarm are unchanged (`main.rb:793-835`).
- **Untouched:** `vars.rb`, and the `;listall` output (`script.rb` only gained `File.join` paths and pause enforcement).
- **`xmlparser.rb`:** the percWindow, assess and injuries branches are unchanged. The one edit makes DR hand tags evict that item from Lich's own worn/container model (`xmlparser.rb:1045-1059`), which is internal to Lich.
- **`drparser.rb`:** the PositionValue, BalanceValue and NameRaceGuild rules Lichborne mirrors are unchanged. What did change, none of it mirrored by Lichborne: INV LIST vs INV SEARCH scraping (`InventoryGetStart` split into `InventoryListStart` / `InventorySearchStart`); `DRSkill.clear_mind` now pins capped skills (rank ≥ 1750) to 34; three new `VOL_MAP` sizes (`colossal` / `gigantic` / `immense`).
- **Map JSON** is unchanged; `dijkstra(…, static_only: true)` is additive (#1577, `docs/static-map-routing.md`).
- **Capability registry:** moved from `front-end.rb` to `frontend.rb` plus per-front-end definition files in `lib/common/frontend/`. `saga` is still stormfront's capabilities plus `sentinel` (`frontend/saga.rb`), so the do-not-adopt decision below stands.

**New things a front-end can use:**
- **#1524, the Saga "extended feed" `inventoryManager`:** confirmed live on GS AND DR. See the subsection below.
- **#1558, a configurable front-end registry in `DATA_DIR/frontends.yml`** (schema v1, kept out of `entry.yaml`):
  - `builtins:` overrides a built-in front-end's `executable` / `arguments`.
  - `custom:` defines a new front-end, with a `command` template using `%host%` / `%port%` / `%key%`.
  - **Trap:** a custom front-end's id becomes `$frontend`, because `Frontend.client=` is a plain `$frontend =` (`frontend.rb:573-579`). A custom id like `lichborne` would therefore fail every script that checks `$frontend == 'stormfront'` by name. Lich's GUI "Custom" launch option deliberately keeps the stormfront protocol identity (`docs/saved-frontend-editing.md`), and so does overriding the `stormfront` built-in's executable.
  - On Windows the built-in stormfront launch passes Wrayth-style arguments: `/G<code>/Hlocalhost/P<port>/K<key>`.
- **#1570, an HTTPS web-login fallback for when eaccess.play.net:7910 is unreachable** (`lib/common/authentication/web_login.rb`; protocol notes in `docs/web-login-protocol-analysis.md`). It returns the same GAMEHOST/GAMEPORT/KEY shape as EAccess. Lich states these caveats itself:
  - There is no character-list endpoint; the list is scraped from `home.asp`, which is fragile.
  - Game codes differ from EAccess's (GS Prime is `GS4` here, `GS3` over EAccess).
  - DRX and DRF are enabled but unconfirmed live.
  - play.net's WAF returns 500 for any request without a browser-like User-Agent.
- **#1520, `--active-session-dir=PATH`:** points Lich's ActiveSessions coordination at a shared directory, and for that process implies the otherwise-off `active_sessions_api` feature flag. The coordination is a discovery file, `lich-active-sessions.json`, plus an ownership lock; the owning process binds an ephemeral port and publishes `{owner_pid, port, auth_token}`. Sessions register with a name and a role, and a detachable-client port sets the role (`main.rb:887-895`). This is groundwork for discovering running headless sessions; nobody has explored it for Lichborne's Attach mode yet.
- **Script-side only, no front-end effect:**
  - bounded `fput` (`max_resends` / `interrupt` / `failures: :symbol`, #1587) and `waitrt?(interrupt:, cap:)`
  - `Script#pause` enforced at every blocking checkpoint (#1537)
  - `Spell.results_regex` (#1590) and player-supplied custom prep/cast messages (#1528)
  - `Lich::Common::UserDefs`, extracted from DR CustomSubstitutions (#1605). This is scroll/creature name normalization, not display substitutions.

### Lich 5.22.0 (+ unreleased main through 536a373f) — verified 2026-10-26 (no break; the rich-stream stack has landed on main)

**Integration surface, all unchanged:**
- `--stormfront` still `a =~ /^--stormfront$/i` → `$frontend='stormfront'` (`lib/main/argv_options.rb:344-403`), and `--dragonrealms` / `--test` / `--platinum` / `--fallen` parse as before. #1745 only touched the flag Lich builds for a session IT spawns.
- **Force-mode handshake:** a stormfront front end still takes the generic proxy branch and sends two lines, the key then its client string (`main.rb:847-861`). What changed is what Lich does with the second line (below).
- `inventory_boxes_off` and the `_flag Display Inventory Boxes` upstream hook are unchanged (`main.rb:802-844`).
- `;e`/`;eq` still `command(/^(?:exec|e)(q)? (.+)$/)` (`lib/common/client_commands/builtins.rb:154`). #1628 moved `do_client`'s chain into an ordered registry; the matching is the same.
- `;listall` output is byte-for-byte the same (`builtins.rb:94-100`: `--- Lich: no active scripts` / `--- Lich: a, b (paused)`).
- **`vars.rb`:** the Marshal blob is unchanged. Two fixes: the checksum is now over the bytes written, and a failed save stays dirty and is retried (#1763). `;eq Vars[…]; Vars.save` behaves as before.
- **`xmlparser.rb`:** `parse_assess_line`'s regex and fields are unchanged; it gained an optional third argument, `link_nouns`, and a `noun:` field read from rich-stream assess links. The percWindow and injury rules are unchanged.
- **`drparser.rb`:** PositionValue, BalanceValue and NameRaceGuild are unchanged. Every DRParser pattern now runs against a link-stripped line (`match_line`, #1702), and several patterns gained a leading `^(?:<[^>]*>|\s)*` anchor so player speech and ESP can't trip them (#1827).
- **Map JSON** is unchanged: #1797 stopped `to_json` compacting the live list in place, and the saved file is the same rooms in id order.

**What a Lichborne session now receives (the rich-stream stack, #1700–#1733, merged after 5.22.0, unreleased):**
- **Lich replaces our client string** (#1724, `Frontend.proxy_handshake`). `LichConnection` sends Genie's `FE:WRAYTH /VERSION:1.0.1.22 /P:WIN_UNKNOWN /XML`; Lich sends the game `/FE:WRAYTH /VERSION:saga-0.10.4 /P:SAGA /XML` instead (#1700), so DragonRealms sends the Saga-identity ("rich") stream. `--keep-fe-string` or `Lich.keep_fe_string` forwards the front end's own string. Both strings are now logged (#1731).
- **Lich rewrites it back for us** (`games.rb` `process_downstream_hooks` → `rich_stream_rewrite`, around line 1210). For a client without the capabilities, which is every stormfront client that declares nothing: `<room>` → the legacy `roomName`/`roomDesc` lines plus a legacy `<compass>` (#1708, #1721); `<a exist>` links stripped, keeping a script's `<a href>`; doubled bold → one pair in room-object listings and none around creatures elsewhere (#1722). Scripts and XMLParser see the unrewritten stream.
- **So Lichborne on Lich main gets the legacy shape** (true when written; since v0.21.0 Lichborne can declare the capabilities (on by default where Lich supports it; **Legacy stream** in Lich Setup is the opt-out), and then gets the rich stream unrewritten, DESIGN §55.11), and v0.21.0's own `<room>` rebuild and link handling stay idle there. `<crtrStatus exist>` still arrives (it isn't a link), with the names unlinked, so the roster pairs by order as on the legacy stream.
- **FLAG DESCRIPTION OFF regresses on Lich main unless the player opts in.** DR's rich stream ignores the flag (a game bug), and Lich's rewrite carries the description into the legacy lines. Lich's fix (#1725, `Lich::Common::RoomDescriptionFilter`) is OFF by default: `;display descflag on`. **Tester support: "room descriptions came back though FLAG DESCRIPTION is off" on a Lich after 5.22.0 ⇒ `;display descflag on`.**

**The capability declaration (#1726, `docs/frontends/capability-declaration.md`):**
- A front end opts out of the rewrites with a control line Lich consumes: `SET_FRONTEND_CAPS room_element game_links double_bold`. On the primary connection, send it after the two handshake lines; on a detachable connection, straight after connecting. Lich sends no reply. Later declarations replace earlier ones. Unknown names are ignored and logged.
- Precedence: the client's declaration > `--frontend-caps=LIST` at launch > the catalog's set for the session's front end (only Saga has all three).
- `game_links` and `double_bold` act only on DragonRealms. A GSL (Wizard/Avalon) session ignores declarations.
- **A Lich without #1726 forwards the line to the GAME as a command.** Main still reads `LICH_VERSION = '5.22.0'` (`lib/version.rb`), so a version number can't tell main from the release. A feature test can: `lib/common/client_capabilities.rb` exists in the install only when the declaration is understood.

**Detachable clients (Attach mode):**
- **The attach-time push is now game-specific and correct for DR** (#1617, `lib/dragonrealms/detachable_client_init.rb`): vitals as the game sends them (`<progressBar id='health' value='87' text='health 87%'/>`, stamina labelled `fatigue`), the concentration bar, all 13 indicators with `'n'` for unseen, both hands (`Empty` if unseen), and a legacy compass. It waits for the first `<prompt>` (up to 10s). The old `value='0' text='health 100/'` shape (pitfall #135) only comes from older Lich. Still skipped for `--genie` and `--saga`; DR injuries are not sent.
- #1656 writes the detachable-client session file without `--login`.

**Tester support:**
- Lich now recommends **Ruby 4.0.9** for security fixes (#1825); 4.0 is still the minimum.
- `--sentinel` (#1677) turns on the `0x1F` origin marker for any front end. Lichborne never passes it, and must not: every line would gain a byte the parser's `^` rules don't expect.

### Unreleased main 536a373f → 4705150a — verified 2026-10-28 (no break; two changes to what a front end receives)

Three commits: #1856 (CI only), #1857 and #1858. The integration checklist (argv, handshake branch, hooks, `;listall`, `vars.rb`, the parse rules we mirror, map JSON) is untouched.

**#1858: the DR server now picks its stream by the EXACT client string.** Per the PR, DragonRealms sends the rich ("Saga") feed only for `/FE:WRAYTH /VERSION:1.0.1.28 /P:SAGA /XML`; GemStone sends it for either string. So `Frontend::CLIENT_STRING` is now that string (`lib/common/frontend.rb:515`, was `saga-0.10.4`), Saga's per-front-end override is gone (`frontend/saga.rb`), and `proxy_handshake` now replaces even a handshake that already says `/P:SAGA` (the "same platform, forward as sent" branch was removed, `frontend.rb:~670`). For Lichborne:
- **This answers DESIGN §55.6's open question** of which token selects the dialect: the whole string, version included. `/P:SAGA` with another version no longer gets the rich stream (the PR saw Saga's own `saga-0.10.5` sent unchanged before the fix).
- **Lich path: nothing changes.** Lich already replaced our `FE:WRAYTH /VERSION:1.0.1.22 /P:WIN_UNKNOWN /XML` and rewrites the rich stream back for us; it now replaces it with the new string.
- **Direct path: unaffected.** Lichborne sends `1.0.1.22 /P:WIN_UNKNOWN` (`ConnectionManager.ts:40`) and gets the legacy stream, as before. If a direct session is ever switched to the rich stream, the string must be `1.0.1.28` exactly, and the help text warns that DR may change it again (`lib/main/help_text.rb:257-262`).

**#1857: a line cut by a roundtime refusal is rejoined (DR).** DR sometimes puts `...wait N seconds.\r\n` into the middle of a line it is already sending, then sends the rest of that line (its remaining text, or just its line end as an empty line). Mahtra's data: 348 of 348 cuts in a month of logs were followed by their rest; none of 4,808 standalone refusals was followed by an empty line. `buffer_split_line` (`lib/games.rb:~288`, `SPLIT_REFUSAL = /\.\.\.wait \d+ seconds?\.\r\n\z/`) now emits the refusal at once as its own line and holds the text before it for exactly ONE line, then joins it to the next. It replaces #1149's `buffer_room_objs`, which only rejoined `room objs`/`room players` components (and dropped the refusal). The cleaned string is what the front end receives, so:
- **Lichborne on Lich main** now sees the refusal BEFORE the sentence it interrupted, and the sentence whole.
- **Lichborne on released Lich (≤5.22) and on a direct connection** still sees the cut: verified by replaying the PR's example through the real `StormFrontParser` (2026-10-28, `tmp-splitline/`): `…his greatsword...wait 1 seconds.` and ` lashing out at everything within reach!` arrive as two main lines. On a direct connection a cut room-objects component carries the refusal into the Room panel text (`…a rock...wait 1 seconds. and a stick.`); released Lich's `buffer_room_objs` already fixes that case. (That was before v0.21.0; Lichborne's parser now does the same rejoin, DESIGN §55.10.)

### Lich 5.23.0 — released 2026-10-27, verified 2026-10-28 (no break; the rich-stream rewrite is now in a release)

- **What it is:** the release commit `16bc7afd` (#1699) only bumps `LICH_VERSION` to `'5.23.0'` and the changelog. Every code change in it is in the two entries above (`4705150a` is an ancestor of `v5.23.0`), so nothing new needed reading. What changes is WHO gets it: until now the rich-stream work was on `main` only, and now every player who updates Lich has it.
- **What a Lichborne player on 5.23.0 receives:** Lich replaces our `FE:WRAYTH` client string with its own Saga string, now exactly `/FE:WRAYTH /VERSION:1.0.1.28 /P:SAGA /XML` (#1724, #1858; `lib/games.rb:1209`), takes DR's rich stream, and rewrites it back to the legacy shape because Lichborne declares no capabilities (#1708 `<room>` → legacy lines, #1721 legacy compass, #1722 links and doubled bold stripped). Lines cut by a roundtime refusal arrive rejoined (#1857, `lib/games.rb:182`).
- **Tester support, now for everyone who updates:**
  - **"My room descriptions came back"** after updating to 5.23.0 with FLAG DESCRIPTION OFF: DR's rich stream ignores the flag and Lich's filter is opt-in (#1725). Fix: type `FLAG` once after logging in, so Lichborne learns the setting and hides them itself on either stream; `;display descflag on` does it on Lich's side.
  - **Ruby 4.0.9 is recommended** for its security fixes (#1825); 4.0 is still the minimum.
- **The capability declaration is now available in a release.** `lib/common/client_capabilities.rb` ships in 5.23.0: `DECLARABLE = %i[room_element game_links double_bold]`, recognised by `DECLARATION = /\ASET_FRONTEND_CAPS(?:[ \t]+(?<names>[^\r\n]*?))?[ \t]*\r?\n?\z/` (lines 29, 34). A Lich older than 5.23.0 still forwards that line to the game as a command, so it must be gated. `LICH_VERSION >= 5.23.0` is now a valid gate as well as the file's presence (on `main` before the release the version still read 5.22.0, which is why the file check was proposed). Attach mode still can't check either, since the Lich may be on another machine.

### Lich 5.23.0 / main 89fa0fd7 — what a front end gets, declared or not (verified 2026-10-29)

Read for the v0.21.0 release-hardening review. Line numbers are origin/main 89fa0fd7 unless marked (local checkout 536a373f for the ones re-verified there).

- **Declarable capabilities and their effect** (`lib/common/client_capabilities.rb:9-11, 29`): `room_element` — Lich stops rewriting `<room>`; `game_links` — Lich stops stripping `<a exist>` (`Markup.strip_game_links`, `markup.rb:158-171`; `<a href>` and `<d cmd>` are kept either way); `double_bold` — Lich stops `strip_link_bold` / `collapse_double_bold` (`markup.rb:48, 199-222`). A client's `SET_FRONTEND_CAPS` line beats the session's `--frontend-caps=` flag (`:15-17`); the line is consumed at `main.rb:875-877` and never reaches the game on 5.23+; on 5.22.0 the client loop dispatched it to the game (v5.22.0 `main.rb:860-866`).
- **Undeclared `room_element`** → `RoomBlock.legacy_shape_with_compass` (`lib/common/room_block.rb:87-94`) rewrites EVERY `<room>` block — Locate and peer included — into the legacy lines and INJECTS a `<compass>` built from its exits (`:76-80`). Lichborne's own `roomBlockLegacyLines` mirrors `legacy_lines` (`:131`) but adds the compass for the player's OWN room only.
- **Lich injects a compass only for a `<room>` block.** An arrival DR sends as legacy components with no block (The Heavens; `xmlparser.rb:525-527`: "a Saga session also gets some moves as the legacy room components") gets no compass from Lich either — B549's reason.
- **`RoomDescriptionFilter`** (`room_block.rb:95-128`, `without_description(room_id:, room_exits:)`) empties the description for the character's OWN room only; `current_room?` = the name's room number equals `XMLData.room_id`, else (no number / `(**)`) the block's exits equal `XMLData.room_exits` from the `room exits` component. Opt-in: `;display descflag on` (`lich.rb:936-937`, `builtins.rb:298`). Applied BEFORE the per-client rewrite, so for every client (`games.rb:1234-1237`).
- **The rewrite runs once per capability set**, after hooks: `process_downstream_hooks` (`games.rb:1221-1257`) runs `RoomDescriptionFilter.observe` and `DownstreamHook.run` on the raw line, then groups clients by capability set and calls `rich_stream_rewrite` per set (`:1284-1294`). Scripts, XMLParser and hooks always see the stream as the game sent it (E12).
- **Regardless of declaration:** room-number display edits the first `]` INSIDE `<name>` (`modify_room_display`, `games.rb:1659-1669` — so a rich `<name>` can read `[Title - 1234] (230008)` or `[Title - 1234 - (u230008)]`; Lichborne's `parseInlineRoomName` handles both); "Room Number:" / "Room Exits:" lines and subtitles (stormfront has `room_window`, `frontend/wrayth.rb:5`); the `...wait N seconds.` rejoin (`buffer_split_line`, `games.rb:288-305`, everyone); `inventory_boxes_off` (`main/main.rb:802-844`).
- **`--keep-fe-string`** (`argv_options.rb:180-189`, `help_text.rb:263-267`) forwards the front end's own string — Lichborne's `FE:WRAYTH /VERSION:1.0.1.22` — and DR then sends LEGACY whatever is declared; `/richstream` reports it correctly. `--frontend-caps=LIST` (`argv_options.rb:115-118`) is the no-code-change test flag; unknown names are warned and ignored.
- **DR picks the rich stream for exactly** `/FE:WRAYTH /VERSION:1.0.1.28 /P:SAGA /XML` (`frontend.rb:516`, #1858; `help_text.rb:257-262`: another VERSION "may lose it"). Lich's own direct paths send the key, the string, then `<c>` twice 0.3 s apart (`main.rb:707-723, 787-800`); the Wizard/Frostbite handshake also sends `_injury 2`, `_flag Display Inventory Boxes 1`, `_flag Display Dialog Boxes 0` (`frontend.rb:739-754`). Whether DR accepts Lichborne's slashless string with `/P:SAGA`, and whether `\n\n` equals the two `<c>` lines, is unverified (DESIGN §55.6).
- **Exist ids** (`spec/fixtures/streams/MANIFEST.md`): a player's is "-1" + the 7-digit zero-padded playerID (so |id| ≥ 10,000,000). The fixtures also carry SMALL negative ids for fixed features (`-851` a door, `-11031/-11032` the moons, `-23767` a crack, `-42998` a trail, `-42696` a spell effect), short positive ids for features (`61479` signpost, `34336` construction) and nine-digit positives for instanced items. Live sessions on 2026-11-01 had EIGHT-digit item ids (4,460 distinct, none of nine) and 5–6 digit features, so don't key on the fixtures' length. Lich itself makes no fixed-vs-pickable distinction (`GameObj#type` is GS-oriented name data, `gameobj.rb:248-264`); inside `room players` it reads a leading `-` as a PC (`xmlparser.rb:1449-1452`), inside `room objs` a bold link is `new_npc` and a plain one `new_loot` (`:1362-1410`). B547's thresholds are Lichborne's inference from these.
- **The rich stream adds no new stream or component ids** (fixture tally: `assess`, `atmospherics`, `combat`, `group`, `percWindow`, `talk`, `whispers`, the `room *` / `exp *` components). `<room>`'s empty inner `<compass></compass>` is the one shape that fooled us (B549).
- **A declared client gets the creature's PRONOUNS in bold too** (a 2026-10-31 raw capture, `Logs/raw`): `<pushBold/>The <a exist="55635809" noun="sentinel">Shard sentinel</a><popBold/> strides in, <pushBold/><a exist="55635809" noun="sentinel">his</a><popBold/> steely grey eyes…` — every pronoun referring to the creature is its own single-bold link with the same id. Non-declaring clients never see any of it: `Markup.strip_link_bold` (`lib/common/markup.rb:199-203`, `LINK_BOLD` at `:48`, run first in `adapt_for_frontend` at `games.rb:1711` unless `double_bold` is declared) removes a single bold pair wrapping nothing but an optional article (a/an/the) and ONE game link, so the legacy line is plain for name and pronouns alike; room-object listings keep theirs because the game doubles the bold there and `collapse_double_bold` (`:218-222`) leaves one pair. Lichborne v0.21.0 declares `double_bold` and shows the line as sent (Sekmeht, 2026-10-31 — options were mirror Lich, drop only the pronoun bold, or leave it).
- **With `;display lichid` on, Lich sends an arrival's subtitle TWICE** (same capture): the game's own `<streamWindow id='main' subtitle=" - [Shard, Xibar's Crescent Road] (2010652)"/>` right after `<nav rm='2010652'/>`, then — on the line carrying the top-level `<compass>` — the rewritten `" - [Shard, Xibar's Crescent Road - 2522] (2010652)"` (both `main` and `room` windows) plus a `<output class="mono"/>Room Number: 2522` line (`modify_room_display`, `games.rb:1659-1669`). The dash number is Lich's id; the parens number is the game's uid and matches `<nav rm>`. Lichborne takes the parens both times (B559).
- **Unverified, wanted as captures** (`docs/xml-stream/saga-stream-deferred.md` + this review): E3 familiar views; RoomBrief / RoomNames off (0 sessions in the corpus); fog-hidden exits (22 blocks); a compass arriving before its `room exits` component (0 of 14 fixtures); a player id below 10,000,000; the `toggle expbrief` refusal seen 2026-10-17 under the OLD Saga string, not re-checked since #1858.

### Unreleased main 16bc7afd → 89fa0fd7 — verified 2026-10-29 (no break)

Five commits after the 5.23.0 release. The integration checklist (argv, the force-mode handshake branch, hooks, `;listall`, `vars.rb`, the parse rules we mirror, map JSON) is untouched; ProfanityFE had no new commits since `fba13dd`.

- **#2094 / #2098: the PID a detachable client reports is stored again.** Clients send `SET_FRONTEND_PID <pid>` so Lich can bring their window back to the front after a GTK script window (`Frontend.refocus`, `lib/common/frontend.rb:872`, used through `refocus_callback`). From 5.20.0 (#1459) the handler used `match?` and then read `Regexp.last_match(1)`, which `match?` never sets, so every PID was stored as 0. #2094 fixed it (`lib/global_defs.rb:2239`); #2098 records each client's PID on its socket (`SynchronizedSocket#declared_pid`) and re-applies the current primary's when the primary detaches, falling back to the PID of the front end Lich launched. Only the detachable handler reads this line; Lichborne sends none, so nothing changes for it. If attach mode ever wants GTK refocus, this is the line, and it would need the same gating as `SET_FRONTEND_CAPS`.
- **#2097: DRInfomon refreshes after a revival (on main; NOT in the released 5.23.0, corrected 2026-11-01).** A character who logs in dead skips `info` at startup, so `DRStats.guild` stayed nil all session. Lich main now watches for dead → alive and re-sends `info` and `exp all 0` through a short quiet ExecScript (`drinfomon_refresh`). Both commands are `quiet: true` (`drinfomon/startup.rb:31-32`), so the replies are removed before the front end sees them (`util.rb:173-199`): the player sees nothing, and Lichborne's own-`info` guild detection doesn't see them either.
- **#2096: DRBanking only moves balances on the game's own bank lines.** Every pattern is anchored to where the game's message starts (`The clerk `, after any markup, or a jar bank's two lead-ins), so speech or a whisper quoting a bank line no longer changes a recorded balance; the jar deposit line's copper balance is now read, and a jar money-changer's exchange no longer counts as a withdraw-all. Catch Me Up's banking totals read Lich's `DRBanking:` lines, so they become more accurate with no change on our side. If we ever parse the game's bank lines ourselves, anchor them the same way.
- **#2095:** a SlackBot token check (scripts only).

**Fixtures:** lich-5 `spec/fixtures/` now holds 24 DR captures, 14 of them newer than our first replay (room blocks: peer, Locate, no exits, arrival without the exits component; The Heavens; FLAG listings; login; creature shapes; stow; full inventory). Facts they show:
- **The Heavens** arrives as a `(**)` subtitle with no `<room>` block (`streams/dr_saga_no_room_heavens.xml`).
- **Peering into another room** ("You peer south and see ...") sends an ordinary `<room>` block for that room (`room_block/dr_saga_peer.xml`).
- **The 5.21 inventory feed** is one `<inventoryManager>` line of `<i id loc name long weight flags in_max/>` items, `loc` like `worn,player` or `in,<container id>`, `name` comma-separated words (`inventory/dr_full_inventory.xml`).

**The capability line, operational facts** (`docs/frontends/capability-declaration.md`): on a detachable connection send it straight after connecting, since anything the game sends before Lich reads it is rewritten; on the primary connection send it after the two handshake lines. A later declaration replaces an earlier one, from the next server line. Lich sends no reply. The released 5.23.0 install has `lib/common/client_capabilities.rb` (checked on a real install, 2026-10-29), which is how Lichborne decides a Lich supports it (DESIGN §55.11).

### Lich 5.24.0 → 5.25.1 (89fa0fd7..v5.25.1, 144 commits) — verified 2026-12-03 (no break; one new feed, one shared bug)

Releases 5.24.0 (2026-11-09), 5.24.1, 5.24.2, 5.25.0 (11-18), 5.25.1 (12-02); main through `e1682aff` adds four commits that reach no front end (crafting tongs, a bank check, gem repair, `--pipe`). The integration checklist holds: `--stormfront` handling and the force-mode handshake are unchanged (`main.rb` only adds a script-list hook before the client loop, `:873-875`), `vars.rb` is untouched, `;listall`'s output is untouched (`script.rb` only calls `ScriptListFeed.changed!`), the assess / percWindow / injury branches of `xmlparser.rb` are untouched, `drparser.rb`'s `NameRaceGuild` (`:23`), `BalanceValue` and `PositionValue` (`:30-31`) are unchanged, and the map JSON shape is unchanged. The room-number display (`games.rb:1565-1573`, `:1676-1677`) now inserts at the first `]` instead of `sub!(']')`, with the same output.

- **The script-list feed (#2283, 5.24.0) — a new capability.** `SET_FRONTEND_CAPS` now takes FEEDS as well as rewrites: `ClientCapabilities::FEEDS = %i[script_list]` (`client_capabilities.rb:43`). Each category is replaced only when the line names it, so `SET_FRONTEND_CAPS script_list` alone keeps a client's rewrites, and a bare line clears both (`:84-96`). A client whose feeds include `script_list` is sent `<lichScripts v="1" char="%3B" list="bigshot:0,go2:1"/>` straight away and again whenever the list changes (start, stop, pause, unpause, hide), never on a timer; names and the command character are percent-encoded, hidden scripts are left out, and the tag is written to the socket directly, so scripts never see it (`script_list_feed.rb:8-18, 29-46, 90-93`). No built-in front end gets it without declaring (`session_feeds`, `client_capabilities.rb:166-168`). A client that lost its copy re-sends its declaration to get the list again. Attach clients get it too (`global_defs.rb`, `client_ready(client)`).
  - **Lichborne declares it since v1.1.3** (DESIGN §26.10), gated on `lib/common/script_list_feed.rb`. Facts that shaped it: the list is `Script.running`, which leaves hidden scripts out (`script.rb:1669-1675`), while `;listall` is `Script.running + Script.hidden` (`client_commands/builtins.rb:94`); the tag goes out through `puts_main_stream`, which queues it whole while a game stream is open (`synchronizedsocket.rb:110-125`), so it always reaches the front end on a line of its own; a primary client gets `client_ready` before its read loop and again on each declaration (`main.rb:875, 881`). Lich's debug log names feeds in the same line as rewrites: `client declared capabilities [room_element game_links double_bold script_list]` (`client_capabilities.rb:93`).
  - **Without the feed, `;display scriptwindow`** (off by default) makes Lich draw its own stream window for a stormfront-family client: `<streamWindow id="scripts" title="Lich Scripts" location="right" ifClosed="" resident="true"/>`, a clear, then one line per script with `<d cmd=";pause name">` / `;unpause` / `;kill` links (`script_list_feed.rb:110-121`). Lichborne would discover a stream `scripts` titled "Lich Scripts", next to its own built-in Lich Scripts panel.
- **Quiet commands now forward stream tags (#2512, 5.25.1).** `Util::QUIET_STATE_TAGS` gains `<pushStream …/>` and `<popStream …/>` (`util.rb:107-111`), so a quiet `issue_command` that hides a reply forwards the stream tags needed to keep the front end's nesting matched: a pop that closes a push the front end saw goes through, a stream hidden whole sends nothing (`preserve_quiet_state_tags`, `:163-…`). Each kept tag reaches the front end on a line of its own. Before, a quiet range starting on the inventory update's item lines dropped its `<popStream/>` and left the front end inside the `inv` stream. Lichborne's parser takes these tag-only lines cleanly (no blank line, back in main; `tmp-lich525/quiet.ts`).
- **Lich now checks the title before trusting a room's game number (#2184, 5.24.0).** Private forges are instanced, and their instance numbers come from a pool several towns share, so the map can hold a live number on another town's copy: the Crossing forge drew 175001, stored on the Fang Cove forge, and go2 walked the wrong exits. `Map.current` now runs the text match when the one room a number names has a different title, and keeps that room only if the text match finds nothing (`map_dr.rb`, `uid_room_unless_retitled`). Sekmeht's installed map (`map-1796079110.json`) no longer has 175001 on Fang Cove, but the Lava Forge still stores instance number 1175004.
- **Also new, Lich-side only:** DRRoom reads players from the rich stream's links (#2472) and the full room listing when `room objs` is cut short (#2287, Lich's answer to what Lichborne does in B560); player titles survive " and " (#2481); scripts can ship as gems (`;lich5-update --add-gem`, #2323), installed into the usual folders; `--add-account` and the master password are prompted for instead of taken on the command line (#2393/#2400; Lichborne passes neither); Ruby 4.0.10 is recommended (#2522, 4.0 still the minimum).

### The Saga extended feed: `inventoryManager` (5.21.0, #1524)

A Simutronics server feature built for Saga, "confirmed live on both GemStone and DragonRealms" (`lib/common/inventory.rb:8-9`). One request returns the player's **whole nested item tree**: every container's contents, weights, container load and closed/locked state. The ordinary stream only shows hands, worn items and whatever container was just opened.

- **Request:** `_inventory manager <id>`, where `<id>` is a request id the client mints (`inventory.rb:907`).
- **Pagination:** a large tree is split. The response carries `<continuation root=… last=…>` markers, and each branch is fetched with `_inventory manager <id> continue <room> <root> <last>`. Lich keeps at most 4 in flight, matching Saga.
- **Response:** a single line of **attributes only, with no text nodes**, so a front-end that strips tags displays nothing. A real 418-item DR capture (`spec/fixtures/inventory/dr_full_inventory.xml`, 49KB, one line) starts:
  `<inventoryManager id='…' room='230007'><i id='40236126' loc='worn,player' name="a,leather,lootpouch" long="a punka leather lootpouch" weight='10' in_max='1700'/>…</inventoryManager>`
- **Fields:**
  - `loc`: one of `worn,player` / `in,<id>` / `on,<id>` / `righthand,player` / `lefthand,player` / `room` / `atfeet,player`.
  - `name`: comma-separated name parts ending in the noun.
  - `long`: the full description, which may contain `$_…$_` highlight markers.
  - `weight` and `in_max` are in **tenths of a pound** (`in_max='1700'` = 170 lb); `in_max='99990'` means no weight limit.
  - Optional: `in_encum` (container load) and `flags='closed,locked'`.
- **Edge cases:** a locked container reports zero children, so don't read that as empty. `state='stale'` on the envelope marks an interrupted exchange.
- **Passive capture:** Lich's `Inventory.observe` taps every downstream line without modifying it (`games.rb:937-940`), so whenever any script calls `Inventory.refresh`, the same line reaches the front-end too.
- **Unverified for Lichborne:** whether the server honours `_inventory manager` on a direct-SGE session that identifies as Wrayth. Settle it with one live test before building on it.

### ⚠️ Lich room `id` and game `uid` are DIFFERENT NUMBER SPACES

The single most useful fact from the 5.20 review, and the one most likely to be re-derived painfully.

A room in Lich's `map-*.json` carries **both**:

```
{ "id": 1, "uid": [1040049], "title": ["[[Muspar'i, Street of Metalsmiths]]"], … }
```

- **`id`** is **LICH's own** room id — the key its map, `;go2`, and `display_lichid` use.
- **`uid`** is the **GAME's** room id — what `<nav rm>` carries, what the `[Title] (230008)` subtitle marker shows, and what `display_uid` renders as `(u230008)`. A room may have several (merged/aliased rooms), so it is an ARRAY.

Measured on a real DR map (18,779 rooms, 2026-08-16):

| | range | count |
|---|---|---|
| `id` | 1 – 52,274 | 18,779 rooms |
| `uid` | 0 – 9,798,920 | 15,520 rooms have one |
| **overlap** | — | **471 of 15,521 (~3%)** |

**They are not interchangeable, and a lookup keyed by one will silently miss ~97% of the other.** That is exactly what Lichborne did: it indexed the map by `id` and looked up with the value from `<nav rm>` (a game uid), so the fast path resolved 3% of rooms and fell through to fragile title+desc matching for the rest. Fixed in v0.19.1 by indexing **both** and trying uid → id.

**The `- NNNN` dash slot is genuinely ambiguous** and cannot be disambiguated from the text: DR's native room-number display puts the GAME number there, while Lich's `display_lichid` puts its OWN id in the same position. Any consumer must be prepared for either — which is why trying both indexes is the correct design rather than a workaround.

### Room prose in `map-*.json` (measured 2026-10-02)

Measured on `map-1790653415.json` (18,950 rooms), for the Tableau's scene classifier:

- **`title`** is an ARRAY of `[[…]]`-wrapped strings. Nearly every room has one; 11 have more than one.
- **`description`** is an ARRAY too. 18,945 rooms have one, and **1,313 carry more than one version**. Which one the game shows at a given moment is not recorded here. In play the Tableau classifies the description the game actually sent; only the tuning harness reads `description[0]`.
- **`location`** (the area name, e.g. "Horse Clan") is present on 14,769 rooms.
- **A room title often doesn't name its town; `location` does** (verified 2026-10-04 for the Tableau's towns). Titles start with a place name before the first comma, but districts and buildings use their own ("[Undershard, …]" is Shard, "[Crossing Temple, …]" the Crossing, "[Theren Keep, …]" Therenborough). Two `location` names that read wrong: **"Horse Clan" is Zaldi Taipa**, and **"Dragonspine Fortress" is Chyolvea Tayeu'a**. Grouping rooms by title prefix and taking the town most of each prefix's rooms sit in (at least two rooms and 60%) places 184 prefixes covering 3,948 rooms (`tools/gen-place-data.mjs`; the rest are wilderness or ambiguous).
- **Room prose is full of scene words used figuratively**, and that is the main thing a word-based reader has to handle. Of 144 prose uses of "falls", most are the verb ("the ground falls away", "light falls on", "accidental falls") rather than a waterfall; "sea" appears in colours ("sea-green") and crowds ("a sea of faces"); "keep" is mostly "keep watch". A real waterfall almost always says so in the room's TITLE.

### The `--saga` frontend — DECISION: do NOT adopt

Saga is a **sibling front-end, NOT a new XML dialect**. In Lich's capability registry (`lib/common/front-end.rb`), `saga = stormfront's exact caps + one extra: sentinel`. The `sentinel` cap makes Lich prefix **every** downstream line with `\x1f` (0x1F) — a whole-stream "came through Lich" marker for Saga's detachable/cloud-profile-sync architecture, NOT a per-line Lich-vs-game discriminator. Adopting saga would give Lichborne the SAME content it already gets as stormfront, plus a sentinel byte to strip from every line (and re-audit every `^`-anchored parser rule against). Zero functional gain. Revisit only if a future Lich feature becomes saga/`sentinel`-GATED (nothing is today), or if Saga ever ships local config files worth importing (today it's cloud-only).

---

---

## 18. Lich on Linux & macOS — Install Layouts

Verified 2026-07-26 against the official install docs (the lich-5 wiki's
[Documentation for Installing and Upgrading Lich](https://github.com/elanthia-online/lich-5/wiki/Documentation-for-Installing-and-Upgrading-Lich),
which delegates Linux/Mac to the GS wiki: `Lich:Software/Installation` for Fedora + Debian/Chromebook,
`Lich:Software/Mac_Installation` for macOS). Lich itself is first-class cross-platform — platform
branches for `:windows | :macos | :linux` live in `lib/common/front-end.rb` (detect_platform, ~line 338).
These are the facts Lichborne's per-platform discovery (DESIGN §41.3) is built on.

| | Lich location | Ruby | Launch |
|---|---|---|---|
| **Windows** | `C:\Ruby4Lich5\Lich5\` | Ruby4Lich5 one-click installer (`C:\Ruby4Lich5\<ver>\bin\`, and `C:\Ruby4Lich5\current\bin\` on newer installs — see below) | `rubyw.exe lich.rbw` |
| **Fedora** | `~/Lich5` (zip extract; the wiki's launch line writes `~/lich5` — same page, both casings) | **system Ruby** via dnf (3.3/3.4 on Fedora 41–43) | `ruby ~/lich5/lich.rbw` |
| **Debian / Chromebook** | `~/Lich5` | **rbenv**, Ruby **4.0.5** pinned (`rbenv install 4.0.5; rbenv global 4.0.5`) | same |
| **macOS** | **`~/Desktop/Lich5`** (the guide literally drags the folder to the Desktop) | **rbenv via Homebrew**, Ruby 4.0.5; GTK3 via `brew install gtk+3` (+ gobject-introspection, adwaita-icon-theme) | `ruby ~/Desktop/Lich5/lich.rbw` |

Facts that matter for a front-end integrating with these installs:

- **Ruby4Lich5 keeps a `current` link to its newest Ruby (verified 2026-11-10 on a real install).**
  `C:\Ruby4Lich5\current` is a directory **junction** to the newest version folder
  (`current` → `C:\Ruby4Lich5\4.0.9`, created in the same minute as `4.0.9`), and its
  `bin\ruby.exe -v` reports that version. The installer creates it: its uninstall record
  (`unins000.dat`) lists `{app}\current`. Older version folders stay on disk after an
  upgrade (`4.0.3` beside `4.0.9`), so a path into one keeps existing. The July 4.0.3
  install had no `current`, so installs from before the 4.0.9 installer don't have it.
  Lich itself never refers to `current`; it is an installer convenience (Tysong:
  "you can use `C:\Ruby4Lich5\current\bin\rubyw.exe` instead of `…\4.0.9\bin\rubyw.exe`").

- **rbenv's `ruby` only resolves through shell PATH** (`~/.rbenv/shims/ruby`). A GUI app launched
  from Finder/the dock gets the bare system PATH — so a client must store/probe the explicit shim
  path, never spawn bare `ruby`. (This is why Lichborne's discovery probes
  `~/.rbenv/shims/ruby` → `~/.rbenv/versions/<ver>/bin/ruby` → Homebrew prefixes → `/usr/bin/ruby`.)
- **The Fedora wiki page is version-stale**: it blesses system Ruby 3.3/3.4 for "Lich 5.7.0+", but
  Lich **5.18+ hard-requires Ruby 4.0** (see §17) and refuses to launch otherwise. A "Lich won't
  start on Fedora" report ⇒ check `ruby -v` first. Lichborne warns at setup time (DESIGN §41.3).
- **No rubyw on Linux/Mac** — plain `ruby` is the correct GUI-safe spawn; the Windows
  rubyw/GUI-subsystem concern (CLAUDE.md launch section) does not exist there. GTK scripts are
  native on Linux and Homebrew-supported on Mac.
- **The Mac guide frames Avalon as the front end** (Simu's legacy Mac client) — Lich presents to it
  exactly as to any FE; a client connecting `--stormfront` on loopback :11024 needs nothing
  Mac-specific. On Linux the wiki's front-end options are Profanity (terminal) or Warlock 3.
- **`;lich5-update --update`** is the universal in-place upgrade on every platform — install paths
  stay stable across Lich versions, so stored client paths survive upgrades.
- **lich.db3 lives at `<lich_dir>/data/lich.db3` on every platform** (DATA_DIR in
  `lib/constants.rb` is install-dir-relative) — the same derivation-from-lichPath works everywhere.


### 18.1 Lich reads scripts with the process LOCALE encoding (verified 2026-07-30)

`Lich::Common::Script#initialize` reads a `.lic` and walks its lines with a
regex ([script.rb:956-957](file:///c:/temp/lich-dev/lich-5/lib/common/script.rb) —
`for line in data` / `if line =~ /^([\d_\w]+):$/`). The read uses Ruby's
`Encoding.default_external`, which Ruby derives from the **locale environment**
(`LANG` / `LC_ALL`) at interpreter start.

Consequence for any front-end that SPAWNS Lich: if the child has no locale set,
`default_external` is **US-ASCII**, and the first non-ASCII byte in a script —
including one inside a comment — raises:

```
--- Lich: error: invalid byte sequence in US-ASCII
    .../lib/common/script.rb:957:in 'block in Lich::Common::Script#initialize'
```

This is a LAUNCH-ENVIRONMENT fact, not a Lich bug and not a script bug. The same
script runs correctly from a terminal (a login shell exports `LANG`) and under
Qt-based front-ends (Qt calls `setlocale()` during app startup, so its spawned
Ruby inherits a locale). A macOS app launched from Finder/the dock exports
neither — the same environment hole that removes the shell `PATH`.

Windows is unaffected: Ruby there derives its default external encoding from the
active code page and has no `LANG` convention.

Lichborne's handling: `spawnEnv()` in
[LichConnection.ts](../src/main/connection/LichConnection.ts) defaults
`LANG=en_US.UTF-8` for the Lich child on non-Windows platforms, and only when
neither `LANG` nor `LC_ALL` is already set (B250, v0.18.3).

## Elanthia's sun and moons — the verified model (v0.18.4)

Mined from `moonwatch.lic` v4.5.0 (read 2026-07-31,
`C:/Ruby4Lich5/Lich5/scripts/moonwatch.lic`) and cross-checked by evaluating its
own Ruby `DRTime` module. Recorded so none of it is re-derived.

**The DR day.** 60s = 1 roisan, 30 roisaen = 1 anlas, 12 anlaen = 1 day, so a DR
day is **21,600 real seconds (6 real hours)** and a DR year is 400 days
(100 real days). Calendar anchor: `CALENDAR_EPOCH = 1_688_607_948`,
`CALIBRATION_YEAR = 446` — at that Unix second it was year 446, day 0, midnight.
Everything else is arithmetic from there, which is why Lichborne can compute the
whole calendar with no game command.

**Daylight is seasonal and NOT symmetric.** Day length swings from **120 rois at
the winter solstice** through **180 at the equinoxes** to **240 at the summer
solstice**. Sunrise and sunset are stored in two INDEPENDENT 400-entry empirical
tables (the modal observed rois across ~1900 logged events over ~1.2 DR years) —
`rise + set` is 360 on only **332 of 400 days**, so sunset cannot be derived as
`ROIS_PER_DAY - rise`. The cosine that Elanthipedia documents
(`90 + 29.51*cos(2*pi*d/400)`) matches only ~69% of days and is kept in the
script purely as a fallback; the game's curve is close to but not truly
sinusoidal. **Do not approximate the sun — the tables are the model.**

**Moon periods are fractional.** `Moons::CONSTANTS` holds OLS-fit periods in
seconds — katamba cycle 21,088.611 / visible 10,602; xibar 20,848.143 / 10,482;
yavash 21,129.564 / 10,624 — replacing pre-v4.2 rounded integers precisely so
predicted phase stops drifting. The game fires moon events on **60-second server
tick boundaries**, and the script quantizes its prediction to the nearest tick.

**The stream format floors.** `moonWindow` carries `[k]+(N)` where
`N = (seconds / 60).to_i` — an integer FLOOR. So the displayed value becomes N
at the instant `seconds` hits `60N + 59`, i.e. when the true remaining is
`N + 59/60`, very nearly `N+1`. Anchoring interpolation at N rather than at the
top of that bucket runs a client a constant minute fast.

**`XMLData.server_time` is prompt-driven.** Lich sets it from
`<prompt time=...>` (`xmlparser.rb:549`) and does not advance it between
prompts, so an idle character's script computes against a frozen clock. This
affects Genie and Frostbite identically; it is not a Lichborne behaviour.

## DR protocol — mid-sentence stream chunking (v0.18.4)

When you view another room (shadewatch mirror, arena view, distant gaze) DR
splits a SINGLE sentence across consecutive `pushStream`/`popStream` blocks on
ONE physical line, with no newline between the fragments:

```
...shatters into a thousand<popStream/><pushStream id="familiar"/> small projectiles!
```

A front-end must therefore treat the stream boundary as a text boundary, NOT a
line boundary. How the siblings cope: **Profanity** flushes on both open and
close, but its flush writes characters to a window, so consecutive flushes
append to the same line; **Frostbite** caches across chunks while inside a
stream (`onProcess` withholds until the stream closes) and re-joins the block
with `aggregateXml`; **Genie** switches output window on push and restores on
pop. See CLAUDE.md pitfall #120 for what this cost Lichborne.

## DR protocol — shop output rides the `shopWindow` stream (v0.19.3, B306)

DR's SHOP command family — the surface list (`shop` → *"The following items contain
goods for sale:"*), `shop window`, and `shop <item>` — is sent **inside
`<pushStream id="shopWindow"/>` … `<popStream/>`**, with a `<streamWindow
id='shopWindow' title='Shopping' …/>` declaration (the "Shopping" title on a
discovered panel is DR's, not ours). There is **no outside-the-block copy** to
main — a client that only displays watched streams shows nothing at all for
`shop` (that was B306's symptom).

Verified against the sibling clients rather than a capture: Frostbite handles
`id == "shopWindow"` explicitly and writes it into the main text
(`gui/xml/xmlparserthread.cpp`, `writeTextLines(toString(e))`); Profanity lists
`shopWindow` in its known-stream regex alongside `death|logons|thoughts|familiar|
assess|ooc|combat|moonWindow|atmospherics` — the streams it renders in main when
no dedicated window is configured (`lib/game_text_processor.rb`). Lichborne
treats it the same way via `STREAM_FALLBACK['shopWindow'] = 'main'`, and it stays
discoverable as a panel.

## DR commands — directed SAY and WHISPER syntax (v0.20.1)

Captured by Sekmeht from the game's own `SAY` help (typing `say` with no
message), verbatim:

```
Usage:
  SAY message                        Will say a message for all of the room to hear
  " message                          Will say a message for all of the room to hear
  ' message                          Will say a message for all of the room to hear
  NOTE:  SAY, ', and " are interchangeable
  SAY /EMOTE message                 Will say a message for all of the room to hear with emotion
  SAY @PERSON message                Will say a message for all of the room to hear but directed to
                                       PERSON
  SAY /EMOTE @PERSON message         Will say a message for all of the room to hear but directed to
                                       PERSON with emotion
  SAY @PERSON /EMOTE message         Will say a message for all of the room to hear but directed to
                                       PERSON with emotion
  SAY /SETEMOTE EMOTE                Will set a default emote.  If you speak without specifying an emote
                                       you will use your default emote.
  SAY /SETEMOTE CLEAR                Will clear your default emote.
  SAY /HELP EMOTE                    Displays a list of valid emotes
  SAY /HELP EXAMPLES                 Display some examples for using SAY
```

What a client needs from it:

- **Directed speech is `@PERSON`**, and it is still heard by the whole room
  (it is not private). The emote may come before or after the target.
- **`SAY`, `'` and `"` are one command.** Anything that recognises a say line
  must accept all three.
- **`/SETEMOTE` and `/HELP` are sub-commands, not emotes.** A `/word` after SAY
  is an emote UNLESS it is one of those two.
- **WHISPER** (Sekmeht): `whisper PERSON message` — the target is a bare first
  word, no `@`. Private to that person.
- The game's reply to directed speech is **"You say to Agan, …"**, the shape the
  SceneParser's say capturer already reads for its `target` (conversation
  gravity, DESIGN §35.7).

Not yet verified in-game: whether `' @Agan hi` (a space after the apostrophe)
parses the same as `'@Agan hi`. The help's "interchangeable" suggests it does.

Lichborne use: the Living Tableau's right-click Say to… / Whisper to…
(`directedLine` in `src/renderer/utils/sayTo.ts`, DESIGN §50.3).

## DR verb — PROFILE (v1.3.2)

`PROFILE <name>` shows a player's profile, at any distance. Sources: Elanthipedia's
[Profile_command](https://elanthipedia.play.net/Profile_command) page (last edited
2015-06-21, so possibly out of date) and two replies Sekmeht pasted on 2026-12-20.
No raw capture has one, so the XML around it (mono output, a stream) is NOT verified.

- **Fields** (the page's spelling): Name, Race, Guild, Circle, Spouse, Citizenship,
  Prefered Location, Features, Roleplay Stance, PvP Stance, IM, URL, Quote.
  Race, Guild, Circle, Citizenship and Features show only when the player turns them
  on (`PROFILE /TOGGLE <field>`).
- **Fixed values** (set with `PROFILE /SET <field> <#>`): Spouse 1 Uninterested,
  2 Single, 3 Bonded, 4 Bonded to, 5 No Info (default "No Info"; Bonded to shows
  regardless when PvP is Open); Roleplay Stance 1 Heavy, 2 Medium, 3 Light, 4 None
  (default None); PvP Stance 1 Open, 2 Guarded, 3 Closed (default "Closed [Default]";
  several game events force Open for a time). Prefered Location is one of about 50
  places. IM, URL (staff approval for non-default sites) and Quote (up to 982
  characters) are free text.
- **What the reply looks like** (both pasted replies): right-aligned `Label: value`
  lines, two fields on one line when short:

  ```
                Name: Sekmeht Usho
                Race: Gor'Tog                 Spouse: Uninterested
     Roleplay Stance: Medium
          PvP Stance: Guarded
                  IM: DISCORD:   Sekmeht#0858
                 URL: https://elanthipedia.play.net/Sekmeht
               Quote: "If you are reading this, …"
  ```

  Name carries the surname ("Sekmeht Usho"); a player with Race off has no Race line
  (Illiya: Name, then `Spouse: No Info`, `Roleplay Stance: Heavy`, `PvP Stance: Guarded`).
  Values print in title case. Spouse and both stances always have a value, which is
  what tells a reply from the INFO sheet (its first line is also
  `Name: … Race: … Guild: …`).
- Not yet known: what PROFILE prints for a name that doesn't exist or has no profile,
  and whether GemStone has the same verb.

Lichborne use: the Profile item in the player menus and on the contact card, and
filling a contact from any reply (`src/renderer/profileParse.ts`, DESIGN §57.5).

## DR commands during roundtime, and how a dead link is noticed (verified 2026-12-23)

**DR does not hold a command sent during roundtime.** It refuses it with `...wait N seconds.`
(`N` whole seconds). Sekmeht's captures have 128 of these (84 × 1 s, 41 × 2 s), all from
commands sent while roundtime ran. So any "type now, run when roundtime ends" behaviour is the
client's: Genie's `#send` (waits for roundtime) and `#do` (also stun and webs), with
`#queue clear` (`Genie4/Lists/CommandQueue.cs`, `Core/Command.cs`); Avalon did it for all
typed input. Lichborne's version is F147 (DESIGN §38.8).

**Lich's game socket is tuned for a dead link** (`lib/common/game_transport.rb`
`configure_socket`, through `SocketConfigurator`): TCP keepalive on, first probe after 30 s idle,
then every 30 s; linger 5 s; receive and send timeouts 30 s; `tcp_maxrt` 10 (Windows only).
When that socket fails Lich ends, which closes the front end's connection, and Lichborne shows
the drop. Lichborne's own socket to Lich is loopback and never drops by itself, so through
Lich, noticing a lost network is entirely Lich's job. How long Windows takes to give up after
the first unanswered probe is not measured here. **DR can be silent for a long time**: gaps of
15 minutes to two hours between received lines appear in the captures with the connection
fine, so silence is not a usable sign of a dead link.

## DR protocol — `<crtrStatus>`, the id-keyed creature feed (v0.20.2)

Verified against Agan's and Sekmeht's raw captures (2026-10-02) and Lich's own
handling (lich-5 `f8ea1f20`, added in #1485, 2026-08-02, shipped in Lich 5.20).

**The shape.** Right after every `<component id='room objs'>` refresh, DR sends
one self-closing tag per creature in the room:

```
<component id='room objs'>You also see <pushBold/>a rock troll<popBold/> which appears dead,
  <pushBold/>a rock troll<popBold/>, a sharp pine sapling, <pushBold/>a rock troll<popBold/> that is sleeping,
  <pushBold/>a black-backed jackal<popBold/> and some junk.</component>
<crtrStatus exist="138802997" hostile="1" disengaged="1" dead="1" sleeping="1"/>
<crtrStatus exist="138815260" hostile="1"/>
<crtrStatus exist="138830744" hostile="1" sleeping="1" prone="1"/>
<crtrStatus exist="138836619" hostile="1" disengaged="1"/>
<prompt time="1790924675">R&gt;</prompt>
```

- `exist` is the creature's id: the same id assess shows in `look #ID`.
- **DR takes `#ID` as a target** for `look`, `face` and `get` (`get #ID`
  confirmed by Mahtra/Destahd, 2026-10-16). Targeting by id can't pick the
  wrong one of several identical things; the v0.21.0 link menus rely on it.
- **Every tag is a full snapshot** of that creature's flags; an absent flag is
  off. Another `room players` component can sit between the tags and the prompt.
- **The tags come in the same order as the bold names** in the room list. Lich
  pairs them by position at the next prompt, **only when the counts match
  exactly** (all or nothing), and backfills names authoritatively from assess
  (`lib/common/xmlparser.rb:70-76`, `:481-512`, `:675-688`).
- **A refresh is a complete roster.** A creature missing from the next batch has
  left: decayed ("The rock troll dissolves into a pile of chalk."), skinned, or
  walked off. Lich rebuilds its room roster from each batch (`clear_room` on the
  room objs component, `:457-464`).
- Lich's code allows for a later **lone** batch of tags with no room-list refresh
  before it (`:678`); none has been seen in a capture.

**The flags** (Lich's vocabulary, `lib/common/creature/creature_base.rb:104-147`):

| Kind | Flags |
|---|---|
| Classification | `hostile`, `disengaged`, `dead`, `sympathetic`, `ascended`, `inferior`, `AscensionBoss`, `MiniBoss`, `challenging`, `rider`, `mount` |
| Transient status | `immobile`, `webbed`, `sleeping`, `disoriented`, `stunned`, `rooted`, `calmed`, `kneeling`, `prone`, `sitting`, `flying`, `hovering`, `hidden` |

What the captures show about them:

- **`dead="1"` names exactly which creature died**, by id, in the same batch as
  the kill message ("A rock troll collapses with a heavy thud."). Whirlwind
  killing three at once marks each. Dead creatures also carry `disengaged` and
  `sleeping`.
- **`disengaged` means not engaged with YOU.** Trolls fighting Sekmeht carry it
  in Agan's feed; the ones on Agan don't. A creature arriving starts
  `disengaged` and loses it at the next refresh after it closes on you. It only
  updates when the room list does (kills, arrivals, loot drops).
- **Unconscious is not dead.** A troll hit by Mental Blast ("collapses as if
  dead") is `sleeping prone` with no `dead`, listed as "that is sleeping". A
  troll with a mangled leg is `prone` alone ("that is lying down").
- **On walking into a room** (Sekmeht's capture, 2026-10-02) the room list
  arrives TWICE: once with the room's other components, then again after the
  room text, this time followed by the tags. Then, before the prompt, Lich
  re-sends the room title with its own room number added
  (`[Whistling Wood, Barrows - 9477] (2212242)`), the same room under a
  decorated title.
- **`look` sends neither** the room-list component nor any tags, only the room
  text. A roster refresh comes from the game, not from looking.

## DR game text — the Vitality ladder (health words) (v0.20.2)

The word GROUP shows for each member, and the word your own combat status leads
with (`[You're battered, badly balanced …]`), is a 10% step of the health bar.
Sekmeht's table:

| Health | Word |
|---|---|
| over 100% | invigorated |
| 100% | (none; GROUP says Healthy) |
| 90–99% | bruised |
| 80–89% | hurt |
| 70–79% | battered |
| 60–69% | beat up |
| 50–59% | very beat up |
| 40–49% | badly hurt |
| 30–39% | very badly hurt |
| 20–29% | smashed up |
| 10–19% | terribly wounded (the source table reads "10%-9%", an evident typo) |
| 1–9% | near death |
| under 1% | in death's grasp |

**Cross-checked against real logs** where textsubs.lic appends a percentage to
the status line: bruised 90–99, hurt 80–89, battered 70–79, beat up 60–69 and
badly hurt 40–49 all landed inside their bands. GROUP prints the same words,
capitalised ("Beat up.", "Very beat up."), and both views agree at the same
moment (Agan "Beat up" in his own list and in Sekmeht's).

The GROUP list itself:

```
Members of your group:
  Sekmeht: Healthy.
  You (Leader): Very beat up.
There are 2 members in your group.
```

It rides the `group` stream (a clear, then the lines). A member line is an
indented single word and a colon (Lich's `GroupMembers`, drparser.rb:25), and
the count line closes the list.

## DR game text — facing, range and defence lines (v0.20.2)

Verbatim from captures (Agan and Sekmeht, 2026-09-29 to 2026-10-02).

**Turning to face** (by FACE, or on its own after a kill). The reply never
carries an id; the `FACE #ID` that caused it does.

```
You turn to face a rock troll.
You turn to face a rock troll, leaving the rock troll on your flank at melee!
You turn to face a rock troll, leaving the black-backed jackal on your flank at missile range!
You are too closely engaged and will have to retreat first.
```

**Range narration** (both sides of a fight; creatures use the same wording):

```
You begin to advance on Sekmeht.          Agan begins to advance on you!
You close to pole weapon range on X.      X closes to pole weapon range on you!
You close to melee range on X.            X closes to melee range on you!
You are already advancing on X.           The X is still a distance away from you and is closing steadily.
You are already at melee with X.          X stops you from advancing any farther!
You retreat back to pole range.           Sekmeht retreats from you.
You retreat from combat.                  You notice Sekmeht as he stealthily closes to melee range on you.
```

Retreat is one band per command (melee → pole → missile) and never ends the
fight; only an assess that lists no one does.

**Defending.** The defence is recognisable by its shape, whatever the gear:

```
* A black-backed jackal bites at you.  You block solidly with a small demonscale shield sealed with protective wax.
* A golden jackal claws at you.  You dodge.
* A rock troll feints high at you.  You evade.
* Awkwardly, an ice archon chops an icy sword at you.  You counter some of the sword with a flame-bladed zweihander …
  (a parry: knock aside / counter / fend off / turn aside / beat off / deflect /
   slap away / repulse, then some / most / little of the …)
An ice archon attempts to stomp on your left leg, and you raise your weapon to deflect part of the foot …
An ice archon attempts to stomp on your right hand, but you manage to get out of the way in time.
… <pushBold/>The claw lands a good hit (2/23) that scratches you …<popBold/>
```

**Balance words** run from the worst: completely **im**balanced, hopelessly
**un**balanced, extremely **im**balanced, very badly balanced, badly balanced,
somewhat off balance, off balance, slightly off balance, solidly, nimbly,
adeptly, incredibly balanced (Lich's `DR_BALANCE_VALUES` order; the
im/un forms seen in logs).

**Emotes vs notices.** A player's emote is `(Name verbs …)`. The game's own
notices also use parentheses, e.g. `(Roundtime: 30 seconds.)` after GO PATH, so
"a capitalised word in parentheses" is not enough to mean an emote.

## DR stream inventory — routing decisions grounded in the sibling clients (v0.19.3 sweep)

Every `<pushStream id="…">` DR is known to emit, cross-checked against Frostbite's
`gui/xml/xmlparserthread.cpp` id branches and Profanity's known-stream regex
(`lib/game_text_processor.rb`), with Lichborne's routing decision for each. The three
classes: **fallback** (narrative text shown in main when no panel watches it),
**state** (clear-and-rewrite tables — never spilled to main), **native-dup** (DR also
sends an outside-the-block copy to main — a fallback would double-print, B136).

| DR id | Class | Lichborne | Grounding |
|---|---|---|---|
| `thoughts` (+ `thought`) | fallback | alias `thought`→`thoughts`, fallback `main` | Profanity main-list; Frostbite Thoughts window |
| `death` / `logons` | fallback | aliased to `deaths` / `arrivals`, fallback `main` | Profanity main-list |
| `familiar`, `combat`, `atmospherics`, `assess` | fallback | fallback `main` | Profanity main-list; Frostbite |
| `shopWindow` | fallback | fallback `main` (B306) | Frostbite `writeTextLines()`; Profanity main-list; report's blank output = no native copy |
| `talk` / `whispers` | native-dup | alias → `conversation`, **no** fallback | B136 (verified capture: speech emitted twice) |
| `ooc` | native-dup | **no** fallback | Frostbite comment on its ooc branch: *"ignore speech in ooc stream; duplicated from whisper stream"* |
| `percWindow` / `inv` / `group` / `moonWindow` / `room` | state | no fallback (state streams) | clear+rewrite shape, observed |
| `chatter` | **undecided** | discoverable only | Frostbite routes it into Thoughts; Lich never emits it; no capture — see BUGS pending follow-ups |
| `speech`, `whisper` (singular) | — | not streams | These are `<preset id>` ids in Frostbite (`parseTalk`), not pushStream ids — nothing to route |

Two facts worth keeping: (1) pushStream ids reach the renderer with their case
preserved (`normalizeStreamId` only rewrites the alias table's keys), so a fallback key
must match DR's casing exactly (`shopWindow`, `percWindow`); (2) the routing rule for an
UNWATCHED stream with no table entry is "buffer invisibly", which is correct only for the
state and native-dup classes — a narrative stream left undecided is a silent-loss bug.
## DR protocol — `<dynaStream>`: a guildleader's spell list (verified 2026-12-09)

Captured on Agan (Moon Mage) asking Mortom ABOUT MAGIC, through Lich on the rich stream (`Logs/raw/Agan@DR_2026-12-09.xml`, 15:42:51). The game opens Wrayth's "Choose A New Spell" dialog and fills its list pane line by line:

- `<openDialog type='dynamic' id='spellChoose' title='Choose A New Spell' …>` holding `<dialogData id='spellChoose' clear='t'>` with two `<streamBox>` panes, `spells` (the list, left) and `spellInfo` (details, right), a `<closeButton id='chooseSpell' value='Close'>` and two `<label>` instructions ("Click the spell on the left panel and then click the button below to choose it from your guildleader."). Then `<exposeDialog id='spellChoose'/>` and `<output class='mono'/>`.
- One `<dynaStream id='spells'>…</dynaStream>` per line, each opened and closed on its own line: a book name as bare text, each spell in it indented two spaces as `<d cmd="_magic ask <guildleader id> <Spell Name>">Spell Name</d>`, and an empty `<dynaStream id='spells'></dynaStream>` after each book. Then `<output class=''/>` and the guildleader's speech in main.
- **Not rich-stream specific.** Frostbite, which only speaks the legacy stream, handles `dynaStream` ids `spells` and `spellInfo` (`processDynaStream`, xmlparserthread.cpp:561-582), and Lich's `fix_xml_tags` repairs open-ended `<dynaStream>` lines (games.rb:357, since 73a4ce18, 2024-09-04).
- **What the other clients do with it.** Frostbite writes both ids to the main window as plain text (`root.text()`, so the links are lost). Profanity has no handler: the tag is ignored and its text goes to the current stream, main, with the `<d>` links clickable. Genie (read, not run): it parses the whole `<dynaStream>…</dynaStream>` as one XML fragment, and `ProcessXMLData` (Game.cs:2646) only keeps what element handlers return, so the book names (bare text in an unknown element) are dropped and the spell names (`<d>` elements) kept. Lichborne ignores the tag and prints the text in main, in the mono font, with the links.
- **Not yet seen:** what clicking `_magic ask …` returns (presumably `<dynaStream id='spellInfo'>`), and how the choice is made.
- **Lichborne's own `spells` stream is a different thing** (`percWindow` is aliased to it; the Active Spells panel and the Spell Monitor read it as active effects). A spell picker built on `dynaStream id='spells'` needs its own stream id.

## DR protocol — the `percWindow` active-spell readout (v0.19.5)

Verified against a live capture (Sekmeht, 2026-09-05). DR pushes the player's
active spells/effects as a **clear-and-rewrite block**:

```
<clearStream id="percWindow"/>
<pushStream id="percWindow"/>Noumena (29 roisaen)
Finesse (28 roisaen)
Nonchalance (7 roisaen)
Turmar Illumination (2 roisaen)
Membrach's Greed (2 roisaen)
Last Gift of Vithwok IV (1 roisan)
Blur (1 roisan)
Trabe Chalice (intact, fading)
<popStream/><prompt time="1788634151">&gt;</prompt>
```

**Facts that matter to a front-end:**

1. **One line per effect, `<Name> (<status>)`.** The name may contain spaces,
   apostrophes and roman numerals (`Last Gift of Vithwok IV`, `Membrach's
   Greed`), so a name pattern must not assume a single word.
2. **The unit is the roisan, and DR writes the SINGULAR at 1** — `(1 roisan)`,
   `(29 roisaen)`. A plural-only regex silently drops every effect in its final
   minute, which is exactly the minute that matters.
3. **1 roisan = 60 seconds = 1 real minute** (Elanthipedia; the constants live
   in [elanthianTime.ts](../src/shared/elanthianTime.ts) as `ROISAN_SECONDS`).
   The reading is a **duration**, NOT a server absolute time — so anchoring it
   on the local clock at receipt is correct and immune to clock skew, unlike
   `roundTime`/`castTime`, which ARE absolute and must be anchored on the
   `<prompt time>` (§16, pitfall #87 / B192).
4. **The value is whole minutes.** There is no sub-minute precision anywhere in
   this readout, so a seconds-resolution countdown built from it is invented.
   **The consequence is load-bearing and easy to miss: a countdown a client
   DERIVES from this reading runs out before the effect does.** An effect
   reporting `(1 roisan)` has somewhere under two minutes left — Lichborne
   assumes DR floors, so 60–119 seconds, and that assumption is NOT verified
   (rounding would give 30–89 instead). Either way the conclusion is the same:
   your own timer reaching zero is **not evidence that the effect ended**, only
   that the time you were told has elapsed. The one signal that settles it is
   fact 6's — the effect no longer appearing in the block. Any front-end
   feature that acts on "this spell is gone" must key on absence, not on its own
   clock. (Lichborne shows the two as separate states, "expired" then "ended" —
   DESIGN §34.9 item 4.)
5. **The parenthetical is not always a timer, and the variants are NOT
   interchangeable.** The authoritative catalogue is Lich's own parser
   ([xmlparser.rb](file:///c:/Ruby4Lich5/Lich5/lib/common/xmlparser.rb), the
   `@dr_active_spell_tracking` branch), whose comments list the real lines:

   | Line | Meaning | Lich's reading |
   |---|---|---|
   | `Landslide (4 roisaen)` | 4 minutes | 4 |
   | `Khri Sagacity  (1 roisan)` | 1 minute — note the SINGULAR | 1 |
   | `Stellar Collector  (0%, 4 anlaen)` | **anlaen**: 1 anlas = 30 roisaen | 120 |
   | `Cure Disease  (Fading)` | lapsing right now | **0** |
   | `Hydra Hex  (Indefinite)` | no expiry | 1000 |
   | `Persistence of Mana  (OM)` | Osrel Meraud — no expiry | 1000 |
   | `Osrel Meraud  (94%)` | a charge PERCENTAGE, not a time | — |
   | `<barb ability>  (…)` | "inexact duration verbiage" catch-all | 1000 |

   **`Fading` is the OPPOSITE of "no timer"** — reading it as a quiet untimed
   note shows the most urgent thing on screen as background information.
   **The anchoring matters:** Lich's duration group sits immediately after the
   `(`, so `(Fading)` is the fading state while `(intact, fading)` is NOT — it
   falls to the catch-all and is long-lived. A substring match on "fading"
   therefore mis-flags every Trabe Chalice as expiring.
   Note also the **double space** before several parentheticals.
   Lich captures the NAME as `^[^(]+` (up to the first paren); anchoring on the
   LAST paren group instead is more robust for a name that contains one.
6. **It is a STATE stream with no main duplicate.** The block is cleared and
   rewritten wholesale (so the current block is the complete truth, and an
   effect that drops simply stops being listed), and DR does NOT emit an
   outside-the-block copy — so unlike speech (pitfall #49) there is nothing to
   deduplicate, and unlike a narrative stream it must NOT be given a
   `STREAM_FALLBACK` entry or every tick re-spams the game window.
7. **The repaint CADENCE is not yet established.** The capture shows two
   identical blocks separated by a prompt, which hints at a repaint per prompt
   rather than only on change — but this has not been measured. Anything whose
   cost scales with the repaint rate should be written to be correct either way
   (Lichborne's Spell Monitor gates its state commits on a real delta for
   exactly this reason — DESIGN §34.9 item 4).
   **As of v0.19.6 there is an instrument for this and no capture is needed:**
   the Spell Monitor's feed strip prints the observed median gap between
   repaints (`updated 3s ago · every ~6s`). A screenshot of that strip, noting
   whether the character was idle or actively prompting, is enough to settle
   the question — record the answer HERE when someone supplies one, since it is
   a DR protocol fact rather than a Lichborne one.
8. **No verified command forces a repaint.** Unlike `TIME`/`WEATHER` for the
   Moons readout, no command is known to make DR re-emit `percWindow` on
   demand; do not assume one exists without checking.

Lichborne aliases `percWindow` → `spells` (`streamAliases.ts`) and parses it in
`parseSpellLine` / `deriveSpellState` ([experiences.ts](../src/renderer/experiences.ts)).

### `base-spells.yaml` — the spell/ability reference (verified 2026-09-05)

`scripts/data/base-spells.yaml` in a Lich install is a usable reference for
labelling percWindow entries. Facts worth not re-deriving:

- **Effect names in percWindow match the YAML keys VERBATIM** — apostrophes and
  roman numerals included (`Membrach's Greed`, `Last Gift of Vithwok IV`);
  verified 8/8 against a real capture. This is what makes any lookup viable.
- Three **badge-able sections**, with **zero name collisions between them**, so
  one flat map is safe: `spell_data` (378, keyed on `skill`), `barb_abilities`
  (37, `type`) and `battle_cries` (14, `type`).
- **`skill`**: Utility, Augmentation, Targeted Magic, Debilitation, Warding,
  cantrip. **`type`**: form, berserk, meditation, roar, scream. Every one of
  those eleven has a **distinct first letter**, so single-letter labels need no
  disambiguation. Metamagic (below) is the twelfth and needs a non-initial,
  since M is already Meditation.
- **33 entries are `metamagic: true` with NO `skill`** — a real category with
  its own `abbrev` and `guild`, not malformed data.
- **`See the Wind` has `Skill:` with a CAPITAL S** — a typo in Lich's own file.
  A case-exact read drops that spell silently; tolerate both spellings.
- **14 `skill` values carry trailing comments** (`Augmentation # Also Utility`),
  so the file must be read with a real YAML parser, not a line scrape.
- **`abbrev` covers 366 of 378 spells**; 12 have none, and 14 contain spaces
  (the cantrips are `C AE S`), so "abbrev is a short token" is not universal.
- **Thief Khri are ABSENT from this file entirely**, yet they DO appear in
  percWindow (`Khri Sagacity (1 roisan)` is one of Lich's own examples). Any
  feature keyed on this data must degrade silently for Thieves.
- `khri_preps` and `rituals` are message-string lists, not named abilities.
- Guild spread: Warrior Mage 70, Moon Mage 57, Cleric 48, Necromancer 40,
  Ranger 34, Empath 33, Bard 32, Paladin 29, Trader 27.

Lichborne snapshots this at build time via `tools/gen-spell-data.mjs` rather
than reading a Lich install at runtime, because the Spell Monitor must work on a
direct connection (Principle #2). Re-run it when Lich publishes new spells.

---



## DR protocol — a view of another room (Locate) and Lich's room-name rewrites (v0.20.5)

**A Moon Mage's Locate prints the located person's room on main in LOOK form**, with no `<nav>`, no `<streamWindow>` subtitle and no room components. From ProfanityFE's real capture (`spec/fixtures/room_pipeline/dr_locate_after_move.xml`, from `DR-Fidon/2026/10/2026-10-07_13-09-45.xml`):

```
<spell>None</spell>You gesture.
<resource picture="0"/><style id="roomName" />[Willow Walk, Willow Tree] (84081)
<style id=""/><preset id='roomDesc'>The massive weeping willow tree …</preset>
Also here: Quilsilgas.
Obvious paths: <d>north</d>, <d>east</d>, <d>west</d>.
<compass><dir value="n"/><dir value="e"/><dir value="w"/></compass><castTime value='…'/>
<prompt time="…">&gt;</prompt>
```

A real move, by contrast, sends `<nav rm>` and a subtitle BEFORE the roomName (every DR room fixture in Profanity's suite, and their 15 real logs). With DR's showroomid on, the roomName's `] (NNN)` id equals the `<nav rm>` id on arrival. A familiar's view instead arrives inside `<pushStream id="familiar" ifClosedStyle="watching"/>`.

**Lich rewrites the roomName for its `;display` options, using the PLAYER's room, not the room the line names** (lich-5 `lib/games.rb`, checked at `0bd852bc`, 2026-10-06):
- `process_room_information` (~line 1166) matches any roomName line, optionally inside the familiar push, calls `modify_room_display` when `display_lichid`, `display_uid` or `hide_uid_flag` is on, and arms `@room_number_after_ready`.
- DR's `modify_room_display` (line 1553): with the title placement (`display_roomid_location` title/both) it strips the game's `] (NNN)` when `suppress_game_realid?` (`display_uid` or `hide_uid_flag`, line 1639) and inserts ` - <room_number_display>` before `]`. `room_number_display` (line 1608) is `Map.current.id` and/or `(u#{XMLData.room_id})`: the player's current room. So `[Name - 2072 - (u230007)]` carries the same ids for any room; only the NAME tells a view apart.
- At the next line containing `<prompt `, `process_room_display` (DR, ~line 1580) prepends, for room-window front-ends (`--stormfront` is one), a `<streamWindow id='main' … subtitle=" - [<XMLData.room_title> - <room_number>]…"/>` (and a `room` one). That happens after ANY room view, a Locate included, and names the player's room. The view's `<compass>` typically shares that prompt line, so it comes AFTER this subtitle.

Lichborne's handling: DESIGN §54.2.


---

## DR protocol — the injuries dialog is a full snapshot (verified 2026-10-14)

From Sekmeht's raw-XML captures in combat (the first captures to include the dialog). Each update lists **all 15 body parts**, in this order: head, neck, rightArm, leftArm, rightLeg, leftLeg, rightHand, leftHand, chest, abdomen, back, rightEye, leftEye, rightFoot, nsys. A healthy part's `name` is its own id; a wounded one's is `Injury<n>` (`Scar<n>`, `Nsys<n>` per Lich's parser, see CLAUDE.md pitfall #97):

```
<dialogData id="injuries"><image id="head" name="head" height="0" width="0"/>…<image id="chest" name="Injury1" height="0" width="0"/>…<image id="nsys" name="nsys" height="0" width="0"/></dialogData>
<dialogData id="injuries"><skin id="healthSkin" name="healthBar2" controls="health2" …/><progressBar id="health2" value="100" text="HEALTH 100%" customText="t" …/></dialogData>
```

- **Every update is complete**, so replacing the whole injury map on each one (what Lichborne does) is correct, and a part healing is reported by its name returning to its id. This settles one of the two open questions in pitfall #97; the other (whether an empty dialog can ever arrive) is still unseen.
- A **second** `injuries` dialog follows with a `health2` progress bar (the health bar Wrayth draws under its body diagram). Lichborne's `<progressBar>` handler ignores ids it doesn't know, so it can't reach the vitals.
- The dialog arrives when injuries change. Captures show none during long stretches without injury changes (and none in a whole login burst, B422), so an empty injury map is the normal state for an unhurt character.

## DR's Combat panel — announced 2026-10-14, not yet seen in the feed

GM Auchand announced work on DR's Combat panel, which "has been largely non-functional in DR": creatures and NPCs on it, with "some limited status icons that indicate the creature's current range". Two raw-XML captures in combat that day (Sekmeht, mid-session, through Lich as `--stormfront`) showed **nothing new**:

- the only dialogs were `minivitals` and `injuries`; no combat `<openDialog>`/`<dialogData>`;
- `<crtrStatus>` carried only `hostile` and `disengaged` (no range attribute);
- the `combat` stream was still attack narration, and range still arrived only as text without ids ("The ice archon closes to pole weapon range on you!").

A player watching his own feed (Mahtra) reported the same. Two untested explanations:

1. **Dialog layouts arrive in the login burst** (`<openDialog>`), so a session already logged in when the change rolled out would never receive a new panel's setup. A capture from a fresh login settles it.
2. **A version gate.** DR receives the client's own id line: for a Wrayth-style front end, Lich relays the client's login key and version line unchanged and substitutes its own string (`Frontend::CLIENT_STRING`, `/FE:WRAYTH /VERSION:1.0.1.28 /P:WIN_UNKNOWN /XML`, lich-5 `lib/common/frontend.rb:515`) only for its GSL and Frostbite paths and its `--without-frontend` mode (`lib/main/main.rb:702-790`). Lichborne sends `/FE:WRAYTH /VERSION:1.0.1.22` (`LichConnection.ts`, `ConnectionManager.ts` `CLIENT_ID`). If DR sends the panel only to newer clients, Lichborne wouldn't get it.

Tracked in BUGS.md, Pending Tester Follow-ups.

## Link menus — `_menu`, `<menu>` and the verb list (verified 2026-12-29)

From GemStone IV session logs, 2024-10 to 2026-12 (3,962 `<menu>` answers, 1,760 `<cmdlist>` lines, every one whole on its own line), and Wrayth's own handling. Used by DESIGN §58.

**The verb list.** At login: `<updateverbs default="GS4"/>`. The client answers `_menu update <timestamp>` (`0` for everything). The game sends `<cmdlist>` lines of up to 300 entries, then the new timestamp:

```
<cmdlist><cli coord="2524,1613" menu="look at @" command="look #" menu_cat="1"/>…</cmdlist>
<cmdlist>…</cmdlist><cmdtimestamp data='1750082847.1.1.1'/>
```

A full list was 997 entries in 4 lines. An up-to-date client gets `<cmdlist></cmdlist><cmdtimestamp data='…'/>`. GS3, GST and GSF each have their own timestamp, shared by every character on that game (up to nine characters reported the same one).

**A click.** `_menu #<exist> <digit>`, and one of:

```
<menu id="1" path=" in #51903260" cat_list="1 2 3 4 …"><mi coord="2524,1613"/><mi coord="2524,1735" noun="longsword"/></menu>
I could not find what you were referring to.<nomenu/>
```

- `id` is the digit sent. `<nomenu/>` carries none. Either is followed by a prompt. It answers during roundtime.
- `path` is where a container's item is; it goes after the id: `get #123 in #51903260`.
- An `<mi>` is a number to look up, or carries its own `text` and `cmd`; `menu_cat` on it overrides the list's.
- **Placeholders** (in `menu` and `command`): `#` is `#` + the clicked id + `path`; `@` the clicked noun; `%` the `<mi>`'s `noun`.
- **An `<mi>`'s `exist` is a place, never an id, and is ignored.** All 141 logged ones read ` in #<container>`. Twelve sat on a verb with `%` (`demeanor % @`). Wrayth puts `exist` there when present; a client that did so sent `demeanor  in #123072712 Ranger` and got "What were you referring to?", then `demeanor cold Ranger` (the noun) worked. No template in the list writes `#%`.
- `menu_cat` is `N` or `N_name` (`6_combat maneuvers`, `5_roleplay-swear`).
- A menu had 14 entries at the median, 104 at most.

**DragonRealms:** none of these tags in 11 captures from 2026-11 (over 230,000 `<a exist>` links). Whether it answers `_menu` is unknown.

## GemStone IV — shards, room titles and creature tags (verified 2026-11-03)

Checked against lich-5 main `804cadda` and its GS fixtures (`spec/fixtures/streams/gs_saga_hunt.xml`, `gs_saga_login.xml`). The captured-wire evidence (184 GS4 sessions) is in DESIGN §56.

**Shards, flags and ports.** Lich reads `--gemstone` or `--gs` as the GemStone flag (`lib/common/authentication/login_helpers.rb:42`) and resolves the instance code from the modifiers (`:427-447`): `--test` gives GST, `--platinum` GSX, `--shattered` GSF (standalone too), otherwise GS3. The force-mode ports (`lib/main/argv_options.rb` `handle_gemstone_connection` :341, `handle_shattered_connection` :367; all on `storm.gs4.game.play.net`):

| Code | Flags | Port |
|---|---|---|
| GS3 (Prime) | `--gemstone` | 10024 |
| GST (Test) | `--gemstone --test` | 10624 |
| GSX (Platinum) | `--gemstone --platinum` | 10124 (Lichborne's shard list omits it, DESIGN §56.7.3) |
| GSF (Shattered) | `--shattered` | 10324 |

Every GemStone shard needs an explicit flag: with no game flag at all (either game) Lich takes no force-mode connection (`argv_options.rb:323-327`).

**The room title comes from the inline roomName line, not the subtitle.** GS4's main `<streamWindow>` subtitle has no brackets: `subtitle=" - Shattered Nexus - 7199"`, or `" - Town Square, Central"` when the game shows no room numbers. Lich brackets the title itself and strips the number (`lib/gemstone/xml_delta.rb:12-21`). The bracketed title arrives on the room-name line, in DR's `[Title] (uid)` shape:

```
<style id="roomName" />[Sanctum of Scales, Columns] (4216015)
```

(`gs_saga_hunt.xml`, where the same room's subtitle reads `" - Sanctum of Scales, Columns - 4216015"`.) A number in the subtitle makes Lich turn `display_uid` on by itself (`xml_delta.rb:18-19` → `Lich.enable_display_uid_automatically`, `lib/lich.rb:908`). With it on, GS4's `modify_room_display` rewrites the room-name line to `] (uNNN)`, or `(unknown)` for no id (`lib/games.rb:1535-1550`). DR also sends this shape for room displays and Locates (the Locate section above), so on DR it can't be read as the player's own room.

**`<crtrStatus>` sits INSIDE `room objs`, before each creature's link,** and carries health:

```
<component id='room objs'>  You also see<crtrStatus exist="784142402" health="177" maxhealth="300" hostile="1" dead="1" prone="1"/><b> <pushBold/>a <a exist="784142402" noun="sentinel">lithe veiled sentinel</a><popBold/></b> …
```

(`gs_saga_hunt.xml`.) DR sends its tags after the component (see the DR `<crtrStatus>` section above). GS4 also sends a creature's tag on its own as a fight changes it, in the main-text "You also see" listing, and before a `room players` component (`xml_delta.rb:24-34`). Lich reads `health` / `maxhealth` as strict integers (`lib/common/creature/creature_base.rb:713-714`). Capture statistics (lone mid-fight tags, pets at `0/0`, health below 0 past death): DESIGN §56.5.

**Timed effects, experience and encumbrance** arrive as `<dialogData>` blocks. Lich tracks the game's effect dialogs as `PSM_3_DIALOG_IDS` (`Buffs`, `Active Spells`, `Debuffs`, `Cooldowns`; `lib/common/xmlparser.rb:397`) and folds them into `active_spells` (`:286`). The wire shapes (whole-list resend, `time` = time left, `expr` / `encum` attributes): DESIGN §56.1 and §56.4.

## 19. Detachable Client — the Attach Protocol

How a front-end connects to a Lich that is **already running and logged in**.
Verified against lich-5 source while merging PR #2 (attach mode, v0.19.4); see
DESIGN §48 for what Lichborne does with it.

### Starting an attachable Lich

`--headless PORT` is sugar that normalizes to
`--without-frontend --detachable-client=PORT`
([lib/main/arg_normalization.rb:16-18](file:///c:/temp/lich-dev/lich-5/lib/main/arg_normalization.rb#L16)).
`--headless auto` → `--detachable-client=0` (OS-assigned port);
`--headless HOST:PORT` is accepted. **Bare `--headless` with no port is
REJECTED** (line 21) — an unattached fully headless login has nowhere to go.

The hard constraint: **only an attachably-started Lich can be attached to.** A
normally-launched Lich accepts its single front-end and closes the listener (the
force-mode model in CLAUDE.md's Lich-launch section), so there is nothing
listening afterwards. This is not something a client can work around.

### The listener takes a BARE TCP connection — no auth, no handshake

`detachable_client_thread`
([lib/main/main.rb:836-878](file:///c:/temp/lich-dev/lich-5/lib/main/main.rb#L836))
loops on `server.accept`, and the entire path from accept to live client is:

```ruby
accepted_socket, = server.accept
client = SynchronizedSocket.new(accepted_socket, role: :detachable)
client.sync = true
detachable_client_register(client)
Thread.new(client) { |c| handle_detachable_client(c) }
```

There is **no authentication step, no login key, and no `FE:` capability line**
between accept and register. A client that sends anything on connect has it
dispatched to the game as a command — which is why Lichborne's `AttachConnection`
deliberately sends *nothing* on attach (verified by harness: zero unprompted
bytes). Multiple front-ends may attach at once, and a detachable client dropping
does **not** end the session.

Lich also writes a **session descriptor file** per character when detachable —
`Frontend.create_session_file(char_name, host, port)` (main.rb ~858). That is the
natural source for auto-discovering attach targets instead of typing host/port;
Lichborne does not read it yet (recorded as future work in DESIGN §48.7).

### On accept, Lich pushes a state resync — and its vitals shape is DR-specific

> **Superseded in current Lich (#1617, in 5.23.0; re-checked against main `804cadda`, 2026-11-03).** `detachable_client_send_init` (`lib/global_defs.rb:2162`) now waits for the game module's `DetachableClientInit.ready?` and sends its `init_string`, one per game. DragonRealms: `value` is the real percent and `text='health 87%'` (`lib/dragonrealms/detachable_client_init.rb:62-67`). GemStone IV: `value` is the percent (0 when max is 0) and `text='health <current>/<max>'` (`lib/gemstone/detachable_client_init.rb:62-67`). The `value='0'` shape described below only comes from older Lich (§17). The init is skipped for `--saga` as well as `--genie` (`lib/global_defs.rb:2208`).

`detachable_client_send_init`
([lib/global_defs.rb:2306](file:///c:/temp/lich-dev/lich-5/lib/global_defs.rb#L2306))
pushes vitals, prepared spell, indicators and the compass, then the live stream
follows. **Every `progressBar` in it hardcodes `value='0'`** and carries the real
numbers only in `text`:

```ruby
init_str = "<progressBar id='mana' value='0' text='mana #{XMLData.mana}/#{XMLData.max_mana}'/>"
```

**In DragonRealms that text is `health 100/`, not `health 100/100`.** Lich derives
both numbers by scanning DR's own bar text —
`@health, @max_health = attributes['text'].scan(/-?\d+/).collect { |n| n.to_i }`
([lib/common/xmlparser.rb:743](file:///c:/temp/lich-dev/lich-5/lib/common/xmlparser.rb#L743))
— and **DR sends a percentage** (`text='mana 86%'`, captured live), so the scan
finds ONE number, `max_health` stays nil, and it interpolates to the empty
string. GemStone sends `health 100/100`, so a `(\d+)/(\d+)` pair regex parses GS
and silently never matches DR. Consequence for any front-end: read the FIRST
number and treat a missing/zero max as 100 (DR's vitals *are* percentages).

A **`--genie`-flavoured** headless Lich sends no init at all (Lich skips it for
genie sessions) and suppresses stream tags, since genie is registered without the
`streams` capability. Plain `--headless` is the shape to recommend.

### A user-exit from an attached client kills the WHOLE session

`dispatch_detachable_client`
([lib/main/user_exit_dispatch.rb:52-62](file:///c:/temp/lich-dev/lich-5/lib/main/user_exit_dispatch.rb#L52))
tests the client string against `ShutdownIntent.user_exit_command?` and, on a
match, calls `run_orderly_user_shutdown(source: :detachable_frontend, …)`. So
`exit` typed at an attached front-end is a full orderly shutdown of the entire
Lich session, not a detach of that one client.

This dictates the disconnect semantics: **a front-end that wants "close my window,
leave the session running" must half-close the socket and never send QUIT.** The
distinction is invisible to the user unless the client explains it, which is why
it is called out in Lichborne's release notes and User Guide.

### DR clips the `room objs` component; `--stormfront` vs `--saga` (verified 2026-11-01)

From two Capture XML sessions (Sekmeht, Agan) and Lich 6868b5d2:

- In a crowded room DR sends a **clipped** `<component id='room objs'>` (it ended at the 30th item with "some junk and some other stuff."), while the main-text "You also see" line in the same burst is complete. `<crtrStatus>` tags cover every creature, including ones only the main-text line names. A front end that names creatures from the component alone leaves them unnamed.
- `--stormfront` sets `$frontend` (session-wide: mono, room-number display, subtitle edits). The rich-stream rewrites (`room_element`, `game_links`, `double_bold`) follow each CLIENT's `SET_FRONTEND_CAPS` declaration first ([client_capabilities.rb](file:///c:/temp/lich-dev/lich-5/lib/common/client_capabilities.rb)); the handshake string is the Saga one whatever the flag (`frontend.rb` `CLIENT_STRING`). The `saga` front-end definition ([frontend/saga.rb:12](file:///c:/temp/lich-dev/lich-5/lib/common/frontend/saga.rb#L12)) is Wrayth's set plus `sentinel` (a `\x1f` prefix on every line) and the three declarable capabilities, so `--saga` buys nothing a declaring client lacks.

### Lich's own log shows the handshake; DR sent no `<room>` block to either Empath (verified 2026-11-01)

- Lich writes `info:` lines to `{Lich}/temp/debug-<date>-<time>.log` for each session: `client string from front end: FE:WRAYTH /VERSION:1.0.1.22 /P:WIN_UNKNOWN /XML` (Lichborne's), `client string sent to game: /FE:WRAYTH /VERSION:1.0.1.28 /P:SAGA /XML (Lich's, in place of the front end's)` (`frontend.rb:631-674`, `log_client_string`), and `client declared capabilities [room_element game_links double_bold]` (`client_capabilities.rb`, `log`). Three lines answer "did Lich get our declaration and what did the game see" with no capture needed.
- With the declaration received, `rich_stream_rewrite` (`games.rb:1285`) never converts `<room>`; yet zero `<room>` elements reached Lichborne across two Empath sessions (~35 room views, including `look`), while `<a exist>` links (600+ per capture) and doubled bold did. The room views arrived as `roomName` style + `roomDesc` preset + a `<compass>` line. `xmlparser.rb:525-527` says only that "not every room arrives as one: a Saga session also gets some moves as the legacy room components". The cause is unexplained (a per-account game-side setting is a guess); the parser handles both shapes, so nothing breaks.
- An Empath's `touch` forges a link whose report is pushed to the `familiar` stream ("Elleara's injuries include…"), and DR sends the patient's wounds as a separate `dialogData id="injuries-<their id>"` inside an `openDialog` titled "<name>'s Injuries" (its images carry a `transfer <name> <part>` cmd). Your own dialog is the exact id `injuries`.

### The injuries dialog around a heal (verified 2026-11-01, Agan, 7 minutes at a vela'tohr plant)

- **The dialog is also re-sent about once a minute with nothing changed** (46 in 46 minutes on two characters, 2026-11-01, on the minute for each session). Those repeats are why a panel can catch up with no action from the player.
- **Each update lists all 15 parts, so replacing the map is correct.** 10 image dialogs arrived in the session; the parser's event matched the raw images in all 10.
- **The update lags the heal by up to about 10 seconds.** The game's text and the dialog are separate. Abdomen: healed text at 11:30:48.8, dialog without it at 11:30:53.9. Right arm: text at 11:31:33.2, the dialog in that same burst still listed it, cleared at 11:31:43.3. Left leg: 11:32:18.3 to 11:32:23.4. The right eye went the other way: the dialog cleared it 127 ms BEFORE the text.
- **The dialog is also re-sent with nothing changed:** identical copies at 11:29:22 and 11:30:23, and all-healthy copies at 11:33:03, 11:33:13, 11:34:13 and 11:35:13. What drives that beat wasn't established (the plant's effect ended at 11:33:48, and the last two came after it).
- **`health` can list scars the dialog leaves out.** `health` at 11:32:08 listed "nearly invisible scars along the right arm" and at 11:32:59 "tiny scars across the left leg", while the dialogs either side marked those parts healthy (name = the part's id). No `Scar<n>` image appeared in this session, so a scar display can't be built from this dialog alone. Whether `Scar<n>` is sent for heavier scars wasn't tested.
- **Minor wounds read `Injury1` whatever `health` calls them:** "minor abrasions" and "tiny scratches" both.

### What the injuries dialog can and can't say (checked 2026-12-06, for the Injuries Doll)

- **Its 15 parts:** head, neck, rightEye, leftEye, chest, abdomen, back, rightArm, leftArm, rightHand, leftHand, rightLeg, leftLeg, **rightFoot**, nsys. Counted across all six raw captures (416 dialogs).
- **DragonRealms has no feet (Sekmeht, 2026-12-06).** There is no `leftFoot`, `rightFoot` was never wounded in any capture, and DR's wound tables (Elanthipedia "Damage", and Lich's `BLEEDER_LINE_REGEX`, `commons/common-healing-data.rb:110`) have no foot. Lich's own `@injuries` map (`xmlparser.rb:248`) carries `leftFoot` and `rightFoot`, probably for GemStone.
- **The tail is reported in the `rightFoot` slot (inferred, 2026-12-06).** Sekmeht: a tail wound is rare but real, and the game does report it. A Rakash (Squabbles' capture, own `info` sheet "Race: Rakash", 29 dialogs) gets exactly the same 15 slots as tailless characters, with no `tail` image, so a tail wound can only arrive in one of them, and `rightFoot` is the one DR never otherwise uses. Not yet seen: no capture holds a tail wound. A capture of a tailed character with a wounded tail settles it (expect `<image id="rightFoot" name="Injury<n>">`). GemStone's `rightFoot` is a real foot.
- **The game's own list of wound locations** is in a fully scarred character's description (Squabbles' capture, 08:36:42, looking at Haelstor): head, neck, right arm, left arm, right leg, left leg, **right hand, left hand**, chest, abdomen, back, right eye, left eye, skin. That is the dialog's parts minus `rightFoot` and `nsys`, plus skin, which the dialog doesn't carry. Tailed races add a tail (the `rightFoot` slot, above).
- **Elanthipedia's [Damage](https://elanthipedia.play.net/Damage) article agrees** (read 2026-12-06; last edited June 2023). Its wound tables cover head, eye, neck, chest, abdomen, back, a limb template "[left/right] [hand/arm/leg/tail]", and skin/nerve. No foot anywhere; tail is the only race-specific location. Other facts there: every wound and scar has **13 severity levels** (Empaths see all 13; HEALTH shows 8 to everyone else); a 13/13 wound to head, neck, back, abdomen or chest is instant death (the "vital" parts); bleeding has 22 levels from "Tended" to "Death Awaits"; a lodged item has 5. How the dialog's three `Injury<n>` ranks map onto the 13 levels is not stated anywhere read so far.
- **Hands are real wound locations.** Agan's capture has `rightHand=Injury1` beside `rightArm=Injury1` from 00:18 to 11:31, and at 11:31:33 the hand healed while the arm was still wounded, so the hand isn't a copy of the arm. Another look (08:23:38) shows "some faint scars along the right hand" on its own.
- **Confirmed twice more the same morning (Squabbles, an empath, `Squabbles@DR_2026-12-10_09-43-32.xml`).** After she took Sekmeht's inside head and hand wounds by transfer (09:44:25–:31), her own PERCEIVE HEALTH SELF (09:44:46) and HEALTH (09:48:37) listed inside wounds on the head and both hands, and that HEALTH's table had `inside head very bad`, `inside r. hand light`, `inside l. hand light`. All 13 window updates from 09:43:41 to 09:50:11 had every part healthy and no `tend` marker, so **the window shows neither an inside wound nor inside bleeding on a part with no outside wound.** (The marker on inside bleeding, below, was on a chest that also showed an outside wound.)
- **PERCEIVE HEALTH SELF (empaths only).** Starts on main with `You close your eyes, centering your thoughts on your own life essence and drawing out the truth of your own injuries.`, then on the `familiar` stream (`<pushStream id="familiar" /><pushStream id="familiar" ifClosedStyle="watching"/>`, pushed twice): `Your injuries include...`, then per part `Wounds to the RIGHT HAND:` and indented lines `Fresh Internal:  <HEALTH's wording> -- <level>` (`Fresh|Scars` × `External|Internal`), or `...no injuries to speak of.`; then `You have normal vitality.` and an energy line; `Roundtime: 5 sec.` and the prompt back on main. The level is the game's 13-step word (insignificant … very devastating, useless); Lich reads it with `PERCEIVE_HEALTH_SEVERITY_REGEX` (`common-healing-data.rb:96`) and `WOUND_SEVERITY` (:70), in `parse_perceived_health_lines` (`common-healing.rb:198`), and its HEALTH table's section comments group the 13 into HEALTH's 8 (1, 2, 3–4, 5–6, 7–8, 9–10, 11–12, 13). Seen: `major swelling and bruising around the head -- severe` (HEALTH level 6) and `a severely swollen and deeply bruised right hand with odd protrusions under the skin -- very severe` (6). No bleeding table. A TOUCH of someone else prints the same list under `Sekmeht's injuries include...` after `… draw out the truth behind Sekmeht's injuries.`, and opens a numbered dialog (`openDialog id="injuries-10155641"`, its `<dialogData id="injuries">` layout has no `<image>`, its health bar is `health2` in `injuries-10155641`), so neither reaches your own parts.
- **A HEALTH wording missing from Lich's table and Elanthipedia: `a badly bruised and swollen head`** (Squabbles' HEALTH, 2026-12-10, 09:55:07 and 09:56:39–09:57:49). Her PERCEIVE HEALTH SELF at 09:54:50 and 09:56:24 gave the same words as `Fresh Internal:  a badly bruised and swollen head -- damaging` (13-level 7, HEALTH 5), and no Regenerate pulse touched the head between the paired readings. Elanthipedia's head table has `major swelling and bruising around the head` at Damaging/Very damaging instead, so the game has (at least) two wordings at that level, or the page is out of date. The same PERCEIVE at 09:44:46 called `major swelling and bruising around the head` "severe" (13-level 9, HEALTH 6), one level above where Lich's HEALTH table puts it (5), so a wording can span more than one of the 13 levels; HEALTH's 8 levels are coarse.
- **An empath's TOUCH shows the exact 13-step level of every wound, so it checks HEALTH's wording table** (Squabbles touching Sekmeht after a box trap, 10:33:58 and 10:34:17, `Squabbles@DR_2026-12-10_10-29-18.xml`, 12 inside wounds; compared by `tmp-injury-doll/levels.ts` with Lich's table, which Lichborne mirrors). Most agree once the 13 are grouped into 8: `a bruised head -- minor`, `minor swelling and bruising around the <part> -- minor` and `-- more than minor` (both HEALTH 3), `a severely swollen and bruised <eye> -- harmful` (4), `severely swollen and bruised chest area -- damaging` (5). **Some wordings cover two neighbouring levels:** `a severely swollen and deeply bruised <limb>` was `harmful` and (earlier) `very harmful` (both 4), and Lich's table also has it at 5 (Elanthipedia lists it at Harmful and Damaging); `severely swollen and bruised abdomen` was `harmful` (4) where the table says 5. Lich runs every rule and Lichborne keeps the highest, so such a wound can read one HEALTH level high; HEALTH's words can't do better. **The head's inside ladder is one step above Elanthipedia's:** `a badly bruised and swollen head -- damaging`, `major swelling and bruising around the head -- severe` (Lich and the wiki say 5; the game said 9 = HEALTH 6), `a ghastly bloated head with bleeding from the ears -- devastating`. Lichborne adds the level-6 reading beside Lich's 5 (marked in healthExtract.ts). `minor internal scarring -- insignificant` is PERCEIVE's own wording for an inside scar.
- **Regenerate doesn't stop inside bleeding quickly.** Squabbles' HEALTH went `inside head very bad`, `inside r. hand light`, `inside l. hand light` (09:48:37) → `inside head light`, both hands `slight` (09:55:07) → head `light` alone (09:56:39 to 09:57:49), with the Bleeding flag on throughout, while every pulse said only `… wounds … feel better` / `… scars … feel better`.
- **"… are fully healed." ends it, and the Bleeding flag goes off before HEALTH knows** (Squabbles, after recasting Regenerate stronger, 2026-12-10, `Squabbles@DR_2026-12-10_09-56-07.xml`). Cast at 09:59:14 (`As you begin to cast the spell, you feel the weight of your empathic shock dampening your efforts.`); HEALTH at 09:59:16.252 still listed `inside head light`; the first pulse at 09:59:16.932 came with `<indicator id='IconBLEEDING' visible='n'/>` and `The internal wounds to your head, right hand and left hand feel better.`; at 09:59:46 `The internal wounds to your right hand, head and left hand are fully healed.` and `The internal scars to your head, right hand and left hand are fully healed.`, and at 10:00:01 the scars line again. Her PERCEIVE at 10:00:07: `...no injuries to speak of.` So the flag is the first and only word that inside bleeding stopped, and "fully healed" is definite for the parts it names. Lich reads neither line. Only `internal` has been seen; whether other heals (an empath's HEAL, a healer NPC) print the same line isn't known.
- **Regenerate's pulse names what it healed, not how far** (Squabbles, 09:48:37 onward, every 15 s): `You feel a surge of life energy as your regeneration pulses, …` then `The internal wounds to your left hand and right hand feel better.` and/or `The internal scars to your right hand and left hand feel better.` No level, and the window doesn't change (they were inside). A pulse that heals a part completely hasn't been captured yet; for a TOUCHed patient the empath sees `You sense that Sekmeht's internal head wounds are fully healed.`
- **An empath TAKING wounds prints a different healed line on the patient** (Squabbles taking all of Sekmeht's, 2026-12-10, `Sekmeht@DR_2026-12-10_10-29-18.xml` and `Squabbles@DR_2026-12-10_10-29-18.xml`). Squabbles: `You touch Sekmeht.` / `You feel the transfer beginning as a cold stillness settles in the center of your being and you steel yourself for the impending explosion of pain.` at 10:37:14; 13 s later, `You sense that Sekmeht's internal head, neck, right arm, left arm, right leg, left leg, right hand, left hand, chest, abdomen, right eye and left eye wounds are fully healed.` and the same for scars. Sekmeht at that moment: `Your internal head, neck, … and left eye wounds feel fully healed.` then `… scars feel fully healed.`, parts BEFORE the noun and "feel" instead of "are", with `IconBLEEDING` off in the same line. Squabbles' `IconBLEEDING` came on in the same second, yet every injuries dialog she got afterwards (seven, 10:37:31–10:40:27) had all 15 parts healthy: the window again shows none of the inside wounds she now carries.
- **What the empath ends up carrying** (Squabbles' `perc health self` at 11:07:57, `Squabbles@DR_2026-12-10_11-07-53.xml`, against her TOUCH of Sekmeht at 10:37:08, compared by eye; seen once). **Every one of the 12 wounds arrived exactly one step lighter on the 13-step scale**: head minor → negligible, neck more than minor → minor, right arm minor → negligible, left arm more than minor → minor, right leg harmful → more than minor, left leg minor → negligible, right hand harmful → more than minor, left hand minor → negligible, chest damaging → harmful, abdomen harmful → more than minor, both eyes harmful → more than minor. It isn't always one step: the second take (13:57, `Squabbles@DR_2026-12-10_13-57-03.xml`, TOUCH at 13:57:33 against her PERCEIVE at 13:57:51) moved ten parts down one step and two at the SAME level (head more than minor, right leg minor). What decides it (Empathy skill, hers 756; the wound; chance) isn't known. **She also gained an INSIDE SCAR on every part** (`Scars Internal:  an occasional twitching in the right arm -- minor`, `a constant twitching in the chest area -- very harmful`, `an occasional twitch on the forehead -- minor`, `minor internal scarring -- negligible`), though her TOUCH of Sekmeht listed only `Fresh Internal` lines and her own PERCEIVE at 10:00:07 said `...no injuries to speak of.`; Sekmeht's `… scars feel fully healed.` says he had them, so a TOUCH seems not to list a patient's scars (inferred). Twitching here is a per-part inside scar (Lich's table agrees: `occasional twitch\w* (?:on|in) the <part>`, scar: true, `common-healing-data.rb:129-156`), unlike HEALTH's partless `some minor twitching`, which Lich files as skin. The prompt read `!>`: she was bleeding inside from them. The injury window at 11:08:12 had all 15 parts healthy (the fifth capture showing that).
- **Two inside wordings Lich's table doesn't have**, both from that PERCEIVE: `slightly tender -- negligible` (a fresh inside wound, on head, right arm, left leg and left hand) and `minor internal scarring -- negligible` (left hand scar; at `-- insignificant` on 2026-12-10 09:59 too). In a PERCEIVE the level word gives the level, so Lichborne reads them; in HEALTH the part has to be in the wording and neither form has one, so HEALTH's version of these is still unknown. A `health` while carrying them would settle it.
- **One wording, two levels**: `severely swollen and bruised chest area` was `-- damaging` (7) on Sekmeht's TOUCH and `-- harmful` (5) on Squabbles' PERCEIVE. Lich's table gives 5; on the 8-step scale that's 5 or 4, the known two-level-wording gap.
- **HEALTH leaves out negligible inside wounds** (Squabbles, 2026-12-10, `Squabbles@DR_2026-12-10_11-07-53.xml`). Her PERCEIVE at 11:07:57 listed `slightly tender -- negligible` on the head, right arm, left leg and left hand and `minor internal scarring -- negligible` on the left hand; her HEALTH at 11:14:36 (and 11:15:19) listed every other wound and scar from that PERCEIVE and none of those five, plus `inside chest light` in the bleeding table. So those two wordings have no HEALTH form at all, and a HEALTH after a PERCEIVE drops those parts (Lichborne follows the newer reply).
- **Regenerate doesn't always say a wound is fully healed** (Squabbles, 13:44:55 to 13:45:39, `Squabbles@DR_2026-12-10_13-44-45.xml`; once). Pulses 15 s apart: wounds `feel better` on 12 parts, then 8, then 4, then no wounds line at all; scars `feel better` on 12, 12, then 7 plus `The internal scars to your left hand, right arm, left leg, left arm and head are fully healed.`, then `The internal scars to your abdomen, right leg, right eye, left eye, chest, neck and right hand are fully healed.` No `wounds … fully healed` line came, unlike the 09:59 Regenerate. Each wounds list was a subset of the one before, and the parts dropped out lightest first (the four negligible ones, then minor and more than minor, the harmful chest last), and her HEALTH at 13:47:14 listed no wounds at all. **But dropping out of the list is not proof**: the weaker cast at 09:48 (under empathic shock) named only one or two of her three wounded parts per pulse, taking turns, and skipped the still-wounded head for five pulses in a row (09:50:07 to 09:51:07; HEALTH at 09:56 still listed it). What did hold in every capture: **a part's inside scars finished (`… scars to your … are fully healed.`) in the same pulse as its inside wound or after it**, never while the wound was still there (09:59:46 both together; 13:45:25 and 13:45:39 the scars after the wounds had dropped out). **Takes move scars too, and a fresh wound has none yet** (Squabbles' per-part takes from Sekmeht after a concussion trap, 14:26–14:28, `Squabbles@DR_2026-12-10_14-08-13.xml`): the TOUCH right after the blast (14:26:28) listed only `Fresh Internal` (head devastating, both hands useless); after several takes the TOUCH at 14:27:41 listed lighter wounds plus `Scars Internal` on all three (`an occasional twitch on the forehead -- minor`, `an occasional twitching in the right hand -- more than minor`, the same for the left), and the empath sensed `You sense that Sekmeht's internal head scars are better.` as well as wounds. Her own HEALTH (14:26:59) carried the taken ones: `an occasional twitch on the forehead, a severely swollen and deeply bruised right hand, a constant twitching in the left hand` (two inside scars, one inside wound). The injury window never showed any of it. Earlier the same minute her HEALTH had read `a confused look with sporadic twitching of the forehead` (Lich: inside scar, level 7) after the trap itself. Lichborne reads an internal scars line as ending that part's inside wound too (Sekmeht's call; confirmed in the app on the third run, 13:58, `Squabbles@DR_2026-12-10_13-57-03.xml`: the 13:58:54 pulse printed only `The internal scars to your left eye, neck, left leg, head, right eye, left hand, right arm, left arm, abdomen and chest are fully healed.`, no wounds line, four of those parts having been `feel better` wounds one pulse earlier, and the doll emptied and agreed with what Sekmeht saw), and a pulse that names no inside wound while the last reply still has one as a reason to check (HEALTH), never to clear.
- **A box trap's blast hits everyone in the room, and a TAKE can go part by part** (Sekmeht and Squabbles, 13:59–14:04, `…_13-57-03.xml`). Sekmeht's coffer at 13:59:45: on him `You get a feeling that something isn't right.  Before you have time to think what it might be you find...`, on Squabbles in the same room `Sekmeht gets a perplexed look on his face for a moment but before you have time to consider what it might mean you find...`, and both then got `The ground under you seems to grow distant and a brief, yet loud ringing in your ears … the darkness consumes you entirely.` with Bleeding, Stunned and Prone on (Sekmeht 92%, a ghastly bloated head and both hands shattered and useless; Squabbles 96%, a head wound Regenerate healed 9 s later). Despite "darkness", neither prompt carried `U` (`!SP>`). `The ringing in your ears continues.` repeats while the concussion lasts, then `The ringing in your ears subsides.` A per-part TAKE (`take sek int head`) prints on the empath `You sense that Sekmeht's internal right hand wounds are better.` then `… are fully healed.`, and on the patient `Your internal right hand wounds feel better.` then `Your internal right hand wounds feel fully healed.`; `You are already have an active transfer with Sekmeht for that body part.` (sic) refuses a second take on a part in progress. The doll's ⚙ "Read HEALTH when hurt inside" fired on both (13:59:47.514 for Sekmeht, 14:02:20.237 for Squabbles, ~1.5 s after Bleeding came on); neither appears in the session log, while the HEALTHs the player typed do (with `[cmd] >health`).
- **Regenerate on the skin and nerves, and the window's nerve slot tracking it** (Squabbles, 14:34–14:36, `Squabbles@DR_2026-12-10_14-08-13.xml`, after taking Sekmeht's lightning-trap wounds). Two takes: the first (14:35:05) left Sekmeht's skin only `better`, the second (14:35:18) `You sense that Sekmeht's external skin wounds are fully healed.` and `… internal head and skin wounds are fully healed.`. Squabbles' HEALTH between them (14:35:07): `a badly bruised and swollen head, a confused look with sporadic twitching of the forehead, some tiny scratches to the neck, an occasional twitching in the neck, some tiny scratches to the left leg, some tiny scars across the left leg, a partially paralyzed right hand, a partially paralyzed left hand, some tiny scratches to the chest, an occasional twitching in the chest area, some tiny scratches to the abdomen, an occasional twitching in the abdomen, difficulty controlling actions compounded by a body rash, numbness in your arms and legs.`, bleeding `inside head light`; every wording is in the table (`tmp-injury-doll/wording.ts`). **The window's `nsys` followed the nerve wound the whole way:** `Nsys2` (14:35:12, HEALTH's `difficulty controlling actions`, level 5, is rank 2), `Nsys3` after the second take (14:35:22), then `Nsys2`, `Nsys2`, `Nsys1` (14:36:03) and healthy (14:36:23), each 4–10 s after a pulse that said `The internal wounds to your … skin … feel better.` So when the slot shows a rank it is the live one; when HEALTH reports nerves and the slot is healthy (Agan, 2026-12-08, above) only HEALTH knows. **Regenerate never printed a wounds line for an OUTSIDE wound:** the outside wounds on the head, neck, chest, abdomen, left leg and skin went `feel better` and then out of the list (the window cleared the body parts at 14:35:22 and 14:35:33), and only their scars got a line: `The external scars to your neck, abdomen, left leg and head are fully healed.` (14:35:44), `… chest …` (14:35:59), `The external scars to your skin are fully healed.` (14:36:29, with `The internal scars to your skin and head are fully healed.`). In all six outside scars lines in the captures, the part's outside wound was already gone, the same order as the inside ones above, so Lichborne applies a scars line of either side as ending that side's wound too. The twitching (inside scars on the neck, chest and abdomen) ended with `The internal scars to your left leg, neck and chest are fully healed.` (14:35:44) and `… abdomen …` (14:35:59); the paralyzed hands (inside scars) with `The internal scars to your left hand and right hand are fully healed.` (14:36:14). The Bleeding flag went off at 14:35:59, the head's last inside wound pulse was 14:36:14, and the last line came at 14:36:29.
- **Nerve twitching levels, from the game's own PERCEIVE** (bug check, 2026-12-11, every capture in `Logs/raw`). Lich lists the twitch wordings on several levels of its table. Paired with an empath's PERCEIVE of the same part, the game rates "an occasional twitching/twitch" **minor (3)** and "a constant twitching" **harmful (4)** in 15 of 18 pairings, so Lichborne reads them at 3 and 4, not the higher of Lich's levels. **Two Lich rows can never match:** `a severely swollen bruised and crossed` and `a bruised swollen and slashed` are written without the comma the game prints ("a severely swollen, bruised and crossed …"), so Lich itself never reads them; Lichborne's copies take an optional comma. And Lich's level-6 `numbness` row also matches "slight numbness", a lower wording; Lichborne's refuses it (`healthExtract.ts`).
- **LINK UNITY, and a full Regenerate run, against the injuries dialog** (Squabbles and Sekmeht, 13:50–13:54, `…_13-44-45.xml` / `…_13-44-48.xml`). Squabbles' TOUCH at 13:51:26 listed 12 `Fresh Internal` wounds on Sekmeht (right eye minor; head, neck, right hand more than minor; right arm, left leg, abdomen, left eye harmful; right leg, chest very harmful; left arm, left hand damaging) at 55% vitality, while Sekmeht's own `injuries` dialog (13:50:56, 13:51:36) and the patient window the TOUCH opened (`injuries-10155641`) all showed 15 healthy parts. `link` at 13:51:32: `Stretching your senses along the link with Sekmeht, …` / `Your nerves sing with pain as you draw Sekmeht's wounds from his body into your own.`; Squabbles' `IconBLEEDING` on and Sekmeht's off in the same moment, his health 55% → 66%. Every one of Squabbles' dialogs afterwards (six, to 13:53:40) showed 15 healthy parts. Her Regenerate healed all twelve in 45 s, lightest first: the minor right eye's wound `fully healed` at the first pulse (13:51:39); the three more-than-minor parts dropped out of the `feel better` list at 13:52:09 with no healed line; at 13:52:24 `wounds … fully healed` named only the right leg, left hand and left arm, while `scars … fully healed` named eleven parts, five of which (chest, abdomen, left eye, left leg, right arm) never got a wounds line at all. **Across every capture on disk (184 injuries updates, 11 files), not one shows a wounded part**: all of them are inside damage. The dialog's wound ranks come from outside wounds (Agan's 2026-12-08 combat capture, since deleted, had `Injury1` parts with `tend my …`).
- **The window doesn't show INSIDE wounds (first seen in Sekmeht's capture 2026-12-10, `Sekmeht@DR_2026-12-10_09-28-45.xml`).** A box trap (09:29:23: `… slide the tiny tube out of it and toss it aside.  Hrrrm, on second thought perhaps that wasn't a good idea.`, then `The ringing in your ears continues.` every 10 s) took health from 100 to 92 and then down a few points every 30 s. The LOOK at 09:30:35 said `You have a ghastly bloated head with bleeding from the ears, a severely swollen and shattered right hand which appears completely useless, a severely swollen and shattered left hand which appears completely useless.` and `You are bleeding with widespread discoloration in the right hand, with widespread discoloration in the left hand and with widespread discoloration in the head.` In Lich's table (`common-healing-data.rb`) those are INSIDE wounds, at levels 7, 8 and 8, and the bleeding is inside bleeding. Yet all six body-part updates from 09:29:00 to 09:33:30, one a minute while alive, had all 15 parts healthy, with no `tend` marker. `IconBLEEDING` came on (and stayed on); `IconSTUNNED` came on and went off. Every earlier capture had inside wounds only together with an outside wound on the same part (`severely swollen and bruised abdomen compounded by deep cuts across the abdomen`, Agan 2026-12-08), so they couldn't tell the two apart. So the window ranks outside wounds only, and inside wounds are in HEALTH, LOOK and an empath's PERCEIVE alone (confirmed by Squabbles' capture, above). **LOOK's bleeding sentence** (`You are bleeding with widespread discoloration in …` inside; `You are bleeding slightly from the left leg, very badly from …` outside, 2026-12-07) names each part and a rate word; Lich doesn't parse it (it has no table for it), and neither does Lichborne yet.
- **`Injury1`, `Injury2` and `Injury3` all appear.** Until 2026-12-07 only `Injury1` had been captured; Agan's back went `Injury1` → `Injury2` → `Injury3` on 2026-12-07, and on 2026-12-08 `abdomen=Injury2` and `chest=Injury3` arrived from hammer hits. `Scar<n>` and `Nsys<n>` come from Lich's parser (`xmlparser.rb:1126-1194`), not from a capture.
- **It says WHERE you bleed untended, nothing more (corrected 2026-12-08).** A part bleeding and not tended carries `cmd="tend my <part>" tooltip="tend my <part>"` on its `<image>`; see "The injuries dialog's bleeding marker" below. The rate, bandaged ("tended") wounds, lodged items, internal vs external, the 13-step severity and skin are only in the `health` text (the tail's three ranks are in the dialog, above; its finer wording is in `health` too). Lich parses all of it in `lib/dragonrealms/commons/common-healing.rb` (`parse_health_lines`, `parse_wounds`, `parse_bleeders`, `parse_lodged_items`) with its tables in `common-healing-data.rb` (`BLEED_RATE_TO_SEVERITY`, 22 bleed rates plus their tended forms; `WOUND_SEVERITY`, 13 steps; `WOUND_SEVERITY_REGEX_MAP`, the per-part wording). A `health` reply STARTS at `Your body feels…` and runs to the prompt (Lich: `DRC.capture_to_prompt('health', /^Your body feels\b/)`, `common-healing.rb:30`; corrected 2026-12-07, this line said "ends"). The six captures hold `health` replies, but none while bleeding (that changed 2026-12-07; see the HEALTH reply section).

### The HEALTH reply (checked 2026-12-07, Agan's capture and Lich e1682aff)

- **Framing, as captured** (Agan, 08:54:21, four replies in the session): `<output class="mono"/>`, then `Your body feels at full strength.`, `Your spirit feels full of life.`, the wound line(s), `You have no significant injuries. ` (trailing space), a blank line, `<output class=""/>`, then the prompt. A reply can carry a wound line AND "no significant injuries" (minor abrasions plus invisible scars, here).
- **Lich trims every line at both ends before parsing** (`DRC.strip_xml`, `common.rb:113`: strip tags, decode `&gt;`/`&lt;`, `.strip`). Its spec writes the Bleeding table unindented (`Bleeding`, `Area       Rate`, a dashed rule, then `tail       slight`, `inside r. leg       slight`). **The real table is right-aligned with leading spaces** (captured 2026-12-07, Agan on DR Test, twice): `            back       very bad`, `     inside back       very bad`, `       right leg       severe`, `   inside r. leg       severe`; the header row is padded with trailing spaces too. After trimming it reads exactly as Lich's spec, and a right side can appear as `r.` in the inside row while the outside row says `right leg`.
- **`compounded by` joins two wounds on one part** inside one comma piece (2026-12-07): `a severely swollen and deeply bruised back with odd protrusions under the skin compounded by gaping holes in the back`, `a bruised head compounded by cuts and bruises about the head`, `a severely swollen and shattered right leg which appears completely useless compounded by an ugly stump for a right leg`. Lich's `parse_wounds` runs every rule on every piece with no break, so both halves are found; a parser that stops at the first match would lose one.
- **Rates:** 22, plus a `(tended)` form of each that Lich counts one severity higher (`BLEED_RATE_TO_SEVERITY`, `common-healing-data.rb`). `tended`, `clotted` and `clotted(tended)` are not bleeding; `slight(tended)` and worse still are. Bleeder sides are abbreviated `l.`/`r.`; `inside` marks internal bleeding.
- **Useless (severity 8)** wording includes `an ugly stump for a <part>`, `a completely useless <part> with nearly all flesh and bone torn away`, `a severely swollen and shattered neck which appears useless to hold up the head`, and the scar forms `an ugly flesh stump for a <part>` / `… with little left to support the head` (`WOUND_SEVERITY_REGEX_MAP`).
- **Acid and fire: no wording found.** Elanthipedia's Damage article (edited June 2023) says acid "pulse[s] damage both to vitality and the location it coats" with no cure, and fire is put out by falling and rolling, but gives no game text. Nothing in Lich, the sibling clients or our captures names either as a status; the only "Acid …" / "Flames engulf …" patterns in lich-5 are GemStone critical-hit messages. A capture of HEALTH (and the start and end messages) while coated in acid or on fire is needed before anything reads them.

### Death, HEALME and the injuries dialog (verified 2026-12-07, Agan on DR Test, killed by Sekmeht)

- **The body-part injuries dialog stops at death and did not come back.** The back went `Injury1` → `Injury2` → `Injury3` over three hits (13:37:10, :20, :29), each update 3–6 s after its hit. The killing blow (13:37:39) brought only the health-bar half (`<dialogData id="injuries">` with `<skin>` + `<progressBar id="health2">`, no `<image>`) with `IconDEAD` on and `IconBLEEDING` off. After that, for the rest of the capture (about 10 minutes): no `<image>` dialog at all, through a HEALME, a hit that "bloodies your lip" (13:42:04), and hits that left HEALTH listing a head wound and a stump right leg (13:47:24). Only the health-bar half kept coming (80%, 91%, 100%, 63%, 31%).
- **Seen again in a second session (14:00–14:08, fresh captures of Agan and Sekmeht).** After Lichborne was restarted (a logout and login), Agan's body parts flowed again: left arm light → moderate → severe with the hand (14:00:07–14:00:26), a HEALME while ALIVE followed 2 s later by an all-healthy parts update (14:00:57), then the head light → severe (14:01:17–14:01:37). Agan died at 14:01:48: no parts update after that through 14:08, three more HEALMEs and a second death. Sekmeht, alive throughout, got his parts update every minute on the minute (14:00:24, 14:01:23, …). No `openDialog`/`closeDialog` or other dialog tag appears in either capture, so nothing on the wire announces the stop.
- **A relog brings them back (seen a second time, 14:20, blademasters).** After another Lichborne restart (14:20:45), Agan's parts updates came at once with the first hits: right arm (14:20:52), then right hand, chest and back (14:21:02), then the left leg severe when a rapier "tears the left leg from the socket" (14:21:12); he died at 14:21:14 and none came after.
- **LOOK has its own wording at the lowest level only.** Agan's LOOK while dead (14:22:39) said `faint scuffing to the right arm`, which no Lich rule matches. Elanthipedia's Damage page marks `faint scuffing to the …` and `some faint scars along the …` as the LOOK form of "insignificant" (HEALTH: `minor abrasions to the …` / `a few nearly invisible scars along the …`); every higher level is worded the same for both. Other parts of that LOOK: `minor swelling and bruising in the chest area compounded by cuts and bruises about the chest area`, the left leg `shattered … completely useless compounded by an ugly stump`, and the back destroyed (the killing blow, never in the dialog).
- **LOOK also prints a bleeding sentence:** `You are bleeding with widespread discoloration and rigidity in the left leg and severely from the left leg.` Not in Lich or Elanthipedia (checked Damage, Health_command, Death, Perceive_health); "widespread discoloration and rigidity" is unexplained (the nearest wiki entry is gangrene, which shows in HEALTH and LOOK "as an infection"). Not read by Lichborne.
- **A whole body destroyed at once (a rogue moongate, Agan on Test, 2026-12-07).** `A wave of wild teleportational energy erupts from the screaming gate …` then death and `just disintegrated!`. The LOOK after it starts `You have no head at the moment.` and gives every part a level-8 "X compounded by Y" pair. Two of its wordings differ from Lich's healing table, so Lich (and Lichborne until this capture) missed them: `a completely destroyed chest area with nearly all flesh and bone torn away revealing a gaping hole` (Lich's row has `destroyed <part> with`, no "area"), and `a severely bloated and discolored abdomen appears oddly rearranged` (Lich's row has `which appears`). Whether HEALTH words them the same way is not known; both forms are now accepted. The bleeding sentence uses rate ADVERBS: `heavily from the left eye`, `severely from the right leg`, `very badly from the left hand`, `slightly from the ulcerated skin`, which look like adverb forms of HEALTH's bleeding-table rates (heavy, severe, very bad, slight). That pairing is an inference, not checked against a HEALTH reply for the same wounds. The `injuries` dialog after it carried only the health bar (0%), as after any death.
- **HEALTH is refused while dead:** `You are a ghost!  You must wait until someone resurrects you, or you decay.  Either way, it won't be long now! (HELP for more details).`
- **LOOK at yourself by NAME while dead shows yourself, wounds included, in HEALTH's words.** `l agan` printed `You are Agan Aldaran of Elanthia, a Human.`, eyes, hair, `You are archaic.`, beard, `You appear to be dead!  Other than that...`, then `You have a severely swollen back with a shattered spinal cord compounded by a completely destroyed back with nearly all flesh and bone torn away revealing a gaping hole.`, then what you wear. No bleeding table. That wound line is worse than the last dialog (`Injury3`), which never reported the killing blow. It needs the name: in the same session (15:04, the session log has the full commands; the XML capture stamps only the first word) a bare `look` showed the room, and `look self` answered `I could not find what you were referring to.`
- **HEALME:** `You are healthy now!  GET UP!` with `IconBLEEDING` and (when dead) `IconDEAD` turned off, every vital to 100, and only the health-bar half of the injuries dialog; no body parts. It works alive too (13:47:57). `You can now use HEALME again.` arrived 4 s after the first one. HEALTH right after it: `You have no significant injuries.`
- **The capture is named `Agan@DR`** although Agan was on Test: a test shard shares its Prime's profile key (DESIGN §56.7.3).

### Tending, bandages and infection (verified 2026-12-08, Agan tended by Sekmeht and by himself)

Captures `Agan@DR_2026-12-08.xml` and `Sekmeht@DR_2026-12-08.xml` (08:31–08:41), plus Binu tending a dead Agan in the 2026-12-07 session log (22:05).

- **Tending changes the injuries dialog only by dropping the part's bleeding marker** (next section), at its next re-send. The bandage itself shows only in HEALTH, in the Bleeding table's `(tended)` rate. (Corrected 2026-12-08: this said the dialog never changes.)
- **Tending YOUR wounds, as you see it:**
  - by yourself, outside: `You work carefully at tending your wounded chest.`, then `Doing your best, you are able to stop the bleeding.` (in combat `Your task is made more difficult by being in combat.` comes first);
  - by yourself, inside: `You work carefully at binding your wounded chest, attempting to halt the spread of the bruising and discoloration.`, then `Doing your best, your bindings are able to stop the bruising.`;
  - by someone else, outside: `Sekmeht works carefully at tending your wounded head.` (Binu: `… tending your wounded right eye.`);
  - by someone else, inside: `Sekmeht works carefully at binding your wounded head as he attempts to halt the bruising and discoloration.`
  - Lich's healing script matches only the first word of the self forms (`/You work carefully at tending/`, `/You work carefully at binding/`, `common-healing-data.rb:243-244`).
- **TEND does the outside wound first, then the inside one.** The game's help (`TEND` with no target): "If you have both internal and external bleeding injuries at a given location, the external is always prioritized." Each tend was followed by a HEALTH listing that part `(tended)` outside, and each bind by `inside … (tended)`.
- **The tender sees** `You work carefully at tending his wounded head.` / `You work carefully at binding his wounded head, attempting to halt the spread of the bruising and discoloration.`; a bystander sees `Agan works carefully at tending his wounded chest.`
- **Unwrapping:** `UNWRAP {MY|<character>} {area}` takes the outside bandage first (the game's help). Agan saw `The bandages binding your chest soak through with blood, becoming useless, and you begin bleeding again.` and `Sekmeht unwraps your bandages.` in the same instant; Sekmeht saw `You unwrap Agan's bandages.` and `The bandages binding Agan's chest soak through with blood as it begins bleeding again.` The next HEALTH listed the chest `very bad` outside and `(tended)` inside. Tending an area already tended: `That area has already been tended to.`
- **Bandages wear out on their own, about 31 minutes after the tend** (Agan, 09:02–09:09). Outside: `The bandages binding your abdomen soak through with blood, becoming useless, and you begin bleeding again.` (the same line an UNWRAP prints). Inside: `The bandages compressing your chest fall apart, becoming useless, and the spread of the internal bruising resumes.` Measured from each tend: 30m59.8s, 31m0.0s, 30m59.5s, 30m59.3s, 31m0.6s, and one at 26m40.4s (Agan's own bind of the chest, done in combat; the reason for the difference isn't known). `IconBLEEDING` came back on with the first one. The next HEALTH listed every part bleeding again, outside and inside (`head slight`, `chest very bad`, `abdomen light`, the same rates inside). About other people the game says `The bandages compressing Lushk's right leg become useless and fall apart.` and `… fall apart, and the bruising and discoloration spreads.`
- **A reminder, 300 seconds after each tend:** `You feel like now might be a good time to change the bandages on your abdomen.` (outside) / `… change the bindings about your abdomen.` (inside). Measured to the second for every tend on 2026-12-07 (16 of them) and 2026-12-08; none came for the chest bandage that had been unwrapped. It changes nothing on the body as far as HEALTH shows.
- **Tending stops the Bleeding indicator:** `IconBLEEDING` went off on the tend or bind that closed the last bleeding wound, and came back on with the unwrap.
- **Infected wounds are not "diseased" to the indicator.** From 08:37:07 to the end of the capture (09:10), every HEALTH ended with `Your wounds are infected.`; `IconDISEASED` was never sent all session. Lich counts that line as diseased (`common-healing.rb:66`, with `You have a dormant infection` and `Your body is covered in open oozing sores`). A LOOK at an infected Agan by Sekmeht printed `His wounds are infected.` and a bleeding sentence, `He is bleeding very badly from the chest.`
- **Nerve damage shows only in HEALTH, worded as skin (10:51–10:53).** HEALTH said `You have some severe twitching.`, then `You have difficulty controlling actions.`, then `You have partial paralysis of the entire body.` (levels 4, 5 and 6 in Lich's table, rising over a minute), while every injuries dialog in that stretch had `<image id="nsys" name="nsys">`: healthy. No capture has ever had an `Nsys<n>` rank. Lich files those wordings as `skin`, internal (`common-healing-data.rb`, `WOUND_SEVERITY_REGEX_MAP`: `(?<skin>some severe twitching)` etc.), because DR's wound tables have one skin/nerve location (Elanthipedia, Damage); the outside skin wordings are rashes and discoloration. So "inside skin" in HEALTH means nerves.
- **Healing it at the healer (Quentin, 10:55–10:56).** Each heal: `Quentin glances oddly at you and then touches your nervous system, snickering all the while.  After a moment it feels better.` and a fee. HEALTH went `partial paralysis of the entire body` (level 6) → two heals → `some minor twitching` (level 3) → one more heal → `You have no significant injuries.` The dialog's nerve slot was healthy throughout. Twitching here is the same nerve wound at a lower level, not a scar: it came BEFORE the paralysis on the way up (`some severe twitching` 10:51:57, `difficulty controlling actions` 10:52:02, `partial paralysis …` 10:52:10), one more heal removed it entirely, and Lich's table marks `some minor twitching` / `some severe twitching` as wounds (`scar: false`). Elanthipedia's Damage article (checked 2026-12-08, last edited June 2023) agrees: its skin/nerve table has separate "Fresh Nerve" and "Nerve Scar" columns, with `some minor twitching` (minor), `some severe twitching` (harmful), `difficulty controlling actions` (damaging), `partial paralysis` (severe), `severe paralysis` (devastating) and `complete paralysis of the entire body` (useless) all under Fresh Nerve. Twitching IS a scar wording for a single part's inside wound (`an occasional twitch on the forehead`, limb `occasional twitching`), not for the whole-body nerve location. Lich's nerve SCAR wordings are numbness: `slight difficulty moving your fingers and toes` (3), `slight numbness in your arms and legs` (4), `numbness in your fingers and toes` (5), `numbness in your arms and legs` (6).
- **An infection can arrive with no line at all** (Sekmeht, 2026-12-10, `Sekmeht@DR_2026-12-10_14-45-08.xml` and `_15-15-43.xml`). After a concussion trap (14:45:32) his HEALTH (14:45:34) had inside head and both hands bleeding `very bad` and no infection line. He went idle and the connection dropped at 14:55:41 (`YOU HAVE BEEN IDLE TOO LONG` at 14:54:40, then `Connection lost`), still wounded and untended, and logged back in at 15:15:24. Squabbles took the wounds at 15:15:47 (`Your internal head, right hand and left hand wounds feel fully healed.`), and her TOUCH at 15:27:05 said `... no injuries to speak of.` / `He has a dormant infection that could make wounds worse.` Nothing on Sekmeht's side before or after the drop mentioned infection, and no indicator came; the patient's only line from the touch was `You have a brief sensation that leaves your wounds tingling.` So the infection set in during the 20 minutes of untended wounds, most of them logged out, and only HEALTH (Lich's `You have a dormant infection`) or an empath's TOUCH shows it. **It was gone by his next HEALTH** (16:01:46, `You have no significant injuries.`, no infection line), with nothing about it in between: he idled out again at 15:36:35 and logged back in at 16:01:09. With no HEALTH between 15:27 and 16:01, it isn't known when it went or why (fading with no wounds left, or time logged out, are both guesses).
- **HEALME cures infection.** Agan's HEALME at 09:15:16 (still infected at 09:09:55) was followed a second later by a HEALTH with `You have no significant injuries.` and no infection line.

### The injuries dialog's bleeding marker (verified 2026-12-08, Agan's captures of 2026-12-07 and 2026-12-08)

- **A part bleeding and not tended carries `cmd="tend my <part>"`** (and an identical `tooltip`) on its `<image>`: Wrayth's right-click Tend on the body picture. Example (15:41:47): `<image id="rightArm" name="Injury3" cmd="tend my right arm" tooltip="tend my right arm" height="0" width="0"/>`, while `<image id="chest" name="Injury3" height="0" width="0"/>` has none. Lich's parser ignores the attribute (`xmlparser.rb`, the injuries branch reads only `id` and `name`).
- **It tracks tending exactly.** Every tend, bandage and HEALTH in both captures lines up: the abdomen marked when HEALTH said `abdomen light` (08:32), unmarked at the next re-send after Sekmeht tended it, the chest marked again within 5 s of `The bandages compressing your chest fall apart` (09:02), the abdomen at 09:04 and the head at 09:05, each after its own bandage gave out.
- **Inside bleeding counts.** At 09:02 only the chest's inside binding had failed (the outside one held until 09:09) and the chest was marked.
- **Light wounds don't bleed.** `Injury1` never carries it in either capture; `Injury2` and `Injury3` usually do while untended.
- **Replay check** (`tmp-injury-doll/marker.ts`): just before each of 46 HEALTH replies, the parts the window marked (with tending lines applied as they happened) were compared with the parts HEALTH listed bleeding untended. 41 agree exactly. In the other 5 the window was stale: four came after a death with no relog (no body-part dialog at all then, below), and one wound began bleeding 3 s before the re-send that marked it.
- **After a death, a relog brings the body-part dialog back, and it then comes every minute while still dead** (15:41:47, 15:42:47, about a minute after logging in). It marked both arms, both legs and the abdomen, the parts the LOOK right after death said were bleeding (`You are bleeding slightly from the left leg, very badly from the right leg, severely from the left arm, severely from the right arm, … profusely from the abdomen …`). So a corpse keeps bleeding, while `IconBLEEDING` went off at the death.

### Poison and fire (seen 2026-12-08, Agan vs adult wyverns)

- **Disease is in the text, not the indicator** (Sekmeht, 2026-12-10, `Sekmeht@DR_2026-12-10_14-08-13.xml`). A box trap at 14:08:34: `With a cautious hand, you attempt to undo the string tying the bladder to the locking mechanism only to be greeted with a loud "Poof" followed by a cloud of small particles that flow from the coffer and drift through the air, gagging you!` then `You are diseased!`. No `<indicator>` tag of any kind came with it, and `IconDISEASED` (like `IconPOISONED`) appears in no capture on disk; the prompt read `PR>`, no letter for it. HEALTH at 14:09:45: `Your body is covered in open oozing sores.` (no wound line). LOOK at himself at 14:12:13: `Your skin is covered with open oozing sores.` among the description lines (so a LOOK reports it: the running build lost the icon on that LOOK because it only knew the HEALTH form). Squabbles' TOUCH at 14:09:57: `... no injuries to speak of.` / `His skin is covered with open oozing sores.`, and her LOOK at him (14:12:46) the same `His skin is covered with …` Lich counts the oozing sores among its "diseased" lines with `You have a dormant infection` and `Your wounds are infected` (`common-healing.rb:66`, `:205-208`); Lichborne splits them: sores = Diseased, infected wounds = Infected. **An empath can take it** (14:14–14:16): Squabbles' TOUCH (`His skin is covered with open oozing sores.`), `take`, and 16 s later on her `As you struggle with Sekmeht's fleshrot, its resistance to you suddenly fades and the remaining disease transfers to you fully.` (no `You are diseased!`), and on Sekmeht at the same instant `You feel the sudden collapse of any resistance to Squabbles's healing efforts and feel certain that the fleshrot is gone.`; her HEALTH then had the sores. So the disease's name is **fleshrot**. Her Cure Disease, cast under empathic shock: `You feel somewhat better as the intensity of the disease is reduced.`, and HEALTH still showed the sores (a partial cure). Sekmeht's HEALTH after the cure (14:18:22): `You have no significant injuries.`, no sores line. Squabbles' PERCEIVE of herself while diseased (14:18:29) uses the HEALTH form, inside the `familiar` block: `...no injuries to speak of.` / `Your body is covered in open oozing sores.` / `You have normal vitality.` **Cure Disease finishing it** (14:21–14:24): each cast at minimum power under empathic shock printed `A wave of vertigo washes over you as your spell seeks out disease and attempts to eradicate it.` and `You feel somewhat better as the intensity of the disease is reduced.` (six times, HEALTH still showing the sores), and the seventh, at 14:24:04, `You feel completely cured of all disease.`; HEALTH (14:24:10) `You have no significant injuries.` and PERCEIVE (14:24:25) `...no injuries to speak of.`, neither with sores. While diseased, an empath's plain `perc` (sensing life essences) listed `The presence of disturbing black streaks about yourself.` (14:23:42). Not captured: the disease wearing off by itself.

- **Box traps and what the doll can show** (reference: Elanthipedia, [Locksmithing skill](https://elanthipedia.play.net/Locksmithing_skill), "Box Traps" table, last edited 2026-08-20, read 2026-12-10; effects paraphrased from it, **verified** only where a capture says so). The trap's look is what `DISARM <box> IDENTIFY` describes. Trap-by-trap:
  | Trap (look) | Effect (Elanthipedia) | What the doll sees | Captured? |
  |---|---|---|---|
  | Concussion (metal tube in brown clay above the lock) | Everyone in the room: internal head wounds, "ringing in the ears", roundtime; may blast people out of the room; the locksmith also gets hand wounds | Bleeding/Stunned/Prone flags only; the wounds are inside, so HEALTH/LOOK/perceive (⚙ "Read HEALTH when hurt inside") | **verified** 2026-12-10 twice (Sekmeht: ghastly bloated head, both hands shattered; Squabbles in the room: head) |
  | Disease (swollen animal bladder in the keyhole) | Infects the locksmith with disease | `You are diseased!`, HEALTH's open oozing sores → Diseased icon | **verified** 2026-12-10 (fleshrot) |
  | Boomer (black square ringed by cord) | Explodes, damaging hands and eyes | presumably inside wounds like Concussion | no |
  | A flash that hurls you (which table row it is isn't known: maybe Boomer) | Outside wounds everywhere, stun | the window (Injury1 on all 12 body parts) | **verified** 2026-12-10 (Sekmeht, 16:36:22: `You barely have time to register a faint click before a blinding flash explodes around you, and you find yourself being hurled half-senseless through the air!` / `You are stunned!`, 96%, no Bleeding; window 16:36:24 `Injury1` on head, neck, both arms, legs, hands and eyes, chest and abdomen; HEALTH 16:36:31 `some tiny scratches to the head, …, some minor abrasions to the right arm, …, cuts and bruises about the chest area, …` (levels 2–3), no inside wound) |
  | Shrapnel (keyhole packed with powder) | Shrapnel at whoever holds the box; internal wounds | inside wounds only, on every part; Bleeding + Stunned; the window stays empty | **verified** 2026-12-10 (Sekmeht, 16:03:53: `… With a sudden "Kaboom!" the iron caddy shatters in your face and sends tiny projectiles slamming into you!` / `You are stunned!`, 100% → 89%; HEALTH: inside wounds on all 12 body parts, `minor swelling and bruising …` to `a severely swollen and deeply bruised …` and `severely swollen and bruised abdomen` (no article), bleeding inside on six; the doll's ⚙ read fired 1.5 s after Bleeding and drew all of it; Squabbles' take cleared it at 16:04:16) |
  | Scythe (steel glint in a seam) | Chops off a random hand; very heavy bleed | a cut-off hand (the doll's wrist stump) and heavy blood, if HEALTH words it as Lich's table does | no (would test the stump art) |
  | Shocker (two silver studs below the keyhole) | Nerve and vitality damage, stun | nerve outline + Stunned | no (would test nerves) |
  | Naphtha / Naphtha Soaker (striker and vial / notch and lever with bladder) | Fireball (others in the room may be hit) / soaked, then ignited on a second failure | fire lines → flame on the part (as Agan's wyverns, 2026-12-08); while only soaked, nothing reaches the doll | **seen** (the Soaker) 2026-12-10 (Sekmeht, 20:37:56: `The tiny metal lever on the front fails to move, so you direct your attentions on the bladder in the notch.  It proves too difficult to manipulate, and suddenly constricts due to your efforts.  The liquid contents of the bladder empty, spraying you completely.`; no indicator, no wound. Then every ~29 s, four lines naming the soaked parts: `The naphtha soaking your neck appears to be evaporating.` (and head, abdomen, chest; 20:38:25, :54, 20:39:23, :52). HEALTH at 20:38:08 and 20:38:57 doesn't mention it. It didn't ignite. **Each part ends on its own line**, the 29 s beat dropping the part from then on: `The naphtha that was soaking your neck finally evaporates completely.` (20:41:19), head 20:42:17, abdomen 20:43:15, chest 20:44:14, so 3½ to 6¼ minutes after the spray) |
  | Acid (tiny hole by the lock) | Sprays one body part; damages the armour there but "will prevent wounds and vitality damage" | nothing on the body; the spray line names the part | **verified** 2026-12-10 (Sekmeht, 16:54:25: `A stream of corrosive acid sprays out from the crate, catching you in the abdomen as you leap back in terror.`, then 16:54:45 `You hear a faint sizzling sound as your hauberk is slowly eaten away by acid.`; no indicator, no wound in the window, HEALTH 16:54:51 `You have no significant injuries.` and a LOOK at himself 16:54:55 with no acid line. So it reaches the armour only, as Elanthipedia says, and only those two lines show it. **It sizzled every 20 s exactly** (16:54:45, 16:55:05, 16:55:25, 16:55:45) **and stopped with no line**: none at 16:56:05 or after, and LOOKs at himself (16:56:00) and at the hauberk (16:55:55) don't mention acid or damage. About 80 s from the spray. Whether a longer or shorter burn depends on the armour or the trap is not known from one capture. The doll lights its Acid icon from the spray and keeps it on while sizzles arrive, going out 30 s after the last one) |
  | Poison (Local) / Cyanide / Crossbolt (Poison) | Standard poison in a hand / a cyanide dart to the forehead / poisoned bolts | HEALTH's poison lines → Poisoned icon (`IconPOISONED` never seen) | no |
  | Poison (Nerve) (needle) | Nerve poison | `You are poisoned!` → Poisoned icon at once; HEALTH's nerve poison line | **verified** 2026-12-10 (Sekmeht, 16:27:19: `With a barely audible click, a tiny needle near the casket's lock springs out and stabs you painfully in the finger.  Looking at the needle, you notice with horror the rust colored coating on the tip.` / `You are poisoned!`, no indicator, no wound; an assess 16 s later added `You appear to be having difficulty targeting melee and ranged attacks.`; HEALTH 16:27:39 `You have a seriously strong nerve poison.` A second needle colour later the same session (17:24:35 and 17:24:45, two boxes in a row): `… you notice with horror a greenish coating on the tip.` then `You are poisoned!` each time (what the green one carries isn't captured). The rust one's nerve poison weakened by itself: 16:29:44 `You have a mildly strong nerve poison.`, with no line in between saying so. Squabbles took it at 16:30:07: on her `As you struggle with Sekmeht's nerve poison, … the remaining poison transfers to you fully.`, on him `… feel certain that the nerve poison is gone.`. Her HEALTH during the take (16:30:02) still said `You have a seriously strong internal poison.`, the gas poison she had taken 5 minutes earlier, so that one had not weakened the way the nerve poison did) |
  | Gas (Poison) | Chlorine gas to the room | **no line says "poisoned" and no indicator comes**; HEALTH's poison line → Poisoned icon | **verified** 2026-12-10 (Sekmeht, 16:22:30, `Sekmeht@DR_2026-12-10_16-17-36.xml`: `A stoppered vial opens with a pop and cloud of thick green vapor begins to pour out of the casket.  Before you can close your mouth, you suck in a full breath of the gas and bend over coughing and gagging.`, then `You realize that despite this mishap, the casket still has more to torment you with.`; the room then listed `a greenish cloud`. No vitality loss, no wound, no Bleeding, prompt `R>`. HEALTH 21 s later (16:22:51): `You have a seriously strong internal poison.` and nothing else. Squabbles was in the room; whether the cloud got him isn't checked. The same `health` at 16:24:35. **An empath takes poison the way she takes disease** (16:25, Squabbles' session log; her raw capture had stopped): her TOUCH listed `He has a seriously strong internal poison.`, `take sek poison` printed `You feel the transfer beginning …`, and 5 s later on her `As you struggle with Sekmeht's internal poison, its resistance to you suddenly fades and the remaining poison transfers to you fully.`, on him `You feel the sudden collapse of any resistance to Squabbles's healing efforts and feel certain that the internal poison is gone.`, the fleshrot lines with the poison's own two-word name) |
  | Crossbolt (barbed bolts) | Bolts, count by evasion and difficulty | outside wounds: the injuries window | no |
  | Crossbow (one bolt) | A bolt into the body | an outside wound in the window, the bolt lodged, and **a local poison with no poisoned line** | **verified** 2026-12-10 (Sekmeht, 16:30:32: `Just as your ears register the sound of a sharp snap, a crossbow bolt flies out the front of the casket right into your body!`; window `chest=Injury1` at 16:30:34; no Bleeding, health 99%. HEALTH 16:31:01: `You have cuts and bruises about the chest area.` / `You have a crossbow bolt lodged shallowly into your chest.` / `You have a seriously poisoned chest.`. `tend` (16:31:14): `You skillfully remove the crossbow bolt from your chest leaving the wound no worse than it was before.` / `You drop the crossbow bolt at your feet.`, roundtime 5 s. HEALTH 16:31:20: cuts, `You have a mildly poisoned chest.`, no bolt. Lich's depth words for a lodged item: loosely hanging, shallowly, firmly, deeply, savagely, 1–5, `common-healing-data.rb:60-67`. Two more at 17:29:42 and 17:31:32 also printed where the bolt went: `A crossbow bolt lodges lightly in your right arm.` / `… in your left leg.`; the HEALTH after said `lodged shallowly into`, so the arrival line's "lightly" is not one of HEALTH's depth words. Both bolts stayed put when an empath healed the wounds under them at 17:33:42) |
  | Fire Ant (mesh bag and blade) | Repeated damage pulses of 15–30% vitality or more; can kill | health bar; light outside wounds in the window | **seen** 2026-12-10 (Sekmeht, 16:37:20: `You push against the sharp blade carefully for a few moments in an attempt to bend it away from the mesh bag, but a sudden *RIP* indicates your sudden failure.  To your horror, oversized, red, ant-like insects emerge and begin to race across your hands, quickly crawling all over your body!`; window 16:37:24 `rightLeg` and `abdomen` `Injury1`; one pulse at 16:37:51, `An incredibly strong sensation of heat and pain pulsates within you, giving you an almost psychotic want for something - anything - cold.`, 96% → 92%. The same line kept coming 6–40 s apart (16:39:21, :48, 16:40:09, :17, :56, 16:41:02, …) while health fell to 43% (16:39:50) and 38% (16:40:29); **HEALTH never mentions the ants**: at 38% it said only `You have no significant injuries.` So the health bar is the only thing a front end can show. A second time at 20:37:38 (on top of a rust-needle nerve poison from 20:36:56): window `leftArm` and `chest` `Injury1` at 20:37:44; pulses at 20:38:32 (97% → 89%), :34 (→ 80%), 20:39:00, :04 (→ 75%), :31, :37, :59; at 20:39:31, five seconds after Squabbles healed every wound, a new line with the pulse: `A small whip of fire lashes out from your wounds.` (others see `A small whip of fire lashes out from Sekmeht's wounds.`); more pulses to 20:41:24, health down to 50% (HEALTH 20:40:57). **The end line**, with the last pulse at 20:41:24.945, 3 min 46 s after the ants: `The burning sensations from within you subside, leaving you with a cool, tingling sensation.`) |
  | Flea (milky tube with black dots) | Vitality damage and random roundtimes until washed off in water | health bar only | no |
  | Lightning (pulsating ball by the keyhole) | Lightning bolt; worse in water | outside wounds in the window (Injury1 on five parts) and nerves (`Nsys3`), inside wounds and inside scars in HEALTH, a skin bleed | **verified** 2026-12-10 (below). **It can kill outright**: the same line at 20:45:30, then ` * Sekmeht was just struck down! ` and the death cry, Dead on. The doll's LOOK at death (20:45:32) read every wording: a neck `completely useless … with nearly all flesh and bone torn away` (no head), `an ugly stump for a left leg`, `complete paralysis of the entire body` (nerves at the top level), `open and bleeding sores all over the skin`, and lighter hand, chest, abdomen and eye wounds. The LOOK's bleeding is one sentence, not a table: `You are bleeding lightly from the left hand, with widespread discoloration and rigidity in the left leg, severely from the left leg and slightly from the ulcerated skin.` (not read by the doll yet) |
  | Teleport, moon down (bright crimson circle on the hinges) | Teleports you, or disintegrates you if its moon is down | death, and every part useless | **verified** 2026-12-10 (Sekmeht, 16:58:25: `Slowly, so as not to accidentally jostle the ironwood chest during the attempt, you carefully tug at the bright crimson circle and try to bend it.  Unfortunately, your fingers slip at a bad moment, and you end up giving the hinges a sudden tap with it that sends a small spark into the air.` / `Your last painful thought before you die is the horrified realization that the trap is attempting to teleport you without Yavash visible!` / `* Sekmeht just disintegrated!` (raw: `<pushStream id="death"/> * <a exist="-10155641" noun="Sekmeht">Sekmeht</a> just disintegrated!`, so the text has a space before the `*`); Dead, Prone and Bleeding on together. HEALTH as a ghost: `You are a ghost!  You must wait until someone resurrects you, or you decay. …`. His LOOK at 16:59:02 began `You have no head at the moment.` and listed every part at the useless level: `a pulpy stump for a head`, `a completely useless neck with nearly all flesh and bone torn away`, `an ugly stump for a right arm` (and the left arm, both legs and both hands), `a completely destroyed chest area with nearly all flesh and bone torn away revealing a gaping hole` (and the abdomen and back), `a pulpy cavity for a right eye` (and the left), then a bleeding sentence for the eyes, hands, legs and arms. Every wording is in the table. Elanthipedia names the trap only for a teleport; the crimson circle and Yavash are this capture's) |
  | An explosion that destroys the box (which table row isn't known) | Knocks you down, the box is gone | nothing: Prone only, no wound, no Bleeding | **seen** 2026-12-10 (Sekmeht, 17:23:44: `An acrid stream of sulfurous air hisses quietly from a small hole in the deobar box ....` then `Looking blearily up through smoke and pieces of wafting debris, you realize that you must have been less than successful.`; Prone on, nothing else; LOOK afterward `I could not find what you were referring to.`. The "acrid … sulfurous" line is the fuse, not acid: the acid trap's own line is `A stream of corrosive acid sprays out …`. **It does wound the hands and eyes, which makes it most likely the Boomer**: the same two lines at 20:43:16 and again at 20:43:35, Prone and Bleeding on; window 20:43:24 `rightHand=Injury1 leftHand=Injury2 rightEye=Injury2 leftEye=Injury1` (the first `Injury2` in any capture); HEALTH 20:43:18 `You have some minor abrasions to the right hand, deep cuts across the left hand, a bruised and swollen right eye, a black and blue left eye.` and the first captured bleeding table, `Bleeding` / `Area       Rate` / dashes / `left hand       slight` (`light` at 20:44:12). Earlier the box was only LOOKed at, so the 17:23 wounds weren't checked) |
  | Bug (vykathi reapers) (a crusty scarab) | Spawns reapers | nothing on the body; the fight that follows is ordinary combat | **verified** 2026-12-10 (Sekmeht, 17:14:52: `Not sure where to start, you begin by prying off the body of the crusty scarab, hoping to break it free of its clinging legs.  It seems to work, until the discarded insect body explodes in a swirl of sand.` / `The sand devil spins and whirls, rapidly growing in intensity until it reaches the size of several Humans.  As the stinging winds die down, they leave in their place several very angry vykathi reapers standing right beside you!` / `The stinging, sandy winds have made you pause.`, 12 s roundtime; three reapers in the room, attacking at once; no wound, no indicator from the trap itself) |
  | Curse (bronze seal with a glass sphere) | Curses an item | nothing on the body: you can't drop the cursed box for about two minutes | **verified** 2026-12-10 (Sekmeht, 17:31:22: `You hear a snap as a bronze seal on the box breaks in half.  A glass sphere on the seal begins to glow with an eerie black light, which grows and spreads until it covers your entire body like a shimmering cloak of darkness.` then `You feel strangely unaffected.`; 17:31:54, trying to drop it: `For some reason you can't let go of the crate.`; it ended by itself at 17:33:43: `The eerie black radiance fades from a greenish copper crate.`) |
  | Mime (a grinning face over a bladder) | A temporary state: some actions are blocked | nothing on the body; TEND is refused, so the doll's tend menu can't help while it lasts | **verified** 2026-12-10 (Sekmeht, 17:32:10: `You attempt to pull the annoying grinning face from the casket and clumsily shred the fatty bladder behind it in the process.` then `A black cloud of ash and soot explodes out of the bladder on the deobar casket, and you suddenly feel horribly transformed.`; then both TENDs, at 17:32:57 and 17:33:38: `You attempt that, but end up getting caught in an invisible box.`, the second with 10 s of roundtime. No end line seen in the next two minutes) |
  | Teleport (moon up), Bouncing Box, Frog, Gas (Laughing), Mana Sucker, Shadowling, Sleeper | Movement, monsters, or temporary states (toad, gibberish, sleep, mana drain); Teleport can disintegrate if its moon is down | nothing for the doll | no |
- **What a LOOK says about appearance** (session logs, verified 2026-12-10). `look <your name>` works alive and dead and starts `You are <full name>, a <race>.` (alive, Destynee: `You are Doctor Destynee of Elanthia, an Elothean.`). The appearance sentences come next, in the Character Manager's own words (https://elanthipedia.play.net/Character_Manager lists them all), in three shapes:
  - Agan (Human): `You have stormy grey eyes.  You have cropped blue-black hair, with tanned skin.` (a short length puts the hair in a `You have` clause and the skin after `with`).
  - Destynee (Elothean): `You have a triangular face, slightly pointed ears, tilted almond-shaped turquoise eyes, a classical nose and dimples.  Your black hair is long and wavy, and is worn arranged in an intricate Elven braid.  You have pale skin and a slender figure.` (a long length: `Your <colour> hair is <length> and <texture>`, then a style clause).
  - Binu (Human, LOOKed at by Agan): `Binu has gold-flecked stormy grey eyes.  His golden brown hair is shoulder length and thick, and is worn artfully tousled.  He has copper skin and an athletic build.`
  - Sekmeht (Gor'Tog, no hair): `… silver-flecked steely grey eyes.` / `You have green-grey skin and a well-defined build.`; his beard line (`You have a full and luxurious beard …`) is his worn beard item, not a body feature.
  - Valadus (S'Kra Mur, 2026-12-11) puts every feature in ONE list after a single `You have`: `You have a shallow-featured face, almond-shaped slitted dark eyes and an elegant snout, black scales, a thick tail and an athletic build.` (so a colour can sit in a clause with no `have` of its own).
  - A headless corpse drops the eyes and hair: `You have no head at the moment.  You have tanned skin.` A bald character says so in its own sentence: `You have black eyes.  You are bald, with pale skin.` (Squabbles, a Rakash, 2026-12-11), with a beard or mustache on a line of its own after (`You have a thick bushy mustache … and a long shaggy beard.`).
- **Rakash moonskin** (Elanthipedia "Moonskin", "Rakash", Character Manager; read 2026-12-11, NOT yet seen in a capture). While Katamba is full a Rakash looks "very much like wolf-men", still upright: fur, a snout, fangs, claws, "powerfully muscled". Out of it they "look much like Humans most of the time" (Concept:Rakash), with no tail and no wolf's ears; in moonskin "they grow fur and tails" (Sekmeht, 2026-12-11, correcting an earlier reading of the page's creation text, which mentions a short tail and tall curved ears). The page's messages (its spelling): on, `You feel a slight mental tug from the black moon Katamba, which quickly intensifies into an irresistable pull.` then `As you regain control of your body -- now covered in fur and powerfully muscled -- …`; off, `You are overcome by a sudden wave of nausea.` … `Just as your fur begins to fall out in clumps, dark oblivion washes over you.` then `You come to, feeling somewhat weak and shaky, and vulnerable without your claws.`; warnings before either, `Your mental awareness of Katamba slowly waxes|wanes as a mild tension builds in your muscles.` Others see `(Rakash)'s fur begins to fall out in clumps.`, so only the player's own lines say "your". The Character Manager lists 16 Rakash furs, each paired with the human-form skin it sets ("Choosing a Rakash fur color in the Character Manager will reset the skin color." / "A Rakash's fur and skin colors can be altered independently by Shifting."): white/silver/grey→pale, blonde/tri-color/fawn→fair, agouti/tan→tanned, ruddy/russet→rosy, piebald→copper, sable→dark brown, silvered black/black→black, brown/brindled→dark. It also has Rakash moonskin Fur Markings (white … silvered black, absent) and a Rakash (Muzzle) nose shape. **How a LOOK reads in moonskin (captured 2026-12-18, `Squabbles@DR_2026-12-18_15-55-55.xml`): the word is COAT, never "fur".** `You have black eyes, a grey and white coat and a slender tail.` (no skin, no hair sentence). Another Rakash LOOKed at in the same session: `Voltr has a wolfish face, wide grey eyes and an elegant muzzle, a silvered black and grey coat with grey masking, a thick tail and an athletic build.` So the coat names the fur colour, then `and <marking>` (the Fur Markings table), then optionally `with <colour> masking` (the Secondary Colour / face-masking table), all with the Character Manager's own words. A spell glow adds its own line and names no colour of yours: `A diffuse, honey-colored light undulates lazily across your fur, swirling and eddying with every movement.` Squabbles' human-form LOOK names only skin (`You are bald, with pale skin.`). Elanthipedia's Moonskin page has no "coat" wording at all, which is why the doll first looked for "fur" (B684).
- **Facial hair in a LOOK** (Vinari, a Human, 2026-12-11, `Vinari@DR_2026-12-11_10-10-45.xml`: clippers one step at a time, LOOK after each). One sentence, mustache first, then `and` the beard: `You have a thick bushy mustache that droops heavily on your upper lip and a long shaggy beard.` Each cut shortens one step. Mustache, longest to shortest: `thick bushy … that droops heavily`, `tangled, scruffy-looking`, `large, thick, bristling`, `long narrow … that droops to either side of the mouth`, `long thin … that droops towards the chin`, `long sparse`, `thin sparse`, then `You can't cut your mustache any shorter.  Maybe you should just remove it.` Beard: `long shaggy`, `long stringy`, `long tangled`, `long fuzzy`, `long thin`, `long patchy`, `patchy`, `thin patchy`, then the same refusal. `You carefully shave off your beard.` leaves `You have a thin sparse mustache on your upper lip.`; with both shaved, `You are clean shaven.` Cutting messages: `With your clippers in hand you carefully shorten your mustache|beard.` A worn beard item writes itself in the same shape (`You have a full and luxurious beard comprised of countless spirals that tumble down your chest …`, Sekmeht's, a Gor'Tog). Elanthipedia "Facial Hair" (read 2026-12-11) gives no LOOK wording but says males of every race except Gor'Tog, Prydaen and S'Kra Mur grow it, and female Dwarves; it grows back as stubble ("stubble grows in 'on your face'"), and clippers can SHAPE a long beard into a goatee. Neither a goatee nor stubble has been captured in a LOOK.
- **What the race pages say about looks** (Elanthipedia Concept pages, read 2026-12-11; each Category:Races link redirects to Concept:<Race>). Heights: Human 5.5-6 ft (f 5-5.75); Elf 6-7 (f 5.5-6.5), "willowy"; Dwarf 4.5-5.5 (f 4-5), "short and wide", both sexes bearded, "male beards tend to be much thicker"; Elothean 5.75-6.25 (f 5.25-6), "tall and thin", "large eyes"; Gor'Tog 8-10 (f 7.5-9.5), "massive, hairless", "dark green skin", "dark eyes"; Halfling 3-4 ft, "furry feet"; S'Kra Mur 5.25-6 (f 5.75-6.25, the women taller), "slitted pupils slash its eyes down the middle", "hooded eyes", "a faint tracery of scales", "a short tail", no hair or breasts; Rakash 5.5-6 (f 5-5.75), see Moonskin; Prydaen 5.25-5.75 (f 5-5.5), "short, smooth fur", "slitted eyes", "pointed and tufted ears", "long tail", claws, "fixed smile"; Gnome 1.75-2.5 ft, "slightly pointed" ears; Kaldar 6.5-8, "Human on a grand scale", "physically identical to the Gorbesh". Concept:Rakash's creation text gives "a short tail" and "tall and curved" ears to the "half-Human form", the furry one with a short snout, i.e. moonskin; the Human form "with deep, soulful eyes" has neither (Sekmeht, 2026-12-11; Simutronics' art agrees).
- **Combat deaths to ice archons** (Sekmeht, 2026-12-10, `Sekmeht@DR_2026-12-10_20-51-03.xml`, three deaths at 20:52:07, 20:53:34, 20:54:48).
  - **A hit line names the part**, in two shapes: `The sword lands a solid hit to your chest.` (light hits: `to your <part>`) and the heavier `The sword lands a heavy strike that tears open the abdomen, causing a steaming heap of entrails to spill upon the ground.`, where the part is buried in the description (`scratches the right hamstring`, `cuts deeply into your right tricep`, `rips through most of the left wrist and leaves the hand dangling by a tendon`, `cleaves the right arm from the shoulder`, `slams the sternum into the heart`). The killing blow at 20:52:07 says `cleaves the foe clean through from collarbone to hips` (sic "the foe"). A hit can name a FOOT (`painfully mashes several toes of the left foot`, 20:56:02) though DR has no foot wound location, and the LOOK after listed no foot.
  - A fourth death (20:56:05): `cleaves off the top half of the skull, exposing the brain`, after `rips the left leg from the hip socket, making a wet popping sound`. The LOOK then opened `You have no head at the moment.` and listed `a grotesquely bloated head with bleeding from the eyes and ears compounded by a pulpy stump for a head` and `an ugly stump for a left leg`, the same head wording as the disintegration (16:58).
  - **HEALTH's bleeding table lists inside and outside separately**: `abdomen       severe` then `inside abdomen       severe` (20:52:04); `right arm` / `left arm` / `inside right arm` / `inside left arm` all `light` (20:53:25). While stunned the reply ends `You're stunned!` after the table.
  - **A LOOK's bleeding is one sentence mixing rates and bruising**, in no fixed order: `You are bleeding with discoloration in the left arm, severely from the right arm, with discoloration in the abdomen, with widespread discoloration in the left hand, with widespread discoloration in the chest, very badly from the chest, lightly from the abdomen, with widespread discoloration and rigidity in the right arm, lightly from the left arm and heavily from the left hand.` The "discoloration" clauses look like inside bleeding (an inference: they sit on parts with inside wounds).
  - At -3% vitality `You feel like you're dying!`, and ASSESS shows `You (unconscious and extremely imbalanced)`. HEALME's `You are healthy now!  GET UP!` arrived about 45 s after each death.
  - Every wording in the three death LOOKs and the HEALTH replies is in the doll's tables (no unread wording): a severed right arm and hand (`an ugly stump for a right arm`, `… for a right hand`), a back and a chest `with nearly all flesh and bone torn away revealing a gaping hole`.
- **The lightning trap: the first capture where the injury window shows wounds and nerves** (Sekmeht, 2026-12-10, 14:31, `Sekmeht@DR_2026-12-10_14-08-13.xml`). `… you carelessly flick at the piece of metal causing a lace to rupture the sphere.  Electricity leaps through the laces and focuses upon the iron disc before forming into a bolt of man-made lighting.  It strikes you in the chest and sends you airborne!` (sic "lighting"); Prone, Stunned and Bleeding on; health 100 → 97. The window at 14:31:21 had `head`, `neck`, `leftLeg`, `chest` and `abdomen` = `Injury1` and **`nsys` = `Nsys3`**. HEALTH: `a ghastly bloated head with bleeding from the ears, a confused look with sporadic twitching of the forehead, minor swelling and bruising around the neck compounded by cuts and bruises about the neck, …the left leg…, a partially paralyzed right hand, a partially paralyzed left hand, …the chest area…, …the abdomen…, complete paralysis of the entire body compounded by open and bleeding sores all over the skin.`, bleeding `skin slight` and `inside head very bad`. Squabbles' TOUCH (14:31:34) gave the levels: head outside `cuts and bruises about the head -- minor`, inside `-- very devastating`, inside scar `a confused look … -- very severe`; neck, left leg, chest, abdomen outside and inside `-- minor`; both hands only an inside scar, `a partially paralyzed … hand -- very severe`; skin outside `open and bleeding sores all over the skin -- useless`, inside `complete paralysis of the entire body -- useless`. Three facts: **(1) a `minor` (13-step 3, HEALTH 3) outside wound is the window's `Injury1`** (five parts at once); **(2) the window ranks the OUTSIDE wound only**: the head read `Injury1` for the minor cuts while its inside wound was very devastating; **(3) the injury window's nerve slot does report body-wide paralysis** (`Nsys3` for a useless one). **The skin bleeds but can't be tended:** `tend` with only the skin bleeding outside got `There are no areas that are bleeding.` (14:33:32); binding the inside head (14:34:18) printed `You work carefully at binding your wounded head, attempting to halt the spread of the bruising and discoloration.` / `Doing your best, your bindings are able to stop the bruising.` and `IconBLEEDING` went OFF on that line although HEALTH at 14:34:34 still had `skin slight` (and `inside head (tended)`), while the prompt kept its `!` (`!PR>`, `!P>`): a skin bleed shows in the prompt letter but not the indicator. The skin pair is the top of the scale for that location: the TOUCH said `-- useless` for both, and the wording table reads both at level 8 (`tmp-injury-doll/levels.ts`); the inside one is the nerve outline at full strength, matching the window's `Nsys3`. One table mismatch: `a confused look with sporadic twitching of the forehead` read `-- very severe` (HEALTH 6) where Lich's table says 7 (left as Lich has it until a second pairing). **A second lightning trap (16:38:03, same capture as the fire ants) hit far harder:** Prone, Stunned and Bleeding, health 79%, the window at 16:38:05 `rightLeg=Injury3`, `chest=Injury3`, `abdomen=Injury2` (all marked bleeding) and `nsys=Nsys3`; HEALTH: `an ugly stump for a right leg` (Lich's useless outside wording for a limb), `a severely swollen and deeply bruised chest area with odd protrusions under the skin compounded by gaping holes in the chest area`, `minor swelling and bruising in the abdomen compounded by deep cuts across the abdomen`, `complete paralysis of the entire body compounded by open and bleeding sores all over the skin`, bleeding `right leg severe`, `chest very bad`, `abdomen light`, `skin slight`, `inside r. leg moderate`, `inside chest very bad`. So the same trap ranges from five light wounds to a useless leg. **A third (17:15:47, `…_16-50-09.xml`) killed him outright:** the same trap line, then `* Sekmeht was just struck down!` and the death lines, with Prone and Dead on and Bleeding off in one tag line, no injury window at all (the game stops sending body parts at death), and no disintegration line, so a corpse, not ash.
- **Poison is in HEALTH and not in the indicator.** HEALTH at 15:39:31: `You have a critically poisoned chest.` `IconPOISONED` was never sent all day. Lich counts any `^You have .* poison(ed)?` line (and `You feel somewhat tired and seem to be having trouble breathing`) as poisoned (`common-healing.rb:68`); the part in the wording isn't parsed by Lich. Whether LOOK mentions poison, and what cures it, isn't captured.
- **Fire burns one part, as text only.** Start: `An adult wyvern breathes a stream of fire directly at you!  The flames *WHOOSH* around your neck, setting it on fire!  You can smell the strong scent of naphtha in the wyvern's breath fueling the flames further.` (15:39:23). While burning: `You thrash around on the ground as the flames consume your neck!`, and HEALTH ends `Your neck is on fire.` (twice). Misses: `However, you easily dodge out of the way of the flames.` / `You raise your shield to block the lurid flames.` No indicator, no dialog field. **The whole cycle (16:02:41–16:04:49):** caught (`… setting it on fire!`); `You run around in circles as the flames consume your neck!` while standing (`You thrash around on the ground …` lying down), about every 10–15 s; later `You frantically run around in circles …` (16:04:19) and `You scream in agony and run around in circles …` (16:04:49); then `The flames extinguish themselves.` in the same instant, naming no part. About two minutes in all. **It survived a logout** (out at 16:02:55, back at 16:03:37: HEALTH still `Your neck is on fire.`). **LOOK says it too** (`Your neck is on fire.`, 16:04:24, after `You are bleeding slightly from the neck.`). Sitting and standing didn't put it out. Fire also damages gear: `Your helm appears to be showing faint signs of damage.` right after a burning line. When Agan died burning (15:39:35) the LOOK two seconds later no longer said it, so death appears to end it (inferred from one LOOK).
- **TEND syntax, from the game's TEND HELP and the session logs.** `TEND {MY|<character>} {area}`, area one of head, chest, abdomen, back, neck, tail, right/left arm, hand, leg, eye; with skill also `external`, `internal`, `objects` (cycle through those injuries, or pull bloodsuckers and arrows). `tend my chest` tended outside and `tend my int chest` bound inside (Agan, 08:35:24 and :26); Sekmeht's `tend agan int abdomen` / `tend agan int head` the same. For a two-word area `tend my int left hand` got the help text (not understood), while `tend my left hand int` got `That area is not bleeding.`; but `tend my chest int` also got the help text (Sekmeht, 17:01:56), so a trailing `int` is not a form either, and no inside form for a two-word area is known. `tend my internal` works (Sekmeht 17:03:26, after the outside was tended: `You work carefully at binding your wounded chest …`), and `tend my external` with every outside wound tended answers `There are no areas that are bleeding.` (17:03:21). `UNWRAP {MY|<character>} {area}`, same areas, the external bandage first. **The inside bandage: `unwrap my back internal`** (Sekmeht, 2026-12-08, the full word at the end). `unwrap my back int` took the OUTSIDE bandage (Agan 17:11:42: `The bandages binding your back soak through …`), so the abbreviation is ignored there, and `unwrap my int back` got the help text. **A side word at the end makes TEND whole-body: `tend my chest external` tended the outside of the chest AND the back, and `tend my chest internal` the inside of both** (Agan 17:26:14/16, with both parts bleeding both ways), so it is TEND MY EXTERNAL / INTERNAL and the part is ignored. (`tend my back internal` at 17:16:27 looked per-part only because the back was the one inside wound.) `tend my back int` got the help text. **A plain `unwrap my back` stays on the part** (17:27:33 took only the back's bandage with the chest bandaged too); whether `unwrap my back internal` can take the inside bandage while the outside one is still on is untested (at 17:22:18 only the inside was bandaged). **A plain `tend my back` does the outside, then the inside on the next use** (Sekmeht, 2026-12-08), and **a plain `unwrap my back` takes the outside bandage, then the inside one on the next use** (17:15:27 / 17:15:51, again 17:16:38 / 17:17:04), 20 s roundtime each; `tend` is 1 s outside, 3 s inside.

### The `info` sheet's Race and Gender (verified 2026-12-06)

- Two lines, in this order: `Name: … Race: … Guild: …` then `Gender: … Age: … Circle: …`. Lich parses them with `NameRaceGuild` and `GenderAgeCircle` (`lib/dragonrealms/drinfomon/drparser.rb:23-24`, matched at :782-786) into `DRStats.race` / `DRStats.gender`, which a front end can't read.
- The Gender line names nobody, so whose sheet it is comes from the Name line above it. The Name field is the full titled name (pitfall #85).
- The race is spelled as in the race list: `Gor'Tog`, `S'Kra Mur`, `Halfling` (the Olvi). The eleven PC races: Human, Elf, Dwarf, Elothean, Gor'Tog, Halfling, S'Kra Mur, Rakash, Prydaen, Gnome, Kaldar (Elanthipedia "Category:Races").
- **S'Kra Mur bodies (Elanthipedia, Concept:S'Kra_Mur, read 2026-12-09):** "S'Kra Mur do not have mammalian features, such as hair and breasts. They are neither cold-blooded nor venomous." They give birth to live young. The women are the taller sex: 5.75–6.25 ft against the men's 5.25–6 ft. The Injuries Doll follows the first (no hair, no bust); it does not yet draw the women larger.

### What a lost game connection looks like from the front end (Lich 5.23.0, seen 2026-11-01)

- Both Lichs logged `connection error: Errno::ECONNRESET` and `shutdown requested reason=connection_reset source=game_reader` at 11:40:11, and `getaddrinfo: No such host` for discord.com at 11:40:22, so the machine's own network was failing, not Lich or Lichborne.
- **The front-end socket stays open while Lich drains its scripts.** Lich runs `best-effort shutdown cleanup` first, which took 11.6 s on Sekmeht, whose Lich exited at 11:40:23. The front end sees no disconnect until then; the only sign is `--- Lich: X has exited.` lines.
- **A QUIT sent during that drain logs an error line.** `ShutdownCoordinator.request` keeps the FIRST reason, so `run` raises `orderly user exit requires reason=:user_exit` (`orderly_shutdown.rb:103`), reaching the front end as `--- Lich: error: client_thread: …` (`main.rb:898`). It is harmless: cleanup carries on. Agan's Lich took 54.6 s to exit because of slow scripts and `stopping scripts`.

### Front-end facts from the 2026-11-01 Lich audit (main 6868b5d2, installed 5.23.0)

- **Lich mode needs the front end to answer the game's first bytes.** A proxied front end's handshake isn't followed by anything from Lich (`main.rb:~847-861`; its own paths send `<c>` twice), and `start_wrap_thread` sends `look` after 6 s with no data if autostart hasn't happened (`games.rb:573-581`). Hence `[(unknown script)]>look` in the session log at every login. Genie sends a blank line 1 s after its first row (`Genie4 Core/Game.cs:1031-1034`), and `do_client` forwards a blank line to the game (`global_defs.rb:2301-2325`).
- **A QUIT is not immediate since 5.19.2.** `client_thread` matches it (`ShutdownIntent.user_exit_command?`, `main.rb:884-886`) and runs the orderly shutdown first: script drain (20 s poll bound plus inline `before_dying` hooks, `shutdown_script_drain.rb:13-16`), `Vars.save`, then the QUIT to the game, then up to 10 s waiting for EOF (`orderly_shutdown.rb:115-120`). The front-end socket closes last, so that close is the real "the account is free".
- **Lich's room subtitle arrives after the compass** when `;display lichid` or `uid` is on, for the room you're already in, and `(**)` marks a room with no uid (`room_number_display`, `process_room_display`, `games.rb:~1680-1700`).
- **Lich's mono output can open and close on one line:** `<output class="mono"/>Room Number: 2522<output class=""/>` (`room_styled`, `games.rb:~88`).
- **Lich's cut-line rejoin runs first** (`clean_serverstring`, `games.rb:1604`), and its atmospherics filter can prepend a `<popStream>` to a whole refusal (`games.rb:~217`).
- **A percWindow refresh can have no pushStream:** the clear, then plain rows, sometimes after other lines, up to the prompt. ProfanityFE's `rich_perc_refresh_spec.rb` says it depends on the Lich build; lich-5's `dr_legacy_hide_whisper` fixture has it too; 0 of 2,832 clears in the 2026-11-01 captures.
- **Attach `auto` reads the file, not the process:** a headless Lich started before an update still runs the old code, and v5.22.0's `handle_detachable_client` has no capability branch (`global_defs.rb:2183-2193`), so the line would reach the game (B587).
- **`TIME` and `WEATHER` replies, verbatim (Agan, 2026-11-01):** `It has been 458 years, 60 days since the Victory of Lanival the Redeemer.` / `It is the 2nd month of Ka'len the Sea Drake in the year of the Amber Phoenix.` / `It is currently spring and it is early morning.` / `You're positive it's 6 roisaen after the Anlas of Hodierna's Blessing.` Then `You glance up at the sky.` + `The sky is very cloudy.` outdoors, or `That's a bit hard to do while inside.` Both can interleave with a running script's lines.
- **DR's glance wording today:** `You glance down to see a steel spike in your right hand and nothing in your left hand.`
- **The speakers in a thought:** `[General] Your mind hears Chauntille thinking, "…"` and LNet's `[DRPrime]-DR:Rairk: "…"`. `[Name] "…"` appears in mock.xml but in none of these captures.

### Delivery stalls and a VPN (measured 2026-11-01)

- **The measurement needs no rebuild:** every `<prompt time="N">` carries the game server's clock, and a Capture XML line carries its receipt time, stamped in main before the parser. Receipt minus server time, relative to the session's minimum, is how late the line came. `time` is whole seconds, so up to about 1 s of it is rounding. `tmp-v0210-rich/lag3.cjs <Character>` reports it per capture session.
- **With NordVPN's NordLynx tunnel connected:** stalls over 2 s, worst 3.4–4 s, spaced at about 20, 40 or 60 s: Squabbles 41 in 22 min, Vinari 36 in 24 min, Sekmeht 16 and Agan 10 in the same 7 min. About 4 s of silence, then a backlog arriving together. Agan's 10 all lined up with Sekmeht's within 250 ms (7 within 3 ms). Two separate Lich processes and sockets, so neither Lich nor any one command is the cause.
- **With the tunnel off:** zero stalls in 10.5 minutes on both characters, with their scripts running, worst 1.2 s. `health`, `exp` and `look` got their first line back in about 90–230 ms, from the send stamps.
- **The player's view:** a command seems to hang while other text keeps coming. In the case captured, lines made over about 3 s arrived within half a second, then the command's reply. The reply wasn't slow on its own; it was behind the queue.
- **Not proven:** this is one session each way, not a repeat with the tunnel back on, and the cause inside the tunnel or NordVPN's software is unknown. Parse time is ruled out (microseconds, and the stamp is before the parser). Only NordLynx on Windows was seen; other VPNs are untested.

---

## Map data — Lich's map JSON, the dr-scripts data files, Genie's files and the wiki's zone grid (verified 2026-11-19)

Measured on a live install for the Graph map (DESIGN §19.20): `C:\Ruby4Lich5\Lich5\data\DR\map-1794921881.json` (18,981 rooms), `C:\Ruby4Lich5\Lich5\scripts\data\`, and the GenieClient/Maps download (93 zone files, 19,324 nodes).

### Lich's map JSON: what each field really holds

- **Fields and how often they are present** (of 18,981 rooms): `id`, `wayto`, `timeto` on all; `title`, `description`, `paths` on all but a handful; `uid` 15,762; `location` 14,769; `image` 13,982 (`image_coords` 13,974); `tags` 4,314.
- **`timeto` values are not all numbers.** 43,712 numbers, 2 nulls, and **98 strings that are Ruby snippets**, for example `;e (DRStats.guild == 'Thief' && DRSkill.getmodrank('Athletics') >= 25) ? 0.2 : nil` and `;e unless UserVars.riverhaven_password then nil else 3 end`. Lich evaluates them at route time. A front end that runs no scripts cannot know those times. The largest plain number is 6,000.
- **`wayto` values are commands, or Ruby.** 1,085 of 43,186 start `;e` (a StringProc: ferries that call `bescort`, swims that strip armour first).
- **The default step is 0.2 seconds**, so Lich's `go2` covers about five rooms a second and a whole town is under ten seconds across.
- **`image` names carry the WIKI (Ranik) map number**, in two styles: `Forfedhdar, 121, Boar Clan.gif` and `zoluren-13-ntr_and_dirge-1377283850.png` (also `forfedhdar-map124-…`). Some carry no number (`Ilithi, Shard.jpg`, `Qi, Merkresh-1.png`). `harajalmap96.jpg` is not map 96's number space (Hara'jaal is wiki 106): don't parse that style.
- **`location`** is a fine-grained area name (229 distinct: "The Crossing", "Road to Horse Clan", "Ratha, Tiers One and Two"), or just the province name, or absent (4,212 rooms).
- **`tags`**: 1,799 distinct. Mostly forage items; about 300 hunting-ground keys with underscores (`plague_wraiths`); services (`bank`, `gemshop`); and bookkeeping to ignore (`meta:mapname:…`, `meta:mapcategory:…`, `lich-map-no-uid-room`).
- About a quarter of rooms have no image and only a province for a location, so they cannot be placed in the world on their own.
- **The map holds stale copies of some rooms** (found 2026-11-19). Shard's "First Bank of Ilithi, Coin Exchange" is room 19280 (uid 2014102, location Shard) AND room 19281: same title, same description, no `uid`, no `location`, and a single link west to the bank, which links east to BOTH. A copy like that can never be the room the game reports you in. A copy can also carry the room's OLD description: the Shard Consulate's Silk Strings is 15405 (uid 2015306, today's wording) and 12855 (no uid, "Unfurled song scrolls cover dark oblong tables…"), and the foyer 12850 lists BOTH under the same command `west`. **Two `wayto` entries with the same plain command from one room means one destination is stale**, since a command can only take you one place. Anything that matches rooms by title and description will see an exact copy tie with the real room; prefer the one with a `uid` only when the other is an exact copy (its descriptions and its links are a subset of the real one's), since two genuinely different rooms can also look alike.
- **Same-named rooms side by side are normal.** Kirm Morzindu has 20 "Observation Box" rooms, one behind each oak and birch door, each with its own `uid`; roads have runs of identical names ("Eastern Fields, Roadway"). The step (`go oak door`, `southeast`) is what tells them apart.

### `go2` from a front end: what it does at the edges (go2.lic 2.6.0, read 2026-12-04)

Read from the installed `{Lich}/scripts/go2.lic`, and seen live in Sekmeht's game window. These decide how Lichborne's go2-then-walk routes are built (DESIGN §19.20, "Routes").

- **go2 cannot start from a room Lich's map doesn't have.** `unless (start_room = Room.current)` → `echo 'error: your current room was not found in the map database'` then `exit` (go2.lic:1820-1823). So from such a room something else has to walk you to a known room first.
- **A go2 to the room you are standing in does nothing and reports nothing a client can wait on.** It prints `[go2: you're already here...]` and exits (go2.lic:2264-2266 for a list of targets; the same text at :2000). No command goes to the game, so no room event follows. Seen live: `>;go2 8217` → `--- Lich: go2 active.` / `[go2: input: 8217]` / `[go2: you're already here...]` / `--- Lich: go2 has exited.` A client that sends go2 and then waits for an arrival must not send it for the current room.
- **`;kill go2` stops it** (it is an ordinary Lich script); Lichborne's ■ sends that during a route's go2 leg.
- **go2 asks before a long trip, but only for some targets** (2026-12-05). A room number never asks (`confirm = false`, go2.lic:1996), nor does a custom target (:2254). A tag (the branch at :2420, its check at :2443-2446), GemStone's guild (:2280-2283) and its locker (:2415-2418) set `confirm = true` when the trip is `CharSettings['confirm_distance']` rooms or more (default and minimum 20); a title or description search with a single match always does (:2458). Then go2 prints the destination and "To go here, unpause the script. To abort, kill the script." and `pause_script`s (:2714-2718, :2785-2790): a front end that sent the go2 sees nothing happen. `--disable-confirm` (bare: this trip only, :1567) skips it, and is read as an option, never as part of the target (:1535-1644). `--disable-confirm=on` makes it permanent, which a front end must not do for the player.
- **A tag is a target** (2026-12-05). go2 joins its arguments into one string (go2.lic:1644) and tries, in order: a room number (:1990), your own go2 custom targets, matched case-insensitively (:2241), GemStone's `guild` / `guild shop` / `locker` (:2255, :2285), then **any room's exact tag**, case-sensitive (`iroom.tags.include?`, :2420-2421): the NEAREST room with that tag, by `dijkstra` from where you stand, with the same "you're already here..." exit when you're in one. So `;go2 muspar'i bank` works as written (spaces and quotes included), and a tag that shares a custom target's name goes to the custom target. Lichborne's room-card tag links send the tag exactly as Lich's map stores it.
- **How a script's end shows up** (Lich's own source, read 2026-12-05). When a script stops, Lich prints `--- Lich: <name> has exited.`, or `--- Lich: <name> was killed. (<source>)` when something else killed it, with `custom/` before the name for a script from the custom folder, and nothing at all for a script started quietly (`unless @quiet`, lib/common/script.rb:2739-2744). `;kill <name>` on a script that isn't running answers `--- Lich: <name> does not appear to be running! …` (lib/common/client_commands/builtins.rb:70-84); a bare `;k` / `;kill` / `;stop` with nothing running, and `;ka` / `;kill all` that kills nothing, answer `--- Lich: no scripts to kill` (:23-27, :47-52). Lichborne reads the go2 forms to know a go2 it sent has finished (DESIGN §19.20, "Routes"): a tag go2 or Find's Go has no room number to watch for, so this line is the only sign. `;go2` is started normally, so its end line always shows.
- **Arrival is only visible as a room number.** go2 prints no "arrived" line a client can rely on, so Lichborne watches the game's room number (`<nav rm>`, or the subtitle's number) for the target room's `uid`. A Lich room with no `uid` therefore can't be waited on: on the 2026-12-04 map, 1,095 of the 16,143 rooms the Graph bridge matched to Genie's maps have none, and the planner never uses one as an intermediate stop.

### dr-scripts' training lists, as data (read 2026-12-05)

From the installed `{Lich}/scripts/data` (dr-scripts). What the room card's Training row is made of, and what the names mean:

- **`attunement_rooms` / `perceive_health_rooms`** (base-town.yaml, per town) are room lists for dr-scripts' `attunement` script: "Array of roomnumbers to do attunement in" / "…to do perceive health in" (base-help.yaml:171, :936). Langenfirth's perceive-health list starts with 3353 (Blufe Path) and its attunement list is Therenborough's (`*theren_attunement`, base-town.yaml:964).
- **`practice_options`** (base-athletics.yaml) are climbing practice spots: `key: { id: <room>, target: <what you climb>, hide }`. The key ("bin_oak_tree") is dr-scripts' own label; `target` ("oak tree") is what you climb.
- **Ranges live in comments**, in two shapes: a closed range above one entry (`# Silverwater Ladder on Ledge 350-500`), and, once, a per-tree line above four entries (`# oak: 30-?  birch: 30 - ?  Pine: 140-?   Fir: 250 - ?`, Therengia). Others are open or free text (`# South of Shard - Coriks Wall (525 - ?)`).
- **base-crafting.yaml** is per craft (`blacksmithing`, `tailoring`, `shaping`, `carving`, `remedies`, `artificing`) and per town. `npc-rooms` is where `workorders.lic` looks for the craft's NPC (`find_npc(info['npc-rooms'], info['npc_last_name'])`, workorders.lic:275); `stock-room` / `tool-room` / `part-room` and the finisher, polish and catalyst rooms are where the crafting scripts buy (`DRCT.order_item(room, number)`, e.g. arrows.lic:99, craft.lic:227); `idle-room`, `trash-room` and `bingots-room` are the scripts' own waiting and dropping places. A key holds one room or a list. `deeds` gives one room per town to buy crafting deeds.
- **base-healingherbs.yaml** (`herb_stocks`, per town, a list of `{name, room, price, …}`) and **base-consumables.yaml** (per town, `{name, room, price, …}` by item key) say what a shop sells. The price is what the shop asks, in its province's own coin (Sekmeht).
- **base-ingredients.yaml** is not a shop list: it names where to gather alchemy ingredients (Willow Walk, Garden Path for the Crossing). Not shown.
- **base-art.yaml** (`art_options: [{room, targets}]`) is for `study-art.lic`, which walks to each room and `study`s each target, training Appraisal or Scholarship (its `skill` argument).
- **Room numbers hide in every number field.** A blind scan for numbers that are valid Lich room ids also hits prices, ranks and sizes (base-constellations, base-spells, base-recipes, base-picking); only keys named for rooms (`room`, `id`, `*-room(s)`, `anvils`…) are rooms.
- **base-sigils.yaml and base-capture.yaml use Ruby-only YAML tags** (`!ruby/object:OpenStruct`, `!ruby/regexp`) and don't load with a plain schema.
- **A data mistake:** `bin_birch_tree` has `target: oak tree`, the same as `bin_oak_tree` (base-athletics.yaml, the Therengia block). Worth reporting to dr-scripts.

### Indoors or outdoors, from the exits line (measured 2026-12-05)

DragonRealms words a room's exits by where you are: **"Obvious exits:"** indoors, **"Obvious paths:"** outdoors, **"Ship paths:"** on a ship's deck. Lich's map keeps that line per room (`paths`), so it answers indoors/outdoors without the game (Da'Maps used it; Lichborne's room card does too, `roomEnvironment` in mapTypes.ts). On the DR map `map-1796079110.json` (18,828 rooms): 8,210 "exits", 10,569 "paths", 14 "Ship paths", 27 whose stored lines disagree and 8 with none (why they disagree is not known).

### Da'Maps (Damiza's `.damap` maps), as data (measured 2026-12-04, download 194d387)

Not Lich, but the same kind of fact: what the files really hold. From `{userData}/DaMaps` after an Update (github.com/Kaesken/Da-Maps).

- **116 maps, 22,479 rooms** (Genie's set: 93 maps, about 19,000). They are a reworked copy of the Genie maps: side maps are folded into their towns and listed in `includes` (the Crossing holds Market Plaza, the Amusement Pier, Jadewater and the Temple; the Northern Trade Road holds six), and rooms were added and moved. In the Crossing, 1,037 of Genie's 1,060 rooms have the same id and position.
- **A map is identified by its link name (`file`), which is often an OLD Genie file name**, not the map's name: "Shard to Gondola Area" is `Map66_STR3.xml`, "Ker'Leor, Fornsted, and Hraval" is `Map41_Marauders.xml`. Doorways (`linksTo`) name the target by link name. On this download all 390 resolve (10 through `includes` or the `Map<id>_` prefix); an earlier one (889c05a) had 38 that didn't.
- **Ids are Genie's zone ids where the map came from one**, with `~1`, `~2` on later copies of an id (three "Soul of Maelshyve", two "Siksraja"). One map is still named "Untitled Map" (link name `Fenvol's_Folly.xml`).
- **No room carries a hand-set `lich` number** (the field exists for when the automatic match is wrong).
- **Floors:** 25 maps have more than one; all have a ground floor (z 0); Riverhaven (-2, -1) and Shard (-1) go below ground; 7 maps have a level that holds only a doorway marker.
- **Paintings (`art`)**: 4 maps so far (the Crossing's 7 floors, Shard's 3, Segoltha River, Aesry Surlaenis'a), each a `.webp` in the repository's `art/` folder placed in map units (`x`, `y`, `scale` pixels per unit). The Crossing's ground floor is 4,659 × 4,686.
- **Matched to Lich by the Graph bridge** (a tie stays unmatched): 81.1% of rooms (Genie's set: 85.1%).

### The dr-scripts data files (`{Lich}/scripts/data/base-*.yaml`)

These are what dr-scripts uses to find things. They name **Lich room ids**. They are Ruby (Psych, YAML 1.1) files: anchors (`&crossing_nexus`), `<<: *anchor` merges, and numbers written `19_242`. Load them with a YAML 1.1 schema plus the merge tag. The same holds for the per-character profiles in `scripts/profiles/` (`{Character}-setup.yaml`). **A repeated key is not an error to Ruby: the last value wins** (verified 2026-12-20 with Ruby4Lich5's Ruby: `YAML.safe_load("a: 1\na: 2", aliases: true)` gives `{"a" => 2}`, and `<<: *x` merges apply), while js-yaml refuses one unless loaded with `json: true`; Lichborne's profile save check uses that option for this reason (B621).

| File | Shape |
|---|---|
| `base-town.yaml` | `Town: { service: { id, name? } }`, plus lists (`attunement_rooms: [ids]`) and groups (`guild_leaders: { Guild: { name, id } }`). `currency` is not a place. |
| `base-hunting.yaml` | `hunting_zones: { key: [ids] }`, `escort_zones: { key: { base, area, enter } }`, `hunting_areas_by_town: { Town: [keys] }`. **The rank range is only in a comment** above each key (`# https://elanthipedia.play.net/Rat   0-30`), sometimes two comments for two creatures. The file's header gives the format: the wiki address, then the range right-aligned to column 80 ("If unknown, use a ?"), then "Additional Info" lines. **Those info lines can end in a number pair that is not the range** ("range is a guestimate based on criter level 70-74", "creature level 107 - 111", "known to get stuck with 250-300+"), so read a range only from the address line or one set off by two or more spaces (measured 2026-12-27 on the installed file: 325 ranges on address lines, 7 on aligned lines with no address, 6 grounds with a second number pair in a note; 327 of 370 grounds have a range). The header says only "rank range": it does not say which skills. One ground is 0-2000 (`mechanical_mice`, "Flex creatures"). Keys can hold a hyphen (`red-gold_atiket`). 212 grounds carry info lines (who may enter, what the creatures do, a province for escort zones). |
| `base-forage.yaml` | `foragables: [{ item, rooms: [ids] }]` (about 600 KB). |
| `base-shrines.yaml` | `shrines: { Town: [{ location, start_room, path_in?, push }] }`. |
| `base-mining.yaml`, `base-lumber.yaml` | `mining_buddy_rooms` / `lumber_buddy_rooms: { area_key: [ids] }`. |
| `base-athletics.yaml` | `athletics_options: { town: [{ room, targets }] }`, `practice_options: { key: { id, target } }`, `swimming_options: { key: { rooms: [ids] } }`; skill ranges in comments. |

Measured: 1,141 entries across the seven files (459 town services, 370 hunting grounds of which 326 have a readable range, 132 forage items, 84 shrines, 23 mining and 40 lumber areas, 33 practice spots). 148 of 108,524 listed room ids are not in the map file.

**Other files that name rooms** (surveyed 2026-11-20, 33 files in the folder; corrects an earlier note that stealing and crafting list no places):

| File | Rooms |
|---|---|
| `base-healingherbs.yaml` | `herb_stocks: { Town: [{ name, room, price, size, stackable, quantity }] }`: herb shops and what they sell (87 entries) |
| `base-consumables.yaml` | `Town: { key: { name, room, price, … } }`: arrows, bolts, rocks and supplies (40); the key is generic (`arrow`), the `name` per town (`boar-tusk arrows`) |
| `base-theurgy.yaml` | per town: `herb_shop`, `wine_shop`, `incense_shop`, `oil_shop`, `flint_shop`, `parchment_shop`, `altar`, `bath`, `favor_altars: { Immortal: { id, adjective } }`, forage and sirese spots (166 ids); top-level `immortal_to_aspect` and `aspect_to_primer` tables; a `_P5 Shared` section that towns reuse is not a town |
| `base-crafting.yaml` | per craft, per town: `npc-rooms`, `anvils`, `crucibles`, `grindstones`, `stock-room`, `repair-room`, `finisher-room`… (keys with hyphens) |
| `base-art.yaml` | `art_options: [{ room, targets }]` (7) |
| `base-stealing.yaml` | `:stealing_options: [{ town, item, item_in, room, … }]`, with difficulty bands per rank (318 items, 741 room fields) |

In `base-town.yaml`, six towns have stat keys (`strength`, `agility`, …) holding `{ outer_room, inner_room }`; what those rooms are for isn't said in the file. `base-picking` has no rooms. **`base-capture.yaml` and `base-sigils.yaml` use Ruby-only tags** (`!ruby/regexp`, `!ruby/object:OpenStruct`), so a YAML 1.1 loader can't open them at all.

**A player's own copy wins** (lich-5 #1431, July 2026; `lib/common/setup_files.rb` `get_data_glob_patterns`): `get_data` globs `scripts/data/custom/` BEFORE `scripts/data/`, and the first file found for a name wins, so a whole file in `custom/` replaces the standard one for that player's scripts (no merging). A front end reading only `scripts/data/` shows what the standard file says, not what the player's scripts use.

### Genie's map files

- **Genie's file number is NOT the wiki's map number.** `Map127_Boar_Clan.xml` is wiki map 121 (wiki 127 is Raven's Point); `Map126_Hawstkaal_Road` is wiki 119/120; `Map41_Ker'Leor_Fornsted_and_Hraval` is wiki 43–45; `Map58_Acenamacra_Village` is wiki 61b; `Map90e_Basalt_Isle` is wiki 90f. Many do agree (1, 30, 47, 67, 99), which is what makes the mismatch easy to miss. To go from a Genie zone to a wiki map, go through the Lich rooms it matches and read their `image` names.
- **`Map998_Transports.xml` is the hub for every ride.** Its nodes form separate groups, each one vessel, and each group's boundary nodes (note = another zone's file) are that vessel's ports of call. Measured groups: Lybadel (Riverhaven, Ratha, Aesry), The Halasa Selhin (Ratha, Pokekehekepi, Aesry), The Skirr'lolasu (Ratha, Crossing), Gondola, Her Opulence (the Riverhaven ferry), The Desert Wind (the sand barge), Kertigen's Honor (the Segoltha ferry), Theren's Star (the Langenfirth barge).
- **Towns share building names.** Every Traders' Guild has an "Auction Foyer" and "Auction Hall", and Lich's map may hold only one town's copy. A room title, even a unique one, does not identify a room.
- Zones that barely match Lich's map: ones Lich hasn't mapped (Soul of Maelshyve, The Arch) and mazes of identical rooms (Pokekehekepi has 73 "Pokekehekepi korgi" rooms).
- **How well the two maps agree** once rooms are matched by title, description and neighbours: 84% of Genie rooms have a Lich room; 95% of Genie's links between matched rooms are also Lich links; 94% the other way.

### Elanthipedia's zone grid and travel map

- **Zone map** (`/Zone_map`): an 11 × 11 grid, columns and rows numbered 0–10, **origin bottom-left**, 42 squares lettered A–PP, each "about 100 miles". Muspar'i is (1,10), Crossing (6,5), Shard (4,1), Corik's Wall (4,0), Aesry (10,7), Fang Cove (10,1). Each square lists its wiki map numbers; some maps are split across squares ("portion": 31, 34, 41, 120, 121, 9b). The page's distance rule is `d = floor(sqrt(dx² + dy²))`, used for teleports, the astral plane and familiars. The page says the data is "based on player observation" and "only an approximation", and carries an update-for-DR3 banner.
- **Travel map** (`/Travel_map`): a not-to-scale diagram whose image map links each box to a wiki map (so it doubles as a town → wiki-map-number table), plus a table of how to reach about 45 places. Its key: plain line = walk; blue = needs real Athletics (Faldesu about 120, Jantspyre about 150, Segoltha about 350, the Velaka crossing); yellow = a vessel, usually paid; grey = a time-based choke point. (The Genie maps team's `travel.cmd`, below, uses about 200 for the Jantspyre's north crossing and about 90 for the south.)
- **Official maps** (`/Simutronics_Maps`, `/Official_color_map`): Simutronics' copyright, "commercial use forbidden". The 2015 colour map (1500 × 1383) agrees with the grid to within about a square and a half for every place checked. The older "Ports of Call" map disagrees with it on Horse Clan (beside Leth Deriel on the old map; far south-west on the new map and the grid): trust the newer map and the grid. The sepia "Five Provinces" map is the only one that draws province borders.
- **The Ports of Call map lines up with the colour map** to within two-thirds of a square on 17 shared towns (a least-squares fit, 2026-11-20; largest Langenfirth 0.66 and Arthe Dale 0.53). It names places the colour map doesn't: Faldesu Delta, Bay of Nenashyo and Twinsoul Bay (east of Leth Deriel), Wingtip Cove, Whitewing Bay, White Cove, The Neck, The Wolf's Maw, The Brine Mare (Ilithi's south-east coast), Sawstwar Lake (west of Ain Ghazal) and the Dragon Spine.
- **The province drawings are pictures, not maps.** Sekmeht's five sepia province drawings (2026-11-20) agree with the game on direction almost everywhere, but the Ilithi one draws Chyolvea Tayeu'a far WEST of Shard. The Genie "Shard to Gondola Area" map (Map66) puts its 34 Chyolvea rooms north-east of Shard's gates, near the gondola, and the colour map and the wiki grid (square V) agree.

### Places checked with Sekmeht (2026-11-20)

- **Tref Bain and Tref Dinta are two places.** Tref Bain (Elanthipedia, Qi'Reshalian cities): an island "off the east coast of Leth Deriel and the northeast of Acenamacra", claimed by Qi'Reshalia, population about 10,000, outsiders not allowed beyond the docks of its port **Landfall** (also on the wiki's city list). Tref Dinta has no wiki page; it is the Zoluren town just south of Leth Deriel on the Southern Trade Route, right at the Zoluren–Ilithi border (Sekmeht). Lich's map files 3 "Tref Dinta" rooms under location Zoluren with no image; Genie has a "Tref Dinta" map and Tref Dinta rooms on "Southern Trade Route Part 2". The 2015 colour map labels Tref Bain on the coast between Silverclaw Hub and Acenamacra, which doesn't match the wiki's "island north-east of Acenamacra"; Sekmeht's call: follow the wiki. The Crossing's "Landfall Jetty" and "Landfall Dock" are a different Landfall.
- **The Zoluren coast** (Sekmeht): it comes in on inlets toward the Crossing (Segoltha Bay) and near Leth Deriel (the Bay of Nenashyo), "this is why Acenamacra has a dock".
- **Elanthipedia's `Category:Cities`** (last edited 2007): 65 pages in six province subcategories (Albarian 7, Forfedhdar 6, Ilithi 7, Qi'Reshalian 7, Therengian 11, Zoluren 8; 19 are in no subcategory). Of the 26 that Lichborne's world doesn't place: the 7 Albarian cities are another continent; Su Helmas "can not be accessed as a common location" (its page); Mir'Kazeril is a lore city "deep in what is now the Reach" that was destroyed; Vela'tohr Valley is in the Boar Clan Genie map (Lich maps 129 and 133–136, grid square EE); The Enclave is in Hara'jaal; Jeihrem's Burrow is with Basalt Isle (Genie spells it "Jeihrem's Barrow"); Berdna, Elirach, Gardul, Greystar Commune, High Hold, Karadel, Nenav Dalar, Odcoru, Sa'leng Upen, Teil Minavsel, Tifflan and Yuc Cugis have no room in Lich's or Genie's map data (Odcoru appears only as a shop, "Cefrit of Odcoru", on the Langenfirth to Siksraja map). "Sunfell Hub" is most likely Sunfall Hub.
- **Elanthipedia's `Category:Geography`**: 16 subcategories (Cities 65, Docks 51, Drylands 9, Forests 13, Geological Formations 4, Islands 21, Land masses 3, Landmarks 100, Major temples 13, Mines 14, Mountains 19, Provinces 5, Routes 10, Wastelands 5, Waterways 37, Wetlands 10) plus the pages Elanthia and Zone map. The category pages list names only; a place's position is in its own page's prose.

### `travel.cmd` — the Genie maps team's travel script (read 2026-11-20)

`GenieMaps/Copy These to Genie's Scripts Folder/travel.cmd`, version 5.6.3 ("Updated: 10/10/26"; by Achilles, revised by Shroom), 8,261 lines. It routes a character anywhere in DR one step at a time ("in map N, walk to room R, then take the boat"), so the connections are spread through per-province sections (`CROSSING`, `ILITHI`, `THERENGIA`, `FORF`, `QITRAVEL`) rather than listed. Its map and room numbers are Genie's. These are the script's own facts, not checked in game:
- **The gondola splits the world.** You board heading north from map 62 (Southern Trade Route Part 2) and heading south from map 66 (Shard to Gondola Area). Destinations north of it: Zoluren, Therengia and Qi'Reshalia; south of it: Ilithi, Forfedhdar, Aesry and Fang Cove.
- **Ferries board from** maps 1, 7, 30, 35, 40, 41, 47, 48, 60, 90, 106, 107, 108, 113, 150 and 998. It knows 22 vessels by name, among them Her Opulence, Hodierna's Grace, Kertigen's Honor, His Daring Exploit, Northern Pride, Theren's Star, The Damaris' Kiss, The Evening Star, two skiffs, Desert Wind, Suncatcher, Riverhawk, Imperial Glory, the galleys Cercorim and Sanegazat, the Jolas, the Halasa Selhin, Night Sky, Skirr'lolasu, Kree'la, Degan, and the Gnomish warship (to and from Fang Cove).
- **Mammoths:** Ratha → Fang Cove → Acenamacra is "the primary method for non-premium users". The Elanthipedia Travel map, and Lichborne's route note, say "estate holders"; one of them is out of date.
- **Shortcuts by Athletics** (its defaults, "conservative"): the Jantspyre north about 200 (180 at best), south about 90; the Velaka Desert to Muspar'i 780 or more ("the hardest shortcut in the game"); a Thief-only tunnel from the Crossing to the Southern Trade Route.
- **Platinum portals** in nine cities: Crossing (map 1 room 484), Aesry (99/115), Shard (67/455), Mer'Kresh (107/273), Riverhaven (30/331), Ratha (90/468), El'Bain's (40/254), Muspar'i (47/97), Hibarnhvidar (116/188).
- The M'Riss–Langenfirth airship isn't in The Fallen (TF).

### The Genie maps team's other helper scripts (read 2026-11-21)

The same folder ships 14 small scripts that `automapper.cmd` runs for one awkward step (a map arc's `move="script name"`). Lichborne's Genie walker (`genieWalk.ts`) does the simple ones itself and, for the rest, stops in the room before and says what the script would have done. What each one does, from its own text (not checked in game):
- **`sharddetour`**: Shard's gates are shut at night to non-citizens. Inside (Genie map 67, from gate rooms 1, 43 or 199) it walks round to another gate; outside it comes from maps 66, 68 or 69. With **more than 250 Athletics** it climbs the wall instead: out by ladder or stairway, a step, then the embrasure; in by the wall, a step, then the ladder or stairway.
- **`shardlocksmith`**: `ask malik about kilam`, `order fife`, then `offer 10000000000`; "Malik laughs" means ask again, "You realize to your…" means done, then it waits 9 seconds.
- **`peerchurch`**: `climb tree`, `peer church` (the reply names a direction), `climb trunk`, then that direction.
- **`mistwoodcliff`**: `peer path` ("you would need to head X"), `down`, X, then `nw`.
- **`ggbypass`** (the secret passage near Raven's Point and the Gear Gate): if the room doesn't already show "a gouged stone wall", `turn torch on wall` (or `turn basin on wall` in the cavern), then `go wall`. The wall closes again on its own.
- **`infusionentry`**: a puzzle around Genie room 404. `look sun` and `look star` give your aspect (one of dolphin, panther, cat, ram, cobra, wolf, boar, raven, lion, wren); `turn crank`; at the white tap and the black tap, `pull rope` until each wheel shows your aspect's light or dark image (the script lists all twenty images); `pull lever` until the bier shows your aspect; then `open coffin`, `go coffin`, `close coffin`, and wait out the stun.
- Walked by Lichborne itself: `autoclimbup` / `autoclimbdown`, `sandspit` (`go barrel`, else `go other barrel`), `hibintelligence` (the same with a steel door), `armoire`, `hollowevevine`. (`automoveenterdobeks`, kiss the scorpion and wait out the stun, stays with the player.)
- **`speedtest`** only times `#goto` between rooms 200 apart; nothing for a map.
- The movement subroutine they share has the same retry and mud lines as `automapper.cmd`, which the walker already copies.

---

## 20. DR player settings — FLAG, TOGGLE and SET (started 2026-12-10)

DragonRealms keeps three sets of account-side switches that change what the game sends, and so what any front end can show. This section is the running record of what each one does **to Lichborne**, and what we recommend. Add to it whenever a capture shows a setting's effect; mark every entry **verified** (seen in a capture or the code) or **unverified** (from the wiki's description, not yet tested), and never promote an unverified one without a capture.

**Sources:** Elanthipedia's [Flags](https://elanthipedia.play.net/Flags_command) (last edited 2025-03-13), [Toggle](https://elanthipedia.play.net/Toggle_command) (2026-09-04) and [Set](https://elanthipedia.play.net/Set_command) (2021-02-15) pages, read 2026-12-10; and the game's own `SET`, `TOGGLE LIST` and `FLAG` output in Sekmeht's capture (`Sekmeht@DR_2026-12-10_10-29-18.xml`) and Squabbles' (`Squabbles@DR_2026-12-10_10-58-04.xml`). The two differ on several settings, so each one's effect can be read by comparing their captures from the same day (2 and 4 captures, 1,505 and 2,571 lines).

**Seeing your settings:**
- `FLAG` (alone): a table of every flag with `ON`/`OFF` and a sentence on what the current value does. `FLAG <name> ON|OFF` changes one; names may be abbreviated.
- `SET` (alone): the older flag list; a flag that is off is shown with `!` (`!RoomBrief`). `set <name>` turns one on, `set !<name>` off. The Set page says FLAGS has largely replaced it, and the two lists don't match: `SET` has `StatusPrompt`, `Profession`, `DesignerNotes`, `Death`; `FLAG` has `ShowDeaths`, `Portrait`, `Dialogs` and many more.
- `TOGGLE LIST`: a boxed table; the first column holds `X` (on) or the chosen letter (`W`, `A`, `O`…) and is blank when off. `TOGGLE <option>` changes one.

**Not a game setting:** Wrayth's own `_flag Display Inventory Boxes 1`, which Lichborne sends through Lich once per session to switch off Lich's `inventory_boxes_off` hook (§15, B169). Lich consumes it; it never reaches the game.

### What each setting does to Lichborne

| Setting | Sekmeht / Squabbles | What the game says it does | Effect on Lichborne | Recommendation | Evidence |
|---|---|---|---|---|---|
| `SET StatusPrompt` | on / **off** | "displays status information in front of the prompt" | Prompt letters `!` bleeding, `S` stunned, `P` prone, `R` roundtime, `U` unconscious; the word `DEAD>` while dead (§16). **Unconscious has no indicator tag, so `U` is the only way Lichborne can show it** ($unconscious, the Tableau, the Icon Bar). The other letters repeat indicator tags Lichborne already reads. With it off every prompt is a bare `>` (Squabbles: all 690), so nothing can show unconscious. | **On.** | verified both ways (B426; Sekmeht's and Squabbles' captures 2026-12-10) |
| `TOGGLE HEALTH` | on / **off** | "numeric values for HEALTH and combat messaging" | HEALTH's first two lines gain a percentage (`Your body feels slightly battered. (91%)`); the wound line and bleeding table are unchanged, so the Injuries Doll reads it the same either way (Squabbles, off: all 20 body/spirit lines without the `(n%)`, and her doll read every HEALTH). It does NOT cover an empath's TOUCH: with it off, Squabbles still got `Sekmeht is suffering from an insignificant loss of vitality (4%).` and `(Sekmeht has 96% vitality remaining.)`. Combat lines carry numbers (`lands a light hit (1/23) to your chest`), and **Catch Me Up's damage tally only matches the numbered form** (`DAMAGE_RE` in src/main/sessionLog.ts), so with it off a recap probably counts no hits taken. | **On** (until Catch Me Up also reads the unnumbered form). | HEALTH: verified both ways. Combat numbers coming from this toggle, and the recap gap with it off: inferred, needs a capture of a hit with it off. |
| `FLAG MonsterBold` | ON / ON | "Highlight monster names." | Creature names arrive bold; Lichborne's creature roster, the Tableau's creatures and monsterbold highlights read the bold runs (B117, B560). | **On.** | verified (code) |
| `FLAG ShowRoomID` | ON / ON | "You are seeing approved room IDs when LOOKing." | Puts the game's room number in the room title, `[Title] (12345)`; the Lich Map uses it to find the room by number (Knowledge §16, pitfall #65). Since Lich 5.20 DR also sends `<nav rm>` on every arrival, so it matters less than it did. | On. | verified (code); how much it still adds beside `<nav rm>`: not measured |
| `FLAG Description` | ON / ON | "Display room descriptions." | Off hides room descriptions; Lichborne also hides them itself on the rich stream after `FLAG`. The Genie map's room matching uses the description when titles repeat, so off may make the marker less sure in look-alike rooms. | On, unless you want the screen quieter. | the flag: verified; the map effect with it off: unverified |
| `FLAG RoomBrief` | OFF / OFF | "Display room descriptions in shortened form." | A shortened description may match the Genie map's descriptions less well. | Off. | unverified |
| `FLAG RoomNames` | ON / ON | "Display the name of the room in which you are located." | The room title drives the Room panel and both maps. | On. | effect with it off: unverified |
| `FLAG Dialogs` | OFF / **ON** | "Do not display most dialog boxes." | **Does NOT stop the injuries dialog**: it came every minute with Dialogs off. With it off Sekmeht still got `minivitals` (322) and `injuries` (201); with it on Squabbles got the same two plus the empath's patient window (below), which only an empath's TOUCH opens, so the two captures can't say whether off would stop it. | Either. | verified (Sekmeht 2026-12-10) |
| `FLAG Inventory` | ON / ON | "Display all inventory and container windows." | With it on, container XML flows; Lich's default `inventory_boxes_off` hook used to eat hand tags inside it, which Lichborne disarms (§15, B169). | Either. | verified (B169) |
| `FLAG BattleBrief` / `CombatBrief` | OFF, OFF / OFF, OFF | Shortened battle descriptions (all, or others' only). | Lichborne's combat readers (assess, position/balance/range, Catch Me Up's damage tally) mirror Lich's rules for the full messages; shortened ones may not match. | **Off.** | unverified |
| `FLAG HidePostStrings` | OFF / OFF | "shortens status indicators from room LOOKs and the room window" | The room's player list and the Tableau read each person's state from it ("who is lying down"); shortened indicators may not be read. | Off. | unverified |
| `FLAG HidePreStrings` | OFF / OFF | Removes other players' titles from room LOOKs and the room window. | Names are still read; titles just aren't shown. | Either. | unverified |
| `FLAG ConciseThoughts` | OFF / OFF | "Gweth messages will be longer." (off) | The Tableau's thought capture was verified on the long form only. | Off. | unverified |
| `FLAG BriefExp` / `TOGGLE ExpBrief` | OFF, off / OFF, off | Shorthand in the Field Experience window. | The Experience panel and Overview parse the full skill lines; shorthand may not parse. | Off. | unverified |
| `TOGGLE AimTimer` | `O` (open) / **`D`** (disabled) | Use the Aim Timer window, or Disabled (`D`). | Lichborne's aim timer bar reads the game's `AimTimerDialog`; with it disabled, presumably no aim bar. | Not `D`. | on (`O`): verified, Sekmeht's `Sekmeht@DR_2026-12-10_11-15-48.xml` has 4 `AimTimerDialog`s. Disabled (`D`): unverified, Squabbles never aimed in her captures. |
| `TOGGLE Spell` | (not in the list) / X | "Displays a window for choosing spells when you ask your guildleader about magic." | That list arrives as `<dynaStream id='spells'>` lines and prints in the main window (§ DR protocol — `<dynaStream>`). | Either. | partly verified (B662 background) |
| `TOGGLE TableInv` / `BriefInv` | on, off / off, off | Inventory as a table, or item shorts. | Lichborne doesn't parse the inventory listing. | Either. | — |
| `FLAG LogOn` / `LogOff` / `Disconnect` | ON / OFF | Messages when someone logs on, off, or drops. | Off presumably removes the `logons` stream the Tableau's logon capturer reads. | Either. | unverified: nobody logged on near either character in these captures. |
| Guild-only toggles (`AoE`, `Mana`, `Release`, `Spell`) | absent / present | The list depends on the guild: Squabbles (an Empath, a magic user) has four that Sekmeht's list doesn't. | None. | — | verified (the two lists) |

**The empath's patient window** (verified 2026-12-10, both of Squabbles' captures). A TOUCH opens `<openDialog type="dynamic" id="injuries-10155641" title="Sekmeht's Injuries">`, the number being the patient's id (`<a exist="-10155641">`). It wraps an EMPTY `<dialogData id="injuries">` (only a skin and E/I Wound radio buttons with `cmd="_injury 0 -10155641"`), then sends the patient's parts as `<dialogData id="injuries-10155641">` and a `<progressBar id="health2" text="HEALTH 100%">` with Transfer Vit and Re-Link buttons. Lichborne ignores all of it, which is right for the empath's own body: the inner block has no parts, so the parser emits nothing (the `dialogdata` close in `StormFrontParser.ts` emits only with parts), the parts block fails the exact `id === 'injuries'` match, and `health2` is not a vital id. A future patient view would start from this dialog.

### Best practices so far

- **Turn on `SET StatusPrompt`.** It's the only way the client can know you're unconscious.
- **Keep `TOGGLE HEALTH` on** while Catch Me Up's damage tally needs the numbers.
- **Keep `FLAG MonsterBold` on.** The creature roster and the Tableau depend on it.
- **Leave the brief modes off** (`BattleBrief`, `CombatBrief`, `RoomBrief`, `HidePostStrings`, `BriefExp`). Lichborne's readers, and Lich's, are written for the full messages.
- **`FLAG Dialogs` doesn't matter for the injuries window.**

### Still to learn

Each of these needs a capture with the setting changed, then its row above updated:
- A combat hit with `TOGGLE HEALTH` **off**: does the `(1/23)` go, and does Catch Me Up then miss it?
- `FLAG Description` off: does the Genie map still get room descriptions to match on?
- `BattleBrief` / `CombatBrief` on: what an assess and a hit look like.
- `HidePostStrings` on: the room's player list.
- `TOGGLE AimTimer D`: does `AimTimerDialog` stop?
- `FLAG Dialogs` off: which dialogs does it actually stop?

### The dr-scripts data files as knowledge (read 2026-12-28, the folder and the scripts on this computer)

The files above are also what the scripts KNOW. 32 `base-*.yaml` files were in the folder. What each field means was read in the script that uses it; nothing here was guessed from the key's name.

| File | Shape | What a field means, and where that was read |
|---|---|---|
| `base-town.yaml` | `Town: { currency, exchange: { id, fee }, <service>: { id, name? }, repairers: [{ id, name }], guild_leaders: { Guild: { name, id } }, strength…stamina: { outer_room, inner_room } }` | `currency` is kronars, lirums or dokoras (30 towns: 12 lirums, 10 dokoras, 8 kronars). `fee` is a fraction (0.05; Riverhaven 0.07). The Lich map's `location` for a town's rooms is often the province ("Zoluren" for the Crossing's bank), so a room's town cannot be read from it. |
| `base-herbs.yaml`, `base-remedies.yaml` | `remedies: { external: { part: [names] }, scars: { part: [names] } }` | Parts are `skin, head, limbs, chest, neck, eyes, abdomen, back`; scars are `general, skin, limbs, body, face`. `heal-remedy.lic:79-80` maps arms, legs and hands to `limbs`, eyes to `eyes`, and for scars head, neck and eyes to `face`, chest, abdomen and back to `body`. The script uses the herbs file when the `herbs` setting is on, else the remedies file. All 22 herb names are sold in a shop in `base-healingherbs.yaml`; 5 of the 52 remedy names are. |
| `base-help.yaml` | `setting_name: { description, example, referenced_by: [scripts], specific_descriptions: { script: text } }` | 161 settings with a description, 68 scripts. The key is spelt `decription` in places. Not every setting a script reads is listed. |
| `base-recipes.yaml` | `crafting_recipes: [{ name, noun, type, chapter, volume, work_order, part: [..], herb1, herb1_stock, …, enchant_stock1_name, enchant_stock1, … }]` | 1,288 recipes in 9 types. `volume` is the material one item takes (`workorders.lic:925`). `chapter` is the chapter of the craft's book the script turns to. `herb1_stock` and `enchant_stockN` are shop order numbers, not amounts. Recipe names say "a metal broadsword": the metal is not part of the name. |
| `base-ingredients.yaml` | `ingredients: [{ name, output, ranks, <Town>: room }]` | `ranks` is the Outdoorsmanship needed to forage it (`alchemy.lic:86`). One town key is spelt `Crosing`. 32 of the 36 are also forage items. |
| `base-crafting.yaml` | adds `stock: { key: { stock-name, stock-volume, stock-value, stock-number } }`, `recipe_parts: { part: { Town: { part-room } } }`, `deeds` | `stock-value` is the price of that lot (`taskmaster.lic:1195`); `stock-number` is the order number. 17 of the 32 parts recipes name have a part room. |
| `base-spells.yaml` | `spell_data: { Name: { guild, skill, abbrev, mana_type, cyclic?, ritual?, metamagic?, mana, recast, … } }`, `barb_abilities: { Name: { type, start_command } }`, `battle_cries` | 381 spells. `mana`, `recast`, `minmana`… are how much a script prepares and when it recasts: script tuning, not game facts. One entry spells the key `Skill`. Nothing says what a spell does. |
| `base-textsubs.yaml` | `textsubs: { spells: [{ name, guild, book, tier, type, signature? }] }` | 410 spells with spellbook and tier; 359 are also in base-spells. |
| `base-stealing.yaml` | `:stealing_options: [{ town, item, item_in, room, pawnable, acceptable_min, acceptable_max, trivial_min, … }]` (the top key is a Ruby symbol) | 740 items, 132 rooms. The ranges are Thievery ranks the steal script RECORDED from the game's own "learned…" messages (`steal.lic:235-265, 325-371`): `acceptable` is where it taught well, `trivial_min` where it teaches nothing. 513 have an acceptable range. One town is spelt both `Muspari` and `Muspar'i`. |
| `base-anatomy-charts.yaml` | `first_aid_charts: { Creature: { index, scholarship } }` | 132 charts. A chart can be studied when `scholarship` is at or under the character's Scholarship; the script studies the hardest ones first (`first-aid.lic:75-78`). |
| `base-constellations.yaml` | `constellations: [{ name, circle, telescope, constellation?, pools: { Offense, … }, stats? }]` | 69 bodies. Observable when `circle` is at or under the character's circle (`astrology.lic:207`). |
| `base-theurgy.yaml` | `immortal_to_aspect`, `aspect_to_primer`, then `Town: { <thing>_shop: { id, price }, favor_altars: { Immortal: { id, adjective } }, … }` | A key starting with `_` is a YAML anchor for other towns to merge, not a town. `favor.lic:28` reads the altar's room. |
| `base-picking.yaml` | `picking: { pick_messages_by_difficulty: [17], disarm_messages_by_difficulty: [17], traps: { kind: text }, lockpick_costs: { Town: { kind: price } } }` | The two ladders are the game's own appraisal wording, easiest first. `traps` is the text DISARM IDENTIFY prints for each of 28 kinds. |
| `base-skills.yaml`, `base-mobs.yaml` | `skillsets: { Set: [skills] }`, `guild_skill_aliases`; `undeads: [..]`, `constructs: [..]` | The creature lists are short (6 and 3 names). |

Not knowledge for a player: `base-sigils.yaml` (a `!ruby/object:OpenStruct`, which a YAML reader outside Ruby cannot load), `base-capture.yaml` (holds a `!ruby/regexp`), `base-perform.yaml` (the song a script plays while climbing, by Athletics rank, `athletics.lic:269`), `base-items.yaml`, `base-filters.yaml`, `base-sorting.yaml`, `base-aesthene.yaml`.

Prices in these files carry no coin. Reading all 16 knowledge files took 113 ms the first time (the longest, recipes, 30 ms) and gave 466 KB of plain data.

## The game wikis — Elanthipedia and the GemStone IV Wiki (verified 2026-12-20)

Both are **MediaWiki 1.39.17** with an open `api.php` (search, `action=query`, `action=parse`, `list=categorymembers`). Elanthipedia also runs **Semantic MediaWiki** (`action=ask` works; properties such as "Creature has boxes", "Creature is skinnable", "Defense creature level is", "Forageable name is", "Found in city"). The GemStone wiki has SMW too but few creature properties (mostly foraging and terrain).

| | Elanthipedia | GemStone IV Wiki |
|---|---|---|
| Front page (Sekmeht's choice) | https://elanthipedia.play.net/Main_Page | https://gswiki.play.net/Elanthia (a separate page from its "Main Page") |
| Size (siteinfo) | 119,921 pages, 102,135 articles | 38,454 pages, 17,215 articles |
| Content namespaces | main (29k), **Item** 118 (77k), Weapon 114 (8k), Armor 110 (4.5k), Shield 112 (1k), Title 116 (4k), Post 120 (5k), Category | main (31k), Category |
| Item titles | the item's short description: `Item:Golden silk pouch` | few item pages |
| Creature pages | `{{Critter}}`: MinCap, MaxCap, BodyType, Attack Range, Skinnable, Has Boxes/Coins/Gems, RequiredRanks…; disambiguation pages like "Blood wolf" → "Blood wolf (1)" / "(2)" | `{{Creature start2}}`: level, family, type, area…area8, hitpoints, roundtime. Lich's 627 GemStone creature templates (`lib/gemstone/creatures/*.rb`) carry a gswiki `url:`; 624 resolve |
| Character pages | `{{PC}}` (name, race, gender, guild, instance, status a/d/r = Active/Dead/Retired, relat); `{{Player character}}` (deprecated "in favor of Template:PC", still on about half: 15 of 32 found). Title = the name. Categories "Player Characters" + "Player Prime"/"Player Platinum"/"Player Fallen" (1,631 pages: 1,422 Prime, 92 Platinum, 2 Fallen) | `{{characterprofile}}`: race, culture, culture2, hometown, class, profession, religion, affiliations, word, disposition, demeanor, ptrait, strait, flaw, strength, weakness, habits, hobbies, likes, dislikes, fears, loyalties, friend, spouse, loved, children, instance, town, town2. Title = the name, or "Name (prime)" when names clash; the instance field is often blank. Categories "Player Characters" + "Prime/Platinum/Shattered player characters" (538 pages) |
| Licence | "content at Elanthipedia.com is available under … Creative Commons Attribution-Share Alike 3.0 or later" (Elanthipedia:Copyrights) | "Content … is subject to copyright by Simutronics, unless otherwise indicated"; contributions CC BY-SA 3.0+ (Gswiki:Policy#Copyrights) |

Other verified facts:
- MediaWiki ignores case **only on a title's first letter**: "Stand" and "STAND" are different pages (a lowercased local index matched the wrong one).
- GemStone's professions (Category:Professions): Bard, Cleric, Empath, Monk, Paladin, Ranger, Rogue, Sorcerer, Warrior, Wizard. **Savant** has a page but is marked `{{Not-yet-implemented|profession}}`.
- Game text vs titles (Sekmeht's captures, 828 distinct linked names): 50% have their own page; trimming the head of a long name ("red bear orc raider" → "Orc raider") reaches 70% of names, 89% of what is seen. Of 156 people in those captures, 1 has a character page; of Sekmeht's 41 contacts, 32 do.
- A `titles=` query takes up to 50 titles with `redirects=1` and reports `normalized`, `redirects` and `missing`; with `prop=categories|revisions&rvprop=content|timestamp&rvslots=main` it returns every page's text and categories in the same request (Contacts → Check all is one request per 50 names).

---

## Ollama — the local model server (verified 2026-12-24, Ollama 0.40.25 on Windows)

Not Lich or DragonRealms, but the same kind of fact: what a program Lichborne talks to actually does. Lichborne uses Ollama as its local AI backend since v2.0.0 (`src/main/ai/ollamaProvider.ts`). Everything here was run against Sekmeht's install (`tmp-ollama/probe.cjs`, `ratio.cjs`, `harness.ts`).

- **Address.** HTTP on `127.0.0.1:11434`. A closed port makes `fetch` throw `TypeError: fetch failed` with `cause.code === 'ECONNREFUSED'`.
- **`GET /api/version`** → `{ version }`. **`GET /api/tags`** → `models[]`, each with `name`, `size` (bytes), `details.parameter_size` ("8.2B"), `details.quantization_level`, `details.context_length` and `capabilities` (`completion`, `tools`, `thinking`, `vision`, `audio`, `embedding`). An embedding model lists only `embedding`.
- **The context a model is SERVED at is far smaller than its maximum.** `details.context_length` is the maximum (131,072 for a Gemma 12B); `GET /api/ps` shows what a loaded model is serving (8,192 by default here). `POST /api/show` also has `serving_context_length`.
- **`POST /api/chat` with `stream: true`** answers `application/x-ndjson`: one JSON object per line, `{ message: { role, content }, done: false }`, then a last line with `done: true`, `done_reason` (`stop` or `length`), `prompt_eval_count`, `eval_count`, and `load_duration` / `prompt_eval_duration` / `eval_duration` in NANOSECONDS.
- **`options.num_ctx`** sets the serving context for that request, and **changing it reloads the model** (5 s here; a cold load from disk took 24–44 s). `options.num_predict` caps the answer.
- **A prompt longer than the context is cut silently, from the FRONT, to about HALF the context.** 1,500 numbered lines sent at `num_ctx: 2048`: the model saw only lines 1442–1499 and `prompt_eval_count` was 1,026. Nothing in the reply says so. A caller has to size its prompt itself; comparing `prompt_eval_count` with the expected count is the only check.
- **The cut takes the SYSTEM message with it** (verified 2026-12-25, `tmp-ollama/syskeep.cjs`, `dolphin3:8b`). A system message with a code word and three instructions, then 19,475 characters of user text at `num_ctx: 2048`: `prompt_eval_count` was 1,026 and the model ignored every instruction and just described the text. So an over-long prompt doesn't only lose old lines, it loses what the model was told to do.
- **`prompt_eval_count` is the whole prompt even when Ollama reuses a cached prefix** (verified 2026-12-25, `tmp-ollama/cachecheck.cjs`): the same 7,329-character prompt sent twice reported 2,539 both times (20 s the first time, 0.12 s the second). A repeated request can't be mistaken for a cut one.
- **An 8B model writes commands differently from a 12B one** (measured 2026-12-27, `tmp-sage/realask.cjs dolphin3:8b only=slash`): `dolphin3:8b` put each slash command on a line of its own with no backticks, sometimes inside a code fence, and left out options the question asked for (bold, whole line, regex); the Gemma 12B used backticks and kept them. So anything that depends on backticks must also handle a bare command line.
- **Three habits of a 12B local model worth coding around** (measured 2026-12-27 on `huihui_ai/gemma-4-abliterated:12b`, `tmp-sage/realask.ts`): it sometimes writes a slash command without its slash (`mute add "…"`) even with the reference in front of it; asked WHEN about a line that reads "last seen 2026-11-02 in Shard, East Bridge" it answers with the place; and handed a list of ten places it lists ten names and drops the commands, where a list of four comes back with each command. So: repair commands in code, put the asked-for fact first and in words, and keep lists to about four.
- **Tool calls on a 12B local model** (measured 2026-12-27, `tmp-sage/toolpick.ts`, `huihui_ai/gemma-4-abliterated:12b`, Ollama 0.40.25; `/api/show` lists `tools` among its capabilities). `POST /api/chat` with `tools: [{ type: 'function', function: { name, description, parameters } }]` and `stream: false` returns `message.tool_calls[].function.{name, arguments}`. Fourteen tools, 81 everyday questions, first call only, nothing executed: a right first pick on 64 by a strict key (about 68 read fairly), no question left without a call, 1.35 calls a question, 1.4 s each. **It invents tool names**: on 7 questions it called `lich_borne_contacts` or `lichborne_now` for `lichborne_contacts` / `lichborne_character_now`, so a caller must match names loosely or reject them. **When unsure it calls whichever tool sounds most general** (`lich_character_sheet` for "Who is Binu?", "Why am I bleeding?", "Which moons are up?"). The same choice asked for as JSON against a fixed list (`format` with an `enum`) was worse: 50 of 81, 4.3 s, often nearly every source named. One model, one wording of the tools.
- **`think: false` is accepted by a model with no thinking capability** (`dolphin3:8b`, same run): HTTP 200 and a normal answer.
- **Thinking models** (`qwen3`, Gemma 4): without `think: false` the reasoning streams first in `message.thinking` (a separate field, never inside `content`), and a 120-token cap was spent entirely on it, leaving an empty answer. With `think: false` the answer starts at once.
- **Unknown model** → HTTP 404, `{ "error": "model 'x' not found" }`. **Abort**: aborting the `fetch` stops the stream at once (`AbortError`).
- **Characters per token on real session-log text** (12,000 characters of main-window lines): 2.59 (`qwen3:8b`), 2.58 (Gemma 4 12B), 3.01 (`dolphin3:8b`). Timestamps and tags make game logs tokenise worse than prose; Lichborne budgets at 2.4.
- **Speed on this machine**: prompt reading 500–1,700 tokens a second, so an 8k-context prompt takes roughly 5–15 s before the first word.
- **Loading, keeping and unloading a model** (measured 2026-12-25, `tmp-ollama/warm.cjs`, the Gemma 12B):
  - A `/api/chat` with `messages: []` loads the model and generates nothing: `done_reason: "load"`, 7.1 s with the file already in the disk cache. It honours `options.num_ctx`.
  - Loading took 4.2, 7.1 and 20.8 s on three occasions the same evening, all with the file in the disk cache.
  - **A fresh load with no `keep_alive` expires in 5.00 minutes** (`tmp-ollama/keepdefault.cjs`): the documented default, with no `OLLAMA_KEEP_ALIVE` set on this machine.
  - With `keep_alive: "30m"`, `/api/ps` shows `expires_at` 30 minutes out. A chat at the same context straight after had a `load_duration` of 10 ms.
  - **A loaded model keeps the last `keep_alive` it was given.** After one request with `"30m"`, a chat that sent none reset the expiry to 30.00 minutes again, not to 5. So "stop keeping it" needs an unload, not just leaving the field out. A RELOAD is a fresh load, though: on 2026-12-29 a model someone had set to stay loaded for good served hours of requests that sent no `keep_alive` and kept that setting, then Ollama reloaded it in the middle of a run (its `server.log` shows the load, and no unload request from anyone; why it reloaded was not found), and from then on it expired after the default 5 minutes. So a keep-forever setting is not something to count on surviving.
  - `/api/ps` lists EVERY loaded model, in no fixed order (another program's `nomic-embed-text` was first in the list during a test): find the model by name, never take `models[0]`.
  - Adding `options.temperature` did not reload the model. A preload at another `num_ctx` did (6.5 s), so a preload has to use the context the real calls use.
  - `keep_alive: 0` with no messages unloads: `done_reason: "unload"` in 12 ms, and `/api/ps` is empty. The same request for a model that isn't loaded also answers 200 "unload". An unknown model is a 404.
  - `size` equalled `size_vram` (8.36 GB at an 8k context, 8.05 GB at 4k): the whole model was on the graphics card.
- **A model's own sampling defaults** are in `POST /api/show` → `parameters` (text): the Gemma 12B has `temperature 1`, `top_k 64`, `top_p 0.95`; `qwen3:8b` has `temperature 0.6`, `top_k 20`; `dolphin3:8b` lists none.
- **What temperature changes on a 12B model** (measured 2026-12-25 on the Gemma 12B; small samples):
  - Answers read off reference text (`tmp-sage/tempask.ts`, 10 questions × 4 askings): 33, 33 and 32 of 40 correct at the default (1), 0.2 and 0, with 3.2, 1.4 and 1.0 different answers per question. Lower is steadier, not more correct.
  - **A wrong answer gets steadier too.** Asked for the ranks of a skill that wasn't in a list of skills, the model said "0 ranks" at the default and "1203 ranks" (the neighbouring skill's number) four times out of four at 0. A low temperature doesn't fix a prompt that invites a wrong answer; it makes the wrong answer repeatable, which is how it was found.
  - Extraction notes from a log (`tmp-ollama/notestemp.ts`, 9 runs each): one number that wasn't in the log at the default, none at 0.2. Notes still differed run to run at 0.2.
  - A written recap in a voice (`tmp-ollama/recaptemp.ts`, 3 runs each): facts and invented numbers (none) were the same at the default, 0.5 and 0.2; the persona's own words dropped from 8.7 to 7.0 to 5.3 a recap.

**From Ollama's API documentation (docs.ollama.com, read 2026-12-25; NOT measured here unless it says so).** Listed so they aren't looked up again; try one against the real server before building on it.
- **Cloud models.** A signed-in Ollama also lists models that run on ollama.com ("Inference runs in Ollama's cloud"), named `…:cloud`; `/api/tags` entries carry `remote_model` and `remote_host`. A request for one goes to the local server, which forwards it. `OLLAMA_NO_CLOUD=1` (or `"disable_ollama_cloud": true` in `~/.ollama/server.json`) turns them off. Lichborne never offers or calls one (`assertLocalModel`). No cloud model was on hand, so the field names are the docs', checked only against a stand-in server.
- **Web search and web fetch** (`https://ollama.com/api/web_search`, `/api/web_fetch`) are hosted calls that need an ollama.com API key. Not local; not used.
- **`keep_alive`**: a model stays loaded 5 minutes after its last request by default. Per request: a duration (`"30m"`), seconds, `-1` for always, `0` to unload at once. A request with only `model` preloads it. Lichborne sends `"30m"` only with its "Keep the model loaded" setting on, and unloads the models it loaded itself (measured above).
- **`/api/ps`**: each loaded model has `expires_at`, `size`, `size_vram` and `context_length` (measured here: `context_length` is what the model is served at). `size_vram` below `size` means part of the model is on the CPU.
- **Structured output**: `format` is `"json"` or a JSON Schema object; the reply's `message.content` is that JSON. The docs advise also describing the schema in the prompt and a temperature of 0. They show it without streaming and don't say whether it streams.
- **Tools**: `tools: [{ type: 'function', function: { name, description, parameters } }]`; the reply's `message.tool_calls[]` has `function.name` and `function.arguments` (an object, no call id); the result goes back as `{ role: 'tool', tool_name, content }` after the assistant message. Streams; several calls per turn are allowed. A model lists `tools` in its capabilities (here: qwen3:8b and the Gemma 12B do, dolphin3:8b doesn't).
- **Thinking**: `think` is `true`, `false`, or a level string some models define (`"low"`, `"medium"`, `"high"`); thinking arrives in `message.thinking` before `message.content`. A model that can't turn thinking off uses its lowest level.
- **Embeddings**: `POST /api/embed` with `input` (a string or an array), optional `dimensions`, `truncate` (default true); returns `embeddings` (L2-normalised, so cosine similarity is a dot product). `nomic-embed-text` is installed here.
- **Images**: a message may carry `images: [<base64>]` for a model with the `vision` capability (here: the Gemma 12B and qwen2.5vl).
- **Options the docs list**: `num_ctx`, `num_predict`, `temperature`, `top_k`, `top_p`, `min_p`, `seed`, `stop`. Lichborne sends the first two always and `temperature` where the caller sets one (measured above and below).
- **Usage on the last line**: `total_duration`, `load_duration`, `prompt_eval_count`, `prompt_eval_duration`, `eval_count`, `eval_duration` (durations in nanoseconds), `done_reason` (`stop`, `length`).
- **An answer stopped at `num_predict` ends mid-sentence and says so only in `done_reason: "length"`** (measured 2026-12-29, gemma3:4b, `tmp-ollama/recaplen.ts`). Nothing in the text marks the cut. With a 500-token cap and a prompt that gave no length, the 30-minute Catch Me Up recap was stopped at exactly 500 tokens in 5 runs of 5.
- **How long gemma3:4b writes** (same harness, same notes each run): with no length asked for, 350 to 520 words for a recap; asked for "about 250 words" it wrote 284 to 321, for "about 320" 360 to 419, for "about 380" 316 to 394. So it overshoots a short target by up to a third and holds a longer one. About 1.35 tokens a word (381 words was 500 tokens; 300 words was 422).
- **A closing offer is the model's habit, not the data's**: 6 recaps in 15 ended with a question or an offer to act ("Do you want me to send a healer?"). One prompt sentence forbidding it left 1 or 2 rhetorical questions in 15.
- **Errors**: `{"error": "…"}` as the body, or as a line mid-stream with the status still 200; a stream that ends without `done: true` is incomplete (both already handled). 503 means the queue is full (`OLLAMA_MAX_QUEUE`, default 512).
- **Nothing on the port (measured 2026-12-28, Windows 11, Node 24 fetch to `127.0.0.1`)**: a refused connection comes back in 2 to 50 ms (`cause.code === 'ECONNREFUSED'`), so a computer without Ollama never waits on it. Through Lichborne's real handlers: status 51 ms, `/api/ps` 3 ms, a load 11 ms, a chat 10 ms.
- **gemma3:4b, Lichborne's recommended model (measured 2026-12-27 and 28, `gemma3:4b` Q4_K_M, 3.3 GB on disk, 3.0 GB in memory at `num_ctx` 8192)**: about 1 second per Sage answer on this PC, against about 3 for the Gemma 12B. On the same reference text it scored 76 of 103 on Sage's free-chat questions where the 12B scored 103 of 103, and 77 of 77 on the picked questions (75 or 76 until two packs were fixed: handed three parts of one guide section it answers from the first part it reads, and given "Hunting (off). Group Mode: Town" it answered "Town is on"). What it does that the 12B doesn't: answers with a fragment, picks the wrong item from a list it was given, writes typographic quotes (“ ”) inside commands, puts a Lich semicolon on a Lichborne slash command, says it will do something ("I will open the editor"), and builds an answer from earlier turns of the conversation when the reference text has none (it "summarized" a fight it had only suggested). It answers from whatever is in front of it, whatever the heading says: sending only the lines a question is about took Sage's free-chat score from 78 to about 88 of 103 with no other change. It reads "Bear (4 minutes)" right where it misreads "Bear (4m)" (4 askings of 8 wrong), and it gets "which lasts longest" wrong unless that is stated too. An unrelated block in the same prompt is enough to make it misread a line it reads correctly alone. It follows a stated conclusion well: given "X is busy, not idle" and "what it is doing now: …" it repeated them 15 times of 15.
- **Windows, macOS and Linux (read 2026-12-28, docs.ollama.com/windows, /macos, /linux, /faq; not run on a Mac or Linux)**: "Ollama binds 127.0.0.1 port 11434 by default. Change the bind address with the `OLLAMA_HOST` environment variable" (set with `launchctl setenv` on macOS, `systemctl edit ollama.service` on Linux, a user variable on Windows). Windows: `OllamaSetup.exe`, no administrator needed, runs in the background as a tray application relaunched from the Start menu; Windows 10 22H2 or newer. macOS: drag the app from `ollama.dmg` to Applications; Sonoma (14) or newer; "Apple M series (CPU and GPU support) or x86 (CPU only)", so an Intel Mac runs models on the processor. Linux: `curl -fsSL https://ollama.com/install.sh | sh`; start with `ollama serve`, or as a systemd service named `ollama` (`sudo systemctl start ollama`). `ollama ps` has a PROCESSOR column ("100% GPU", "100% CPU", or a split). Docker Desktop on macOS has no graphics acceleration.
- **On the processor alone (measured 2026-12-28, `options.num_gpu: 0`, `dolphin3:8b` Q4_K_M, i7-11700F, 8 cores)**: load 19 s; prompt read at 57 tokens a second (3,462 tokens in 61 s); answer written at 6 tokens a second. Nothing is sent until the first answer token, so the first byte came after 80 s. `/api/ps` showed `size_vram: 0`. A graphics-card model stayed loaded beside it.
- **Default context**: the FAQ says 4,096 tokens; the context-length page says it depends on graphics memory (under 24 GiB: 4k). Measured here on 2026-12-24 it was 8,192. Either way Lichborne sets `num_ctx` itself.

## Reading Lich's memory from a front end — a quiet exec (read in source 2026-12-25, lich-5 main; the query has not yet been run against a live Lich)

Nothing pushes DRInfomon's values to a front end, but a front end can ask. Sekmeht's example: `;e echo DRSkill.getrank('Athletics')` prints `--- Lich: exec1 active.`, `[exec1: 1750]`, `--- Lich: exec1 has exited.` Lichborne's read is `main/lichbridge/infomon.ts`.

- **`;e <ruby>` and `;eq <ruby>`** start an `ExecScript` (`lib/common/client_commands/builtins.rb:154`, `/^(?:exec|e)(q)? (.+)$/`). The `q` form is quiet: no "active" and "has exited" lines (`script.rb:3401`). `;en name <ruby>` names the exec but has no quiet form.
- **Lich's own stop, hold and resume words** are one command: `/^(k|kill|stop|p|pause|u|unpause)\s(.+)/` (`builtins.rb:70`).
- **Output.** `respond` wraps its text in `<output class="mono"/>` … `<output class=""/>` for a front end with mono and XML-escapes it; `_respond` writes the text as it is (`global_defs.rb:1806`, `:1837`). Both go through `puts_main_stream`, which holds a line back while a game stream is open and then writes it on a line of its own (`class_exts/synchronizedsocket.rb:110`). `echo` in an exec is `respond` with a `[exec1: …]` prefix. A reply meant for the client alone is best sent with `_respond` as one base64 line: no escaping, no mono lines, nothing for the XML parser.
- **An exec is not hidden** (`ExecScript#initialize` sets `@hidden = false`, `script.rb:3458`), so it would show in the script list feed. `hide_me` (`global_defs.rb:151`) hides it, and the feed sends only a list that CHANGED, 0.1 s after the change (`script_list_feed.rb`, `SETTLE`), so an exec that hides itself first and finishes in a few milliseconds never reaches a front end's script list.
- **An upstream hook sees the exec line as typed input** (the pitfall #76 fact), so it is something to send on demand, never on a timer.
- **What DRInfomon holds** (`lib/dragonrealms/drinfomon/`), all plain reads:
  - `DRStats` (`drstats.rb`): `race`, `guild`, `gender`, `age`, `circle`, the eight stats, `favors`, `tdps`, `luck` (-3 to 3), `encumbrance` (the game's words, `ENC_MAP` in `drvariables.rb`), `balance` (an index into `DR_BALANCE_VALUES`, 0 "completely" to 11 "incredibly"), `position` (COMBAT position, -9 to 9, not body posture), `native_mana` (`GUILD_MANA_TYPES`: Barbarian and Thief have none). `name`, `health`, `mana`, `fatigue`, `spirit` and `concentration` are read from `XMLData`. Stats, favors, TDPs, age and circle start at 0 until an INFO has been read.
  - `DRSkill` (`drskill.rb`): `list` is every skill seen, each with `name`, `rank`, `percent`, `exp` (0–34; a skill at 1750 ranks is pinned to 34), `skillset`, `current` and `baseline` (`current - baseline` is ranks gained since the baseline was reset). `rested_exp_stored`, `rested_exp_usable`, `rested_exp_refresh` are seconds. `exp_modifiers` is skill → ranks. `gained_skills` fills only when Lich's exp-gain display is on.
  - `DRSpells` (`drspells.rb`): `known_spells` and `known_feats` are hashes of name → true, filled when the game lists them; `active_spells`, `slivers` and `stellar_percentage` come from `XMLData`'s percWindow parse.
  - `DRRoom` (`drroom.rb`): `npcs`, `dead_npcs`, `pcs`, `pcs_prone`, `pcs_sitting`, `group_members`, `room_objs` (arrays of names); `title`, `description`, `exits` are `XMLData`'s.
  - `DRBanking.my_accounts` (`drbanking.rb`): town → coppers, read from Lich's database on every call, updated when the character deposits, withdraws or checks a balance. Coins: platinum 10000, gold 1000, silver 100, bronze 10, copper 1. Which bank holds which currency: `KRONAR_BANKS`, `LIRUM_BANKS`, `DOKORA_BANKS` in `drvariables.rb`.
  - `Script.list` (`common/script.rb:772`) is every running script, hidden ones included; `Script.running` is the visible ones. A script has `name`, `paused?`, `hidden`, and `vars` (`vars[0]` is what it was started with).
  - `Room.current` (`common/map/map_dr.rb:193`) LOADS THE WHOLE MAP from disk when it is not loaded yet (`self.load unless @@loaded`), which takes seconds. Ask only when `Map.loaded?`. A room has `id`, `location` (the area name), `tags`, `title`, `description`, `paths`, `wayto`, `timeto`, and `outside?` (true when the last `paths` line starts "Obvious paths:").
- **Also in memory, not read by Lichborne yet** (survey of 2026-12-25): `XMLData` (room, exits, `dr_active_spells` as name → roisaen with 1000 for indefinite and 0 for fading, `prepared_spell`, indicators, `assess`), `GameObj.right_hand` / `left_hand` / `inv` / `containers`, `Lich::DragonRealms::Creature.in_room`, `UserVars.list` (dr-scripts keeps `moons`, `sun`, `discerns`, `friends`, `hunting_nemesis`, `account_type` there), `Flags.flags`, and `reget(n)` (recent game lines). Lichborne already has most of these from the game stream itself.
- **Never call from a read-only exec** (from the same survey; of these only `gained_exp` and `Room.current` were re-read by hand, so check a method before relying on this list): anything that sends a command or waits (`DRC.bput`, `DRCH.check_health`, `DRCM.wealth`, `DRCI.wearing?`, `DRCMM.visible_moons` and its siblings, which can start moonwatch and wipe `UserVars.moons`; `waitrt`, `pause`); anything that writes (a `UserVars` setter or `||=`, `Flags.add`, `DRSkill.reset`, `Room.current_or_new`, `Map.load`); and `DRSkill.gained_exp` without its skill argument, `DRSkill.listall` and `echo`, which raise or print.
