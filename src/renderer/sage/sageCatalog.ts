// Sage's catalog — every piece of data Sage can read, by name, and the questions built on them (v2.0.0, DESIGN §10.8; pure, harnessed).
//
// Sekmeht, 2026-12-27, after two answers went wrong because Lichborne guessed
// from a question's words which data to send: "there's a lot of good stuff, I
// think if we just organized it and made it clearer for any LLM", and "we
// should have 2 modes, the default clickable 'What do you want to know' …
// then we can control those conversations".
//
// Two lists, and one rule between them:
//   SAGE_DATA      one entry per DATA POINT: a named thing Sage can read, where
//                  it lives (Lich's memory, Lich's map, dr-scripts' files, the
//                  game as Lichborne sees it, Lichborne itself), what it
//                  returns, and what must be fetched first. Reading one takes
//                  no question: it is asked for by name.
//   SAGE_GUIDED    the questions a player can CLICK. Each names the data
//                  points that answer it. Nothing is guessed from its words.
//
// A guided question is answered from exactly its own data points, each headed
// with where it came from. A model (when one is ready) only puts that into
// words; with no model the facts are shown as they are.
//
// The data points read through the same builders free chat uses (sageContext,
// sageInfomon, sageWorld, sageRules), asked for by NAME instead of by the
// words of a question, so the two modes cannot state a fact differently.
//
// This list is also the shape of a tool list: an id, a description, where the
// data lives. Offered as tools to a 12B local model it picked the right one
// first on about 68 of 81 everyday questions (2026-12-27), which is why the
// free chat still sorts questions in code. A stronger model can be handed
// this list as it is.
//
// Rules for a new data point:
//   - it says every fact outright, "none" and "not read yet" included;
//   - anything it compares, it compares here or in its builder, not the model;
//   - `personal` text is redacted before it is sent (the caller does that);
//   - it never sends a command. An action is a line for the player.
import type { InfomonData } from '../../shared/types'
import type { LichKnowledge, KnowFile } from '../../shared/lichKnowledge'
import { SAGE_BOOKS, readBook, dataFilesText, type BookCtx } from './sageKnowledge'
import { logTallies, logHits, logSpoke, type SageLogRead } from './sageLog'
import type { HelpHit } from './sageRetrieval'
import type { SageSubject } from './sageSubjects'
import type { SagePack } from './sagePrompt'
import type { SageAction } from './sageActions'
import { characterState, characterDetail, recentText, activityText, momentLines, minutesWord, SAGE_LOG_MINUTES, type SageSnapshot, type StateSection, type SageTopic } from './sageContext'
import { infomonPack, type InfomonSection } from './sageInfomon'
import { worldPack, roomThings, guildLeaderPack, type WorldPack } from './sageWorld'
import { rulesPack, rulesUsage, type SageRules } from './sageRules'
import { everyoneText, type EveryoneRow } from './sageEveryone'
import { NOUN_HELP } from '../slashCommands'
import { triggerActionsText, variablesText } from './sageMaking'
import { aboutText, sageRoomId, huntRanksOf, type SageSource, type SageWorldData, type SageAppFacts, type SageGathered } from './sageSources'

/** Where a piece of data lives. */
export type SageOrigin = 'lich' | 'lichmap' | 'drscripts' | 'game' | 'lichborne'
export const ORIGIN: Record<SageOrigin, { short: string; long: string }> = {
  lich:      { short: 'Lich',       long: "Lich's memory (DRInfomon), read with one quiet query" },
  lichmap:   { short: 'Lich map',   long: "Lich's map of the game world, on this computer" },
  drscripts: { short: 'dr-scripts', long: "dr-scripts' data files in Lich's scripts/data folder" },
  game:      { short: 'Game',       long: 'the game itself, as Lichborne is showing it right now' },
  lichborne: { short: 'Lichborne',  long: 'Lichborne itself: your setup, its guide, its own records' },
}

/** What a piece of data is ABOUT. A data point can carry several. These are
 *  what a question is matched to: a picked question names data points outright,
 *  and anything that chooses for itself (a sorter, a model handed this list)
 *  goes by these. */
export type { SageSubject } from './sageSubjects'

/** How current a piece of data is when it is read. */
export type SageFreshness = 'live' | 'asked' | 'seen' | 'file'
export const FRESH: Record<SageFreshness, string> = {
  live:  'live: as of this moment',
  asked: 'read when you ask',
  seen:  'as last seen (it can be out of date)',
  file:  'from a file that changes only when it is updated',
}

/** What one question's data points are read from. */
export interface SageCatalogCtx {
  character: string
  /** The clicked question, as worded. */
  ask: string
  /** A guided question's own search words ("bank"), when it has any. */
  query?: string
  /** How many guide parts and commands a guided help question hands over (3 when unset). */
  take?: number
  snap: SageSnapshot | null
  lich: InfomonData | null
  world: SageWorldData | null
  /** What dr-scripts' data files know (sageKnowledge.ts), when it was loaded. */
  know?: LichKnowledge | null
  /** Each of those files and whether it could be read. */
  knowFiles?: KnowFile[] | null
  rules: SageRules | null
  app: SageAppFacts | null
  /** The guide and command search, for the help data point. */
  help: (query: string) => HelpHit[]
  /** The guide's "What's New" list for this build (helpGuide.whatsNewText). */
  whatsNew?: () => string
  /** The session log's tallies for the stretch a log data point asks for
   *  (absent = not asked for). */
  log?: SageLogRead | null
  /** The player's OTHER DragonRealms characters open in this window, each
   *  with its state (absent = not asked for; [] = there are none). */
  others?: EveryoneRow[]
}

export interface SageReading {
  text: string
  actions?: SageAction[]
  /** The Sources chip for it, when it should differ from the data point's own. */
  sources?: SageSource[]
  /** It applied and found nothing (the map has no such place). */
  foundNothing?: boolean
}

type Fetch = 'lich' | 'world' | 'know' | 'app' | 'rules' | 'log' | 'logtext'

export interface SageDataPoint {
  id: string
  /** What the player calls it. */
  label: string
  /** Where it lives. More than one when it joins sources. */
  from: SageOrigin[]
  /** What it is about. */
  about: SageSubject[]
  /** How current it is. */
  fresh: SageFreshness
  /** One sentence on what it gives: for the list of what Sage reads, and for a tool description. */
  returns: string
  /** What must be fetched before it can be read. */
  fetch?: Fetch[]
  /** For a session-log data point: how far back it reads, in minutes. */
  logMinutes?: number
  /** It has nothing to say without Lich. */
  needsLich?: boolean
  /** About the player: redacted before it is sent. */
  personal: boolean
  /** Null = it could not be read at all (the caller says so). */
  read: (ctx: SageCatalogCtx) => SageReading | null
}

