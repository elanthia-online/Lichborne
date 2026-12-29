// Sage's sources — everything Sage may read to answer a question, as one list (v2.0.0, DESIGN §10; pure, harnessed).
//
// A REGISTRY, the same idea as the slash commands and the scene capturers: one
// entry per source says what it is, when it applies, and how to turn what
// Lichborne holds into reference text. The ask path (sageStore.run) is a loop
// over this list and knows nothing about any one source.
//
// One entry buys:
//   - the reference text (packs) for a question, each with its size share;
//   - the Sources chips under the answer, each clickable when it names a
//     command that opens the thing it came from;
//   - the buttons under the answer (actions), built from the DATA and never
//     from the model's wording (sageActions.ts);
//   - a line in the list of what Sage reads (sageSourceList), which Settings
//     and the AI notice can show, so that list can't fall behind the code.
//
// Rules for a new source:
//   - `gather` is called only when a question is asked. Nothing is collected
//     while Sage is idle.
//   - Say every fact outright, "none" included: a small model fills a missing
//     line in from memory (sageContext.ts).
//   - `personal` sources are about the player (the character, the setup, the
//     game text) and their text is redacted before it is sent. The guide and
//     the map data ship with Lichborne or Lich and are sent as they are:
//     redaction would rewrite a guide sentence that explains passwords.
//   - Data that must be fetched first (a file read, a question to Lich) is
//     named in `prefetch`; sageStore fetches it once and hands it over in ctx.
//   - What the question is ABOUT is decided once (sageIntent.ts) and handed
//     over as `intent`. A source reads that; it does not keep a keyword list
//     of its own for "is this question mine".
//   - A source never sends a command. An action is a line for the player.
import type { InfomonData } from '../../shared/types'
import type { Atlas } from '../graphAtlas'
import { roomForNumber, type LichRoom } from '../components/panels/mapTypes'
import { getRoomNote } from '../roomNotes'
import { helpTerms, type HelpHit } from './sageRetrieval'
import type { SagePack } from './sagePrompt'
import type { SageAction } from './sageActions'
import { characterState, characterDetail, detailTopics, recentText, activityText, wantsActivity, momentLines, minutesWord, type SageSnapshot } from './sageContext'
import { recentBudget, wantsRoomDescription, type SageIntent } from './sageIntent'
import { DEVELOPERS, CONTRIBUTORS, TESTERS, ABOUT_BLURB, REPO_URL, DISCORD_URL } from '../credits'
import { wantsInfomon, infomonPack } from './sageInfomon'
import { wantsWorld, wantsHuntAdvice, wantsHuntRanks, worldPack, worldQueries, asksOwnGuildLeader, guildLeaderPack, type HuntRanks } from './sageWorld'
import { wantsRules, rulesPack, type SageRules } from './sageRules'
import { optionsAsked } from './sageVerify'
import { makingPack } from './sageMaking'
import { subjectsAsked, stateSectionsFor, topicAsked, type SageSubject } from './sageSubjects'
import type { LichKnowledge } from '../../shared/lichKnowledge'
import { knowledgePacks, knowledgeFetch, type KnowledgePack } from './sageKnowledge'

/** One chip on an answer's Sources line. */
export interface SageSource {
  kind: 'help' | 'command' | 'character' | 'setup' | 'world' | 'log'
  label: string
  /** Where the data lives, in a word or two ("Lich", "dr-scripts"): shown in
   *  place of the kind's own word. Set by the catalog (sageCatalog.ts). */
  from?: string
  /** The command a click on the chip stands for (`/guide Maps`, `/help
   *  highlight`). Run or typed by the same rule as any other (sageActions). */
  command?: string
}

/** The map data on this computer: Lich's map and the atlas of what is where. */
export interface SageWorldData { atlas: Atlas; db: Map<number, LichRoom>; byUid: Map<number, LichRoom> }

/** Facts about this copy of Lichborne. */
export interface SageAppFacts { version: string; platform: string }

