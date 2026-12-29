// Sage's chat store — one conversation per character, outside React (v2.0.0, DESIGN §10).
//
// Why a store and not component state or Experience props:
//   - an Experience unmounts on a tab switch, and an answer must keep streaming;
//   - the floating window and a docked tab must show ONE conversation;
//   - token deltas must never ride the shared ExperienceProps, or every answer
//     would re-render Moons, the Tableau and the doll (pitfall #140).
// So: a module store keyed by profile key, read through useSyncExternalStore
// with CACHED snapshots (pitfall #129: a chat object is replaced only when it
// changes), and streaming folded to one update per FLUSH_MS.
//
// The ask pipeline lives here too (sageAsk): search the help index, decide
// whether a model can answer, build the prompt to fit, stream. With no model
// (AI off, nothing set up, or the call fails) the player still gets the
// matching guide sections: the non-AI baseline (guardrail #3).
//
// GameWindow registers a SageHost per character (name, game, consent, saving);
// it is the only link back to the session. Sage never sends a game command.
//
// Kept: the last SAGE_KEEP messages in chatStoreKey(profile), which
// rides the profile's `state:` map. Not a Transfer category, and never written
// to the session log, so Catch Me Up can't summarize Sage's own answers.
import { useSyncExternalStore } from 'react'
import { scopedKey } from '../characterScope'
import { loadAIConfig, saveAIConfig, type AIBackend } from '../aiConfig'
import { aiChatStream, currentAIBackend, AI_TEMP_FACTUAL } from '../ai/aiClient'
import { promptCharBudget } from '../ai/stagedSummary'
import { redactForAI } from '../../shared/redact'
import { helpIndex, whatsNewText } from './helpGuide'
import type { HelpHit } from './sageRetrieval'
import { buildSageMessages, sageSystem, tidyAnswer, lichNamesIn, SAGE_ANSWER_TOKENS, type SagePack, type SageTurn } from './sagePrompt'
import { fixSlashCommands, roomsIn } from './sageVerify'
import type { InfomonData, CatchupDigest } from '../../shared/types'
import type { KnowledgeResult } from '../../shared/lichKnowledge'
import { loreReading, asksScriptSetting } from './sageKnowledge'
import { logQuestion } from './sageLog'
import { SAGE_LOG_MINUTES, SAGE_LOG_ROWS, type SageSnapshot } from './sageContext'
import { intentUnknown, wantsCatchup, wantsLore, sageSort, sageHits, sageAnsweredHere, type SageIntent } from './sageIntent'
import { buildCommand, builtAnswer, type ExistingRules } from './sageBuild'

import { gatherSources, sagePrefetch, wikiAction, type SageSource, type SageWorldData, type SageAppFacts, type SageGathered } from './sageSources'
import { guidedQuestion, guidedNeeds, gatherGuided, guidedFacts, stripModelLines } from './sageCatalog'
import { searchHelp } from './sageRetrieval'
import { commandKind, coerceActions, mergeActions, type SageAction } from './sageActions'
import { wantsRules, type SageRules } from './sageRules'
import { everyoneText, type EveryoneRow } from './sageEveryone'
import { getViewMode, getOverviewTarget, setOverviewTarget, typeIntoOverviewBar } from '../overviewStore'

/** The texts this character's rules already match: a rule that exists is changed, not built again. */
function existingRules(host: SageHost | undefined): ExistingRules {
  const rules = safely(() => host?.rules?.() ?? null)
  const texts = (list: { pattern?: string }[]) => list.map(r => (r.pattern ?? '').trim().toLowerCase()).filter(Boolean)
  return rules ? { highlight: texts(rules.highlights), mute: texts(rules.mutes), trigger: texts(rules.triggers) } : {}
}

/** The answer to a question about game lore (sageIntent.wantsLore). */
/** Under what dr-scripts' data holds on a thing a lore question names. */
export const LORE_TAIL = 'That is everything dr-scripts\' data files hold on it. What it does in play is not in them: the game\'s wiki has that, and the button below looks it up.'
export const LORE_ANSWER = 'Lichborne doesn\'t hold that. It knows your character, the room you are in, the map and your own setup, but not game lore: what a creature is weak to, what a spell or ability does, or what an item is. The game\'s wiki has it; the button below looks it up.'

export type { SageSource } from './sageSources'
export type { SageAction } from './sageActions'

export interface SageMessage {
  id: string
  role: 'user' | 'sage'
  text: string
  ts: number
  /** 'guide' = answered from the guide with no model; 'facts' = a picked
   *  question's data shown as it is, with no model; 'error' = the call failed. */
  kind?: 'answer' | 'guide' | 'facts' | 'direct' | 'error'
  /** A question picked from the list (sageCatalog.SAGE_GUIDED): its id. On
   *  the question, and on its answer so the next questions can be offered. */
  guided?: string
  sources?: SageSource[]
  /** Buttons under the answer, built from what was gathered for it (a room to
   *  walk to, the guide section to read). Never from the model's wording. */
  actions?: SageAction[]
  /** A quiet line under the answer: "(stopped)", how to connect a model, which model wrote it. */
  note?: string
  /** A follow-up question only: what reference material was gathered with
   *  (this question plus the one it leans on), so a chain keeps its subject. */
  gather?: string
  /** The Overview's Sage only: which character this was about (its profile
   *  key), or SAGE_EVERYONE. A follow-up keeps it, and a button under the
   *  answer goes to that character. */
  about?: string
  /** A model's answer only: every Lich room number it was given. A `;go2` to
   *  any other number is shown with a warning (sageVerify.checkCommand). */
  rooms?: number[]
}

export interface SageChat {
  messages: SageMessage[]
  busy: boolean
  /** While busy and nothing has streamed yet: "Thinking…", "Waiting for another AI request…". */
  status: string
}

