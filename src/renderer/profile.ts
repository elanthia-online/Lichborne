// Profiles — the bridge between localStorage (the working copy) and the YAML files (the truth).
//
// The renderer works out of localStorage; this file is what moves that state
// to and from `_shared.yaml` / `{Character}.yaml` on disk (through
// `window.api.read*/write*Profile` — main owns the files). Nothing else
// builds or applies the FULL profile shape; the one other writer is the
// Launcher's read-modify-write helpers, which patch launcher-owned top-level
// fields (favorite/hidden/notes/game/useLich…) directly — and which
// `exportCharacterProfile` must therefore preserve, not clobber (pitfall #26).
//
// THE MODEL: `buildCharacterProfile` SCANS every `lichborne.{character}.*`
// key into the dynamic `state` map, and `importCharacterProfile` writes every
// `state` entry back to its `scopedKey` — so a new per-character setting needs
// NO plumbing here. `buildSharedProfile` is the opposite shape: one explicit
// line per app-wide field, each read FRESH from localStorage by its own loader
// at build time (`overview` is the one that goes through its store instead).
// Adding a shared setting = a `SharedProfile` type entry + a build line + an
// import line.
//
// INVARIANTS (each has a comment at its site):
//  • `exportCharacterProfile` is READ-MERGE-WRITE (B97, v0.8.0): the GameWindow
//    is authoritative for `theme` + `state` ONLY; game / useLich / hidden /
//    favorite / guild / circle / notes are launcher-owned and preserved from
//    the YAML on every save. Don't write `buildCharacterProfile`'s output
//    verbatim.
//  • Schema versions (SHARED 1 / CHARACTER 2) are bumped only for a breaking
//    change, with a migration registered in profile-migrations.ts keyed by the
//    SOURCE version. `runMigrations` returns null for a FUTURE-version file
//    and the import is then SKIPPED with a warning — the YAML is never
//    clobbered by code that doesn't understand it.
//  • Saves are DEBOUNCED (2.5s), one timer PER CHARACTER (`scheduleProfileSave`)
//    plus one for `_shared.yaml`; `flushPendingProfileSaves` fires them all
//    immediately for the before-close path.
//  • The six global rule lists (F37, v0.15.2) live under the virtual `_global`
//    scope and ride `_shared.yaml`, accessed by RAW key here so this file
//    imports no rule modules; the stores re-validate on load.

import type { SharedProfile, CharacterProfile } from './profile-types'
import { loadMyThemes, saveMyThemes } from './myThemes'
import { showToast } from './toasts'
import { scopedKey, normalizeCharacter, GLOBAL_RULES_SCOPE } from './characterScope'
import { sharedMigrations, characterMigrations, runMigrations } from './profile-migrations'
import { loadBulkSets, saveBulkSets } from './bulkSets'
import { loadCommandHistorySettings, saveCommandHistorySettings } from './commandHistorySettings'
import { storedGameMenuMode, saveGameMenuMode } from './gameMenus'
import { coerceGameMenuMode } from '../shared/gameMenus'
import { storedCommandQueueSettings, saveCommandQueueSettings, coerceCommandQueueSettings } from './commandQueue'
import { loadCharacterNoticesEnabled, saveCharacterNoticesEnabled } from './characterNotices'
import { loadCharacterColors, storeCharacterColors, coerceCharacterColors } from './characterColors'
import { loadRoomNotes, storeRoomNotes, coerceRoomNotes } from './roomNotes'
import { getOverviewPersisted, applyOverviewState } from './overviewStore'
import { loadSessionLogSettings, saveSessionLogSettings, DEFAULT_SESSION_LOG_SETTINGS } from './sessionLogSettings'
import { loadAIConfig, saveAIConfig, DEFAULT_AI_CONFIG } from './aiConfig'
import { loadCustomColors, saveCustomColors, coerceCustomColors } from './colors'
import { DEFAULT_RUBY, DEFAULT_LICH, GAMES, coerceRichStream, coerceInstalls } from './lichSettings'
import { loadSimuCoinConfig, saveSimuCoinConfig, coerceSimuCoinConfig } from './simucoinConfig'
import { profileNameOf, profileShardOf } from '../shared/profileKey'
import { keyForLegacyName, rememberLegacyNames, seedLegacyNames } from './legacyProfileNames'
import { LAST_DISPLAY_CHARACTER_KEY } from './settings'

// ── Default game definitions ──────────────────────────────────────────────────
// Written once when creating _shared.yaml; user can edit the file to add more.

// Derived from lichSettings.ts's GAMES table (the single source of truth for
// per-shard ports/flags) so the two can't drift.
const DEFAULT_GAMES = Object.fromEntries(GAMES.map(g =>
  [g.code, { name: g.name, gameCode: g.code, lichPort: g.port, lichArguments: g.lichArguments }]))

