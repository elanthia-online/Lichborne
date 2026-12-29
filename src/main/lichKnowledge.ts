// Lich knowledge — reads what dr-scripts' data files KNOW, for Sage (v2.0.0, DESIGN §10.10)
//
// The sibling of lichMapData.ts. That file turns `{Lich}/scripts/data/base-*.yaml`
// into places (a name and its rooms) for the map. This one reads the facts that
// have no room, or more than a room: which remedy treats which body part, what a
// recipe takes, what a script setting does, which spell belongs to which guild.
// `LICH_DATA_FILES` (shared/lichKnowledge.ts) lists every file and what is taken.
//
// Rules, the same as the map reader's:
//   - Read-only. Lichborne never writes in Lich's folders.
//   - TOLERANT. Every reader takes `unknown` and keeps only the shapes it
//     recognises: a new key or a reshaped entry costs that entry, never the
//     file, and a file that won't load costs only its own section. MISSING and
//     BROKEN are reported differently (pitfall #197).
//   - Ruby (Psych, YAML 1.1) files: the 1.1 schema plus the merge tag, and
//     `json: true` so a repeated key keeps the last value as Ruby does
//     (pitfall #201).
//   - Read only when a question needs it, one file per turn of the event loop,
//     and cached until a file's size or time changes.
//   - No electron imports, so a plain-node harness can run it.
import * as fs from 'fs'
import * as path from 'path'
import * as yaml from 'js-yaml'
import {
  emptyKnowledge, type KnowFile, type KnowledgeResult, type LichKnowledge, type KnowTown, type KnowService, type KnowRemedySet,
  type KnowSetting, type KnowRecipe, type KnowIngredient, type KnowSpell, type KnowSteal, type KnowTheurgyTown,
} from '../shared/lichKnowledge'

const SCHEMA = yaml.YAML11_SCHEMA.withTags(yaml.mergeTag)

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | undefined => typeof v === 'string' && v.trim() ? v.trim() : undefined
const num = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : undefined
const strs = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()) : []

