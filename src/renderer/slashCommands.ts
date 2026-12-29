// Slash Commands ("Client Commands", DESIGN.md §37) — keyboard-speed client
// control from the command bar. A `/`-leading line NEVER reaches the game:
// known commands execute, unknown commands fail closed with a hint, and `//x`
// escapes to send a literal `/x`. Intercepted at the top of GameWindow's
// dispatchUserText (the canonical typed-input path, pitfall #31).
//
// REGISTRY, NOT IF-CHAIN (the §35 capturer-registry philosophy): the single
// SLASH_COMMANDS array drives the parser, the palette's command list +
// signatures + live validation, and /help. Adding a command = one entry here.
//
// Executors mutate through the EXISTING rails only — the SlashContext the
// GameWindow builds wraps the same save/set/saveProfile calls a panel save
// makes, so a slash-created rule is byte-compatible with an editor-created one.

import { newHighlight, type HighlightRule, HIGHLIGHT_EFFECTS, effectiveEffect } from './highlights'
import { CMD_HISTORY_MIN_MAX } from './commandHistorySettings'
import { CMD_QUEUE_MAX } from './commandQueue'
import { gameMenuModeText } from './gameMenus'
import { GAME_MENU_DEFAULT, coerceGameMenuMode, type GameMenuMode } from '../shared/gameMenus'
import { richStreamSettingText, type ResolvedLichInstall } from './lichSettings'
import type { RichStreamMode } from '../shared/types'
import type { CompassOptions, VitalsText } from './settings'
import { newMute, type MuteRule } from './mutes'
import { newSubstitute, type SubstituteRule } from './substitutes'
import { newContact, newTemplate, formatLastSeen, DR_GUILDS, type Contact, type ContactTemplate, findContactByName } from './contacts'
import { newAlias, type AliasRule } from './macros'
import { newTrigger, actionWaitsForRt, TRIGGER_ACTIONS, type TriggerRule, type TriggerAction, type ActionType } from './triggers'

// Automations-panel tabs an `edit` verb can open (Phase 2). Matches the
// AutomationsPanel Tab union for the tabs that support open-by-rule-id.
export type SlashEditorTab = 'highlights' | 'triggers' | 'mutes' | 'substitutes' | 'aliases'

// ── Context the GameWindow provides ─────────────────────────────────────────

export interface SlashContext {
  character: string
  getHighlights: () => HighlightRule[]
  applyHighlights: (rules: HighlightRule[]) => void   // save + setState + saveProfile
  getMutes: () => MuteRule[]
  applyMutes: (rules: MuteRule[]) => void
  getSubstitutes: () => SubstituteRule[]
  applySubstitutes: (rules: SubstituteRule[]) => void
  // Contacts: apply = saveContacts + setContacts TOGETHER (+ saveProfile) — the
  // pitfall-#36 blessed path; the B119 cleanup effect then drops any in-flight
  // room-tracking buffer so a stale flush can't clobber the slash edit.
  getContacts: () => Contact[]
  applyContacts: (contacts: Contact[]) => void
  getContactTemplates: () => ContactTemplate[]
  applyContactTemplates: (templates: ContactTemplate[]) => void
  getAliases: () => AliasRule[]
  applyAliases: (rules: AliasRule[]) => void
  getTriggers: () => TriggerRule[]
  applyTriggers: (rules: TriggerRule[]) => void
  getMainTimestamps: () => boolean
  /** The vitals bar's text mode, and whether this game sends real numbers
   *  (GemStone IV) rather than percentages (DR). */
  getVitalsText: () => { text: VitalsText; hasValues: boolean }
  setVitalsText: (text: VitalsText) => void
  /** v0.20.1 — the floating compass options (per character). */
  getCompass: () => CompassOptions
  setCompass: (patch: Partial<CompassOptions>) => void
  /** App-wide command-history minimum length (F82). Read/write via the ctx so
   *  the registry stays pure — it never touches storage itself. */
  getCommandHistoryMinLength: () => number
  setCommandHistoryMinLength: (n: number) => void
  /** F147 — commands held during roundtime: the app-wide setting, and this
   *  character's queue. */
  getCommandQueue: () => { enabled: boolean; size: number; held: string[] }
  setCommandQueue: (patch: { enabled?: boolean; size?: number }) => void
  /** F150 — the game's own link menus. `mode` undefined = no choice made;
   *  `answered`: this character's game has sent one this session. */
  getGameMenus: () => { mode: GameMenuMode | undefined; answered: boolean }
  setGameMenus: (mode: GameMenuMode | undefined) => void
  /** Empty this character's queue; returns how many lines were dropped. */
  clearCommandQueue: () => number
  // v0.21.0 — DragonRealms' rich stream: the app-wide request (Lich Setup) and
  // what this session is receiving. A change applies from the next connect.
  // mode: the player's choice, or undefined for Lichborne's default (B544).
  getRichStream: () => { mode: RichStreamMode | undefined; receiving: boolean; viaLich: boolean; gs4?: boolean }
  setRichStream: (mode: RichStreamMode | undefined) => void
  // DESIGN §56.7.1 — the Lich install this session launched from, and what
  // the current settings would pick for this character's next connect.
  getLichInstall: () => { sessionPath: string; next: ResolvedLichInstall; viaLich: boolean; gameName: string }
  // v0.20.0 — character status notifications (app-wide).
  getCharacterNotices: () => boolean
  setCharacterNotices: (on: boolean) => void
  toggleMainTimestamps: () => void
  /** Views (v0.19.0, DESIGN §47). Same rule as the history settings above: the
   *  registry entry stays a dumb matcher and every read/write goes through the
   *  ctx, so the command can never diverge from what the toggle does. */
  getViewMode: () => 'session' | 'overview'
  setViewMode: (m: 'session' | 'overview') => void
  getOverviewOptions: () => Record<string, unknown>
  setOverviewOptions: (patch: Record<string, unknown>) => void
  /** Which stream THIS character's Overview card shows (per character). */
  getOverviewStream: () => string
  setOverviewStream: (id: string) => void
  /** One row per character, for `/view status` — the keyboard path to the grid. */
  getOverviewSummary: () => { character: string; connected: boolean; healthPct: number | null; flags: string[] }[]
  // Phase 2 `edit` verbs: open the Automations panel at `tab` with the rule
  // selected in its detail pane (the TriggersPanel openRuleId pattern).
  openRuleEditor: (tab: SlashEditorTab, ruleId: string) => void
  /** Open the trigger editor on a NEW, unsaved trigger for `pattern`, its
   *  first action of this type. Nothing is saved until the player saves. */
  newTriggerDraft: (pattern: string, action: ActionType) => void
  // ── Phase 3: client control (DESIGN §37.5). These drive UI STATE, so the
  // integration lives in GameWindow's implementations; executors stay dumb
  // matchers + messengers. ──
  getModes: () => { id: string; name: string }[]
  getActiveModeId: () => string | null
  applyMode: (id: string) => void
  clearMode: () => void
  getGroups: () => { id: string; name: string; on: boolean }[]
  setGroupOn: (id: string, on: boolean) => void
  getThemes: () => { id: string; name: string }[]     // built-ins + custom
  getCurrentThemeId: () => string
  applyThemeId: (id: string) => void
  getOpenableStreams: () => string[]                  // builtin panel types + discovered
  getOpenPanels: () => string[]                       // mode-appropriate (pitfall #79)
  openPanel: (id: string) => 'opened' | 'focused'
  closePanel: (id: string) => boolean                 // false = wasn't open
  openLogSearch: (query: string) => void
  // v0.21.0 "Capture XML": the received stream to Logs/raw, per session, in
  // main. ASYNC (an IPC round-trip) while executors are synchronous, so the
  // executor only says it asked and GameWindow appends the outcome line when
  // it lands (the /simucoin shape).
  rawCapture: (action: 'status' | 'on' | 'off') => void
  clearMain: () => void
  // Managed named colors (v0.14.6): customs are APP-WIDE (a color vocabulary
  // is shared, like themes) — apply = saveCustomColors + scheduleSharedProfileSave.
  // getCustomColors returns EVERY entry, retired included (F115) — executors
  // filter with activeCustomColors where they only mean the offered ones.
  getCustomColors: () => CustomColor[]
  applyCustomColors: (list: CustomColor[]) => void
  /** F115: open Automations at the Colors tab. */
  openColors: () => void
  // ── AI (BYOK — DESIGN §10). getAIState reads the app-wide config sync + the
  // main-fetched key-presence flag; setAIEnabled flips the master toggle;
  // aiCatchup fires the async Catch Me Up (consent gate + stream) in GameWindow
  // and reports whether it started, needs consent, or is disabled. ──
  // v2.0.0: `backend` is what a request would use now (Ollama on this computer
  // or a Claude key), with `ready` and, when not, `why`.
  getAIState: () => { enabled: boolean; backend: AIBackend }
  setAIEnabled: (on: boolean) => void
  // minutes = how far back to summarize; null = the default window (see runCatchup).
  aiCatchup: (minutes: number | null) => 'started' | 'consent' | 'disabled' | 'notready'
  aiCancel: () => boolean   // true if a run was actually in flight and got stopped
  // ── SimuCoin (F71, DESIGN §42) — app-level, per ACCOUNT. The registry stays
  // pure: GameWindow supplies these, delegating to the App-owned state so the
  // slash path and the coin button drive exactly the same lifecycle. Runs are
  // ASYNC (a store round-trip) while executors are synchronous, so simucoinRun
  // returns only whether it STARTED. The OUTCOME is reported separately: when
  // each account's run settles, GameWindow appends its `simucoinRowText` line
  // to the window that issued the command (plus the toast + coin popover).
  // Without that, `/simucoin check` said "Checking the SimuCoin store…" and
  // then nothing — the one command whose whole purpose is to answer "do I have
  // coins?" never answered it (Sekmeht, 2026-07-27). ──
  // ── Game wikis (v1.3.2): Elanthipedia for DragonRealms, the GemStone IV
  // Wiki for GemStone. ASYNC like simucoin: wikiLookup opens the best page and
  // its toast reports; contactWiki checks contacts' character pages and
  // GameWindow appends the outcome line when it lands. ──
  wikiName: () => string
  wikiLookup: (words: string) => void
  // ── Sage (v2.0.0, DESIGN §10): the chat helper, an Experience. sageToggle
  // opens or closes its window and says which; sageAsk shows it and asks
  // (false = an answer is still being written); sageClear forgets the chat. ──
  // 'off' = "Enable AI features" is off: Sage is an AI feature and is not
  // reachable then.
  /** Open the published User Guide in the browser at the section that best
   *  fits `topic` ('' = the top). Returns the section opened, or null when no
   *  section fits. */
  openGuide: (topic: string) => string | null
  sageToggle: () => 'opened' | 'closed' | 'off' | 'dr-only'
  sageAsk: (question: string) => boolean | 'off' | 'dr-only'
  sageClear: () => void
  /** How Sage opens: a list of questions to pick from ('guided') or free chat.
   *  With an argument it is set; either way the current one is returned. */
  sageMode: (mode?: 'guided' | 'chat') => 'guided' | 'chat'
  /** null = every contact. 'none' = no such contacts; 'busy' = a check is running. */
  contactWiki: (names: string[] | null) => 'started' | 'none' | 'busy'
  /** The Guild / Profession choices for this character's game. */
  contactGuildOptions: () => string[]
  /** v1.3.2: the other contact dropdowns' choices for the character's game. */
  contactFieldOptions: () => { race: string[]; gender: string[]; instance: string[]; status: string[] }
  simucoinStatus: () => SimuCoinRow[]
  simucoinRun: (claim: boolean, account?: string) =>
    'started' | 'none' | 'unconsented' | 'unknown-account' | 'busy'
}

// One account's outcome, in the shape the slash layer renders.
export type SimuCoinRow = {
  account: string; state: string
  balance: number | null; amount: number | null; message: string | null
}

// The ONE formatter for an account's result line. Shared by the bare
// `/simucoin` status readout AND by the async report `/simucoin check` and
// `claim` emit when their store round-trip finishes — so "what did it find?"
// reads identically no matter which command asked. Keep it that way: a second
// copy is how the two drift into describing the same state differently.
export function simucoinRowText(r: SimuCoinRow): string {
  const bal = r.balance != null ? `${r.balance} SimuCoins` : 'balance unknown'
  if (r.state === 'claimable')   return `${r.account}: ${r.amount} FREE SimuCoins ready to claim (${bal}) — /simucoin claim`
  if (r.state === 'claimed')     return `${r.account}: claimed ${r.amount} (${bal})`
  if (r.state === 'auth-failed') return `${r.account}: sign-in failed${r.message ? ` — ${r.message}` : ''}`
  if (r.state === 'error')       return `${r.account}: store unreachable${r.message ? ` — ${r.message}` : ''}`
  return `${r.account}: nothing to claim${r.message ? ` — ${r.message}` : ''} (${bal})`
}

// A result line is usually a plain string (rendered as internal-system text).
// A RICH line carries colored runs — e.g. /colors renders each name in its own
// color. `color` is a '#hex'; GameWindow maps it onto TextSegment.fg (inline
// color wins over the preset's CSS, the B200 mechanics).
export interface SlashRichSeg { text: string; color?: string }
export type SlashLine = string | { rich: SlashRichSeg[] }

export interface SlashResult {
  ok: boolean
  lines: SlashLine[]   // client-styled lines echoed into the main window
}

/** Plain text of a result line (for the Session Log + tests). */
export function slashLineText(l: SlashLine): string {
  return typeof l === 'string' ? l : l.rich.map(s => s.text).join('')
}

// ── Colors ───────────────────────────────────────────────────────────────────
// The palette lives in colors.ts (curated 16 > user customs > the standard web
// set — Genie's vocabulary). Re-exported so palette/consumers keep one import.

import {
  CURATED_COLORS, WEB_COLORS, resolveColor, resolveColorChoice, isHexColor, validateCustomColorName,
  activeCustomColors, colorLabel, expandHex, newColorId, tidyColorName, type CustomColor,
} from './colors'
import { RECOMMENDED_OLLAMA_MODEL, type AIBackend } from './aiConfig'
export { resolveColor }

/** True when a token was probably MEANT as a color (for targeted error text). */
function looksLikeColor(token: string): boolean {
  return token.startsWith('#') || resolveColor(token) !== null
}

// ── Tokenizer ────────────────────────────────────────────────────────────────

export interface SlashToken {
  value: string
  quoted: boolean
  key?: string      // present for key=value tokens (key lowercased)
  at: number        // where the token starts in the tokenized text…
  end: number       // …and the index just past it (a rewrite can splice it)
}

// Splits on whitespace, honoring "double quotes" (with \" escapes) and
// key=value pairs whose value may itself be quoted (mode=regex, name="my rule").
export function tokenizeSlash(input: string): SlashToken[] {
  const out: SlashToken[] = []
  let i = 0
  const n = input.length
  while (i < n) {
    while (i < n && /\s/.test(input[i])) i++
    if (i >= n) break
    const at = i
    let key: string | undefined
    // key= prefix (bare word followed by '=')
    const keyMatch = /^([A-Za-z][A-Za-z0-9_-]*)=/.exec(input.slice(i))
    if (keyMatch) { key = keyMatch[1].toLowerCase(); i += keyMatch[0].length }
    let value = ''
    let quoted = false
    if (input[i] === '"') {
      quoted = true
      i++
      while (i < n) {
        if (input[i] === '\\' && input[i + 1] === '"') { value += '"'; i += 2; continue }
        if (input[i] === '"') { i++; break }
        value += input[i++]
      }
    } else {
      while (i < n && !/\s/.test(input[i])) value += input[i++]
    }
    out.push({ value, quoted, key, at, end: i })
  }
  return out
}

