// Da'Maps — the name, and the forage notes.
//
// FORAGE NOTES: a small store, on this computer, of what a player has FOUND
// when foraging in a room. `daMapsObserveCommand` / `daMapsObserveLine`
// (called from GameWindow for every command sent and every main-stream line)
// catch a FORAGE and its result; the find is filed under the Lich room the
// Graph map last resolved for that character (`daMapsSetRoom`, from MapPanel).
// The Graph map shows them as a "Foraged" row on the room's card, with Clear
// finds. The idea and the first version are Damiza's (Da'Maps, v1.1.2).
//
// Until v1.2.0 this file was also the Da'Maps view's data layer (its room
// model, Lich-tag categories and label placement); that view is gone, and her
// maps are drawn by the Graph map (damapZones.ts).

/** The display name, kept in one place. */
export const DA_MAPS_NAME = "Da'Maps"

// ── Observations: forage finds, seen by players ───────────────────────────────
// (Mana is not kept here.)

export interface ForageFind  { n: number; at: number }
export interface DaObservations {
  forage: Record<string, Record<string, ForageFind>>            // by Lich room id → item
}

const OBS_KEY = 'lichborne.damaps.observations.v1'
export const DA_OBS_EVENT = 'lichborne:damaps-observed'

let obsCache: DaObservations | null = null

export function loadObservations(): DaObservations {
  if (obsCache) return obsCache
  try {
    const raw = localStorage.getItem(OBS_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    obsCache = {
      forage: parsed?.forage && typeof parsed.forage === 'object' ? parsed.forage : {},
    }
    // Mana readings stored by earlier test builds are dropped.
    if (parsed && 'mana' in parsed) localStorage.setItem(OBS_KEY, JSON.stringify(obsCache))
  } catch {
    obsCache = { forage: {} }
  }
  return obsCache!
}

function saveObservations(o: DaObservations): void {
  obsCache = o
  try { localStorage.setItem(OBS_KEY, JSON.stringify(o)) } catch { /* quota — keep in memory */ }
  try { document.dispatchEvent(new CustomEvent(DA_OBS_EVENT)) } catch { /* no DOM */ }
}

export function recordForage(roomId: number, item: string): void {
  const o = loadObservations()
  const key = item.trim().toLowerCase()
  if (!key) return
  const room = { ...(o.forage[roomId] ?? {}) }
  room[key] = { n: (room[key]?.n ?? 0) + 1, at: Date.now() }
  saveObservations({ ...o, forage: { ...o.forage, [roomId]: room } })
}

/** Forget what FORAGE found in one room (the room card's Clear). */
export function clearForage(roomId: number): void {
  const o = loadObservations()
  if (!o.forage[roomId]) return
  const forage = { ...o.forage }
  delete forage[roomId]
  saveObservations({ ...o, forage })
}

// ── Capture from the game stream ──────────────────────────────────────────────
//
// GameWindow calls `daMapsObserveCommand` for every command it sends and
// `daMapsObserveLine` for every main-stream line. Both return at once unless
// this character has the Graph map open (a room set by `daMapsSetRoom`, which
// MapPanel does only while Graph is the view, and never for GemStone), and the line
// check also needs a FORAGE sent in the last 10 seconds. The room a find belongs
// to is the one the map last resolved. The FORAGE wording is a
// first guess; verify against real output and adjust FORAGE_FIND_RE if needed.

// Per character, the room each open map reported, keyed by the map view
// that reported it: a character can have the map open twice (a panel and the
// Maps window), and closing one must not stop the capture for the other.
const roomsByChar   = new Map<string, Map<object, number | null>>()
const pendingForage = new Map<string, { at: number; item: string }>()
const WINDOW_MS = 10_000

/**
 * A map view (`owner`, any stable object) reports the Lich room this
 * character stands in, or null when the room isn't known; `undefined` means
 * that view closed.
 */
export function daMapsSetRoom(character: string, owner: object, roomId: number | null | undefined): void {
  let m = roomsByChar.get(character)
  if (roomId === undefined) {
    if (!m) return
    m.delete(owner)
    if (!m.size) roomsByChar.delete(character)
    return
  }
  if (!m) { m = new Map(); roomsByChar.set(character, m) }
  m.delete(owner)        // re-insert so the newest report is last
  m.set(owner, roomId)
}

/** The room the most recent report put this character in, if any. */
function currentRoomOf(character: string): number | null {
  const m = roomsByChar.get(character)
  if (!m) return null
  let id: number | null = null
  for (const v of m.values()) id = v
  return id
}

export function daMapsObserveCommand(character: string, cmd: string): void {
  if (!roomsByChar.has(character)) return   // the map isn't open for this character
  const c = cmd.trim().toLowerCase()
  const f = /^forag(?:e|)\b\s*(.*)$/.exec(c)
  if (f) pendingForage.set(character, { at: Date.now(), item: f[1].trim() })
}

const FORAGE_FIND_RE = /\b(?:find|found|manage to find|come up with|gather)\s+(?:a|an|some|several)\s+([a-z][a-z' -]{1,40}?)(?=[.!,]|\s+(?:and|which|that|among|in|from)\b)/i
const FORAGE_FAIL_RE = /\b(?:unable to find|fail to find|find nothing|don't find|do not find)\b/i

export function daMapsObserveLine(character: string, line: string): void {
  const f = pendingForage.get(character)
  if (f !== undefined) {
    const now = Date.now()
    if (now - f.at > WINDOW_MS) { pendingForage.delete(character); return }
    if (FORAGE_FAIL_RE.test(line)) { pendingForage.delete(character); return }
    const m = FORAGE_FIND_RE.exec(line)
    if (m) {
      const room = currentRoomOf(character)
      if (room !== null) recordForage(room, m[1])
      pendingForage.delete(character)
    }
  }
}