const onLich = (ctx: SageCatalogCtx) => ctx.snap ? ctx.snap.scripts !== null : !!ctx.lich
const state = (only: StateSection[], place = false) => (ctx: SageCatalogCtx): SageReading | null =>
  ctx.snap ? { text: characterState(ctx.snap, { only, place, about: !ctx.lich }) } : null
const detail = (topics: SageTopic[]) => (ctx: SageCatalogCtx): SageReading | null =>
  ctx.snap ? { text: characterDetail(ctx.snap, topics) } : null
/** Lich's pack with exactly these parts; `sheet` keeps the sheet lines above them. */
const lichPart = (sections: InfomonSection[], sheet = false) => (ctx: SageCatalogCtx): SageReading | null => {
  if (!ctx.lich) return null
  const text = infomonPack(ctx.lich, '', { sections, clientRoom: false })
  if (sheet) return { text }
  // The first lines are the sheet (and its stats and TDPs): a part asked for
  // on its own leaves them to the sheet's data point.
  const lines = text.split('\n')
  const at = lines.findIndex(l => !/^(?:Character sheet:|Stats\b|TDPs\b|Favors\b|Encumbrance\b)/.test(l))
  return { text: at < 0 ? '' : lines.slice(at).join('\n') }
}
const rule = (words: string) => (ctx: SageCatalogCtx): SageReading | null => {
  if (!ctx.rules) return null
  const pack = rulesPack(ctx.rules, words, ctx.snap?.recent ?? [])
  return pack ? { text: pack.text, actions: pack.actions } : { text: `Rules: none of that kind are set up for ${ctx.character}.` }
}
const short = (text: string, max: number) => text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'

const PART = / \(part (\d+) of \d+\)$/
/**
 * The parts of one guide section, put in the guide's own order within the
 * places they already hold. A picked help question asks about a whole feature
 * ("How do I see all my characters at once?" searches "Overview"), and a
 * section opens by saying what the feature is and how to reach it. The search
 * ranked part 3 of the Overview section first and part 1 last, and gemma3:4b
 * answered from the first part it read, about the All button (2026-12-28).
 * Free chat keeps the search's order: its questions are about one detail, and
 * the part that covers it should stay first.
 */
export function inReadingOrder(hits: HelpHit[]): HelpHit[] {
  const out = hits.slice()
  const section = (h: HelpHit) => h.doc.kind === 'guide' && PART.test(h.doc.path) ? h.doc.path.replace(PART, '') : null
  const done = new Set<string>()
  hits.forEach(h => {
    const key = section(h)
    if (key === null || done.has(key)) return
    done.add(key)
    const places = hits.map((x, i) => section(x) === key ? i : -1).filter(i => i >= 0)
    const sorted = places.map(i => hits[i]).sort((a, b) => Number(PART.exec(a.doc.path)![1]) - Number(PART.exec(b.doc.path)![1]))
    places.forEach((at, n) => { out[at] = sorted[n] })
  })
  return out
}

/** What a knowledge book is handed for a picked question. */
function bookCtx(ctx: SageCatalogCtx): BookCtx | null {
  if (!ctx.know) return null
  return {
    know: ctx.know, question: ctx.query ?? '', picked: true, character: ctx.character, snap: ctx.snap, lich: ctx.lich, world: ctx.world,
    at: ctx.world ? sageRoomId(ctx.world, ctx.lich, ctx.snap) : ctx.lich?.room?.lichId, onLich: onLich(ctx),
  }
}

/** A place search of the map data, as a data point reading. */
function findPlace(ctx: SageCatalogCtx, query: string): SageReading | null {
  if (!ctx.world) return null
  return placeReading(ctx, worldPack(ctx.world.atlas, ctx.world.db, `where is the nearest ${query}`, sageRoomId(ctx.world, ctx.lich, ctx.snap), onLich(ctx)))
}
/** A place pack as a reading: its text, and a Walk button per place on a Lich character. */
function placeReading(ctx: SageCatalogCtx, pack: WorldPack | null): SageReading | null {
  if (!pack) return null
  const lich = onLich(ctx)
  return {
    text: pack.text,
    foundNothing: pack.places.length === 0,
    actions: lich ? pack.places.slice(0, pack.walks).map(p => ({ label: `Walk to ${short(p.name, 34)}`, command: `;go2 ${p.room}`, hint: [p.where, `Lich room ${p.room}`].filter(Boolean).join(' · ') })) : [],
  }
}