// ── Registry ─────────────────────────────────────────────────────────────────

export interface SlashArgSpec {
  name: string                       // display name in the signature
  required: boolean
  kind: 'string' | 'color' | 'word'
  hint?: string
  // A required arg is normally also required NON-EMPTY (`/highlight add ""`
  // must not mint a dead empty-pattern rule). Set allowEmpty for the rare arg
  // where '' is meaningful — e.g. /sub add's replacement ("" = delete the text).
  allowEmpty?: boolean
  // The LAST arg only: every remaining word joins it, so `/wiki blood wolf`
  // needs no quotes (v1.3.2). Quoting still works.
  rest?: boolean
}

export interface SlashOptionSpec {
  key: string
  values?: string[]                  // enum; omitted = free string
  hint: string
}

export interface SlashCommandSpec {
  noun: string
  nounAliases: string[]
  verb: string                       // '' = noun-only command (e.g. /timestamps on)
  args: SlashArgSpec[]               // positional
  options: SlashOptionSpec[]         // key=value
  flags: string[]                    // bare booleans
  description: string
  example: string
  /** This command only OPENS or SHOWS something: it changes no rule and no
   *  setting, and sends nothing to the game. Sage may run such a command on a
   *  click; every other command is typed into the command bar for the player
   *  to send (Sekmeht, 2026-12-25). 'bare' = only when it is given no argument
   *  (`/theme` lists the themes, `/theme ivory` switches). Leave it off when
   *  in doubt: the cost is one extra press of Enter. */
  shows?: boolean | 'bare'
  run: (ctx: SlashContext, p: ParsedSlash) => SlashResult
}

/** Does this parsed command only open or show something (see `shows`)? */
export function commandShows(cmd: SlashCommandSpec, parsed: ParsedSlash): boolean {
  if (cmd.shows === true) return true
  if (cmd.shows === 'bare') return parsed.args.every(a => !a.trim()) && Object.keys(parsed.options).length === 0 && parsed.flags.size === 0
  return false
}

export interface ParsedSlash {
  args: string[]                        // positional values, in spec order
  options: Record<string, string>
  flags: Set<string>
}

const err = (...lines: SlashLine[]): SlashResult => ({ ok: false, lines })
const SAGE_OFF = 'Sage is an AI feature, and AI is off. Turn it on with /ai on, or in Settings → AI.'
const SAGE_DR_ONLY = 'Sage is for DragonRealms characters for now.'
const ok = (...lines: SlashLine[]): SlashResult => ({ ok: true, lines })

// /compass (v0.20.1): the corner words it accepts, short forms included.
const COMPASS_CORNER_WORDS: Record<string, CompassOptions['compassCorner']> = {
  br: 'bottom-right', 'bottom-right': 'bottom-right', bottomright: 'bottom-right',
  bl: 'bottom-left',  'bottom-left': 'bottom-left',   bottomleft: 'bottom-left',
  tr: 'top-right',    'top-right': 'top-right',       topright: 'top-right',
  tl: 'top-left',     'top-left': 'top-left',         topleft: 'top-left',
}

// /vitals text's words → the setting. Wrayth's terms and the obvious synonyms.
const VITALS_TEXT_WORDS: Record<string, VitalsText> = {
  percent: 'percent', percentage: 'percent', pct: 'percent',
  numbers: 'values', values: 'values', numeric: 'values',
  name: 'label', label: 'label', none: 'label', off: 'label',
}
const VITALS_TEXT_DESC: Record<VitalsText, string> = {
  percent: 'a percentage (Health 87%)',
  values: "the game's numbers (Health 310/355)",
  label: 'the name only (Health); hover a bar for the full reading',
}

function vitalsTextSummary(s: { text: VitalsText; hasValues: boolean }, justSet?: VitalsText): string {
  // No GS4-style example (310/355) for a DR character: its bars never show it.
  const what = s.text === 'values' && !s.hasValues ? "the game's numbers" : VITALS_TEXT_DESC[s.text]
  const head = `${justSet ? 'Vitals bars now show' : 'Vitals bars show'} ${what}.`
  const note = s.text === 'values' && !s.hasValues
    ? ' DragonRealms sends percentages, so this character\'s bars keep them.'
    : ''
  return `${head}${note} Change it with /vitals text percent|numbers|name, or Settings → Layout → Vitals bar text.`
}

/** The bare /compass report — one line, every option. */
function compassSummary(c: CompassOptions): string {
  if (!c.compassVisible) return 'Compass: hidden. /compass on shows it.'
  return `Compass: ${c.compassSize}, ${c.compassCorner.replace('-', ' ')} corner, `
    + `${c.compassBacking === 'none' ? 'no backing' : `${c.compassBacking} backing`}, `
    + `unavailable exits at ${Math.round(c.compassDimOpacity * 100)}%, `
    + `click-to-walk ${c.compassClickable ? 'on' : 'off'}.`
}

// Shared summary formatters (also used by /list output).
// Reports what the rule actually DOES. `effect` was missing, so
// `/highlight add "dragon" gold effect=shimmer` confirmed the rule without ever
// mentioning the shimmer — and `effectiveEffect` folds the legacy `glow` bool
// in, so a glow rule still reads "glow".
const hlSummary = (r: HighlightRule) => {
  const fx = effectiveEffect(r.style)
  return `"${r.pattern}" (${colorLabel(r.style.textColor)}${r.style.bgColor !== 'transparent' ? ` on ${colorLabel(r.style.bgColor)}` : ''}${r.style.bold ? ', bold' : ''}${fx !== 'none' ? `, ${fx}` : ''}${r.caseSensitive ? ', case-sensitive' : ''}, ${r.scope}, ${r.mode})`
}
const muteSummary = (r: MuteRule) =>
  `"${r.pattern}" (${r.scope === 'line' ? 'hides line' : 'strips match'}, ${r.mode}${r.stream ? `, ${r.stream} only` : ''})`
const subSummary = (r: SubstituteRule) =>
  `"${r.pattern}" → "${r.replacement}" (${r.mode})`

// Generic remove-by-pattern-or-name across a rule list.
function removeRules<T extends { pattern: string; name: string }>(
  rules: T[], target: string,
): { kept: T[]; removed: T[] } {
  const t = target.toLowerCase()
  const removed = rules.filter(r => r.pattern.toLowerCase() === t || (r.name && r.name.toLowerCase() === t))
  return { kept: rules.filter(r => !removed.includes(r)), removed }
}

// Phase 2 `edit` verb body, shared by every editable rule type: find by the
// noun's match field (pattern/input) or name, open the editor, report.
function editRule<T extends { id: string; name: string }>(
  ctx: SlashContext, tab: SlashEditorTab, kind: string, rules: T[], target: string, fieldOf: (r: T) => string,
): SlashResult {
  const t = target.toLowerCase()
  const matches = rules.filter(r => fieldOf(r).toLowerCase() === t || (r.name && r.name.toLowerCase() === t))
  if (matches.length === 0) return err(`No ${kind} matches "${target}" (by ${kind === 'alias' ? 'input' : 'pattern'} or name) — /${kind === 'substitute' ? 'sub' : kind} list to see them.`)
  ctx.openRuleEditor(tab, matches[0].id)
  return ok(`Opened "${fieldOf(matches[0])}" in the editor${matches.length > 1 ? ` (first of ${matches.length} matches)` : ''}.`)
}

function listRules<T>(kind: string, rules: T[], filter: string | undefined, summarize: (r: T) => string, patternOf: (r: T) => string, where = 'the Automations panel'): SlashResult {
  const f = filter?.toLowerCase()
  const matched = f ? rules.filter(r => patternOf(r).toLowerCase().includes(f)) : rules
  if (matched.length === 0) return ok(f ? `No ${kind}s match "${filter}".` : `No ${kind}s defined.`)
  const MAX = 15
  const lines = matched.slice(0, MAX).map(r => `  · ${summarize(r)}`)
  if (matched.length > MAX) lines.push(`  … and ${matched.length - MAX} more (see ${where}).`)
  return ok(`${matched.length} ${kind}${matched.length === 1 ? '' : 's'}${f ? ` matching "${filter}"` : ''}:`, ...lines)
}

// `/ai catchup 30m` — a free-form duration. Type whatever you actually mean:
//   27m · 4m · 90 (bare = minutes) · 2h · 2.7h · 1.5h · 1h30m · 1h30
// Fractions are allowed on either unit and the result is rounded to whole
// minutes. Returns minutes, or null when the token isn't a duration at all.
// Ceiling raised 24h → 1 YEAR in v0.17.1: Catch Me Up now reads the session LOG
// (day-by-day in main), so long windows are supported. The 24h cap was a leftover
// from the screen-only era (the screen buffer couldn't reach past a few thousand
// lines anyway). Keep it aligned with the largest CATCHUP_TIERS window.
export const CATCHUP_MAX_MINUTES = 366 * 24 * 60
export function parseDuration(token: string): number | null {
  const t = token.trim().toLowerCase()
  if (!t) return null
  const num = String.raw`\d+(?:\.\d+)?`
  // Combined form first, so "1h30m" doesn't get mistaken for a bare "1h".
  const combo = new RegExp(`^(${num})\\s*h\\s*(${num})\\s*m?$`).exec(t)
  // Units (Sekmeht): m=minute, h=hour, d=day, mo=month, y=year. `mo` MUST be
  // matched before `m` — the alternation is longest-first, otherwise "2mo" would
  // read as 2 minutes with a stray "o" (and, with `$` anchored, fail outright).
  // Bare number = minutes, as before.
  const UNIT_MINUTES: Record<string, number> = {
    m: 1, h: 60, d: 60 * 24, mo: 60 * 24 * 30, y: 60 * 24 * 365,
  }
  const single = combo ? null : new RegExp(`^(${num})\\s*(mo|m|h|d|y)?$`).exec(t)
  let mins: number
  if (combo) {
    mins = Number(combo[1]) * 60 + Number(combo[2])
  } else if (single) {
    mins = Number(single[1]) * (UNIT_MINUTES[single[2] ?? 'm'] ?? 1)
  } else {
    return null
  }
  if (!Number.isFinite(mins)) return null
  const rounded = Math.round(mins)
  return rounded > 0 ? rounded : null   // "0.2m" rounds to nothing — reject it
}

/** Summary tag for a command action that does NOT wait for roundtime — the
 *  exception is what's worth printing, since waiting is the default. */
const rtNote = (a: TriggerAction): string =>
  a.type === 'command' && a.command && !actionWaitsForRt(a) && !a.command.trimStart().startsWith(';')
    ? ' (ignores RT)' : ''

const MODE_OPT: SlashOptionSpec = { key: 'mode', values: ['text', 'phrase', 'regex'], hint: 'how the pattern matches (text = whole words, phrase = exact substring, regex)' }
const CASE_OPT: SlashOptionSpec = { key: 'case', values: ['on', 'off'], hint: 'case-sensitive matching' }