/** What GameWindow gives Sage about its character. */
export interface SageHost {
  character: string
  gameName: string
  account: string
  /** Every account whose name must be kept out of what a model is sent (the
   *  Overview's all-characters host has several). Absent = just `account`. */
  accounts?: string[]
  /** The session's character id (what the Overview's input bar aims at). */
  characterId?: string
  /** A DragonRealms character: the only kind Sage answers about for now. */
  dr?: boolean
  /** Is this character's tab the one showing? (Its window can show a dialog.) */
  active?: () => boolean
  /** Claude only: show the one-time disclosure; exactly one of the two is called. */
  requestConsent: (onAccept: () => void, onDecline: () => void) => void
  /** The chat changed on disk: ask for a (lazy) profile save. */
  onSaved: () => void
  /** Put a line in the command bar for the player to read and send. Sends nothing. */
  typeCommand?: (text: string) => void
  /** Run a Lichborne slash command that only opens or shows something. Called
   *  only for a line sageActions.commandKind judged 'run'. */
  runCommand?: (line: string) => void
  /** The character's state at this moment, gathered only when a question is
   *  asked. The question is passed so people it names can be looked up. */
  snapshot?: (question: string) => SageSnapshot | null
  /** The map data on this computer (Lich's map and the atlas of what is where),
   *  loaded only when a question is about a place. Null when there is none. */
  world?: () => Promise<SageWorldData | null>
  /** What dr-scripts' data files know beyond places (remedies, recipes, script
   *  settings, spells…), read only when a question needs it. Null when this
   *  computer has no such files. */
  knowledge?: () => Promise<KnowledgeResult | null>
  /** The player's rules as the engines run them (the character's first, then
   *  the All Characters ones). Asked for only when a question is about rules. */
  rules?: () => SageRules | null
  /** Whether this character is connected through Lich: a picked question
   *  that only Lich can answer is greyed out when it isn't. */
  usesLich?: () => boolean
  /** What Lich's DRInfomon holds in memory (every skill's ranks, the character
   *  sheet, known spells, the room's dead and prone, bank balances), read with
   *  one quiet Lich query only when a question is about the character. Null
   *  without Lich, on GemStone, or when Lich doesn't answer. */
  infomon?: () => Promise<InfomonData | null>
  /** The session log's tallies for the last `minutes` (the digest Catch Me Up
   *  uses). `off` when session logging is switched off; null digest when the
   *  log could not be read. Asked for only by a question about the log. */
  logDigest?: (minutes: number) => Promise<{ digest: CatchupDigest | null; off?: boolean }>
  /** The session log's LINES for the last `minutes`, tagged like the screen's
   *  recent lines, each with its time. Null when logging is off, the log is
   *  unreadable, or it has nothing for that stretch (the screen is used then).
   *  Asked for only by a question about what is happening. */
  logLines?: (minutes: number) => Promise<{ lines: string[]; at: number[] } | null>
}

/** A snapshot with the session log's recent lines added, when they were read. */
function withHistory(snap: SageSnapshot | null, log: { lines: string[]; at: number[] } | null | undefined, minutes: number): SageSnapshot | null {
  if (!snap || !log || !log.lines.length) return snap
  // At the row cap the lines reach back less far than was asked for: say how
  // far they do reach, not how far was asked.
  const span = log.lines.length >= SAGE_LOG_ROWS ? Math.min(minutes, Math.max(1, Math.ceil((Date.now() - log.at[0]) / 60_000))) : minutes
  return { ...snap, history: { lines: log.lines, at: log.at, minutes: span } }
}

export const SAGE_KEEP = 40
// Per saved message. Answers are capped near 2,000 characters by the token
// limit; this bounds a pasted question. 40 × 4,000 is the worst case one
// character can add to localStorage, which every character shares (pitfall #90).
const TEXT_KEEP = 4000
const FLUSH_MS = 60
const EMPTY: SageChat = { messages: [], busy: false, status: '' }

// The Overview's conversation: one per window, about every DragonRealms
// character in it (see "The Overview's Sage" below). It belongs to no
// character, so it is kept in localStorage only, never in a profile.
export const SAGE_OVERVIEW = '_overview'
/** `about` for an answer that was about all of them. */
export const SAGE_EVERYONE = '*'
const chatStoreKey = (profile: string) => profile === SAGE_OVERVIEW ? 'lichborne.sage.overviewChat' : scopedKey(profile, 'sageChat')
/** What a model must never be sent: the account name(s) behind this host. */
const secrets = (host: SageHost): string[] => host.accounts ?? [host.account]

const chats = new Map<string, SageChat>()
const listeners = new Map<string, Set<() => void>>()
const hosts = new Map<string, SageHost>()
const running = new Map<string, { abort: () => void }>()
let idSeq = 0
const newId = () => `sg_${Date.now().toString(36)}_${idSeq++}`

// ── Persistence ───────────────────────────────────────────────────────────────
function coerce(raw: unknown): SageMessage[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { messages?: unknown }).messages)
    ? (raw as { messages: unknown[] }).messages : []
  const out: SageMessage[] = []
  for (const m of list) {
    if (!m || typeof m !== 'object') continue
    const x = m as Record<string, unknown>
    if ((x.role !== 'user' && x.role !== 'sage') || typeof x.text !== 'string') continue
    out.push({
      id: typeof x.id === 'string' ? x.id : newId(),
      role: x.role,
      text: x.text,
      ts: typeof x.ts === 'number' ? x.ts : 0,
      ...(x.kind === 'answer' || x.kind === 'guide' || x.kind === 'facts' || x.kind === 'direct' || x.kind === 'error' ? { kind: x.kind } : {}),
      ...(typeof x.guided === 'string' && x.guided ? { guided: x.guided.slice(0, 60) } : {}),
      // Every field of a message is rebuilt here: one left out is lost on the
      // next load (pitfall #121).
      ...(typeof x.gather === 'string' && x.gather ? { gather: x.gather.slice(0, 500) } : {}),
      ...(typeof x.about === 'string' && x.about ? { about: x.about.slice(0, 80) } : {}),
      ...(Array.isArray(x.rooms) ? { rooms: (x.rooms as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isFinite(n)).slice(0, 200) } : {}),
      ...(Array.isArray(x.sources) ? {
        sources: (x.sources as unknown[]).filter((s): s is SageSource =>
          !!s && typeof s === 'object' && typeof (s as SageSource).label === 'string'
          && ['help', 'command', 'character', 'setup', 'world', 'log'].includes((s as SageSource).kind))
          .map(s => ({ kind: s.kind, label: s.label, ...(typeof s.from === 'string' && s.from ? { from: s.from.slice(0, 40) } : {}), ...(typeof s.command === 'string' && s.command ? { command: s.command.slice(0, 200) } : {}) })),
      } : {}),
      ...(coerceActions(x.actions).length ? { actions: coerceActions(x.actions) } : {}),
      ...(typeof x.note === 'string' ? { note: x.note } : {}),
    })
  }
  return out.slice(-SAGE_KEEP)
}

function load(profile: string): SageChat {
  try {
    const raw = localStorage.getItem(chatStoreKey(profile))
    if (!raw) return EMPTY
    const messages = coerce(JSON.parse(raw))
    return messages.length ? { messages, busy: false, status: '' } : EMPTY
  } catch {
    return EMPTY
  }
}

function persist(profile: string): void {
  const chat = chats.get(profile)
  if (!chat) return
  const messages = chat.messages.slice(-SAGE_KEEP).map(m => ({ ...m, text: m.text.slice(0, TEXT_KEEP) }))
  // A plain try/catch, not safeSetItem: chat history is not worth a quota
  // warning, and a failed write only means the chat isn't there next launch.
  try {
    if (messages.length) localStorage.setItem(chatStoreKey(profile), JSON.stringify({ v: 1, messages }))
    else localStorage.removeItem(chatStoreKey(profile))
  } catch { /* quota: keep the in-memory chat */ }
  hosts.get(profile)?.onSaved()
}

// ── The store ─────────────────────────────────────────────────────────────────
function getChat(profile: string): SageChat {
  let chat = chats.get(profile)
  if (!chat) { chat = load(profile); chats.set(profile, chat) }
  return chat
}

