// HEALTH reply parser (Injuries Doll phase 3, DESIGN §34.9 item 5) — reads the
// game's `health` text into wounds and bleeders by body part.
//
// MIRRORED FROM LICH, not invented: the tables and rules below are copied from
// lich-5 `lib/dragonrealms/commons/common-healing-data.rb` (BLEED_RATE_TO_SEVERITY,
// WOUND_SEVERITY_REGEX_MAP, BLEEDER_LINE_REGEX, WOUND_COMMA_SEPARATOR) and
// `common-healing.rb` (parse_health_lines, parse_wounds, parse_bleeders), and
// checked against the replies in Lich's own spec (common_healing_spec.rb) and
// our raw captures. Keep them in step with Lich rather than editing by feel.
//
// Two deliberate differences: Lich keeps only the LAST "You have …" wound line;
// this keeps every one, so a reply with two wound lines loses nothing. And the
// table also reads a LOOK at yourself (the only wound report while dead), whose
// wording differs from HEALTH's at exactly one level: Elanthipedia's Damage page
// marks "faint scuffing to the …" and "some faint scars along the …" as the
// LOOK form of insignificant (HEALTH says "minor abrasions" / "a few nearly
// invisible scars"); every higher level is worded the same for both. Agan's
// LOOK while dead (2026-12-07) printed "faint scuffing to the right arm".
//
// HEALTH shows 8 wound levels to everyone; 8 is "useless" (a stump, a limb
// "completely useless", a neck "useless to hold up the head").
//
// Pure and React-free so tmp-injury-doll can test it.

/** One bleed rate from the Bleeding table. Severity 1–22, Lich's table. */
const BLEED_RATE: Record<string, { severity: number; bleeding: boolean }> = {
  'tended': { severity: 1, bleeding: false },
  '(tended)': { severity: 1, bleeding: false },
  'clotted': { severity: 2, bleeding: false },
  'clotted(tended)': { severity: 3, bleeding: false },
  'slight': { severity: 3, bleeding: true },
  'slight(tended)': { severity: 4, bleeding: true },
  'light': { severity: 4, bleeding: true },
  'light(tended)': { severity: 5, bleeding: true },
  'moderate': { severity: 5, bleeding: true },
  'moderate(tended)': { severity: 6, bleeding: true },
  'bad': { severity: 6, bleeding: true },
  'bad(tended)': { severity: 7, bleeding: true },
  'very bad': { severity: 7, bleeding: true },
  'very bad(tended)': { severity: 8, bleeding: true },
  'heavy': { severity: 8, bleeding: true },
  'heavy(tended)': { severity: 9, bleeding: true },
  'very heavy': { severity: 9, bleeding: true },
  'very heavy(tended)': { severity: 10, bleeding: true },
  'severe': { severity: 10, bleeding: true },
  'severe(tended)': { severity: 11, bleeding: true },
  'very severe': { severity: 11, bleeding: true },
  'very severe(tended)': { severity: 12, bleeding: true },
  'extremely severe': { severity: 12, bleeding: true },
  'extremely severe(tended)': { severity: 13, bleeding: true },
  'profuse': { severity: 13, bleeding: true },
  'profuse(tended)': { severity: 14, bleeding: true },
  'very profuse': { severity: 14, bleeding: true },
  'very profuse(tended)': { severity: 15, bleeding: true },
  'massive': { severity: 15, bleeding: true },
  'massive(tended)': { severity: 16, bleeding: true },
  'gushing': { severity: 16, bleeding: true },
  'gushing(tended)': { severity: 17, bleeding: true },
  'massive stream': { severity: 17, bleeding: true },
  'massive stream(tended)': { severity: 18, bleeding: true },
  'gushing fountain': { severity: 18, bleeding: true },
  'gushing fountain(tended)': { severity: 19, bleeding: true },
  'uncontrollable': { severity: 19, bleeding: true },
  'uncontrollable(tended)': { severity: 20, bleeding: true },
  'unbelievable': { severity: 20, bleeding: true },
  'unbelievable(tended)': { severity: 21, bleeding: true },
  'beyond measure': { severity: 21, bleeding: true },
  'beyond measure(tended)': { severity: 22, bleeding: true },
  'death awaits': { severity: 22, bleeding: true },
}

// Lich: BODY_PART_REGEX / WOUND_BODY_PART_REGEX.
const W = String.raw`(?:inside)?\s?(?<part>(?:l\.|r\.|left|right)?\s?(?:\w+))`

/** What a USELESS (level 8) wound looks like, read from its words. Ours, not
 *  Lich's (Lich keeps only the level): "an ugly stump for a right arm" is a
 *  limb gone, "shattered … which appears completely useless" a limb crushed,
 *  "a completely paralyzed" one limp, an eye's "pulpy cavity" or "empty
 *  socket" gone, "a blind" eye clouded. The doll decides per body part what
 *  each look means (dollHealth.ts partLook). */
export type UselessLook = 'torn' | 'crushed' | 'limp' | 'cavity' | 'blind'

type Tpl = { severity: number; internal: boolean; scar: boolean; look?: UselessLook }
const t = (severity: number, internal: boolean, scar: boolean, look?: UselessLook): Tpl => (look ? { severity, internal, scar, look } : { severity, internal, scar })
const re = (s: string) => new RegExp(s)

