// Lich's data files as KNOWLEDGE — the shapes, and the list of every file (v2.0.0, DESIGN §10.10).
//
// dr-scripts keeps what its scripts know in `{Lich}/scripts/data/base-*.yaml`.
// Lichborne reads them two ways:
//   - as PLACES (main/lichMapData.ts → MapDataRow): a name and its rooms, for
//     the Graph map's Find and for Sage's place search;
//   - as KNOWLEDGE (main/lichKnowledge.ts → the shapes below): what heals a
//     wound, what a recipe takes, what a script setting does. No room is
//     needed to state these, and the map never showed them.
//
// LICH_DATA_FILES lists EVERY base file, read or not, with what is taken from
// it and what is left out. It is the audit list: the generated AI data catalog
// prints it, and a harness holds it to the files on disk, so a file dr-scripts
// adds later shows up as "not listed" instead of going unnoticed.
//
// Read-only, like everything else under Lich's folder.

/** One base file: what it holds and what Lichborne does with it. */
export interface LichDataFile {
  file: string
  /** What the file is, in a sentence a player can read. */
  holds: string
  /** Read into the map's place list (lichMapData.ts). */
  places: boolean
  /** The knowledge book that reads it (sage/sageKnowledge.ts), when one does. */
  book?: KnowBookId
  /** What is deliberately not read, and why. For a file not read at all, the whole reason. */
  leftOut?: string
}

export type KnowBookId = 'town' | 'remedies' | 'scripthelp' | 'recipes' | 'spells' | 'stealing' | 'charts' | 'constellations' | 'theurgy' | 'picking' | 'reference'

