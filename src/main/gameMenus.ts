// GameMenus — asks the game what can be done with a clicked name (DESIGN §58).
//
// Wrayth's link-menu protocol, one instance per session:
//   login   game: <updateverbs default="GS4"/>     us: _menu update <timestamp>
//           game: <cmdlist><cli coord= menu= command= menu_cat=/>…</cmdlist> (several
//                 lines on a first fetch), then <cmdtimestamp data='…'/>
//   click   us: _menu #<exist> <digit>
//           game: <menu id="<digit>" path=" in #<container>" …><mi coord=…/>…</menu>
//                 or `I could not find what you were referring to.<nomenu/>`
//
// It sits IN FRONT of StormFrontParser: `takeLine` removes these tags and hands
// back the rest of the line, so the parser never sees them (it used to drop them
// as unknown) and nothing about text, prompts or room state changes.
//
// WHEN WE ASK. GemStone IV answers today. DragonRealms has not been seen to, so
// under `auto` it is asked only once its server has sent one of these tags; until
// then not one byte goes out for a DR character and the menus are exactly
// Lichborne's own. `on` asks regardless.
//
// A request never fails loudly: no answer, no menu, or a dead link all resolve,
// and the player keeps Lichborne's own items.
import type { GameFamily } from '../shared/types'
import { GAME_MENU_DEFAULT, type GameMenuEntry, type GameMenuMode } from '../shared/gameMenus'
import { TAG_PATTERN } from '../shared/xmlTag'
import { decodeEntities, parseTag } from './parser/StormFrontParser'
import type { VerbList } from './verbList'

/** Answers took 0.16 s (median) and at most about 0.4 s in play. */
const REPLY_TIMEOUT_MS = 3_000
const SYNC_TIMEOUT_MS = 10_000
/** After this many requests in a row with no answer, `auto` stops asking. */
const MAX_MISSES = 2
/** Syncs to try per connection before making do with the list we have. */
const MAX_SYNCS = 2

const MENU_TAG_RE = /<(?:menu[\s/>]|nomenu|cmdlist|cmdtimestamp|updateverbs)/i
const MENU_RE = /<menu(?:\s[^<>]*)?\/>|<menu(?:\s[^<>]*)?>.*?<\/menu>/gi
const CMDLIST_RE = /<cmdlist(?:\s[^<>]*)?\/>|<cmdlist(?:\s[^<>]*)?>.*?<\/cmdlist>/gi
const SINGLE_RE = /<(?:cmdtimestamp|updateverbs)(?:\s[^<>]*)?\/?>(?:<\/(?:cmdtimestamp|updateverbs)>)?/gi
const NO_MENU_RE = /(I could not find what you were referring to\.)?\s*<nomenu(?:\s[^<>]*)?\/?>(?:<\/nomenu>)?/i

/** The parts of an `<mi>` we use. */
export interface MenuItemTag { coord?: string; noun?: string; menu_cat?: string; text?: string; cmd?: string }

interface Pending {
  id: string
  exist: string
  noun: string
  timer: ReturnType<typeof setTimeout>
  /** Its menu came and is waiting on the verb list. */
  answered?: boolean
  done(entries: GameMenuEntry[] | null): void
}

interface Deps {
  /** Send to the game with no echo. */
  send(command: string): void
  family(): GameFamily
  verbs(): VerbList
}

const attrsOf = (tag: string): Record<string, string> => {
  const { attrs } = parseTag(tag)
  for (const k of Object.keys(attrs)) attrs[k] = decodeEntities(attrs[k])
  return attrs
}

function tagsIn(xml: string, name: string): Record<string, string>[] {
  return (xml.match(new RegExp(TAG_PATTERN, 'g')) ?? [])
    .filter(t => t.toLowerCase().startsWith(`<${name}`) && parseTag(t).name === name)
    .map(attrsOf)
}

/** Replace the FIRST of each placeholder, in one pass so a value is never re-read. */
function fill(template: string, values: Record<'#' | '@' | '%', string>): string {
  const used = new Set<string>()
  return template.replace(/[#@%]/g, c => {
    if (used.has(c)) return c
    used.add(c)
    return values[c as '#' | '@' | '%']
  }).replace(/\s+/g, ' ').trim()
}

