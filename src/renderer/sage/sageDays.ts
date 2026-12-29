// sageDays — the day dividers in Sage's conversation (v2.0.0, DESIGN §10.7).
//
// A conversation is kept between sessions, so "19:22" beside an answer could
// be any day. The chat draws a divider wherever the day changes
// (SageExperience.tsx); this file decides where and what each one says.
//
// Pure: `now` is passed in, so the harness can pin it. The label is worked out
// when the conversation changes, never on a timer: the day a message was
// written is a fact about the message (pitfall #145).

/** A local calendar day as one number (20261227). */
function dayOf(ts: number): number {
  const d = new Date(ts)
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
}

/** "Today", "Yesterday", or a short date (with the year when it isn't this one). */
export function dayLabel(ts: number, now: number): string {
  const day = dayOf(ts)
  if (day === dayOf(now)) return 'Today'
  // Yesterday by the calendar, not by 24 hours: a clock change makes a day
  // 23 or 25 hours long.
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  if (day === dayOf(y.getTime())) return 'Yesterday'
  const d = new Date(ts)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

/**
 * The dividers to draw: message id → label, for each message that starts a
 * new day. The first message gets one only when it isn't today's, so a fresh
 * conversation has no "Today" above it. A message with no time is skipped.
 */
export function dayDividers(messages: readonly { id: string; ts: number }[], now: number): Map<string, string> {
  const out = new Map<string, string>()
  let prev = 0
  for (const m of messages) {
    if (!(m.ts > 0)) continue
    const day = dayOf(m.ts)
    if (prev ? day !== prev : day !== dayOf(now)) out.set(m.id, dayLabel(m.ts, now))
    prev = day
  }
  return out
}