function setChat(profile: string, next: SageChat): void {
  chats.set(profile, next)
  for (const l of listeners.get(profile) ?? []) l()
}

function patchMessage(profile: string, id: string, patch: Partial<SageMessage>, more?: Partial<SageChat>): void {
  const chat = getChat(profile)
  setChat(profile, { ...chat, ...more, messages: chat.messages.map(m => m.id === id ? { ...m, ...patch } : m) })
}

function subscribe(profile: string, cb: () => void): () => void {
  let set = listeners.get(profile)
  if (!set) { set = new Set(); listeners.set(profile, set) }
  set.add(cb)
  return () => { set!.delete(cb) }
}

/** This character's conversation. Re-renders only when it changes. */
export function useSageChat(profile: string): SageChat {
  return useSyncExternalStore(cb => subscribe(profile, cb), () => getChat(profile))
}

/** Whether Sage would answer with a model right now, and if not, why (for the footer). */
export function sageModelState(): { ready: boolean; label: string; why: string; local: boolean } {
  const cfg = loadAIConfig()
  const backend = currentAIBackend()
  // `local`: the model runs on this computer (Ollama), not on the player's Claude key.
  const local = backend.provider === 'ollama'
  if (!cfg.enabled) return { ready: false, label: backend.label, why: 'AI is off. Turn it on in Settings → AI, or type /ai on.', local }
  if (!backend.ready) return { ready: false, label: backend.label, why: backend.why ?? 'AI is not set up yet. See Settings → AI.', local }
  return { ready: true, label: backend.label, why: '', local }
}

export function registerSageHost(profile: string, host: SageHost): () => void {
  hosts.set(profile, host)
  charactersChanged()
  // The character just (re)appeared in THIS window. If it spent time in
  // another window, that window's copy of this store wrote newer messages to
  // localStorage, and our cached chat is stale: saving from it would delete
  // them (pitfall #184). Storage is written on every settle, so it is the
  // truth; take it again.
  if (!running.has(profile) && chats.has(profile)) setChat(profile, load(profile))
  return () => {
    if (hosts.get(profile) !== host) return
    hosts.delete(profile)
    charactersChanged()
    // The character's window is going away (tab closed, or moved to another
    // window, which has its own copy of this store): stop a running answer so
    // a local model isn't left working for nobody, and keep what was written.
    sageStop(profile)
  }
}

/**
 * A click on a command Sage showed (in an answer, on a button, on a source).
 * A Lichborne command that only opens or shows something runs; anything else
 * is typed into this character's command bar and never sent (sageActions.ts).
 */
export function sageDoCommand(profile: string, text: string, about?: string): void {
  // In the Overview's Sage the command belongs to the character its answer was
  // about; one that was about everyone, or about Lichborne, goes to whichever
  // character Sage would use for a question that names no one.
  const overview = profile === SAGE_OVERVIEW
  const host = overview ? ((about && about !== SAGE_EVERYONE ? hosts.get(about) : undefined) ?? primaryHost()) : hosts.get(profile)
  if (!host) return
  if (commandKind(text) === 'run' && host.runCommand) { host.runCommand(text.trim()); return }
  // Typed, never sent. In the Overview the character's own command bar is
  // covered, so the line goes into the Overview's bar, aimed at that character.
  if (overview && getViewMode() === 'overview' && host.characterId) {
    setOverviewTarget(host.characterId)
    typeIntoOverviewBar({ text, cursorPos: text.length })
    return
  }
  host.typeCommand?.(text)
}

// ── The Overview's Sage ──────────────────────────────────────────────────────
// A character's own Sage answers about that character. The Overview shows
// every character, so its Sage (chat key SAGE_OVERVIEW) answers about any of
// them (Sekmeht, 2026-12-27). Whose question it is, in order:
//   1. a character the question NAMES (two or more named: those, together);
//   2. for a follow-up that leans on the question before it, the same one;
//   3. the only DragonRealms character here, when there is one;
//   4. the card selected in the Overview (what its input bar is aimed at);
//   5. otherwise EVERYONE: each character's state side by side
//      (sageEveryone.ts). A question that needs one character's map or Lich
//      data (the nearest bank, what to hunt) is not guessed at: Sage asks for
//      a name.
// A question about Lichborne itself needs no character and is answered as
// usual. For one character the gathering is exactly what that character's own
// Sage does, through its own host. GemStone characters are left out, like
// everywhere else in Sage for now.
export interface SageCharacter { profile: string; character: string; characterId: string }

function drHosts(): [string, SageHost][] {
  return [...hosts].filter(([, h]) => h.dr !== false)
}
/** The host for a question that is about no character in particular: the tab
 *  showing if it is one of ours (its window can show a dialog), else the first. */
function primaryHost(): SageHost | undefined {
  const all = drHosts()
  return (all.find(([, h]) => safely(() => h.active?.() ?? false)) ?? all[0])?.[1]
}

let characterList: SageCharacter[] = []
const characterListeners = new Set<() => void>()
function charactersChanged(): void {
  characterList = drHosts().map(([profile, h]) => ({ profile, character: h.character, characterId: h.characterId ?? '' }))
  for (const l of characterListeners) l()
}
/** The DragonRealms characters open in this window, in tab-mount order. */
export function sageCharacters(): SageCharacter[] { return characterList }
export function useSageCharacters(): SageCharacter[] {
  return useSyncExternalStore(cb => { characterListeners.add(cb); return () => { characterListeners.delete(cb) } }, sageCharacters)
}

type Route =
  | { kind: 'one'; profile: string; host: SageHost; lead: boolean }
  | { kind: 'all'; who: [string, SageHost][] }
  /** The question needs one character's own data: ask which. */
  | { kind: 'name'; names: string[] }
  | { kind: 'none' }

const wordOf = (name: string) => new RegExp(`(?:^|[^a-z0-9])${name.replace(/[.*+?^${}()|[\]\\]/g, m => '\\' + m)}(?:[^a-z0-9]|$)`, 'i')
const EVERYONE_WORDS = /\b(?:everyone|everybody|anyone|anybody|all (?:of )?(?:them|us|my (?:characters|chars|team))|each (?:of them|character)|my (?:characters|chars|team|other characters))\b/i

function overviewRoute(question: string, gather: string, intent: SageIntent, lastAbout: string | undefined, scope: string | undefined): Route {
  const all = drHosts()
  if (all.length === 0) return { kind: 'none' }
  const one = (entry: [string, SageHost], lead: boolean): Route => ({ kind: 'one', profile: entry[0], host: entry[1], lead })
  if (scope === SAGE_EVERYONE) return all.length === 1 ? one(all[0], true) : { kind: 'all', who: all }
  if (scope) { const e = all.find(([p]) => p === scope); if (e) return one(e, true) }
  const named = all.filter(([, h]) => h.character && wordOf(h.character).test(question))
  if (named.length === 1) return one(named[0], true)
  if (named.length > 1) return { kind: 'all', who: named }
  if (gather !== question && lastAbout) {
    if (lastAbout === SAGE_EVERYONE) return { kind: 'all', who: all }
    const e = all.find(([p]) => p === lastAbout)
    if (e) return one(e, true)
  }
  if (all.length === 1) return one(all[0], false)
  const personal = intent.self || intent.moment || intent.world || !(intent.client || intent.chat)
  const target = getOverviewTarget()
  const picked = target ? all.find(([, h]) => h.characterId === target) : undefined
  if (picked && !EVERYONE_WORDS.test(question)) return one(picked, personal)
  if (!personal) {
    const h = primaryHost()
    const e = all.find(([, x]) => x === h) ?? all[0]
    return one(e, false)
  }
  // The nearest bank or the right hunting ground is one character's answer.
  if (intent.world || sagePrefetch(gather, intent).world) return { kind: 'name', names: all.map(([, h]) => h.character) }
  return { kind: 'all', who: all }
}