export const SAGE_DATA: SageDataPoint[] = [
  // ── The game, as Lichborne is showing it ──
  { id: 'now.who', label: 'Who you are playing', from: ['game'], about: ['character'], fresh: 'live', personal: true,
    returns: 'The character\'s name, guild as the game client knows it, and whether the connection is up.',
    read: state(['who']) },
  { id: 'now.room', label: 'The room you are in', from: ['game'], about: ['room', 'people', 'creatures'], fresh: 'live', personal: true,
    returns: 'The room\'s name and description, its exits, and the players, creatures and things in it.',
    read: state(['room'], true) },
  { id: 'now.vitals', label: 'Vitals and status', from: ['game'], about: ['condition'], fresh: 'live', personal: true,
    returns: 'Health, mana, stamina, spirit and concentration, posture, and conditions such as bleeding, stunned or hidden.',
    read: state(['vitals', 'status']) },
  { id: 'now.hands', label: 'What is in your hands', from: ['game'], about: ['gear'], fresh: 'live', personal: true,
    returns: 'What the right and left hand hold.',
    read: state(['hands']) },
  { id: 'now.timers', label: 'Roundtime and timers', from: ['game', 'lichborne'], about: ['timers', 'fight'], fresh: 'live', personal: true,
    returns: 'Roundtime, cast time and aim time left, and commands Lichborne is holding until roundtime ends.',
    read: state(['timers']) },
  { id: 'now.spells', label: 'Active spells and effects', from: ['game'], about: ['magic'], fresh: 'live', personal: true,
    returns: 'The prepared spell, every active spell or effect with its time left, and which runs out first.',
    read: state(['spells']) },
  { id: 'now.injuries', label: 'Wounds and scars', from: ['game'], about: ['condition', 'injuries'], fresh: 'live', personal: true,
    returns: 'Every wounded or scarred body part from the game\'s injury window, and the last HEALTH reading.',
    read: ctx => ctx.snap ? { text: [characterState(ctx.snap, { only: ['injuries'] }), characterDetail(ctx.snap, ['injuries'])].join('\n') } : null },
  { id: 'now.gear', label: 'What you are wearing', from: ['game'], about: ['gear'], fresh: 'seen', personal: true,
    returns: 'The worn items from the game\'s inventory window.',
    read: detail(['gear']) },
  { id: 'now.group', label: 'Your group', from: ['game'], about: ['people'], fresh: 'seen', personal: true,
    returns: 'The members of the character\'s group and their state.',
    read: detail(['group']) },
  { id: 'now.fight', label: 'The fight', from: ['game'], about: ['fight', 'creatures'], fresh: 'live', personal: true,
    returns: 'Balance, position and range, and each creature in the fight: which is on you, which you face, how far each is.',
    read: detail(['combat']) },
  { id: 'now.sky', label: 'Weather, time and moons', from: ['game', 'lichborne'], about: ['sky'], fresh: 'seen', personal: true,
    returns: 'The weather, the Elanthian date and time of day, and which moons are up, as last seen.',
    read: detail(['sky']) },
  { id: 'now.recent', label: 'Recent game text', from: ['game'], about: ['moment'], fresh: 'live', personal: true,
    returns: 'The newest lines of the game window and open stream windows.',
    read: ctx => {
      if (!ctx.snap) return null
      const text = recentText(ctx.snap.recent, 2400)
      return { text: text ? `Oldest first; the newest line is last. What happened, who did it and why is in these lines:\n${text}` : 'Recent game text: none yet.' }
    } },
  { id: 'now.doing', label: 'What you are doing', from: ['lichborne', 'game'], about: ['moment', 'scripts'], fresh: 'asked', personal: true,
    returns: 'Worked out from the last 5 minutes of the session log (the screen when logging is off): the command the character is on now and the game\'s reply, the commands just before it, how many were sent and of what kind, whether a Lich script sent them, and the scripts running.',
    fetch: ['logtext'], logMinutes: SAGE_LOG_MINUTES,
    read: ctx => ctx.snap ? { text: activityText(ctx.snap) } : null },
  { id: 'log.recent', label: 'Your session log: the last 5 minutes', from: ['lichborne'], about: ['moment'], fresh: 'asked', personal: true,
    returns: 'The newest lines of the last 5 minutes of this character\'s session log, every logged window included. With session logging off, the newest lines on screen.',
    fetch: ['logtext'], logMinutes: SAGE_LOG_MINUTES,
    read: ctx => {
      if (!ctx.snap) return null
      const src = momentLines(ctx.snap)
      const text = recentText(src.lines, 2400)
      const head = src.fromLog ? `From the session log, the newest of the last ${minutesWord(ctx.snap.history!.minutes)}` : 'From the game window (the session log was not read: logging is off, or it has nothing for the last few minutes)'
      return { text: text ? `${head}. Oldest first; the newest line is last. What happened, who did it and why is in these lines:\n${text}` : 'Recent game text: none yet.' }
    } },

  // ── Lichborne's own records ──
  { id: 'me.session', label: 'This play session', from: ['lichborne'], about: ['session', 'skills'], fresh: 'live', personal: true,
    returns: 'How long this session has run, ranks gained, deaths and rooms visited.',
    read: detail(['session']) },
  // The session log, read the way Catch Me Up reads it: exact tallies only,
  // never the log's text (sageLog.ts).
  { id: 'log.hour', label: 'Your session log: the last hour', from: ['lichborne'], about: ['session', 'moment', 'skills', 'fight', 'money'], fresh: 'asked', personal: true,
    returns: 'Exact tallies from this character\'s session log for the last hour: deaths, skill ranks gained, hits taken (by what and where), work orders, bank changes, and who spoke nearby. The log\'s text itself is not given.',
    fetch: ['log'], logMinutes: 60,
    read: ctx => ctx.log ? { text: logTallies(ctx.character, ctx.log) } : null },
  { id: 'log.day', label: 'Your session log: the last day', from: ['lichborne'], about: ['session', 'skills', 'fight', 'money'], fresh: 'asked', personal: true,
    returns: 'The same exact tallies from this character\'s session log for the last 24 hours.',
    fetch: ['log'], logMinutes: 1440,
    read: ctx => ctx.log ? { text: logTallies(ctx.character, ctx.log) } : null },
  { id: 'log.hits', label: 'What hit you in the last hour', from: ['lichborne'], about: ['injuries', 'fight', 'condition'], fresh: 'asked', personal: true,
    returns: 'From the session log, counted: how many hits landed on the character in the last hour, the worst, what landed them, on which body parts, and any deaths.',
    fetch: ['log'], logMinutes: 60,
    read: ctx => ctx.log ? { text: logHits(ctx.character, ctx.log) } : null },
  { id: 'log.spoke', label: 'Who spoke near you in the last hour', from: ['lichborne'], about: ['people', 'moment'], fresh: 'asked', personal: true,
    returns: 'From the session log, counted: the people who spoke near the character in the last hour, most talkative first, with how many lines each. What they said is not included.',
    fetch: ['log'], logMinutes: 60,
    read: ctx => ctx.log ? { text: logSpoke(ctx.character, ctx.log) } : null },
  { id: 'me.connection', label: 'How you are connected', from: ['lichborne'], about: ['connection'], fresh: 'live', personal: true,
    returns: 'Whether the character is connected through Lich, directly or attached, and the player\'s other characters that are logged in.',
    read: detail(['connection']) },
  { id: 'me.characters', label: 'Your characters that are logged in', from: ['lichborne'], about: ['connection'], fresh: 'live', personal: true,
    returns: 'Every character of yours that is open in Lichborne, the one asking included, and which of them are connected.',
    read: ctx => ctx.snap?.loggedIn ? { text: ctx.snap.loggedIn } : detail(['connection'])(ctx) },
  { id: 'me.people', label: 'People you know here', from: ['lichborne'], about: ['people'], fresh: 'seen', personal: true,
    returns: 'What the contact list says about the people in the room.',
    read: detail(['people']) },

  // ── Lich's memory ──
  { id: 'lich.sheet', label: 'Character sheet', from: ['lich'], about: ['character', 'sheet'], fresh: 'asked', fetch: ['lich'], personal: true,
    returns: 'Guild, circle, race, gender and age, the eight stats, TDPs, favors and encumbrance.',
    read: ctx => ctx.lich ? lichPart([], true)(ctx)
      // Without Lich the game client still knows the guild, and race and gender
      // once INFO was typed. The rest is said to be Lich's.
      : ctx.snap ? { text: `${characterState(ctx.snap, { only: ['who'] })}\nCircle, stats, TDPs and favors: not known. Lichborne reads them from Lich, and this character is not connected through Lich; the game's INFO command shows them.` } : null },
  { id: 'lich.skills', label: 'Every skill', from: ['lich'], about: ['skills'], fresh: 'asked', fetch: ['lich'], personal: true,
    returns: 'Every skill with its ranks, percent to the next rank and learning pool, which are mind locked, which are not learning, and the lowest and highest in each skill set.',
    read: ctx => ctx.lich ? lichPart(['skills'])(ctx)
      : ctx.snap ? { text: `${characterDetail(ctx.snap, ['skills'])}\n(These are the skills the Experience window is showing. The whole list is read from Lich, and this character is not connected through Lich.)` } : null },
  { id: 'lich.gains', label: 'Ranks gained this session', from: ['lich'], about: ['skills', 'session'], fresh: 'asked', fetch: ['lich'], needsLich: true, personal: true,
    returns: 'Each skill\'s ranks gained since Lich started tracking this session.',
    read: lichPart(['gains']) },
  { id: 'lich.rested', label: 'Rested experience', from: ['lich'], about: ['skills'], fresh: 'asked', fetch: ['lich'], needsLich: true, personal: true,
    returns: 'Rested experience stored, usable this cycle, and when the cycle refreshes.',
    read: lichPart(['rested']) },
  { id: 'lich.magic', label: 'Spells and abilities known', from: ['lich'], about: ['magic'], fresh: 'asked', fetch: ['lich'], needsLich: true, personal: true,
    returns: 'Every spell, ability and feat the character has learned.',
    read: lichPart(['magic']) },
  { id: 'lich.banks', label: 'Bank balances', from: ['lich'], about: ['money'], fresh: 'seen', fetch: ['lich'], needsLich: true, personal: true,
    returns: 'The balance in each town\'s bank as Lich last saw it, in that town\'s currency.',
    read: lichPart(['money']) },
  { id: 'lich.room', label: 'The room, as Lich has it', from: ['lich', 'lichmap'], about: ['room', 'people', 'creatures'], fresh: 'asked', fetch: ['lich'], needsLich: true, personal: true,
    returns: 'The area the map gives the room, indoors or outdoors, living and dead creatures, players lying down or sitting, and group members here.',
    read: lichPart(['room']) },
  { id: 'lich.scripts', label: 'Lich scripts running', from: ['lich'], about: ['scripts'], fresh: 'asked', fetch: ['lich'], personal: true,
    returns: 'The Lich scripts running now, with what each was started with, and which are paused or hidden.',
    read: ctx => ctx.lich?.scripts ? lichPart(['scripts'])(ctx) : detail(['scripts'])(ctx) },

  // ── The player's own setup ──
  ...(['highlight', 'trigger', 'macro', 'alias', 'mute', 'substitute'] as const).map((kind): SageDataPoint => ({
    id: `rules.${kind}`, label: `Your ${kind === 'alias' ? 'aliases' : `${kind}s`}`, from: ['lichborne'], about: ['rules'], fresh: 'live', fetch: ['rules'], personal: true,
    returns: `Every ${kind} the character has: what it does, whether it is on, broken or a duplicate, and whether it matches recent game text.`,
    read: rule(`my ${kind === 'alias' ? 'aliases' : `${kind}s`}`),
  })),
  { id: 'rules.groups', label: 'Your rule groups', from: ['lichborne'], about: ['rules'], fresh: 'live', fetch: ['rules'], personal: true,
    returns: 'The rule groups, which are on, and the active Group Mode.',
    read: rule('my rule groups and group mode') },

  // ── The world ──
  { id: 'map.hunting', label: 'Hunting grounds for your ranks', from: ['drscripts', 'lich', 'lichmap'], about: ['hunting', 'skills', 'places'], fresh: 'asked', fetch: ['lich', 'world'], personal: false,
    returns: 'The hunting grounds whose rank range suits the character\'s weapon and defence ranks, best fit first then nearest, with what dr-scripts notes about each.',
    read: ctx => {
      if (!ctx.world) return null
      const lich = onLich(ctx)
      const pack = worldPack(ctx.world.atlas, ctx.world.db, 'What should I hunt next?', sageRoomId(ctx.world, ctx.lich, ctx.snap), lich, huntRanksOf(ctx.lich, ctx.snap))
      if (!pack) return null
      return {
        text: pack.text, foundNothing: pack.places.length === 0,
        actions: lich ? pack.places.slice(0, pack.walks).map(p => ({ label: `Walk to ${short(p.name, 34)}`, command: `;go2 ${p.room}`, hint: [p.where, `Lich room ${p.room}`].filter(Boolean).join(' · ') })) : [],
      }
    } },
  { id: 'map.here', label: 'What the map lists for this room', from: ['lichmap', 'drscripts'], about: ['room', 'places'], fresh: 'file', fetch: ['lich', 'world'], personal: false,
    returns: 'The room\'s place on Lich\'s map, and the services, shops, hunting ground and forage dr-scripts files under it.',
    read: ctx => ctx.world ? { text: roomThings(ctx.world.atlas, ctx.world.db, sageRoomId(ctx.world, ctx.lich, ctx.snap)) } : null },
  { id: 'map.find', label: 'Where something is', from: ['lichmap', 'drscripts'], about: ['places'], fresh: 'file', fetch: ['lich', 'world'], personal: false,
    returns: 'The rooms where a named service, shop, hunting ground or forage item is, nearest first, each with its walk command.',
    read: ctx => {
      // "my guild leader" is looked up under the character's own guild
      // (sageWorld guildLeaderPack): never a word search.
      if ((ctx.query ?? '').includes('{guild}')) {
        if (!ctx.world) return null
        return placeReading(ctx, guildLeaderPack(ctx.world.atlas, ctx.world.db, ctx.lich?.guild || ctx.snap?.guild, ctx.ask, sageRoomId(ctx.world, ctx.lich, ctx.snap), onLich(ctx)))
      }
      const query = (ctx.query ?? '').trim()
      return query ? findPlace(ctx, query) : null
    } },

  // ── What dr-scripts' data files know (sageKnowledge.ts): one data point per book ──
  ...SAGE_BOOKS.map((b): SageDataPoint => ({
    id: `ds.${b.id}`, label: b.label,
    from: ['drscripts', ...(b.fetch.includes('lich') ? ['lich' as const] : []), ...(b.fetch.includes('world') ? ['lichmap' as const] : []), ...(b.recent ? ['game' as const] : [])],
    about: b.about, fresh: b.recent || b.fetch.includes('lich') ? 'asked' : 'file',
    fetch: ['know', ...b.fetch, ...(b.recent ? ['logtext' as const] : [])], ...(b.recent ? { logMinutes: SAGE_LOG_MINUTES } : {}),
    personal: b.personal, returns: b.returns,
    read: ctx => {
      const bc = bookCtx(ctx)
      if (!bc) return null
      const got = readBook(b.id, bc)
      return got ? { text: got.text, actions: got.actions, foundNothing: !!got.nothing } : null
    },
  })),
  { id: 'ds.files', label: 'The dr-scripts data files Sage reads', from: ['drscripts'], about: ['help'], fresh: 'file', fetch: ['know'], personal: false,
    returns: 'Every base data file in Lich\'s scripts/data folder: what it holds, what Lichborne takes from it, what is left out, and whether it could be read just now.',
    read: ctx => ({ text: dataFilesText(ctx.knowFiles ?? null) }) },

  // ── Lichborne ──
  { id: 'help.guide', label: 'Lichborne\'s guide and commands', from: ['lichborne'], about: ['help'], fresh: 'file', personal: false,
    returns: 'The parts of the User Guide and the slash commands that cover a topic.',
    read: ctx => {
      const hits = inReadingOrder(ctx.help(ctx.query ?? ctx.ask)).slice(0, ctx.take ?? 3)
      if (!hits.length) return { text: 'Lichborne\'s guide has nothing under those words.', foundNothing: true }
      const seen = new Set<string>()
      const sources: SageSource[] = []
      for (const h of hits) {
        const isCmd = h.doc.kind === 'command'
        const label = isCmd ? h.doc.title : h.doc.path.replace(/ \(part \d+ of \d+\)$/, '')
        if (seen.has(label)) continue
        seen.add(label)
        sources.push({ kind: isCmd ? 'command' : 'help', label, command: isCmd ? `/help ${h.doc.title.replace(/^\//, '')}` : `/guide ${h.doc.title}` })
      }
      const guide = hits.find(h => h.doc.kind === 'guide')
      const cmd = hits.find(h => h.doc.kind === 'command')
      const actions: SageAction[] = []
      if (guide) actions.push({ label: `Guide: ${short(guide.doc.title, 34)}`, command: `/guide ${guide.doc.title}`, hint: 'Opens this section of the User Guide in your browser.' })
      if (cmd) actions.push({ label: `All ${cmd.doc.title} commands`, command: `/help ${cmd.doc.title.replace(/^\//, '')}`, hint: 'Lists every form of this command in the game window.' })
      return {
        text: hits.map(h => `${h.doc.kind === 'command' ? `Slash command ${h.doc.title}` : `Guide: ${h.doc.path}`}\n${h.doc.text}`).join('\n\n'),
        sources, actions,
      }
    } },
  { id: 'app.about', label: 'About Lichborne', from: ['lichborne'], about: ['help', 'app'], fresh: 'file', fetch: ['app'], personal: false,
    returns: 'Lichborne\'s version, the system it runs on, who made it, and where its source and Discord are.',
    read: ctx => ctx.app ? { text: aboutText(ctx.app) } : null },
  { id: 'app.triggerActions', label: 'What a trigger can do', from: ['lichborne'], about: ['rules', 'help'], fresh: 'file', personal: false,
    returns: 'Every action a trigger can have (command, echo, toast, notify, sound, flash, beep, log, webhook, variable), what each does, and how a trigger is made.',
    read: () => ({ text: triggerActionsText(), actions: [{ label: 'All /trigger commands', command: '/help trigger', hint: 'Lists every form of this command in the game window.' }] }) },
  { id: 'app.variables', label: 'Variables a rule can use', from: ['lichborne'], about: ['rules', 'help'], fresh: 'file', personal: false,
    returns: 'The $variables a trigger, a macro and an alias can use, and what each one stands for.',
    read: () => ({ text: [variablesText('trigger'), variablesText('macro'), variablesText('alias')].join('\n') }) },
  { id: 'me.others', label: 'Your other characters', from: ['game', 'lichborne'], about: ['people', 'condition'], fresh: 'live', personal: true,
    returns: 'Every other DragonRealms character open in this window, side by side: health, wounds, roundtime, what each holds and where each one is.',
    read: ctx => ctx.others === undefined ? null
      : ctx.others.length === 0 ? { text: `No other DragonRealms character is open in this window, only ${ctx.character}.` }
      : { text: everyoneText(ctx.others, ctx.ask), sources: ctx.others.map(o => ({ kind: 'character' as const, label: `${o.character}, right now`, from: 'The game' })) } },
  { id: 'rules.usage', label: 'How often your rules fire', from: ['lichborne'], about: ['rules'], fresh: 'live', fetch: ['rules'], personal: true,
    returns: 'Which rules have fired most and which have never fired, when Automation Analytics is counting.',
    read: ctx => ctx.rules ? { text: rulesUsage(ctx.rules) } : null },
  { id: 'app.catchup', label: 'Catch Me Up', from: ['lichborne'], about: ['moment', 'help'], fresh: 'file', personal: false,
    returns: 'How to get a recap of what happened while you were away, with the command for common lengths of time.',
    read: () => ({
      text: 'Catch Me Up reads this character\'s session log for the time you name and writes a recap in the game window (or in the lbAI panel when that tab is showing). '
        + 'It is its own command, so the buttons below put it in the command bar for you to send. Any length works: `/ai catchup 45m`, `/ai catchup 3h`, `/ai catchup 2d`. `/ai stop` ends one that is running.',
      actions: [
        { label: 'The last 30 minutes', command: '/ai catchup 30m', hint: 'Puts the command in the command bar. Press Enter to run it.' },
        { label: 'The last 2 hours', command: '/ai catchup 2h', hint: 'Puts the command in the command bar. Press Enter to run it.' },
        { label: 'The last day', command: '/ai catchup 1d', hint: 'Puts the command in the command bar. Press Enter to run it.' },
      ],
    }) },
  { id: 'app.whatsNew', label: 'What is new in this version', from: ['lichborne'], about: ['help', 'app'], fresh: 'file', personal: false,
    returns: 'The guide\'s list of what changed in the version you are running.',
    read: ctx => {
      const text = ctx.whatsNew?.() ?? ''
      return text ? { text } : null
    } },
  { id: 'app.commands', label: 'Every kind of slash command', from: ['lichborne'], about: ['help'], fresh: 'file', personal: false,
    returns: 'One line for each kind of slash command Lichborne has.',
    read: () => ({
      text: 'Lichborne\'s own commands start with a slash and never reach the game. Type `/help <name>` for every form of one.\n'
        + Object.entries(NOUN_HELP).map(([noun, blurb]) => `- \`/${noun}\`: ${blurb}`).join('\n'),
      actions: [{ label: 'List them in the game window', command: '/help', hint: 'Prints the list in the game window.' }],
    }) },
  { id: 'sage.catalog', label: 'What Sage can read', from: ['lichborne'], about: ['help'], fresh: 'file', personal: false,
    returns: 'This list: every piece of data Sage can read and where each one lives.',
    read: () => ({ text: sageCatalogList().map(p => `- ${p.label} (from ${p.from}; ${p.fresh}${p.needsLich ? '; needs Lich' : ''}): ${p.returns}`).join('\n')
      + '\nSage reads these only when a question is asked. It never sends a command to the game and never changes a file.' }) },
]