// Schema versions for the two profile files. Bumped only when a breaking
// change ships — register a migration in `profile-migrations.ts` keyed by the
// PREVIOUS version (e.g. bumping CHARACTER from 2 → 3 means add
// `characterMigrations[2]` that upgrades v2-shaped data into v3-shaped data).
const SHARED_PROFILE_VERSION    = 1 as const
export const CHARACTER_PROFILE_VERSION = 2 as const

// ── Last session (F62, v0.15.2) ──────────────────────────────────────────────
// "Reconnect last session": the primary window snapshots the live roster (ALL
// windows) here whenever it's NON-EMPTY — non-empty-only so the shutdown drain
// or a manual disconnect-all can never wipe the last good set (a stale offer
// on the launcher is harmless; an emptied one loses the feature). Rides
// _shared.yaml like bulkConnectSeparateWindows.

// `game` since DESIGN §56.7.3: the same name can be on two shards. An entry
// without one (written before) is DR Prime.
export interface LastSessionEntry { account: string; name: string; game?: string }
const LAST_SESSION_KEY = 'lichborne.lastSessionCharacters'

export function loadLastSessionCharacters(): LastSessionEntry[] {
  try {
    const raw = localStorage.getItem(LAST_SESSION_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((e): e is LastSessionEntry =>
          !!e && typeof e.account === 'string' && typeof e.name === 'string')
          // No game: from before profile keys. Its shard is where the
          // migration filed that name (DR Prime when it filed none).
          .map(e => (e.game ? e : { ...e, game: profileShardOf(keyForLegacyName(e.name)) }))
      : []
  } catch { return [] }
}

export function saveLastSessionCharacters(entries: LastSessionEntry[]): void {
  try { localStorage.setItem(LAST_SESSION_KEY, JSON.stringify(entries)) } catch { /* quota — skip */ }
}

// ── Global rules bridge (F37, v0.15.2) ────────────────────────────────────────
// The four cross-character rule lists live at `lichborne._global.*` in
// localStorage (the virtual scope — see characterScope.GLOBAL_RULES_SCOPE) and
// ride _shared.yaml, NOT any {Character}.yaml. Raw key access here (not the
// rule modules) keeps profile.ts free of rule-module imports; the stores
// re-validate shape on load exactly as they do for per-character lists.

function loadGlobalList(suffix: string): unknown[] {
  try {
    const raw = localStorage.getItem(scopedKey(GLOBAL_RULES_SCOPE, suffix))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

function saveGlobalList(suffix: string, list: unknown[]): void {
  try { localStorage.setItem(scopedKey(GLOBAL_RULES_SCOPE, suffix), JSON.stringify(list)) } catch { /* quota — skip */ }
}

// ── Build ─────────────────────────────────────────────────────────────────────

export function buildSharedProfile(): SharedProfile {
  const adv = (() => {
    try { return JSON.parse(localStorage.getItem('lichborne.advancedSettings') ?? '{}') } catch { return {} }
  })()

  return {
    profileVersion:   SHARED_PROFILE_VERSION,
    account:          localStorage.getItem('lichborne.account') ?? '',
    advancedSettings: {
      // Per-platform defaults (v0.18.0) — the single source is lichSettings.
      lichPath:       adv.lichPath       ?? DEFAULT_LICH,
      rubyPath:       adv.rubyPath       ?? DEFAULT_RUBY,
      lichClientFlag: adv.lichMode       ?? '--stormfront',
      lichPort:       adv.lichPort       ?? 11024,
      portLocked:     adv.portLocked     ?? true,
      modeLocked:     adv.modeLocked     ?? true,
      // Only a CHOSEN mode is written (B544): absent means "Lichborne's
      // default", and it must stay absent so a later default reaches this
      // machine. So the key is left out rather than set to undefined.
      ...(coerceRichStream(adv.richStream) !== undefined ? { richStream: coerceRichStream(adv.richStream) } : {}),
      // Same rule: per-game installs are written only when one is set.
      ...(coerceInstalls(adv.installs) ? { installs: coerceInstalls(adv.installs) } : {}),
    },
    mapDir:      localStorage.getItem('lichborne.mapDir')      ?? '',
    genieMapsDir: localStorage.getItem('lichborne.genieMapsDir') ?? '',
    games:       DEFAULT_GAMES,
    myThemes:  loadMyThemes(),
    sessionLog: loadSessionLogSettings(),
    ai:         loadAIConfig(),
    bulkConnectSeparateWindows: localStorage.getItem('lichborne.bulkConnectSeparateWindows') === 'true',
    automationAnalytics: localStorage.getItem('lichborne.automationAnalytics') === 'true',
    commandHistory: loadCommandHistorySettings(),
    // Only once chosen (B544): absent means "the default".
    ...(storedGameMenuMode() ? { gameMenus: storedGameMenuMode() } : {}),
    ...(storedCommandQueueSettings() ? { commandQueue: storedCommandQueueSettings() } : {}),
    characterNotices: loadCharacterNoticesEnabled(),
    characterColors: loadCharacterColors(),
    roomNotes:  loadRoomNotes(),
    overview:   getOverviewPersisted(),
    bulkSets:   loadBulkSets(),
    customColors: loadCustomColors(),
    simucoin:   loadSimuCoinConfig(),
    lastSessionCharacters: loadLastSessionCharacters(),
    sharedHighlights:  loadGlobalList('highlights'),
    sharedTriggers:    loadGlobalList('triggers'),
    sharedMacros:      loadGlobalList('macros'),
    sharedAliases:     loadGlobalList('aliases'),
    sharedMutes:       loadGlobalList('mutes'),
    sharedSubstitutes: loadGlobalList('substitutes'),
  }
}

// Build a v2 character profile by scanning ALL localStorage keys under
// `lichborne.{character}.*` and capturing them into `state`. Adding a new
// per-character setting just requires writing to scopedKey(character, ...);
// the profile system picks it up automatically with no further plumbing.
export function buildCharacterProfile(
  account: string,
  character: string,
  game: string,
  useLich: boolean,
): CharacterProfile {
  const state: Record<string, unknown> = {}
  const prefix = `lichborne.${normalizeCharacter(character)}.`
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(prefix)) continue
    const suffix = key.slice(prefix.length)
    const raw = localStorage.getItem(key)
    if (raw === null) continue
    // Round-trip the value type: try JSON, fall back to raw string. Mirrors how
    // each subsystem stores its data (some JSON, some plain strings).
    try { state[suffix] = JSON.parse(raw) } catch { state[suffix] = raw }
  }

  return {
    profileVersion: CHARACTER_PROFILE_VERSION,
    account,
    // `character` here is the profile KEY (DESIGN §56.7.3); the file stores the name.
    character: profileNameOf(character),
    game,
    useLich,
    theme: localStorage.getItem('lichborne.theme') ?? 'classic',
    state,
  }
}

// ── Unreadable profiles (v0.20.4) ──────────────────────────────────────────────
// Main moves a profile it can't parse aside instead of letting a save overwrite
// it. Without a word, the character would just vanish from the launcher; this
// says what happened and where the original is. Called after every read that
// can trigger it (the launcher's list, a connect, the shared import).
export async function reportUnreadableProfiles(): Promise<void> {
  const notices = await window.api.takeProfileNotices().catch(() => [])
  for (const n of notices) {
    const who = n.file === '_shared.yaml' ? 'Your app-wide settings file'
      : n.file === 'passwords.json' ? 'Your saved passwords file'
      : n.file === 'ai-keys.json' ? 'Your saved AI keys file'
      : `The profile ${n.file}`
    showToast({
      kind: 'error',
      title: 'A profile could not be read',
      message: n.keptAs
        ? `${who} was damaged or not valid YAML. The original was kept as ${n.keptAs} in your profiles folder, and timestamped .bak backups are there too.`
        : `${who} was damaged and could not be moved aside, so Lichborne won't overwrite it. It will keep trying to set it aside, and says so when it does.`,
      durationMs: 20000,
    })
  }
}

// ── Per-character theme (v0.20.4) ─────────────────────────────────────────────
// A character's theme used to be saved from the ONE shared `lichborne.theme`
// key, i.e. whichever character's theme the window was showing. Quitting with
// several characters open saved every one of them with the active character's
// theme, and logging a character in behind you did the same to the one you were
// playing. Each GameWindow now records its own theme here, the profile import
// records the theme it loaded, and exportCharacterProfile saves THAT; the shared
// key stays only as the boot fallback and the cross-window paint signal.
// Kept in localStorage (not module memory) so a decoupled window, which starts
// with empty module state, still knows each character's theme. The key sits
// OUTSIDE the `lichborne.{character}.` prefix on purpose: the profile builder
// sweeps that prefix into `state`, and the theme already has its own field.
// Every `character` parameter in this file is a profile KEY, `Name@SHARD`
// (DESIGN §56.7.3): it names the YAML and the localStorage scope.
const characterThemeKey = (character: string) => `lichborne.characterTheme.${normalizeCharacter(character)}`
export function rememberCharacterTheme(character: string, themeId: string): void {
  try { localStorage.setItem(characterThemeKey(character), themeId) } catch { /* storage full: falls back to the YAML */ }
}
export function rememberedCharacterTheme(character: string): string | undefined {
  try { return localStorage.getItem(characterThemeKey(character)) ?? undefined } catch { return undefined }
}

// ── Export (localStorage → YAML file) ────────────────────────────────────────

export async function exportSharedProfile(): Promise<void> {
  // Never overwrite a NEWER app's _shared.yaml (v0.20.4). importSharedProfile
  // already refuses to read one, but this save used to run regardless, so a
  // downgrade silently replaced it (Principle #3). An unreadable file is moved
  // aside by main when read, so this read can only see a parseable one.
  const existing = await window.api.readSharedProfile().catch(() => null) as { profileVersion?: unknown } | null
  void reportUnreadableProfiles()   // this read can be the one that moved a damaged file aside
  if (existing && typeof existing.profileVersion === 'number' && existing.profileVersion > SHARED_PROFILE_VERSION) {
    console.warn(`[profile] _shared.yaml is version ${existing.profileVersion}, newer than ${SHARED_PROFILE_VERSION}; not overwriting it`)
    return
  }
  await window.api.writeSharedProfile(buildSharedProfile())
}

// ── Unchanged-profile skip (B550, v0.21.0) ───────────────────────────────────
// Every save blocks MAIN — which owns every game socket — for 60–150 ms while
// it loads, dumps and fsyncs a 600 KB profile, and most saves in ordinary play
// carried NOTHING new: ~15 layout effects re-save their loaded value on every
// mount, a panel tab click saves the same layout, and so on. So the renderer
// signs what it would write — every scoped key's RAW string, no JSON.parse, in
// a sorted order (localStorage.key() order is not stable), plus the theme — and
// skips the IPC and the write when the signature equals the last one written.
// ~1 ms for 600 KB. The signature is set only after a write RESOLVES (a refused
// or failed write must not look saved) and seeded from the YAML an import just
// loaded (what localStorage now holds IS the file), so the mount-time echo of
// saves costs nothing without touching any of those effects. Launcher-owned
// fields are never in it: the launcher writes those itself, and the merge
// below preserves them whenever we do write.
const _lastSavedSig = new Map<string, string>()

// Characters whose last import stopped part-way because localStorage was full
// (B613). Saving rebuilds the file from localStorage, so until an import
// succeeds every save would replace the full file with the part that fitted.
const _importFailed = new Set<string>()

function stateSignature(entries: Array<[string, string]>, theme: string): string {
  return entries
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, v]) => k + '\u0000' + v)
    .join('\u0001') + '\u0002' + theme
}

