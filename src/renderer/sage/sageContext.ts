// Sage's character pack — the character's state right now, as reference text (v2.0.0, DESIGN §10; pure, harnessed).
//
// Built ONLY when a question is asked (GameWindow hands over a snapshot through
// the SageHost): nothing is gathered, parsed or kept while Sage is idle. The
// pack is plain labelled lines a small model reads easily, and every line comes
// from state the client already shows somewhere (the vitals bar, the Room
// window, the Spell Monitor, the Injuries panel), so Sage can't know anything
// the player can't see.
//
// Two parts:
//   - the STATE lines, always sent (a few hundred characters);
//   - DETAIL sections, each sent only when the question is about that subject
//     (detailTopics): every wound and scar, every skill, the group, the sky,
//     combat, scripts, people you know;
//   - the RECENT game text, sent only when the question is about what is
//     happening (sageIntent.recentBudget), because a screen of combat text is
//     noise for "how do I make a highlight" and for "what am I holding".
//
// What a question is about is decided once, in sageIntent.ts; this file only
// writes the text.
//
// EVERY FACT IS STATED, INCLUDING "NONE" (Sekmeht, 2026-12-25). The first cut
// left a line out when there was nothing to say; asked "what wounds do I
// have?" with no wounds, the model had no line to read and answered from the
// Injuries Doll's description in the guide ("you do have wounds, check the
// doll"). A small model treats a missing line as unknown and fills it in, so
// "Injuries: none" must be written down.

export interface SageSnapshot {
  character: string
  gameName: string
  guild?: string | null
  connected: boolean
  room: {
    /** The game's own room number, when the game has sent one. */
    id?: number
    title: string
    desc: string
    exits: string[]
    players: string
    creatures: string
    objects: string
  }
  /** Vital name → percent (DragonRealms) or current/max (GemStone IV). */
  vitals: Record<string, { current: number; max: number }>
  /** True when vitals are real values with a maximum (GemStone IV). */
  vitalValues: boolean
  /** Indicator name → on (standing, kneeling, bleeding, hidden, …). */
  indicators: Record<string, boolean>
  stance: string
  rightHand: string
  leftHand: string
  preparedSpell: string
  roundtimeSeconds: number
  /** Seconds of cast time and aim left (0 = none running). */
  castSeconds: number
  aimSeconds: number
  /** Commands the game refused for roundtime that Lichborne is holding to send again (F147). */
  held: string[]
  /** The town or area as Lichborne reads it from the room ('' = not known). It
   *  needs no Lich, so a direct connection has it too. */
  town: string
  /** How this character is connected, in words (Lich, direct or attached; the
   *  game instance; the stream; other characters open). */
  connection: string
  /** Every character of the player's that is open in Lichborne, this one
   *  included, already worded (loggedInLine). */
  loggedIn?: string
  /** Active spells and effects, each already worded ("Shadows (12m)"). */
  activeSpells: string[]
  /** The one that will run out first, worded the same way ('' = none is timed).
   *  Worked out by Lichborne: a model asked to compare the times picked wrong. */
  spellEndingFirst: string
  /** Every body part that is wounded or scarred, as the game's own injury
   *  window has it. EMPTY = no wounds and no scars. */
  injuryParts: { part: string; wound: string; scar: string; bleeding: boolean }[]
  /** The last HEALTH / LOOK reading, in words, or null when none this session. */
  health: { minutesAgo: number; lines: string[] } | null
  /** Every skill line as the Experience panel has it ("Evasion: 152 34% clear"). */
  skills: string[]
  /** Group members with their state, or [] when not in a group / unknown. */
  group: string[]
  /** Weather, date, time of day and moons, as last seen ('' = not known). */
  sky: string
  /** Combat position, balance and range in words ('' = not in a fight). */
  combat: string
  /** Lich scripts running now (null = not connected through Lich). */
  scripts: string[] | null
  /** False while Lichborne hasn't been told the list yet (it is read only
   *  while a Lich Scripts panel is open, or pushed by Lich 5.24 and later):
   *  an empty list then means "not read", not "none". Absent = known. */
  scriptsKnown?: boolean
  /** What the player's contact list says about people here or named in the question. */
  people: string[]
  /** Circle, race and gender when known ('' = not known). */
  about: string
  /** This play session in words: how long, ranks gained, deaths, rooms ('' = nothing yet). */
  session: string
  /** What the game's inventory window lists (worn items), or null when the
   *  game hasn't sent it. */
  worn: string[] | null
  /** The newest game lines, oldest first, side streams tagged like "[thoughts] …". */
  recent: string[]
  /** When each of those lines arrived (epoch ms), in step with `recent`.
   *  Absent = not known (how long ago a command went is then left unsaid). */
  recentAt?: number[]
  /** The session log's newest lines for a question about what is happening
   *  (Sekmeht, 2026-12-28: "what am I doing right now could look at the last
   *  5 minutes of logs but with an emphasis on the most recent activities").
   *  Tagged like `recent`, each with the time it was logged. Absent = the log
   *  was not read (not asked for, logging off, or unreadable): the screen's
   *  lines are used instead. */
  history?: { lines: string[]; at: number[]; minutes: number }
}