export const LICH_DATA_FILES: LichDataFile[] = [
  { file: 'base-town.yaml', places: true, book: 'town',
    holds: 'Each town\'s services with their rooms: bank, exchange, vault, repairers, gem shop, pawn shop, tannery, empath, locksmith, guild leaders, attribute trainers, favor altars. Also the town\'s currency and the exchange fee.',
    leftOut: 'The room lists scripts wander through (attunement rooms, perceive-health rooms, wandering NPC rooms) are counted, not listed.' },
  { file: 'base-hunting.yaml', places: true,
    holds: 'Every hunting ground with its rooms, and in comments its rank range and notes.',
    leftOut: 'How an escort script enters a ground.' },
  { file: 'base-forage.yaml', places: true, holds: 'Every forage item with the rooms it is found in.' },
  { file: 'base-shrines.yaml', places: true, holds: 'Shrines by town.', leftOut: 'The steps a script takes to enter and pray.' },
  { file: 'base-mining.yaml', places: true, holds: 'Mining areas and their rooms.' },
  { file: 'base-lumber.yaml', places: true, holds: 'Lumberjacking areas and their rooms.' },
  { file: 'base-athletics.yaml', places: true, holds: 'Climbing and swimming practice spots, with Athletics ranges in comments.', leftOut: 'Whether a script hides first.' },
  { file: 'base-crafting.yaml', places: true, book: 'recipes',
    holds: 'Each crafting society by town (work-order NPC, anvils, looms, supply rooms), and for recipes: what each stock material costs and where each recipe part is sold.',
    leftOut: 'Order numbers on shop menus, the replies a repair NPC gives, and where scripts idle or drop trash.' },
  { file: 'base-consumables.yaml', places: true, holds: 'Ammunition and a few other consumables: shop room and price by town.' },
  { file: 'base-healingherbs.yaml', places: true, book: 'remedies', holds: 'Healing herbs sold in each town: shop room and price.' },
  { file: 'base-art.yaml', places: true, holds: 'Art to study for Appraisal and Scholarship.' },

  { file: 'base-remedies.yaml', places: false, book: 'remedies', holds: 'Which made remedy (salve, potion, ointment…) treats which body part, for wounds and for scars.' },
  { file: 'base-herbs.yaml', places: false, book: 'remedies', holds: 'Which raw herb treats which body part, for wounds and for scars.' },
  { file: 'base-help.yaml', places: false, book: 'scripthelp', holds: 'dr-scripts\' own description of each script setting: what it does, an example, and which scripts read it.' },
  { file: 'base-recipes.yaml', places: false, book: 'recipes', holds: 'Every crafting recipe dr-scripts knows: its craft, the chapter of the craft book it is in, how much material it takes, the parts and herbs it needs, and whether it can be a work order.' },
  { file: 'base-ingredients.yaml', places: false, book: 'recipes', holds: 'Alchemy herbs: what each dries or crushes into, the Outdoorsmanship ranks needed to forage it, and a room for it by town.' },
  { file: 'base-spells.yaml', places: false, book: 'spells',
    holds: 'Every spell with its guild, skill, mana type and abbreviation, whether it is cyclic, a ritual or metamagic; and the Barbarian abilities with their commands.',
    leftOut: 'How much mana a script prepares and when it recasts (script tuning, not game facts), and the game messages scripts wait for.' },
  { file: 'base-textsubs.yaml', places: false, book: 'spells', holds: 'Each spell\'s spellbook, tier and type.', leftOut: 'The link-writing rules for the textsubs script.' },
  { file: 'base-stealing.yaml', places: false, book: 'stealing', holds: 'Items that can be stolen, by town and room, with the Thievery ranks at which each one teaches.' },
  { file: 'base-anatomy-charts.yaml', places: false, book: 'charts', holds: 'Each anatomy chart with the Scholarship ranks needed to study it.' },
  { file: 'base-constellations.yaml', places: false, book: 'constellations', holds: 'Each sun, moon, planet and constellation: the circle at which it can be observed, whether a telescope is needed, and which prediction pools it feeds.', leftOut: 'The game messages scripts wait for.' },
  { file: 'base-theurgy.yaml', places: false, book: 'theurgy', holds: 'Each Immortal\'s aspect, and by town the favor altars and the shops for theurgy supplies with prices.', leftOut: 'How a script buys each supply.' },
  { file: 'base-picking.yaml', places: false, book: 'picking', holds: 'The game\'s wording for how hard a lock or trap is, easiest to hardest; what each kind of trap looks like; and lockpick prices by town.', leftOut: 'The messages for a trap going off or a pick failing.' },
  { file: 'base-skills.yaml', places: false, book: 'reference', holds: 'The five skill sets and the skills in each, and what each guild\'s primary magic is called.' },
  { file: 'base-mobs.yaml', places: false, book: 'reference', holds: 'Which creature names are undead and which are constructs.' },

  { file: 'base-sigils.yaml', places: false, holds: 'Rooms where each sigil can be found, by town and season.', leftOut: 'Not read: it is written as a Ruby object only Ruby can load safely.' },
  { file: 'base-capture.yaml', places: false, holds: 'Rooms and creature names for festival capture games.', leftOut: 'Not read: script internals for events that are not always running.' },
  { file: 'base-perform.yaml', places: false, holds: 'The order a script steps through songs, and which song it plays while climbing.', leftOut: 'Not read: script internals.' },
  { file: 'base-items.yaml', places: false, holds: 'Word lists a looting script matches against: gem nouns, box nouns, scroll names, metal, stone and wood names.', leftOut: 'Not read: script internals.' },
  { file: 'base-filters.yaml', places: false, holds: 'Text patterns a script hides from the game window.', leftOut: 'Not read: script internals.' },
  { file: 'base-sorting.yaml', places: false, holds: 'How an inventory-sorting script groups items.', leftOut: 'Not read: script internals.' },
  { file: 'base-aesthene.yaml', places: false, holds: 'A word list and guess table for a puzzle script.', leftOut: 'Not read: a 12,000-word dictionary for one puzzle.' },
]

// ── The shapes main hands the renderer ───────────────────────────────────────

export interface KnowFile { file: string; entries: number; missing?: boolean; error?: string }

export interface KnowService {
  /** dr-scripts' own key ("npc_empath"). */
  key: string
  /** The key in words ("NPC empath"). */
  name: string
  rooms: number[]
  /** The NPC or shop keeper, when the file names one. */
  npc?: string
  /** The exchange's fee as a fraction (0.05). */
  fee?: number
}
export interface KnowTown {
  name: string
  currency?: string
  services: KnowService[]
  leaders: { guild: string; npc?: string; room: number }[]
  /** Attribute training rooms (strength, agility…). */
  attributes: { name: string; room: number }[]
}