export function characterStateSignature(character: string): string {
  const prefix = `lichborne.${normalizeCharacter(character)}.`
  const entries: Array<[string, string]> = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(prefix)) continue
    const raw = localStorage.getItem(key)
    if (raw !== null) entries.push([key.slice(prefix.length), raw])
  }
  return stateSignature(entries, rememberedCharacterTheme(character) ?? '')
}

/** Harness hook: forget the last-written signature for a character. */
export function forgetSavedSignature(character: string): void {
  _lastSavedSig.delete(normalizeCharacter(character))
}

export async function exportCharacterProfile(
  account: string,
  character: string,
  game: string,
  useLich: boolean,
): Promise<void> {
  const sigKey = normalizeCharacter(character)
  if (_importFailed.has(sigKey)) {
    console.warn(`[profile] ${character}: the last import didn't fit in localStorage; not saving a partial copy over the file.`)
    return
  }
  if (_lastSavedSig.get(sigKey) === characterStateSignature(character)) return
  // Read-merge-write so launcher-managed fields survive a save triggered from
  // the GameWindow (v0.8.0, B97). `buildCharacterProfile` only knows about
  // {account, character, game, useLich, theme, state} — when the active
  // GameWindow's debounced save fires (every 2.5s after any per-character
  // settings change), the old code wrote that shape verbatim and silently
  // stripped every field the launcher owns: favorite, hidden, notes, guild,
  // circle. So toggling a pill, opening a panel, or any other ambient
  // activity on a logged-in character was un-favoriting them. The same
  // mechanism reverted launcher-edited game/useLich back to the stale
  // session.game / session.useLich the GameWindow was holding.
  //
  // Fix: pull the existing YAML, then merge with `built` winning ONLY on the
  // fields the GameWindow has authoritative state for (theme, state). Game,
  // useLich, and the launcher-only fields stay whatever the YAML currently
  // says — that's where the launcher's writes land.
  const existing = await window.api.readCharacterProfile(character).catch(() => null) as Partial<CharacterProfile> | null
  void reportUnreadableProfiles()   // this read can be the one that moved a damaged file aside
  // Never overwrite a profile written by a NEWER app version (v0.20.4). The
  // import refuses to read one, and the connect path used to save straight
  // after, replacing it with an empty older-format profile (Principle #3).
  if (existing && typeof existing.profileVersion === 'number' && existing.profileVersion > CHARACTER_PROFILE_VERSION) {
    console.warn(`[profile] ${character}.yaml is version ${existing.profileVersion}, newer than ${CHARACTER_PROFILE_VERSION}; not overwriting it`)
    return
  }
  // Taken here, not before the read above: a change made during that await is
  // in `built`, so the signature must describe it too (B616).
  const sig = characterStateSignature(character)
  const built = buildCharacterProfile(account, character, game, useLich)
  // THIS character's theme, not whichever the window is showing (see above).
  built.theme = rememberedCharacterTheme(character) ?? existing?.theme ?? built.theme
  const merged: CharacterProfile = existing
    ? {
        ...built,
        // Launcher owns these — preserve whatever the YAML currently has.
        // The account too (B542): the Add Account wizard re-files a character
        // that was transferred to another account, and a tab still holding
        // the old account must not write it back on its next save.
        account:  existing.account  || built.account,
        game:     existing.game     ?? built.game,
        useLich:  existing.useLich  ?? built.useLich,
        hidden:   existing.hidden,
        favorite: existing.favorite,
        guild:    existing.guild,
        circle:   existing.circle,
        notes:    existing.notes,
        attach:   existing.attach,
        lich:     existing.lich,      // the character's own Lich install (DESIGN §56.7.1)
      }
    : built
  await window.api.writeCharacterProfile(character, merged)
  _lastSavedSig.set(sigKey, sig)
}

