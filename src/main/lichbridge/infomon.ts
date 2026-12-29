// DRInfomon read — one silent Lich query for what only Lich holds in memory (v2.0.0, DESIGN §10; electron-free, harnessed).
//
// Lich's DRInfomon keeps the character's sheet (DRStats), every skill's ranks
// and learning (DRSkill), the spells it knows (DRSpells), who and what is in
// the room (DRRoom) and the bank balances it has seen (DRBanking) in memory.
// Nothing pushes them to a front end, but a quiet exec script can read them
// (Sekmeht, 2026-12-25: `;e echo DRSkill.getrank('Athletics')` → `[exec1: 1750]`).
// This file builds that ONE fixed query and reads its reply. LichBridge sends
// it and hides the reply line; Sage asks for it when a question needs it.
//
// Rules:
//   - The Ruby is fixed text written here. Nothing a model or a player typed
//     is ever put into it: an exec runs with the player's own rights.
//   - It only READS. It sets nothing, saves nothing and sends nothing to the game.
//   - `hide_me` first, so the exec never shows in the Lich Scripts list: the
//     feed waits 0.1 s before sending and sends only a list that changed
//     (lich-5 script_list_feed.rb SETTLE), and this script is gone by then.
//   - The reply is one line, `LBQ <nonce> <base64 JSON>`, written with
//     `_respond` (no mono wrapper, lich-5 global_defs.rb), so it can carry any
//     character and nothing in it reaches the XML parser.
//   - Nothing in it may wait, load a file or send a command. `Room.current`
//     loads the whole map from disk when it isn't loaded yet (map_dr.rb), so
//     it is asked only when `Map.loaded?`. The reply must beat a 4 s timeout.
//   - DragonRealms only: GemStone's Infomon is a different set of objects.
import type { InfomonData, InfomonSkill } from '../../shared/types'

/** The reply line. A `!` before the payload marks an error inside Lich. */
export const INFOMON_LINE_RE = /^\s*LBQ ([0-9a-f]{12}) (!?)([A-Za-z0-9+/=]*)\s*$/

/** The Ruby after `;eq `. One line; `nonce` is 12 hex digits we made ourselves. */
export function infomonRuby(nonce: string): string {
  if (!/^[0-9a-f]{12}$/.test(nonce)) throw new Error('infomon: bad nonce')
  const stats = ['race', 'guild', 'gender', 'age', 'circle', 'strength', 'stamina', 'reflex', 'agility', 'intelligence',
    'wisdom', 'discipline', 'charisma', 'favors', 'tdps', 'luck', 'encumbrance', 'native_mana']
  return [
    'hide_me;',
    'begin;',
    `rm = ((Map.loaded? ? Room.current : nil) rescue nil);`,
    `d = { 'v' => 1,`,
    `'stats' => { ${stats.map(k => `'${k}' => DRStats.${k}`).join(', ')} },`,
    // name, ranks, percent to the next rank, mindstate 0-34, skillset, ranks gained this session
    `'skills' => DRSkill.list.map { |s| [s.name, s.rank, s.percent, s.exp, s.skillset, (s.current && s.baseline ? (s.current - s.baseline).round(2) : 0)] },`,
    `'rexp' => [DRSkill.rested_exp_stored, DRSkill.rested_exp_usable, DRSkill.rested_exp_refresh],`,
    `'mods' => DRSkill.exp_modifiers,`,
    `'balance' => DRStats.balance,`,
    `'spells' => DRSpells.known_spells.keys, 'feats' => DRSpells.known_feats.keys,`,
    `'slivers' => DRSpells.slivers, 'stellar' => DRSpells.stellar_percentage,`,
    // Each of these in its own rescue: a missing piece must not lose the rest.
    `'room' => ({ 'id' => (rm ? rm.id : nil), 'loc' => (rm ? rm.location : nil), 'tags' => (rm ? rm.tags.to_a : nil), 'outside' => (rm ? rm.outside? : nil), 'npcs' => DRRoom.npcs, 'dead' => DRRoom.dead_npcs, 'pcs' => DRRoom.pcs,`,
    `'prone' => DRRoom.pcs_prone, 'sitting' => DRRoom.pcs_sitting, 'group' => DRRoom.group_members, 'objs' => DRRoom.room_objs } rescue nil),`,
    // Bank balances are read from Lich's database (town => copper).
    `'banks' => (DRBanking.my_accounts rescue nil),`,
    // Every running script, hidden ones too (Script.list), without this exec:
    // name, paused, hidden, and the start of what it was started with.
    `'scripts' => (Script.list.reject { |s| s == Script.current }.map { |s| [s.name, s.paused? ? 1 : 0, s.hidden ? 1 : 0, s.vars[0].to_s[0, 60]] } rescue nil),`,
    `'lich' => (LICH_VERSION rescue nil) };`,
    `_respond('LBQ ${nonce} ' + [JSON.generate(d)].pack('m0'));`,
    `rescue StandardError, ScriptError => e;`,
    `_respond('LBQ ${nonce} !' + [e.message.to_s[0, 200]].pack('m0'));`,
    'end',
  ].join(' ')
}

