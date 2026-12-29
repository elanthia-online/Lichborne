// Sage's rules pack — the player's own highlights, triggers, macros, aliases, mutes and substitutes (v2.0.0, DESIGN §10; pure, harnessed).
//
// Answers "what is on F5", "do I have a trigger for that", "why didn't my
// highlight fire". Built only when a question names a kind of rule, from the
// lists the game window already holds (the character's rules first, then the
// All Characters ones), so nothing is read from disk and nothing is kept.
//
// The exact parts are worked out HERE, not by the model:
//   - whether a rule is on, and if not, why (switched off, or its group is off);
//   - whether its pattern is broken, a duplicate, or fights another rule for a
//     key (the same analyzers Automation Analytics uses, automationHealth.ts);
//   - whether it matches any of the recent game lines, using the real pattern
//     builders, so "why didn't it fire" gets a fact instead of a guess;
//   - how often it has fired, when Automation Analytics is on.
// The model only has to put that into words.
//
// A webhook's address is never written into the pack: it can be a secret.
import { buildHighlightRegex, effectiveEffect, type HighlightRule } from '../highlights'
import { buildTriggerRegex, type TriggerRule } from '../triggers'
import type { MacroRule, AliasRule } from '../macros'
import { buildMuteRegex, type MuteRule } from '../mutes'
import { buildSubstituteRegex, type SubstituteRule } from '../substitutes'
import { analyzeHighlights, analyzeTriggers, analyzeMacros, analyzeAliases, analyzeMutes, analyzeSubstitutes, type HealthReport } from '../automationHealth'
import { isRuleActive } from '../groups'
import { colorLabel } from '../colors'
import type { SageAction } from './sageActions'

export type RuleKind = 'highlight' | 'trigger' | 'macro' | 'alias' | 'mute' | 'substitute'

/** What GameWindow hands over: the lists the engines run, character's first. */
export interface SageRules {
  highlights: HighlightRule[]
  triggers: TriggerRule[]
  macros: MacroRule[]
  aliases: AliasRule[]
  mutes: MuteRule[]
  substitutes: SubstituteRule[]
  /** Ids of the rules that apply to every character (the All Characters store). */
  globalIds: ReadonlySet<string>
  groups: { id: string; name: string; on: boolean }[]
  /** The active Group Mode's name, or null. */
  mode: string | null
  /** Fire counts by rule id when Automation Analytics is on; null when it is off. */
  fires: Record<string, { fires: number; lastFiredAt: number }> | null
}

const KINDS: [RuleKind, RegExp][] = [
  ['highlight',  /\bhighlight\w*\b/i],
  ['trigger',    /\btrigger\w*\b/i],
  ['macro',      /\b(macros?|hot ?keys?|key ?bind\w*|bound (?:to|on)|shortcut keys?|keyboard shortcuts?|f\d{1,2}|numpad|num ?pad|(?:ctrl|alt|shift)\s*\+)\b/i],
  ['alias',      /\balias\w*\b/i],
  ['mute',       /\b(mut(?:e|es|ed|ing)|gag\w*|squelch\w*)\b/i],
  ['substitute', /\b(substitut\w*|subs?)\b/i],
]
const ANY_RULE = /\b(my rules|rules? (?:do|did|does|are|is|have)|automations?)\b/i
const GROUPS = /\b(rule groups?|group modes?|modes?)\b/i
// A question about a rule not doing its job.
const WHY = /\b(why|not|isn'?t|didn'?t|doesn'?t|won'?t|never|stopp?ed|broken|wrong|fail\w*)\b/i

/** The kinds of rule a question is about ([] = none; every kind for "my rules"). */
export function ruleKinds(question: string): RuleKind[] {
  const named = KINDS.filter(([, re]) => re.test(question)).map(([k]) => k)
  if (named.length) return named
  return ANY_RULE.test(question) ? KINDS.map(([k]) => k) : []
}

/** Is this a question the player's rules could answer? */
export function wantsRules(question: string): boolean {
  return ruleKinds(question).length > 0 || GROUPS.test(question)
}

const PLURAL: Record<RuleKind, string> = { highlight: 'highlights', trigger: 'triggers', macro: 'macros', alias: 'aliases', mute: 'mutes', substitute: 'substitutes' }
// The slash noun for each kind that has one (macros have none yet).
const NOUN: Partial<Record<RuleKind, string>> = { highlight: 'highlight', trigger: 'trigger', alias: 'alias', mute: 'mute', substitute: 'sub' }