/** What a source is handed for one question. */
export interface SageSourceCtx {
  /** What the question is about (sageIntent.ts). */
  intent: SageIntent
  /** The question as typed. */
  question: string
  /** What to gather with: the question, or for a follow-up the question plus
   *  the one it leans on (sageVerify.followUpGather). */
  gather: string
  character: string
  /** The guide sections and slash commands that matched (already filtered). */
  hits: HelpHit[]
  /** The character's state from the game client, or null when it couldn't be read. */
  snap: SageSnapshot | null
  /** What Lich's DRInfomon holds, when it was asked and answered. */
  lich: InfomonData | null
  /** The map data, when it was loaded for this question. */
  world: SageWorldData | null
  /** What dr-scripts' data files know (sageKnowledge.ts), when it was loaded for this question. */
  know?: LichKnowledge | null
  /** What the knowledge books said for this question, worked out once before
   *  the sources run (gatherSources): the state lines are narrowed by it. */
  knowPacks?: KnowledgePack[]
  /** The player's rules, when the question is about them (sageRules.ts). */
  rules?: SageRules | null
  /** This copy of Lichborne, when the question is about it. */
  app?: SageAppFacts | null
}

export interface SageSourceOut {
  packs: SagePack[]
  sources: SageSource[]
  actions?: SageAction[]
  /** The source applied but found nothing ("nothing in the map data matches").
   *  Its text is still sent, so the model says so; it doesn't count as an
   *  answer when deciding whether to offer the wiki. */
  foundNothing?: boolean
}

export interface SageSourceDef {
  id: string
  /** What the player calls it: "Your character right now". */
  label: string
  /** One plain sentence on what is read, for Settings and the AI notice. */
  reads: string
  /** About the player or their setup: redacted before it is sent. */
  personal: boolean
  /** Data to fetch before gathering, when this question needs it. */
  prefetch?: (gather: string, intent: SageIntent) => 'world' | 'lich' | 'app' | 'know' | null
  gather: (ctx: SageSourceCtx) => SageSourceOut | null
}

// A question about Lichborne itself rather than a part of it: its version, who
// made it, where it lives. "Who made" counts only when what was made is
// Lichborne, Sage, or a bare "this" / "it": "who made this sword?" and "who
// created the Crossing?" are the game, and the credits don't belong beside them.
const APP = new RegExp(String.raw`\b(?:versions?|who (?:made|makes|wrote|built|created|develop\w*|maintains?|is behind) (?:lichborne|sage|you|it|this(?: (?:client|app|program|thing))?)(?=\s*(?:[?.!,]|$))|credits|authors?|developers?|about lichborne|what is lichborne|discord|github|repo(?:sitory)?|open.?source|what platform|operating system)\b`, 'i')
const PLATFORMS: Record<string, string> = { win32: 'Windows', darwin: 'macOS', linux: 'Linux' }

const short = (text: string, max: number) => text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'

/** The Lich id of the room the character is in: Lich's own when Lich just
 *  said, else worked out from the game's room number. */
export function sageRoomId(world: SageWorldData, lich: InfomonData | null, snap: SageSnapshot | null): number | undefined {
  const lichRoom = lich?.room?.lichId !== undefined && world.db.has(lich.room.lichId) ? lich.room.lichId : undefined
  return lichRoom ?? (snap?.room.id !== undefined ? roomForNumber(world.byUid, world.db, snap.room.id, snap.room.title)?.id : undefined)
}

/** The character's ranks for a hunting question: Lich's skill list when it
 *  answered, else whatever the Experience window is showing ("Evasion: 152 34% clear"). */
export function huntRanksOf(lich: InfomonData | null, snap: SageSnapshot | null): HuntRanks | null {
  if (lich && lich.skills.length) return { skills: lich.skills.map(s => ({ name: s.name, rank: s.rank })), from: 'lich' }
  if (!snap) return null
  return {
    skills: snap.skills.map(l => /^\s*(.+?):\s*(\d+)\b/.exec(l)).filter((m): m is RegExpExecArray => !!m).map(m => ({ name: m[1].trim(), rank: Number(m[2]) })),
    from: 'exp',
  }
}

