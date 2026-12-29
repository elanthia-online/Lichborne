// Catch Me Up's prompt and its window tiers (DESIGN §10.3) — pure, so the
// model comparison and the harness can use the exact text the app sends.
//
// Moved out of GameWindow in v2.0.0, unchanged. `catchupTier(minutes)` picks
// the guidance, answer length and log budget for a window; `catchupSystem()`
// builds the system prompt (naming the character is the highest-value line in
// it). GameWindow's runCatchup is the only caller in the app.
import type { CatchupDigest } from '../../shared/types'

// ── Time-scoped review tiers (Sekmeht) ────────────────────────────────────────
// "Clearly a 30 minute review is different than a 2 hour, 6 hour, 1 day, or
// multiple days." As the window grows the ask shifts from NARRATIVE ("what did I
// miss") to REPORT (totals, trends, milestones), and the answer earns more room.
// Picked by window length alone — no hidden state (§10.3: never a black box).
// `maxChars` = how much of the FULL deduped log body to feed the model (chars ≈
// tokens/4). Grows with the window because bigger reviews want more source AND the
// answer earns more room. All well within the model context; cost is BYOK. When
// the deduped body exceeds this, the most-recent fits and the extracted TALLIES
// still cover the whole window (main trims; header says so).
//
// `words` is the length the prompt ASKS for; `maxTokens` is the hard cap on
// the answer, kept at about twice that (a word is about 1.35 tokens on the
// recommended local model). Until v2.0.0 only the cap existed: the 30-minute
// tier's 500 tokens cut gemma3:4b off mid-sentence 5 times in 5 (it writes
// 350 to 520 words when nothing says how long to be). A recap that still
// reaches the cap is ended at its last whole sentence (endAtSentence).
export interface CatchupTier { id: string; guidance: string; words: number; maxTokens: number; maxChars: number }
export const CATCHUP_TIERS: Array<{ maxMinutes: number; tier: CatchupTier }> = [
  { maxMinutes: 45, tier: { id: 'recent', words: 250, maxTokens: 750, maxChars: 45_000, guidance:
    'This was a SHORT time away, so keep it close to what just happened, roughly in order. Quote or closely paraphrase anything that was said to you. It is fine to mention individual moments here rather than totals.' } },
  { maxMinutes: 180, tier: { id: 'session', words: 320, maxTokens: 900, maxChars: 90_000, guidance:
    'This is about one play session. Give them a short, friendly recap — the conversations you had and how they went, what you fought or worked on, and anything worth knowing — starting to sum up repetitive activity instead of listing every instance.' } },
  { maxMinutes: 720, tier: { id: 'extended', words: 380, maxTokens: 1000, maxChars: 140_000, guidance:
    'This was a LONG session — a script likely ran on its own for much of it. Focus on the outcomes (what you gained, what you killed, anything that went wrong) and the few genuinely notable moments, and glide past routine repetition rather than narrating it.' } },
  { maxMinutes: 2160, tier: { id: 'day', words: 420, maxTokens: 1100, maxChars: 170_000, guidance:
    "This covers about a day. Give them the shape of the day — the progress you made, any setbacks or deaths, money in and out, who you talked to — leaning on the outcomes and only calling out individual moments when they matter." } },
  { maxMinutes: 20160, tier: { id: 'period', words: 480, maxTokens: 1300, maxChars: 200_000, guidance:
    'This spans several days, so talk in trends rather than moment-to-moment: how you progressed overall, what you spent your time on, who you saw most, and how things changed — naming a specific day only for a real standout.' } },
  { maxMinutes: Infinity, tier: { id: 'historical', words: 560, maxTokens: 1500, maxChars: 240_000, guidance:
    'This is a long-term look back (weeks to a year). Give them a warm retrospective — the milestones, how you progressed, money over time, the people who kept turning up, and how your activity shifted — rather than a play-by-play.' } },
]
export function catchupTier(minutes: number): CatchupTier {
  return (CATCHUP_TIERS.find(t => minutes <= t.maxMinutes) ?? CATCHUP_TIERS[CATCHUP_TIERS.length - 1]).tier
}

