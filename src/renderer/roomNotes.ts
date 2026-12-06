// Room notes — your own words about a room on the map (v1.2.0, Sekmeht)
//
// A player can type a note for any room on the Graph map ("moon gate here on
// Tuesdays", "ask Dakkan for the key first"); it shows in the map's side panel
// under Notes and as a line on the room's card.
//
// STORAGE: app-wide, in `_shared.yaml` (`SharedProfile.roomNotes`). A room is
// part of the world, not of a character, so one note serves every character
// (the map's forage notes are app-wide for the same reason). localStorage
// (`lichborne.roomNotes`) is the working copy; `buildSharedProfile` reads it
// fresh on every save, so a note typed in any window reaches the file with no
// cross-window sync of its own. A same-window event and the `storage` event
// tell open maps to redraw. It is a Transfer category ("Room notes"), merged
// note by note: the newer of two notes for one room is kept.
//
// THE KEY says which room. When Lich knows the room it is `lich:<id>`, Lich's
// own room id: the same room then carries the same note on Da'Maps' maps and
// on Genie's. A room Lich doesn't know has no number that means anything
// outside its map, so its key is `<set>:<zone id>:<room id>` and the note
// belongs to that drawing of it.
//
// No slash command, by decision: a note is typed about a room you are pointing
// at, and the map is where that happens (recorded in DESIGN §19.20).

import { safeSetItem } from './characterScope'

const KEY = 'lichborne.roomNotes'
export const ROOM_NOTES_EVENT = 'lichborne:room-notes-changed'

/** A note can be long, but it is a note, not a document. */
export const ROOM_NOTE_MAX = 2000

export interface RoomNote { text: string; at: number }
export type RoomNotes = Record<string, RoomNote>

/** The storage key for a room: Lich's id when it has one, else the map's own. */
export function roomNoteKey(room: { lichId?: number | null; set: 'damaps' | 'genie'; zoneId: string; nodeId: number }): string {
  return room.lichId != null ? `lich:${room.lichId}` : `${room.set}:${room.zoneId}:${room.nodeId}`
}

/** Keep only real notes under real keys. Rebuilds, so it is the ONE place a
 *  stored map is trusted (a hand-edited YAML, an older file; pitfall #121). */
export function coerceRoomNotes(raw: unknown): RoomNotes {
  const out: RoomNotes = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k.trim() || !v || typeof v !== 'object') continue
    const o = v as Record<string, unknown>
    const text = typeof o.text === 'string' ? o.text.slice(0, ROOM_NOTE_MAX) : ''
    if (!text.trim()) continue
    out[k] = { text, at: typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0 }
  }
  return out
}

// The parsed notes, with the exact stored text they came from. Every read
// compares that text first (one string compare), so the copy can never be
// stale, whoever wrote the key: this module, another window, a profile load
// that cleared localStorage. Parsing happens only when the text changed.
let cache: { raw: string | null; notes: RoomNotes } | null = null
/** Tell open maps a note changed. Never throws: a store must work where there
 *  is no window to tell (a harness, a worker). */
function announce(): void {
  try { window.dispatchEvent(new Event(ROOM_NOTES_EVENT)) } catch { /* no window */ }
}
try {
  // Another window wrote a note: read again next time, and redraw.
  window.addEventListener('storage', e => { if (e.key === KEY) announce() })
} catch { /* no window */ }

export function loadRoomNotes(): RoomNotes {
  let raw: string | null = null
  try { raw = localStorage.getItem(KEY) } catch { /* no storage: no notes */ }
  if (cache && cache.raw === raw) return cache.notes
  let notes: RoomNotes = {}
  try { notes = coerceRoomNotes(JSON.parse(raw ?? 'null')) } catch { /* unreadable: no notes */ }
  cache = { raw, notes }
  return notes
}

/** Write the whole map (profile load, Transfer). No profile save is scheduled:
 *  the caller is the profile code. False when the store refused it (full). */
export function storeRoomNotes(notes: RoomNotes): boolean {
  const ok = safeSetItem(KEY, JSON.stringify(coerceRoomNotes(notes)))
  // Nothing changed when the store refused it: telling the editors would make
  // them reload the old text over what was just typed.
  if (ok) announce()
  return ok
}

const noteAt = (notes: RoomNotes, key: string | undefined): string =>
  key && Object.prototype.hasOwnProperty.call(notes, key) ? notes[key].text : ''

/** A room's note. `oldKey` is where the note was filed before the room had a
 *  Lich id (its map's own key): a "?" room that Lich's map later learns keeps
 *  the note typed while it was unknown, instead of losing sight of it. */
export function getRoomNote(key: string, oldKey?: string): string {
  const notes = loadRoomNotes()
  return noteAt(notes, key) || noteAt(notes, oldKey)
}

/** Set, change or (with empty text) remove one room's note. A note still under
 *  `oldKey` is moved to `key` by the same write. Returns whether anything was
 *  stored, so the caller schedules a profile save only then. */
export function setRoomNote(key: string, text: string, oldKey?: string): boolean {
  const next = text.slice(0, ROOM_NOTE_MAX)
  const notes = loadRoomNotes()
  // The old key's note is moved only when it is the one being shown (the new
  // key has none). With notes under both, the old one is left alone: it is
  // hidden, and an edit of the shown one mustn't delete it unseen.
  const had = noteAt(notes, key), old = oldKey && oldKey !== key && !had ? noteAt(notes, oldKey) : ''
  if (!old && (next.trim() ? next === had : !had)) return false
  const out = { ...notes }
  if (next.trim()) out[key] = { text: next, at: Date.now() }
  else delete out[key]
  if (old && oldKey) delete out[oldKey]
  return storeRoomNotes(out)
}

/** Transfer: notes coming in are added; where both sides have a note for a
 *  room, the newer one is kept. Returns the merged map and how many changed. */
export function mergeRoomNotes(mine: RoomNotes, incoming: RoomNotes): { notes: RoomNotes; changed: number } {
  const notes = { ...mine }
  let changed = 0
  for (const [k, n] of Object.entries(incoming)) {
    const cur = Object.prototype.hasOwnProperty.call(notes, k) ? notes[k] : undefined
    if (cur && (cur.text === n.text || cur.at >= n.at)) continue
    notes[k] = n
    changed++
  }
  return { notes, changed }
}