const DATA_BY_ID = new Map(SAGE_DATA.map(p => [p.id, p]))

/** What Sage can read, for the player and for the AI notice: one line per data point. */
export function sageCatalogList(): { id: string; label: string; from: string; about: SageSubject[]; fresh: string; returns: string; needsLich: boolean; personal: boolean }[] {
  return SAGE_DATA.map(p => ({ id: p.id, label: p.label, from: p.from.map(o => ORIGIN[o].short).join(' + '), about: p.about, fresh: FRESH[p.fresh], returns: p.returns, needsLich: !!p.needsLich, personal: p.personal }))
}

/** The data points about a subject, in catalog order. */
export function dataPointsAbout(subject: SageSubject): SageDataPoint[] {
  return SAGE_DATA.filter(p => p.about.includes(subject))
}

// ── The questions a player can click ──────────────────────────────────────────

export interface SageTopicDef { id: string; label: string; hint: string }

export const SAGE_TOPICS: SageTopicDef[] = [
  { id: 'me',     label: 'My character',     hint: 'Your sheet, your condition, what you carry, your money and magic.' },
  { id: 'skills', label: 'Skills',           hint: 'Ranks, what is learning, what you gained.' },
  { id: 'hunt',   label: 'Hunting',          hint: 'Where your ranks fit, and the fight you are in.' },
  { id: 'here',   label: 'Here and now',     hint: 'The room, who is in it, what just happened, the sky.' },
  { id: 'places', label: 'Find a place',     hint: 'The nearest bank, repairer, empath or your guild leader, with a Walk button.' },
  { id: 'train',  label: 'Train and craft',  hint: 'Where to climb or swim, the nearest forge and crafting societies, and what your ranks let you steal, study or observe.' },
  { id: 'people', label: 'People',           hint: 'Who you know here, your group, your other characters.' },
  { id: 'setup',  label: 'My setup',         hint: 'Your macros, highlights, triggers and the Lich scripts running.' },
  { id: 'help',   label: 'Lichborne help',   hint: 'How to do things in the client.' },
]

