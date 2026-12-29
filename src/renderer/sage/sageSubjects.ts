// Sage's subjects — what a question is ABOUT, in the catalog's own terms (v2.0.0, DESIGN §10.9; pure, harnessed).
//
// Every data point in the catalog (sageCatalog.ts) is tagged with the subjects
// it is about. This file is the other half: the words a player uses for each
// subject, so a TYPED question can be matched to the same tags a picked
// question names outright. Free chat then sends only the parts of the
// character's state that carry a subject the question asked about.
//
// Why: a picked question hands the model one or two data points and gemma3:4b
// scores 77 of 77 on them. Free chat sent all of the state with every
// question, and the same model answered "How long until Bear runs out?" with
// another spell's time and "Who else of mine is logged in?" with the players
// in the room (2026-12-28). The headings on each pack did not stop that; a
// small model reads whatever is in front of it. So Lichborne chooses.
//
// Rules:
//   - A WORD LIST MAY ONLY BE TOO LOOSE. A subject matched by mistake costs a
//     few extra lines; a subject missed drops the lines that hold the answer.
//     When no subject is named at all, every part is sent, as before.
//   - The character's own names count: an active spell, a player or creature
//     in the room, or a contact named in the question names its subject.
//   - STATE_SUBJECTS mirrors the catalog's tags on the now.* data points; the
//     harness holds the two together.

import type { SageSnapshot, StateSection, SageTopic } from './sageContext'

export type SageSubject = 'character' | 'sheet' | 'condition' | 'timers' | 'injuries' | 'skills' | 'magic' | 'money' | 'gear' | 'room' | 'creatures'
  | 'fight' | 'people' | 'sky' | 'moment' | 'session' | 'connection' | 'scripts' | 'crafting' | 'rules' | 'hunting' | 'places' | 'help' | 'app'

/**
 * The words that name each subject, as regex pieces (matched whole-word, any
 * case). An empty list means the subject is decided elsewhere: by the question
 * sorter (sageIntent.ts) or the place search (sageWorld.ts).
 */