/**
 * A menu answer → rows to show. Wrayth's substitutions:
 *   #  `#` + the clicked id + the menu's `path` (` in #123` for a container's item)
 *   @  the clicked noun
 *   %  the item's own noun. Wrayth prefers the item's `exist`, but that is only ever
 *      a place (` in #123`), and the game refuses the result (Knowledge.md).
 * An item may instead carry its own `text` and `cmd`.
 *
 * `missing` is true when a number wasn't in the verb list. Left out: a verb whose
 * placeholder has no value, and `_` commands, which open one of the game's dialog
 * windows (Lichborne doesn't draw those, so the click would seem to do nothing).
 */
export function resolveMenu(
  items: MenuItemTag[], path: string, clicked: { exist: string; noun: string }, verbs: Pick<VerbList, 'get'>,
): { entries: GameMenuEntry[]; missing: boolean } {
  const entries: GameMenuEntry[] = []
  const seen = new Set<string>()
  let missing = false
  for (const mi of items) {
    let label: string, command: string, cat: string
    if (mi.cmd) {
      command = mi.cmd.trim()
      label = mi.text?.trim() || command
      cat = mi.menu_cat ?? ''
    } else {
      const verb = mi.coord ? verbs.get(mi.coord) : undefined
      if (!verb) { missing = true; continue }
      const other = mi.noun ?? ''
      if ((verb.command.includes('%') && !other) || (verb.command.includes('@') && !clicked.noun)) continue
      command = fill(verb.command, { '#': `#${clicked.exist}${path}`, '@': clicked.noun, '%': other })
      label = fill(verb.menu, { '#': clicked.noun, '@': clicked.noun, '%': other })
      cat = mi.menu_cat ?? verb.cat
    }
    // An empty command or label is how a retired verb is listed.
    if (!command || !label || command.startsWith('_') || seen.has(command)) continue
    seen.add(command)
    entries.push({ label, command, cat: cat.trim() })
  }
  return { entries, missing }
}

export class GameMenus {
  private mode: GameMenuMode | null = null   // null until the window says
  private speaks = false                     // the server has sent one of the tags
  private misses = 0
  private seq = 0
  private pending: Pending[] = []            // oldest first
  private late: string[] = []                // digits we gave up on, still owed an answer; oldest first
  private syncWanted = false                 // <updateverbs> came before the mode did
  private syncs = 0
  private synced = false
  private syncing: { promise: Promise<void>; finish(): void } | null = null

  constructor(private readonly deps: Deps) {}

  /** A new connection, or the end of one: nothing outstanding will be answered. */
  reset(): void {
    for (const p of [...this.pending]) this.settle(p, null)
    this.syncing?.finish()
    this.late = []
    this.speaks = false
    this.misses = 0
    this.syncWanted = false
    this.syncs = 0
    this.synced = false
  }

  /** The player's setting, sent by the session's window when it opens and on change. */
  setMode(mode: GameMenuMode): void {
    this.mode = mode
    this.misses = 0
    if (this.syncWanted && this.enabled) void this.sync()
  }

  private get enabled(): boolean {
    const mode = this.mode ?? GAME_MENU_DEFAULT
    if (mode !== 'auto') return mode === 'on'
    return this.speaks || (this.deps.family() === 'GS4' && this.misses < MAX_MISSES)
  }

  /** The menu for a clicked name; null when the game wasn't asked or didn't answer. */
  request(exist: string, noun: string): Promise<GameMenuEntry[] | null> {
    if (!this.enabled || !/^-?\d{1,20}$/.test(exist)) return Promise.resolve(null)
    this.seq = (this.seq % 9) + 1
    const id = String(this.seq)
    // Ten clicks inside the timeout would reuse a digit: give up on the old one.
    const reused = this.pending.find(p => p.id === id)
    if (reused) this.settle(reused, null)
    this.late = this.late.filter(x => x !== id)
    return new Promise(resolve => {
      const p: Pending = {
        id, exist, noun, done: resolve,
        timer: setTimeout(() => {
          this.misses++
          if (this.misses >= MAX_MISSES) this.speaks = false
          this.settle(p, null)
          this.late.push(id)
        }, REPLY_TIMEOUT_MS),
      }
      this.pending.push(p)
      this.deps.send(`_menu #${exist} ${id}`)
    })
  }