export interface SageGuidedQuestion {
  id: string
  topic: string
  /** The question as shown on its button and as put to the model. */
  ask: string
  /** The data points that answer it, in the order they are given. */
  points: string[]
  /** Search words for a data point that takes them ('{guild}' = the character's guild). */
  query?: string
  /** How many guide parts and commands the help data point hands over (3 when
   *  unset). 1 for a question the section's opening answers whole: handed the
   *  Overview section's later parts as well, gemma3:4b still answered "how do
   *  I see all my characters at once" with the All button in 1 asking of 3. */
  take?: number
  /** Questions worth offering next. */
  next?: string[]
  /** Shown as read, with no model: the data is already a list a model would
   *  only shorten ("What can Sage read?" was cut off at the answer limit). */
  direct?: boolean
}

const q = (id: string, topic: string, ask: string, points: string[], more: Partial<SageGuidedQuestion> = {}): SageGuidedQuestion => ({ id, topic, ask, points, ...more })

export const SAGE_GUIDED: SageGuidedQuestion[] = [
  q('me.sheet', 'me', 'What guild and circle am I?', ['lich.sheet'], { next: ['me.stats', 'skills.extremes', 'hunt.next'] }),
  q('me.logday', 'me', 'What have I done in the last day?', ['log.day'], { direct: true }),
  q('me.now', 'me', 'How am I doing right now?', ['now.vitals', 'now.injuries', 'now.spells', 'now.timers'], { next: ['me.hurt', 'me.active'] }),
  q('me.hurt', 'me', 'Am I hurt, and where?', ['now.injuries', 'now.vitals', 'log.hits'], { next: ['me.remedies', 'places.empath'] }),
  q('me.remedies', 'me', 'What heals my wounds, and where do I get it?', ['ds.remedies'], { direct: true, next: ['places.empath'] }),
  q('me.carry', 'me', 'What am I holding and wearing?', ['now.hands', 'now.gear']),
  q('me.active', 'me', 'What is active on me, and what runs out first?', ['now.spells']),
  q('me.magic', 'me', 'What spells and abilities do I know?', ['lich.magic'], { next: ['me.spellsort'] }),
  q('me.spellsort', 'me', 'What do I know, sorted by skill?', ['ds.spells'], { direct: true }),
  q('me.bank', 'me', 'How much money do I have in the bank?', ['lich.banks'], { next: ['places.bank'] }),
  q('me.stats', 'me', 'What are my stats, TDPs and favors?', ['lich.sheet']),

  q('skills.locked', 'skills', 'Which skills are mind locked, and which are not learning?', ['lich.skills'], { next: ['skills.extremes', 'skills.gains'] }),
  q('skills.extremes', 'skills', 'What are my highest and lowest skills?', ['lich.skills'], { next: ['hunt.next'] }),
  q('skills.gains', 'skills', 'What have I gained this session?', ['lich.gains', 'me.session']),
  q('skills.rested', 'skills', 'How much rested experience do I have?', ['lich.rested']),

  q('hunt.next', 'hunt', 'What should I hunt next?', ['map.hunting'], { next: ['skills.extremes', 'hunt.fight'] }),
  q('hunt.fight', 'hunt', 'What is in this fight, and what is on me?', ['now.fight', 'now.room', 'now.vitals', 'log.recent'], { next: ['me.hurt'] }),

  q('here.where', 'here', 'Where am I?', ['now.room', 'lich.room', 'map.here']),
  q('here.who', 'here', 'Who and what is here?', ['now.room', 'lich.room', 'me.people']),
  q('here.happened', 'here', 'What just happened?', ['log.recent', 'now.vitals']),
  q('here.doing', 'here', 'What am I doing right now?', ['now.doing', 'log.recent']),
  q('here.loghour', 'here', 'What have I done in the last hour?', ['log.hour'], { direct: true }),
  q('here.sky', 'here', 'What is the weather, the time, and which moons are up?', ['now.sky']),
  q('here.catchup', 'here', 'Catch me up on what I missed', ['app.catchup'], { direct: true }),
  q('here.map', 'here', 'What does the map list for this room?', ['map.here']),
  q('here.trap', 'here', 'What trap or lock is this?', ['ds.picking'], { direct: true }),

  q('places.town', 'places', 'What does this town have, and what coin does it use?', ['ds.town'], { direct: true }),
  q('places.bank', 'places', 'Where is the nearest bank?', ['map.find'], { query: 'bank' }),
  q('places.repair', 'places', 'Where can I get my gear repaired?', ['map.find'], { query: 'repairers' }),
  q('places.empath', 'places', 'Where is the nearest empath?', ['map.find'], { query: 'npc empath' }),
  q('places.guild', 'places', 'Where is my guild leader?', ['map.find'], { query: 'guild leaders {guild}' }),
  q('places.vault', 'places', 'Where is the nearest vault?', ['map.find'], { query: 'vault' }),
  q('places.gems', 'places', 'Where can I sell gems?', ['map.find'], { query: 'gemshop' }),
  q('places.pawn', 'places', 'Where is the nearest pawn shop?', ['map.find'], { query: 'pawnshop' }),
  q('places.exchange', 'places', 'Where can I exchange coins?', ['map.find'], { query: 'exchange' }),
  q('places.altar', 'places', 'Where is the nearest favor altar?', ['map.find'], { query: 'favor altar' }),
  q('places.locksmith', 'places', 'Where is the nearest locksmith?', ['map.find'], { query: 'locksmith' }),
  q('places.tannery', 'places', 'Where can I sell skins and hides?', ['map.find'], { query: 'tannery' }),
  q('places.herbs', 'places', 'Where can I buy healing herbs?', ['map.find'], { query: 'healing herbs' }),

  q('train.climb', 'train', 'Where can I practice climbing?', ['map.find'], { query: 'climbing' }),
  q('train.swim', 'train', 'Where can I practice swimming?', ['map.find'], { query: 'swimming' }),
  q('train.forge', 'train', 'Where is the nearest forge?', ['map.find'], { query: 'forge' }),
  q('train.forging', 'train', 'Where is the Forging Society?', ['map.find'], { query: 'forging society' }),
  q('train.engineering', 'train', 'Where is the Engineering Society?', ['map.find'], { query: 'engineering society' }),
  q('train.outfitting', 'train', 'Where is the Outfitting Society?', ['map.find'], { query: 'outfitting society' }),
  q('train.alchemy', 'train', 'Where is the Alchemy Society?', ['map.find'], { query: 'alchemy society' }),
  q('train.enchanting', 'train', 'Where is the Enchanting Society?', ['map.find'], { query: 'enchanting society' }),
  q('train.steal', 'train', 'What can I steal at my ranks?', ['ds.stealing'], { direct: true }),
  q('train.charts', 'train', 'Which anatomy charts can I study?', ['ds.charts'], { direct: true }),
  q('train.observe', 'train', 'What can I observe at my circle?', ['ds.constellations'], { direct: true }),

  q('people.here', 'people', 'Who here do I know?', ['now.room', 'me.people']),
  q('people.spoke', 'people', 'Who has been talking near me?', ['log.spoke'], { direct: true }),
  q('people.group', 'people', 'Who is in my group?', ['now.group', 'lich.room']),
  q('people.mine', 'people', 'Which of my characters are logged in?', ['me.characters'], { direct: true }),
  q('people.others', 'people', 'How are my other characters doing?', ['me.others']),

  q('setup.macros', 'setup', 'What macros do I have?', ['rules.macro']),
  q('setup.highlights', 'setup', 'What highlights do I have?', ['rules.highlight']),
  q('setup.triggers', 'setup', 'What triggers do I have?', ['rules.trigger']),
  q('setup.aliases', 'setup', 'What aliases do I have?', ['rules.alias']),
  q('setup.hidden', 'setup', 'What text am I muting or replacing?', ['rules.mute', 'rules.substitute']),
  q('setup.groups', 'setup', 'Which rule groups are on?', ['rules.groups'], { direct: true }),
  q('setup.scripts', 'setup', 'What Lich scripts are running?', ['lich.scripts'], { next: ['setup.scriptsettings'] }),
  q('setup.scriptsettings', 'setup', 'What settings do my running scripts read?', ['ds.scripthelp'], { direct: true }),
  q('setup.usage', 'setup', 'Which rules fire most, and which never fire?', ['rules.usage']),
  q('setup.connection', 'setup', 'How am I connected?', ['me.connection']),

  q('help.highlight', 'help', 'How do I make a highlight?', ['help.guide'], { next: ['setup.highlights'] }),
  q('help.trigger', 'help', 'How do I make a trigger?', ['help.guide', 'app.triggerActions'], { next: ['help.actions', 'help.variables', 'setup.triggers'] }),
  q('help.actions', 'help', 'What can a trigger do when it fires?', ['app.triggerActions'], { direct: true, next: ['help.variables', 'setup.triggers'] }),
  q('help.variables', 'help', 'What variables can my rules use?', ['app.variables'], { direct: true }),
  q('help.macro', 'help', 'How do I make a macro?', ['help.guide'], { query: 'macros key', next: ['setup.macros'] }),
  q('help.team', 'help', 'How do I log in my whole team at once?', ['help.guide'], { query: 'Team Login' }),
  q('help.text', 'help', 'How do I change the text size or the theme?', ['help.guide'], { query: 'font size theme' }),
  q('help.map', 'help', 'How do I use the map?', ['help.guide'], { query: 'Graph map' }),
  q('help.transfer', 'help', 'How do I move my settings to another character?', ['help.guide'], { query: 'Profile Transfer' }),
  q('help.lich', 'help', 'How do I set up Lich and connect?', ['help.guide'], { query: 'Set up Lich recommended' }),
  q('help.contacts', 'help', 'How do I add a contact and color a name?', ['help.guide'], { query: 'Contacts' }),
  q('help.overview', 'help', 'How do I see all my characters at once?', ['help.guide'], { query: 'Overview', take: 1 }),
  q('help.panels', 'help', 'How do I move or float my panels?', ['help.guide'], { query: 'Windowed Panels' }),
  q('help.log', 'help', 'How do I search my log?', ['help.guide'], { query: 'Session Log search' }),
  q('help.queue', 'help', 'How do I hold a command until roundtime ends?', ['help.guide'], { query: 'queue roundtime' }),
  q('help.ai', 'help', 'How do I set up an AI model?', ['help.guide'], { query: 'Ollama AI model' }),
  q('help.commands', 'help', 'What slash commands are there?', ['app.commands'], { direct: true }),
  q('help.new', 'help', 'What is new in this version?', ['app.whatsNew'], { direct: true }),
  q('help.sage', 'help', 'What can Sage read?', ['sage.catalog'], { direct: true, next: ['help.datafiles'] }),
  q('help.datafiles', 'help', 'Which dr-scripts data files does Sage read?', ['ds.files'], { direct: true }),
  q('help.about', 'help', 'What version of Lichborne is this, and who made it?', ['app.about']),
]