export const SLASH_COMMANDS: SlashCommandSpec[] = [
  // ── /highlight ──────────────────────────────────────────────────────────
  {
    noun: 'highlight', nounAliases: ['hl'], verb: 'add',
    args: [
      { name: '"pattern"', required: true, kind: 'string', hint: 'the text to highlight' },
      { name: 'color', required: false, kind: 'color', hint: 'named color or #hex (default gold) — one of YOUR colors stays linked; quote a name with spaces; /colors shows them' },
    ],
    options: [
      { key: 'bg', hint: 'background color (named or #hex; one of yours stays linked)' },
      MODE_OPT,
      { key: 'scope', values: ['match', 'line'], hint: 'color just the match, or the whole line' },
      CASE_OPT,
      { key: 'effect', values: HIGHLIGHT_EFFECTS.map(e => e.value), hint: 'a text effect: glow, shimmer, rainbow, pulse, gold, gradient, fire, frost, neon, wave, bounce' },
      { key: 'name', hint: 'a label for the rule' },
    ],
    flags: ['bold', 'glow'],
    description: 'Create a highlight for matching text',
    example: '/highlight add "dragon" gold effect=shimmer',
    run: (ctx, p) => {
      const [pattern, colorTok] = p.args
      const rule = newHighlight(pattern, (p.options.scope as 'match' | 'line') ?? 'match')
      // F115: one of YOUR colors resolves to a LINK, so the rule follows later
      // edits to it; a built-in, web name or #hex is stored as that hex.
      if (colorTok) {
        const c = resolveColorChoice(colorTok)
        if (!c) return err(`"${colorTok}" isn't a color — use a name (red, blue, gold, one of yours) or #hex.`)
        rule.style.textColor = c
        rule.style.glowColor = c
      }
      if (p.options.bg) {
        const c = resolveColorChoice(p.options.bg)
        if (!c) return err(`bg "${p.options.bg}" isn't a color — use a name or #hex.`)
        rule.style.bgColor = c
      }
      if (p.options.mode) rule.mode = p.options.mode as HighlightRule['mode']
      if (p.options.case) rule.caseSensitive = p.options.case === 'on'
      if (p.options.name) rule.name = p.options.name
      if (p.options.effect) {
        const fx = p.options.effect.toLowerCase()
        if (!HIGHLIGHT_EFFECTS.some(e => e.value === fx)) return err(`"${p.options.effect}" isn't an effect — try glow, shimmer, rainbow, pulse, gold, gradient, fire, frost, neon, wave, or bounce.`)
        rule.style.effect = fx as HighlightRule['style']['effect']
        rule.style.glow = fx === 'glow'
      }
      if (p.flags.has('bold')) rule.style.bold = true
      if (p.flags.has('glow')) rule.style.glow = true
      if (rule.mode === 'regex') { try { new RegExp(rule.pattern) } catch { return err(`"${rule.pattern}" isn't a valid regex.`) } }
      ctx.applyHighlights([...ctx.getHighlights(), rule])
      return ok(`Highlight added: ${hlSummary(rule)}`)
    },
  },
  {
    noun: 'highlight', nounAliases: ['hl'], verb: 'remove',
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the rule(s) to remove' }],
    options: [], flags: [],
    description: 'Remove highlight(s) by pattern or name',
    example: '/highlight remove "goblin"',
    run: (ctx, p) => {
      const { kept, removed } = removeRules(ctx.getHighlights(), p.args[0])
      if (removed.length === 0) return err(`No highlight matches "${p.args[0]}" (by pattern or name).`)
      ctx.applyHighlights(kept)
      return ok(`Removed ${removed.length} highlight${removed.length === 1 ? '' : 's'}: ${removed.map(r => `"${r.pattern}"`).join(', ')}`)
    },
  },
  {
    noun: 'highlight', nounAliases: ['hl'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show patterns containing this' }],
    options: [], flags: [],
    description: 'List highlights (optionally filtered)',
    example: '/highlight list gob',
    run: (ctx, p) => listRules('highlight', ctx.getHighlights(), p.args[0], hlSummary, r => r.pattern),
  },
  {
    noun: 'highlight', nounAliases: ['hl'], verb: 'edit', shows: true,
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the highlight to edit' }],
    options: [], flags: [],
    description: 'Open a highlight in the Automations editor',
    example: '/highlight edit "goblin"',
    run: (ctx, p) => editRule(ctx, 'highlights', 'highlight', ctx.getHighlights(), p.args[0].trim(), r => r.pattern),
  },

  // ── /mute ───────────────────────────────────────────────────────────────
  {
    noun: 'mute', nounAliases: ['gag'], verb: 'add',
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'lines matching this get hidden' }],
    options: [
      { key: 'scope', values: ['line', 'match'], hint: 'hide the whole line, or strip just the matched text' },
      MODE_OPT,
      CASE_OPT,
      { key: 'name', hint: 'a label for the rule' },
    ],
    flags: [],
    description: 'Hide lines (or strip text) matching a pattern',
    example: '/mute add "swirling fog"',
    run: (ctx, p) => {
      const rule = newMute(p.args[0], (p.options.mode as MuteRule['mode']) ?? 'phrase')
      if (p.options.scope) rule.scope = p.options.scope as MuteRule['scope']
      if (p.options.case) rule.caseSensitive = p.options.case === 'on'
      if (p.options.name) rule.name = p.options.name
      if (rule.mode === 'regex') { try { new RegExp(rule.pattern) } catch { return err(`"${rule.pattern}" isn't a valid regex.`) } }
      ctx.applyMutes([...ctx.getMutes(), rule])
      return ok(`Mute added: ${muteSummary(rule)}`)
    },
  },
  {
    noun: 'mute', nounAliases: ['gag'], verb: 'remove',
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the rule(s) to remove' }],
    options: [], flags: [],
    description: 'Remove mute(s) by pattern or name',
    example: '/mute remove "swirling fog"',
    run: (ctx, p) => {
      const { kept, removed } = removeRules(ctx.getMutes(), p.args[0])
      if (removed.length === 0) return err(`No mute matches "${p.args[0]}" (by pattern or name).`)
      ctx.applyMutes(kept)
      return ok(`Removed ${removed.length} mute${removed.length === 1 ? '' : 's'}: ${removed.map(r => `"${r.pattern}"`).join(', ')}`)
    },
  },
  {
    noun: 'mute', nounAliases: ['gag'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show patterns containing this' }],
    options: [], flags: [],
    description: 'List mutes (optionally filtered)',
    example: '/mute list',
    run: (ctx, p) => listRules('mute', ctx.getMutes(), p.args[0], muteSummary, r => r.pattern),
  },
  {
    noun: 'mute', nounAliases: ['gag'], verb: 'edit', shows: true,
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the mute to edit' }],
    options: [], flags: [],
    description: 'Open a mute in the Automations editor',
    example: '/mute edit "swirling fog"',
    run: (ctx, p) => editRule(ctx, 'mutes', 'mute', ctx.getMutes(), p.args[0].trim(), r => r.pattern),
  },

  // ── /sub ────────────────────────────────────────────────────────────────
  {
    noun: 'sub', nounAliases: ['substitute'], verb: 'add',
    args: [
      { name: '"pattern"', required: true, kind: 'string', hint: 'the text to rewrite' },
      { name: '"replacement"', required: true, kind: 'string', allowEmpty: true, hint: 'what it becomes ($1, $& capture refs ok; "" deletes the text)' },
    ],
    options: [MODE_OPT, CASE_OPT, { key: 'name', hint: 'a label for the rule' }],
    flags: [],
    description: 'Rewrite matching text into something else',
    example: '/sub add "a musty odor" "STINK"',
    run: (ctx, p) => {
      const rule = newSubstitute(p.args[0], p.args[1])
      if (p.options.mode) rule.mode = p.options.mode as SubstituteRule['mode']
      if (p.options.case) rule.caseSensitive = p.options.case === 'on'
      if (p.options.name) rule.name = p.options.name
      if (rule.mode === 'regex') { try { new RegExp(rule.pattern) } catch { return err(`"${rule.pattern}" isn't a valid regex.`) } }
      ctx.applySubstitutes([...ctx.getSubstitutes(), rule])
      return ok(`Substitute added: ${subSummary(rule)}`)
    },
  },
  {
    noun: 'sub', nounAliases: ['substitute'], verb: 'remove',
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the rule(s) to remove' }],
    options: [], flags: [],
    description: 'Remove substitute(s) by pattern or name',
    example: '/sub remove "a musty odor"',
    run: (ctx, p) => {
      const { kept, removed } = removeRules(ctx.getSubstitutes(), p.args[0])
      if (removed.length === 0) return err(`No substitute matches "${p.args[0]}" (by pattern or name).`)
      ctx.applySubstitutes(kept)
      return ok(`Removed ${removed.length} substitute${removed.length === 1 ? '' : 's'}: ${removed.map(r => `"${r.pattern}"`).join(', ')}`)
    },
  },
  {
    noun: 'sub', nounAliases: ['substitute'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show patterns containing this' }],
    options: [], flags: [],
    description: 'List substitutes (optionally filtered)',
    example: '/sub list',
    run: (ctx, p) => listRules('substitute', ctx.getSubstitutes(), p.args[0], subSummary, r => r.pattern),
  },
  {
    noun: 'sub', nounAliases: ['substitute'], verb: 'edit', shows: true,
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the substitute to edit' }],
    options: [], flags: [],
    description: 'Open a substitute in the Automations editor',
    example: '/sub edit "a musty odor"',
    run: (ctx, p) => editRule(ctx, 'substitutes', 'substitute', ctx.getSubstitutes(), p.args[0].trim(), r => r.pattern),
  },

  // ── /alias ──────────────────────────────────────────────────────────────
  {
    noun: 'alias', nounAliases: ['aliases'], verb: 'add',
    args: [
      { name: '"input"', required: true, kind: 'string', hint: 'what you type (the first word(s) of a command)' },
      { name: '"commands"', required: true, kind: 'string', hint: 'what gets sent — separate multiple with ; ($1 $rest args ok)' },
    ],
    options: [
      { key: 'delay', hint: 'ms between each command (e.g. delay=500)' },
      { key: 'name', hint: 'a label for the rule' },
    ],
    flags: ['passthrough'],
    description: 'Create a typed-command alias',
    example: '/alias add "hh" "health;heal"',
    run: (ctx, p) => {
      const input = p.args[0].trim()
      const aliases = ctx.getAliases()
      if (aliases.some(a => a.input.toLowerCase() === input.toLowerCase()))
        return err(`An alias "${input}" already exists — /alias edit "${input}" to change it, or /alias remove first.`)
      const commands = p.args[1].split(';').map(c => c.trim()).filter(Boolean)
      if (commands.length === 0) return err('The alias needs at least one command to send.')
      let delayMs = 0
      if (p.options.delay !== undefined) {
        delayMs = Number(p.options.delay)
        if (!Number.isFinite(delayMs) || delayMs < 0) return err(`delay= must be a number of milliseconds — not "${p.options.delay}".`)
      }
      const rule = newAlias(input)
      rule.commands = commands
      rule.delayMs = delayMs
      if (p.options.name) rule.name = p.options.name
      if (p.flags.has('passthrough')) rule.passThrough = true
      ctx.applyAliases([...aliases, rule])
      return ok(`Alias added: "${input}" → ${commands.join('; ')}${delayMs ? ` (${delayMs}ms between)` : ''}`)
    },
  },
  {
    noun: 'alias', nounAliases: ['aliases'], verb: 'remove',
    args: [{ name: '"input"', required: true, kind: 'string', hint: 'input or name of the alias(es) to remove' }],
    options: [], flags: [],
    description: 'Remove alias(es) by input or name',
    example: '/alias remove "hh"',
    run: (ctx, p) => {
      const t = p.args[0].trim().toLowerCase()
      const aliases = ctx.getAliases()
      const removed = aliases.filter(a => a.input.toLowerCase() === t || (a.name && a.name.toLowerCase() === t))
      if (removed.length === 0) return err(`No alias matches "${p.args[0]}" (by input or name).`)
      ctx.applyAliases(aliases.filter(a => !removed.includes(a)))
      return ok(`Removed ${removed.length} alias${removed.length === 1 ? '' : 'es'}: ${removed.map(a => `"${a.input}"`).join(', ')}`)
    },
  },
  {
    noun: 'alias', nounAliases: ['aliases'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show inputs containing this' }],
    options: [], flags: [],
    description: 'List aliases (optionally filtered)',
    example: '/alias list',
    run: (ctx, p) => listRules('alias', ctx.getAliases(), p.args[0],
      a => `"${a.input}" → ${a.commands.join('; ')}${a.delayMs ? ` (${a.delayMs}ms)` : ''}${a.passThrough ? ' +passthrough' : ''}`,
      a => a.input),
  },
  {
    noun: 'alias', nounAliases: ['aliases'], verb: 'edit', shows: true,
    args: [{ name: '"input"', required: true, kind: 'string', hint: 'input or name of the alias to edit' }],
    options: [], flags: [],
    description: 'Open an alias in the Automations editor',
    example: '/alias edit "hh"',
    run: (ctx, p) => editRule(ctx, 'aliases', 'alias', ctx.getAliases(), p.args[0].trim(), a => a.input),
  },

  // ── /trigger (quick-form) ───────────────────────────────────────────────
  {
    noun: 'trigger', nounAliases: ['triggers'], verb: 'add',
    args: [
      { name: '"pattern"', required: true, kind: 'string', hint: 'the game text to react to' },
      { name: 'do', required: false, kind: 'word', hint: 'the word "do" (reads nicely; optional)' },
      { name: '"command"', required: false, kind: 'string', hint: 'the command to send when it fires' },
    ],
    options: [
      MODE_OPT,
      CASE_OPT,
      { key: 'cooldown', hint: 'seconds before it can fire again (e.g. cooldown=10)' },
      { key: 'rt', hint: 'wait (default) = hold the command until roundtime clears · now = send even during roundtime', values: ['wait', 'now'] },
      { key: 'name', hint: 'a label for the rule' },
    ],
    flags: ['once'],
    description: 'Quick trigger: when text matches, send a command once roundtime clears (gates/multi-action in the editor)',
    example: '/trigger add "You feel fully rested" do "stand"',
    run: (ctx, p) => {
      // Accept both `"pattern" do "command"` and `"pattern" "command"` — the
      // literal `do` is readable sugar, not load-bearing.
      const [pattern, a, b] = p.args
      const command = (a === 'do' ? b : a)?.trim()
      if (!command) return err(`Missing the command to send — e.g. ${'`'}/trigger add "You feel fully rested" do "stand"${'`'}`)
      const rule = newTrigger(pattern)
      if (p.options.mode) rule.mode = p.options.mode as TriggerRule['mode']
      if (p.options.case) rule.caseSensitive = p.options.case === 'on'
      if (p.options.name) rule.name = p.options.name
      if (p.options.cooldown !== undefined) {
        const cd = Number(p.options.cooldown)
        if (!Number.isFinite(cd) || cd < 0) return err(`cooldown= must be a number of seconds — not "${p.options.cooldown}".`)
        rule.cooldownSeconds = cd
      }
      if (p.flags.has('once')) rule.oneShot = true
      if (rule.mode === 'regex') { try { new RegExp(rule.pattern) } catch { return err(`"${rule.pattern}" isn't a valid regex.`) } }
      rule.actions[0].command = command   // newTrigger ships with one command action
      if (p.options.rt === 'now') rule.actions[0].waitForRt = false
      ctx.applyTriggers([...ctx.getTriggers(), rule])
      return ok(`Trigger added: "${pattern}" → ${command}${rtNote(rule.actions[0])}${rule.cooldownSeconds ? ` (cooldown ${rule.cooldownSeconds}s)` : ''}${rule.oneShot ? ' (once)' : ''} — gates/more actions in the editor (/trigger edit).`)
    },
  },
  {
    // Any action, through the editor: the quick form above makes only a
    // Command trigger, by design (gates and several actions are the editor's).
    noun: 'trigger', nounAliases: ['triggers'], verb: 'new', shows: true,
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'the game text to react to' }],
    options: [
      { key: 'action', values: TRIGGER_ACTIONS.map(a => a.type), hint: `what it does when it fires (default command): ${TRIGGER_ACTIONS.map(a => `${a.type} = ${a.desc.replace(/\.$/, '').replace(/^(\w)/, c => c.toLowerCase())}`).join(' · ')}` },
    ],
    flags: [],
    description: 'Open the trigger editor on a new trigger for this text, with the action you name already chosen (nothing is saved until you click Save)',
    example: '/trigger new "tiny white dove" action=webhook',
    run: (ctx, p) => {
      const type = (p.options.action as ActionType | undefined) ?? 'command'
      const a = TRIGGER_ACTIONS.find(x => x.type === type)!
      ctx.newTriggerDraft(p.args[0], type)
      return ok(`Opened the trigger editor on a new ${a.name} trigger for "${p.args[0]}". Fill in ${a.fill === 'nothing' ? 'the rest' : a.fill}, then click Save.`)
    },
  },
  {
    noun: 'trigger', nounAliases: ['triggers'], verb: 'remove',
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the trigger(s) to remove' }],
    options: [], flags: [],
    description: 'Remove trigger(s) by pattern or name',
    example: '/trigger remove "You feel fully rested"',
    run: (ctx, p) => {
      const { kept, removed } = removeRules(ctx.getTriggers(), p.args[0])
      if (removed.length === 0) return err(`No trigger matches "${p.args[0]}" (by pattern or name).`)
      ctx.applyTriggers(kept)
      return ok(`Removed ${removed.length} trigger${removed.length === 1 ? '' : 's'}: ${removed.map(r => `"${r.pattern}"`).join(', ')}`)
    },
  },
  {
    noun: 'trigger', nounAliases: ['triggers'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show patterns containing this' }],
    options: [], flags: [],
    description: 'List triggers (optionally filtered)',
    example: '/trigger list',
    run: (ctx, p) => listRules('trigger', ctx.getTriggers(), p.args[0],
      r => {
        const act = r.actions[0]
        const what = act?.type === 'command' && act.command ? `${act.command}${rtNote(act)}` : `${r.actions.length} action${r.actions.length === 1 ? '' : 's'}`
        return `"${r.pattern}" → ${what} (${r.watchStream}, ${r.mode}${r.cooldownSeconds ? `, cd ${r.cooldownSeconds}s` : ''}${r.oneShot ? ', once' : ''})`
      },
      r => r.pattern),
  },
  {
    noun: 'trigger', nounAliases: ['triggers'], verb: 'edit', shows: true,
    args: [{ name: '"pattern"', required: true, kind: 'string', hint: 'pattern or name of the trigger to edit' }],
    options: [], flags: [],
    description: 'Open a trigger in the Automations editor',
    example: '/trigger edit "You feel fully rested"',
    run: (ctx, p) => editRule(ctx, 'triggers', 'trigger', ctx.getTriggers(), p.args[0].trim(), r => r.pattern),
  },

  // ── /contact ────────────────────────────────────────────────────────────
  {
    noun: 'contact', nounAliases: ['contacts'], verb: 'add',
    args: [
      { name: '"name"', required: true, kind: 'string', hint: 'the player name (one word)' },
      { name: 'template', required: false, kind: 'string', hint: 'an existing template (e.g. Friends, Enemies)' },
    ],
    options: [
      { key: 'template', hint: 'same as the positional template' },
      { key: 'guild', hint: `their guild, or a GemStone profession (${DR_GUILDS.filter(g => g !== 'Unknown').slice(0, 3).join(', ')}, …)` },
      { key: 'race', hint: "their race (Human, Elf, Gor'Tog, …)" },
      { key: 'gender', hint: 'Male or Female' },
      { key: 'instance', hint: 'Prime, Platinum, or Fallen (GemStone: Shattered)' },
      { key: 'status', hint: 'Active, Dead or Retired' },
      { key: 'notes', hint: 'a note on the contact' },
    ],
    flags: [],
    description: 'Add a player as a contact (or move one to a template)',
    example: '/contact add "Bob" Friends',
    run: (ctx, p) => {
      const rawName = p.args[0].trim()
      if (!/^[A-Za-z][A-Za-z'-]*$/.test(rawName)) return err(`"${rawName}" doesn't look like a player name (one word, letters only).`)
      const name = rawName[0].toUpperCase() + rawName.slice(1)
      // Resolve template by name (case-insensitive) — must EXIST; a typo must
      // not silently mint an empty template (that's /template add's job).
      const tplName = p.options.template ?? p.args[1]
      let template: ContactTemplate | null = null
      if (tplName) {
        template = ctx.getContactTemplates().find(t => t.name.toLowerCase() === tplName.toLowerCase()) ?? null
        if (!template) {
          const names = ctx.getContactTemplates().map(t => t.name).join(', ')
          return err(`No contact template "${tplName}". You have: ${names || '(none)'}. Create one with /template add.`)
        }
      }
      let guild: string | undefined
      if (p.options.guild) {
        // The character's game's list (v1.3.2): DR guilds, or GemStone professions.
        const opts = ctx.contactGuildOptions()
        guild = opts.find(g => g.toLowerCase() === p.options.guild.toLowerCase())
        if (!guild) return err(`"${p.options.guild}" isn't one of: ${opts.filter(g => g !== 'Unknown').join(', ')}.`)
      }
      // The other dropdowns (v1.3.2): each must be one of the game's choices,
      // matched by letters (so gortog is Gor'Tog).
      const fieldOpts = ctx.contactFieldOptions()
      const fields: Partial<Record<'race' | 'gender' | 'instance' | 'status', string>> = {}
      for (const k of ['race', 'gender', 'instance', 'status'] as const) {
        const raw = p.options[k]
        if (!raw) continue
        const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
        const hit = fieldOpts[k].find(o => o && key(o) === key(raw))
        if (!hit) return err(`"${raw}" isn't a ${k} here. One of: ${fieldOpts[k].filter(Boolean).join(', ')}.`)
        fields[k] = hit
      }
      const contacts = ctx.getContacts()
      const existing = findContactByName(contacts, name)
      if (existing) {
        // "Add Bob to Enemies" is the same gesture whether or not he's already a
        // contact — with a template (or guild/notes) given, UPDATE those fields.
        if (!template && !guild && !p.options.notes && Object.keys(fields).length === 0) return err(`${existing.name} is already a contact. Give a template to move them: /contact add "${existing.name}" Enemies`)
        const updated = contacts.map(c => c === existing ? {
          ...c,
          ...(template ? { templateId: template.id } : {}),
          ...(guild ? { guild } : {}),
          ...fields,
          ...(p.options.notes ? { notes: p.options.notes } : {}),
        } : c)
        ctx.applyContacts(updated)
        return ok(`${existing.name} updated${template ? ` — moved to ${template.name}` : ''}.`)
      }
      const contact = newContact()
      contact.name = name
      if (template) contact.templateId = template.id
      if (guild) contact.guild = guild
      Object.assign(contact, fields)
      if (p.options.notes) contact.notes = p.options.notes
      ctx.applyContacts([...contacts, contact])
      // Check their character page once, like any new contact (v1.3.2).
      ctx.contactWiki([name])
      return ok(`Contact added: ${name}${template ? ` (${template.name})` : ' (no template)'}. Checking ${ctx.wikiName()} for their page…`)
    },
  },
  {
    noun: 'contact', nounAliases: ['contacts'], verb: 'wiki',
    args: [{ name: '"name"|all', required: false, kind: 'string', hint: 'one contact, or all of them (omit for all)' }],
    options: [], flags: [],
    description: "Read contacts' character pages from the game's wiki (Elanthipedia or the GemStone IV Wiki) into the contacts",
    example: '/contact wiki "Bob"',
    run: (ctx, p) => {
      const want = (p.args[0] ?? '').trim()
      const all = !want || want.toLowerCase() === 'all'
      if (!all && !findContactByName(ctx.getContacts(), want)) return err(`No contact named "${want}". /contact list shows them.`)
      const r = ctx.contactWiki(all ? null : [want])
      if (r === 'none') return err('You have no contacts yet. /contact add "Name" adds one.')
      if (r === 'busy') return err(`A ${ctx.wikiName()} check is already running.`)
      return ok(all ? `Checking every contact on ${ctx.wikiName()}…` : `Checking ${ctx.wikiName()} for ${want}…`)
    },
  },
  {
    noun: 'contact', nounAliases: ['contacts'], verb: 'remove',
    args: [{ name: '"name"', required: true, kind: 'string', hint: 'the contact to remove' }],
    options: [], flags: [],
    description: 'Remove a contact by name',
    example: '/contact remove "Bob"',
    run: (ctx, p) => {
      const t = p.args[0].trim().toLowerCase()
      const contacts = ctx.getContacts()
      const removed = contacts.filter(c => c.name.toLowerCase() === t)
      if (removed.length === 0) return err(`No contact named "${p.args[0]}".`)
      ctx.applyContacts(contacts.filter(c => !removed.includes(c)))
      return ok(`Removed contact ${removed.map(c => c.name).join(', ')}.`)
    },
  },
  {
    noun: 'contact', nounAliases: ['contacts'], verb: 'list', shows: true,
    args: [{ name: 'filter', required: false, kind: 'string', hint: 'only show names containing this' }],
    options: [], flags: [],
    description: 'List contacts (name · template · last seen)',
    example: '/contact list',
    run: (ctx, p) => {
      const templates = ctx.getContactTemplates()
      return listRules('contact', ctx.getContacts(), p.args[0],
        c => `${c.name}${c.templateId ? ` [${templates.find(t => t.id === c.templateId)?.name ?? '?'}]` : ''} — seen ${formatLastSeen(c.lastSeen)}`,
        c => c.name, 'the Contacts panel')
    },
  },

  // ── /template (contact templates) ───────────────────────────────────────
  {
    noun: 'template', nounAliases: ['tpl', 'templates'], verb: 'add',
    args: [
      { name: '"name"', required: true, kind: 'string', hint: 'the template name (e.g. Watchlist)' },
      { name: 'color', required: false, kind: 'color', hint: 'name color — named color or #hex; one of YOUR colors stays linked (/colors shows them)' },
    ],
    options: [
      { key: 'bg', hint: 'background color behind the name' },
      { key: 'tag', hint: 'a prefix shown before the name, e.g. tag="[W]"' },
    ],
    flags: ['bold', 'tagbold'],
    description: 'Create a contact template (a reusable name style)',
    example: '/template add "Watchlist" orange tag="[W]" bold',
    run: (ctx, p) => {
      const name = p.args[0].trim()
      if (!name) return err('The template needs a name.')
      const templates = ctx.getContactTemplates()
      if (templates.some(t => t.name.toLowerCase() === name.toLowerCase()))
        return err(`A template named "${name}" already exists — /contact add "Name" ${name} assigns it.`)
      const tpl = newTemplate()
      tpl.name = name
      if (p.args[1]) {
        const c = resolveColorChoice(p.args[1])
        if (!c) return err(`"${p.args[1]}" isn't a color — use a name (red, blue, gold, one of yours) or #hex.`)
        tpl.textColor = c
        tpl.tagColor = c   // the built-ins pair tag color with text color
      }
      if (p.options.bg) {
        const c = resolveColorChoice(p.options.bg)
        if (!c) return err(`bg "${p.options.bg}" isn't a color — use a name or #hex.`)
        tpl.bgColor = c
      }
      if (p.options.tag) tpl.tagText = p.options.tag
      if (p.flags.has('bold')) tpl.bold = true
      // The tag's bold is its OWN flag, like its color and effect: someone may
      // want the tag to shout while the name stays plain.
      if (p.flags.has('tagbold')) tpl.tagBold = true
      ctx.applyContactTemplates([...templates, tpl])
      return ok(`Template added: ${name} (${colorLabel(tpl.textColor)}${tpl.tagText ? `, tag ${tpl.tagText}` : ''}${tpl.bold ? ', bold' : ''}${tpl.tagBold ? ', bold tag' : ''}) — /contact add "Name" ${name} assigns it.`)
    },
  },
  {
    noun: 'template', nounAliases: ['tpl', 'templates'], verb: 'remove',
    args: [{ name: '"name"', required: true, kind: 'string', hint: 'the template to remove' }],
    options: [], flags: [],
    description: 'Remove a contact template (its contacts stay, unstyled)',
    example: '/template remove "Watchlist"',
    run: (ctx, p) => {
      const t = p.args[0].trim().toLowerCase()
      const templates = ctx.getContactTemplates()
      const removed = templates.filter(x => x.name.toLowerCase() === t)
      if (removed.length === 0) return err(`No template named "${p.args[0]}". You have: ${templates.map(x => x.name).join(', ')}.`)
      // Mirror ContactsPanel.deleteTemplate: remove the template only; member
      // contacts keep their entry (their templateId dangles harmlessly — the
      // renderer's template lookup already tolerates a missing id).
      ctx.applyContactTemplates(templates.filter(x => !removed.includes(x)))
      const memberCount = ctx.getContacts().filter(c => removed.some(x => x.id === c.templateId)).length
      const lines = [`Removed template ${removed.map(x => x.name).join(', ')}${memberCount ? ` — ${memberCount} contact${memberCount === 1 ? ' keeps its entry but loses' : 's keep their entries but lose'} the styling.` : '.'}`]
      if (removed.some(x => x.isDefault)) lines.push('  (Friends/Enemies are built-ins — a removed built-in returns next session.)')
      return { ok: true, lines }
    },
  },
  {
    noun: 'template', nounAliases: ['tpl', 'templates'], verb: 'list', shows: true,
    args: [], options: [], flags: [],
    description: 'List contact templates and how many contacts use each',
    example: '/template list',
    run: (ctx) => {
      const templates = ctx.getContactTemplates()
      const contacts = ctx.getContacts()
      if (templates.length === 0) return ok('No contact templates. Create one: /template add "Watchlist" orange')
      return ok(`${templates.length} template${templates.length === 1 ? '' : 's'}:`,
        ...templates.map(t => {
          const n = contacts.filter(c => c.templateId === t.id).length
          // colorLabel, not the raw value: a linked color is stored as
          // `var(--lb-color-…, #hex)` and must read as its NAME here.
          return `  · ${t.name} (${colorLabel(t.textColor)}${t.tagText ? `, tag ${t.tagText}` : ''}${t.bold ? ', bold' : ''}${t.tagBold ? ', bold tag' : ''}) — ${n} contact${n === 1 ? '' : 's'}`
        }))
    },
  },

  // ── Phase 3: client control ─────────────────────────────────────────────
  {
    noun: 'mode', nounAliases: ['modes'], verb: '', shows: 'bare',
    args: [{ name: 'name', required: false, kind: 'string', hint: 'the mode to switch to; "none" clears; omit to list' }],
    options: [], flags: [],
    description: 'Switch Group Mode (bare /mode lists them)',
    example: '/mode Hunting',
    run: (ctx, p) => {
      const modes = ctx.getModes()
      const target = p.args[0]?.trim()
      const m = target ? modes.find(x => x.name.toLowerCase() === target.toLowerCase()) : undefined
      // Bare `/mode` lists — and so does the literal `list` (users type it by
      // analogy with the other nouns). A REAL mode named "list" wins the match
      // above, so the sugar can't shadow it.
      if (!target || (!m && target.toLowerCase() === 'list')) {
        if (modes.length === 0) return ok('No modes defined — create them in Automations → Groups.')
        const activeId = ctx.getActiveModeId()
        return ok('Modes (● = active · /mode <name> to switch, /mode none to clear):',
          ...modes.map(x => `  ${x.id === activeId ? '●' : '·'} ${x.name}`))
      }
      if (!m && target.toLowerCase() === 'none') { ctx.clearMode(); return ok('Mode cleared — ungrouped rules only.') }
      if (!m) return err(`No mode "${target}". You have: ${modes.map(x => x.name).join(', ') || '(none)'}.`)
      ctx.applyMode(m.id)
      return ok(`Mode: ${m.name}`)
    },
  },
  {
    noun: 'group', nounAliases: ['groups'], verb: 'on',
    args: [{ name: '"name"', required: true, kind: 'string', hint: 'the group to turn on' }],
    options: [], flags: [],
    description: 'Turn a rule group ON',
    example: '/group on Hunting',
    run: (ctx, p) => {
      const g = ctx.getGroups().find(x => x.name.toLowerCase() === p.args[0].trim().toLowerCase())
      if (!g) return err(`No group "${p.args[0]}". You have: ${ctx.getGroups().map(x => x.name).join(', ') || '(none)'}.`)
      if (g.on) return ok(`Group ${g.name} is already on.`)
      ctx.setGroupOn(g.id, true)
      return ok(`Group ON: ${g.name}`)
    },
  },
  {
    noun: 'group', nounAliases: ['groups'], verb: 'off',
    args: [{ name: '"name"', required: true, kind: 'string', hint: 'the group to turn off' }],
    options: [], flags: [],
    description: 'Turn a rule group OFF',
    example: '/group off Roleplay',
    run: (ctx, p) => {
      const g = ctx.getGroups().find(x => x.name.toLowerCase() === p.args[0].trim().toLowerCase())
      if (!g) return err(`No group "${p.args[0]}". You have: ${ctx.getGroups().map(x => x.name).join(', ') || '(none)'}.`)
      if (!g.on) return ok(`Group ${g.name} is already off.`)
      ctx.setGroupOn(g.id, false)
      return ok(`Group OFF: ${g.name}`)
    },
  },
  {
    noun: 'group', nounAliases: ['groups'], verb: 'list', shows: true,
    args: [], options: [], flags: [],
    description: 'List rule groups and their on/off state',
    example: '/group list',
    run: (ctx) => {
      const gs = ctx.getGroups()
      if (gs.length === 0) return ok('No groups defined — create them in Automations → Groups.')
      return ok('Groups (● = on · /group on|off <name>):', ...gs.map(g => `  ${g.on ? '●' : '·'} ${g.name}`))
    },
  },
  {
    noun: 'panel', nounAliases: ['panels', 'stream'], verb: 'open', shows: true,
    args: [{ name: 'stream', required: true, kind: 'string', hint: 'a panel/stream name (thoughts, deaths, a Lich stream, …)' }],
    options: [], flags: [],
    description: 'Open a stream panel (focuses it if already open)',
    example: '/panel open thoughts',
    run: (ctx, p) => {
      const target = p.args[0].trim()
      const avail = ctx.getOpenableStreams()
      // Stream ids preserve case (Principle #5) — match case-insensitively but
      // OPEN with the canonical id so a Lich stream like `LichScripts` routes.
      const id = avail.find(s => s.toLowerCase() === target.toLowerCase())
      if (!id) return err(`No stream "${target}". Available: ${avail.join(', ')}. (Lich-script streams appear once the script pushes to them.)`)
      const result = ctx.openPanel(id)
      return ok(result === 'focused' ? `${id} is already open — focused it.` : `Panel opened: ${id}`)
    },
  },
  {
    noun: 'panel', nounAliases: ['panels', 'stream'], verb: 'close',
    args: [{ name: 'stream', required: true, kind: 'string', hint: 'the open panel to close' }],
    options: [], flags: [],
    description: 'Close an open stream panel',
    example: '/panel close deaths',
    run: (ctx, p) => {
      const target = p.args[0].trim()
      const open = ctx.getOpenPanels()
      const id = open.find(s => s.toLowerCase() === target.toLowerCase())
      if (!id) return err(`"${target}" isn't open. Open panels: ${open.join(', ') || '(none)'}.`)
      return ctx.closePanel(id) ? ok(`Panel closed: ${id}`) : err(`Couldn't close "${id}".`)
    },
  },
  {
    noun: 'panel', nounAliases: ['panels', 'stream'], verb: 'list', shows: true,
    args: [], options: [], flags: [],
    description: 'List open panels and available streams',
    example: '/panel list',
    run: (ctx) => {
      const open = ctx.getOpenPanels()
      const avail = ctx.getOpenableStreams().filter(s => !open.some(o => o.toLowerCase() === s.toLowerCase()))
      if (open.length === 0 && avail.length === 0) return ok('No streams known yet.')
      return ok('Streams (● = open · /panel open|close <name>):',
        ...open.map(s => `  ● ${s}`),
        ...avail.map(s => `  · ${s}`))
    },
  },
  {
    noun: 'theme', nounAliases: ['themes'], verb: '', shows: 'bare',
    args: [{ name: 'name', required: false, kind: 'string', hint: 'a theme name or id; omit to list' }],
    options: [], flags: [],
    description: 'Switch theme (bare /theme lists them)',
    example: '/theme parchment',
    run: (ctx, p) => {
      const themes = ctx.getThemes()
      const target = p.args[0]?.trim()
      // Bare `/theme` lists — and so does the literal `list` (typed by analogy
      // with the other nouns), unless a theme is actually named/id'd "list".
      const isListSugar = !!target && target.toLowerCase() === 'list'
        && !themes.some(x => x.id.toLowerCase() === 'list' || x.name.toLowerCase() === 'list')
      if (!target || isListSugar) {
        const cur = ctx.getCurrentThemeId()
        return ok('Themes (● = current · /theme <name>):', ...themes.map(t => `  ${t.id === cur ? '●' : '·'} ${t.name}${t.name.toLowerCase() !== t.id ? ` (${t.id})` : ''}`))
      }
      const t = target.toLowerCase()
      // Id match first (unique); then name — two built-ins can SHARE a display
      // name (pitfall #35: dark "Classic" + light "Classic"), so an ambiguous
      // name errors with the ids instead of guessing.
      const byId = themes.find(x => x.id.toLowerCase() === t)
      const byName = themes.filter(x => x.name.toLowerCase() === t)
      const pick = byId ?? (byName.length === 1 ? byName[0] : null)
      if (!pick) {
        if (byName.length > 1) return err(`Two themes are named "${target}" — use the id: ${byName.map(x => x.id).join(' or ')}.`)
        return err(`No theme "${target}". You have: ${themes.map(x => x.name).join(', ')}.`)
      }
      ctx.applyThemeId(pick.id)
      return ok(`Theme: ${pick.name}${pick.name.toLowerCase() !== pick.id ? ` (${pick.id})` : ''}`)
    },
  },
  {
    noun: 'log', nounAliases: ['logs'], verb: 'search', shows: true,
    args: [{ name: '"text"', required: false, kind: 'string', hint: 'what to search for; omit to open Search empty' }],
    options: [], flags: [],
    description: 'Open the Session Log in Quick Search',
    example: '/log search "wedding"',
    run: (ctx, p) => {
      const q = p.args[0] ?? ''
      ctx.openLogSearch(q)
      return ok(q ? `Searching the Session Log for "${q}"…` : 'Session Log search opened.')
    },
  },
  {
    noun: 'log', nounAliases: ['logs'], verb: 'xml',
    args: [{ name: 'on|off', required: false, kind: 'word', hint: 'omit for status' }],
    options: [], flags: [],
    description: "Write every line the game sends, time-stamped, to Lichborne's Logs/raw folder (for diagnosing something you see); stops at logout",
    example: '/log xml on',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want && want !== 'on' && want !== 'off') return err(`/log xml takes "on", "off", or nothing (status) — not "${p.args[0]}".`)
      ctx.rawCapture(want === 'on' ? 'on' : want === 'off' ? 'off' : 'status')
      return ok(want === 'on' ? 'Starting XML capture…' : want === 'off' ? 'Stopping XML capture…' : 'Checking…')
    },
  },
  {
    noun: 'wiki', nounAliases: ['elanthipedia', 'gswiki'], verb: '', shows: true,
    args: [{ name: 'words', required: true, kind: 'string', rest: true, hint: 'what to look up: a creature, an item, a place, a person' }],
    options: [], flags: [],
    description: "Look something up on the game's wiki (Elanthipedia or the GemStone IV Wiki) and open the best page",
    example: '/wiki blood wolf',
    run: (ctx, p) => {
      const words = p.args[0].trim()
      ctx.wikiLookup(words)
      return ok(`Looking up "${words}" on ${ctx.wikiName()}…`)
    },
  },
  // ── The User Guide (v2.0.0). Opens the published guide in the browser, at
  // the section that fits. Sage's "read more" links are this command.
  {
    noun: 'guide', nounAliases: ['manual'], verb: '', shows: true,
    args: [{ name: 'topic', required: false, kind: 'string', rest: true, hint: 'a section name or a few words, e.g. maps, team login, session logs (leave empty for the top of the guide)' }],
    options: [], flags: [],
    description: "Open Lichborne's User Guide in your browser, at the section about a topic",
    example: '/guide maps',
    run: (ctx, p) => {
      const topic = (p.args[0] ?? '').trim()
      const opened = ctx.openGuide(topic)
      if (opened === null) return err(`No section of the guide matches "${topic}". Type /guide to open it at the top.`)
      return ok(opened ? `Opening the guide at "${opened}" in your browser.` : 'Opening the guide in your browser.')
    },
  },
  // ── Sage (v2.0.0) — a bare+verbs noun: `/sage` toggles the window, and the
  // verbs list in the palette (NOUNS_WITH_VERBS is derived from the registry).
  {
    noun: 'sage', nounAliases: [], verb: '',
    args: [], options: [], flags: [],
    description: 'Open or close Sage, the helper you can ask about Lichborne',
    example: '/sage',
    run: (ctx) => {
      const r = ctx.sageToggle()
      if (r === 'dr-only') return err(SAGE_DR_ONLY)
      if (r === 'off') return err(SAGE_OFF)
      return ok(r === 'opened' ? 'Sage is open. Ask it there, or with /sage ask.' : 'Sage closed.')
    },
  },
  {
    noun: 'sage', nounAliases: [], verb: 'ask',
    args: [{ name: 'question', required: true, kind: 'string', rest: true, hint: 'your question, in plain words (no quotes needed)' }],
    options: [], flags: [],
    description: 'Ask Sage a question; the answer appears in its window',
    example: '/sage ask how do I make a highlight',
    run: (ctx, p) => {
      const r = ctx.sageAsk(p.args[0].trim())
      if (r === 'dr-only') return err(SAGE_DR_ONLY)
      if (r === 'off') return err(SAGE_OFF)
      return r ? ok() : err('Sage is still writing an answer. Wait for it, or press Stop in its window.')
    },
  },
  {
    noun: 'sage', nounAliases: [], verb: 'clear',
    args: [], options: [], flags: [],
    description: "Start over: forget this character's conversation with Sage (the New question / New chat button)",
    example: '/sage clear',
    run: (ctx) => { ctx.sageClear(); return ok('Sage forgot this conversation.') },
  },
  {
    noun: 'sage', nounAliases: [], verb: 'mode',
    args: [{ name: 'mode', required: false, kind: 'string', hint: 'pick (choose from a list of questions) or chat (type your own); leave out to see which is on' }],
    options: [], flags: [],
    description: 'Choose how Sage asks: pick from a list of questions, or free chat',
    example: '/sage mode pick',
    run: (ctx, p) => {
      const word = (p.args[0] ?? '').trim().toLowerCase()
      const name = (m: 'guided' | 'chat') => m === 'guided' ? 'pick a question' : 'free chat'
      if (!word) return ok(`Sage is set to ${name(ctx.sageMode())}. /sage mode pick or /sage mode chat changes it.`)
      const want = /^(?:pick|picker|guided|list|questions?)$/.test(word) ? 'guided' : /^(?:chat|free|type|typed)$/.test(word) ? 'chat' : null
      if (!want) return err(`"${p.args[0]}" is not a mode. Use /sage mode pick or /sage mode chat.`)
      return ok(`Sage is set to ${name(ctx.sageMode(want))}.`)
    },
  },
  {
    noun: 'clear', nounAliases: [], verb: '',
    args: [], options: [], flags: [],
    description: 'Clear the main game window (the Session Log keeps everything)',
    example: '/clear',
    run: (ctx) => {
      ctx.clearMain()
      return ok('Main window cleared.')
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show the named colors, each in its own color',
    example: '/colors',
    run: (ctx) => {
      // grey is an alias spelling of gray — one row, both spellings shown.
      const curated = Object.entries(CURATED_COLORS).filter(([n]) => n !== 'grey')
      const custom = activeCustomColors(ctx.getCustomColors())
      const row = (name: string, hex: string) => ({ rich: [
        { text: '  ' },
        { text: '██ ', color: hex },
        { text: name.padEnd(14), color: hex },
        { text: hex },
      ] })
      return ok(
        'Named colors — use them anywhere a color is accepted (name or #hex like #FF8800):',
        ...curated.map(([name, hex]) => row(name === 'gray' ? 'gray / grey' : name, hex)),
        ...(custom.length ? ['Yours: pick one anywhere and it stays linked, so changing it changes everything using it (/colors manage):'] : []),
        ...custom.map(c => row(c.name, c.hex)),
        'All standard web color names work too (Lime, DodgerBlue, Crimson, …) — /colors list shows every one.',
        `e.g. /highlight add "goblin" orange · /template add "Watchlist" #8800ff${custom.length ? '' : ' · make your own: /colors add "Buff drop" #ff9040'}`,
      )
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: 'list', shows: true,
    args: [], options: [], flags: [],
    description: 'The FULL color list — curated, yours, and every web name',
    example: '/colors list',
    run: (ctx) => {
      // Compact colored GRID (4 names per row) — 148 one-per-line rows would
      // drown the scrollback. Names only; bare /colors shows hex for the
      // curated/custom sets (web names are used BY name, not copied as hex).
      const grid = (entries: [string, string][]): SlashLine[] => {
        const rows: SlashLine[] = []
        for (let i = 0; i < entries.length; i += 4) {
          rows.push({ rich: [
            { text: '  ' },
            ...entries.slice(i, i + 4).map(([name, hex]) => ({ text: name.padEnd(22), color: hex })),
          ] })
        }
        return rows
      }
      const custom = activeCustomColors(ctx.getCustomColors())
      // Platform categories, EACH always shown (consistent shape — an empty
      // Custom section still teaches that the category exists and how to fill
      // it, UX polish standard #2/#8).
      return ok(
        'Managed named colors — every category; every name works anywhere a color is accepted:',
        '(Names too close to your theme\'s background sit on a small light/dark contrast bar — that\'s just a reading aid for this list, not part of the color.)',
        `■ Curated (${Object.keys(CURATED_COLORS).length - 1}) — Lichborne's readable core; these win when a web name overlaps:`,
        ...grid(Object.entries(CURATED_COLORS).filter(([n]) => n !== 'grey')),
        `■ Yours (${custom.length}) — linked wherever you pick them; managed in Automations → Colors or /colors add|rename|remove:`,
        ...(custom.length
          ? grid(custom.map(c => [c.name, c.hex] as [string, string]))
          : ['  (none yet — /colors add "Buff drop" #ff9040)']),
        `■ Web (${Object.keys(WEB_COLORS).length}) — the standard web/CSS names (the Genie set):`,
        ...grid(Object.entries(WEB_COLORS)),
        '/colors shows the short list with hex values · /help colors explains the commands.',
      )
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: 'add',
    args: [
      { name: '"name"', required: true, kind: 'string', hint: 'the color\'s name — quote it if it has spaces, e.g. "Buff drop"' },
      { name: '#hex', required: true, kind: 'word', hint: 'its value, e.g. #ff9040' },
    ],
    options: [], flags: [],
    description: 'Make one of your own colors (all characters) — or change one you have',
    example: '/colors add "Buff drop" #ff9040',
    run: (ctx, p) => {
      const name = tidyColorName(p.args[0])
      const nameErr = validateCustomColorName(name)
      if (nameErr) return err(nameErr)
      if (!isHexColor(p.args[1])) return err(`"${p.args[1]}" isn't a #hex value — e.g. /colors add "${name}" #ff9040. (Name a color BY a color: /colors shows the hex to copy.)`)
      const hex = expandHex(p.args[1])
      const all = ctx.getCustomColors()
      const existing = all.find(c => c.name.toLowerCase() === name.toLowerCase())
      const swatch = (c: string) => [{ text: `██ ${name}`, color: c }]
      if (existing) {
        // Same name = the same color: a new value (and, for a removed one, back
        // in your lists). Links follow it (F115), so say what that does.
        ctx.applyCustomColors(all.map(c => {
          if (c !== existing) return c
          const { retired: _drop, ...rest } = c
          return { ...rest, hex }
        }))
        return ok({ rich: [
          { text: existing.retired ? 'Color restored: ' : 'Color updated: ' }, ...swatch(hex),
          { text: ` ${hex} — everything linked to it changes too.` },
        ] })
      }
      ctx.applyCustomColors([...all, { id: newColorId(all), name, hex }])
      return ok({ rich: [{ text: 'Color added: ' }, ...swatch(hex), { text: ` ${hex} — pick it anywhere a color is chosen, and it stays linked.` }] })
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: 'rename',
    args: [
      { name: '"name"', required: true, kind: 'string', hint: 'the color to rename' },
      { name: '"new name"', required: true, kind: 'string', hint: 'its new name — quote it if it has spaces' },
    ],
    options: [], flags: [],
    description: 'Rename one of your colors (everything using it stays linked)',
    example: '/colors rename "ember" "Buff drop"',
    run: (ctx, p) => {
      const all = ctx.getCustomColors()
      const from = tidyColorName(p.args[0]).toLowerCase()
      // Live only, like /colors remove: a removed color isn't one of "yours",
      // and the error below lists only the live ones — so matching a retired
      // one here would silently rename something the same command says you
      // don't have.
      const color = all.find(c => !c.retired && c.name.toLowerCase() === from)
      if (!color) return err(`You don't have a color named "${p.args[0]}". Yours: ${activeCustomColors(all).map(c => c.name).join(', ') || '(none yet — /colors add "name" #hex)'}.`)
      const to = tidyColorName(p.args[1])
      const nameErr = validateCustomColorName(to)
      if (nameErr) return err(nameErr)
      // A RETIRED color still blocks the name: a name is how a color is matched
      // across machines (mergeCustomColors), so two entries sharing one would
      // make the second unreachable on every import.
      const clash = all.find(c => c.id !== color.id && c.name.toLowerCase() === to.toLowerCase())
      if (clash) return err(clash.retired
        ? `"${clash.name}" is a color you removed. Delete it for good in Automations → Colors, or /colors add "${clash.name}" ${clash.hex} to bring it back instead.`
        : `You already have a color named "${clash.name}".`)
      ctx.applyCustomColors(all.map(c => c === color ? { ...c, name: to } : c))
      return ok(`Renamed "${color.name}" to "${to}". Everything using it stays linked.`)
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: 'remove',
    args: [{ name: '"name"', required: true, kind: 'string', hint: 'one of your colors' }],
    options: [], flags: [],
    description: 'Remove one of your colors (anything using it keeps its color)',
    example: '/colors remove "Buff drop"',
    run: (ctx, p) => {
      const name = tidyColorName(p.args[0]).toLowerCase()
      if (Object.prototype.hasOwnProperty.call(CURATED_COLORS, name))
        return err(`"${name}" is a built-in color — built-ins can't be removed.`)
      const all = ctx.getCustomColors()
      const color = all.find(c => !c.retired && c.name.toLowerCase() === name)
      if (!color) return err(`You don't have a color named "${p.args[0]}". Yours: ${activeCustomColors(all).map(c => c.name).join(', ') || '(none yet — /colors add "name" #hex)'}.`)
      // RETIRE, don't delete (F115): its variable stays defined, so everything
      // linked to it keeps painting. Deleting for good is the Colors tab's.
      ctx.applyCustomColors(all.map(c => c === color ? { ...c, retired: true } : c))
      return ok(`Removed "${color.name}" from your colors. Anything using it keeps its color. /colors add "${color.name}" ${color.hex} brings it back.`)
    },
  },
  {
    noun: 'colors', nounAliases: ['color', 'colours', 'colour'], verb: 'manage', shows: true,
    args: [], options: [], flags: [],
    description: 'Open the Colors tab to make, change and remove your colors',
    example: '/colors manage',
    run: (ctx) => {
      ctx.openColors()
      return ok('Opened Automations → Colors.')
    },
  },

  // ── /timestamps ─────────────────────────────────────────────────────────
  {
    // BARE + VERBS (the /ai, /colors shape): the bare form reports, the verbs
    // change things. Do NOT add a `status` verb — the palette suppresses the
    // bare commit for such nouns, and a status verb would duplicate the bare
    // output as a second identical row (see NOUNS_WITH_VERBS in SlashPalette).
    noun: 'history', nounAliases: ['hist'], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show how command history is remembered',
    example: '/history',
    run: (ctx) => {
      const n = ctx.getCommandHistoryMinLength()
      return ok(n <= 0
        ? 'Command history: remembering every command (no minimum length).'
        : `Command history: only commands of ${n}+ characters are remembered. Slash commands are always kept.`)
    },
  },
  {
    noun: 'history', nounAliases: ['hist'], verb: 'min',
    args: [{ name: 'length', required: true, kind: 'word', hint: `0-${CMD_HISTORY_MIN_MAX} — 0 remembers everything` }],
    options: [], flags: [],
    description: 'Set the shortest command worth remembering for up-arrow recall',
    example: '/history min 3',
    run: (ctx, p) => {
      const raw = p.args[0]
      const n = Number(raw)
      if (!/^\d+$/.test(raw) || !Number.isFinite(n) || n > CMD_HISTORY_MIN_MAX) {
        return err(`/history min takes a whole number 0-${CMD_HISTORY_MIN_MAX} — not "${raw}". 0 remembers everything.`)
      }
      ctx.setCommandHistoryMinLength(n)
      return ok(n === 0
        ? 'Command history: remembering every command.'
        : `Command history: commands under ${n} characters are no longer remembered (slash commands still are). Existing history is unchanged.`)
    },
  },
  // ── /queue (F147) ─────────────────────────────────────────────────────────
  // BARE + VERBS: the bare form reports; no `status` verb (see /history).
  {
    noun: 'queue', nounAliases: [], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show whether a command refused for roundtime is held, and what is held now',
    example: '/queue',
    run: (ctx) => {
      const q = ctx.getCommandQueue()
      const lines = [q.enabled
        ? `Roundtime queue: on. A typed command the game answers with "...wait" is held (up to ${q.size} ${q.size === 1 ? 'line' : 'lines'}) and sent when your roundtime ends. Anything the game accepts during roundtime, like EXP or LOOK, is never held.`
        : 'Roundtime queue: off. A command the game refuses during roundtime is not sent again. /queue on to hold it.']
      lines.push(q.held.length === 0 ? 'Nothing is held.' : `Held: ${q.held.join(' · ')}. Esc then Q, or /queue clear, drops them.`)
      return ok(...lines)
    },
  },
  {
    noun: 'queue', nounAliases: [], verb: 'on',
    args: [], options: [], flags: [],
    description: 'Hold a typed command the game refuses for roundtime, and send it when the roundtime ends',
    example: '/queue on',
    run: (ctx) => {
      ctx.setCommandQueue({ enabled: true })
      const n = ctx.getCommandQueue().size
      return ok(`Roundtime queue on (all characters): a typed command the game answers with "...wait" is held (up to ${n} ${n === 1 ? 'line' : 'lines'}) and sent when your roundtime ends. Esc then Q clears it.`)
    },
  },
  {
    noun: 'queue', nounAliases: [], verb: 'off',
    args: [], options: [], flags: [],
    description: 'Stop holding commands the game refuses for roundtime',
    example: '/queue off',
    run: (ctx) => {
      ctx.setCommandQueue({ enabled: false })
      return ok('Roundtime queue off (all characters). Anything already held is still sent when roundtime ends; /queue clear drops it.')
    },
  },
  {
    noun: 'queue', nounAliases: [], verb: 'clear',
    args: [], options: [], flags: [],
    description: "Drop this character's held commands without sending them",
    example: '/queue clear',
    run: (ctx) => {
      const n = ctx.clearCommandQueue()
      return ok(n === 0 ? 'Nothing was held.' : `Cleared ${n === 1 ? 'the held command; it' : `${n} held commands; they`} won't be sent.`)
    },
  },
  {
    noun: 'queue', nounAliases: [], verb: 'size',
    args: [{ name: 'count', required: true, kind: 'word', hint: `1-${CMD_QUEUE_MAX}: how many typed lines can wait at once` }],
    options: [], flags: [],
    description: 'Set how many typed lines can be held for roundtime',
    example: '/queue size 2',
    run: (ctx, p) => {
      const raw = p.args[0]
      const n = Number(raw)
      if (!/^\d+$/.test(raw) || n < 1 || n > CMD_QUEUE_MAX) return err(`/queue size takes a whole number 1-${CMD_QUEUE_MAX}, not "${raw}".`)
      ctx.setCommandQueue({ size: n })
      return ok(`Roundtime queue holds up to ${n} typed ${n === 1 ? 'line' : 'lines'} (all characters).`)
    },
  },
  {
    noun: 'timestamps', nounAliases: ['ts'], verb: '',
    args: [{ name: 'on|off', required: false, kind: 'word', hint: 'omit to toggle' }],
    options: [], flags: [],
    description: 'Toggle [HH:MM] timestamps on the main window',
    example: '/timestamps on',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want && want !== 'on' && want !== 'off') return err(`/timestamps takes "on", "off", or nothing (toggle) — not "${p.args[0]}".`)
      const cur = ctx.getMainTimestamps()
      const next = want ? want === 'on' : !cur
      if (next !== cur) ctx.toggleMainTimestamps()
      return ok(`Main-window timestamps ${next ? 'ON' : 'OFF'}.`)
    },
  },

  // ── /vitals (GS4 stack) ────────────────────────────────────────────────
  // The vitals bar's text, as Wrayth offers it: percentage, the game's own
  // numbers (GemStone IV), or the name only. Bare reports; `text` sets it.
  // Settings → Layout → Vitals bar text is the same per-character setting.
  {
    noun: 'vitals', nounAliases: [], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show what the vitals bars display beside each name',
    example: '/vitals',
    run: (ctx) => ok(vitalsTextSummary(ctx.getVitalsText())),
  },
  {
    noun: 'vitals', nounAliases: [], verb: 'text',
    args: [{ name: 'percent|numbers|name', required: true, kind: 'word', hint: 'percent is the default; numbers is GemStone IV only' }],
    options: [], flags: [],
    description: 'Show a percentage, the game\'s numbers (GemStone IV), or just the name on each vitals bar',
    example: '/vitals text numbers',
    run: (ctx, p) => {
      const raw = String(p.args[0] ?? '').toLowerCase()
      // hasOwnProperty, not a bare index: "constructor" would resolve to a function.
      const v = Object.prototype.hasOwnProperty.call(VITALS_TEXT_WORDS, raw) ? VITALS_TEXT_WORDS[raw] : undefined
      if (!v) return err(`/vitals text takes percent, numbers or name — not "${raw}".`)
      ctx.setVitalsText(v)
      // The value just set, not a read-back: the context's settings are the
      // ones captured when it was built, and setSettings lands on the next
      // render, so getVitalsText() still returns the old mode here.
      return ok(vitalsTextSummary({ ...ctx.getVitalsText(), text: v }, v))
    },
  },

  // ── /compass (v0.20.1) ─────────────────────────────────────────────────
  // A bare+verbs noun (the /ai shape): bare reports, the verbs change one
  // option each. on/off are verbs rather than a bare argument, because the
  // palette suppresses a bare+verbs noun's own arg hint (NOUNS_WITH_VERBS).
  {
    noun: 'compass', nounAliases: [], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show the floating compass settings',
    example: '/compass',
    run: (ctx) => ok(compassSummary(ctx.getCompass())),
  },
  {
    noun: 'compass', nounAliases: [], verb: 'on',
    args: [], options: [], flags: [],
    description: 'Show the floating compass',
    example: '/compass on',
    run: (ctx) => { ctx.setCompass({ compassVisible: true }); return ok('Compass ON.') },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'off',
    args: [], options: [], flags: [],
    description: 'Hide the floating compass (the Room panel still lists exits)',
    example: '/compass off',
    run: (ctx) => { ctx.setCompass({ compassVisible: false }); return ok('Compass OFF.') },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'size',
    args: [{ name: 'small|medium|large', required: true, kind: 'word', hint: 'medium is the original size' }],
    options: [], flags: [],
    description: 'Make the compass smaller or larger',
    example: '/compass size large',
    run: (ctx, p) => {
      const v = p.args[0].toLowerCase()
      if (v !== 'small' && v !== 'medium' && v !== 'large') return err(`/compass size takes small, medium or large — not "${p.args[0]}".`)
      ctx.setCompass({ compassSize: v })
      return ok(`Compass size: ${v}.`)
    },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'corner',
    args: [{ name: 'corner', required: true, kind: 'word', hint: 'bottom-right (br), bottom-left (bl), top-right (tr) or top-left (tl)' }],
    options: [], flags: [],
    description: 'Move the compass to another corner of the game window',
    example: '/compass corner tl',
    run: (ctx, p) => {
      // hasOwnProperty, not a bare index: "constructor" would resolve to a function.
      const key = p.args[0].toLowerCase()
      const v = Object.prototype.hasOwnProperty.call(COMPASS_CORNER_WORDS, key) ? COMPASS_CORNER_WORDS[key] : undefined
      if (!v) return err(`/compass corner takes br, bl, tr or tl (or the full words, like top-left) — not "${p.args[0]}".`)
      ctx.setCompass({ compassCorner: v })
      return ok(`Compass moved to the ${v.replace('-', ' ')} corner.`)
    },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'backing',
    args: [{ name: 'none|subtle|solid', required: true, kind: 'word', hint: 'a plate behind the compass, in your theme colours' }],
    options: [], flags: [],
    description: 'Put a plate behind the compass so it reads over busy text',
    example: '/compass backing subtle',
    run: (ctx, p) => {
      const v = p.args[0].toLowerCase()
      if (v !== 'none' && v !== 'subtle' && v !== 'solid') return err(`/compass backing takes none, subtle or solid — not "${p.args[0]}".`)
      ctx.setCompass({ compassBacking: v })
      return ok(v === 'none' ? 'Compass backing off.' : `Compass backing: ${v}.`)
    },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'dim',
    args: [{ name: 'percent', required: true, kind: 'word', hint: '10-100 — how visible the unavailable exits are (45 is the original)' }],
    options: [], flags: [],
    description: 'Set how visible the unavailable directions are',
    example: '/compass dim 25',
    run: (ctx, p) => {
      const raw = p.args[0].replace(/%$/, '')
      const n = Number(raw)
      if (!/^\d+$/.test(raw) || n < 10 || n > 100) return err(`/compass dim takes a percent from 10 to 100 — not "${p.args[0]}".`)
      ctx.setCompass({ compassDimOpacity: n / 100 })
      return ok(`Unavailable directions now show at ${n}%.`)
    },
  },
  {
    noun: 'compass', nounAliases: [], verb: 'click',
    args: [{ name: 'on|off', required: true, kind: 'word', hint: 'on: click an arrow to walk that way (unlit ones too)' }],
    options: [], flags: [],
    description: 'Turn click-to-walk on the compass on or off',
    example: '/compass click on',
    run: (ctx, p) => {
      const v = p.args[0].toLowerCase()
      if (v !== 'on' && v !== 'off') return err(`/compass click takes on or off — not "${p.args[0]}".`)
      ctx.setCompass({ compassClickable: v === 'on' })
      return ok(v === 'on'
        ? 'Click-to-walk ON — click an arrow to go that way. Unlit arrows work too, for exits a spell has hidden. The gaps between arrows still let clicks through to the text.'
        : 'Click-to-walk OFF — the compass is see-through to clicks again.')
    },
  },

  // ── /notices (v0.20.0) ─────────────────────────────────────────────────
  // The /timestamps shape: one entry, on|off, bare toggles.
  {
    noun: 'notices', nounAliases: ['notice'], verb: '',
    args: [{ name: 'on|off', required: false, kind: 'word', hint: 'omit to toggle' }],
    options: [], flags: [],
    description: 'Toggle notifications when another character is in the game, disconnects, or reconnects',
    example: '/notices off',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want && want !== 'on' && want !== 'off') return err(`/notices takes "on", "off", or nothing (toggle) — not "${p.args[0]}".`)
      const next = want ? want === 'on' : !ctx.getCharacterNotices()
      ctx.setCharacterNotices(next)
      return ok(next
        ? 'Character notifications ON — you will get a small notice when another character is in the game, drops, or reconnects (all characters).'
        : 'Character notifications OFF (all characters). Trigger Toast actions still show.')
    },
  },

  // ── /richstream (v0.21.0, DESIGN §55.11) ─────────────────────────────────
  // One entry: bare = status, an argument sets the mode. Three states, so no
  // bare toggle. The setting is app-wide and read at connect.
  {
    noun: 'richstream', nounAliases: ['saga'], verb: '', shows: 'bare',
    args: [{ name: 'auto|on|off|default', required: false, kind: 'word', hint: 'omit for status; "default" = no choice, Lichborne decides (the rich stream when your Lich supports it); "off" = the Legacy stream' }],
    options: [], flags: [],
    description: "Ask Lich for DragonRealms' rich (Saga) stream, or show which stream you're getting",
    example: '/richstream auto',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want && want !== 'auto' && want !== 'on' && want !== 'off' && want !== 'default') {
        return err(`/richstream takes "auto", "on", "off", "default", or nothing (status) — not "${p.args[0]}".`)
      }
      if (want) {
        const mode = want === 'default' ? undefined : (want as RichStreamMode)
        ctx.setRichStream(mode)
        return ok(`Rich stream: ${richStreamSettingText({ richStream: mode })} Applies from your next connect, a manual Reconnect, or an attached session's next automatic re-attach.`)
      }
      const r = ctx.getRichStream()
      // GemStone sends its links and bold whatever the client asks for, and
      // Lich's rich-stream rewrites are DragonRealms-only, so the setting
      // changes nothing for a GS4 character (it isn't sent for one).
      if (r.gs4) return ok(`Rich stream setting: ${richStreamSettingText({ richStream: r.mode })} It applies to DragonRealms only: GemStone IV always sends its own links and bold, so this character gets them either way.`)
      const now = !r.viaLich
        ? 'This character connects directly (no Lich), which always uses the legacy stream.'
        : r.receiving
          ? 'This session is receiving the rich stream.'
          : 'This session is receiving the legacy stream (Lich is converting it, or the game has not sent a room or link yet).'
      return ok(`Rich stream setting: ${richStreamSettingText({ richStream: r.mode })} ${now}`)
    },
  },

  // ── /gamemenus (F150, DESIGN §58) — the /richstream shape: three states, so
  // bare = status and an argument sets it.
  {
    noun: 'gamemenus', nounAliases: ['gamemenu'], verb: '', shows: 'bare',
    args: [{ name: 'auto|on|off|default', required: false, kind: 'word', hint: 'omit for status; "auto" = GemStone, and DragonRealms once its server has menus; "on" = always ask' }],
    options: [], flags: [],
    description: "Add the game's own verbs to the menu on a clicked name, or show the setting",
    example: '/gamemenus auto',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      const mode = coerceGameMenuMode(want)
      if (want && !mode && want !== 'default') {
        return err(`/gamemenus takes "auto", "on", "off", "default", or nothing (status) — not "${p.args[0]}".`)
      }
      if (want) {
        ctx.setGameMenus(mode)
        return ok(`Game menus (all characters): ${gameMenuModeText(mode ?? GAME_MENU_DEFAULT)}`)
      }
      const g = ctx.getGameMenus()
      return ok(
        `Game menus: ${g.mode === undefined ? 'Default. ' : ''}${gameMenuModeText(g.mode ?? GAME_MENU_DEFAULT)}`,
        g.answered ? 'This character\'s game has answered with a menu this session.' : 'No menu from the game yet this session. Click a name to try.',
      )
    },
  },

  // ── /lich install (DESIGN §56.7.1) ──────────────────────────────────────
  // Read-only: which Lich folder this session runs from and why. Setting a
  // path stays a dialog (Lich Setup, Edit Profile) because it is one-time
  // setup with file browsing.
  {
    noun: 'lich', nounAliases: [], verb: 'install', shows: true,
    args: [], options: [], flags: [],
    description: 'Show which Lich install this character uses, and where that choice comes from',
    example: '/lich install',
    run: ctx => {
      const { sessionPath, next, viaLich, gameName } = ctx.getLichInstall()
      const from = next.source === 'character'
        ? "this character's own install (Edit Profile)"
        : next.source === 'game'
          ? `the ${gameName} install (Lich Setup → Lich install by game)`
          : 'the default install (Lich Setup)'
      // The session doesn't record the Ruby it started with, only its Lich
      // path, so the Ruby is reported as the NEXT connect's, never as this
      // session's: a Ruby changed mid-session must not read as the running one.
      const ruby = next.rubyPath ? ` The next connect uses Ruby ${next.rubyPath}.` : ''
      if (!viaLich) {
        return ok(`This character connects directly (no Lich), so it runs no Lich install. Through Lich it would use ${next.lichPath || '(no path set)'}, ${from}.`)
      }
      if (!next.lichPath && !sessionPath) return ok('No Lich path is set yet. Set one in Lich Setup (the ⚙ on the launcher).')
      if (sessionPath === next.lichPath) return ok(`This session runs Lich from ${sessionPath}, ${from}.${ruby}`)
      return ok(
        `This session runs Lich from ${sessionPath || '(unknown)'}.`,
        `The settings have changed since it connected: the next connect uses ${next.lichPath || '(no path set)'}, ${from}.${next.rubyPath ? ` Ruby: ${next.rubyPath}.` : ''}`,
      )
    },
  },

  // ── /view (Views — DESIGN §47) ────────────────────────────────────────────
  // A bare+verbs noun like /ai and /colors: the BARE form reports status and
  // toggles, the verbs switch and configure. Per the palette rule there is
  // deliberately NO `status` verb — the bare form already covers it, and adding
  // one would render two identical rows in the palette.
  {
    noun: 'view', nounAliases: ['views'], verb: '',
    args: [{ name: 'session|overview', required: false, kind: 'word', hint: 'omit to toggle' }],
    options: [], flags: [],
    description: 'Switch between the Session and Overview views',
    example: '/view overview',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want && want !== 'session' && want !== 'overview') {
        return err(`/view takes "session", "overview", or nothing (toggle) — not "${p.args[0]}".`)
      }
      const cur = ctx.getViewMode()
      const next = want ? (want as 'session' | 'overview') : (cur === 'overview' ? 'session' : 'overview')
      if (next !== cur) ctx.setViewMode(next)
      const n = ctx.getOverviewSummary().length
      return ok(next === 'overview'
        ? `Overview — ${n} character${n === 1 ? '' : 's'} in this window.`
        : 'Session view.')
    },
  },
  {
    noun: 'view', nounAliases: ['views'], verb: 'status', shows: true,
    args: [], options: [], flags: [],
    description: 'List every character with whatever needs your attention',
    example: '/view status',
    run: (ctx) => {
      const rows = ctx.getOverviewSummary()
      if (rows.length === 0) return ok('No characters in this window.')
      // Worst first — the same severity order the cards sort by, so the text
      // path and the grid can never disagree about what matters most.
      return ok(...rows.map(r => {
        const hp = r.healthPct !== null ? ` ${r.healthPct}%` : ''
        const flags = r.flags.length > 0 ? ` — ${r.flags.join(', ')}` : ''
        return `${r.character}${r.connected ? hp : ' (offline)'}${flags}`
      }))
    },
  },
  {
    noun: 'view', nounAliases: ['views'], verb: 'stream',
    args: [{ name: 'stream', required: false, kind: 'word', hint: 'stream id, or "main" for the game window; omit to report' }],
    options: [], flags: [],
    description: "Choose which stream THIS character's Overview card shows",
    example: '/view stream conversation',
    run: (ctx, p) => {
      // Per CHARACTER, unlike everything else under /view — it matches the
      // dropdown on the card, which is deliberately per-card so a crafter can
      // sit on `main` while a character in a social spot watches conversation.
      const want = p.args[0]
      if (!want) return ok(`This card is showing: ${ctx.getOverviewStream()}.`)
      // Ids preserve case end-to-end (Principle #5), so the RAW argument is
      // stored — never lowercased.
      const id = want === 'off' ? 'main' : want.trim()
      ctx.setOverviewStream(id)
      return ok(id === 'main'
        ? 'Overview card showing the game window.'
        : `Overview card showing "${id}".`)
    },
  },
  {
    noun: 'view', nounAliases: ['views'], verb: 'sort',
    args: [{ name: 'attention|tab', required: true, kind: 'word' }],
    options: [], flags: [],
    description: 'Order the Overview cards by attention, or by tab position',
    example: '/view sort tab',
    run: (ctx, p) => {
      const want = p.args[0]?.toLowerCase()
      if (want !== 'attention' && want !== 'tab') return err(`/view sort takes "attention" or "tab" — not "${p.args[0]}".`)
      ctx.setOverviewOptions({ sort: want })
      return ok(`Overview sorted by ${want === 'attention' ? 'attention' : 'tab order'}.`)
    },
  },
  {
    noun: 'view', nounAliases: ['views'], verb: 'set',
    args: [],
    options: [
      { key: 'feed',     hint: 'lines of game text per card, 0–20 (0 = off)' },
      { key: 'tiles',    values: ['auto', 'small', 'medium', 'large'], hint: 'tile size — auto fills the space, the rest pin a width' },
      { key: 'density',  values: ['comfortable', 'compact'], hint: 'how tightly a card packs' },
      { key: 'idle',     hint: 'seconds of silence before a character reads as idle' },
      { key: 'health',   hint: 'percent below which a character reads as hurt' },
      { key: 'critical', hint: 'percent below which a character is critical — also what makes a card pulse' },
      { key: 'pulse',    values: ['on', 'off'], hint: 'alert on a dead or critical character — the card pulses, and the taskbar flashes if you are looking elsewhere' },
      // The one option with a real runtime cost — the hint has to say so
      // (UX standard #8): it turns on scene capture for EVERY open character,
      // not just this one, which is why it defaults off.
      { key: 'speech',   values: ['on', 'off'], hint: 'flag when somebody speaks to a character — turns on scene capture for every open character' },
      { key: 'vitals',     values: ['on', 'off'], hint: 'show the vitals bar on each card' },
      // B293: `conditions` and `timers` were missing while their four siblings
      // were offered — two of the six card-section toggles were mouse-only
      // (Principle #11 lockstep). Order mirrors the card top-to-bottom.
      { key: 'conditions', values: ['on', 'off'], hint: 'show the condition chips (bleeding, stunned, spoken to…)' },
      { key: 'room',       values: ['on', 'off'], hint: 'show the room and who is in it' },
      { key: 'exp',        values: ['on', 'off'], hint: 'show the session stat chips' },
      { key: 'injuries',   values: ['on', 'off'], hint: 'show the wound chip' },
      { key: 'timers',     values: ['on', 'off'], hint: 'show the RT / Cast / Aim strip on each card' },
    ],
    flags: [],
    description: 'Configure what the Overview cards show',
    example: '/view set feed=10 density=compact',
    run: (ctx, p) => {
      const patch: Record<string, unknown> = {}
      const onOff = (v: string): boolean | null => v === 'on' ? true : v === 'off' ? false : null
      const applied: string[] = []
      for (const [k, raw] of Object.entries(p.options)) {
        const v = raw.toLowerCase()
        switch (k) {
          case 'feed': {
            const n = parseInt(v, 10)
            if (!Number.isFinite(n) || n < 0 || n > 20) return err(`feed= takes 0–20 lines — not "${raw}".`)
            patch.feedLines = n; applied.push(`feed ${n}`); break
          }
          case 'density': {
            if (v !== 'comfortable' && v !== 'compact') return err(`density= takes "comfortable" or "compact" — not "${raw}".`)
            patch.density = v; applied.push(`density ${v}`); break
          }
          case 'tiles': {
            if (v !== 'auto' && v !== 'small' && v !== 'medium' && v !== 'large') {
              return err(`tiles= takes "auto", "small", "medium" or "large" — not "${raw}".`)
            }
            patch.tileSize = v; applied.push(`tiles ${v}`); break
          }
          case 'idle': {
            const n = parseInt(v, 10)
            if (!Number.isFinite(n) || n < 10 || n > 3600) return err(`idle= takes 10–3600 seconds — not "${raw}".`)
            patch.idleSeconds = n; applied.push(`idle ${n}s`); break
          }
          case 'health': {
            const n = parseInt(v, 10)
            if (!Number.isFinite(n) || n < 1 || n > 99) return err(`health= takes 1–99 percent — not "${raw}".`)
            patch.healthLowPct = n; applied.push(`hurt below ${n}%`); break
          }
          case 'critical': {
            const n = parseInt(v, 10)
            if (!Number.isFinite(n) || n < 1 || n > 99) return err(`critical= takes 1–99 percent — not "${raw}".`)
            patch.healthCritPct = n; applied.push(`critical below ${n}%`); break
          }
          default: {
            const key = ({ speech: 'watchSpeech', pulse: 'alertPulse', vitals: 'showVitals', conditions: 'showConditions', room: 'showRoom', exp: 'showExp', injuries: 'showInjuries', timers: 'showTimers' } as Record<string, string>)[k]
            if (!key) return err(`/view set does not know "${k}". Try /help view set.`)
            const b = onOff(v)
            if (b === null) return err(`${k}= takes "on" or "off" — not "${raw}".`)
            patch[key] = b; applied.push(`${k} ${b ? 'on' : 'off'}`); break
          }
        }
      }
      if (applied.length === 0) return err('/view set needs at least one setting, e.g. /view set feed=10.')
      ctx.setOverviewOptions(patch)
      return ok(`Overview: ${applied.join(' · ')}.`)
    },
  },

  // ── /ai (BYOK — DESIGN §10) ───────────────────────────────────────────────
  // Bare /ai (verb '') reports status; on/off flip the master toggle; catchup
  // fires Catch Me Up; key points at Settings (a key is never typed into the
  // command bar — it would land in history + the palette). The async work lives
  // in GameWindow's ctx.aiCatchup; these executors stay sync matchers.
  {
    noun: 'ai', nounAliases: [], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show AI status (on/off, where it runs, model)',
    example: '/ai',
    run: (ctx) => {
      const s = ctx.getAIState()
      const where = s.backend.provider === 'ollama' ? 'Ollama on this computer' : 'Claude API key'
      return ok(`AI: ${s.enabled ? 'ON' : 'OFF'} · runs on ${where} · model ${s.backend.label}${s.backend.ready ? '' : ` · not ready: ${s.backend.why}`}`)
    },
  },
  {
    noun: 'ai', nounAliases: [], verb: 'on',
    args: [], options: [], flags: [],
    description: 'Enable AI features',
    example: '/ai on',
    run: (ctx) => {
      ctx.setAIEnabled(true)
      const b = ctx.getAIState().backend
      return ok(b.ready ? `AI features enabled (${b.label}).` : `AI features enabled, but not ready yet. ${b.why}`)
    },
  },
  {
    noun: 'ai', nounAliases: [], verb: 'off',
    args: [], options: [], flags: [],
    description: 'Disable AI features',
    example: '/ai off',
    run: (ctx) => {
      ctx.setAIEnabled(false)
      return ok('AI features disabled.')
    },
  },
  {
    noun: 'ai', nounAliases: [], verb: 'key', shows: true,
    args: [], options: [], flags: [],
    description: 'Where to set AI up (Ollama, or a Claude key)',
    example: '/ai key',
    run: () => ok('Set AI up in Settings → AI: pick a model installed in Ollama on this computer (recommended, nothing leaves your machine; Lichborne is tested with ' + RECOMMENDED_OLLAMA_MODEL + '), or save a Claude API key (stored encrypted here, never typed in the command bar).'),
  },
  {
    noun: 'ai', nounAliases: [], verb: 'catchup',
    args: [{ name: 'duration', required: false, kind: 'word', hint: 'how far back — 30m · 2h · 1.5h · 7d · 1mo · 1y (m/h/d/mo/y; bare = minutes). Omit = the last 30m. Big windows (days+) read a LOT of log: slower on a local model, and they cost more on a Claude key' }],
    options: [], flags: [],
    description: 'Summarize what you missed (AI) — reads your log; default 30m. /ai catchup 2h',
    example: '/ai catchup 1.5h',
    run: (ctx, p) => {
      const tok = p.args[0]?.trim()
      let minutes: number | null = null
      if (tok) {
        minutes = parseDuration(tok)
        if (minutes === null) return err(`"${tok}" isn't a duration — try 30m, 2h, 7d, 1mo, or 1y.`)
        if (minutes > CATCHUP_MAX_MINUTES) return err('The most you can catch up on at once is 1 year (1y).')
      }
      const st = ctx.aiCatchup(minutes)
      if (st === 'disabled') return err('AI is off — /ai on to enable (set it up in Settings → AI first).')
      if (st === 'notready') return err(ctx.getAIState().backend.why ?? 'AI is not set up yet — see Settings → AI.')
      if (st === 'consent')  return ok('One-time AI disclosure opened — accept it to continue.')
      return ok()   // 'started' — GameWindow renders the streaming summary line itself
    },
  },
  {
    noun: 'ai', nounAliases: [], verb: 'stop',
    args: [], options: [], flags: [],
    description: 'Stop an AI response that is still streaming',
    example: '/ai stop',
    run: (ctx) => ctx.aiCancel()
      ? ok()                                  // GameWindow marks the line "(stopped)"
      : err('Nothing is running.'),
  },

  // ── SimuCoin (F71, DESIGN §42) ────────────────────────────────────────────
  // A bare+verbs noun (the `/colors` shape) — so `simucoin` MUST be in
  // NOUNS_WITH_VERBS in SlashPalette, or the verbs never list or Tab-complete,
  // and the bare form owns "status" (no redundant status verb).
  {
    noun: 'simucoin', nounAliases: ['sc', 'simucoins'], verb: '', shows: true,
    args: [], options: [], flags: [],
    description: 'Show your SimuCoin balance and whether free coins are waiting',
    example: '/simucoin',
    run: (ctx) => {
      const rows = ctx.simucoinStatus()
      if (rows.length === 0) {
        return err('SimuCoin checking is not set up — enable an account in Settings → SimuCoins.')
      }
      return ok(...rows.map(simucoinRowText))
    },
  },
  {
    noun: 'simucoin', nounAliases: ['sc', 'simucoins'], verb: 'check',
    args: [{ name: 'account', required: false, kind: 'word', hint: 'which account — omit to check every enabled account' }],
    options: [], flags: [],
    description: 'Re-check the store now (does not claim)',
    example: '/simucoin check',
    run: (ctx, p) => {
      const st = ctx.simucoinRun(false, p.args[0]?.trim() || undefined)
      if (st === 'unconsented')     return err('That account is not enabled for SimuCoin checking — turn it on in Settings → SimuCoins.')
      if (st === 'unknown-account') return err(`No such account: "${p.args[0]}".`)
      if (st === 'none')            return err('No accounts are enabled for SimuCoin checking — turn one on in Settings → SimuCoins.')
      if (st === 'busy')            return err('Already checking — give it a moment.')
      // Says results FOLLOW — the run is async, so this line is not the answer.
      return ok('Checking the SimuCoin store — results appear here when each account finishes…')
    },
  },
  {
    noun: 'simucoin', nounAliases: ['sc', 'simucoins'], verb: 'claim',
    args: [{ name: 'account', required: false, kind: 'word', hint: 'which account — omit to claim for every enabled account' }],
    options: [], flags: [],
    description: 'Claim any free SimuCoins waiting on your account',
    example: '/simucoin claim',
    run: (ctx, p) => {
      const st = ctx.simucoinRun(true, p.args[0]?.trim() || undefined)
      if (st === 'unconsented')     return err('That account is not enabled for SimuCoin checking — turn it on in Settings → SimuCoins.')
      if (st === 'unknown-account') return err(`No such account: "${p.args[0]}".`)
      if (st === 'none')            return err('No accounts are enabled for SimuCoin checking — turn one on in Settings → SimuCoins.')
      if (st === 'busy')            return err('Already working — give it a moment.')
      return ok('Claiming — results appear here when each account finishes…')
    },
  },

]

