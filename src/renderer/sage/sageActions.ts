// Sage's actions — what a click on something Sage shows may do (v2.0.0, DESIGN §10; pure, harnessed).
//
// EVERY ACTION IS A COMMAND. A button under an answer, a command in the
// answer's own words and a clickable source are all one thing: a line the
// player could have typed. That keeps three rules in one place:
//   - a Lichborne slash command is checked against the registry before it is
//     offered (sageVerify.checkCommand), so Sage can't offer one that doesn't
//     exist;
//   - a slash command that only OPENS or SHOWS something (SlashCommandSpec
//     .shows) runs on the click. Sekmeht's call, 2026-12-25: a click is the
//     player's own action, and such a command changes nothing and sends
//     nothing to the game;
//   - everything else (a game command, a Lich script, a slash command that
//     changes a rule or a setting) is TYPED into the command bar and stops
//     there. Sage never sends anything to the game (DESIGN §32, guardrail #1).
//
// So adding a slash command that opens a window also gives Sage a new thing it
// can do, with no code here.
//
// Buttons under an answer are built by Lichborne from the DATA it gathered
// (sageSources.ts), never from the model's wording: "Walk to the bank" is there
// because the map data had a bank, whatever the model wrote.
import { parseSlash, commandShows } from '../slashCommands'

/** One button under an answer, or the click on a source. */
export interface SageAction {
  /** The button's words: "Walk to First Provincial Bank". */
  label: string
  /** The line it stands for: `;go2 1900`, `/guide maps`. */
  command: string
  /** More for the tooltip: the room's name, what the command does. */
  hint?: string
}

/** At most this many buttons under one answer. */
export const SAGE_ACTIONS_MAX = 4

// A command still holding a placeholder ("/guide <topic>", "/panel open [name]")
// is a pattern to fill in, not something to run.
const PLACEHOLDER = /<[^<>\n]{1,40}>|\[[a-z][^\][\n]{0,40}\]/i

/**
 * What a click on this command does: 'run' it now (a valid Lichborne command
 * that only opens or shows something), or 'type' it into the command bar.
 * Anything not provably safe to run is typed.
 */
export function commandKind(command: string): 'run' | 'type' {
  const cmd = command.trim()
  if (!cmd.startsWith('/') || cmd.startsWith('//') || PLACEHOLDER.test(cmd)) return 'type'
  const p = parseSlash(cmd)
  return !p.error && p.cmd && p.parsed && commandShows(p.cmd, p.parsed) ? 'run' : 'type'
}

/** The tooltip for a command's button, saying which of the two it is. */
export function commandTip(command: string): string {
  const cmd = command.trim()
  if (commandKind(cmd) === 'run') {
    const what = parseSlash(cmd).cmd?.description ?? ''
    return `Run ${cmd} now${what ? ` (${what})` : ''}. It only opens or shows something: nothing is sent to the game, and no rule or setting changes.`
  }
  return 'Put this in the command bar. It is typed for you, not sent: press Enter there to send it.'
}

/** Actions as loaded from a saved chat: every field rebuilt (pitfall #121). */
export function coerceActions(raw: unknown): SageAction[] {
  if (!Array.isArray(raw)) return []
  const out: SageAction[] = []
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue
    const x = a as Record<string, unknown>
    if (typeof x.label !== 'string' || typeof x.command !== 'string' || !x.label.trim() || !x.command.trim()) continue
    out.push({
      label: x.label.slice(0, 80),
      command: x.command.slice(0, 200),
      ...(typeof x.hint === 'string' && x.hint ? { hint: x.hint.slice(0, 200) } : {}),
    })
    if (out.length >= SAGE_ACTIONS_MAX) break
  }
  return out
}

/** Join action lists, dropping a repeated command, up to the cap. */
export function mergeActions(...lists: (SageAction[] | undefined)[]): SageAction[] {
  const out: SageAction[] = []
  const seen = new Set<string>()
  for (const list of lists) {
    for (const a of list ?? []) {
      const key = a.command.trim().toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(a)
      if (out.length >= SAGE_ACTIONS_MAX) return out
    }
  }
  return out
}