export const SUBJECT_WORDS: Record<SageSubject, string[]> = {
  character: ['who am i', 'my name', 'which character', 'what character', 'guild', 'race', 'gender',
    // "Am I an empath?" is a question about the guild.
    'barbarians?', 'bards?', 'clerics?', 'empaths?', 'moon mages?', 'necromancers?', 'paladins?', 'rangers?', 'thie(?:f|ves)', 'traders?', 'warrior mages?', 'commoners?'],
  sheet: ['circle', 'stats?', 'strength', 'reflex', 'agility', 'charisma', 'discipline', 'wisdom', 'intelligence', 'tdps?', 'favors?', 'encumb\\w*', 'burden\\w*', 'sheet'],
  condition: ['health', 'vitals?', 'mana', 'stamina', 'fatigue', 'spirit', 'concentration', 'bleed\\w*', 'stun\\w*', 'poison\\w*', 'diseas\\w*',
    'hidden', 'hiding', 'invisible', 'webbed', 'standing', 'sitting', 'kneeling', 'prone', 'lying', 'posture', 'status', 'condition',
    'am i (?:ok|okay|alright|fine|safe|dead|alive|dying|hurt)', 'how am i', 'hurt'],
  // Whether the character can act yet, and what Lichborne is holding for it.
  timers: ['roundtime', 'rt', 'act', 'busy', 'ready', 'yet', 'can i (?:cast|attack|move|go|walk|swing|fire|shoot|hide|stand)', 'wait\\w*', 'cast ?time', 'held', 'holding (?:a |my |the )?commands?', 'queue\\w*', 'gone through', 'go(?:es)? through'],
  injuries: ['wound\\w*', 'injur\\w*', 'hurt', 'scar(?:s|red)?', 'heal\\w*', 'tend\\w*', 'bandage\\w*', 'lodged', 'infect\\w*'],
  skills: ['skills?', 'ranks?', 'exp(?:erience)?', 'learn\\w*', 'train\\w*', 'mind ?lock\\w*', 'mindstates?', 'rested', 'rexp'],
  magic: ['spells?', 'magic', 'cast\\w*', 'prepar\\w*', 'buffs?', 'effects?', 'wear(?:s|ing)? off', 'wore off', 'runs? out', 'running out', 'ran out',
    'expir\\w*', 'roars?', 'forms?', 'berserks?', 'meditations?', 'khri', 'cyclics?', 'abilit\\w+', 'feats?', 'do i know'],
  money: ['money', 'coins?', 'bank\\w*', 'wealth', 'plat\\w*', 'kronars?', 'lirums?', 'dokoras?', 'afford', 'rich', 'broke', 'funds'],
  gear: ['hold\\w*', 'held', 'hands?', 'wield\\w*', 'weapons?', 'shield', 'wear(?:ing)?(?! off)', 'worn', 'carry\\w*', 'armou?r', 'gear', 'equip\\w*', 'inventory', 'backpacks?', 'containers?', 'cloth\\w*'],
  room: ['rooms?', 'here', 'where am i', 'where are we', 'exits?', 'paths?', 'area', 'place', 'look\\w*', 'descri\\w*', 'around', 'surround\\w*',
    'town', 'city', 'outside', 'inside', 'indoors?', 'outdoors?', 'ground', 'floor', 'location', 'nearby', 'with me', 'near me', 'next to me', 'beside me'],
  creatures: ['creatures?', 'critters?', 'monsters?', 'mobs?', 'npcs?', 'enem(?:y|ies)', 'dead', 'corpses?', 'loot\\w*', 'skin\\w*', 'kill\\w*'],
  fight: ['fight\\w*', 'combat', 'attack\\w*', 'target\\w*', 'engag\\w*', 'melee', 'range', 'balance', 'position', 'fac(?:e|ing)', 'flank\\w*',
    'behind me', 'advanc\\w*', 'closing', 'how (?:far|close)', 'assess\\w*', 'stance', 'aim\\w*', 'dodge', 'parry', 'on me'],
  // "Who is hurt?" is about the people here. "Who else of mine is logged in?"
  // and "who am I" are not, and the room's list answered the first of those.
  people: ["who(?:'s)?(?! (?:else )?of mine| am i| made| wrote| created| built)", 'whom', 'whose', 'anyone', 'anybody', 'someone', 'somebody', 'everyone', 'everybody', 'nobody', 'players?', 'people', 'person',
    'group', 'party', 'leader', 'follow\\w*', 'join\\w*', 'friends?', 'contacts?', 'do i know (?:any|some)(?:one|body)', 'met', 'seen', 'last saw'],
  sky: ['weather', 'rain\\w*', 'snow\\w*', 'sky', 'moons?', 'katamba', 'xibar', 'yavash', 'sun(?:rise|set)?', 'time of day', 'what time', 'the time', 'time is it', 'day', 'daytime', 'daylight', 'dark', 'date', 'night', 'season', 'month', 'year'],
  session: ['session', 'today', 'so far', 'play(?:ed|ing)', 'how long have i', 'logged', 'deaths?', 'died', 'gain\\w*', 'earned', 'progress'],
  connection: ['lich', 'streams?', 'connect\\w*', 'direct(?:ly)?', 'attach\\w*', 'instance', 'prime', 'platinum', 'logged in', 'online', 'other characters?', 'of mine', 'alts?', 'multibox\\w*'],
  scripts: ['scripts?', 'lich', 'running', 'paused?'],
  // Making things. It brings no part of the character's state: the answer is
  // in dr-scripts' recipe files (sageKnowledge.ts).
  crafting: ['craft\\w*', 'recipes?', 'forg(?:e|ing)', 'smith\\w*', 'tailor\\w*', 'carv\\w*', 'alchemy', 'enchant\\w*', 'work ?orders?', 'ingredients?'],
  // Decided by the question sorter and the place search, never by these lists.
  moment: [], rules: [], hunting: [], places: [], help: [], app: [],
}

const RE = Object.fromEntries(
  (Object.entries(SUBJECT_WORDS) as [SageSubject, string[]][]).filter(([, w]) => w.length)
    .map(([s, w]) => [s, new RegExp(`\\b(?:${w.join('|')})\\b`, 'i')]),
) as Partial<Record<SageSubject, RegExp>>

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Is this name in the question as a whole word? Names under 3 letters are never matched. */
const names = (question: string, name: string) => name.length >= 3 && new RegExp(`\\b${esc(name)}\\b`, 'i').test(question)