const STOP = new Set(('what whats which who why how when where do does did is are was were have has had i my me mine the a an of on in for to it its that this there any some all not no '
  + 'with and or if can could would should will fire fired firing work working works worked run running ran show showing shows list tell about make made set bound '
  + 'highlight highlights highlighted trigger triggers triggered macro macros alias aliases mute mutes muted gag gags substitute substitutes sub subs rule rules '
  + 'key keys hotkey hotkeys shortcut shortcuts keybind keybinds automation automations doesnt didnt isnt wont cant dont please').split(' '))

function words(question: string): string[] {
  return [...new Set((question.toLowerCase().match(/[a-z0-9][a-z0-9'+-]*/g) ?? [])
    .map(w => w.replace(/'s$/, '').replace(/'/g, ''))
    .filter(w => w.length >= 2 && !STOP.has(w)))]
}

const clip = (s: string, max: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length <= max ? t : t.slice(0, max - 1).trimEnd() + '…' }

/** A macro key as people say it: "Ctrl+F5" matches a question's "ctrl f5", "ctrl+f5" or "f5". */
function keyMatches(key: string, question: string): boolean {
  const k = key.toLowerCase().replace(/\s+/g, '')
  if (!k) return false
  const q = question.toLowerCase().replace(/\s*\+\s*/g, '+')
  if (q.includes(k)) return true
  const parts = k.split('+')
  const last = parts[parts.length - 1]
  // The bare key ("f5") counts only for an unmodified binding, or when the
  // question names no modifier at all.
  const named = new RegExp(`(^|[^a-z0-9])${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(q)
  if (!named || last.length < 2) return false
  const mods = parts.slice(0, -1)
  return mods.every(m => new RegExp(`\\b${m}\\b`).test(q)) && (mods.length > 0 || !/\b(ctrl|alt|shift)\b/.test(q))
}

interface Row {
  id: string
  /** Everything a question's words are matched against. */
  hay: string
  /** The one-line description. */
  text: string
  /** The value /noun edit takes (the pattern, or an alias's input). */
  target: string
  enabled: boolean
  groupIds: string[]
  allGroups: boolean
  regex?: () => RegExp | null
}

function triggerDoes(r: TriggerRule): string {
  const parts = r.actions.map(a => {
    switch (a.type) {
      case 'command': return `sends "${clip(a.command ?? '', 60)}"`
      case 'echo': return `echoes "${clip(a.echoMessage ?? '', 50)}"`
      case 'notify': return 'shows a desktop notification'
      case 'toast': return 'shows a toast'
      case 'sound': return 'plays a sound'
      case 'webhook': return 'posts to a webhook'
      case 'variable': return 'sets a variable'
      case 'flash': return 'flashes the window'
      case 'beep': return 'beeps'
      case 'log': return 'writes to a log'
      default: return a.type
    }
  })
  return parts.length ? parts.join(', then ') : 'does nothing (it has no action)'
}

function rowsOf(kind: RuleKind, rules: SageRules): Row[] {
  const base = (r: { id: string; enabled: boolean; groupIds: string[]; allGroups: boolean }) => ({ id: r.id, enabled: r.enabled, groupIds: r.groupIds, allGroups: r.allGroups })
  const named = (name: string) => name.trim() ? ` (named "${clip(name, 40)}")` : ''
  switch (kind) {
    case 'highlight': return rules.highlights.map(r => {
      const fx = effectiveEffect(r.style)
      const look = [colorLabel(r.style.textColor), r.style.bgColor !== 'transparent' ? `on ${colorLabel(r.style.bgColor)}` : '', r.style.bold ? 'bold' : '', fx !== 'none' ? fx : ''].filter(Boolean).join(', ')
      return { ...base(r), hay: `${r.pattern} ${r.name}`, target: r.pattern, regex: () => buildHighlightRegex(r),
        text: `"${clip(r.pattern, 80)}"${named(r.name)}: ${look || 'no colour set'}; ${r.mode} match, colours ${r.scope === 'line' ? 'the whole line' : 'the matched text'}` }
    })
    case 'trigger': return rules.triggers.map(r => ({
      ...base(r), hay: `${r.pattern} ${r.name} ${r.watchVariable ?? ''} ${r.actions.map(a => a.command ?? a.echoMessage ?? '').join(' ')}`, target: r.pattern,
      ...(r.triggerType === 'variable' ? {} : { regex: () => buildTriggerRegex(r) }),
      text: `${r.triggerType === 'variable' ? `when ${r.watchVariable || 'a variable'} changes` : `"${clip(r.pattern, 80)}"`}${named(r.name)}: ${triggerDoes(r)}`
        + `${r.watchStream && r.watchStream !== 'any' ? `; only in the ${r.watchStream} stream` : ''}${r.gates.length ? `; ${r.gates.length} condition${r.gates.length === 1 ? '' : 's'}` : ''}`
        + `${r.cooldownSeconds ? `; at most once every ${r.cooldownSeconds}s` : ''}${r.oneShot ? '; fires once, then turns itself off' : ''}`,
    }))
    case 'macro': return rules.macros.map(r => ({
      // The key is matched as a key (keyMatches), never as a word: "f5" must not
      // pick up Ctrl+F5.
      ...base(r), hay: `${r.name} ${r.commands.join(' ')}`, target: r.key,
      text: `${r.key || '(no key)'}${named(r.name)}: ${r.commands.filter(c => c.trim()).map(c => `"${clip(c, 60)}"`).join(', then ') || 'nothing'}${r.overview ? '; also works in the Overview' : ''}`,
    }))
    case 'alias': return rules.aliases.map(r => ({
      ...base(r), hay: `${r.input} ${r.name} ${r.commands.join(' ')}`, target: r.input,
      text: `"${clip(r.input, 50)}"${named(r.name)} becomes: ${r.commands.filter(c => c.trim()).map(c => `"${clip(c, 60)}"`).join(', then ') || 'nothing'}`,
    }))
    case 'mute': return rules.mutes.map(r => ({
      ...base(r), hay: `${r.pattern} ${r.name}`, target: r.pattern, regex: () => buildMuteRegex(r),
      text: `"${clip(r.pattern, 80)}"${named(r.name)}: ${r.scope === 'line' ? 'hides the whole line' : 'removes the matched text'}; ${r.mode} match${r.stream ? `; only in the ${r.stream} stream` : ''}`,
    }))
    case 'substitute': return rules.substitutes.map(r => ({
      ...base(r), hay: `${r.pattern} ${r.name} ${r.replacement}`, target: r.pattern, regex: () => buildSubstituteRegex(r),
      text: `"${clip(r.pattern, 70)}"${named(r.name)} is shown as "${clip(r.replacement, 50)}"; ${r.mode} match${r.stream ? `; only in the ${r.stream} stream` : ''}`,
    }))
  }
}

const KIND_LIST: RuleKind[] = ['highlight', 'trigger', 'macro', 'alias', 'mute', 'substitute']

/**
 * Which rules have fired most and which never have, across every kind, said
 * outright (a model handed forty counts picks the wrong top one). With
 * Automation Analytics off nothing is counted, and that is what it says.
 */
export function rulesUsage(rules: SageRules, now = Date.now()): string {
  if (rules.fires === null) {
    return 'How often each rule fires is not being counted: Automation Analytics is off. It is switched on in the Automations window (the ⋯ menu), and counts from then on.'
  }
  const rows = KIND_LIST.flatMap(kind => rowsOf(kind, rules).map(r => ({ kind, text: r.target.trim() ? (kind === 'macro' ? r.target : `"${clip(r.target, 50)}"`) : r.text.split(':')[0], on: r.enabled, n: rules.fires![r.id]?.fires ?? 0, at: rules.fires![r.id]?.lastFiredAt ?? 0 })))
  if (rows.length === 0) return 'There are no rules set up yet, so nothing has fired.'
  const fired = rows.filter(r => r.n > 0).sort((a, b) => b.n - a.n)
  const never = rows.filter(r => r.n === 0)
  const ago = (at: number) => { const m = Math.max(0, Math.round((now - at) / 60_000)); return m < 90 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago` }
  const out = [`Counted since Automation Analytics was switched on (or last reset): ${rows.length} rules, ${fired.length} have fired, ${never.length} never have.`]
  if (fired.length) {
    out.push(`The one that has fired most is the ${fired[0].kind} ${fired[0].text}, ${fired[0].n} time${fired[0].n === 1 ? '' : 's'}.`)
    out.push('Fired most:')
    for (const r of fired.slice(0, 8)) out.push(`- ${r.kind} ${r.text}: ${r.n} time${r.n === 1 ? '' : 's'}, last ${ago(r.at)}`)
  } else out.push('No rule has fired since counting began.')
  if (never.length) {
    const off = never.filter(r => !r.on).length
    out.push(`Never fired (${never.length}${off ? `, ${off} of them switched off` : ''}):`)
    for (const r of never.slice(0, 12)) out.push(`- ${r.kind} ${r.text}${r.on ? '' : ' (switched off)'}`)
    if (never.length > 12) out.push(`- and ${never.length - 12} more.`)
  }
  return out.join('\n')
}

function healthOf(kind: RuleKind, rules: SageRules): HealthReport {
  switch (kind) {
    case 'highlight': return analyzeHighlights(rules.highlights)
    case 'trigger': return analyzeTriggers(rules.triggers)
    case 'macro': return analyzeMacros(rules.macros)
    case 'alias': return analyzeAliases(rules.aliases)
    case 'mute': return analyzeMutes(rules.mutes)
    case 'substitute': return analyzeSubstitutes(rules.substitutes)
  }
}

const ISSUE: Record<string, string> = {
  broken: 'BROKEN, it can never run',
  duplicate: 'a duplicate of another rule',
  conflict: 'fights another rule for the same key or word, so only one of them runs',
  noop: 'does nothing as set up',
  obsolete: 'never needed: another rule already covers it',
}

/**
 * Which groups are on, said outright. Listed as "Hunting (off). Group Mode:
 * Town", gemma3:4b answered "Town is on" to "which rule groups are on"
 * (2026-12-28): nothing said that none were on, and a mode read as a group.
 */
export function groupsLine(rules: SageRules): string {
  if (!rules.groups.length) return 'Rule groups: none are set up, so every rule that is switched on is running.'
  const names = (on: boolean) => rules.groups.filter(g => g.on === on).map(g => g.name).join(', ') || 'none'
  const mode = rules.mode
    ? `Group Mode: ${rules.mode} (a mode is a saved choice of which groups are on; it is not a group)`
    : 'Group Mode: none chosen'
  return `Rule groups on right now: ${names(true)}. Rule groups off: ${names(false)}. ${mode}. A rule set to certain groups runs only while one of them is on.`
}

/** Most rules listed for one kind. */
const LIST_MAX = 20
/** A kind this small is listed whole when no word of the question picks a rule. */
const LIST_ALL_UNDER = 25

export interface RulesPack {
  text: string
  /** The kinds described, for the sources line. */
  kinds: RuleKind[]
  actions: SageAction[]
}

/**
 * The rules pack for a question. `recent` is the newest game lines (the same
 * ones the recent-text pack sends): rules with a pattern are tried against
 * them. `now` is passed in so the pack is the same for the same input.
 */
export function rulesPack(rules: SageRules, question: string, recent: string[] = [], now = Date.now()): RulesPack | null {
  const kinds = ruleKinds(question)
  const wantGroups = GROUPS.test(question)
  if (!kinds.length && !wantGroups) return null
  const out: string[] = []
  const actions: SageAction[] = []
  const total: Record<RuleKind, number> = { highlight: rules.highlights.length, trigger: rules.triggers.length, macro: rules.macros.length, alias: rules.aliases.length, mute: rules.mutes.length, substitute: rules.substitutes.length }
  const counts = KINDS.map(([k]) => `${total[k]} ${PLURAL[k]}`)
  // A question about the groups alone gets the groups alone: the rule counts
  // are noise there, and this pack is shown as it is for the picked question.
  if (kinds.length) out.push(`The player's rules in Lichborne: ${counts.join(', ')}. A rule marked [all characters] applies to every character; the others only to this one.`)
  const groupName = (id: string) => rules.groups.find(g => g.id === id)?.name ?? 'a deleted group'
  out.push(groupsLine(rules))
  const active: Record<string, boolean> = Object.fromEntries(rules.groups.map(g => [g.id, g.on]))
  const ws = words(question)
  const lines = recent.filter(Boolean)
  const why = WHY.test(question)

  for (const kind of kinds) {
    const rows = rowsOf(kind, rules)
    if (rows.length === 0) { out.push(`${PLURAL[kind][0].toUpperCase()}${PLURAL[kind].slice(1)}: none.`); continue }
    const health = healthOf(kind, rules)
    const picked = rows.filter(r => {
      const hay = r.hay.toLowerCase()
      return ws.some(w => hay.includes(w)) || (kind === 'macro' && keyMatches(r.target, question))
    })
    // No word of the question to pick by ("list my macros"): the whole list
    // when it is short, else its first rules, said to be only the first.
    const general = !picked.length && !ws.length && !(kind === 'macro' && /\b(f\d{1,2}|ctrl|alt|shift|num ?pad)\b/i.test(question))
    const listed = (picked.length ? picked : rows.length <= LIST_ALL_UNDER || general ? rows : []).slice(0, LIST_MAX)
    const head = picked.length
      ? `${PLURAL[kind][0].toUpperCase()}${PLURAL[kind].slice(1)} that match the question (${picked.length} of ${rows.length}):`
      : listed.length && listed.length < rows.length ? `The first ${listed.length} of ${rows.length} ${PLURAL[kind]} (the rest are not listed here${NOUN[kind] ? `; \`/${NOUN[kind]} list\` shows more` : ''}):`
      : listed.length ? `All ${rows.length} ${PLURAL[kind]}:`
      : `None of the ${rows.length} ${PLURAL[kind]} mentions ${ws.slice(0, 4).map(w => `"${w}"`).join(', ') || 'what was asked'}.${NOUN[kind] ? ` \`/${NOUN[kind]} list\` shows them all.` : ''}`
    out.push(head)
    for (const r of listed) {
      const state = !r.enabled ? 'OFF: it is switched off'
        : !isRuleActive(r.groupIds, active, r.allGroups) ? `OFF: ${r.groupIds.length ? `its group${r.groupIds.length === 1 ? '' : 's'} (${r.groupIds.map(groupName).join(', ')}) ${r.groupIds.length === 1 ? 'is' : 'are'} off` : 'it belongs to no group'}`
        : 'on'
      const issues = (health.byRule[r.id] ?? []).map(k => ISSUE[k] ?? k)
      const notes: string[] = [state, ...issues]
      if (rules.globalIds.has(r.id)) notes.push('[all characters]')
      // Only for a "why didn't it…" question, and worded as a plain finding:
      // told "matches 1 of the last 3 game lines", a 12B model read it as a
      // condition the rule has.
      // And only for a rule that is on: for one that is off, the reason is
      // already stated, and the finding was read as a second cause.
      if (why && state === 'on' && r.regex && lines.length) {
        const re = r.regex()
        if (re) {
          let n = 0
          for (const l of lines) { re.lastIndex = 0; if (re.test(l)) n++ }
          notes.push(n
            ? `Lichborne checked the last ${lines.length} lines of game text and ${n} of them contain${n === 1 ? 's' : ''} text this rule matches`
            : `Lichborne checked the last ${lines.length} lines of game text and none contains text this rule matches, so the game may simply not have sent it`)
        }
      }
      if (rules.fires) {
        const f = rules.fires[r.id]
        notes.push(f && f.fires > 0 ? `has fired ${f.fires} time${f.fires === 1 ? '' : 's'}, last ${Math.max(0, Math.round((now - f.lastFiredAt) / 60_000))} min ago` : 'has not fired since counting began')
      }
      out.push(`- ${r.text} — ${notes.join('; ')}`)
    }
    if (picked.length > LIST_MAX) out.push(`- and ${picked.length - LIST_MAX} more.`)
    // A clash is said in a line of its own: as a note on each rule, a 12B model
    // listed both macros on a key and never said only one of them runs.
    const shown = new Set(listed.map(r => r.id))
    for (const group of health.conflictGroups) {
      if (!group.some(id => shown.has(id))) continue
      const first = rows.find(r => group.includes(r.id) && r.enabled) ?? rows.find(r => group.includes(r.id))
      if (!first) continue
      out.push(`CLASH: ${group.length} ${PLURAL[kind]} use ${kind === 'macro' ? `the key ${first.target}` : `"${clip(first.target, 40)}"`}. Only the first one runs (${first.text}). The other${group.length === 2 ? ' never runs' : 's never run'}. Say this when asked about ${kind === 'macro' ? 'that key' : 'it'}.`)
    }
    const totals = [
      health.brokenIds.length ? `${health.brokenIds.length} broken` : '',
      health.conflictGroups.length ? `${health.conflictGroups.length} conflict${health.conflictGroups.length === 1 ? '' : 's'}` : '',
      health.duplicateGroups.length ? `${health.duplicateGroups.length} set${health.duplicateGroups.length === 1 ? '' : 's'} of duplicates` : '',
    ].filter(Boolean)
    out.push(`Problems Lichborne found in the ${PLURAL[kind]}: ${totals.length ? totals.join(', ') : 'none'}.`)

    // A button that opens the first matching rule of the character's own (the
    // editor command looks in the character's rules), else the kind's list.
    const noun = NOUN[kind]
    if (noun) {
      const own = picked.find(r => !rules.globalIds.has(r.id) && r.target.trim() && !/[\n\r]/.test(r.target))
      if (own) actions.push({ label: `Open "${clip(own.target, 26)}" in the editor`, command: `/${noun} edit "${own.target.replace(/"/g, '\\"')}"`, hint: `Opens this ${kind} in Automations.` })
      else actions.push({ label: `List your ${PLURAL[kind]}`, command: `/${noun} list`, hint: `Lists your ${PLURAL[kind]} in the game window.` })
    }
  }
  if (rules.fires === null && kinds.length) out.push('How often each rule fires is not being counted (Automation Analytics is off; it is switched on in the Automations window).')
  return { text: out.join('\n'), kinds, actions }
}