// Lich: WOUND_SEVERITY_REGEX_MAP, in Lich's order.
const WOUND_MAP: Array<[RegExp, Tpl]> = [
  // insignificant
  [re(String.raw`minor abrasions to the ${W}`), t(1, false, false)],
  [re(String.raw`a few nearly invisible scars along the ${W}`), t(1, false, true)],
  // LOOK's own insignificant wording (not in Lich's table; Elanthipedia, Damage).
  [re(String.raw`faint scuffing to the ${W}`), t(1, false, false)],
  [re(String.raw`some faint scars along the ${W}`), t(1, false, true)],
  // negligible
  [re(String.raw`some tiny scars (?:across|along) the ${W}`), t(2, false, true)],
  [re(String.raw`(?:light|tiny) scratches to the ${W}`), t(2, false, false)],
  // minor / more than minor
  [/a bruised (?<part>head)/, t(3, true, false)],
  [/(?<skin>a small skin rash)/, t(3, false, false)],
  [/(?<skin>loss of skin tone)/, t(3, false, true)],
  [/(?<skin>some minor twitching)/, t(3, true, false)],
  [/(?<skin>slight difficulty moving your fingers and toes)/, t(3, true, true)],
  [re(String.raw`cuts and bruises about the ${W}`), t(3, false, false)],
  [re(String.raw`minor scar\w+ (?:about|along|across) the ${W}`), t(3, false, true)],
  [re(String.raw`minor swelling and bruising (?:around|in) the ${W}`), t(3, true, false)],
  [re(String.raw`occasional twitch\w* (?:on|in) the ${W}`), t(3, true, true)],
  [/an occasional twitch on the fore(?<part>head)/, t(3, true, true)],
  [re(String.raw`a black and blue ${W}`), t(3, false, false)],
  // harmful / very harmful
  [/a deeply bruised (?<part>head)/, t(4, true, false)],
  [/(?<skin>a large skin rash)/, t(4, false, false)],
  [/(?<skin>minor skin discoloration)/, t(4, false, true)],
  [/(?<skin>some severe twitching)/, t(4, true, false)],
  [/(?<skin>slight numbness in your arms and legs)/, t(4, true, true)],
  [re(String.raw`deep cuts (?:about|across) the ${W}`), t(4, false, false)],
  [re(String.raw`severe scarring (?:across|along|about) the ${W}`), t(4, false, true)],
  [re(String.raw`a severely swollen and\s?(?:deeply)? bruised ${W}`), t(4, true, false)],
  // Lich lists the twitches on several levels. The game's own PERCEIVE, paired
  // with HEALTH in the captures (bug check, 2026-12-11), rates "an occasional
  // twitching/twitch" minor (3) and "a constant twitching" harmful (4) in 15
  // of 18, so those read 3 and 4 here, not the higher of Lich's levels.
  [re(String.raw`constant twitch\w* (?:on|in) the ${W}`), t(4, true, true)],
  [/a bruised and swollen (?<part>(?:right|left) (?:eye))/, t(4, false, false)],
  // damaging / very damaging
  [/some deep slashes and cuts about the (?<part>head)/, t(5, false, false)],
  [re(String.raw`severe scarring and ugly gashes about the ${W}`), t(5, false, true)],
  [/major swelling and bruising around the (?<part>head)/, t(5, true, false)],
  [re(String.raw`a bruised,* swollen and bleeding ${W}`), t(5, false, false)],
  [re(String.raw`deeply scarred gashes across the ${W}`), t(5, false, true)],
  // `,*`: WOUND_COMMA_SEPARATOR has already removed that comma (Lich's table
  // has the same never-matching row; bug check, 2026-12-11).
  [re(String.raw`a severely swollen,* bruised and crossed ${W}`), t(5, true, false)],
  [re(String.raw`deep slashes across the ${W}`), t(5, false, false)],
  [re(String.raw`a severely swollen and deeply bruised ${W}`), t(5, true, false)],
  [re(String.raw`severely swollen and bruised ${W}`), t(5, true, false)],
  [/a constant twitching in the (?<part>chest) area and difficulty breathing/, t(5, true, true)],
  [/(?<abdomen>a somewhat emaciated look)/, t(5, true, true)],
  [re(String.raw`a constant twitching in the ${W} and difficulty moving in general`), t(5, true, true)],
  [/(?<skin>a body rash)/, t(5, false, false)],
  [/severe (?<part>skin) discoloration/, t(5, false, true)],
  [/(?<skin>difficulty controlling actions)/, t(5, true, false)],
  [/(?<skin>numbness in your fingers and toes)/, t(5, true, true)],
  // NOT in Lich's table or Elanthipedia's Damage page (last edited 2023):
  // Squabbles' HEALTH (2026-12-10, 09:55:07) said "a badly bruised and swollen
  // head", and her PERCEIVE HEALTH SELF 17 s earlier gave the same words as
  // "Fresh Internal: … -- damaging" (13-level 7 = HEALTH 5), with no
  // Regenerate pulse touching the head in between. Ours, not Lich's.
  [/a badly bruised and swollen (?<part>head)/, t(5, true, false)],
  // severe / very severe
  // Ours, beside Lich's level-5 entry above (kept): Squabbles' PERCEIVE HEALTH
  // SELF (2026-12-10, 09:44:46) gave "major swelling and bruising around the
  // head -- severe" (13-level 9 = HEALTH 6), and the game's other inside-head
  // readings that day sit one step above Elanthipedia's ladder too ("a badly
  // bruised and swollen head -- damaging", "a ghastly bloated head … --
  // devastating"). A wording on two levels is read as the higher, as for
  // Lich's own two-level wordings.
  [/major swelling and bruising around the (?<part>head)/, t(6, true, false)],
  [/(?<head>a cracked skull with deep slashes)/, t(6, false, false)],
  [/missing chunks out of the (?<part>head)/, t(6, false, true)],
  [re(String.raw`a bruised,* swollen and slashed ${W}`), t(6, false, false)],
  [re(String.raw`a punctured and shriveled ${W}`), t(6, false, true)],
  [re(String.raw`a severely swollen,* bruised and cloudy ${W}`), t(6, true, false)],
  [re(String.raw`a clouded ${W}`), t(6, true, true)],
  [re(String.raw`gaping holes in the ${W}`), t(6, false, false)],
  [re(String.raw`a broken ${W} with gaping holes`), t(6, false, false)],
  [re(String.raw`severe scarring and ugly gashes about the ${W}`), t(6, false, true)],
  [re(String.raw`severe scarring and chunks of flesh missing from the ${W}`), t(6, false, true)],
  [re(String.raw`a severely swollen and deeply bruised ${W} with odd protrusions under the skin`), t(6, true, false)],
  [/a severely swollen and deeply bruised (?<part>chest) area with odd protrusions under the skin/, t(6, true, false)],
  [re(String.raw`a partially paralyzed ${W}`), t(6, true, true)],
  [re(String.raw`a painful ${W} and difficulty moving without pain`), t(6, true, true)],
  [/a painful (?<part>chest) area and difficulty getting a breath without pain/, t(6, true, true)],
  [re(String.raw`a severely bloated and discolored ${W} with strange round lumps under the skin`), t(6, true, false)],
  [/(?<abdomen>a definite greenish pallor and emaciated look)/, t(6, true, true)],
  [/(?<skin>a painful,* inflamed body rash)/, t(6, false, false)],
  [/(?<skin>a painful,* enflamed body rash)/, t(6, false, false)],
  [/some shriveled and oddly folded (?<part>skin)/, t(6, false, true)],
  [/(?<skin>partial paralysis of the entire body)/, t(6, true, false)],
  // Not "slight numbness …", which is level 4 (bug check, 2026-12-11).
  [/(?<skin>(?<!slight )numbness in your arms and legs)/, t(6, true, true)],
  // devastating / very devastating
  [/(?<head>a crushed skull with horrendous wounds)/, t(7, false, false)],
  [/a mangled and malformed (?<part>head)/, t(7, false, true)],
  [/a ghastly bloated (?<part>head) with bleeding from the ears/, t(7, true, false)],
  [/a confused look with sporadic twitching of the fore(?<part>head)/, t(7, true, true)],
  [re(String.raw`a bruised,* swollen and shattered ${W}`), t(7, false, false)],
  [re(String.raw`a painfully mangled and malformed ${W} in a shattered eye socket`), t(7, false, true)],
  [re(String.raw`a severely swollen,* bruised and blind ${W}`), t(7, true, false)],
  [re(String.raw`severely scarred,* mangled and malformed ${W}`), t(7, false, true)],
  [re(String.raw`a completely clouded ${W}`), t(7, true, true)],
  [re(String.raw`a shattered ${W} with gaping wounds`), t(7, false, false)],
  [/shattered (?<part>chest) area with gaping wounds/, t(7, false, false)],
  [re(String.raw`a severely swollen and deeply bruised ${W} with bones protruding out from the skin`), t(7, true, false)],
  [re(String.raw`a severely swollen and deeply bruised ${W} with ribs or vertebrae protruding out from the skin`), t(7, true, false)],
  [re(String.raw`a severely paralyzed ${W}`), t(7, true, true)],
  [re(String.raw`a severely painful ${W} with significant problems moving`), t(7, true, true)],
  [/a severely painful (?<part>chest) area with significant problems breathing/, t(7, true, true)],
  [re(String.raw`${W} deeply gouged with gaping wounds`), t(7, false, false)],
  [re(String.raw`a severely bloated and discolored ${W} with strange round lumps under the skin`), t(7, true, false)],
  [/(?<abdomen>a severely yellow pallor and a look of starvation)/, t(7, true, true)],
  [/boils and sores around the (?<part>skin)/, t(7, false, false)],
  [/severely stiff and shriveled (?<part>skin) that seems to be peeling off the body/, t(7, false, true)],
  [/(?<skin>severe paralysis of the entire body)/, t(7, true, false)],
  [/(?<skin>general numbness all over)/, t(7, true, true)],
  // useless
  [/pulpy stump for a (?<part>head)/, t(8, false, false, 'torn')],
  [/a stump for a (?<part>head)/, t(8, false, true, 'torn')],
  [re(String.raw`an ugly stump for a ${W}`), t(8, false, false, 'torn')],
  [/a grotesquely bloated (?<part>head) with bleeding from the eyes and ears/, t(8, true, false, 'crushed')],
  [/(?<head>a blank stare)/, t(8, true, true, 'limp')],
  [re(String.raw`a pulpy cavity for a ${W}`), t(8, false, false, 'cavity')],
  [re(String.raw`an empty ${W} socket overgrown with bits of odd shaped flesh`), t(8, false, true, 'cavity')],
  [re(String.raw`a severely swollen,* bruised and blind ${W}`), t(8, true, false, 'blind')],
  [re(String.raw`a blind ${W}`), t(8, true, true, 'blind')],
  [re(String.raw`a completely useless ${W} with nearly all flesh and bone torn away`), t(8, false, false, 'torn')],
  // `(?: area)?` is ours: the game says "a completely destroyed chest AREA with …"
  // (Agan's rogue-moongate LOOK, 2026-12-07), which Lich's row misses.
  [re(String.raw`a completely destroyed ${W}(?: area)? with nearly all flesh and bone torn away revealing a gaping hole`), t(8, false, false, 'torn')],
  [re(String.raw`an ugly flesh stump for a ${W}`), t(8, false, true, 'torn')],
  [re(String.raw`an ugly flesh stump for a ${W} with little left to support the head`), t(8, false, true, 'torn')],
  [re(String.raw`a severely swollen and shattered ${W} which appears completely useless`), t(8, true, false, 'crushed')],
  [re(String.raw`a severely swollen and shattered ${W} which appears useless to hold up the head`), t(8, true, false, 'crushed')],
  [re(String.raw`a completely paralyzed ${W}`), t(8, true, true, 'limp')],
  [re(String.raw`a mostly non-existent ${W} filled with ugly chunks of scarred flesh`), t(8, false, true, 'torn')],
  [/a severely swollen (?<part>chest) area with a shattered rib cage/, t(8, true, false, 'crushed')],
  [re(String.raw`an extremely painful ${W} while gasping for breath in short shallow bursts`), t(8, true, true, 'limp')],
  // `(?:which )?` is ours: the same LOOK said "… abdomen appears oddly rearranged".
  [re(String.raw`a severely bloated and discolored ${W} (?:which )?appears oddly rearranged`), t(8, true, false, 'crushed')],
  [/(?<abdomen>a death pallor and extreme loss of weight)/, t(8, true, true, 'limp')],
  [re(String.raw`a severely swollen ${W} with a shattered spinal cord`), t(8, true, false, 'crushed')],
  [re(String.raw`an extremely painful and bizarrely twisted ${W} making it nearly impossible to move`), t(8, true, true, 'limp')],
  [/open and bleeding sores all over the (?<part>skin)/, t(8, false, false)],
  [/severe (?<part>skin) loss exposing bone and internal organs/, t(8, false, true)],
  [/(?<skin>complete paralysis of the entire body)/, t(8, true, false)],
  [/(?<skin>general numbness all over and have difficulty thinking)/, t(8, true, true)],
]