/** Where a question's data lives, in a word or two each ("Lich", "Game"), for its button. */
export function guidedOrigins(g: SageGuidedQuestion): string[] {
  const out: string[] = []
  for (const id of g.points) for (const o of DATA_BY_ID.get(id)?.from ?? []) if (!out.includes(ORIGIN[o].short)) out.push(ORIGIN[o].short)
  return out
}

const GUIDED_BY_ID = new Map(SAGE_GUIDED.map(g => [g.id, g]))
export function guidedQuestion(id: string): SageGuidedQuestion | undefined { return GUIDED_BY_ID.get(id) }

/** What a guided question's data points need fetched before they can be read. */
export function guidedNeeds(g: SageGuidedQuestion): { world: boolean; lich: boolean; know: boolean; app: boolean; rules: boolean; log: number; logText: number } {
  // `log` is how many minutes of the session log to COUNT (0 = none);
  // `logText` is how many minutes of its lines to read.
  const out = { world: false, lich: false, know: false, app: false, rules: false, log: 0, logText: 0 }
  for (const id of g.points) {
    const p = DATA_BY_ID.get(id)
    for (const f of p?.fetch ?? []) {
      if (f === 'log') out.log = Math.max(out.log, p?.logMinutes ?? 60)
      else if (f === 'logtext') out.logText = Math.max(out.logText, p?.logMinutes ?? SAGE_LOG_MINUTES)
      else out[f] = true
    }
  }
  return out
}