/** How far back Sage reads the session log for a question about the moment. */
export const SAGE_LOG_MINUTES = 5
/** The most log lines read for it. Measured on real logs (2026-12-28): a busy
 *  five minutes holds 1,000 to 1,650 lines, about half of them bare prompts.
 *  A first cap of 600 reached back about two minutes while saying five. */
export const SAGE_LOG_ROWS = 2500
/** "5 minutes", "1 minute". */
export const minutesWord = (n: number) => `${n} minute${n === 1 ? '' : 's'}`

/** The lines a question about the moment is answered from: the session log's
 *  last few minutes when it was read, else what is on screen. */
export function momentLines(s: SageSnapshot): { lines: string[]; at: number[] | undefined; fromLog: boolean } {
  return s.history && s.history.lines.length ? { lines: s.history.lines, at: s.history.at, fromLog: true } : { lines: s.recent, at: s.recentAt, fromLog: false }
}

const POSTURES = ['standing', 'kneeling', 'sitting', 'prone']
// Indicators worth a word, in the order a player would say them.
const CONDITIONS = ['dead', 'stunned', 'unconscious', 'bleeding', 'poisoned', 'diseased', 'webbed', 'hidden', 'invisible', 'joined']

function list(items: string[], max: number): string {
  const kept = items.filter(Boolean)
  if (kept.length <= max) return kept.join(', ')
  return `${kept.slice(0, max).join(', ')}, and ${kept.length - max} more`
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…'
}

/** The parts the state lines are made of. */
export type StateSection = 'who' | 'room' | 'vitals' | 'status' | 'hands' | 'timers' | 'spells' | 'injuries'

/** One entry of the active-spells list ("Bear (4m)"), read back into its parts. */
function spellTime(entry: string): { name: string; words: string; minutes: number | null } {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(entry)
  if (!m) return { name: entry.trim(), words: '', minutes: null }
  const name = m[1].trim(), label = m[2].trim()
  const mins = /^(\d+)m$/.exec(label)
  if (mins) return { name, words: `${mins[1]} minute${mins[1] === '1' ? '' : 's'}`, minutes: Number(mins[1]) }
  if (label === '<1m') return { name, words: 'under 1 minute', minutes: 0.5 }
  if (label === '∞') return { name, words: 'does not run out', minutes: null }
  if (label === 'fading') return { name, words: 'fading now', minutes: 0 }
  if (label === 'expired') return { name, words: 'its time is up', minutes: 0 }
  return { name, words: label, minutes: null }
}

/**
 * The active spells and effects, with each time written out and both ends of
 * the list said outright. Written "Bear (4m), Tenacity (9m)… The first to run
 * out will be Bear (4m)", gemma3:4b answered "is anything about to wear off"
 * with Tenacity in 4 askings of 8; with the minutes in words it was right 8 of
 * 8 but then named the wrong effect for "which lasts longest" 8 times of 8,
 * until that was stated as well (tmp-sage/spellword.ts, 2026-12-28: 48 of 48).
 */