// ── Import (YAML file → localStorage) ────────────────────────────────────────

export async function importSharedProfile(): Promise<void> {
  const raw = await window.api.readSharedProfile()
  void reportUnreadableProfiles()
  if (!raw || typeof raw !== 'object') return

  // Version check + migrate. Files predating the version field (no
  // `profileVersion` key, this was the only state from v0.6.0–v0.6.2) are
  // treated as v1 — same shape as current. Future-version files are skipped
  // with a warning so a downgrade or hand-edit can rescue them; we never
  // clobber a YAML we don't understand.
  const rawObj = raw as Record<string, unknown>
  const fileVersion = typeof rawObj.profileVersion === 'number' ? rawObj.profileVersion : 1
  const migrated = runMigrations(rawObj, fileVersion, SHARED_PROFILE_VERSION, sharedMigrations)
  if (migrated === null) {
    console.warn(`[profile] _shared.yaml is version ${fileVersion}, expected ${SHARED_PROFILE_VERSION}. Skipping import.`)
    return
  }
  const data = migrated as Partial<SharedProfile>

  if (data.account) localStorage.setItem('lichborne.account', data.account)

  // advancedSettings — merge into existing so unknown keys are preserved
  if (data.advancedSettings) {
    const existing = (() => {
      try { return JSON.parse(localStorage.getItem('lichborne.advancedSettings') ?? '{}') } catch { return {} }
    })()
    const adv = data.advancedSettings
    localStorage.setItem('lichborne.advancedSettings', JSON.stringify({
      ...existing,
      lichPath:       adv.lichPath       ?? existing.lichPath,
      rubyPath:       adv.rubyPath       ?? existing.rubyPath,
      lichMode:       adv.lichClientFlag ?? existing.lichMode,
      lichPort:       adv.lichPort       ?? existing.lichPort,
      portLocked:     adv.portLocked     ?? existing.portLocked,
      modeLocked:     adv.modeLocked     ?? existing.modeLocked,
      // Present → that choice (coerced; an unreadable value reads as no
      // choice). Absent → whatever this machine has, so a file written before
      // the player chose never clears a choice made here.
      ...(adv.richStream !== undefined
        ? { richStream: coerceRichStream(adv.richStream) }
        : existing.richStream !== undefined ? { richStream: existing.richStream } : {}),
      // Same shape for per-game installs: present → the file's (a file that
      // carries `installs` says what every game uses); absent → this machine's.
      ...(adv.installs !== undefined
        ? { installs: coerceInstalls(adv.installs) }
        : existing.installs !== undefined ? { installs: existing.installs } : {}),
    }))
  }

  if (data.mapDir)      localStorage.setItem('lichborne.mapDir',      data.mapDir)
  if (data.genieMapsDir) localStorage.setItem('lichborne.genieMapsDir', data.genieMapsDir)
  if (data.myThemes)    saveMyThemes(data.myThemes)

  // Session Log settings — app-wide. Merge over defaults so a partial or
  // absent block (older _shared.yaml) still yields a complete settings object.
  if (data.sessionLog) {
    saveSessionLogSettings({ ...DEFAULT_SESSION_LOG_SETTINGS, ...data.sessionLog })
  }

  if (data.bulkConnectSeparateWindows !== undefined) {
    localStorage.setItem('lichborne.bulkConnectSeparateWindows', String(data.bulkConnectSeparateWindows))
  }

  // AI config — app-wide, non-secret. Merge over defaults so a partial/older
  // block still yields a complete config. The API key is NOT here (safeStorage).
  if (data.ai) {
    saveAIConfig({
      ...DEFAULT_AI_CONFIG,
      ...data.ai,
      consent: (data.ai.consent && typeof data.ai.consent === 'object') ? data.ai.consent : {},
    })
  }

  if (Array.isArray(data.lastSessionCharacters)) {
    saveLastSessionCharacters(data.lastSessionCharacters)
  }

  if (Array.isArray(data.sharedHighlights))  saveGlobalList('highlights',  data.sharedHighlights)
  if (Array.isArray(data.sharedTriggers))    saveGlobalList('triggers',    data.sharedTriggers)
  if (Array.isArray(data.sharedMacros))      saveGlobalList('macros',      data.sharedMacros)
  if (Array.isArray(data.sharedAliases))     saveGlobalList('aliases',     data.sharedAliases)
  if (Array.isArray(data.sharedMutes))       saveGlobalList('mutes',       data.sharedMutes)
  if (Array.isArray(data.sharedSubstitutes)) saveGlobalList('substitutes', data.sharedSubstitutes)

  if (data.automationAnalytics !== undefined) {
    localStorage.setItem('lichborne.automationAnalytics', String(data.automationAnalytics))
  }

  // Coerced on the way in (the loader clamps too), so a hand-edited or
  // future-version value can never disable recall outright.
  if (Array.isArray(data.bulkSets)) saveBulkSets(data.bulkSets)

  if (data.commandHistory && typeof data.commandHistory === 'object') {
    saveCommandHistorySettings(data.commandHistory as { minLength: number })
  }
  if (data.commandQueue && typeof data.commandQueue === 'object') {
    saveCommandQueueSettings(coerceCommandQueueSettings(data.commandQueue))
  }

  if (coerceGameMenuMode(data.gameMenus)) saveGameMenuMode(coerceGameMenuMode(data.gameMenus))

  // Only a real boolean is taken; anything else leaves the default (on).
  if (typeof data.characterNotices === 'boolean') saveCharacterNoticesEnabled(data.characterNotices)

  // Character colours: coerced (a hand-edited YAML can't smuggle in a non-string),
  // and only when present, so an older file never wipes colours set since.
  if (data.characterColors && typeof data.characterColors === 'object') {
    storeCharacterColors(coerceCharacterColors(data.characterColors))
  }

  // Room notes: coerced, and only when present, so an older file (or one from
  // before the feature) never wipes notes typed since.
  if (data.roomNotes && typeof data.roomNotes === 'object') {
    storeRoomNotes(coerceRoomNotes(data.roomNotes))
  }

  // Overview options (v0.19.0 Views). applyOverviewState REBUILDS the record
  // field by field, so a hand-edited or future-version block can never introduce
  // an option the app does not expect.
  if (data.overview && typeof data.overview === 'object') applyOverviewState(data.overview)

  // F115: coerce, never a bare filter — an entry saved before v0.19.8 has no
  // id, and gets the SAME deterministic one every load gives it, so links made
  // against it keep resolving.
  if (Array.isArray(data.customColors)) {
    saveCustomColors(coerceCustomColors(data.customColors))
  }

  // SimuCoin per-account settings (F71). saveSimuCoinConfig writes verbatim, so
  // coerce here the same way loadSimuCoinConfig does — a hand-edited YAML must
  // never yield a half-shaped record that reads as consented.
  if (data.simucoin && typeof data.simucoin === 'object' && !Array.isArray(data.simucoin)) {
    // Shares coerceSimuCoinConfig with loadSimuCoinConfig — this used to be an
    // inline copy, and the copy silently STRIPPED every field added to the
    // record later. Because it also restated the type inline, tsc couldn't see
    // the drift. See the note on coerceSimuCoinConfig before touching this.
    saveSimuCoinConfig(coerceSimuCoinConfig(data.simucoin))
  }
}

