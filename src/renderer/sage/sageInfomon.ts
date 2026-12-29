// Sage's Lich pack — what Lich's DRInfomon holds in memory, in words (v2.0.0, DESIGN §10; pure, harnessed).
//
// Lichborne's own state (sageContext.ts) covers what the game streams: the
// room, vitals, hands, wounds, and the skills the Experience window happens to
// show. Lich's DRInfomon knows more: EVERY skill's ranks, the character sheet
// (circle, age, the eight stats, favors, TDPs, luck, encumbrance), the spells
// and feats the character knows, who in the room is dead, prone or sitting,
// and the bank balances it has seen. main/lichbridge/infomon.ts reads those in
// one quiet exec; this file decides when a question needs them and writes them
// out for the model.
//
// Same rule as the character pack: every section says "none" or "not known
// yet" outright, with how the player gets it, because a small model fills a
// missing line with a guess (Sekmeht's wounds, 2026-12-25).
import type { InfomonData, InfomonSkill } from '../../shared/types'

// A question about the character: its sheet, skills, magic, money, or who is
// in the room.
const WANTS = /\b(do i know|have i learned|can i cast|skills?|ranks?|learn\w*|train\w*|exp(?:erience)?|mind ?lock\w*|mindstates?|tdps?|circle|level|stats?|strength|reflex|agility|charisma|discipline|wisdom|intelligence|stamina|favors?|luck|encumb\w*|burden\w*|age|old|race|guild|gender|mana|spells?|feats?|khri|abilit\w*|magic|cast|rested|rexp|bank\w*|money|coins?|wealth|rich|plat\w*|kronars?|lirums?|dokoras?|afford|group|prone|sitting|dead|corpses?|creatures?|npcs?|who|where|scripts?|lich|running|paused?)\b/i