const nameList = (list: string[]) => list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`

/** One host standing for several characters: who the model is told it is
 *  talking about, and every account to keep out of what it is sent. */
function groupHost(who: [string, SageHost][]): SageHost {
  const first = primaryHost() ?? who[0][1]
  return {
    character: `${nameList(who.map(([, h]) => h.character))} (this player has these ${who.length} characters open at once)`,
    gameName: who[0][1].gameName,
    account: '',
    accounts: who.map(([, h]) => h.account).filter(Boolean),
    requestConsent: (a, d) => first.requestConsent(a, d),
    onSaved: () => {},
  }
}

/** The reference text for a question about several characters at once. */
function collectEveryone(who: [string, SageHost][], question: string, gather: string, intent: SageIntent, budgetChars: number, logs?: ({ lines: string[]; at: number[] } | null)[]): Collected & { text: string } {
  // `logs`: each character's session log for the last few minutes, in step
  // with `who`, when the question is about what is happening.
  const rows: EveryoneRow[] = who.map(([, h], i) => ({ character: h.character, snap: withHistory(safely(() => h.snapshot?.(gather) ?? null), logs?.[i], SAGE_LOG_MINUTES) }))
  const text = redactForAI(everyoneText(rows, gather, { moment: intent.moment, budgetChars }), who.map(([, h]) => h.account).filter(Boolean))
  const sources: SageSource[] = rows.map(r => ({ kind: 'character', label: `${r.character}, right now`, from: 'The game' }))
  return {
    text,
    got: { packs: [{ label: 'Your characters right now [from the game, as Lichborne shows it] [live]', text, weight: 4 }], sources, actions: [], used: ['everyone'], empty: [] },
    actions: [],
  }
}

// ── The popup attached to the app-bar button ──────────────────────────────────
// Open or closed is per WINDOW and not saved: it is where you are looking, not
// a setting. Kept here so the bar (which draws it), the Tools menu and /sage
// (which toggle it) share one answer without a channel between them.
let popupOpen = false
const popupListeners = new Set<() => void>()
export function sagePopupIsOpen(): boolean { return popupOpen }
/** Open, close or toggle the popup; returns whether it is open now. */
export function setSagePopup(next: boolean | 'toggle'): boolean {
  const value = next === 'toggle' ? !popupOpen : next
  if (value !== popupOpen) { popupOpen = value; for (const l of popupListeners) l() }
  return popupOpen
}
export function useSagePopupOpen(): boolean {
  return useSyncExternalStore(cb => { popupListeners.add(cb); return () => { popupListeners.delete(cb) } }, sagePopupIsOpen)
}

export function sageStop(profile: string): void {
  const run = running.get(profile)
  if (run) run.abort()
}

// ── What a model was given ────────────────────────────────────────────────────
// The exact reference text and question sent for an answer, kept in memory for
// the newest answers only (never saved: forty of them would not fit beside the
// chat). The chat shows it on request, so a wrong answer can be traced to what
// Sage was or wasn't told.
const GIVEN_KEEP = 12
const given = new Map<string, string>()
function rememberGiven(answerId: string, text: string): void {
  given.set(answerId, text)
  while (given.size > GIVEN_KEEP) given.delete(given.keys().next().value as string)
}
/** What the model was sent for this answer, or undefined when it is no longer kept. */
export function sageGiven(answerId: string): string | undefined {
  return given.get(answerId)
}

export function sageClear(profile: string): void {
  sageStop(profile)
  setChat(profile, EMPTY)
  persist(profile)
}

// ── Answering without a model (the baseline) ──────────────────────────────────
/** The Sources chips and buttons for a guide-only answer: the help source's own. */
function fromHelp(hits: HelpHit[]): { sources: SageSource[]; actions: SageAction[] } {
  const got = gatherSources({ question: '', gather: '', intent: { client: true, self: false, moment: false, world: false, chat: false }, character: '', hits, snap: null, lich: null, world: null }, t => t)
  return { sources: got.sources, actions: mergeActions(got.actions) }
}

function excerpt(text: string, max: number): string {
  if (text.length <= max) return text
  const part = text.slice(0, max)
  const stop = Math.max(part.lastIndexOf('\n'), part.lastIndexOf('. '))
  return (stop > max * 0.5 ? part.slice(0, stop + 1) : part).trimEnd() + ' …'
}

/** The guide's own words for a question, for when no model can answer. */
export function guideAnswer(hits: HelpHit[]): string {
  if (hits.length === 0) {
    return "I couldn't find that in Lichborne's guide. Try other words, or type `/help` for the list of commands."
  }
  const blocks = hits.slice(0, 3).map(h => {
    const where = h.doc.kind === 'command' ? `Command ${h.doc.title}` : h.doc.path.replace(/ \(part \d+ of \d+\)$/, '')
    return `**${where}**\n${excerpt(h.doc.text, h.doc.kind === 'command' ? 900 : 650)}`
  })
  return ["Here is what Lichborne's guide says:", ...blocks].join('\n\n')
}

// ── Asking ────────────────────────────────────────────────────────────────────
// The room for a Claude prompt: far below its context, but there is no reason
// to send more than a question needs.
const CLAUDE_BUDGET_CHARS = 24_000

function history(messages: SageMessage[]): SageTurn[] {
  // Only real exchanges: a guide-only answer or an error teaches the model nothing.
  return messages
    .filter(m => m.role === 'user' || (m.kind ?? 'answer') === 'answer')
    .map(m => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, text: m.text }))
}

/**
 * Ask Sage a question for this character. Returns false when it couldn't be
 * taken (empty, or an answer is still being written). In the Overview's Sage
 * (`profile` = SAGE_OVERVIEW) the question is routed to the character it is
 * about, or to all of them; `scope` (a profile key, or SAGE_EVERYONE) says
 * so outright, for a question picked from the list.
 */
export function sageAsk(profile: string, rawQuestion: string, scope?: string): boolean {
  const question = rawQuestion.trim().slice(0, 2000)
  const before = getChat(profile)
  if (!question || before.busy) return false

  // "Catch me up" is Catch Me Up's job, not a question for the model: it is
  // answered as the picked question is, with the command on buttons
  // (sageIntent.wantsCatchup). In the Overview it is about one character:
  // the one named, else the scope or the selected card, else the active one.
  if (wantsCatchup(question)) {
    let target: string | undefined
    if (profile === SAGE_OVERVIEW) {
      const all = drHosts()
      const sel = getOverviewTarget()
      target = all.find(([, h]) => h.character && wordOf(h.character).test(question))?.[0]
        ?? (scope && scope !== SAGE_EVERYONE ? scope : undefined)
        ?? all.find(([, h]) => h.characterId === sel)?.[0]
        ?? all.find(([, h]) => h === primaryHost())?.[0]
        ?? all[0]?.[0]
    }
    return sageAskGuided(profile, 'here.catchup', target, question)
  }
  // "How many ranks did I gain today?" is answered from the session log's
  // tallies, exact and with no model (sageLog.logQuestion). A character's own
  // Sage only: in the Overview the log is read through the picked questions.
  const logAsked = profile === SAGE_OVERVIEW ? null : logQuestion(question)
  if (logAsked) return sageAskGuided(profile, logAsked === 'hour' ? 'here.loghour' : 'me.logday', undefined, question)

  const index = helpIndex()
  // What the question is about decides what is gathered for it (sageIntent.ts):
  // the guide goes with a question about the client, not with one about the
  // character or the moment. A follow-up ("and Evasion?", "how do I get
  // there?") is gathered for together with the question it leans on; the
  // model is still asked the question as typed (sageIntent.sageSort).
  const lastAsked = [...before.messages].reverse().find(m => m.role === 'user')
  const { gather, intent } = sageSort(question, lastAsked ? (lastAsked.gather ?? lastAsked.text) : undefined)
  const hits = sageHits(index, gather, intent)

  // Whose question is it? A character's own Sage: that character. The
  // Overview's: see overviewRoute.
  const overview = profile === SAGE_OVERVIEW
  const own = hosts.get(profile)
  const route: Route = overview
    ? overviewRoute(question, gather, intent, lastAsked?.about, scope)
    : own ? { kind: 'one', profile, host: own, lead: false } : { kind: 'none' }
  const host: SageHost | undefined = route.kind === 'one' ? route.host : route.kind === 'all' ? groupHost(route.who) : undefined
  const about = !overview ? undefined : route.kind === 'one' ? route.profile : route.kind === 'all' ? SAGE_EVERYONE : undefined
  const lead = route.kind === 'one' && route.lead ? `About ${route.host.character}`
    : route.kind === 'all' ? `About ${nameList(route.who.map(([, h]) => h.character))}` : ''

  const userMsg: SageMessage = { id: newId(), role: 'user', text: question, ts: Date.now(), ...(gather !== question ? { gather } : {}), ...(about ? { about } : {}) }
  const answerId = newId()
  const answer: SageMessage = { id: answerId, role: 'sage', text: '', ts: Date.now(), kind: 'answer', ...(about ? { about } : {}) }
  // In the Overview only the earlier turns about the SAME character (or about
  // everyone) go along: an answer about Agan's hands must not sit in front of
  // a question about Sekmeht's.
  const prior = history(overview ? before.messages.filter(m => m.about === about) : before.messages)
  setChat(profile, { messages: [...before.messages, userMsg, answer].slice(-SAGE_KEEP), busy: true, status: 'Thinking…' })

  const settle = (patch: Partial<SageMessage>) => {
    running.delete(profile)
    // In the Overview, the quiet line under the answer says who it was about.
    const note = lead ? (patch.note ? `${lead} · ${patch.note}` : lead) : patch.note
    patchMessage(profile, answerId, { ...patch, ...(note ? { note } : {}) }, { busy: false, status: '' })
    persist(profile)
  }
  // Several characters at once: gathered once, and shown as it is when no
  // model words it (there is no guide text for "who is hurt").
  let everyone: (Collected & { text: string }) | null = null
  let everyoneLogs: ({ lines: string[]; at: number[] } | null)[] | undefined
  const collectAll = (budgetChars: number): Collected => {
    if (route.kind !== 'all') throw new Error('not an all-characters question')
    everyone = collectEveryone(route.who, question, gather, intent, budgetChars, everyoneLogs)
    return everyone
  }
  const fromGuide = (note: string) => {
    if (route.kind === 'all') {
      const ev = everyone ?? collectEveryone(route.who, question, gather, intent, 9000, everyoneLogs)
      settle({ text: ev.text, kind: 'facts', sources: ev.got.sources, note })
      return
    }
    const help = fromHelp(hits)
    settle({ text: guideAnswer(hits), kind: 'guide', sources: help.sources, ...(help.actions.length ? { actions: help.actions } : {}), note })
  }

  const cfg = loadAIConfig()
  const backend = currentAIBackend()
  if (route.kind === 'name') {
    // The nearest bank, or what to hunt, is one character's answer.
    settle({ text: `That depends on the character. Add a name to the question (${nameList(route.names)}), or select a character's card in the Overview first.`, kind: 'guide' })
    return true
  }
  // A rule the question asks to be made, with everything named: Lichborne
  // writes the command and it is the answer. No model is asked, so it is the
  // same with a small model, a large one or none (sageBuild.ts). From the
  // question as typed, never from the one before it.
  const built = intent.client ? buildCommand(question, existingRules(route.kind === 'one' ? route.host : undefined)) : null
  if (built) {
    settle({
      text: builtAnswer(built), kind: 'direct',
      sources: [{ kind: 'command', label: `/${built.noun}`, command: `/help ${built.noun}` }],
      actions: [
        { label: built.label, command: built.command, hint: built.hint },
        ...(built.edit ? [{ label: `Open the one you have`, command: built.edit, hint: `Opens your existing ${built.noun} in its editor.` }] : []),
        { label: `All /${built.noun} commands`, command: `/help ${built.noun}`, hint: 'Lists every form of this command in the game window.' },
      ],
    })
    return true
  }
  // Game lore (what a creature is weak to, what a spell does) is nothing
  // Lichborne holds, and a model handed the room and the spell list makes it
  // up. Said so here, with the wiki one click away. Not when the question
  // names someone in the room or a contact: that is about the person.
  // Nor a dr-scripts setting ("what does safe_room do"): its description is
  // in the data, and the settings book hands it to the model below.
  if (route.kind === 'one' && wantsLore(question, intent) && !asksScriptSetting(question)) {
    const loreHost = route.host
    const loreSnap = safely(() => loreHost.snapshot?.(gather) ?? null)
    const wiki = wikiAction(question, [], false, [], loreSnap)
    if (wiki) {
      const plain = () => settle({ text: LORE_ANSWER, kind: 'direct', actions: [wiki] })
      if (!loreHost.knowledge) { plain(); return true }
      // dr-scripts' data files may name the thing (a spell's guild, skill and
      // spellbook): what they hold is shown as it is, with the wiki for the
      // rest. Still no model: it would fill in what the data leaves out.
      let stopped = false
      running.set(profile, { abort: () => { stopped = true; plain() } })
      setChat(profile, { ...getChat(profile), status: 'Reading dr-scripts\' data…' })
      loreHost.knowledge().catch(() => null).then(k => {
        if (stopped) return
        const hit = k ? safely(() => loreReading({
          know: k.know, question, picked: false, character: loreHost.character, snap: loreSnap, lich: null, world: null, at: undefined,
          onLich: loreSnap ? loreSnap.scripts !== null : true,
        })) : null
        if (!hit) { plain(); return }
        const term = hit.reading.wiki
        settle({
          text: `${stripModelLines(hit.reading.text)}\n\n${LORE_TAIL}`, kind: 'direct',
          sources: [{ kind: 'world', label: hit.book.label, from: 'dr-scripts' }],
          actions: mergeActions(hit.reading.actions ?? [], [term ? { label: `Look up "${term.length > 28 ? term.slice(0, 27) + '…' : term}" on the wiki`, command: `/wiki ${term}`, hint: 'Opens the best matching page of the game\'s wiki in your browser.' } : wiki]),
        })
      }).catch(() => { if (!stopped) plain() })   // never leave the chat busy
      return true
    }
  }
  if (!cfg.enabled) { fromGuide('No AI model answered this: AI is off. Turn it on in Settings → AI, or type /ai on.'); return true }
  if (!backend.ready) { fromGuide(`No AI model answered this. ${backend.why ?? 'Set AI up in Settings → AI.'}`); return true }
  if (!host) { fromGuide(overview ? 'No AI model answered this: no DragonRealms character is open in this window.' : 'No AI model answered this: the character is not connected in this window.'); return true }

  // A question about a place first loads the map data (cached after the first
  // time), then runs. Stop works while it loads.
  const start = () => {
    // What the sources need fetched first (sageSources.ts): the map data
    // for a question about a place, Lich's memory for one about the character.
    if (route.kind === 'all') {
      // Every character's state is already in memory. A question about what
      // is happening first reads each one's session log for the last minutes.
      const room = backend.provider === 'ollama' ? promptCharBudget(backend.numCtx ?? 8192, SAGE_ANSWER_TOKENS, 2600) : CLAUDE_BUDGET_CHARS
      const go = () => run(profile, host, backend, question, prior, answerId, settle, fromGuide, () => collectAll(Math.max(2000, Math.floor(room * 0.75))))
      if (!intent.moment || !route.who.some(([, h]) => h.logLines)) { go(); return }
      let stopped = false
      running.set(profile, { abort: () => { stopped = true; fromGuide('(stopped)') } })
      setChat(profile, { ...getChat(profile), status: 'Reading the session logs…' })
      Promise.all(route.who.map(([, h]) => h.logLines ? h.logLines(SAGE_LOG_MINUTES).catch(() => null) : null))
        .then(logs => { if (stopped) return; everyoneLogs = logs; setChat(profile, { ...getChat(profile), status: 'Thinking…' }); go() })
        .catch(() => { if (!stopped) go() })
      return
    }
    const need = sagePrefetch(gather, intent)
    const needWorld = !!host.world && need.world
    const needLich = !!host.infomon && need.lich
    const needKnow = !!host.knowledge && need.know
    // A question about what is happening reads the last few minutes of the
    // session log, so the answer is not limited to what is still on screen.
    // So does a game question the sorter couldn't place: its "this" is
    // usually something in the last few lines.
    const needLog = !!host.logLines && (intent.moment || intentUnknown(intent))
    if (!needWorld && !needLich && !need.app && !needLog && !needKnow) { run(profile, host, backend, question, prior, answerId, settle, fromGuide, () => collectFree(host, question, gather, intent, hits, null, null, null)); return }
    let cancelled = false
    running.set(profile, { abort: () => { cancelled = true; fromGuide('(stopped)') } })
    setChat(profile, { ...getChat(profile), status: needWorld ? 'Reading the map…' : needKnow ? 'Reading dr-scripts\' data…' : needLich ? 'Asking Lich…' : needLog ? 'Reading the session log…' : 'Thinking…' })
    // Side by side: the map is a file read, Lich a few milliseconds. Either
    // failing just leaves its pack out.
    Promise.all([
      needWorld ? host.world!().catch(() => null) : null,
      needLich ? host.infomon!().catch(() => null) : null,
      need.app ? appFacts() : null,
      needLog ? host.logLines!(SAGE_LOG_MINUTES).catch(() => null) : null,
      needKnow ? host.knowledge!().catch(() => null) : null,
    ]).then(([world, lich, app, log, know]) => {
      if (cancelled) return
      setChat(profile, { ...getChat(profile), status: 'Thinking…' })
      run(profile, host, backend, question, prior, answerId, settle, fromGuide, () => collectFree(host, question, gather, intent, hits, world, lich, app, log, know))
    }).catch(e => {
      // Nothing above should throw, but a chat left "busy" can only be ended
      // with Stop: settle it with the guide's answer and the reason.
      if (!cancelled) fromGuide(`No AI model answered this: ${e instanceof Error ? e.message : String(e)}`)
    })
  }
  if (backend.provider === 'claude' && !cfg.consent['sage']) {
    // The disclosure is about text leaving this computer, so only Claude shows it.
    setChat(profile, { ...getChat(profile), status: 'Waiting for your OK…' })
    let answered = false
    running.set(profile, { abort: () => { if (!answered) { answered = true; fromGuide('(stopped)') } } })
    // In the Overview the character asked about may be on a hidden tab, whose
    // window can't show the disclosure: the tab that is showing asks instead.
    ;(overview ? primaryHost() ?? host : host).requestConsent(
      () => {
        // Agreeing counts even when the question was stopped while the
        // disclosure was up: it is saved, and only the answer is skipped.
        const cur = loadAIConfig()
        saveAIConfig({ ...cur, consent: { ...cur.consent, sage: true } })
        if (answered) return
        answered = true
        setChat(profile, { ...getChat(profile), status: 'Thinking…' })
        start()
      },
      () => {
        if (answered) return
        answered = true
        fromGuide('No AI model answered this: nothing was sent, because you chose not to.')
      },
    )
    return true
  }
  start()
  return true
}