// Noun-level blurbs for the bare /help listing — one PLAIN-LANGUAGE line per
// noun (38 per-command lines is a wall; a novice needs "what is this FOR").
// NEW NOUN ⇒ add a line here (pre-merge check #5 covers it); a missing noun
// falls back to its first entry's description, so /help never omits a command.
export const NOUN_HELP: Record<string, string> = {
  highlight:  'Color text that matters (a creature, your name, a rare drop)',
  mute:       'Hide lines you never want to see (spam, weather, a chatty NPC)',
  sub:        'Rewrite matching text into something shorter or clearer',
  alias:      'Typed shortcuts — one word expands into full commands',
  history:    'Control which commands the up-arrow remembers',
  queue:      'Hold a typed command the game refuses for roundtime and send it when the roundtime ends',
  view:       'Switch between one character (Session) and all of them at once (Overview)',
  wiki:       "Look something up on the game's wiki (Elanthipedia, or the GemStone IV Wiki)",
  trigger:    'React to game text automatically (text matches → command sends when roundtime clears)',
  contact:    'Track players — their names get colored everywhere they appear',
  template:   'Reusable name styles (like Friends/Enemies) to file contacts under',
  mode:       'Switch which rule groups are active, all at once',
  group:      'Turn a single rule group on or off',
  panel:      'Open or close stream panels (thoughts, deaths, combat, …)',
  theme:      'Change how the whole app looks',
  log:        "Search everything that happened in your saved session history; /log xml on|off writes the game's raw stream to disk for diagnosis",
  timestamps: 'Show the time next to each line in the main window',
  compass:    'The floating compass — show or hide it, resize it, move it, give it a backing',
  notices:    'Turn the "character is in the game / disconnected" notifications on or off',
  lich:       'See which Lich install (folder) this character runs from, and why',
  vitals:     'Choose what the vitals bars show: a percentage, the game\'s numbers (GemStone IV) or just the name',
  richstream: "Ask Lich for DragonRealms' rich (Saga) stream, or see which stream you're getting",
  gamemenus:  "The game's own verbs in the menu on a clicked name: automatic, always ask, or off",
  clear:      'Wipe the main window (your Session Log still keeps everything)',
  colors:     'Named colors — make your own, and everything using one changes when you change it (/colors manage)',
  ai:         'AI features (a model in Ollama on this computer, or your own Claude key) — /ai catchup 30m summarizes what happened',
  guide:      "Open Lichborne's User Guide in your browser, at the section you name",
  sage:       'Sage, the helper you can ask about Lichborne — /sage opens it, /sage ask <question> asks, /sage mode pick|chat chooses how',
  simucoin:   'Your free monthly SimuCoins — see the balance and claim what is waiting',
  help:       'This list — /help <command> explains one in detail',
}