/** This copy of Lichborne, in words: its version, what it runs on, who made it. */
export function aboutText(app: SageAppFacts): string {
  return [
    `Lichborne version: ${app.version || 'not known'}, running on ${PLATFORMS[app.platform] ?? app.platform ?? 'an unknown system'}.`,
    `What it is: a game client for DragonRealms and GemStone IV. ${ABOUT_BLURB}`,
    `Created by: ${DEVELOPERS.join(' and ')}.`,
    `Contributors: ${CONTRIBUTORS.join(', ')}.`,
    `Testers: ${TESTERS.join(', ')}.`,
    `Source code and releases: ${REPO_URL}. Discord: ${DISCORD_URL}.`,
    'The same credits are in Help → About Lichborne.',
  ].join('\n')
}

/** Is Lich's own pack (the sheet, the skills) wanted for this question? */
function wantsLichPack(gather: string, intent: SageIntent): boolean {
  return wantsInfomon(gather, intent.client || intent.chat) || (!intent.client && !intent.chat && wantsHuntRanks(gather))
}

/** The subjects a free-chat question names, with what the sorter and the place search already decided. */
export function sageSubjectsOf(gather: string, intent: SageIntent, snap: SageSnapshot | null, knowPacks: KnowledgePack[] = []): SageSubject[] {
  return subjectsAsked(gather, snap, {
    moment: intent.moment, client: intent.client, rules: wantsRules(gather),
    places: !intent.client && wantsWorld(gather), hunting: !intent.client && wantsHuntRanks(gather),
    // A knowledge book that answered says what the question is about.
    also: knowPacks.flatMap(p => p.book.about.filter(s => s !== 'moment')),
  })
}