// ── A picked question ─────────────────────────────────────────────────────────
// Nothing is sorted and nothing is searched for by the question's words: the
// question names its own data points (sageCatalog.ts), those are read, and a
// model only puts them into words. With no model, or when the model fails,
// the data is shown as it is.

const CLIENT_QUESTION: SageIntent = { client: true, self: false, moment: false, world: false, chat: false }
function guidedHelp(query: string): HelpHit[] {
  const index = helpIndex()
  const hits = sageHits(index, query, CLIENT_QUESTION)
  return hits.length ? hits : searchHelp(index, query).slice(0, 3)
}

/**
 * Ask one of the listed questions (sageCatalog.SAGE_GUIDED) for this
 * character. Returns false when it couldn't be taken.
 */
export function sageAskGuided(profile: string, id: string, target?: string, typed?: string): boolean {
  const g = guidedQuestion(id)
  const before = getChat(profile)
  if (!g || before.busy) return false
  // In the Overview's Sage a picked question is asked ABOUT a character
  // (`target`, its profile key): that character's host reads the data.
  const overview = profile === SAGE_OVERVIEW
  const host = hosts.get(overview ? (target ?? '') : profile)
  const about = overview && host && target ? target : undefined
  const lead = about && host ? `About ${host.character}` : ''

  const userMsg: SageMessage = { id: newId(), role: 'user', text: typed ?? (lead ? `${g.ask} (${host!.character})` : g.ask), ts: Date.now(), guided: g.id, ...(about ? { about } : {}) }
  const answerId = newId()
  const answer: SageMessage = { id: answerId, role: 'sage', text: '', ts: Date.now(), kind: 'answer', guided: g.id, ...(about ? { about } : {}) }
  setChat(profile, { messages: [...before.messages, userMsg, answer].slice(-SAGE_KEEP), busy: true, status: 'Reading…' })

  const settle = (patch: Partial<SageMessage>) => {
    running.delete(profile)
    const note = lead ? (patch.note ? `${lead} · ${patch.note}` : lead) : patch.note
    patchMessage(profile, answerId, { ...patch, ...(note ? { note } : {}) }, { busy: false, status: '' })
    persist(profile)
  }
  // The question's data, once read: what is shown when no model words it.
  let facts: { text: string; sources: SageSource[]; actions: SageAction[] } | null = null
  const fromFacts = (note: string) => {
    if (facts) settle({ text: facts.text, kind: 'facts', sources: facts.sources, ...(facts.actions.length ? { actions: facts.actions } : {}), ...(note ? { note } : {}) })
    else settle({ text: 'Lichborne could not read that right now.', kind: 'error', note })
  }
  if (!host) { fromFacts('The character is not connected in this window.'); return true }

  const cfg = loadAIConfig()
  const backend = currentAIBackend()
  const noModel = !cfg.enabled ? 'AI is off. Turn it on in Settings → AI, or type /ai on.' : !backend.ready ? (backend.why ?? 'Set AI up in Settings → AI.') : ''

  const start = () => {
    const need = guidedNeeds(g)
    let cancelled = false
    running.set(profile, { abort: () => { cancelled = true; fromFacts('(stopped)') } })
    setChat(profile, { ...getChat(profile), status: need.world ? 'Reading the map…' : need.know ? 'Reading dr-scripts\' data…' : need.lich ? 'Asking Lich…' : need.log || need.logText ? 'Reading the session log…' : 'Reading…' })
    Promise.all([
      need.world && host.world ? host.world().catch(() => null) : null,
      need.lich && host.infomon ? host.infomon().catch(() => null) : null,
      need.app ? appFacts() : null,
      need.log ? (host.logDigest ? host.logDigest(need.log).catch((): { digest: CatchupDigest | null; off?: boolean } => ({ digest: null })) : Promise.resolve<{ digest: CatchupDigest | null; off?: boolean }>({ digest: null })) : null,
      need.logText && host.logLines ? host.logLines(need.logText).catch(() => null) : null,
      need.know && host.knowledge ? host.knowledge().catch(() => null) : null,
    ]).then(([world, lich, app, log, logText, know]) => {
      if (cancelled) return
      const others = drHosts().filter(([, h]) => h !== host)
      const collect = (): Collected => {
        const got = gatherGuided(g, {
          character: host.character,
          snap: withHistory(safely(() => host.snapshot?.(g.ask) ?? null), logText, need.logText || SAGE_LOG_MINUTES),
          lich, world, app,
          know: know?.know ?? null, knowFiles: know?.files ?? null,
          rules: need.rules ? safely(() => host.rules?.() ?? null) : null,
          help: guidedHelp,
          whatsNew: whatsNewText,
          ...(need.log ? { log: { minutes: need.log, digest: log?.digest ?? null, ...(log?.off ? { off: true } : {}) } } : {}),
          // The player's other characters, only for the question about them.
          ...(g.points.includes('me.others') ? { others: others.map(([, h]) => ({ character: h.character, snap: safely(() => h.snapshot?.(g.ask) ?? null) })) } : {}),
        }, text => redactForAI(text, [...secrets(host), ...others.map(([, h]) => h.account).filter(Boolean)]))
        const actions = mergeActions(got.actions)
        facts = { text: guidedFacts(got, g), sources: got.sources, actions }
        return { got, actions }
      }
      if (g.direct) { collect(); fromFacts(''); return }
      if (noModel) {
        collect()
        fromFacts(`No AI model worded this, so here is the data as it is. ${noModel}`)
        return
      }
      setChat(profile, { ...getChat(profile), status: 'Thinking…' })
      // No earlier turns go with a picked question: it stands on its own data.
      run(profile, host, backend, g.ask, [], answerId, settle, fromFacts, collect)
    }).catch(e => {
      if (!cancelled) fromFacts(`Lichborne could not read this: ${e instanceof Error ? e.message : String(e)}`)
    })
  }
  if (!noModel && !g.direct && backend.provider === 'claude' && !cfg.consent['sage']) {
    // The same one-time disclosure free chat shows: text is about to leave this computer.
    setChat(profile, { ...getChat(profile), status: 'Waiting for your OK…' })
    let answered = false
    running.set(profile, { abort: () => { if (!answered) { answered = true; fromFacts('(stopped)') } } })
    // In the Overview the character asked about may be on a hidden tab, whose
    // window can't show the disclosure: the tab that is showing asks instead.
    ;(overview ? primaryHost() ?? host : host).requestConsent(
      () => {
        const cur = loadAIConfig()
        saveAIConfig({ ...cur, consent: { ...cur.consent, sage: true } })
        if (answered) return
        answered = true
        start()
      },
      () => {
        if (answered) return
        answered = true
        settle({ text: 'Nothing was sent, because you chose not to.', kind: 'error' })
      },
    )
    return true
  }
  start()
  return true
}