export function spellsLine(s: SageSnapshot): string {
  if (!s.activeSpells.length) return 'Active spells and effects: none'
  const all = s.activeSpells.map(spellTime)
  const shown = all.map(e => e.words ? `${e.name} (${e.words})` : e.name)
  let line = `Active spells and effects, with the time each has left: ${list(shown, 20)}.`
  if (all.length < 2) return line
  if (s.spellEndingFirst) {
    const f = spellTime(s.spellEndingFirst)
    line += ` The first to run out will be ${f.name}${f.minutes !== null && f.minutes > 0 ? `, in ${f.words}` : f.words ? ` (${f.words})` : ''}.`
  }
  const timed = all.filter(e => e.minutes !== null && e.minutes > 0)
  const most = timed.reduce<typeof timed[number] | null>((a, b) => !a || b.minutes! > a.minutes! ? b : a, null)
  const tied = most ? timed.filter(e => e.minutes === most.minutes) : []
  if (most && timed.length > 1 && tied.length < timed.length) {
    line += tied.length === 1
      ? ` The one with the most time left is ${most.name}, with ${most.words}.`
      : ` The ones with the most time left are ${tied.map(e => e.name).join(' and ')}, with ${most.words} each.`
  }
  return line
}

/** What the state lines leave out for a question that has no use for it. */
export interface StateOpts {
  /** The room's description: only for a question about the place or the moment. */
  place?: boolean
  /** Race and gender: left out when Lich's sheet is being sent too. */
  about?: boolean
  /** Only these parts (the catalog asks for one at a time). Absent = all of them. */
  only?: StateSection[]
}

