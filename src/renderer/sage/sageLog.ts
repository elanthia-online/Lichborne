// sageLog — what the session log says a character did over a stretch of time,
// as statements (v2.0.0, DESIGN §10.9). Pure, harnessed.
//
// Sekmeht, 2026-12-27: "logs should be something that should be a data element
// and be available." The session log is read the way Catch Me Up reads it:
// main walks the day files for the time range and returns a digest of exact
// tallies (sessionLog.ts buildCatchupDigest). Sage is given the TALLIES, never
// the log's text: ranks gained, hits taken, deaths, work orders, bank changes,
// who spoke. A recap in prose is Catch Me Up's job (/ai catchup).
//
// Every tally is stated, "none" included, and so is how far back the log
// really reaches: a log that starts 20 minutes ago must not read as an hour.
import type { CatchupDigest } from '../../shared/types'

/** What a log data point was handed: the window asked for and what main found. */
export interface SageLogRead {
  minutes: number
  /** Null when the log could not be read at all. */
  digest: CatchupDigest | null
  /** Session logging is switched off in Settings. */
  off?: boolean
}

const span = (minutes: number) => minutes < 90 ? `${minutes} minutes` : minutes < 2880 ? `${Math.round(minutes / 60)} hours` : `${Math.round(minutes / 1440)} days`
const clock = (ts: number) => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** The tallies for a stretch of the session log, one statement per line. */
export function logTallies(character: string, read: SageLogRead): string {
  const what = `${character}'s session log, the last ${span(read.minutes)}`
  if (read.off) return `${what}: session logging is switched off (Settings → Session Log), so there is no log to read.`
  const d = read.digest
  if (!d) return `${what}: the log could not be read.`
  if (d.totalLines === 0) return `${what}: the log has no lines for that time. ${character} was not playing then, or logging was off.`
  const out: string[] = []
  const short = d.coveredFrom !== null && d.coveredFrom - d.from > 5 * 60_000
  out.push(`From ${what} (${d.totalLines.toLocaleString('en-US')} lines, counted by Lichborne; exact)${short ? `. The log only starts at ${clock(d.coveredFrom!)}, so this covers the last ${span(Math.max(1, Math.round((d.to - d.coveredFrom!) / 60_000)))}, not the whole time` : ''}:`)
  out.push(`- Deaths: ${d.deaths.length ? `${d.deaths.length} (at ${d.deaths.map(clock).join(', ')})` : 'none'}.`)
  const ranks = d.exp.filter(e => e.ranks > 0)
  out.push(`- Skill ranks gained: ${ranks.length ? `${ranks.reduce((n, e) => n + e.ranks, 0)} in all: ${ranks.slice(0, 30).map(e => `${e.skill} +${e.ranks}`).join(', ')}` : 'none'}.`)
  out.push(d.combat.totalHits > 0
    ? `- Hits taken: ${d.combat.totalHits}${d.combat.worst ? `, the worst a ${d.combat.worst}` : ''}${d.combat.attackers.length ? `. By: ${d.combat.attackers.slice(0, 8).map(a => `${a.name} (${a.hits})`).join(', ')}` : ''}${d.combat.byPart.length ? `. Where: ${d.combat.byPart.slice(0, 8).map(p => `${p.part} (${p.hits})`).join(', ')}` : ''}.`
    : '- Hits taken: none.')
  out.push(`- Work orders handed in: ${d.workorders > 0 ? `${d.workorders}${d.workorderPay.length ? `, paying ${d.workorderPay.map(p => `${p.total.toLocaleString('en-US')} ${p.currency}`).join(' and ')}` : ''}` : 'none'}.`)
  out.push(`- Bank: ${d.banking.length ? d.banking.map(b => `${b.town} went from ${b.first} to ${b.last} (${b.netCopper === 0 ? 'no change' : `${b.netCopper > 0 ? 'up' : 'down'} ${Math.abs(b.netCopper).toLocaleString('en-US')} copper`})`).join('; ') : 'no balance was seen in that time'}.`)
  out.push(`- People who spoke near ${character}, most talkative first: ${d.threads.length ? d.threads.slice(0, 12).map(t => t.who).join(', ') : 'nobody'}.`)
  out.push('For a recap in sentences of what happened, use Catch Me Up: `/ai catchup 1h` (any length works).')
  return out.join('\n')
}