/** Whether this character is connected through Lich (undefined = not known in this window). */
export function sageUsesLich(profile: string): boolean | undefined {
  return safely(() => hosts.get(profile)?.usesLich?.() ?? null) ?? undefined
}

// ── Pick a question, or type one ──────────────────────────────────────────────
// Which of the two the chat column opens in. One choice for this computer, kept
// in localStorage only (where you like to start is not a character's setting).
export type SageMode = 'guided' | 'chat'
const MODE_KEY = 'lichborne.sage.mode'
let mode: SageMode = (() => { try { return localStorage.getItem(MODE_KEY) === 'chat' ? 'chat' : 'guided' } catch { return 'guided' } })()
const modeListeners = new Set<() => void>()
export function sageMode(): SageMode { return mode }
export function setSageMode(next: SageMode): void {
  if (next === mode) return
  mode = next
  try { localStorage.setItem(MODE_KEY, next) } catch { /* the choice just isn't kept */ }
  for (const l of modeListeners) l()
}
export function useSageMode(): SageMode {
  return useSyncExternalStore(cb => { modeListeners.add(cb); return () => { modeListeners.delete(cb) } }, sageMode)
}

// The note above the free-chat box ("answers depend on your model"). Shown
// until the player says "Got it", once for this computer; the Free chat tab's
// tooltip and the empty chat's small print keep saying it afterwards.
const CHAT_NOTE_KEY = 'lichborne.sage.chatNote'
let chatNoteSeen: boolean = (() => { try { return localStorage.getItem(CHAT_NOTE_KEY) === 'seen' } catch { return false } })()
const chatNoteListeners = new Set<() => void>()
export function dismissSageChatNote(): void {
  if (chatNoteSeen) return
  chatNoteSeen = true
  try { localStorage.setItem(CHAT_NOTE_KEY, 'seen') } catch { /* it just shows again next time */ }
  for (const l of chatNoteListeners) l()
}
/** True once the player has dismissed the free-chat note. */
export function useSageChatNoteSeen(): boolean {
  return useSyncExternalStore(cb => { chatNoteListeners.add(cb); return () => { chatNoteListeners.delete(cb) } }, () => chatNoteSeen)
}