export async function importCharacterProfile(character: string): Promise<CharacterProfile | null> {
  _importFailed.delete(normalizeCharacter(character))
  const raw = await window.api.readCharacterProfile(character)
  void reportUnreadableProfiles()
  if (!raw || typeof raw !== 'object') return null

  // Version check + migrate. Files that already stamp `profileVersion: 2`
  // (v0.6.0+) are passed through unchanged because the registry's at the
  // current schema. Future-version files are refused with a warning so the
  // on-disk YAML is preserved for downgrade/recovery rather than overwritten.
  const rawObj = raw as Record<string, unknown>
  const fileVersion = typeof rawObj.profileVersion === 'number' ? rawObj.profileVersion : 2
  const migrated = runMigrations(rawObj, fileVersion, CHARACTER_PROFILE_VERSION, characterMigrations)
  if (migrated === null) {
    console.warn(`[profile] ${character}.yaml is version ${fileVersion}, expected ${CHARACTER_PROFILE_VERSION}. Skipping import.`)
    return null
  }
  const data = migrated as Partial<CharacterProfile>

  const loaded: Array<[string, string]> = []
  try {
    // Shared boot-fallback theme, and this character's own record of it.
    if (data.theme) {
      localStorage.setItem('lichborne.theme', data.theme)
      rememberCharacterTheme(character, data.theme)
    }

    // v2 dynamic state map. Pre-v0.6.0 profiles aren't supported — testers wipe
    // profiles/{Character}.yaml to start fresh.
    if (data.state && typeof data.state === 'object') {
      for (const [suffix, value] of Object.entries(data.state)) {
        if (value === undefined || value === null) continue
        const stringValue = typeof value === 'string' ? value : JSON.stringify(value)
        localStorage.setItem(scopedKey(character, suffix), stringValue)
        loaded.push([suffix, stringValue])
      }
    }
  } catch (err) {
    // localStorage is full (B613). Saves stay off until an import succeeds.
    _importFailed.add(normalizeCharacter(character))
    _lastSavedSig.delete(normalizeCharacter(character))
    showToast({
      kind: 'error',
      title: `${character}'s settings didn't all load`,
      message: `Lichborne's local storage is full. ${character}'s saved profile is safe and won't be changed, but changes you make to this character this session won't be kept.`,
      durationMs: 20000,
    })
    throw err
  }
  // B550: what the file holds is what localStorage now holds, so the mount-time re-saves of these same
  // values are skipped. Computed from the FILE's entries, not localStorage:
  // if anything else is in localStorage the signatures differ and the next
  // save runs as it always did.
  _lastSavedSig.set(normalizeCharacter(character), stateSignature(loaded, rememberedCharacterTheme(character) ?? ''))

  // The KEY, like every `character` here: the builder scans its scope and
  // stores the name itself (a bare name scanned a scope nothing uses).
  return buildCharacterProfile(
    data.account ?? '',
    character,
    data.game ?? 'DR',
    data.useLich ?? true,
  )
}