export const SAGE_SOURCES: SageSourceDef[] = [
  {
    // The state lines: who, where, what condition. Weight 3: a question about
    // the character can't do without them, so on a small context they are the
    // last thing cut.
    id: 'character',
    label: 'Your character right now',
    reads: 'The room, vitals, status, hands, timers, active spells and injuries the game client is showing, and of those only the parts your question is about (all of them when it names no subject). The room\'s description goes only with a question about the place or what is happening. None of it goes with a question about Lichborne itself.',
    personal: true,
    // Never with a question about Lichborne itself. The state lines went with
    // every question, and gemma3:4b answered from them: a highlight request
    // opened with "The player is currently standing in Lava Fields…", and "why
    // didn't my highlight fire" was blamed on the roundtime (2026-12-28). What
    // a how-to can lean on (scripts, contacts, the connection) is in the
    // detail source below.
    gather: ({ snap, character, gather, intent, lich, knowPacks }) => {
      if (!snap || intent.client) return null
      // Only the parts the question is about (sageSubjects.ts); every part
      // when it names no subject. Lich's sheet has the race and gender, so the
      // client's copy is left out when Lich answered.
      const only = stateSectionsFor(sageSubjectsOf(gather, intent, snap, knowPacks))
      return {
        packs: [{ label: `${character} right now (live from the game client)`, text: characterState(snap, { place: wantsRoomDescription(gather, intent), about: !lich, only }), weight: 3 }],
        sources: [{ kind: 'character', label: only ? `Your character right now: ${only.filter(s => s !== 'who').join(', ') || 'who you are'}` : 'Your character right now' }],
      }
    },
  },
  {
    id: 'detail',
    label: 'More about your character',
    reads: 'When the question is about them: the last HEALTH reading, skills, your group, the sky and date, combat and the creatures in it, running scripts, people from your contact list, this play session, what you are wearing, and how you are connected.',
    personal: true,
    gather: ({ snap, gather, lich, character, intent, knowPacks }) => {
      if (!snap || intent.chat) return null
      // Lich's skill list is the whole one; the Experience window's is only
      // what the player has it showing. When Lich answered, its list is the
      // one sent. The same for scripts: Lich's list has the hidden ones too.
      // A contact named in the question is a question about that person,
      // whatever its other words ("when did I last see Saragos").
      // The character's own entry does not count: in the Overview every
      // question about Sekmeht names Sekmeht.
      const own = character.toLowerCase()
      const subjects = sageSubjectsOf(gather, intent, snap, knowPacks)
      const named = snap.people.some(p => { const n = p.split(';')[0].trim(); return n.toLowerCase() !== own && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(gather) })
      const topics = [...detailTopics(gather), ...(named && !detailTopics(gather).includes('people') ? ['people' as const] : [])]
        .filter(t => !(t === 'skills' && lich && lich.skills.length > 0) && !(t === 'scripts' && lich?.scripts))
        // …and only a section about a subject the question named (sageSubjects.ts).
        .filter(t => topicAsked(t, subjects))
        // A question about the client ("how do I open the Injuries Doll") names
        // a subject without asking about the character's. Only what a how-to
        // can lean on stays: scripts, people, the connection.
        .filter(t => !intent.client || t === 'scripts' || t === 'people' || t === 'connection')
      const detail = topics.length ? characterDetail(snap, topics) : ''
      return detail ? {
        packs: [{ label: `More about ${character} (live from the game client)`, text: detail, weight: 3 }],
        sources: [{ kind: 'character', label: `Details: ${topics.join(', ')}` }],
      } : null
    },
  },
  {
    id: 'recent',
    label: 'Recent game text',
    reads: 'When the question is about what is happening: the newest lines of the last 5 minutes of this character\'s session log (or, with session logging off, of your game window and open stream windows). For "what is my character doing", the commands in those lines are listed too: what was sent, whether a Lich script sent it, and how long ago.',
    personal: true,
    gather: ({ snap, intent, gather, character, knowPacks }) => {
      const room = recentBudget(intent)
      if (!snap || room <= 0) return null
      // A question dr-scripts' data answered ("what currency does Shard use")
      // is not about the last few lines of the fight, unless the book itself
      // reads them (the trap on the box).
      if (!intent.moment && knowPacks?.some(p => !p.reading.nothing) && !knowPacks.some(p => p.book.recent)) return null
      // The session log's last few minutes when it was read (a question about
      // the moment, logging on), else what is on screen.
      const src = momentLines(snap)
      const recent = recentText(src.lines, room)
      // "What is X doing": the commands the character sent, stated, ahead of
      // the text they came from. Stated even when there is none.
      const doing = wantsActivity(gather)
        ? [{ label: `What ${character} is doing (worked out by Lichborne from the commands it sent)`, text: activityText(snap), weight: 3 }]
        : []
      if (!recent && !doing.length) return null
      return {
        // The second sentence is for "why am I bleeding": without it a 12B
        // model answered from the state lines ("because of a light wound").
        packs: [...doing, ...(recent ? [{ label: `${src.fromLog ? `The session log, the newest of the last ${minutesWord(snap.history!.minutes)}` : 'Recent game text'}, oldest first (the newest line is last). What happened, who did it and why is in these lines`, text: recent, weight: 2 }] : [])],
        sources: [...(doing.length ? [{ kind: 'character' as const, label: 'Commands sent' }] : []), ...(recent ? [{ kind: 'character' as const, label: src.fromLog ? `Session log, last ${minutesWord(snap.history!.minutes)}` : 'Recent game text' }] : [])],
      }
    },
  },
  {
    // DRInfomon's memory, read a moment ago with one quiet Lich query
    // (sageInfomon.ts, main's lichbridge/infomon.ts).
    id: 'lich',
    label: 'Lich (DRInfomon)',
    reads: 'When the question is about your character and you play through Lich: your character sheet, every skill, known spells, bank balances, who in the room is dead, lying down or sitting, and the scripts running.',
    personal: true,
    // Never for a question about the client or for small talk: Lich would be
    // sent a query for nothing.
    // "What should I hunt next" and "am I too strong for lava drakes" name no
    // skill, and are answered from the character's ranks all the same
    // (sageWorld.ts).
    prefetch: (gather, intent) => wantsLichPack(gather, intent) ? 'lich' : null,
    // Only when the question is its own. Lich is also asked on behalf of a
    // knowledge book (the ranks for "what can I steal", the running scripts
    // for a script setting), and the whole sheet does not belong beside that.
    gather: ({ lich, gather, character, snap, intent }) => lich && wantsLichPack(gather, intent) ? {
      packs: [{
        label: `${character} as Lich has it (DRInfomon, read from Lich's memory just now)`,
        text: infomonPack(lich, gather, {
          // What the client's own lines already say is not said twice.
          clientRoom: !!snap && !!(snap.room.players || snap.room.creatures || snap.room.objects),
          clientBalance: !!snap && /\bbalance \d/.test(snap.combat),
          combatElsewhere: wantsHuntAdvice(gather),
        }),
        weight: 3,
      }],
      sources: [{ kind: 'character', label: 'Lich (DRInfomon)' }],
    } : null,
  },
  {
    // The player's own note on this room (the Graph map's Notes tab), which is
    // filed under Lich's id for the room.
    id: 'roomnote',
    label: 'Your note on this room',
    reads: 'The note you wrote on the map for the room you are in, when Lich says which room that is.',
    personal: true,
    gather: ({ lich }) => {
      const note = lich?.room?.lichId !== undefined ? getRoomNote(`lich:${lich.room.lichId}`).trim() : ''
      return note ? {
        packs: [{ label: 'The player\'s own note on this room (written by the player on the map)', text: note.slice(0, 1200), weight: 1 }],
        sources: [{ kind: 'character', label: 'Your note on this room' }],
      } : null
    },
  },
  {
    // What a trigger can do and the variables a rule can use, from the lists
    // the editors show (sageMaking.ts). The action that fits the question is
    // picked in code and stated, with the command that starts it.
    id: 'making',
    label: 'What a rule can do',
    reads: 'When you ask for a trigger, macro or alias to be made: the list of trigger actions (command, echo, toast, notify, sound, flash, beep, log, webhook, variable) and the $variables a rule can use. They ship with Lichborne.',
    personal: false,
    gather: ({ gather, intent }) => {
      if (intent.chat || intent.self || intent.moment || intent.world) return null
      const pack = makingPack(gather)
      if (!pack) return null
      return {
        packs: [{ label: 'What a Lichborne rule can do (the same lists its editors show)', text: pack.text, weight: 3 }],
        sources: [{ kind: 'help', label: pack.kinds.includes('trigger') ? 'Trigger actions and variables' : 'Rule variables', from: 'Lichborne' }],
        actions: pack.actions,
      }
    },
  },
  {
    // The player's own highlights, triggers, macros, aliases, mutes and
    // substitutes, with what Lichborne can work out about each (sageRules.ts).
    id: 'rules',
    label: 'Your rules',
    reads: 'When the question is about them: your highlights, triggers, macros, aliases, mutes and substitutes, your rule groups, and whether each rule is on, broken, or matching recent game text. A webhook address is never included.',
    personal: true,
    gather: ({ rules, gather, snap }) => {
      if (!rules || !wantsRules(gather)) return null
      const pack = rulesPack(rules, gather, snap?.recent ?? [])
      if (!pack) return null
      return {
        packs: [{ label: 'The player\'s own rules in Lichborne (live, as they are set up right now)', text: pack.text, weight: 3 }],
        sources: [{ kind: 'setup', label: pack.kinds.length ? `Your rules: ${pack.kinds.join(', ')}` : 'Your rule groups' }],
        actions: pack.actions,
      }
    },
  },
  {
    // What dr-scripts' data files KNOW, beyond where things are: which remedy
    // treats a wound, what a recipe takes, what a script setting does
    // (sageKnowledge.ts). Each book looks up what the question names and
    // states it; nothing is handed over whole.
    id: 'knowledge',
    label: 'dr-scripts\' data files',
    reads: 'When the question is about one of them: the town\'s currency and services, what heals a wound and where the herb is sold, a dr-scripts script setting, a crafting recipe, a spell\'s guild and skill, what your Thievery lets you steal, the anatomy charts and constellations your ranks reach, an Immortal\'s altar, or the trap in front of you. Looked up in the files in Lich\'s scripts/data folder on this computer; only the entries the question names are handed over.',
    personal: true,
    prefetch: (gather, intent) => !intent.chat && knowledgeFetch(gather, intent.client).any ? 'know' : null,
    gather: ({ knowPacks, intent }) => {
      const got = knowPacks ?? []
      if (!got.length || intent.chat) return null
      const actions: SageAction[] = []
      for (const g of got) {
        actions.push(...(g.reading.actions ?? []))
        // What the data leaves out (what a spell does) is one click away.
        if (g.reading.wiki) actions.push({ label: `Look up "${short(g.reading.wiki, 28)}" on the wiki`, command: `/wiki ${g.reading.wiki}`, hint: 'Opens the best matching page of the game\'s wiki in your browser.' })
      }
      return {
        packs: got.map(g => ({ label: `${g.book.label} (from dr-scripts' data files on this computer, looked up by Lichborne)`, text: g.reading.text, weight: 3 })),
        sources: got.map(g => ({ kind: 'world' as const, label: g.book.label, from: 'dr-scripts' })),
        actions,
        foundNothing: got.every(g => !!g.reading.nothing),
      }
    },
  },
  {
    // Places and things from the map data, nearest first when the character's
    // room is on the map (sageWorld.ts).
    id: 'world',
    label: 'Map data',
    reads: 'When the question is about a place: Lich\'s map and dr-scripts\' lists of shops, services, hunting grounds, forage, crafting and training rooms, on this computer. For "what should I hunt", your weapon and defence ranks are held against the rank range dr-scripts gives each hunting ground.',
    personal: false,
    prefetch: (gather, intent) => !intent.client && !intent.chat && (wantsWorld(gather) || wantsHuntRanks(gather)) ? 'world' : null,
    gather: ({ world, lich, snap, gather, question, intent, knowPacks }) => {
      if (!world) return null
      // Only for its own questions. The map is also loaded on behalf of a
      // knowledge book (the nearest herb shop), and then a town named in the
      // question ("what currency does Shard use") brought every hunting
      // ground called "Shard …".
      if (intent.client || intent.chat || !(wantsWorld(gather) || wantsHuntRanks(gather))) return null
      // A book that named the rooms itself has answered the place question.
      // Only when it did: "where can I buy healing herbs" from an unhurt
      // character gets no shop from the remedy book, and still needs this.
      if (knowPacks?.some(p => p.book.places && p.reading.rooms && !p.reading.nothing) && !wantsHuntRanks(gather)) return null
      try {
        const at = sageRoomId(world, lich, snap)
        const onLich = snap ? snap.scripts !== null : true
        // The character's ranks, for a question about hunting.
        const hunt: HuntRanks | null = wantsHuntRanks(gather) ? huntRanksOf(lich, snap) : null
        // "my guild leader" is looked up under the character's own guild.
        // `gather` may carry the question before this one: a follow-up that
        // names a place of its own ("and the bank?") is searched by itself,
        // and one that names none ("how do I get there?") keeps the lookup.
        const own = asksOwnGuildLeader(gather)
        const moved = own && !asksOwnGuildLeader(question) && wantsWorld(question) && worldQueries(question).length > 0
        const pack = own && !moved
          ? guildLeaderPack(world.atlas, world.db, lich?.guild || snap?.guild, gather, at, onLich)
          : worldPack(world.atlas, world.db, moved ? question : gather, at, onLich, hunt)
        if (!pack) return null
        return {
          packs: [{ label: 'Places and things in the game world (from the map data on this computer)', text: pack.text, weight: 3 }],
          sources: [{ kind: 'world', label: pack.found.length ? pack.found.slice(0, 3).join(', ') : 'this room' }],
          foundNothing: pack.places.length === 0,
          // Walking is Lich's go2, so there is a button only on a Lich
          // character, and only for a room the data itself named.
          actions: onLich ? pack.places.slice(0, pack.walks).map(p => ({
            label: `Walk to ${short(p.name, 34)}`,
            command: `;go2 ${p.room}`,
            hint: [p.where, `Lich room ${p.room}`].filter(Boolean).join(' · '),
          })) : [],
        }
      } catch {
        return null   // a map that can't be searched is no reason to fail the answer
      }
    },
  },
  {
    // This copy of Lichborne: its version, what it runs on, who made it.
    id: 'app',
    label: 'About Lichborne',
    reads: 'When the question is about Lichborne itself: its version, the system it is running on, and the credits from the About window.',
    personal: false,
    prefetch: (gather, intent) => !intent.chat && APP.test(gather) ? 'app' : null,
    gather: ({ app, gather, intent }) => {
      if (!app || intent.chat || !APP.test(gather)) return null
      return {
        packs: [{
          label: 'About this copy of Lichborne',
          text: aboutText(app),
          weight: 2,
        }],
        sources: [{ kind: 'help', label: 'About Lichborne' }],
      }
    },
  },
  {
    id: 'help',
    label: 'Lichborne\'s guide and commands',
    reads: 'The parts of the User Guide and the slash commands that match the question. They ship with Lichborne.',
    personal: false,
    gather: ({ hits, gather: ctxGather, knowPacks }) => {
      if (!hits.length) return null
      // "What does safe_room do?" says "setting" and is sorted as a question
      // about Lichborne, but dr-scripts' help file named the setting: the
      // guide's pages on Lichborne's own Settings do not belong beside it.
      if (knowPacks?.some(p => p.book.id === 'scripthelp' && p.reading.named)) return null
      const sources: SageSource[] = []
      const seen = new Set<string>()
      for (const h of hits) {
        const isCmd = h.doc.kind === 'command'
        const label = isCmd ? h.doc.title : h.doc.path.replace(/ \(part \d+ of \d+\)$/, '')
        if (seen.has(label)) continue
        seen.add(label)
        sources.push({
          kind: isCmd ? 'command' : 'help',
          label,
          command: isCmd ? `/help ${h.doc.title.replace(/^\//, '')}` : `/guide ${h.doc.title}`,
        })
      }
      // A button only for the best hit, or for one whose own title is in the
      // question: a section that merely rode along ("/compass" for "make the
      // text bigger") is not worth a click.
      const asked = new Set(helpTerms(ctxGather))
      const worth = (h: HelpHit) => h === hits[0] || helpTerms(h.doc.title).some(t => asked.has(t))
      const guide = hits.find(h => h.doc.kind === 'guide' && worth(h))
      const cmd = hits.find(h => h.doc.kind === 'command' && worth(h))
      const actions: SageAction[] = []
      if (guide) actions.push({ label: `Guide: ${short(guide.doc.title, 34)}`, command: `/guide ${guide.doc.title}`, hint: 'Opens this section of the User Guide in your browser.' })
      if (cmd) actions.push({ label: `All ${cmd.doc.title} commands`, command: `/help ${cmd.doc.title.replace(/^\//, '')}`, hint: 'Lists every form of this command in the game window.' })
      return {
        packs: hits.map(h => {
          // A word of the question that is one of this command's options, in
          // the command's own spelling ("regex" is written mode=regex).
          const asks = h.doc.kind === 'command' ? optionsAsked(ctxGather, h.doc.title) : ''
          return {
            label: h.doc.kind === 'command' ? `Lichborne slash command ${h.doc.title}` : `Lichborne guide: ${h.doc.path}`,
            text: asks ? `${h.doc.text}\n${asks}` : h.doc.text,
            weight: 1,
          }
        }),
        sources,
        actions,
      }
    },
  },
]