// Naming the character is the highest-value line in this prompt: without it the
// model has to GUESS which name in raw game text is the player.
// `gameName` is the session's game ("DragonRealms" / "GemStone IV"), so a GS4
// recap isn't told it runs inside a DragonRealms client.
export function catchupSystem(character: string, gameName: string, tier: CatchupTier, windowLabel: string, persona: string): string {
  const p = persona.trim()
  // Refer-to-as-"you" mechanic stays regardless of voice; only the TONE swaps.
  const refer = `Refer to their character as "you" (the player IS ${character}); a script may have kept their character acting while they were away, so "you" covers that too.`
  const voiceLine = p
    // A user-chosen persona OVERRIDES the default warmth. It changes only HOW the
    // recap is spoken — never the facts (the grounding rules below still bind).
    ? `Deliver the entire recap in the voice, personality, and speaking style of ${p}. Fully commit to that persona — its word choice, cadence, and attitude — and let it colour every sentence. This affects only HOW you speak, never WHAT is true: keep every statement grounded in the log. ${refer}`
    : `Write straight to them, in a warm and natural voice, like a helpful companion — not a status report. ${refer}`
  return [
    // VOICE (Sekmeht): sound like the player's in-client companion catching them
    // up — warm, natural, flowing — NOT a report generator emitting disjointed
    // "The character was primarily stationary" lines. A user persona (Settings →
    // AI → Response voice) swaps that tone while keeping the facts intact.
    `You are ${character}'s personal assistant inside their ${gameName} game client. ${character} stepped away and just came back, and you're filling them in on what they missed over ${windowLabel}.`,
    voiceLine,
    'The text below is their game log. Lines tagged like [thoughts] are side channels; untagged lines are the main game window. "You"/"your" inside the log refer to them.',
    '',
    tier.guidance,
    '',
    // Weave these in where the log supports them — NOT as a checklist (that's what
    // produced the disjointed output). Absent categories are simply left out.
    'Lead with whatever genuinely matters most or is most interesting, and let it read as a few smooth paragraphs — no headings, no bullet list, one topic flowing into the next. Where the log supports it, naturally work in:',
    '- any deaths or close calls, and what threatened you',
    '- fights — what was attacking you, and any wounds taken',
    '- skills or ranks you gained',
    '- who spoke to you and how those conversations went',
    '- crafting or work orders finished, and money earned, spent, or banked',
    '',
    'Ground every statement in the log — never invent a detail. Skip anything the log gives you no evidence for rather than pointing out that it did not happen (do NOT end with a list of things that did not occur). If it was genuinely a quiet stretch, just say so warmly in a sentence.',
    'Plain conversational prose only — no headers, no bullet points, no markdown.',
    // The length is ASKED for; the token cap behind it is only a backstop.
    `Keep the whole recap to about ${tier.words} words. Leave out the least important things to stay within that, and always finish your last sentence.`,
    // Measured on gemma3:4b: without this, 6 recaps in 15 closed with an offer
    // ("Do you want me to send a healer?"). The recap can't act in the game.
    'Stop when the recap is told. Do not end with a question, and do not offer to do anything: you can only tell them what happened.',
  ].join('\n')
}

/**
 * A recap that was stopped at its length cap ends mid-sentence ("that was a
 * bit of a"). Cut it back to its last whole sentence. When no sentence ends in
 * the second half of the text, the text is kept and marked with an ellipsis
 * instead: losing more than half of it would be worse than a ragged end.
 */
export function endAtSentence(text: string): string {
  const t = text.trimEnd()
  if (!t || /[.!?…]["')\]*_”’]*$/.test(t)) return t
  let end = -1
  const re = /[.!?…]["')\]*_”’]*(?=\s)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(t)) !== null) end = m.index + m[0].length
  return end > t.length * 0.5 ? t.slice(0, end) : `${t} …`
}

/**
 * The exact whole-window tallies main extracted, as the KEY FACTS block the
 * recap anchors on. Counts the log body's raw lines don't sum on their own; the
 * first line is the heading, so `length > 1` means there is something to say.
 */
export function catchupFacts(d: CatchupDigest): string[] {
  const facts: string[] = ['=== KEY FACTS (exact totals for the whole period — anchor your summary on these) ===']
  if (d.deaths.length) facts.push(`Deaths: ${d.deaths.length}`)
  if (d.exp.length) {
    const top = d.exp.filter(e => e.ranks > 0).slice(0, 30)
    if (top.length) facts.push(`Skill ranks gained: ${top.map(e => `${e.skill} +${e.ranks}`).join(', ')}`)
  }
  if (d.combat.totalHits > 0) {
    facts.push(`Damage taken: ${d.combat.totalHits} hits${d.combat.worst ? `, worst a ${d.combat.worst}` : ''}`
      + (d.combat.attackers.length ? `; by: ${d.combat.attackers.map(a => `${a.name} (${a.hits})`).join(', ')}` : '')
      + (d.combat.byPart.length ? `; parts: ${d.combat.byPart.map(p => `${p.part} (${p.hits})`).join(', ')}` : ''))
  }
  if (d.workorders > 0) facts.push(`Work orders completed: ${d.workorders}`
    + (d.workorderPay.length ? `, earning ${d.workorderPay.map(p => `${p.total.toLocaleString()} ${p.currency}`).join(' + ')}` : ''))
  if (d.banking.length) facts.push(`Bank: ${d.banking.map(b => {
    // netCopper uses Lich's verified denomination ratios (plat=10k copper).
    const net = b.netCopper === 0 ? 'no change'
      : `${b.netCopper > 0 ? '+' : '−'}${Math.abs(b.netCopper).toLocaleString()} copper`
    return `${b.town} ${b.first} → ${b.last} (${net})`
  }).join('; ')}`)
  // Names only, most-talkative first (main sorts by count) — a bare count
  // here just tempts the model into robotic "you exchanged 12 lines with X".
  if (d.threads.length) facts.push(`People who spoke near you (most talkative first): ${d.threads.map(t => t.who).join(', ')}`)
  return facts
}