// ── Profile-key migration, localStorage half (DESIGN §56.7.3) ──────────────
// Main renamed name-keyed YAMLs to `Name@SHARD` at startup and hands over
// old→new. Move each `lichborne.{name}.` scope (and the per-character theme
// record and the boot fallback's last character) to the new key, key by key.
// A key that already exists under the new name wins, and its old copy is then
// left alone rather than deleted (Principle #3). Run once, by the window that
// loads _shared.yaml, before anything reads a character's keys.
//
// A FULL localStorage must not stop it (review of #10). Each new key name is a
// few characters longer, so near the quota the copy throws, nothing would be
// acknowledged, and the old scope's copy would then make every import throw
// too, on every start. So on a quota error the old key goes FIRST and the copy
// is retried. A value that still doesn't fit is a working copy lost: the
// character's YAML (already renamed by main) is the truth and re-seeds it on
// connect. The renames are then acknowledged either way.
function isQuotaError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014)
}

// Copy `from` to `to` and remove `from`. Returns false only when the value
// could not be kept (storage full even after freeing `from`).
function moveKey(from: string, to: string, value: string): boolean {
  try {
    localStorage.setItem(to, value)
    localStorage.removeItem(from)
    return true
  } catch (err) {
    if (!isQuotaError(err)) throw err
    localStorage.removeItem(from)
    try { localStorage.setItem(to, value); return true } catch { return false }
  }
}