  private settle(p: Pending, entries: GameMenuEntry[] | null): void {
    clearTimeout(p.timer)
    this.pending = this.pending.filter(x => x !== p)
    p.done(entries)
  }

  /**
   * Read and remove the menu tags in a line. Returns what is left for the parser:
   * the same string when there were none, null when nothing else was on the line.
   */
  takeLine(line: string): string | null {
    if (!MENU_TAG_RE.test(line)) return line
    let rest = line
    const take = (re: RegExp, read: (xml: string) => void) => { rest = rest.replace(re, xml => { read(xml); return '' }) }
    take(CMDLIST_RE, xml => this.onList(xml))
    take(SINGLE_RE, xml => {
      if (/^<updateverbs/i.test(xml)) this.onUpdateVerbs(attrsOf(xml))
      else this.onTimestamp(attrsOf(xml).data ?? '')
    })
    take(MENU_RE, xml => { void this.onMenu(xml) })
    // The sentence is the answer to OUR request, so it goes with the tag. One we
    // didn't ask for (another client on the same Lich) keeps its text.
    rest = rest.replace(NO_MENU_RE, (_all, text: string | undefined) => {
      this.answered()
      // The tag carries no id, but answers come in order, so it belongs to the
      // oldest request still owed one, which may be one we stopped waiting for.
      if (this.late.length > 0) { this.late.shift(); return '' }
      const p = this.pending.find(x => !x.answered)
      if (!p) return text ?? ''
      this.settle(p, [])
      return ''
    })
    return rest.trim() ? rest : null
  }

  private answered(): void { this.speaks = true; this.misses = 0 }

  private async onMenu(xml: string): Promise<void> {
    this.answered()
    const head = attrsOf(xml.slice(0, xml.indexOf('>') + 1))
    const p = this.pending.find(x => x.id === head.id)
    // Answers come in order: anything we gave up on before this one is settled too.
    this.late = p ? [] : this.late.slice(this.late.indexOf(head.id) + 1)
    if (!p) return
    // Answered: stop the no-reply clock, but keep the digit until we resolve it.
    clearTimeout(p.timer)
    p.answered = true
    const items = tagsIn(xml, 'mi') as MenuItemTag[]
    const resolve = () => resolveMenu(items, head.path ?? '', p, this.deps.verbs())
    let result = resolve()
    // One command at a time: the list is fetched only after the menu came back,
    // so a click never spends two of the player's type-ahead lines at once.
    if (!this.synced) {
      const sync = this.sync()
      if (result.missing) { await sync; result = resolve() }
    }
    this.settle(p, result.entries)
  }

  // ── The verb list ──────────────────────────────────────────────────────────

  private onUpdateVerbs(attrs: Record<string, string>): void {
    this.answered()
    const verbs = this.deps.verbs()
    verbs.use(attrs.default ?? '')
    if ('clear' in attrs) verbs.clear()
    this.synced = false
    this.syncs = 0
    // At login this arrives before the window has mounted and sent the setting.
    this.syncWanted = true
    if (this.mode !== null && this.enabled) void this.sync()
  }

  private sync(): Promise<void> {
    if (this.syncing) return this.syncing.promise
    if (this.syncs >= MAX_SYNCS) return Promise.resolve()
    this.syncs++
    this.syncWanted = false
    let resolve = () => {}
    const promise = new Promise<void>(r => { resolve = r })
    const timer = setTimeout(() => this.syncing?.finish(), SYNC_TIMEOUT_MS)
    this.syncing = { promise, finish: () => { clearTimeout(timer); this.syncing = null; resolve() } }
    this.deps.send(`_menu update ${this.deps.verbs().timestamp}`)
    return promise
  }

  private onList(xml: string): void {
    this.answered()
    const verbs = this.deps.verbs()
    for (const a of tagsIn(xml, 'cli')) {
      if (a.coord) verbs.put(a.coord, { menu: a.menu ?? '', command: a.command ?? '', cat: a.menu_cat ?? '' })
    }
  }

  private onTimestamp(data: string): void {
    this.answered()
    // Only the end of OUR sync may move the timestamp: another client's sync
    // starts from its own, so the entries between the two never reached us.
    if (!this.syncing) return
    if (/^[\w.]{1,100}$/.test(data)) {
      this.synced = true
      this.deps.verbs().stamp(data)
    }
    this.syncing.finish()
  }
}