/** The state lines: who, where, what condition. Short by construction. */
export function characterState(s: SageSnapshot, opts: StateOpts = {}): string {
  const place = opts.place !== false
  const about = opts.about !== false
  // Each line is filed under its part, in the order written; `only` picks parts.
  const parts: [StateSection, string][] = []
  let section: StateSection = 'who'
  const out = { push: (...lines: string[]) => { for (const l of lines) parts.push([section, l]) } }
  out.push(`Character: ${s.character}${s.guild ? `, ${s.guild}` : ''}, playing ${s.gameName}.${s.connected ? '' : ' NOT CONNECTED right now: everything below is from before the connection dropped.'}`)

  section = 'room'
  if (s.room.title) out.push(`Room: ${clip(s.room.title, 120)}${s.town ? ` (in or near ${s.town})` : ''}`)
  if (place && s.room.desc) out.push(`Room description: ${clip(s.room.desc, 600)}`)
  if (s.room.title || s.room.exits.length) out.push(`Exits: ${s.room.exits.length ? s.room.exits.join(', ') : 'none shown'}`)
  if (s.room.players) out.push(`Other players here: ${clip(s.room.players, 300)}`)
  if (s.room.creatures) out.push(`Creatures here: ${clip(s.room.creatures, 300)}`)
  if (s.room.objects) out.push(`Things here: ${clip(s.room.objects, 300)}`)

  section = 'vitals'
  const vit = Object.entries(s.vitals)
    .filter(([, v]) => Number.isFinite(v.current))
    .map(([name, v]) => s.vitalValues && v.max > 0 ? `${name} ${v.current}/${v.max}` : `${name} ${Math.round(v.current)}%`)
  if (vit.length) out.push(`Vitals: ${vit.join(', ')}`)

  section = 'status'
  const posture = POSTURES.find(p => s.indicators[p])
  const cond = CONDITIONS.filter(c => s.indicators[c])
  const status = [posture, ...cond].filter(Boolean) as string[]
  if (status.length) out.push(`Status: ${status.join(', ')}`)
  if (s.stance) out.push(`Combat stance: ${clip(s.stance, 60)}`)

  section = 'hands'
  out.push(`Right hand: ${s.rightHand || 'empty'}. Left hand: ${s.leftHand || 'empty'}.`)
  section = 'timers'
  // Stated either way, like the injuries: "why hasn't my command gone" needs it.
  out.push(s.roundtimeSeconds > 0 ? `Roundtime: ${s.roundtimeSeconds} seconds left (cannot act until it ends).` : 'Roundtime: none.')
  if (s.castSeconds > 0) out.push(`Cast time: ${s.castSeconds} seconds until the prepared spell is ready.`)
  if (s.aimSeconds > 0) out.push(`Aim: ${s.aimSeconds} seconds until the shot is fully aimed.`)
  // Said as what happened to the command. Listed as "commands Lichborne is
  // holding", gemma3:4b answered "why hasn't my attack gone through" from the
  // combat lines (3 of 4 askings, 2026-12-28).
  if (s.held.length) out.push(`Not gone through yet: ${list(s.held.map(h => `"${clip(h, 60)}"`), 8)}. The reason is the roundtime: the game refused ${s.held.length === 1 ? 'it' : 'them'} with "...wait", so Lichborne is holding ${s.held.length === 1 ? 'it' : 'them'} and will send ${s.held.length === 1 ? 'it' : 'them'} again when the roundtime ends.`)
  section = 'spells'
  if (s.preparedSpell && !/^none$/i.test(s.preparedSpell)) out.push(`Prepared spell: ${clip(s.preparedSpell, 60)}`)
  out.push(spellsLine(s))
  section = 'injuries'
  // Stated either way: a missing line reads as "unknown" to the model.
  if (s.injuryParts.length === 0) {
    out.push('Injuries: none. No body part is wounded or scarred (this is the game\'s own injury window, the same data the Injuries panel and Injuries Doll show).')
  } else {
    const wounds = s.injuryParts.filter(p => p.wound)
    const scars = s.injuryParts.filter(p => !p.wound && p.scar)
    out.push(`Injuries: ${wounds.length ? wounds.map(p => `${p.part} (${p.wound} wound${p.bleeding ? ', bleeding' : ''})`).join(', ') : 'no open wounds'}`
      + (scars.length ? `. Scars: ${scars.map(p => `${p.part} (${p.scar})`).join(', ')}` : '. Scars: none') + '.')
  }
  section = 'who'
  if (about && s.about) out.push(`About: ${s.about}`)
  return parts.filter(([sec]) => !opts.only || opts.only.includes(sec)).map(([, l]) => l).join('\n')
}

/** The subjects a question can ask for more detail on. */
/**
 * Which of the player's characters are logged in, said whole. Sekmeht,
 * 2026-12-28: asked as Agan "Which of my characters are logged in?", Sage
 * answered "Sekmeht is currently logged in." The data listed only the OTHER
 * characters ("other characters open in Lichborne: Sekmeht (connected)"), so
 * the one asking was nowhere in it and gemma3:4b named who it was given.
 */
export function loggedInLine(self: { name: string; connected: boolean }, others: { name: string; connected: boolean }[]): string {
  const list = (names: string[]) => names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  const all = [{ ...self, self: true }, ...others.map(o => ({ ...o, self: false }))]
  const on = all.filter(c => c.connected).map(c => c.self ? `${c.name} (this character)` : c.name)
  const off = all.filter(c => !c.connected).map(c => c.self ? `${c.name} (this character)` : c.name)
  const out: string[] = []
  if (on.length === 1 && off.length === 0) out.push(`${on[0]} is the only character logged in through Lichborne right now.`)
  else if (on.length) out.push(`Characters logged in through Lichborne right now (${on.length}): ${list(on)}.`)
  else out.push('No character is logged in through Lichborne right now.')
  if (off.length) out.push(`Open in Lichborne but not connected: ${list(off)}.`)
  return out.join(' ')
}

export type SageTopic = 'injuries' | 'skills' | 'group' | 'sky' | 'combat' | 'scripts' | 'people' | 'session' | 'gear' | 'connection'