// "Am I an empath?": a guild's name asked of the character is a question about the sheet.
const AM_I_GUILD = /\b(?:am i|i am|i'm)\b[^?.!]{0,12}?\b(barbarian|bard|cleric|commoner|empath|moon mage|necromancer|paladin|ranger|thief|trader|warrior mage)\b/i

// "my" with no other clue: "what's my evasion" names no keyword and wants Lich.
const MINE = /\bmy\b/i
const CLIENT_HAS = /\bmy (?:hands?|health|vitals?|stamina|spirit|concentration|fatigue|wounds?|injur\w+|scars?|roundtime|stance|bleeding|contacts?|attack|commands?|arm|leg|head|chest|back|neck|eyes?)\b/i

/**
 * Would what Lich holds in memory help answer this? Never for a question about
 * the client (`aboutClient`, from sageIntent): "where is the setting for link
 * safety" and "what does the Spell Monitor show" both hold one of the words
 * above, and each used to send Lich a query for nothing (measured 2026-12-26).
 */
export function wantsInfomon(question: string, aboutClient = false): boolean {
  if (aboutClient) return false
  if (WANTS.test(question) || AM_I_GUILD.test(question)) return true
  // "my health", "my wounds", "my hands": the game client shows those itself.
  return MINE.test(question) && !CLIENT_HAS.test(question)
}

const SKILLS_ALL = /\b(skills?|ranks|learn\w*|train\w*|exp(?:erience)?|mind ?lock\w*|mindstates?|best|highest|lowest|worst|weakest|strongest)\b/i
const GAINS = /\b(gain\w*|earned|session|today|so far|progress)\b/i
const RESTED = /\b(rested|rexp|rest)\b/i
const MAGIC = /\b(spells?|feats?|khri|abilit\w*|magic|cast|know|roars?|forms?|berserks?|meditations?|slivers?|stellar)\b/i
const MONEY = /\b(bank\w*|money|coins?|wealth|rich|plat\w*|kronars?|lirums?|dokoras?|afford|broke|poor)\b/i
const ROOM = /\b(who|here|room|creatures?|npcs?|mobs?|critters?|dead|corpses?|prone|sitting|lying|group|loot|objects?|things?|where|area|town|city|indoors?|outdoors?|inside|outside)\b/i
const SCRIPTS = /\b(scripts?|lich|running|paused?|go2)\b/i
const LUCK = /\bluck\w*\b/i
const MANA = /\b(mana|magic|spells?|cast\w*|attun\w*)\b/i
const BALANCE_ASKED = /\b(balanc\w*|fight\w*|combat)\b/i

/** The parts of the Lich pack beyond the sheet lines, which are always there. */
export type InfomonSection = 'skills' | 'gains' | 'rested' | 'magic' | 'money' | 'room' | 'scripts' | 'luck' | 'mana'

/** What the game client is already telling the model, so Lich's copy is left out. */
export interface InfomonPackOpts {
  /** The client's own room lines (players, creatures, things) are being sent. */
  clientRoom?: boolean
  /** The client's own combat line has the balance. */
  clientBalance?: boolean
  /** The map-data pack is listing the combat ranks (a "what should I hunt"
   *  question), so the skills line here points at it. */
  combatElsewhere?: boolean
  /** Exactly these parts, whatever the question's words (the catalog asks
   *  for them by name). Absent = decided from the question. */
  sections?: InfomonSection[]
}

// lich-5 drinfomon/drvariables.rb, verbatim: which bank holds which currency.
const KRONAR_BANKS = ['Crossings', 'Dirge', 'Ilaya Taipa', 'Leth Deriel']
const LIRUM_BANKS = ["Aesry Surlaenis'a", "Hara'jaal", "Mer'Kresh", "Muspar'i", 'Ratha', 'Riverhaven', "Rossman's Landing", 'Therenborough', 'Throne City']
const DOKORA_BANKS = ['Ain Ghazal', 'Boar Clan', "Chyolvea Tayeu'a", 'Hibarnhvidar', 'Fang Cove', "Raven's Point", 'Shard']
// drvariables.rb DR_BALANCE_VALUES, verbatim: DRStats.balance is an index into it.
const BALANCE = ['completely', 'hopelessly', 'extremely', 'very badly', 'badly', 'somewhat off', 'off', 'slightly off', 'solidly', 'nimbly', 'adeptly', 'incredibly']
// drbanking.rb DENOMINATION_VALUES (CLAUDE.md: verified coin ratios).
const COINS: [string, number][] = [['platinum', 10000], ['gold', 1000], ['silver', 100], ['bronze', 10], ['copper', 1]]
// xp 0-34 → the game's own words for the ends, so "34" isn't left unexplained.
const mind = (n: number) => n >= 34 ? 'mind locked (34 of 34)' : n <= 0 ? 'clear (0 of 34)' : `${n} of 34`

function coins(copper: number): string {
  let left = Math.max(0, Math.floor(copper))
  if (left === 0) return 'nothing'
  const parts: string[] = []
  for (const [name, value] of COINS) {
    const n = Math.floor(left / value)
    if (n > 0) { parts.push(`${n} ${name}`); left %= value }
  }
  return parts.join(', ')
}

function currencyOf(town: string): string {
  if (KRONAR_BANKS.includes(town)) return 'Kronars'
  if (LIRUM_BANKS.includes(town)) return 'Lirums'
  if (DOKORA_BANKS.includes(town)) return 'Dokoras'
  return ''
}

function duration(sec: number): string {
  const m = Math.round(sec / 60)
  if (m <= 0) return 'none'
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}

/** "2 lava drakes, a rock troll" from Lich's one-name-per-creature list. */
function counted(names: string[]): string {
  const tally = new Map<string, number>()
  for (const n of names) tally.set(n, (tally.get(n) ?? 0) + 1)
  return [...tally].map(([n, c]) => c > 1 ? `${c} × ${n}` : n).join(', ')
}

/** The skills a question names ("small edged", "evasion", "tactic" for Tactics). */
export function skillsNamed(skills: InfomonSkill[], question: string): InfomonSkill[] {
  const q = ` ${question.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ')} `
  return skills.filter(s => {
    const name = s.name.toLowerCase()
    return q.includes(` ${name} `) || q.includes(` ${name}s `) || (name.endsWith('s') && name.length > 4 && q.includes(` ${name.slice(0, -1)} `))
  })
}

// Words after "ranks in …" that are not a skill's name.
const NOT_A_SKILL = /^(?:skills?|anything|everything|all|any|each|every|them|it|that|this|these|those|general|total|combat|fighting|melee|ranged|crafting|trade|main|primary|other|guild)$|\b(?:last|session|today|total|hours?|minutes?|days?|weeks?|far|best|highest|lowest|worst|weakest|strongest|current|top|own|next|circles?|circling|levels?|promot\w*|guild|requirements?|order)\b/i

/**
 * A skill the question asks the ranks of, by a name Lich's list doesn't have
 * ("how many ranks of Stealth", when no skill is called Stealth). Null when the
 * question names a tracked skill, a whole skill set ("weapon ranks"), or no
 * skill at all. Measured: given the full list for such a question, a 12B model
 * answered with another skill's number.
 */
export function unknownSkillAsked(skills: InfomonSkill[], question: string): string | null {
  if (skills.length === 0 || skillsNamed(skills, question).length) return null
  const m = /\branks?\b[^?.!]{0,30}?\b(?:of|in|for)\s+([a-z][a-z' -]{1,30}?)(?=\s+(?:do|does|did|have|has|is|are|am|i|right|now|at|so)\b|\s*[?.!,]|\s*$)/i.exec(question)
    ?? /\bmy\s+([a-z][a-z' -]{1,30}?)\s+ranks?\b/i.exec(question)
  const name = m?.[1].trim().replace(/^(?:the|my)\s+/i, '').replace(/\s+skills?$/i, '')
  if (!name || NOT_A_SKILL.test(name)) return null
  const sets = new Set(skills.map(s => (s.skillset || '').toLowerCase()))
  const low = name.toLowerCase()
  if (sets.has(low) || sets.has(low.replace(/s$/, ''))) return null
  return name
}

/** "is Bow (0 ranks)", or "are Bow, Slings and Staves, tied (0 ranks each)". */
function extreme(list: InfomonSkill[], rank: number): string {
  const names = list.filter(s => s.rank === rank).map(s => s.name)
  if (names.length === 1) return `is ${names[0]} (${rank} ranks)`
  return `are ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}, tied (${rank} ranks each)`
}

function skillLine(s: InfomonSkill, gains: boolean): string {
  return `- ${s.name}: ${s.rank} ranks, ${s.percent}% to the next, learning ${mind(s.mindstate)}`
    + (gains && s.gained > 0 ? `, +${s.gained} ranks this session` : '')
}

/**
 * The Lich pack for a question. The character-sheet lines are always there
 * (they are short); skills, magic, money and the room are added when the
 * question is about them.
 */
export function infomonPack(d: InfomonData, question: string, opts: InfomonPackOpts = {}): string {
  const out: string[] = []
  // A part is wanted when it was asked for by name, or (with no names given)
  // when the question's words are about it.
  const want = (s: InfomonSection, re: RegExp) => opts.sections ? opts.sections.includes(s) : re.test(question)

  // ── The sheet ──
  // Each fact under its own name. Written "Human Male Barbarian, circle 150",
  // a 12B model answered "You are in the Barbarian circle" (2026-12-27).
  out.push('Character sheet: ' + [
    `Guild: ${d.guild || 'not known to Lich yet'}`,
    `Circle (the character's level in that guild): ${d.circle ? d.circle : 'not known to Lich yet'}`,
    `Race: ${d.race || 'not known to Lich yet'}`,
    d.gender ? `Gender: ${d.gender}` : '',
    d.age ? `Age: ${d.age}` : '',
  ].filter(Boolean).join('. ') + '.')
  // "Am I an empath?": the yes or no is said here. Given only "Guild:
  // Barbarian", a 12B model answered that it didn't have that information.
  const asked = AM_I_GUILD.exec(question)?.[1]
  if (asked && d.guild) {
    const an = (g: string) => /^[aeiou]/i.test(g) ? `an ${g}` : `a ${g}`
    const name = asked.replace(/\b[a-z]/g, c => c.toUpperCase())
    out.push(d.guild.toLowerCase() === asked.toLowerCase()
      ? `Yes: the character is ${an(d.guild)}.`
      : `No: the character is ${an(d.guild)}, not ${an(name)}.`)
  }
  const stats = Object.entries(d.stats)
  out.push(stats.length
    ? `Stats: ${stats.map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)} ${v}`).join(', ')}.`
    : 'Stats (Strength, Reflex and the rest): not known to Lich yet. It reads them when the player types INFO.')
  // Lich holds 0 for these until it has read INFO, so a 0 beside "stats not
  // known yet" is "not read", not "none": it is left out.
  const read = (n: number | undefined): n is number => n !== undefined && (stats.length > 0 || n > 0)
  const misc = [
    read(d.tdps) ? `TDPs (training points to spend): ${d.tdps}` : '',
    read(d.favors) ? `Favors: ${d.favors}` : '',
    d.encumbrance ? `Encumbrance when INFO was last read: ${d.encumbrance}` : '',
    // Luck and the mana type only when asked about: they answer nothing else.
    want('luck', LUCK) ? (d.luck !== undefined && stats.length ? `Luck: ${d.luck} on a scale of -3 to 3` : 'Luck: not known to Lich yet (it reads it when the player types INFO)') : '',
    want('mana', MANA) ? (d.nativeMana ? `Native mana type: ${d.nativeMana}` : d.guild ? 'Native mana type: none (this guild uses no mana)' : '') : '',
    // The client's combat line has the balance live; Lich's is sent only when
    // the client has none and the question is about a fight.
    !opts.clientBalance && BALANCE_ASKED.test(question) && d.balance !== undefined && BALANCE[d.balance] ? `Balance: ${BALANCE[d.balance]} (${d.balance} of 11)` : '',
  ].filter(Boolean)
  if (misc.length) out.push(misc.join('. ') + '.')

  // ── Skills ──
  const gains = want('gains', GAINS)
  const allSkills = want('skills', SKILLS_ALL)
  const named = skillsNamed(d.skills, question)
  const unknown = unknownSkillAsked(d.skills, question)
  // Asked for by name and skills are not among the names: nothing is said of them.
  const skillsAsked = !opts.sections || allSkills || gains
  if (!skillsAsked) {
    // (the catalog asked for other parts)
  } else if (d.skills.length === 0) {
    out.push('Skills: Lich has none on record yet. It reads them when the player types EXP ALL.')
  } else if (unknown) {
    // Names only, no numbers: there is no number for the skill asked about,
    // and one from a neighbour in a list is what a small model reaches for.
    out.push(`Skills: Lich's list for this character has no skill called "${unknown}", so its ranks are not on record (it may be spelled another way, or not be a skill).`,
      `The ${d.skills.length} skills Lich does track: ${d.skills.map(s => s.name).join(', ')}.`)
  } else if (named.length) {
    out.push(`Skills asked about (Lich tracks ${d.skills.length} in all):`, ...named.map(s => skillLine(s, true)))
  } else if (opts.sections && gains && !allSkills) {
    // Asked for by name, on its own: the gains and nothing else.
    const up = d.skills.filter(s => s.gained > 0).sort((a, b) => b.gained - a.gained)
    out.push(up.length ? `Ranks gained this session, as Lich has tracked them: ${up.map(s => `${s.name} +${s.gained} (now ${s.rank})`).join(', ')}.` : 'Ranks gained this session, as Lich has tracked them: none yet.')
  } else if (allSkills || gains) {
    const sets = new Map<string, InfomonSkill[]>()
    for (const s of d.skills) sets.set(s.skillset || 'Other', [...(sets.get(s.skillset || 'Other') ?? []), s])
    out.push('Every skill Lich tracks (ranks, percent to the next rank, learning pool from 0 = clear to 34 = mind locked):')
    for (const [set, list] of sets) {
      out.push(`${set}: ${list.map(s => `${s.name} ${s.rank} (${s.percent}%, ${s.mindstate}/34${gains && s.gained > 0 ? `, +${s.gained}` : ''})`).join('; ')}`)
    }
    // The comparisons are made HERE. Handed 27 skills in a list, a 12B model
    // named one of two mind-locked skills and called a 1,102-rank skill the
    // lowest weapon when another had 412 (measured 2026-12-26, realask.ts).
    const locked = d.skills.filter(s => s.mindstate >= 34)
    const idle = d.skills.filter(s => s.mindstate <= 0)
    out.push(`Mind locked right now (34 of 34): ${locked.length ? locked.map(s => s.name).join(', ') : 'none'}.`)
    out.push(`Not learning at all right now (0 of 34): ${idle.length ? idle.map(s => s.name).join(', ') : 'none'}.`)
    for (const [set, list] of sets) {
      if (list.length < 2) continue
      const low = Math.min(...list.map(s => s.rank))
      const high = Math.max(...list.map(s => s.rank))
      // A tie is said as a tie: with three skills at 0, naming one of them
      // as "the lowest" states something the data doesn't.
      if (low === high) { out.push(`${set}: all ${list.length} skills have ${low} ranks.`); continue }
      out.push(`${set}: the lowest ${extreme(list, low)}, the highest ${extreme(list, high)}.`)
    }
    if (gains) {
      const up = d.skills.filter(s => s.gained > 0).sort((a, b) => b.gained - a.gained)
      out.push(up.length ? `Ranks gained this session: ${up.map(s => `${s.name} +${s.gained}`).join(', ')}.` : 'Ranks gained this session: none yet.')
    }
  } else if (opts.combatElsewhere) {
    out.push(`Skills: Lich tracks ${d.skills.length} of them. The weapon and defence ranks are in the hunting list.`)
  } else {
    out.push(`Skills: Lich tracks ${d.skills.length} of them (not listed here: the question names none).`)
  }
  const mods = Object.entries(d.expModifiers)
  if (mods.length && (named.length || allSkills)) {
    out.push(`Skill ranks changed by active effects right now: ${mods.map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ')}.`)
  }
  if (want('rested', RESTED) || allSkills) {
    out.push(d.restedStoredSec !== undefined || d.restedUsableSec !== undefined
      ? `Rested experience: ${duration(d.restedStoredSec ?? 0)} stored, ${duration(d.restedUsableSec ?? 0)} usable this cycle, the cycle refreshes in ${duration(d.restedRefreshSec ?? 0)}.`
      : 'Rested experience: not known yet.')
  }

  // ── Magic ──
  if (want('magic', MAGIC)) {
    out.push(d.knownSpells.length
      ? `Spells and abilities the character knows (${d.knownSpells.length}): ${d.knownSpells.join(', ')}.`
      : 'Spells and abilities the character knows: Lich has none on record. It reads them when the player types SPELLS (or the guild\'s own ability list).')
    if (d.knownFeats.length) out.push(`Feats and masteries known: ${d.knownFeats.join(', ')}.`)
    if (d.guild === 'Moon Mage') {
      out.push(`Moon Mage: slivers are ${d.slivers ? 'up' : 'not up'}${d.stellarPercent ? `; Stellar Collector at ${d.stellarPercent}%` : ''}.`)
    }
  }

  // ── Money in the bank ──
  if (want('money', MONEY)) {
    const banks = Object.entries(d.banks).filter(([, c]) => c > 0)
    if (banks.length) {
      out.push('Bank balances as Lich last saw them (each is from the character\'s last visit to that bank; coins being carried are NOT counted):')
      for (const [town, copper] of banks) out.push(`- ${town}: ${coins(copper)}${currencyOf(town) ? ` ${currencyOf(town)}` : ''}`)
    } else {
      out.push('Bank balances: Lich has none on record. It notes a balance when the character visits a bank and checks it. Coins being carried are shown by the game\'s WEALTH command.')
    }
  }

  // ── The room, as Lich has it ──
  if (d.room && want('room', ROOM)) {
    const r = d.room
    const place = [r.location ? `the map calls this area ${r.location}` : '', r.outside === true ? 'outdoors' : r.outside === false ? 'indoors' : ''].filter(Boolean).join(', ')
    if (place || r.lichId !== undefined) out.push(`Where the character is: ${place || 'area not named on the map'}${r.lichId !== undefined ? ` (Lich room ${r.lichId})` : '. Lich has not matched this room to its map'}.`)
    // The map's tags on the room are not sent: outside travel they are out of
    // date (Sekmeht), and a model reads "hunting" on a room as a fact.
    if (opts.clientRoom) {
      // The client's own lines already list who and what is here. Lich adds
      // what those lines don't say outright.
      out.push(`From Lich, about this room: dead creatures: ${r.deadNpcs.length ? counted(r.deadNpcs) : 'none'}. Players lying down: ${r.pcsProne.length ? r.pcsProne.join(', ') : 'none'}. Players sitting: ${r.pcsSitting.length ? r.pcsSitting.join(', ') : 'none'}.`)
    } else {
      out.push(`Room, as Lich has it: living creatures: ${r.npcs.length ? counted(r.npcs) : 'none'}. Dead creatures: ${r.deadNpcs.length ? counted(r.deadNpcs) : 'none'}.`)
      out.push(`Other players here: ${r.pcs.length ? r.pcs.join(', ') : 'none'}${r.pcsProne.length ? `. Lying down: ${r.pcsProne.join(', ')}` : ''}${r.pcsSitting.length ? `. Sitting: ${r.pcsSitting.join(', ')}` : ''}.`)
      if (r.objects.length) out.push(`Things in the room: ${r.objects.slice(0, 30).join(', ')}.`)
    }
    out.push(`Members of the character's group who are here: ${r.groupMembers.length ? r.groupMembers.join(', ') : 'none'}.`)
  }

  // ── Scripts, hidden ones included ──
  if (d.scripts && want('scripts', SCRIPTS)) {
    // Written the way they are typed, semicolon first, so the model copies it.
    out.push(d.scripts.length
      ? `Lich scripts running now${d.lichVersion ? ` (Lich ${d.lichVersion})` : ''}: ${d.scripts.map(s => `;${s.name}${s.args ? ` (started with: ${s.args})` : ''}${s.paused ? ' [paused]' : ''}${s.hidden ? ' [runs hidden]' : ''}`).join(', ')}. A Lich script's command always starts with a semicolon; \`;kill\`, \`;pause\` or \`;unpause\` and a script's name stops, holds or resumes it.`
      : `Lich scripts running now${d.lichVersion ? ` (Lich ${d.lichVersion})` : ''}: none.`)
  }
  return out.join('\n')
}
