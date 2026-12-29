// sageEveryone — the reference text for a question about ALL the player's
// characters at once (v2.0.0, DESIGN §10.9). Pure, harnessed.
//
// The Overview's Sage answers about every DragonRealms character open in this
// window (sageStore's Overview scope). When a question names no one, each
// character's state is read from its own GameWindow (the same snapshot its own
// Sage uses) and written here as one block per character, under a short list
// of statements Lichborne worked out by comparing them: who is hurt, who is in
// roundtime, who is not connected, who is standing in the same room.
//
// Why the comparing is done here: a small local model handed several
// characters' numbers picks the wrong one (the lesson of sageContext's
// "first to run out" line). So every "who" a player is likely to ask is stated
// outright, the "none" cases included, and the blocks are there for the rest.
//
// What is NOT here: Lich's memory and the map. Those are read per character
// only when a question names one (or a card is selected), because a place or a
// hunting ground is nearest to, or right for, one character.
import { characterState, characterDetail, detailTopics, recentText, activityText, wantsActivity, momentLines, minutesWord, type SageSnapshot } from './sageContext'

export interface EveryoneRow {
  character: string
  /** Null when the character's window could not be read. */
  snap: SageSnapshot | null
}

const CONDITIONS = ['dead', 'stunned', 'unconscious', 'bleeding', 'poisoned', 'diseased', 'webbed']

function names(list: string[]): string {
  if (list.length <= 1) return list.join('')
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
}

/** The statements worked out across characters, one per line. */
export function everyoneSummary(rows: EveryoneRow[]): string[] {
  const live = rows.filter((r): r is { character: string; snap: SageSnapshot } => !!r.snap)
  const out: string[] = []
  const down = live.filter(r => !r.snap.connected).map(r => r.character)
  out.push(down.length ? `Not connected right now: ${names(down)}. What is known about ${down.length === 1 ? 'that character' : 'them'} is from before the connection dropped.` : 'All of them are connected.')

  const trouble: string[] = []
  for (const c of CONDITIONS) {
    const who = live.filter(r => r.snap.indicators[c]).map(r => r.character)
    if (who.length) trouble.push(`${c}: ${names(who)}`)
  }
  out.push(trouble.length ? `In trouble (${trouble.join('; ')}).` : 'None of them is dead, stunned, unconscious, bleeding, poisoned, diseased or webbed.')

  const wounded = live.filter(r => r.snap.injuryParts.some(p => p.wound))
    .map(r => `${r.character} (${r.snap.injuryParts.filter(p => p.wound).map(p => `${p.part}: ${p.wound}`).join(', ')})`)
  out.push(wounded.length ? `Wounded: ${wounded.join('; ')}.` : 'None of them has an open wound.')

  const health = live.map(r => ({ who: r.character, v: r.snap.vitals.health }))
    .filter(h => h.v && Number.isFinite(h.v.current))
    .map(h => ({ who: h.who, pct: h.v.max > 0 && h.v.max !== 100 ? Math.round(h.v.current / h.v.max * 100) : Math.round(h.v.current) }))
  const low = health.filter(h => h.pct < 100).sort((a, b) => a.pct - b.pct)
  if (health.length) out.push(low.length ? `Health below full: ${low.map(h => `${h.who} ${h.pct}%`).join(', ')}. The lowest is ${low[0].who}.` : 'Everyone\'s health is full.')

  const busy = live.filter(r => r.snap.roundtimeSeconds > 0).map(r => `${r.character} (${r.snap.roundtimeSeconds} s)`)
  const free = live.filter(r => r.snap.connected && r.snap.roundtimeSeconds <= 0).map(r => r.character)
  out.push(busy.length ? `In roundtime: ${busy.join(', ')}.${free.length ? ` Free to act: ${names(free)}.` : ' Nobody is free to act.'}` : 'Nobody is in roundtime.')

  // Who is standing together: the same room number, or failing that the same title.
  const rooms = new Map<string, { title: string; who: string[] }>()
  for (const r of live) {
    if (!r.snap.room.title) continue
    const key = r.snap.room.id != null ? `#${r.snap.room.id}` : r.snap.room.title
    const e = rooms.get(key) ?? { title: r.snap.room.title, who: [] }
    e.who.push(r.character)
    rooms.set(key, e)
  }
  const together = [...rooms.values()].filter(e => e.who.length > 1)
  if (rooms.size > 0 && live.length > 1) {
    out.push(together.length
      ? `In the same room: ${together.map(e => `${names(e.who)} (${e.title})`).join('; ')}.`
      : 'No two of them are in the same room.')
  }
  return out
}

/**
 * The whole reference text: the worked-out statements, then one block per
 * character. `moment` adds each character's newest game lines (a question
 * about what just happened). `budgetChars` is shared out between the blocks.
 */
export function everyoneText(rows: EveryoneRow[], question: string, opts: { moment?: boolean; budgetChars?: number } = {}): string {
  const list = rows.map(r => r.character)
  const head = [
    `The player has ${rows.length} characters open in this window: ${names(list)}. Each block below is ONE character. Always say which character a fact belongs to, and never give one character's fact to another.`,
    'Worked out by Lichborne from all of them:',
    ...everyoneSummary(rows).map(l => `- ${l}`),
  ]
  const topics = detailTopics(question)
  const doing = wantsActivity(question)
  const each = Math.max(500, Math.floor(((opts.budgetChars ?? 9000) - head.join('\n').length) / Math.max(1, rows.length)))
  const blocks = rows.map(r => {
    if (!r.snap) return `== ${r.character} ==\nLichborne could not read this character's window right now.`
    // "What is everyone doing": each character's own commands lead its block.
    const parts = [...(doing ? [activityText(r.snap)] : []), characterState(r.snap, { place: false })]
    const detail = characterDetail(r.snap, topics)
    if (detail) parts.push(detail)
    // The session log's last few minutes when it was read for this question
    // (sageStore), else what is on that character's screen.
    const src = momentLines(r.snap)
    if (opts.moment && src.lines.length) parts.push(`Newest game text for ${r.character}${src.fromLog ? ` (from its session log, the last ${minutesWord(r.snap.history!.minutes)})` : ''}, oldest first:\n${recentText(src.lines, Math.min(900, Math.floor(each / 2)))}`)
    const text = parts.join('\n')
    return `== ${r.character} ==\n${text.length > each ? text.slice(0, each).trimEnd() + ' …' : text}`
  })
  return [...head, '', ...blocks].join('\n')
}