const num = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : undefined
const str = (v: unknown): string | undefined => typeof v === 'string' && v.trim() ? v.trim() : undefined
const names = (v: unknown, max: number): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()).slice(0, max) : []

/** A { name => number } hash, kept only where both halves are what they should be. */
function numbers(v: unknown, max: number): Record<string, number> {
  const out: Record<string, number> = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [k, n] of Object.entries(v as Record<string, unknown>).slice(0, max)) {
    if (k.trim() && typeof n === 'number' && Number.isFinite(n)) out[k.trim()] = n
  }
  return out
}

/**
 * A reply's payload → the data, or null when it is an error, not JSON, or not
 * our shape. Every field is checked: this text came through a script runtime,
 * and whatever is kept is later shown to a model as fact.
 */
export function decodeInfomon(base64: string, isError = false): InfomonData | null {
  if (isError) return null
  let raw: unknown
  try { raw = JSON.parse(Buffer.from(base64, 'base64').toString('utf8')) } catch { return null }
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (o.v !== 1) return null
  const s = (o.stats && typeof o.stats === 'object' ? o.stats : {}) as Record<string, unknown>
  const skills: InfomonSkill[] = []
  if (Array.isArray(o.skills)) {
    for (const row of o.skills.slice(0, 200)) {
      if (!Array.isArray(row)) continue
      const name = str(row[0]); const rank = num(row[1])
      if (!name || rank === undefined) continue
      skills.push({ name, rank, percent: num(row[2]) ?? 0, mindstate: num(row[3]) ?? 0, skillset: str(row[4]) ?? '', gained: num(row[5]) ?? 0 })
    }
  }
  const rexp = Array.isArray(o.rexp) ? o.rexp : []
  const room = o.room && typeof o.room === 'object' ? o.room as Record<string, unknown> : null
  const stat: Record<string, number> = {}
  for (const k of ['strength', 'stamina', 'reflex', 'agility', 'intelligence', 'wisdom', 'discipline', 'charisma']) {
    const v = num(s[k])
    // DRStats starts every stat at 0 until an INFO has been read.
    if (v !== undefined && v > 0) stat[k] = v
  }
  return {
    race: str(s.race), guild: str(s.guild), gender: str(s.gender),
    age: num(s.age) || undefined, circle: num(s.circle) || undefined,
    stats: stat,
    favors: num(s.favors), tdps: num(s.tdps), luck: num(s.luck),
    encumbrance: str(s.encumbrance), nativeMana: str(s.native_mana),
    skills,
    restedStoredSec: num(rexp[0]), restedUsableSec: num(rexp[1]), restedRefreshSec: num(rexp[2]),
    expModifiers: numbers(o.mods, 100),
    balance: num(o.balance),
    room: room ? {
      lichId: num(room.id),
      location: str(room.loc), tags: names(room.tags, 30),
      outside: typeof room.outside === 'boolean' ? room.outside : undefined,
      npcs: names(room.npcs, 60), deadNpcs: names(room.dead, 60), pcs: names(room.pcs, 80),
      pcsProne: names(room.prone, 80), pcsSitting: names(room.sitting, 80),
      groupMembers: names(room.group, 40), objects: names(room.objs, 60),
    } : undefined,
    banks: numbers(o.banks, 40),
    scripts: Array.isArray(o.scripts)
      ? o.scripts.slice(0, 80).flatMap(row => Array.isArray(row) && str(row[0])
          ? [{ name: str(row[0])!, paused: row[1] === 1, hidden: row[2] === 1, args: (str(row[3]) ?? '').slice(0, 60) }] : [])
      : undefined,
    lichVersion: str(o.lich),
    knownSpells: names(o.spells, 300), knownFeats: names(o.feats, 100),
    slivers: o.slivers === true,
    stellarPercent: num(o.stellar),
  }
}