/** Can this question say anything without Lich? False when every data point of it needs Lich. */
export function guidedNeedsLich(g: SageGuidedQuestion): boolean {
  return g.points.every(id => DATA_BY_ID.get(id)?.needsLich)
}

const KIND: Record<SageOrigin, SageSource['kind']> = { lich: 'character', game: 'character', lichborne: 'setup', lichmap: 'world', drscripts: 'world' }

/**
 * Read a guided question's data points. Each becomes one pack, headed with
 * its name and where it came from, and one Sources chip saying the same.
 * `redact` is applied to personal data points only.
 */
export function gatherGuided(g: SageGuidedQuestion, base: Omit<SageCatalogCtx, 'ask' | 'query'>, redact: (text: string) => string): SageGathered {
  const ctx: SageCatalogCtx = { ...base, ask: g.ask, query: g.query, take: g.take }
  const out: SageGathered = { packs: [], sources: [], actions: [], used: [], empty: [] }
  // Known to be off Lich only when the game client says so: with no state read at all, no reason is claimed.
  const lich = !(ctx.snap && ctx.snap.scripts === null && !ctx.lich)
  for (const id of g.points) {
    const p = DATA_BY_ID.get(id)
    if (!p) continue
    let got: SageReading | null = null
    try { got = p.read(ctx) } catch { got = null }
    const from = p.from.map(o => ORIGIN[o].short).join(' + ')
    // Said outright when it could not be read, with the reason when it is known.
    const text = got?.text?.trim()
      || `${p.label}: Lichborne could not read this right now${p.fetch?.includes('know') && !ctx.know ? ' (dr-scripts\' data files were not found on this computer: they come with Lich and its dr-scripts)' : p.fetch?.includes('world') && !ctx.world ? ' (the map data could not be loaded: Lich\'s map or dr-scripts\' data files were not found)' : p.fetch?.includes('lich') && !lich ? ' (this character is not connected through Lich, where it is kept)' : ''}. Say so; do not guess it.`
    // The heading carries the tags: what it is, where it lives, how current it is.
    const pack: SagePack = { label: `${p.label} [from ${p.from.map(o => ORIGIN[o].long).join('; and ')}] [${FRESH[p.fresh]}]`, text: p.personal ? redact(text) : text, weight: 3 }
    out.packs.push(pack)
    out.used.push(id)
    if (!got || got.foundNothing) out.empty.push(id)
    out.sources.push(...(got?.sources ?? [{ kind: KIND[p.from[0]], label: p.label, from }]))
    if (got?.actions) out.actions.push(...got.actions)
  }
  return out
}