/** Why a tally can't be given, or '' when the log was read and has lines. */
function unread(character: string, read: SageLogRead): string {
  const what = `${character}'s session log, the last ${span(read.minutes)}`
  if (read.off) return `${what}: session logging is switched off (Settings → Session Log), so there is no log to read.`
  if (!read.digest) return `${what}: the log could not be read.`
  if (read.digest.totalLines === 0) return `${what}: the log has no lines for that time.`
  return ''
}

/** What hit the character, from the log: for "am I hurt" (the wounds say
 *  where; this says what did it). One statement, "none" included. */
export function logHits(character: string, read: SageLogRead): string {
  const no = unread(character, read)
  if (no) return no
  const d = read.digest!
  const head = `From ${character}'s session log, the last ${span(read.minutes)} (counted by Lichborne; exact)`
  if (d.combat.totalHits === 0) return `${head}: no hit landed on ${character}${d.deaths.length ? `, and it died ${d.deaths.length === 1 ? 'once' : `${d.deaths.length} times`} (at ${d.deaths.map(clock).join(', ')})` : ', and it did not die'}.`
  return `${head}: ${d.combat.totalHits} hit${d.combat.totalHits === 1 ? '' : 's'} landed on ${character}${d.combat.worst ? `, the worst a ${d.combat.worst}` : ''}.`
    + (d.combat.attackers.length ? ` What hit it: ${d.combat.attackers.slice(0, 8).map(a => `${a.name} (${a.hits})`).join(', ')}.` : ' The log does not name what hit it.')
    + (d.combat.byPart.length ? ` Where: ${d.combat.byPart.slice(0, 8).map(p => `${p.part} (${p.hits})`).join(', ')}.` : '')
    + ` Deaths: ${d.deaths.length ? `${d.deaths.length} (at ${d.deaths.map(clock).join(', ')})` : 'none'}.`
}

/** Who spoke near the character, from the log, most talkative first. */
export function logSpoke(character: string, read: SageLogRead): string {
  const no = unread(character, read)
  if (no) return no
  const d = read.digest!
  const head = `From ${character}'s session log, the last ${span(read.minutes)} (counted by Lichborne)`
  return d.threads.length
    ? `${head}, the people who spoke near ${character}, most talkative first: ${d.threads.slice(0, 15).map(t => `${t.who} (${t.count} line${t.count === 1 ? '' : 's'})`).join(', ')}. What they said is in the Session Log window (Logs in the app bar), or ask "what did <name> say" for the last few minutes.`
    : `${head}: nobody spoke near ${character}.`
}

/**
 * Is this free-chat question answered by the log's tallies, and over which
 * stretch? "How many ranks did I gain today?", "what have I done in the last
 * hour". Null for anything else: a question with no stretch of time in it is
 * about now, or about this play session (which Lichborne tracks live).
 */
export function logQuestion(question: string): 'hour' | 'day' | null {
  const q = question.toLowerCase()
  const asks = /\bwhat (?:have|did) i (?:done|do|gain(?:ed)?|earn(?:ed)?|kill(?:ed)?|fight|fought|ma(?:k|d)e)\b|\bhow many (?:ranks|times|deaths|hits|work orders)\b|\bhow much (?:money|coin|have i (?:made|earned)|did i (?:make|earn))\b|\b(?:did|have) i (?:die|died)\b|\branks? (?:did|have) i gain(?:ed)?\b/.test(q)
  if (!asks) return null
  if (/\b(?:in|over|during|for|within) the (?:last|past) (?:hour|60 minutes)\b|\bthis hour\b/.test(q)) return 'hour'
  if (/\btoday\b|\b(?:in|over|during|for|within) the (?:last|past) (?:day|24 hours)\b|\bsince (?:this morning|i logged in today)\b/.test(q)) return 'day'
  return null
}