const TOPICS: [SageTopic, RegExp][] = [
  ['injuries', /\b(wound(?:ed|s)?|injur\w*|hurt|bleed\w*|scar(?:s|red)?|heal\w*|health|poison\w*|disease\w*|infect\w*|lodged|tend|bandage\w*|empath)\b/i],
  ['skills',   /\b(skills?|exp(?:erience)?|ranks?|learn\w*|train\w*|mind ?lock\w*|mindstates?|tdps?|circle)\b/i],
  // Not a GUILD leader: "Where is my guild leader?" brought the group list, and
  // gemma3:4b answered with the group's leader ("Your guild leader, Qij").
  ['group',    /\b(group|party|(?<!\bguild[ -])leader|follow\w*|join\w*)\b/i],
  ['sky',      /\b(weather|rain\w*|snow\w*|sky|moons?|katamba|xibar|yavash|sun(?:rise|set)?|time|date|day|night|season|month|year)\b/i],
  ['combat',   /\b(fight\w*|combat|balance|position|range|melee|engag\w*|attack\w*|target\w*|stance|dodge|parry|fac(?:e|ing)|flank\w*|behind me|advanc\w*|closing|how (?:far|close)|assess\w*)\b/i],
  ['scripts',  /\b(scripts?|lich|running|paused?)\b/i],
  ['people',   /\b(who|contacts?|friend\w*|know|met|seen)\b/i],
  ['session',  /\b(session|today|so far|how long|play(?:ed|ing)|logged|deaths?|died|gain\w*|earned|progress)\b/i],
  ['gear',     /\b(wear\w*|worn|inventory|carry\w*|armou?r|gear|equip\w*|cloth\w*|backpacks?|containers?|weapons?|shield)\b/i],
  ['connection', /\b(lich|direct(?:ly)?|connect\w*|attach\w*|streams?|instance|prime|platinum|logged in|online|other characters?|alts?|multibox\w*)\b/i],
]

/** Which detail sections a question should carry. */
export function detailTopics(question: string): SageTopic[] {
  return TOPICS.filter(([, re]) => re.test(question)).map(([t]) => t)
}

/**
 * The detail sections for the topics asked about, each headed and each saying
 * "none" outright when there is nothing. '' when no topic applies.
 */
export function characterDetail(s: SageSnapshot, topics: SageTopic[]): string {
  const out: string[] = []
  const has = (t: SageTopic) => topics.includes(t)
  if (has('injuries')) {
    if (s.health) {
      out.push(`Last HEALTH reading (${s.health.minutesAgo <= 0 ? 'just now' : `${s.health.minutesAgo} min ago`}; the injury lines above are newer and win where they differ):`)
      out.push(...(s.health.lines.length ? s.health.lines.map(l => `- ${l}`) : ['- nothing wrong was listed']))
    } else {
      out.push('Last HEALTH reading: none this session (the player can type HEALTH for bleeding rates and inside wounds).')
    }
  }
  if (has('skills')) {
    out.push(s.skills.length ? `Skills (name: ranks, percent to next rank, how full the learning pool is):\n${s.skills.slice(0, 90).map(l => `- ${clip(l, 90)}`).join('\n')}`
      : 'Skills: not known yet (the game sends them when the player types EXP).')
  }
  if (has('group')) out.push(`Group: ${s.group.length ? s.group.join('; ') : 'not in a group, or not known (the player can type GROUP)'}`)
  if (has('sky')) out.push(`Sky, date and time: ${s.sky || 'not known yet'}`)
  if (has('combat')) out.push(`Combat: ${s.combat || 'no fight is under way that Lichborne has seen'}`)
  // Written the way they are typed, semicolon first, so the model copies it.
  if (has('scripts')) out.push(`Lich scripts running: ${s.scripts === null ? 'not connected through Lich' : s.scriptsKnown === false ? 'Lichborne has not read the list yet (it reads it while a Lich Scripts panel is open). The player can type \`;list\` to see them; \`;kill\`, \`;pause\` or \`;unpause\` and a script\'s name stops, holds or resumes it' : s.scripts.length ? `${s.scripts.map(n => `;${n}`).join(', ')}. A Lich script's command always starts with a semicolon; \`;kill\`, \`;pause\` or \`;unpause\` and a script's name stops, holds or resumes it.` : 'none'}`)
  if (has('session')) out.push(`This play session: ${s.session || 'nothing recorded yet'}`)
  if (has('gear')) {
    out.push(s.worn === null ? 'Worn items: not known yet (the game sends the list when the player types INVENTORY).'
      : s.worn.length ? `Worn items: all ${Math.min(s.worn.length, 80)} of them, from the game's inventory window. Bags and pouches are worn items too; what is inside them is not listed:\n${s.worn.slice(0, 80).map(l => `- ${clip(l, 120)}`).join('\n')}`
      : 'Worn items: the game\'s inventory window lists nothing.')
  }
  if (has('connection')) out.push(`Connection: ${s.connection || 'not known'}`)
  if (has('people')) out.push(`From the player's contact list: ${s.people.length ? '\n' + s.people.map(l => `- ${clip(l, 240)}`).join('\n') : 'nobody here or named in the question is in it'}`)
  return out.join('\n')
}