export async function applyProfileKeyRenames(): Promise<void> {
  const renames = await window.api.takeProfileKeyRenames().catch(() => [])
  if (!renames.length) return
  let dropped = 0
  // Kept for good, for teams and Reconnect Last in any _shared.yaml, old or new.
  // On a full storage this write fails; it is retried after the moves (which
  // may free room) and the list stays unacknowledged until it lands.
  let namesStored = rememberLegacyNames(renames)
  try {
    const all: string[] = []
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k) all.push(k) }
    for (const { from, to } of renames) {
      const oldPrefix = `lichborne.${normalizeCharacter(from)}.`
      const newPrefix = `lichborne.${normalizeCharacter(to)}.`
      // Key by key: a key already under the new name wins and its old copy is
      // kept; any other old key is copied, and removed once the copy lands.
      // (A whole-scope "new keys exist → skip" check would read a half-moved
      // scope as done.)
      for (const k of all.filter(k => k.startsWith(oldPrefix))) {
        const dest = newPrefix + k.slice(oldPrefix.length)
        if (localStorage.getItem(dest) !== null) continue
        const v = localStorage.getItem(k)
        if (v === null) continue
        if (!moveKey(k, dest, v)) dropped++
      }
      const oldTheme = localStorage.getItem(characterThemeKey(from))
      if (oldTheme !== null && localStorage.getItem(characterThemeKey(to)) === null) {
        if (!moveKey(characterThemeKey(from), characterThemeKey(to), oldTheme)) dropped++
      }
      if (localStorage.getItem(LAST_DISPLAY_CHARACTER_KEY)?.toLowerCase() === from.toLowerCase()) {
        try { localStorage.setItem(LAST_DISPLAY_CHARACTER_KEY, to) } catch { /* a display hint only */ }
      }
    }
  } catch (err) {
    // Not a full storage (moveKey handles that): something unexpected, so keep
    // the list for the next start rather than acknowledging.
    console.error('[profile-keys] could not move localStorage scopes', err)
    return
  }
  if (dropped) console.warn(`[profile-keys] storage full: ${dropped} working-copy key(s) dropped; each character's YAML re-seeds them on connect`)
  if (!namesStored) namesStored = rememberLegacyNames(renames)
  if (!namesStored) {
    // Without the stored map, every bare name in an old team or Reconnect Last
    // list would fall back to DR Prime on later starts, and the next shared
    // save would make that permanent. Keep the list: re-applying it costs one
    // scan, and a later start stores the map once there is room. This session
    // resolves names from the in-memory copy meanwhile.
    console.warn('[profile-keys] storage full: the old-name map could not be saved; the renames stay pending until it can')
    return
  }
  await window.api.ackProfileKeyRenames().catch(() => {})
}