// Lich: WOUND_COMMA_SEPARATOR, BLEEDER_LINE_REGEX, the wound-line `when`.
const WOUND_COMMA_SEPARATOR = /(?<=swollen|bruised|scarred|painful),(?=\s(?:swollen|bruised|mangled|inflamed))/g
const BLEEDER_LINE = /^\b(inside\s+)?((l\.|r\.|left|right)\s+)?(head|eye|neck|chest|abdomen|back|arm|hand|leg|tail|skin)\b/
const BLEED_RATE_RE = /(?:head|eye|neck|chest|abdomen|back|arm|hand|leg|tail|skin)\s+(?<rate>.+)/
const PARASITES = String.raw`(?:(?:small|large) (?:black|red) blood mite|(?:black|red|albino) (sand|forest) leech|(?:green|red) blood worm|retch maggot)`
const WOUND_LINE = new RegExp(String.raw`^You have (?!no significant injuries)(?!.* lodged .* in(?:to)? your)(?!.* infection)(?!.* poison(?:ed)?)(?!.* ${PARASITES})`)

export interface HealthWound {
  /** Lich's body part words: "right arm", "head", "skin", "tail"… */
  part: string
  /** 1–8; 8 is useless. */
  severity: number
  internal: boolean
  scar: boolean
  /** Level 8 only: what the words say it looks like. */
  look?: UselessLook
}

export interface HealthBleeder {
  part: string
  rate: string
  /** 1–22, Lich's table (a tended wound counts one higher than untended). */
  severity: number
  /** Still bleeding (Lich's `bleeding` flag; "slight(tended)" still is). */
  bleeding: boolean
  tended: boolean
  clotted: boolean
  internal: boolean
  /** Not from HEALTH: the injuries dialog marks the part bleeding untended
   *  (BodyPartState.tend), and no HEALTH since says how fast. */
  fromDialog?: boolean
}