/** The names in a room list: "Qij and Binu who is lying down" → Qij, Binu. */
function properNames(list: string): string[] {
  return list.match(/\b[A-Z][a-z']{2,}\b/g) ?? []
}
/** The creatures in a room list, as the words a player would use: "a lava drake (dead)" → "lava drake", "drake". */
function creatureWords(list: string): string[] {
  const out = new Set<string>()
  for (const raw of list.split(/,| and /)) {
    const name = raw.replace(/\(.*?\)/g, '').replace(/^\s*(?:an?|the|some)\s+/i, '').trim().toLowerCase()
    if (!name) continue
    out.add(name)
    const last = name.split(/\s+/).pop()!
    out.add(last)
    out.add(last.replace(/s$/, ''))
  }
  return [...out]
}

/** Extra signals the caller already has: the sorter's verdict and the place search's. */
export interface SubjectHints {
  moment?: boolean; client?: boolean; places?: boolean; hunting?: boolean; rules?: boolean
  /** Subjects something else already established: a knowledge book that
   *  answered the question brings its own ("what do I need to make a
   *  broadsword" names no subject by its words, and is about crafting). */
  also?: SageSubject[]
}

/**
 * The subjects a question names, in the catalog's order. `snap` adds the
 * character's own names: an active spell ("Bear"), someone or something in the
 * room ("Binu", "drake"), a contact.
 */
export function subjectsAsked(question: string, snap?: SageSnapshot | null, hints: SubjectHints = {}): SageSubject[] {
  const got = new Set<SageSubject>()
  for (const [s, re] of Object.entries(RE) as [SageSubject, RegExp][]) if (re.test(question)) got.add(s)
  if (snap) {
    const spells = [...snap.activeSpells, snap.preparedSpell].map(x => x.replace(/\s*\(.*$/, '').trim()).filter(x => x && !/^none$/i.test(x))
    if (spells.some(n => names(question, n))) got.add('magic')
    const own = snap.character.toLowerCase()
    const known = [...properNames(snap.room.players), ...snap.people.map(p => p.split(';')[0].trim())].filter(n => n.toLowerCase() !== own)
    if (known.some(n => names(question, n))) got.add('people')
    if (creatureWords(snap.room.creatures).some(n => names(question, n))) got.add('creatures')
  }
  if (hints.moment) got.add('moment')
  if (hints.places) got.add('places')
  if (hints.hunting) got.add('hunting')
  if (hints.rules) got.add('rules')
  if (hints.client) got.add('help')
  for (const s of hints.also ?? []) got.add(s)
  return (Object.keys(SUBJECT_WORDS) as SageSubject[]).filter(s => got.has(s))
}

/** What each part of the state lines is about. The same tags the catalog's now.* data points carry. */
export const STATE_SUBJECTS: Record<StateSection, SageSubject[]> = {
  who: ['character'],
  room: ['room', 'people', 'creatures'],
  vitals: ['condition'],
  // The stance and the posture are in this part: a fight question needs them.
  status: ['condition', 'fight'],
  hands: ['gear'],
  timers: ['timers', 'fight'],
  spells: ['magic'],
  injuries: ['condition', 'injuries'],
}

/**
 * What each detail section (sageContext.detailTopics) is about. A section goes
 * only when its own words match AND the question named one of its subjects.
 * Its own words alone sent the worn-items list with "is anything about to wear
 * off" and the play session with "how long until Bear runs out", and gemma3:4b
 * then answered both with the wrong spell; given the spell line alone it was
 * right 15 times of 15 (tmp-sage/spellword.ts, 2026-12-28).
 */
export const TOPIC_SUBJECTS: Record<SageTopic, SageSubject[]> = {
  injuries: ['injuries', 'condition'],
  skills: ['skills', 'sheet'],
  group: ['people'],
  sky: ['sky'],
  combat: ['fight'],
  scripts: ['scripts'],
  people: ['people'],
  session: ['session'],
  gear: ['gear'],
  connection: ['connection'],
}
/**
 * Is this detail section about a subject the question named? When the question
 * names no subject from the word lists at all, the section's own words are all
 * there is to go by, and it stays.
 */
export function topicAsked(topic: SageTopic, subjects: SageSubject[]): boolean {
  const named = subjects.filter(s => SUBJECT_WORDS[s].length > 0)
  return named.length === 0 || TOPIC_SUBJECTS[topic].some(s => named.includes(s))
}

const ORDER = Object.keys(STATE_SUBJECTS) as StateSection[]

/**
 * The parts of the state lines to send for these subjects.
 *   undefined  every part: the question names no subject (or only "what is
 *              happening"), so nothing says which part holds the answer;
 *   a list     who the character is, plus each part tagged with a subject the
 *              question named. A question about a place keeps the room line:
 *              "nearest" is measured from it.
 */
export function stateSectionsFor(subjects: SageSubject[]): StateSection[] | undefined {
  const named: SageSubject[] = subjects.filter(s => s !== 'moment')
  if (!named.length) return undefined
  const want = new Set<StateSection>(['who'])
  for (const sec of ORDER) if (STATE_SUBJECTS[sec].some(s => named.includes(s))) want.add(sec)
  if (named.includes('places') || named.includes('hunting')) want.add('room')
  return ORDER.filter(s => want.has(s))
}