// ── What the character has been doing ────────────────────────────────────────
// Sekmeht, 2026-12-27: asked "what is Sekmeht doing" while a script opened
// boxes, Sage answered "Sekmeht is sitting." The question had no word the
// sorter knew, so the status line led and only a few game lines followed, and
// a 4B model read the posture off the top. What a character is DOING is the
// commands it sends, so those are picked out here and stated, with who sent
// them and how long ago, and the pack goes in front of everything else.

/** One command the character sent, as the game window echoed it. */
export interface SentCommand {
  text: string
  /** The Lich script that sent it ('' = typed, or sent by a macro or trigger). */
  script: string
  /** When it was echoed (epoch ms), when known. */
  at?: number
  /** Its line in the recent game text. */
  index: number
}

// Lich echoes a script's command as "[pick]>stow my diamond". A side stream's
// tag has a space after the bracket ("[thoughts] …"), so the two can't mix.
const SCRIPT_ECHO = /^\[([\w.-]{1,40})\]>\s*(\S.*)$/
// Lichborne writes a typed command onto the prompt it answers: "s>stand", ">look".
const TYPED_ECHO = /^[A-Za-z!]{0,8}>\s*(\S.*)$/
/** A prompt with nothing typed on it ("s>", "sR>"): it says nothing. */
const BARE_PROMPT = /^[A-Za-z!]{0,8}>$/

/** The commands in the recent game lines, oldest first. */
export function sentCommands(recent: string[], at?: number[], exact = false): SentCommand[] {
  const out: SentCommand[] = []
  recent.forEach((raw, i) => {
    const line = raw.trim()
    const script = SCRIPT_ECHO.exec(line)
    const typed = script ? null : TYPED_ECHO.exec(line)
    if (!script && !typed) return
    const text = clip(script ? script[2] : typed![1], 80)
    // A script's echo is its own line, stamped when it went. A typed command
    // is written onto the prompt before it, which may be minutes old, so its
    // time is the game's next line (the reply); with none yet, it is unsaid.
    // (In the session log a typed command is a line of its own: `exact`.)
    const when = script || exact ? at?.[i] : i + 1 < recent.length ? at?.[i + 1] : undefined
    out.push({ text, script: script ? script[1] : '', index: i, ...(Number.isFinite(when) ? { at: when } : {}) })
  })
  return out
}

/**
 * Does the question ask what a character is doing, up to, or busy with?
 * "How is everyone doing?" asks how they ARE, and "what should I be doing"
 * asks for advice: neither is this.
 */