export interface HealthReport {
  wounds: HealthWound[]
  bleeders: HealthBleeder[]
  /** When the reply arrived (ms). */
  at: number
  /** What it came from: HEALTH, a LOOK at yourself (wounds only, no
   *  bleeding table; HEALTH is refused while you are dead, LOOK isn't), or an
   *  empath's PERCEIVE HEALTH SELF (every wound and scar, inside and out, no
   *  bleeding table; parsePerceiveLines). */
  source?: 'health' | 'look' | 'perceive'
  /** Wound pieces no rule matched. HEALTH: every piece of every "You have"
   *  line. LOOK: only pieces on a line that also had a match (the rest are
   *  descriptions: eyes, hair). Above 0, a part missing from the reply may be
   *  one we couldn't read, so nothing is cleared on its say-so. */
  unknown?: number
  /** The reply says you have an infection (Lich's lines, below). The game's
   *  Diseased flag did NOT come on for infected wounds (Agan's capture,
   *  2026-12-08, no IconDISEASED all session), so this is the only signal. */
  infected?: boolean
  /** Diseased: "Your body is covered in open oozing sores." in HEALTH, "Your
   *  skin is covered with …" in a LOOK (or PERCEIVE), or the moment "You are diseased!"
   *  prints (a box trap's cloud, Sekmeht 2026-12-10). The game's Diseased flag
   *  never came on for it (no IconDISEASED in any capture). */
  diseased?: boolean
  /** The reply says you are poisoned (Lich's two lines, below), and those
   *  lines as written. The game's Poisoned flag stayed off while HEALTH said
   *  "You have a critically poisoned chest." (Agan, 2026-12-08). */
  poisoned?: boolean
  poisonLines?: string[]
  /** Parts on fire (Lich's part words), from "Your neck is on fire." in a
   *  HEALTH or LOOK (both say it, Agan 2026-12-08), then kept current by the
   *  fire lines as they happen (parseFireLine/applyFire). */
  burning?: string[]
  /** Things stuck in you, from HEALTH's lodged line (Lich's
   *  parse_lodged_items), then kept current by the removal line as it happens
   *  (parseRemoveLine/applyRemove). */
  lodged?: LodgedItem[]
}

/** One lodged item: "a crossbow bolt lodged shallowly into your chest". */
export interface LodgedItem {
  /** As written, article dropped: "crossbow bolt". */
  item: string
  /** Lich's part words: "chest", "left arm". */
  part: string
  /** Lich's LODGED_SEVERITY, 1 (loosely hanging) to 5 (savagely). */
  depth: number
  /** The depth as the game words it: "shallowly". */
  depthWord: string
}

/** Lich: two of parse_health_lines' "diseased" lines (common-healing.rb:66),
 *  plus the "badly infected" form its perceive-health reader takes
 *  (common-healing.rb:205-207): an infection of your wounds. "Your wounds are
 *  infected." is captured (Agan, 2026-12-08). */
export const HEALTH_INFECTED_RE = /^(?:You have a dormant infection|Your wounds are (?:badly )?infected)/

/** Lich's third "diseased" line, the open oozing sores (common-healing.rb:66,
 *  208), is a disease, not a wound infection: Sekmeht's box trap (2026-12-10)
 *  printed "You are diseased!", then HEALTH said "Your body is covered in open
 *  oozing sores.", a LOOK at himself "Your skin is covered with open oozing
 *  sores.", and an empath's TOUCH and another player's LOOK "His skin is
 *  covered with open oozing sores." An empath's PERCEIVE of herself says
 *  the HEALTH form, "Your body is covered in …" (Squabbles, 14:18:29). */
export const HEALTH_DISEASED_RE = /^Your (?:body|skin) is covered (?:in|with) open oozing sores/

/** The line that gives you a disease (Sekmeht's box trap, 2026-12-10). */
export const DISEASE_ON_RE = /^You are diseased!\s*$/
/** An empath taking a patient's disease: it arrives on the empath with no
 *  "You are diseased!" (Squabbles, 2026-12-10, 14:15:27). The text names the
 *  disease ("fleshrot") and says "disease" outright. */
export const DISEASE_TAKEN_RE = /^As you struggle with .+'s \w+, its resistance to you suddenly fades and the remaining disease transfers to you fully\.\s*$/
/** The patient, at the same moment: "You feel the sudden collapse of any
 *  resistance to Squabbles's healing efforts and feel certain that the
 *  fleshrot is gone." A poison taken the same way names itself in two words
 *  ("the internal poison is gone", 16:25:08), which `\w+` doesn't match, so
 *  this stays disease only; POISON_GONE_RE reads that one.
 *  (A weak Cure Disease says "You feel somewhat better as the intensity of the
 *  disease is reduced." and HEALTH still showed the sores: not read.) */
export const DISEASE_GONE_RE = /^You feel the sudden collapse of any resistance to .+'s healing efforts and feel certain that the (?!poison\b)\w+ is gone\.\s*$/
/** Cure Disease finishing it (Squabbles, 2026-12-10, 14:24:04, the seventh
 *  cast; HEALTH and PERCEIVE after it had no sores). */
export const DISEASE_CURED_RE = /^You feel completely cured of all disease\.\s*$/

/** A line that gives you a disease (true) or takes it away (false), or null. */
export function parseDiseaseLine(line: string): boolean | null {
  const t = line.trim()
  if (DISEASE_ON_RE.test(t) || DISEASE_TAKEN_RE.test(t)) return true
  if (DISEASE_GONE_RE.test(t) || DISEASE_CURED_RE.test(t)) return false
  return null
}

/** A disease line applied to the last reply: diseased (or not), until a newer
 *  HEALTH, LOOK or PERCEIVE says otherwise. */
export function applyDisease(r: HealthReport | null, at: number, on = true): HealthReport | null {
  if (!on) return r?.diseased ? { ...r, diseased: false } : r
  const base: HealthReport = r ?? { wounds: [], bleeders: [], at, unknown: 0 }
  return base.diseased ? base : { ...base, diseased: true }
}

/** An empath taking a patient's poison, the disease lines' twin (Squabbles
 *  taking Sekmeht's gas-trap poison, 2026-12-10, 16:25:08): on the empath "As
 *  you struggle with Sekmeht's internal poison, its resistance to you suddenly
 *  fades and the remaining poison transfers to you fully.", and on the patient
 *  at the same instant "You feel the sudden collapse of any resistance to
 *  Squabbles's healing efforts and feel certain that the internal poison is
 *  gone." The gas itself printed no poisoned line; only HEALTH said it. */
/** A needle trap (Sekmeht, 2026-12-10, 16:27:19): "With a barely audible
 *  click, a tiny needle near the casket's lock springs out and stabs you
 *  painfully in the finger. …" then "You are poisoned!", no indicator; HEALTH
 *  "You have a seriously strong nerve poison." */
export const POISON_ON_RE = /^You are poisoned!\s*$/
export const POISON_TAKEN_RE = /^As you struggle with .+'s [a-z ]*poison, its resistance to you suddenly fades and the remaining poison transfers to you fully\.\s*$/
export const POISON_GONE_RE = /^You feel the sudden collapse of any resistance to .+'s healing efforts and feel certain that the [a-z ]*poison is gone\.\s*$/

/** A line that poisons you (true) or cures it (false), or null. */
export function parsePoisonLine(line: string): boolean | null {
  const t = line.trim()
  if (POISON_ON_RE.test(t) || POISON_TAKEN_RE.test(t)) return true
  if (POISON_GONE_RE.test(t)) return false
  return null
}

/** A poison line applied to the last reply, until a newer HEALTH, LOOK or
 *  PERCEIVE says otherwise. Cured drops the reply's poison lines too. */
export function applyPoison(r: HealthReport | null, at: number, on = true): HealthReport | null {
  if (!on) return r?.poisoned ? { ...r, poisoned: false, poisonLines: undefined } : r
  const base: HealthReport = r ?? { wounds: [], bleeders: [], at, unknown: 0 }
  return base.poisoned ? base : { ...base, poisoned: true }
}

/** Lich: parse_health_lines' "poisoned" lines (common-healing.rb:68). Seen:
 *  "You have a critically poisoned chest." (Agan, 2026-12-08). */