/** A body part (dr-scripts' own grouping: "limbs", "face") and what treats it. */
export interface KnowRemedySet { part: string; items: string[] }
export interface KnowRemedies {
  /** Raw herbs (base-herbs.yaml). */
  herbWounds: KnowRemedySet[]; herbScars: KnowRemedySet[]
  /** Made remedies (base-remedies.yaml). */
  madeWounds: KnowRemedySet[]; madeScars: KnowRemedySet[]
}

export interface KnowSetting {
  name: string
  description: string
  example?: string
  scripts: string[]
  /** What it means to one script in particular. */
  specific: { script: string; text: string }[]
}

export interface KnowRecipe {
  name: string
  noun: string
  /** dr-scripts' type: weaponsmithing, tailoring, remedies… */
  craft: string
  chapter?: number
  /** How much material one takes. */
  volume?: number
  workOrder: boolean
  parts: string[]
  material?: string
  container?: string
  herbs: string[]
  liquid?: string
  catalyst?: string
  /** Enchanting: the sigils it takes. */
  sigils: string[]
  /** The recipe is learned from separate instructions, not the craft book. */
  instructions?: boolean
}
export interface KnowIngredient { name: string; output: string; ranks?: number; rooms: { town: string; room: number }[] }
export interface KnowStock { key: string; name: string; volume?: number; price?: number }
export interface KnowPart { name: string; rooms: { town: string; room: number }[] }

export interface KnowSpell {
  name: string
  kind: 'spell' | 'ability'
  guild?: string
  skill?: string
  abbrev?: string
  manaType?: string
  cyclic?: boolean
  ritual?: boolean
  metamagic?: boolean
  book?: string
  tier?: string
  /** targeted, utility, augmentation… (textsubs), or form / berserk / roar / meditation for an ability. */
  type?: string
  signature?: boolean
  /** An ability's own command ("form bear"). */
  command?: string
}

export interface KnowSteal {
  town: string
  item: string
  /** Where it sits in the room ("in vat", "on table"). */
  in?: string
  room: number
  pawnable: boolean
  /** Thievery ranks at which it taught acceptably, as the script recorded them. */
  lo?: number; hi?: number
  /** Thievery ranks from which it teaches nothing. */
  trivial?: number
}

export interface KnowChart { creature: string; scholarship: number }
export interface KnowConstellation { name: string; circle: number; telescope: boolean; constellation: boolean; pools: string[]; stats: string[] }

export interface KnowTheurgyTown {
  town: string
  altars: { immortal: string; room: number; adjective?: string }[]
  shops: { what: string; room: number; price?: number }[]
}
export interface KnowTheurgy { aspects: { immortal: string; aspect: string }[]; towns: KnowTheurgyTown[] }

export interface KnowPicking {
  /** The game's wording for a lock, easiest first. */
  lockLadder: string[]
  /** The game's wording for a trap, easiest first. */
  trapLadder: string[]
  /** What each kind of trap looks like on a box. */
  traps: { name: string; look: string }[]
  lockpicks: { town: string; kind: string; price: number }[]
}

export interface KnowReference {
  skillsets: { set: string; skills: string[] }[]
  primaryMagic: { guild: string; skill: string }[]
  undead: string[]
  constructs: string[]
}

export interface LichKnowledge {
  towns: KnowTown[]
  remedies: KnowRemedies
  settings: KnowSetting[]
  recipes: KnowRecipe[]
  ingredients: KnowIngredient[]
  stock: KnowStock[]
  parts: KnowPart[]
  spells: KnowSpell[]
  stealing: KnowSteal[]
  charts: KnowChart[]
  constellations: KnowConstellation[]
  theurgy: KnowTheurgy
  picking: KnowPicking
  reference: KnowReference
}

export interface KnowledgeResult {
  know: LichKnowledge
  files: KnowFile[]
  /** The files' sizes and times when read. */
  stamp: string
}

export function emptyKnowledge(): LichKnowledge {
  return {
    towns: [], remedies: { herbWounds: [], herbScars: [], madeWounds: [], madeScars: [] }, settings: [], recipes: [], ingredients: [],
    stock: [], parts: [], spells: [], stealing: [], charts: [], constellations: [], theurgy: { aspects: [], towns: [] },
    picking: { lockLadder: [], trapLadder: [], traps: [], lockpicks: [] },
    reference: { skillsets: [], primaryMagic: [], undead: [], constructs: [] },
  }
}