export function wantsActivity(question: string): boolean {
  const q = question.toLowerCase()
  if (/\bhow\b.{0,24}\bdoing\b/.test(q) || /\b(?:should|could|can|supposed to)\b.{0,24}\b(?:doing|do)\b/.test(q)) return false
  return /\bwhat\b.{0,40}\b(?:doing|up to|working on|busy (?:with|doing)|occupied with)\b/.test(q)
    || /\b(?:is|are|am)\b.{0,24}\b(?:busy|idle|afk|active|doing (?:anything|something|nothing))\b/.test(q)
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 5) return 'just now'
  if (s < 90) return `${s} seconds ago`
  const m = Math.round(s / 60)
  return m < 90 ? `${m} minutes ago` : `${Math.round(m / 60)} hours ago`
}

/**
 * What the character is doing, as statements a small model can repeat: busy
 * or idle (decided here), the command it is on now and what the game answered,
 * the ones before it, who sent them, and the scripts running. Every case is
 * said outright, "no command sent" included.
 *
 * Measured on a 4B local model (gemma3:4b, 2026-12-27): handed only the list
 * of commands it still opened with the posture and made up which hand held
 * the chest. With the busy line, the current command and the game's reply
 * written out, it answered from them.
 */
export function activityText(s: SageSnapshot, now = Date.now()): string {
  const src = momentLines(s)
  const all = sentCommands(src.lines, src.at, src.fromLog)
  const who = s.character
  const where = src.fromLog ? `the last ${minutesWord(s.history!.minutes)} of the session log (${src.lines.length} lines)` : `the newest ${src.lines.length} game lines on screen`
  const out: string[] = [`What ${who} is doing right now, worked out by Lichborne from the commands in ${where}. The newest activity is first and matters most. A good answer says what it is doing now, names the Lich script doing it when one is, and sums up the commands before it in a few words:`]
  const running = s.scripts !== null && s.scriptsKnown !== false ? s.scripts : null
  let ownActs = false
  if (!all.length) {
    // Not "it is doing nothing": a script can send quietly, and the game
    // text may still show the character acting.
    // The character's own actions are then read off the game's "You …" lines,
    // here: told only to look for them, a 12B model answered "standing, in
    // roundtime" over a screen of its own sword swings (2026-12-27).
    const own = src.lines.slice(-60).map(l => l.trim()).filter(l => /^You (?!are |have |feel |see |also see |hear |sense |notice |can |cannot |can't |don't |do not )/.test(l)).slice(-3)
    ownActs = own.length > 0
    out.push(`- No command sent by ${who} shows in those lines${s.roundtimeSeconds > 0 ? ` (it is in roundtime for ${s.roundtimeSeconds} more seconds)` : ''}.`)
    // The newest of them is the answer, so it is said as one: listed oldest
    // first under "what the game text shows", a 4B model answered "You are
    // standing" (2026-12-28).
    out.push(own.length
      ? `- What ${who} is doing now, from the game text ("You" is ${who}): ${clip(own[own.length - 1], 220)}`
        + (own.length > 1 ? `\n- Just before that, oldest first: ${own.slice(0, -1).map(l => clip(l, 160)).join(' / ')}` : '')
      : `- The game text shows no action of ${who}'s own either, so ${who} is idle as far as Lichborne can see.`)
  } else {
    const last = all[all.length - 1]
    const quiet = last.at !== undefined ? now - last.at : -1
    const by = [...new Set(all.map(c => c.script).filter(Boolean))]
    const typed = all.filter(c => !c.script).length
    const scripted = by.length ? `the Lich script${by.length > 1 ? 's' : ''} ${by.map(n => `;${n}`).join(' and ')}` : ''
    // Busy or idle is decided here: asked "is Sekmeht idle", a 4B model
    // answered "sitting and waiting for roundtime to end".
    const idle = quiet > 120_000 && s.roundtimeSeconds <= 0
    // Which verbs, counted here: a model asked to count repeats miscounts.
    const verbs = new Map<string, number>()
    for (const c of all) { const v = c.text.split(/\s+/)[0].toLowerCase(); verbs.set(v, (verbs.get(v) ?? 0) + 1) }
    // Most used first over a long stretch; in the order sent over a short one.
    const ranked = all.length > 12 ? [...verbs.entries()].sort((x, y) => y[1] - x[1]) : [...verbs.entries()]
    const kinds = ranked.slice(0, 8).map(([v, n]) => n > 1 ? `${v} (${n} times)` : v).join(', ')
    const count = `${all.length} command${all.length === 1 ? '' : 's'} in ${src.fromLog ? `the last ${minutesWord(s.history!.minutes)}` : 'these lines'} (${kinds})`
    out.push(idle
      ? `- ${who} looks idle: its last command went ${ago(quiet)} and nothing has been sent since.`
      : `- ${who} is busy, not idle${scripted ? `: ${scripted} ${by.length > 1 ? 'are' : 'is'} playing the character and sent ${typed === 0 ? count : `${all.length - typed} of the ${count}; ${typed} ${typed === 1 ? 'was' : 'were'} typed or sent by a macro`}` : `: it sent ${count}, typed or sent by a macro or trigger`}.`)
    const reply = replyTo(src.lines, last.index)
    out.push(`- ${idle ? 'The last thing it did' : 'What it is doing now'}: the game command "${last.text}"${quiet >= 0 ? ` (sent ${ago(quiet)})` : ''}. ${reply ? `The game answered: ${reply}` : 'The game has not answered it yet.'}`)
    const earlier = all.slice(0, -1).slice(-9)
    if (earlier.length) out.push(`- Just before that, oldest first${all.length - 1 > earlier.length ? ` (the last ${earlier.length} of ${all.length - 1})` : ''}: ${earlier.map(c => c.text).join('; ')}.`)
    if (s.roundtimeSeconds > 0) out.push(`- It is in roundtime for ${s.roundtimeSeconds} more seconds from that action.`)
  }
  if (running) out.push(`- Lich scripts running: ${running.length ? running.map(n => `;${n}`).join(', ') : 'none'}.`)
  // Last, and as a plain fact: named first, the posture was the whole answer.
  const posture = POSTURES.find(p => s.indicators[p])
  if (posture) out.push(all.length || ownActs ? `- It is ${posture} while it does this (a posture is not an activity).` : `- It is ${posture}.`)
  return out.join('\n')
}