/** HEALTH and LOOK both end with this while a part burns (Agan, 2026-12-08). */
export const HEALTH_FIRE_RE = /^Your ([a-z .]+?) is on fire\.$/

export const HEALTH_POISON_RE = /^You have .* poison(?:ed)?|^You feel somewhat tired and seem to be having trouble breathing/

/** Lich: the body part from a match — the first named group that matched,
 *  and for the `part` group its text, otherwise the group's NAME. */
function partOf(m: RegExpMatchArray): string | null {
  const g = m.groups
  if (!g) return null
  for (const [name, val] of Object.entries(g)) {
    if (val === undefined) continue
    return (name === 'part' ? val : name).trim().replace(/^l\./, 'left').replace(/^r\./, 'right')
  }
  return null
}

/** Lich: parse_wounds, over one "You have …" line. `unknown` (ours) counts
 *  the comma pieces no rule matched: a wording Lich's table lacks, or, in a
 *  LOOK, a line about your eyes or hair. */
export function parseWoundLine(line: string, stats?: { unknown: number }): HealthWound[] {
  const out: HealthWound[] = []
  const body = line.replace(WOUND_COMMA_SEPARATOR, '').replace(/^You have\s+/, '').replace(/\.\s*$/, '')
  // Each comma piece can be two wounds, "X compounded by Y" (inside, then
  // outside). Read the halves on their own, so an unread half counts as
  // unread instead of hiding behind the read one (Agan's moongate LOOK: the
  // chest's hole and the abdomen's inside wound went unread, uncounted).
  for (const raw of body.split(',').flatMap(r => r.split(' compounded by '))) {
    const wound = raw.trim()
    if (!wound) continue
    let hit = false
    for (const [rx, tpl] of WOUND_MAP) {
      const m = wound.match(rx)
      if (!m) continue
      const part = partOf(m)
      if (part) { out.push({ part, ...tpl }); hit = true }
    }
    if (!hit && stats) stats.unknown++
  }
  return out
}

/** Lich: parse_bleeders, over the whole reply. */
export function parseBleeders(lines: string[]): HealthBleeder[] {
  const out: HealthBleeder[] = []
  if (!lines.some(l => /^Bleeding|^\s*\bArea\s+Rate\b/.test(l))) return out
  let i = lines.findIndex(l => BLEEDER_LINE.test(l))
  if (i < 0) return out
  for (; i < lines.length && BLEEDER_LINE.test(lines[i]); i++) {
    const line = lines[i]
    const m = line.match(new RegExp(W))
    if (!m) continue
    const part = partOf(m)
    const rm = line.match(BLEED_RATE_RE)
    if (!part || !rm?.groups) continue
    const rate = rm.groups.rate.trim()
    const info = BLEED_RATE[rate]
    if (!info) continue
    out.push({
      part, rate, severity: info.severity, bleeding: info.bleeding,
      tended: rate.includes('tended'), clotted: rate.startsWith('clotted'),
      internal: line.startsWith('inside'),
    })
  }
  return out
}

// ── Lodged items ──
//
// Lich's parse_lodged_items (common-healing.rb:357) and LODGED_SEVERITY
// (common-healing-data.rb:60-67). The HEALTH line, from a crossbow box trap
// (Sekmeht, 2026-12-10, 16:31:01): "You have a crossbow bolt lodged shallowly
// into your chest." Lich splits it on commas, one item per piece.
const LODGED_DEPTH: Record<string, number> = { 'loosely hanging': 1, shallowly: 2, firmly: 3, deeply: 4, savagely: 5 }
const LODGED_LINE_RE = /^You have .* lodged .* in(?:to)? your/
const LODGED_PIECE_RE = /^(?:an? |some |the )?(.+?) lodged (.+?) in(?:to)? your ([a-z ]+?)\.?$/

/** Every lodged item in a reply (HEALTH lines, XML already stripped). */
export function parseLodged(clean: string[]): LodgedItem[] {
  const out: LodgedItem[] = []
  for (const l of clean) {
    if (!LODGED_LINE_RE.test(l)) continue
    // Commas, and " and " before the next item ("… into your chest and an arrow …").
    for (const piece of l.replace(/^You have\s+/, '').replace(/\.$/, '').split(/,|\s+and\s+(?=(?:an?|some|the)\s)/).map(s => s.trim().replace(/^and\s+/, ''))) {
      const m = LODGED_PIECE_RE.exec(piece)
      if (!m || !healthPartId(m[3])) continue
      out.push({ item: m[1], part: m[3], depth: LODGED_DEPTH[m[2]] ?? 2, depthWord: m[2] })
    }
  }
  return out
}

/** Pulling one out (16:31:14): "You skillfully remove the crossbow bolt from
 *  your chest leaving the wound no worse than it was before." Elanthipedia's
 *  parasite pages give the same shape with other adverbs ("deftly",
 *  "expertly") and endings; a failed try says "attempt to remove …" and is
 *  not read. Leeches and mites aren't parsed as lodged yet (no capture). */
// The part must end the phrase: what follows is one of the endings the game
// uses (Elanthipedia's lines and the captured one) or punctuation, so "from
// your back quiver" is never your back.
const REMOVE_RE = /^You (?:[a-z]+ )?remove the (.+?) from your ((?:left |right )?[a-z]+)(?= (?:leaving|with|gently|popping|causing|aggravating|tearing|but)\b|[,.!]|$)/

export interface RemoveEvent { item: string; part: string }

/** A removal line about YOUR body, or null. */
export function parseRemoveLine(line: string): RemoveEvent | null {
  const m = REMOVE_RE.exec(line.trim())
  if (!m || / attempt to remove /.test(line)) return null
  return healthPartId(m[2]) ? { item: m[1], part: m[2] } : null
}

/** The report with that item pulled out: an item on that part whose name
 *  matches (either name ending with the other: "sand leech" / "red sand
 *  leech"). No match, no change, so an unrelated "remove the X from your …"
 *  (a quiver on your back) can't take a real bolt off. The same object when
 *  nothing matches. */
export function applyRemove(r: HealthReport | null, ev: RemoveEvent): HealthReport | null {
  if (!r?.lodged?.length) return r
  const id = healthPartId(ev.part)
  const hit = r.lodged.find(l => healthPartId(l.part) === id && (l.item === ev.item || l.item.endsWith(ev.item) || ev.item.endsWith(l.item)))
  return hit ? { ...r, lodged: r.lodged.filter(l => l !== hit) } : r
}

/** Lich: parse_health_lines (wounds and bleeders only), over a reply with XML
 *  already stripped. Every wound line is kept (see the header). */
export function parseHealthLines(lines: string[], at = Date.now(), source: 'health' | 'look' = 'health'): HealthReport {
  // Lich: DRC.strip_xml strips each line at both ends (common.rb:113).
  const clean = lines.map(l => l.trim())
  const wounds: HealthWound[] = []
  let unknown = 0
  for (const l of clean) {
    if (!WOUND_LINE.test(l)) continue
    const st = { unknown: 0 }
    const w = parseWoundLine(l, st)
    wounds.push(...w)
    if (source === 'health' || w.length > 0) unknown += st.unknown
  }
  return {
    wounds, bleeders: source === 'health' ? parseBleeders(clean) : [], at, source, unknown,
    infected: clean.some(l => HEALTH_INFECTED_RE.test(l)),
    diseased: clean.some(l => HEALTH_DISEASED_RE.test(l)),
    ...poisonOf(clean),
    burning: clean.flatMap(l => { const m = HEALTH_FIRE_RE.exec(l); return m && healthPartId(m[1]) ? [m[1]] : [] }),
    lodged: parseLodged(clean),
  }
}