// /help is registry-driven but self-referential, so it's built after the array.
SLASH_COMMANDS.push({
  noun: 'help', nounAliases: ['?'], verb: '', shows: true,
  args: [
    { name: 'command', required: false, kind: 'word', hint: 'a command to explain (e.g. highlight)' },
    { name: 'verb', required: false, kind: 'word', hint: 'narrow to one verb (e.g. add)' },
  ],
  options: [], flags: [],
  description: 'List client commands, or explain one',
  example: '/help highlight',
  run: (_ctx, p) => {
    const topic = p.args[0]?.toLowerCase().replace(/^\//, '')
    if (topic) {
      // ── Detail view: every verb of the noun (optionally narrowed), with the
      // per-arg and per-option HINTS spelled out — the palette shows these
      // while typing, but /help is where a novice reads them at leisure.
      const verbFilter = p.args[1]?.toLowerCase()
      let matches = SLASH_COMMANDS.filter(c => c.noun === topic || c.nounAliases.includes(topic))
      if (matches.length === 0) return err(`No client command "/${topic}". Type /help for the list.`)
      if (verbFilter) {
        const narrowed = matches.filter(c => c.verb === verbFilter)
        if (narrowed.length === 0) return err(`/${matches[0].noun} has no "${verbFilter}" — its verbs: ${matches.map(c => c.verb || '(none)').join(', ')}.`)
        matches = narrowed
      }
      const lines: string[] = []
      for (const c of matches) {
        lines.push(`${signatureOf(c)}`)
        lines.push(`    ${c.description} — e.g. ${c.example}`)
        const argHints = c.args.filter(a => a.hint).map(a => `${a.name}: ${a.hint}`)
        if (argHints.length) lines.push(`    ${argHints.join(' · ')}`)
        const optHints = [
          ...c.options.map(o => `${o.key}=: ${o.hint}`),
          ...(c.flags.length ? [`flags: ${c.flags.join(', ')}`] : []),
        ]
        if (optHints.length) lines.push(`    ${optHints.join(' · ')}`)
      }
      lines.push('Reminder: <angle brackets> = required, [square brackets] = optional, "quotes" around multi-word text.')
      return ok(...lines)
    }
    // ── Overview: ONE line per noun, plain language, then a syntax primer.
    const seenNouns = new Set<string>()
    const rows: { label: string; what: string }[] = []
    for (const c of SLASH_COMMANDS) {
      if (seenNouns.has(c.noun)) continue
      seenNouns.add(c.noun)
      const all = SLASH_COMMANDS.filter(x => x.noun === c.noun)
      const verbs = all.map(x => x.verb).filter(Boolean)
      const hasBare = all.some(x => x.verb === '')
      // A noun can have a bare form AND verbs (/colors lists; /colors add|remove
      // manage) — bracket the verbs so the bare form reads as the default.
      const label = verbs.length
        ? (hasBare ? `/${c.noun} [${verbs.join('|')}]` : `/${c.noun} ${verbs.join('|')}`)
        : `/${c.noun}${c.args[0] ? ` [${c.args[0].name}]` : ''}`
      rows.push({ label, what: NOUN_HELP[c.noun] ?? c.description })
    }
    const width = Math.max(...rows.map(r => r.label.length)) + 2
    return ok(
      'Client commands — these control Lichborne itself; nothing here is ever sent to the game.',
      ...rows.map(r => `  ${r.label.padEnd(width)}${r.what}`),
      'How to type them: put multi-word text in "quotes" · extras are key=value (mode=regex; a value only one option has can be typed alone: regex) · colors are names (/colors shows them) or #hex.',
      'Tip: just type / to browse — Tab completes, Enter runs, Esc closes. A typo can never reach the game; type "//" to send a literal "/" line.',
      '/help <command> explains one in detail (e.g. /help highlight).',
    )
  },
})

// ── Parsing + execution ──────────────────────────────────────────────────────

export function signatureOf(c: SlashCommandSpec): string {
  const parts = [`/${c.noun}${c.verb ? ' ' + c.verb : ''}`]
  for (const a of c.args) parts.push(a.required ? `<${a.name}>` : `[${a.name}]`)
  for (const o of c.options) parts.push(`[${o.key}=${o.values ? o.values.join('|') : '…'}]`)
  for (const f of c.flags) parts.push(`[${f}]`)
  return parts.join(' ')
}

function findCommand(noun: string, verb: string | undefined): { cmd?: SlashCommandSpec; nounKnown: boolean } {
  const n = noun.toLowerCase()
  const forNoun = SLASH_COMMANDS.filter(c => c.noun === n || c.nounAliases.includes(n))
  if (forNoun.length === 0) return { nounKnown: false }
  // A noun can have BOTH verb entries and a noun-only entry (/colors lists,
  // /colors add creates). Verb match wins; the noun-only form is the fallback,
  // so its first ARGUMENT can't be mistaken for a verb (`/mode Hunting` — no
  // verb "hunting" exists → falls to the noun-only /mode).
  const v = verb?.toLowerCase()
  const verbMatch = v ? forNoun.find(c => c.verb === v) : undefined
  if (verbMatch) return { cmd: verbMatch, nounKnown: true }
  const nounOnly = forNoun.find(c => c.verb === '')
  if (nounOnly) return { cmd: nounOnly, nounKnown: true }
  return { cmd: undefined, nounKnown: true }
}

export interface SlashParse {
  cmd?: SlashCommandSpec
  parsed?: ParsedSlash
  error?: string          // set when the input can't execute as-is
  nounKnown: boolean      // the first token matched a registered noun
  /** Bare words read as an option's value (`regex` → mode=regex): the index
   *  of each in tokenizeSlash's list, and the option it stands for. */
  bare?: { token: number; key: string }[]
}

/**
 * The option a bare word stands for: the ONE option of this command that lists
 * the word among its values and hasn't been given yet. `/highlight add "x" regex`
 * means mode=regex, because no other option of that command has a "regex".
 * A word two options share (on, off) stands for neither, and stays an error.
 */
function bareOption(cmd: SlashCommandSpec, word: string, given: Record<string, string>): SlashOptionSpec | null {
  const w = word.toLowerCase()
  const fits = cmd.options.filter(o => o.values?.includes(w))
  return fits.length === 1 && !(fits[0].key in given) ? fits[0] : null
}

/** Parse (without executing) — shared by runSlash and the palette's validator. */
export function parseSlash(input: string): SlashParse {
  const body = input.replace(/^\//, '')
  const tokens = tokenizeSlash(body)
  if (tokens.length === 0) return { nounKnown: false, error: 'Type a command — /help lists them.' }
  const noun = tokens[0].value
  const { cmd: nounOnlyOrVerb, nounKnown } = findCommand(noun, tokens[1]?.value)
  if (!nounKnown) return { nounKnown: false, error: `Unknown client command "/${noun}" — /help lists them. ("//" sends a literal "/" line to the game.)` }
  const cmd = nounOnlyOrVerb
  if (!cmd) {
    const verbs = SLASH_COMMANDS.filter(c => c.noun === noun.toLowerCase() || c.nounAliases.includes(noun.toLowerCase())).map(c => c.verb)
    return { nounKnown: true, error: `/${noun} needs a verb: ${verbs.join(' | ')}.` }
  }
  // Consume tokens after noun (+verb).
  const skip = cmd.verb ? 2 : 1
  const rest = tokens.slice(skip)
  const parsed: ParsedSlash = { args: [], options: {}, flags: new Set() }
  const bare: { token: number; key: string }[] = []
  // A bare word where no plain argument fits (a color slot it isn't a color
  // for, or no slot left) is read as the one option that has it as a value.
  // A text argument always takes the word itself: /highlight list line.
  const asOption = (t: SlashToken, i: number): boolean => {
    const opt = t.quoted ? null : bareOption(cmd, t.value, parsed.options)
    if (!opt) return false
    parsed.options[opt.key] = t.value.toLowerCase()
    bare.push({ token: skip + i, key: opt.key })
    return true
  }
  for (let i = 0; i < rest.length; i++) {
    const t = rest[i]
    if (t.key) {
      const spec = cmd.options.find(o => o.key === t.key)
      if (!spec) return { cmd, nounKnown: true, error: `Unknown option "${t.key}=" for ${signatureOf(cmd)}.` }
      if (spec.values && !spec.values.includes(t.value.toLowerCase()))
        return { cmd, nounKnown: true, error: `${t.key}= must be ${spec.values.join(' | ')} — not "${t.value}".` }
      // Given once already as a bare word (`regex mode=text`): say so, don't pick one.
      if (bare.some(b => b.key === t.key))
        return { cmd, nounKnown: true, error: `${t.key}= is given twice: as "${parsed.options[t.key]}" and as "${t.value}".` }
      parsed.options[t.key] = spec.values ? t.value.toLowerCase() : t.value
    } else if (!t.quoted && cmd.flags.includes(t.value.toLowerCase())) {
      parsed.flags.add(t.value.toLowerCase())
    } else if (parsed.args.length < cmd.args.length) {
      const spec = cmd.args[parsed.args.length]
      if (spec.kind === 'color' && !t.quoted && !resolveColor(t.value) && !looksLikeColor(t.value)) {
        if (asOption(t, i)) continue
        return { cmd, nounKnown: true, error: `Unexpected "${t.value}" — expected a ${spec.name} (or an option like ${cmd.options[0] ? cmd.options[0].key + '=…' : '…'}).` }
      }
      parsed.args.push(t.value)
    } else if (cmd.args.length && cmd.args[cmd.args.length - 1].rest) {
      parsed.args[cmd.args.length - 1] += ` ${t.value}`
    } else if (!asOption(t, i)) {
      return { cmd, nounKnown: true, error: `Unexpected argument "${t.value}" for ${signatureOf(cmd)}.` }
    }
  }
  const took = bare.length ? { bare } : {}
  // Required args must also be NON-EMPTY unless the spec opts out (allowEmpty):
  // `/highlight add ""` would otherwise mint a dead empty-pattern rule that
  // clutters the panel and shows up as "broken" in Analytics.
  const missing = cmd.args.filter((a, i) =>
    a.required && (parsed.args[i] === undefined || (!a.allowEmpty && parsed.args[i].trim() === '')))
  if (missing.length > 0)
    return { cmd, parsed, nounKnown: true, error: `Missing ${missing.map(a => a.name).join(', ')} — e.g. ${cmd.example}` }
  return { cmd, parsed, nounKnown: true, ...took }
}

/**
 * The same command with every bare option word written in full: `regex` →
 * `mode=regex`. Unchanged when it has none, or doesn't parse. Sage shows a
 * command this way, so what a player copies is the form /help documents.
 */
export function canonicalSlash(input: string): string {
  const p = parseSlash(input)
  if (p.error || !p.bare?.length) return input
  const lead = input.startsWith('/') ? 1 : 0
  const tokens = tokenizeSlash(input.slice(lead))
  let out = input
  // Last first, so an earlier token's position doesn't move.
  for (const b of [...p.bare].sort((x, y) => y.token - x.token)) {
    const t = tokens[b.token]
    if (!t) return input
    out = out.slice(0, lead + t.at) + `${b.key}=${t.value.toLowerCase()}` + out.slice(lead + t.end)
  }
  return out
}

/** Execute a slash line. `input` includes the leading '/'. Never throws. */
export function runSlash(input: string, ctx: SlashContext): SlashResult {
  try {
    const p = parseSlash(input)
    if (p.error || !p.cmd || !p.parsed) return err(p.error ?? 'Could not parse that command — /help lists the syntax.')
    return p.cmd.run(ctx, p.parsed)
  } catch (e) {
    console.error('[slash] command failed:', input, e)
    return err('That command hit an internal error — check the console (View → Toggle Developer Tools) and report it.') // B351: the chord differs per OS
  }
}