/** What the game said back to the command at `index`: the lines after it, up
 *  to the next prompt or command. Stream lines and Lich's notices are not it. */
function replyTo(recent: string[], index: number): string {
  const got: string[] = []
  for (let i = index + 1; i < recent.length; i++) {
    const line = recent[i].trim()
    if (BARE_PROMPT.test(line) || SCRIPT_ECHO.test(line) || TYPED_ECHO.test(line)) break
    if (!line || /^--- /.test(line) || /^\[[^\]]+\] /.test(line)) continue
    got.push(line)
  }
  return clip(got.join(' '), 320)
}

/** The recent game text, newest kept, cut to `maxChars` on a line boundary. */
export function recentText(lines: string[], maxChars: number): string {
  const kept: string[] = []
  let used = 0
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = clip(lines[i], 400)
    // A prompt with nothing on it is a line of the screen, not of the story.
    if (!line || BARE_PROMPT.test(line)) continue
    if (used + line.length + 1 > maxChars) break
    kept.unshift(line)
    used += line.length + 1
  }
  return kept.join('\n')
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * When and where a contact was last seen, the date first and in words:
 * "last seen on 2 November 2026 (55 days ago), in Shard, East Bridge". Written
 * as "last seen 2026-11-02 in Shard, East Bridge", a 12B model asked WHEN
 * answered with the place in most askings (measured 2026-12-27).
 */
export function seenLine(lastSeen: number, lastRoom: string | null | undefined, now = Date.now()): string {
  const d = new Date(lastSeen)
  // Midnight to midnight, rounded: a day with a clock change is 23 or 25 hours.
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(lastSeen).setHours(0, 0, 0, 0)) / 86_400_000)
  const ago = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
  return `last seen on ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} (${ago})${lastRoom ? `, in ${lastRoom}` : ''}`
}