/** What must be fetched before this question's sources can be gathered. */
export function sagePrefetch(gather: string, intent: SageIntent): { world: boolean; lich: boolean; app: boolean; know: boolean } {
  const out = { world: false, lich: false, app: false, know: false }
  for (const s of SAGE_SOURCES) {
    const need = s.prefetch?.(gather, intent)
    if (need) out[need] = true
  }
  // A knowledge book's joins: the character's ranks from Lich, the nearest
  // shop from the map.
  if (out.know) {
    const more = knowledgeFetch(gather, intent.client)
    if (more.lich) out.lich = true
    if (more.world) out.world = true
  }
  return out
}

export interface SageGathered {
  packs: SagePack[]
  sources: SageSource[]
  actions: SageAction[]
  /** The ids of the sources that had something to say, in order. */
  used: string[]
  /** Of those, the ones that applied and found nothing. */
  empty: string[]
}

/**
 * Run every source for one question. `redact` is applied to the text of
 * personal sources only. A source that throws is left out: one bad source must
 * not cost the player the answer.
 */
export function gatherSources(base: SageSourceCtx, redact: (text: string) => string): SageGathered {
  const out: SageGathered = { packs: [], sources: [], actions: [], used: [], empty: [] }
  // The knowledge books are read once, first: what they answer also says what
  // the question is about, which narrows the state lines sent beside it.
  let knowPacks: KnowledgePack[] = []
  if (base.know && !base.intent.chat) {
    try {
      const { know, snap, lich, world, gather, character, intent } = base
      knowPacks = knowledgePacks({
        know, question: gather, picked: false, character, snap, lich, world,
        at: world ? sageRoomId(world, lich, snap) : lich?.room?.lichId, onLich: snap ? snap.scripts !== null : true,
      }, intent.client)
    } catch { knowPacks = [] }
  }
  const ctx: SageSourceCtx = { ...base, knowPacks }
  for (const s of SAGE_SOURCES) {
    let got: SageSourceOut | null = null
    try { got = s.gather(ctx) } catch { got = null }
    if (!got || got.packs.length === 0) continue
    out.used.push(s.id)
    if (got.foundNothing) out.empty.push(s.id)
    const packs = s.personal ? got.packs.map(p => ({ ...p, text: redact(p.text) })) : got.packs
    // A question about what happened is answered from the game text, so that
    // text is read first. Behind the state lines, a 12B model answered "why
    // am I bleeding" from the state ("because of a wound") in 1 of 2 askings.
    if (s.id === 'recent' && ctx.intent.moment) out.packs.unshift(...packs)
    else out.packs.push(...packs)
    out.sources.push(...got.sources)
    if (got.actions) out.actions.push(...got.actions)
  }
  return out
}