// Lines in a pack that are instructions to the model, not facts for a reader.
const TO_THE_MODEL = /^(?:Answer from this list|Tell the player|The command in brackets after a room|This character is not connected through Lich, so there is no walk command|Oldest first; the newest line is last|This is everything dr-scripts' data holds on it)|(?:Say so; do not guess it\.|Say so; name no creature or place\.|Name no creature or place\.)$/

/** A pack's text with the lines that only instruct the model taken out: what a reader is shown. */
export function stripModelLines(text: string): string {
  return text.split('\n')
    .map(l => l.replace(/ ?(?:Say so; do not guess it\.|Say so; name no creature or place\.)$/, ''))
    .filter(l => l.trim() && !TO_THE_MODEL.test(l.trim()))
    .join('\n')
}

/**
 * A guided question's facts, laid out for a reader: what is shown when no
 * model is ready, or when one fails. Each data point under its own name and
 * where it came from.
 */
export function guidedFacts(got: SageGathered, g: SageGuidedQuestion): string {
  const blocks = got.packs.map((pk, i) => {
    const p = DATA_BY_ID.get(g.points[i])
    const head = p ? `**${p.label}** (${p.from.map(o => ORIGIN[o].short).join(' + ')})` : `**${pk.label}**`
    const body = stripModelLines(pk.text)
    return `${head}\n${body}`
  })
  return blocks.join('\n\n')
}