/** A Lich room id from a YAML value, or null. */
function toId(v: unknown): number | null {
  if (typeof v === 'number') return Number.isInteger(v) && v > 0 ? v : null
  if (typeof v === 'string' && /^\d[\d_]*$/.test(v.trim())) { const n = Number(v.replace(/_/g, '')); return n > 0 ? n : null }
  return null
}
function toIds(v: unknown): number[] {
  if (!Array.isArray(v)) return []
  const out: number[] = []
  for (const e of v) { const id = toId(e) ?? (isObj(e) ? toId(e.id) : null); if (id != null) out.push(id) }
  return out
}
const pretty = (k: string): string => {
  const s = k.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

// ── base-town.yaml ───────────────────────────────────────────────────────────
// Room lists scripts wander through: counted in the registry's `leftOut`, not listed.
const TOWN_SKIP = new Set(['attunement_rooms', 'perceive_health_rooms', 'wandering_npcs'])
const ATTRIBUTES = new Set(['strength', 'agility', 'discipline', 'intelligence', 'wisdom', 'reflex', 'charisma', 'stamina'])
const SERVICE_NAME: Record<string, string> = {
  deposit: 'Bank', npc_empath: 'NPC empath', gemshop: 'Gem shop', premium_gemshop: 'Premium gem shop', pawnshop: 'Pawn shop',
  nexus: 'Town center', exchange: 'Money exchange', locksmithing: 'Locksmith', thief_bin: 'Thief bin', almsbox: 'Alms box',
}

function readTowns(doc: unknown): KnowTown[] {
  if (!isObj(doc)) return []
  const towns: KnowTown[] = []
  for (const [name, t] of Object.entries(doc)) {
    if (!isObj(t)) continue
    const town: KnowTown = { name, currency: str(t.currency), services: [], leaders: [], attributes: [] }
    for (const [key, v] of Object.entries(t)) {
      if (key === 'currency' || TOWN_SKIP.has(key)) continue
      if (ATTRIBUTES.has(key)) {
        const room = isObj(v) ? toId(v.outer_room) ?? toId(v.inner_room) : null
        if (room != null) town.attributes.push({ name: key, room })
        continue
      }
      if (key === 'guild_leaders') {
        if (isObj(v)) for (const [guild, l] of Object.entries(v)) {
          const room = isObj(l) ? toId(l.id) : null
          if (room != null) town.leaders.push({ guild, npc: isObj(l) ? str(l.name) : undefined, room })
        }
        continue
      }
      const svc = (rooms: number[], more: Partial<KnowService> = {}): void => {
        if (rooms.length) town.services.push({ key, name: SERVICE_NAME[key] ?? pretty(key), rooms: [...new Set(rooms)], ...more })
      }
      if (isObj(v)) {
        const id = toId(v.id)
        if (id != null) svc([id], { npc: str(v.name), fee: num(v.fee) })
      } else if (Array.isArray(v)) {
        // A list of NPCs each with a room (repairers), or a bare list of rooms.
        const npcs = v.filter(isObj).map(e => str(e.name)).filter((x): x is string => !!x)
        svc(toIds(v), npcs.length ? { npc: npcs.join(', ') } : {})
      }
    }
    if (town.currency || town.services.length || town.leaders.length) towns.push(town)
  }
  return towns
}

// ── base-herbs.yaml / base-remedies.yaml ─────────────────────────────────────
function remedySets(doc: unknown, group: 'external' | 'scars'): KnowRemedySet[] {
  const root = isObj(doc) && isObj(doc.remedies) ? doc.remedies[group] : null
  if (!isObj(root)) return []
  return Object.entries(root).map(([part, list]) => ({ part, items: strs(list) })).filter(s => s.items.length > 0)
}

// ── base-help.yaml ───────────────────────────────────────────────────────────
function readSettings(doc: unknown): KnowSetting[] {
  if (!isObj(doc)) return []
  const out: KnowSetting[] = []
  for (const [name, v] of Object.entries(doc)) {
    if (!isObj(v)) continue
    // The file itself spells the key "decription" in places.
    const description = str(v.description) ?? str(v.decription)
    const specific = isObj(v.specific_descriptions)
      ? Object.entries(v.specific_descriptions).map(([script, text]) => ({ script, text: str(text) ?? '' })).filter(s => s.text)
      : []
    if (!description && !specific.length) continue
    const example = v.example == null ? undefined : typeof v.example === 'string' ? v.example.trim() : JSON.stringify(v.example)
    out.push({ name, description: description ?? '', example: example || undefined, scripts: strs(v.referenced_by), specific })
  }
  return out
}

// ── base-recipes.yaml / base-ingredients.yaml / base-crafting.yaml ───────────
function readRecipes(doc: unknown): KnowRecipe[] {
  const list = isObj(doc) ? doc.crafting_recipes : null
  if (!Array.isArray(list)) return []
  const out: KnowRecipe[] = []
  for (const r of list) {
    if (!isObj(r)) continue
    const name = str(r.name), craft = str(r.type)
    if (!name || !craft) continue
    const sigils = [r.enchant_stock1_name, r.enchant_stock2_name, r.enchant_stock3_name, r.enchant_stock4_name].map(str).filter((x): x is string => !!x)
    out.push({
      name, noun: str(r.noun) ?? '', craft, chapter: num(r.chapter), volume: num(r.volume), workOrder: r.work_order === true,
      parts: strs(r.part), material: str(r.material), container: str(r.container),
      herbs: [r.herb1, r.herb2, r.herb3].map(str).filter((x): x is string => !!x),
      liquid: str(r.liquid), catalyst: str(r.catalyst), sigils, ...(r.instructions === true ? { instructions: true } : {}),
    })
  }
  return out
}

const INGREDIENT_FIELDS = new Set(['name', 'output', 'ranks', 'full_name', 'output_full_name'])
function readIngredients(doc: unknown): KnowIngredient[] {
  const list = isObj(doc) ? doc.ingredients : null
  if (!Array.isArray(list)) return []
  const out: KnowIngredient[] = []
  for (const e of list) {
    if (!isObj(e)) continue
    const name = str(e.name)
    if (!name) continue
    // Every other key is a town with the room to get it in.
    const rooms = Object.entries(e).filter(([k]) => !INGREDIENT_FIELDS.has(k))
      // The file spells one key "Crosing".
      .map(([town, v]) => ({ town: town === 'Crosing' ? 'Crossing' : town, room: toId(v) })).filter((x): x is { town: string; room: number } => x.room != null)
    out.push({ name, output: str(e.output_full_name) ?? str(e.output) ?? '', ranks: num(e.ranks), rooms })
  }
  return out
}

function readCraftingExtras(doc: unknown): Pick<LichKnowledge, 'stock' | 'parts'> {
  const out: Pick<LichKnowledge, 'stock' | 'parts'> = { stock: [], parts: [] }
  if (!isObj(doc)) return out
  if (isObj(doc.stock)) {
    for (const [key, v] of Object.entries(doc.stock)) {
      if (!isObj(v)) continue
      out.stock.push({ key, name: str(v['stock-name']) ?? key, volume: num(v['stock-volume']), price: num(v['stock-value']) })
    }
  }
  if (isObj(doc.recipe_parts)) {
    for (const [name, towns] of Object.entries(doc.recipe_parts)) {
      if (!isObj(towns)) continue
      const rooms = Object.entries(towns).map(([town, v]) => ({ town, room: isObj(v) ? toId(v['part-room']) : null }))
        .filter((x): x is { town: string; room: number } => x.room != null)
      if (rooms.length) out.parts.push({ name, rooms })
    }
  }
  return out
}

// ── base-spells.yaml / base-textsubs.yaml ────────────────────────────────────
function readSpells(doc: unknown): KnowSpell[] {
  if (!isObj(doc)) return []
  const out: KnowSpell[] = []
  if (isObj(doc.spell_data)) {
    for (const [name, v] of Object.entries(doc.spell_data)) {
      if (!isObj(v)) continue
      // One entry in Lich's file spells the key "Skill".
      const skill = str(v.skill) ?? str(v.Skill)
      out.push({
        name, kind: 'spell', guild: str(v.guild), skill, abbrev: str(v.abbrev), manaType: str(v.mana_type),
        ...(v.cyclic === true ? { cyclic: true } : {}), ...(v.ritual === true ? { ritual: true } : {}), ...(v.metamagic === true ? { metamagic: true } : {}),
      })
    }
  }
  if (isObj(doc.barb_abilities)) {
    for (const [name, v] of Object.entries(doc.barb_abilities)) {
      if (!isObj(v)) continue
      out.push({ name, kind: 'ability', guild: 'Barbarian', type: str(v.type), command: str(v.start_command) })
    }
  }
  if (isObj(doc.battle_cries)) {
    for (const [name, v] of Object.entries(doc.battle_cries)) {
      if (!isObj(v)) continue
      out.push({ name, kind: 'ability', guild: 'Barbarian', type: str(v.type), command: str(v.command) })
    }
  }
  return out
}

/** Spellbook, tier and type from textsubs, laid over the spells already read. */
function addSpellBooks(spells: KnowSpell[], doc: unknown): number {
  const list = isObj(doc) && isObj(doc.textsubs) ? doc.textsubs.spells : null
  if (!Array.isArray(list)) return 0
  const byName = new Map(spells.filter(s => s.kind === 'spell').map(s => [s.name.toLowerCase(), s]))
  let n = 0
  for (const e of list) {
    if (!isObj(e)) continue
    const name = str(e.name)
    if (!name) continue
    let s = byName.get(name.toLowerCase())
    if (!s) { s = { name, kind: 'spell' }; spells.push(s); byName.set(name.toLowerCase(), s) }
    s.guild ??= str(e.guild)
    s.book = str(e.book); s.tier = str(e.tier); s.type = str(e.type)
    if (e.signature === true) s.signature = true
    n++
  }
  return n
}

// ── base-stealing.yaml ───────────────────────────────────────────────────────
function readStealing(doc: unknown): KnowSteal[] {
  // Ruby wrote the key as a symbol: ":stealing_options".
  const list = isObj(doc) ? doc[':stealing_options'] ?? doc.stealing_options : null
  if (!Array.isArray(list)) return []
  const out: KnowSteal[] = []
  for (const e of list) {
    if (!isObj(e)) continue
    const town = str(e.town), item = str(e.item), room = toId(e.room)
    if (!town || !item || room == null) continue
    out.push({
      // The file spells one town two ways.
      town: town === 'Muspari' ? "Muspar'i" : town, item, in: str(e.item_in), room, pawnable: e.pawnable === true,
      lo: num(e.acceptable_min), hi: num(e.acceptable_max), trivial: num(e.trivial_min),
    })
  }
  return out
}

// ── base-theurgy.yaml ────────────────────────────────────────────────────────
function readTheurgy(doc: unknown): LichKnowledge['theurgy'] {
  const out: LichKnowledge['theurgy'] = { aspects: [], towns: [] }
  if (!isObj(doc)) return out
  if (isObj(doc.immortal_to_aspect)) {
    for (const [immortal, aspect] of Object.entries(doc.immortal_to_aspect)) { const a = str(aspect); if (a) out.aspects.push({ immortal, aspect: a }) }
  }
  for (const [town, t] of Object.entries(doc)) {
    // "_P5 Shared" and its like are YAML anchors for other towns to merge.
    if (town === 'immortal_to_aspect' || town === 'aspect_to_primer' || town.startsWith('_') || !isObj(t)) continue
    const entry: KnowTheurgyTown = { town, altars: [], shops: [] }
    if (isObj(t.favor_altars)) {
      for (const [immortal, a] of Object.entries(t.favor_altars)) {
        const room = isObj(a) ? toId(a.id) : null
        if (room != null) entry.altars.push({ immortal, room, adjective: isObj(a) ? str(a.adjective) : undefined })
      }
    }
    for (const [key, v] of Object.entries(t)) {
      if (key === 'favor_altars' || !isObj(v)) continue
      const room = toId(v.id)
      if (room == null) continue
      const what = key.endsWith('_shop') ? pretty(key.replace(/_shop$/, '')) : pretty(key)
      entry.shops.push({ what, room, price: key.endsWith('_shop') ? num(v.price) : undefined })
    }
    if (entry.altars.length || entry.shops.length) out.towns.push(entry)
  }
  return out
}

// ── base-picking.yaml ────────────────────────────────────────────────────────
function readPicking(doc: unknown): LichKnowledge['picking'] {
  const out: LichKnowledge['picking'] = { lockLadder: [], trapLadder: [], traps: [], lockpicks: [] }
  const p = isObj(doc) ? doc.picking : null
  if (!isObj(p)) return out
  out.lockLadder = strs(p.pick_messages_by_difficulty)
  out.trapLadder = strs(p.disarm_messages_by_difficulty)
  if (isObj(p.traps)) for (const [name, look] of Object.entries(p.traps)) { const l = str(look); if (l) out.traps.push({ name, look: l }) }
  if (isObj(p.lockpick_costs)) {
    for (const [town, kinds] of Object.entries(p.lockpick_costs)) {
      if (isObj(kinds)) for (const [kind, price] of Object.entries(kinds)) { const n = num(price); if (n != null) out.lockpicks.push({ town, kind, price: n }) }
    }
  }
  return out
}

// ── The files, each with where its entries go ────────────────────────────────
const FILES: { file: string; read: (doc: unknown, know: LichKnowledge) => number }[] = [
  { file: 'base-town.yaml', read: (d, k) => (k.towns = readTowns(d)).length },
  { file: 'base-herbs.yaml', read: (d, k) => { k.remedies.herbWounds = remedySets(d, 'external'); k.remedies.herbScars = remedySets(d, 'scars'); return k.remedies.herbWounds.length + k.remedies.herbScars.length } },
  { file: 'base-remedies.yaml', read: (d, k) => { k.remedies.madeWounds = remedySets(d, 'external'); k.remedies.madeScars = remedySets(d, 'scars'); return k.remedies.madeWounds.length + k.remedies.madeScars.length } },
  { file: 'base-help.yaml', read: (d, k) => (k.settings = readSettings(d)).length },
  { file: 'base-recipes.yaml', read: (d, k) => (k.recipes = readRecipes(d)).length },
  { file: 'base-ingredients.yaml', read: (d, k) => (k.ingredients = readIngredients(d)).length },
  { file: 'base-crafting.yaml', read: (d, k) => { const x = readCraftingExtras(d); k.stock = x.stock; k.parts = x.parts; return x.stock.length + x.parts.length } },
  { file: 'base-spells.yaml', read: (d, k) => (k.spells = readSpells(d)).length },
  // After base-spells: it adds to the spells already read.
  { file: 'base-textsubs.yaml', read: (d, k) => addSpellBooks(k.spells, d) },
  { file: 'base-stealing.yaml', read: (d, k) => (k.stealing = readStealing(d)).length },
  { file: 'base-anatomy-charts.yaml', read: (d, k) => {
    const charts = isObj(d) && isObj(d.first_aid_charts) ? d.first_aid_charts : {}
    k.charts = Object.entries(charts).map(([creature, v]) => ({ creature, scholarship: isObj(v) ? num(v.scholarship) : undefined }))
      .filter((c): c is { creature: string; scholarship: number } => c.scholarship != null)
    return k.charts.length
  } },
  { file: 'base-constellations.yaml', read: (d, k) => {
    const list = isObj(d) && Array.isArray(d.constellations) ? d.constellations : []
    k.constellations = list.filter(isObj).map(c => ({
      name: str(c.name) ?? '', circle: num(c.circle) ?? 0, telescope: c.telescope === true, constellation: c.constellation !== false,
      pools: isObj(c.pools) ? Object.entries(c.pools).filter(([, v]) => v != null).map(([p]) => p) : [], stats: strs(c.stats),
    })).filter(c => c.name)
    return k.constellations.length
  } },
  { file: 'base-theurgy.yaml', read: (d, k) => { k.theurgy = readTheurgy(d); return k.theurgy.aspects.length + k.theurgy.towns.length } },
  { file: 'base-picking.yaml', read: (d, k) => { k.picking = readPicking(d); return k.picking.traps.length + k.picking.lockLadder.length } },
  { file: 'base-skills.yaml', read: (d, k) => {
    if (!isObj(d)) return 0
    if (isObj(d.skillsets)) k.reference.skillsets = Object.entries(d.skillsets).map(([set, skills]) => ({ set, skills: strs(skills) }))
    if (isObj(d.guild_skill_aliases)) {
      k.reference.primaryMagic = Object.entries(d.guild_skill_aliases)
        .map(([guild, v]) => ({ guild, skill: isObj(v) ? str(v['Primary Magic']) : undefined }))
        .filter((x): x is { guild: string; skill: string } => !!x.skill)
    }
    return k.reference.skillsets.length
  } },
  { file: 'base-mobs.yaml', read: (d, k) => {
    if (!isObj(d)) return 0
    k.reference.undead = strs(d.undeads); k.reference.constructs = strs(d.constructs)
    return k.reference.undead.length + k.reference.constructs.length
  } },
]

/** The files this reader takes, for the harness that holds the registry to it. */
export const KNOWLEDGE_FILES: string[] = FILES.map(f => f.file)

/** Parse one file's text into `know`. Returns how many entries it gave. Exported for the harness. */
export function parseKnowledgeFile(file: string, text: string, know: LichKnowledge): number {
  const spec = FILES.find(f => f.file === file)
  if (!spec) return 0
  const doc = text.trim() ? yaml.load(text, { schema: SCHEMA, json: true }) : null
  return spec.read(doc, know)
}

let cache: { dir: string; stamp: string; result: KnowledgeResult } | null = null
// The read under way, so two windows asking at once parse the files once.
let inflight: { dir: string; stamp: string; p: Promise<KnowledgeResult> } | null = null

async function statAll(dataDir: string): Promise<{ stamp: string; have: Set<string> }> {
  const stamps: string[] = []
  const have = new Set<string>()
  for (const f of FILES) {
    try {
      const st = await fs.promises.stat(path.join(dataDir, f.file))
      have.add(f.file)
      stamps.push(`${f.file}:${st.size}:${st.mtimeMs}`)
    } catch { stamps.push(`${f.file}:-`) }
  }
  return { stamp: stamps.join('|'), have }
}

/** The files' sizes and times as one string: changes whenever a file does. */
export async function lichKnowledgeStamp(dataDir: string): Promise<string> {
  return (await statAll(dataDir)).stamp
}

/** Read every knowledge file in `dataDir` (`{Lich}/scripts/data`). Never throws. */
export async function readLichKnowledge(dataDir: string): Promise<KnowledgeResult> {
  const { stamp, have } = await statAll(dataDir)
  if (cache && cache.dir === dataDir && cache.stamp === stamp) return cache.result
  if (inflight && inflight.dir === dataDir && inflight.stamp === stamp) return inflight.p
  const p = readAll(dataDir, stamp, have)
  inflight = { dir: dataDir, stamp, p }
  try { return await p } finally { if (inflight?.p === p) inflight = null }
}

async function readAll(dataDir: string, stamp: string, have: Set<string>): Promise<KnowledgeResult> {
  const know = emptyKnowledge()
  const files: KnowFile[] = []
  for (const f of FILES) {
    if (!have.has(f.file)) { files.push({ file: f.file, entries: 0, missing: true }); continue }
    try {
      const text = await fs.promises.readFile(path.join(dataDir, f.file), 'utf8')
      files.push({ file: f.file, entries: parseKnowledgeFile(f.file, text, know) })
    } catch (e) {
      files.push({ file: f.file, entries: 0, error: e instanceof Error ? e.message.split('\n')[0] : String(e) })
    }
    // Some of these run to hundreds of KB; let the game sockets breathe between them.
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  const result: KnowledgeResult = { know, files, stamp }
  // A file that failed is not remembered: a file locked for a moment (Lich
  // rewriting it, a scanner) keeps its size and time, and would stay "could
  // not be read" until something else changed it.
  if (!files.some(f => f.error)) cache = { dir: dataDir, stamp, result }
  return result
}