// This copy of Lichborne: its version (asked of main once) and its platform.
let appVersion: string | null = null
async function appFacts(): Promise<SageAppFacts> {
  if (appVersion === null) {
    try { appVersion = await window.api.getAppVersion() } catch { appVersion = '' }
  }
  return { version: appVersion ?? '', platform: window.api.platform }
}

function safely<T>(read: () => T | null): T | null {
  try { return read() } catch { return null }
}

/** What was gathered for one question, and the buttons that go under its answer. */
interface Collected { got: SageGathered; actions: SageAction[] }

/** Free chat: every source that has something to say about this question
 *  (sageSources.ts), chosen from what the question is about. */
function collectFree(
  host: SageHost, question: string, gather: string, intent: SageIntent, hits: HelpHit[],
  world: SageWorldData | null, lichData: InfomonData | null, app: SageAppFacts | null,
  log?: { lines: string[]; at: number[] } | null,
  know?: KnowledgeResult | null,
): Collected {
  let snap: SageSnapshot | null = null
  try { snap = withHistory(host.snapshot?.(gather) ?? null, log, SAGE_LOG_MINUTES) } catch { snap = null }
  // Text about the player is redacted like every other text sent to a model.
  const got = gatherSources(
    { question, gather, intent, character: host.character, hits, snap, lich: lichData, world, know: know?.know ?? null, app, rules: wantsRules(gather) ? safely(() => host.rules?.() ?? null) : null },
    text => redactForAI(text, secrets(host)),
  )
  // The buttons under the answer come from that data, never from the answer's
  // wording. A question about the game that nothing here covers gets a wiki one.
  // Offered for a question about the game that nothing here answered, and for
  // a place the map data was searched for and doesn't have.
  const wiki = wikiAction(question, got.used, sageAnsweredHere(intent, got.empty), got.empty, snap)
  return { got, actions: mergeActions(got.actions, wiki ? [wiki] : []) }
}

