// The game's verb list (`<cmdlist>`), kept on disk so a login only fetches what
// changed. DESIGN §58.2.
//
// A menu answer names its verbs by number (`<mi coord="2524,1613"/>`); this list
// turns the number into a label and a command. The game sends the whole list
// once (997 entries, about 80 KB) and after that only what is newer than the
// timestamp we report.
//
// ONE FILE PER GAME CODE: Prime, Test and Shattered each keep their own
// timestamp, so a shared list would be asked for with the wrong one and miss
// verbs. Characters on the same game share one list.
//
// It is a CACHE: a file that can't be read is just fetched again.
import * as fs from 'fs'
import * as path from 'path'
import { writeFileAtomic } from './atomicWrite'

const FORMAT_VERSION = 1
/** What to send when we have nothing: the game answers with the whole list. */
const NO_TIMESTAMP = '0'

export interface Verb { menu: string; command: string; cat: string }

export class VerbList {
  timestamp = NO_TIMESTAMP
  /** The list's name from `<updateverbs default="GS4"/>`. */
  set = ''
  private verbs = new Map<string, Verb>()

  constructor(private readonly file: string | null) { this.load() }

  get size(): number { return this.verbs.size }
  get(coord: string): Verb | undefined { return this.verbs.get(coord) }
  put(coord: string, verb: Verb): void { this.verbs.set(coord, verb) }

  clear(): void {
    this.verbs.clear()
    this.timestamp = NO_TIMESTAMP
  }

  /** The game switched to another list: the old one's timestamp means nothing to it. */
  use(set: string): void {
    if (set === this.set) return
    if (this.set) this.clear()
    this.set = set
  }

  /** A sync finished. Only now is the file written, so a list cut short by a
   *  disconnect keeps its old timestamp and is fetched again. */
  stamp(timestamp: string): void {
    this.timestamp = timestamp
    if (!this.file) return
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      writeFileAtomic(this.file, JSON.stringify({
        formatVersion: FORMAT_VERSION, set: this.set, timestamp, verbs: Object.fromEntries(this.verbs),
      }))
    } catch (err) { console.error('[game-menus] could not save the verb list:', err) }
  }

  private load(): void {
    if (!this.file) return
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      // The timestamp is sent to the game as part of a command, so a file that
      // holds anything but the shape the game gives is treated as no list.
      if (d?.formatVersion !== FORMAT_VERSION || typeof d.timestamp !== 'string' || !/^[\w.]{1,100}$/.test(d.timestamp) || !d.verbs) return
      for (const [coord, v] of Object.entries(d.verbs as Record<string, Partial<Verb>>)) {
        if (typeof v?.menu !== 'string' || typeof v.command !== 'string') continue
        this.verbs.set(coord, { menu: v.menu, command: v.command, cat: typeof v.cat === 'string' ? v.cat : '' })
      }
      if (this.verbs.size === 0) return
      this.timestamp = d.timestamp
      this.set = typeof d.set === 'string' ? d.set : ''
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[game-menus] verb list unreadable, fetching it again:', err)
    }
  }
}

const lists = new Map<string, VerbList>()

/** The one list for a game code. */
export function verbListFor(dir: string, game: string): VerbList {
  const key = game.toUpperCase().replace(/[^A-Z0-9]/g, '') || 'UNKNOWN'
  let list = lists.get(key)
  if (!list) lists.set(key, list = new VerbList(path.join(dir, `${key}.json`)))
  return list
}