/** The command a report came from, as the doll names it. */
export function sourceWord(r: Pick<HealthReport, 'source'> | null | undefined): string {
  return r?.source === 'look' ? 'LOOK' : r?.source === 'perceive' ? 'PERCEIVE' : 'HEALTH'
}

// ── PERCEIVE HEALTH SELF (empaths) ──────────────────────────────────────────
// Mirrored from Lich's parse_perceived_health_lines (common-healing.rb:198)
// and its tables (common-healing-data.rb: WOUND_SEVERITY :70,
// PERCEIVE_HEALTH_SEVERITY_REGEX :96). Captured (Squabbles, 2026-12-10):
//   You close your eyes, centering your thoughts on your own life essence and
//   drawing out the truth of your own injuries.          (main)
//   Your injuries include...                             (familiar stream)
//   Wounds to the HEAD:
//     Fresh Internal:  major swelling and bruising around the head -- severe
//   Wounds to the RIGHT HAND:
//     Fresh Internal:  a severely swollen and deeply bruised right hand with odd protrusions under the skin -- very severe
//   (or "...no injuries to speak of.")
//   You have normal vitality.
// then "Roundtime: 5 sec." and the prompt on main. A TOUCH of someone else
// prints the same list under "<Name>'s injuries include..." and starts with
// "… the truth behind <Name>'s injuries", so it never matches the start line.

/** The main-stream line that starts your own PERCEIVE HEALTH SELF. */
export const PERCEIVE_SELF_START_RE = /drawing out the truth of your own injuries\.$/

// Lich: PERCEIVE_HEALTH_SEVERITY_REGEX.
const PERCEIVE_SEVERITY_RE = /(?<freshness>Fresh|Scars) (?<location>External|Internal).+--\s+(?<severity>insignificant|negligible|minor|more than minor|harmful|very harmful|damaging|very damaging|severe|very severe|devastating|very devastating|useless)\b/
// Lich: WOUND_SEVERITY, the game's 13 levels.
const PERCEIVE_LEVEL: Record<string, number> = {
  'insignificant': 1, 'negligible': 2, 'minor': 3, 'more than minor': 4, 'harmful': 5, 'very harmful': 6,
  'damaging': 7, 'very damaging': 8, 'severe': 9, 'very severe': 10, 'devastating': 11, 'very devastating': 12, 'useless': 13,
}
/** The 13 levels onto HEALTH's 8, as Lich's own HEALTH table groups them
 *  (WOUND_SEVERITY_REGEX_MAP's section comments: "minor / more than minor"
 *  → 3, "harmful / very harmful" → 4, … "useless" → 8). */
export function healthLevelFrom13(level: number): number {
  if (level <= 2) return Math.max(0, level)
  if (level >= 13) return 8
  return 3 + Math.floor((level - 3) / 2)
}

/** An empath's PERCEIVE HEALTH SELF reply, XML stripped, as a report. Wounds
 *  on HEALTH's 1–8 scale (healthLevelFrom13); a level-8 wound takes its look
 *  from HEALTH's wording rules when its words carry the part (they do for
 *  "a severely swollen and shattered right hand which appears completely
 *  useless"), else none (the doll draws it crushed). No bleeding table. */
export function parsePerceiveLines(lines: string[], at = Date.now()): HealthReport {
  const clean = lines.map(l => l.trim())
  const wounds: HealthWound[] = []
  let part: string | null = null
  let unknown = 0
  for (const l of clean) {
    const head = /^Wounds to the (?<part>.+):/.exec(l)
    if (head) { part = head.groups!.part.toLowerCase(); continue }
    if (!/^(?:Fresh|Scars) (?:External|Internal)/.test(l)) continue
    const m = PERCEIVE_SEVERITY_RE.exec(l)
    if (!m || !part) { unknown++; continue }
    const g = m.groups!
    const severity = healthLevelFrom13(PERCEIVE_LEVEL[g.severity])
    const internal = g.location === 'Internal', scar = g.freshness === 'Scars'
    const w: HealthWound = { part, severity, internal, scar }
    if (severity >= 8) {
      const words = l.replace(/^[^:]*:\s*/, '').replace(/\s+--\s+[a-z ]+$/, '')
      const look = parseWoundLine('You have ' + words + '.').find(x => x.severity >= 8 && x.look)?.look
      if (look) w.look = look
    }
    wounds.push(w)
  }
  return {
    wounds, bleeders: [], at, source: 'perceive', unknown,
    infected: clean.some(l => HEALTH_INFECTED_RE.test(l)),
    diseased: clean.some(l => HEALTH_DISEASED_RE.test(l)),
    ...poisonOf(clean),
    burning: clean.flatMap(l => { const m = HEALTH_FIRE_RE.exec(l); return m && healthPartId(m[1]) ? [m[1]] : [] }),
  }
}

function poisonOf(clean: string[]): Pick<HealthReport, 'poisoned' | 'poisonLines'> {
  const lines = clean.filter(l => HEALTH_POISON_RE.test(l))
  return lines.length ? { poisoned: true, poisonLines: lines } : { poisoned: false }
}

// ── Tending, read as it happens ──
//
// HEALTH is the only place the game lists bandages. The injuries dialog only
// drops a part's "tend" marker (BodyPartState.tend), and only at its next
// re-send, up to a minute later. So the doll also reads the tending
// lines themselves (Agan and Sekmeht's captures, 2026-12-07 and 2026-12-08):
//
//   You work carefully at tending your wounded chest.             (outside)
//   You work carefully at binding your wounded chest, attempting … (inside)
//   Sekmeht works carefully at tending your wounded head.         (outside)
//   Sekmeht works carefully at binding your wounded head as he attempts … (inside)
//   The bandages binding your chest soak through with blood, becoming useless,
//     and you begin bleeding again.                                (outside off)
//   The bandages compressing your chest fall apart, becoming useless, and the
//     spread of the internal bruising resumes.                     (inside off)
//
// TEND does the outside wound first and BIND the inside one (the game's help:
// "If you have both internal and external bleeding injuries at a given
// location, the external is always prioritized"), and the next HEALTH listed
// exactly that. "The bandages binding …" is the outside bandage coming off
// (an UNWRAP printed it, and the next HEALTH had the chest bleeding outside
// while still tended inside), and it is also how a bandage wears out on its own.
// The inside one wearing out is "The bandages compressing your … fall apart"
// (Agan, 2026-12-08, 09:02–09:05; about other people the game also says
// "… become useless and fall apart", which the pattern allows). Bandages
// lasted about 31 minutes in that capture; the doll never times them, it waits
// for the line.
//
// "Your wound" with no part ("You work carefully at tending your wound.") is
// the lodged-item removal, and lines about someone else ("his wounded …") are
// not about you; neither matches.