function run(
  profile: string,
  host: SageHost,
  backend: AIBackend,
  question: string,
  prior: SageTurn[],
  answerId: string,
  settle: (patch: Partial<SageMessage>) => void,
  /** What to show when no model answers: the guide's own words (free chat),
   *  or the question's data as it is (a picked question). */
  fromGuide: (note: string) => void,
  /** Gathers the reference text for this question. */
  collect: () => Collected,
): void {
  const system = sageSystem(host.character, host.gameName)
  const { got, actions } = collect()
  const packs: SagePack[] = got.packs
  const sources: SageSource[] = got.sources

  const budget = backend.provider === 'ollama'
    ? promptCharBudget(backend.numCtx ?? 8192, SAGE_ANSWER_TOKENS, system.length)
    : CLAUDE_BUDGET_CHARS
  const { messages } = buildSageMessages({
    question: redactForAI(question, secrets(host)),
    // Earlier turns are redacted again here: they are stored as typed.
    history: prior.map(t => ({ role: t.role, text: redactForAI(t.text, secrets(host)) })),
    packs,
    budgetChars: budget,
  })

  // Kept so the chat can show exactly what this answer was written from.
  rememberGiven(answerId, (messages.length > 1 ? `(${messages.length - 1} earlier turn${messages.length === 2 ? '' : 's'} of this conversation were sent too.)\n\n` : '') + messages[messages.length - 1].content)
  // Every room number in the reference text: a `;go2` to any other is flagged.
  const rooms = roomsIn(packs.map(pk => pk.text))

  // Deltas are folded: the store notifies at most once per FLUSH_MS, however
  // fast the model writes.
  // The Lich scripts this question's reference text named: an answer that
  // drops a semicolon from one of them gets it back (sagePrompt.tidyAnswer).
  const lich = lichNamesIn(packs.map(pk => pk.text))
  // …and a slash command with a bare option word gets it written in full
  // (`regex` → `mode=regex`), so what is shown is what /help documents.
  const tidy = (text: string, final = true) => fixSlashCommands(tidyAnswer(text, lich), final, lich)
  let acc = ''
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const flush = () => {
    timer = null
    if (stopped) return
    patchMessage(profile, answerId, { text: tidy(acc, false) }, { status: '' })
  }
  const end = () => { if (timer) { clearTimeout(timer); timer = null } }
  const via = `Answered by ${backend.label}`

  let handle: { abort: () => void }
  try {
    handle = aiChatStream(
      // Low temperature: the answer is read off reference text, so it should
      // come out the same on a second asking.
      { system, messages, maxTokens: SAGE_ANSWER_TOKENS, temperature: AI_TEMP_FACTUAL, backend },
      {
        onDelta: d => { acc += d; if (!timer) timer = setTimeout(flush, FLUSH_MS) },
        onStatus: s => {
          if (acc) return
          const chat = getChat(profile)
          setChat(profile, { ...chat, status: s === 'queued' ? 'Waiting for another AI request to finish…' : s === 'loading' ? 'Loading the model…' : 'Thinking…' })
        },
        onDone: usage => {
          end()
          const text = tidy(acc.trim())
          if (!text) { fromGuide('The model gave no answer, so this is from the guide. Asking again usually works.'); return }
          settle({ text, sources, rooms, ...(actions.length ? { actions } : {}), note: usage?.stoppedAtLimit ? `${via} · cut short at the length limit` : via })
        },
        onError: message => {
          end()
          // A failed call still leaves the player with the guide's answer.
          fromGuide(`No AI model answered this: ${message}`)
        },
      },
    )
  } catch (e) {
    fromGuide(`No AI model answered this: ${e instanceof Error ? e.message : String(e)}`)
    return
  }
  running.set(profile, {
    abort: () => {
      // abort() tears the listeners down, so nothing above fires again: this
      // closure owns the ending.
      stopped = true
      end()
      handle.abort()
      const text = tidy(acc.trim())
      if (text) settle({ text, sources, rooms, ...(actions.length ? { actions } : {}), note: `${via} · stopped` })
      else fromGuide('(stopped)')
    },
  })
}