/** For a window that didn't run the migration: hold any renames still pending
 *  in memory, so bare names resolve the way the main window resolves them. */
export async function seedPendingLegacyNames(): Promise<void> {
  const renames = await window.api.takeProfileKeyRenames().catch(() => [])
  if (renames.length) seedLegacyNames(renames)
}

/** The profile keys filed for a character name, on any shard. */
export async function findProfileKeysByName(name: string): Promise<string[]> {
  const n = name.trim().toLowerCase()
  const keys = await window.api.listCharacterProfiles().catch(() => [] as string[])
  return keys.filter(k => profileNameOf(k).toLowerCase() === n)
}

// ── Clear character localStorage ─────────────────────────────────────────────
// Wipes every `lichborne.{character}.*` key so a fresh character profile
// starts blank rather than inheriting whatever was last in this localStorage.
// Dynamic — no hand-maintained list of suffixes.

export function clearCharacterLocalStorage(character: string): void {
  // The per-character theme record lives outside the prefix (see
  // characterThemeKey); a character re-created under the same name must not
  // inherit the old one's theme.
  try { localStorage.removeItem(characterThemeKey(character)) } catch { /* ignore */ }
  _lastSavedSig.delete(normalizeCharacter(character))
  _importFailed.delete(normalizeCharacter(character))
  const prefix = `lichborne.${normalizeCharacter(character)}.`
  const toRemove: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && key.startsWith(prefix)) toRemove.push(key)
  }
  for (const key of toRemove) localStorage.removeItem(key)
}

// ── Debounced auto-save ───────────────────────────────────────────────────────

let _sharedSaveTimer: ReturnType<typeof setTimeout> | null = null

export function scheduleSharedProfileSave(delayMs = 2500): void {
  if (_sharedSaveTimer) clearTimeout(_sharedSaveTimer)
  _sharedSaveTimer = setTimeout(() => {
    _sharedSaveTimer = null
    exportSharedProfile().catch(console.error)
  }, delayMs)
}

// Per-character debounce — two concurrently-active characters each get their
// own pending timer + context so a save scheduled for char A is never overwritten
// by a save scheduled for char B (and vice versa).
interface PendingSave {
  timer:    ReturnType<typeof setTimeout>
  account:  string
  character: string
  game:     string
  useLich:  boolean
}

const _saveTimers = new Map<string, PendingSave>()

export function scheduleProfileSave(
  account: string,
  character: string,
  game: string,
  useLich: boolean,
  delayMs = 2500,
): void {
  const key = normalizeCharacter(character)
  const existing = _saveTimers.get(key)
  if (existing) clearTimeout(existing.timer)
  const timer = setTimeout(() => {
    _saveTimers.delete(key)
    exportCharacterProfile(account, character, game, useLich).catch(console.error)
  }, delayMs)
  _saveTimers.set(key, { timer, account, character, game, useLich })
}

// A LAZY save for telemetry-grade state (B550): contact last-seen / time
// together, a floating window's z-order. These change every few seconds in
// ordinary play, and each save blocks main (which owns every game socket) for
// 60–150 ms while it loads, dumps and fsyncs a 600 KB profile — the "text
// freezes, then catches up" report. So they ask for a save only if none is
// pending, 60 s out, and NEVER extend a timer that is already running: a real
// settings change still saves in 2.5 s (scheduleProfileSave replaces this
// timer through its clearTimeout), and the shutdown flush / the disconnect
// export pick up anything still waiting. localStorage is written at once by
// the caller, so nothing is lost in between.
export function scheduleProfileSaveIfIdle(
  account: string,
  character: string,
  game: string,
  useLich: boolean,
  delayMs = 60_000,
): void {
  if (_saveTimers.has(normalizeCharacter(character))) return
  scheduleProfileSave(account, character, game, useLich, delayMs)
}

/** Harness hook: how many character saves are pending. */
export function pendingProfileSaveCount(): number { return _saveTimers.size }

// Fire every pending debounced save IMMEDIATELY and wait for all writes to
// complete. Called from the renderer's before-close handler so the latest
// in-memory state always reaches disk before the window destroys.
export async function flushPendingProfileSaves(): Promise<void> {
  const pending = Array.from(_saveTimers.values())
  for (const p of pending) clearTimeout(p.timer)
  _saveTimers.clear()
  if (_sharedSaveTimer) {
    clearTimeout(_sharedSaveTimer)
    _sharedSaveTimer = null
  }
  await Promise.all([
    exportSharedProfile().catch(console.error),
    ...pending.map(p => exportCharacterProfile(p.account, p.character, p.game, p.useLich).catch(console.error)),
  ])
}