export interface TendEvent {
  /** Lich's body part words: "right eye", "chest". */
  part: string
  internal: boolean
  /** True: the wound was bandaged. False: the bandage came off. */
  on: boolean
}

const TEND_RE = /^(?:You work|[A-Z][\w'-]* works) carefully at (tending|binding) your wounded ([a-z ]+?)(?:, attempting\b| as \w+ attempts\b|\.)/
const BANDAGE_OFF_RE = /^The bandages binding your ([a-z ]+?) soak through with blood/
const BINDING_OFF_RE = /^The bandages compressing your ([a-z ]+?) (?:become useless and )?fall apart/

/** One tending line, or null. Only parts the doll knows (healthPartId). */
export function parseTendLine(line: string): TendEvent | null {
  const t = line.trim()
  let m = TEND_RE.exec(t)
  if (m) return healthPartId(m[2]) ? { part: m[2], internal: m[1] === 'binding', on: true } : null
  m = BANDAGE_OFF_RE.exec(t)
  if (m) return healthPartId(m[1]) ? { part: m[1], internal: false, on: false } : null
  m = BINDING_OFF_RE.exec(t)
  if (m) return healthPartId(m[1]) ? { part: m[1], internal: true, on: false } : null
  return null
}

/** The report with one tending line applied. A bandaged wound reads as
 *  "(tended)" (stopped), which is what HEALTH listed after each tend in the
 *  captures. A bandage that came off reads as bleeding again at the lowest
 *  rate (empty rate words): the line doesn't say how fast, and the next HEALTH
 *  does. The wounds, the report's time and its source are left alone: this is
 *  not a HEALTH reply. No report yet starts one with no source. */
export function applyTend(r: HealthReport | null, ev: TendEvent, at: number): HealthReport {
  const base: HealthReport = r ?? { wounds: [], bleeders: [], at, unknown: 0 }
  const id = healthPartId(ev.part)
  const rest = base.bleeders.filter(b => !(b.internal === ev.internal && healthPartId(b.part) === id))
  const b: HealthBleeder = ev.on
    ? { part: ev.part, rate: '(tended)', severity: 1, bleeding: false, tended: true, clotted: false, internal: ev.internal }
    : { part: ev.part, rate: '', severity: 2, bleeding: true, tended: false, clotted: false, internal: ev.internal }
  return { ...base, bleeders: [...rest, b] }
}

// ── Healing, read as it happens ──
//
// Squabbles' Regenerate (2026-12-10, Knowledge.md): every pulse says which
// parts improved, "The internal wounds to your left hand and right hand feel
// better." (no level, so it is NOT read), and once a part is done, "The
// internal wounds to your right hand, head and left hand are fully healed."
// and "The internal scars to your head, right hand and left hand are fully
// healed." That one is definite, so it clears those parts. Lich doesn't read
// either line. Both sides have been seen (external scars from 14:35 on the
// same day; an external WOUNDS line from Regenerate never has). Parts are
// joined by ", " and " and ".

export interface HealEvent {
  internal: boolean
  /** Scars healed (else wounds). */
  scar: boolean
  /** Lich's part words ("right hand", "head"). */
  parts: string[]
}

const HEAL_LINE_RE = /^The (internal|external) (wounds|scars) to your (.+?) (?:are|is) fully healed\.$/
// An empath taking your wounds (Squabbles on Sekmeht, 2026-12-10): the parts
// come BEFORE the noun. "Your internal head, neck, … and left eye wounds feel
// fully healed." and the same for scars. The empath's own copy starts "You
// sense that Sekmeht's …" and is about someone else, so it never matches.
const HEAL_TAKEN_RE = /^Your (internal|external) (.+?) (wounds|scars) feel fully healed\.$/

/** A "… fully healed." line about YOUR body, or null. */
export function parseHealLine(line: string): HealEvent | null {
  const t = line.trim()
  let internal: string, list: string, noun: string
  const a = HEAL_LINE_RE.exec(t)
  if (a) [internal, noun, list] = [a[1], a[2], a[3]]
  else {
    const b = HEAL_TAKEN_RE.exec(t)
    if (!b) return null
    ;[internal, list, noun] = [b[1], b[2], b[3]]
  }
  const parts = list.split(/,\s*|\s+and\s+/).map(s => s.trim()).filter(p => !!healthPartId(p))
  return parts.length ? { internal: internal === 'internal', scar: noun === 'scars', parts } : null
}

/** The last reply with those wounds (or scars) gone; a healed wound also
 *  takes that side's bleeding with it. Time and source are left alone: this
 *  is not a reply. */
export function applyHeal(r: HealthReport | null, ev: HealEvent): HealthReport | null {
  if (!r) return r
  const ids = new Set(ev.parts.map(healthPartId))
  const hit = (part: string) => ids.has(healthPartId(part))
  return {
    ...r,
    wounds: r.wounds.filter(w => !(hit(w.part) && w.internal === ev.internal && w.scar === ev.scar)),
    bleeders: ev.scar ? r.bleeders : r.bleeders.filter(b => !(hit(b.part) && b.internal === ev.internal)),
  }
}

/** The last reply without its nerve WOUND (inside skin, healthByPart's
 *  'nerves'); the nerve scar stays. For when the injury window's nerve slot
 *  shows a rank: it then tracks the nerves live (Squabbles' Regenerate,
 *  2026-12-10: Nsys2 → Nsys3 → Nsys2 → Nsys1 → healthy as it healed, while
 *  HEALTH's level sat unchanged), so HEALTH's older level must not hold the
 *  outline up. The same object when there is nothing to drop. */
export function dropNerveWound(r: HealthReport | null): HealthReport | null {
  if (!r || !r.wounds.some(w => w.internal && !w.scar && healthPartId(w.part) === 'skin')) return r
  return { ...r, wounds: r.wounds.filter(w => !(w.internal && !w.scar && healthPartId(w.part) === 'skin')) }
}

// ── Acid, read as it happens ──
//
// A box trap (Sekmeht, 2026-12-10, 16:54:25): "A stream of corrosive acid
// sprays out from the crate, catching you in the abdomen as you leap back in
// terror." then, exactly every 20 s, "You hear a faint sizzling sound as your
// hauberk is slowly eaten away by acid." (16:54:45 … 16:55:45, four of them),
// and then nothing: no line ends it, no indicator, no wound, and HEALTH and
// LOOK never mention it. So it is on from the spray and over once a sizzle is
// overdue (ACID_GRACE_MS, one 20 s beat plus room for lag).
export const ACID_GRACE_MS = 30_000

// ── Disintegration ──────────────────────────────────────────────────────────
// A teleport trap with its moon down (Sekmeht, 2026-12-10, 16:58:25). The
// death stream says, with a space before the "*":
//   <pushStream id="death"/> * <a exist="-10155641" noun="Sekmeht">Sekmeht</a> just disintegrated!
// Everyone in the room sees it, so only the character's own name counts.
export function isOwnDisintegration(line: string, character: string): boolean {
  const t = line.trim()
  if (!character || !t.endsWith(' just disintegrated!')) return false
  return t.replace(/^\*\s*/, '').toLowerCase() === `${character} just disintegrated!`.toLowerCase()
}
const ACID_SPRAY_RE = /^A stream of corrosive acid sprays out from the .+?, catching you in the ([a-z ]+?) as you\b/
const ACID_SIZZLE_RE = /^You hear a faint sizzling sound as your .+? is slowly eaten away by acid\./

export interface AcidEvent { kind: 'spray' | 'sizzle'; part: string | null }

/** An acid line about YOU, or null. */
export function parseAcidLine(line: string): AcidEvent | null {
  const t = line.trim()
  const m = ACID_SPRAY_RE.exec(t)
  if (m) return { kind: 'spray', part: healthPartId(m[1]) ? m[1] : null }
  return ACID_SIZZLE_RE.test(t) ? { kind: 'sizzle', part: null } : null
}

// ── Fire, read as it happens ──
//
// Agan vs adult wyverns, 2026-12-08 (Knowledge.md, "Poison and fire"). One
// part burns; no indicator or dialog field ever marks it.
//   … The flames *WHOOSH* around your neck, setting it on fire!   (starts)
//   You thrash around on the ground as the flames consume your neck!   (lying)
//   You run around in circles as the flames consume your neck!   (standing)
//   You frantically run around in circles as the flames …   (later)
//   You scream in agony and run around in circles as the flames …   (later)
//   The flames extinguish themselves.   (out; names no part)
// It survived a logout. Each "consume" line names the part, so a fire that
// started while we weren't watching still shows from its next one.
export interface FireEvent { part: string | null; on: boolean }
const FIRE_ON_RE = /\byour ([a-z .]+?), setting it on fire!/
const FIRE_TICK_RE = /^You [a-z ]*? as the flames consume your ([a-z .]+?)!/
const FIRE_OUT_RE = /^The flames extinguish themselves\./

/** A line about YOUR fire, or null. */
export function parseFireLine(line: string): FireEvent | null {
  const t = line.trim()
  if (FIRE_OUT_RE.test(t)) return { part: null, on: false }
  const m = FIRE_ON_RE.exec(t) ?? FIRE_TICK_RE.exec(t)
  return m && healthPartId(m[1]) ? { part: m[1], on: true } : null
}

/** A fire line applied to the last reply. Out clears every part (the line
 *  names none; only one part has ever been seen burning at once). */
export function applyFire(r: HealthReport | null, ev: FireEvent, at: number): HealthReport {
  const base: HealthReport = r ?? { wounds: [], bleeders: [], at, unknown: 0 }
  const now = base.burning ?? []
  if (!ev.on) return now.length ? { ...base, burning: [] } : base
  const id = healthPartId(ev.part!)
  if (now.some(p => healthPartId(p) === id)) return base
  return { ...base, burning: [...now, ev.part!] }
}

/** LOOK at yourself starts "You are <full name>, a <race>." (Agan's capture,
 *  2026-12-07: "You are Agan Aldaran of Elanthia, a Human."). Group 1 is the
 *  name; the caller checks it is the character's own. */
export const SELF_LOOK_RE = /^You are (.+), an? [A-Z][A-Za-z' ]+\.\s*$/

/** A HEALTH reply starts with this line (Lich: check_health's start pattern). */
export const HEALTH_START_RE = /^Your body feels\b/

/** Lich's body part words → the doll's part ids. "tail" and "skin" pass
 *  through; anything else is unknown (null). */
export function healthPartId(part: string): string | null {
  const p = part.toLowerCase().trim()
  const side = p.startsWith('right ') ? 'right' : p.startsWith('left ') ? 'left' : ''
  const base = side ? p.slice(side.length + 1) : p
  switch (base) {
    case 'head': case 'neck': case 'chest': case 'abdomen': case 'back': case 'tail': case 'skin':
      return side ? null : base
    case 'arm': case 'hand': case 'leg': case 'eye':
      return side ? side + base[0].toUpperCase() + base.slice(1) : null
  }
  return null
}

/** What the doll draws for one body part, from one HEALTH reply. */
export interface PartHealth {
  /** Worst open wound, external / internal, 0 = none. 1–8. */
  external: number
  internal: number
  /** Worst scar, 0 = none. */
  scar: number
  /** Worst INSIDE scar, 0 = none: the window never shows these (Squabbles'
   *  "a confused look with sporadic twitching of the forehead", level 7,
   *  2026-12-10), so withInsideWounds carries them over like inside wounds. */
  scarInternal: number
  /** Any wound or scar at 8: the part is useless. */
  useless: boolean
  /** The most destructive look among its level-8 wounds (torn > cavity >
   *  crushed > blind > limp), and whether that one is a scar (healed). */
  uselessLook?: UselessLook
  uselessScar?: boolean
  bleedExternal?: HealthBleeder
  bleedInternal?: HealthBleeder
}

const LOOK_RANK: Record<UselessLook, number> = { limp: 1, blind: 2, crushed: 3, cavity: 4, torn: 5 }

/** Group a report by the doll's part ids. Parts Lich names that the doll has
 *  no id for are dropped; "skin" is kept (the list shows it).
 *
 *  An INSIDE wound to the skin is NERVE damage, and is grouped under
 *  'nerves', not 'skin'. DragonRealms' wound tables have one skin/nerve
 *  location (Elanthipedia, Damage), and Lich files the nerve wordings ("some
 *  severe twitching", "difficulty controlling actions", "partial paralysis of
 *  the entire body") as skin, internal; the outside ones are rashes and
 *  discoloration. Agan's capture (2026-12-08, 10:51–10:53) had HEALTH saying
 *  all three while the injuries dialog's nerve slot stayed healthy, so this is
 *  the only nerve signal. */
export function healthByPart(r: HealthReport | null | undefined): Record<string, PartHealth> {
  const out: Record<string, PartHealth> = {}
  if (!r) return out
  const get = (id: string) => (out[id] ??= { external: 0, internal: 0, scar: 0, scarInternal: 0, useless: false })
  for (const w of r.wounds) {
    const base = healthPartId(w.part)
    const id = base === 'skin' && w.internal ? 'nerves' : base
    if (!id) continue
    const p = get(id)
    if (w.scar) { p.scar = Math.max(p.scar, w.severity); if (w.internal) p.scarInternal = Math.max(p.scarInternal, w.severity) }
    else if (w.internal) p.internal = Math.max(p.internal, w.severity)
    else p.external = Math.max(p.external, w.severity)
    if (w.severity >= 8) {
      p.useless = true
      if (w.look) {
        const rank = LOOK_RANK[w.look], cur = p.uselessLook ? LOOK_RANK[p.uselessLook] : 0
        // A raw wound outranks a healed one of the same look.
        if (rank > cur || (rank === cur && p.uselessScar && !w.scar)) { p.uselessLook = w.look; p.uselessScar = w.scar }
      }
    }
  }
  for (const b of r.bleeders) {
    const id = healthPartId(b.part)
    if (!id) continue
    const p = get(id)
    const key = b.internal ? 'bleedInternal' : 'bleedExternal'
    const prev = p[key]
    if (!prev || b.severity > prev.severity) p[key] = b
  }
  return out
}