const CHAT = new Set('thanks thank thx hello hey hi yes yeah yep nope okay ok cool nice great good awesome perfect sure sorry bye lol haha wow neat sweet got understood'.split(' '))

/**
 * A button for a question about the game that nothing here could answer: look
 * it up on the game's wiki. Null when the question is about the client, about
 * the moment, or the map data already answered it.
 */
export function wikiAction(question: string, used: string[], live: boolean, empty: string[] = [], snap: SageSnapshot | null = null): SageAction | null {
  // Two cases. The map data was searched and had nothing: that is a direct
  // miss, whatever else rode along (a question naming a backpack also brings
  // the worn-items list). Otherwise only when nothing but the always-sent
  // state and the game text was gathered.
  if (live) return null
  // A question naming someone in the room or on the contact list is about
  // that person ("is Binu okay?"), not something to look up.
  if (snap) {
    const names = [...(snap.room.players.match(/\b[A-Z][a-z']{2,}\b/g) ?? []), ...snap.people.map(p => p.split(';')[0].trim())]
    if (names.some(n => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(question))) return null
  }
  // Lich's sheet and the room note ride along with many questions without
  // answering them ("what does the Famine spell do"), so they don't count.
  if (!empty.includes('world') && used.some(id => !['character', 'recent', 'lich', 'roomnote'].includes(id))) return null
  const words = worldQueries(question)[0]
  // Small talk ("thanks", "ok cool") is not something to look up.
  if (!words || words.split(' ').every(w => CHAT.has(w))) return null
  return { label: `Look up "${short(words, 28)}" on the wiki`, command: `/wiki ${words}`, hint: 'Opens the best matching page of the game\'s wiki in your browser.' }
}

/** What Sage reads, for the player: one line per source. */
export function sageSourceList(): { id: string; label: string; reads: string; personal: boolean }[] {
  return SAGE_SOURCES.map(({ id, label, reads, personal }) => ({ id, label, reads, personal }))
}
