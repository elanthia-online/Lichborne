// Injuries Doll body parameters (Experience #4, DESIGN §34.9) — what each
// DragonRealms player race and gender looks like, as numbers the rig in
// dollRig.ts turns into a pixel figure.
//
// A race is a PARAMETER SET over one shared body, never its own sprite: head
// size, shoulder/waist/hip widths, limb thickness, and a few feature flags
// (tail, ears, beard, hair, fur, scales). Every race is drawn filling the same
// height, so a Gnome is not drawn tiny; its proportions (a big head, short
// limbs) carry the difference. Gender changes the torso and limb widths only.
//
// The physical facts come from the race pages on Elanthipedia (read
// 2026-12-06): Dwarves short and wide with beards on both sexes; Elotheans
// tall, thin, large eyes; Gor'Togs massive, hairless, dark green; Halflings
// half height with furry feet; S'Kra Mur scaled with a short tail and no hair
// or breasts; Rakash looking Human, with no tail and no wolf's ears,
// outside moonskin (Sekmeht, 2026-12-11; the ears and bushy tail come with moonskinParams); Prydaen with short fur, a long tail and pointed tufted ears; Gnomes
// the smallest, with slightly pointed ears; Kaldar a Human on a grand scale.
// Where a page says nothing (skin and hair colour for most races, Elf ears),
// the value is a stylistic default, not a claim about the game.
//
// Colours here are a DEPICTED OBJECT's baked palette (UX standard #9a: the
// figure keeps its own colours; everything around it follows the theme). The
// wound colours are NOT here: they come from the theme's --injury-wound*
// vars in CSS.

export type DollRace =
  | 'human' | 'elf' | 'dwarf' | 'elothean' | 'gortog' | 'halfling'
  | 'skramur' | 'rakash' | 'prydaen' | 'gnome' | 'kaldar'

export type DollGender = 'male' | 'female'

export const DOLL_RACES: DollRace[] = [
  'human', 'elf', 'dwarf', 'elothean', 'gortog', 'halfling',
  'skramur', 'rakash', 'prydaen', 'gnome', 'kaldar',
]

export const RACE_LABELS: Record<DollRace, string> = {
  human: 'Human', elf: 'Elf', dwarf: 'Dwarf', elothean: 'Elothean',
  gortog: "Gor'Tog", halfling: 'Halfling', skramur: "S'Kra Mur",
  rakash: 'Rakash', prydaen: 'Prydaen', gnome: 'Gnome', kaldar: 'Kaldar',
}

// The game's own spelling (the `info` sheet's Race field) → our key. Letters
// only, lowercased, so "Gor'Tog" and "S'Kra Mur" match; "Halfling (Olvi)"
// style suffixes are cut at the first non-letter run after the name.
export function raceFromGame(raw: string | null | undefined): DollRace | null {
  if (!raw) return null
  const key = raw.toLowerCase().split('(')[0].replace(/[^a-z]/g, '')
  if (key === 'olvi') return 'halfling'
  return (DOLL_RACES as string[]).includes(key) ? key as DollRace : null
}

export function genderFromGame(raw: string | null | undefined): DollGender | null {
  const g = (raw ?? '').trim().toLowerCase()
  return g === 'male' ? 'male' : g === 'female' ? 'female' : null
}

/** Everything the rig needs to draw one body. Lengths are grid pixels. */
export interface BodyParams {
  headH: number; headW: number
  neckH: number; neckW: number          // neckW is a HALF width
  shoulderW: number; waistW: number; hipW: number   // half widths
  /** Shoulder-to-hip as a share of the height below the neck. */
  torsoFrac: number
  armR: number; forearmR: number; handR: number
  thighR: number; calfR: number
  /** Where the fingertips hang: a share of the way from the crotch to the
   *  knee (0.45 = a little above mid-thigh). The arm's length follows from it,
   *  so a short-legged race's hands don't reach its knees (Sekmeht,
   *  2026-12-09: a Gnome's and a Halfling's did, as a share of the legs). */
  armReach: number
  eyeW: number; eyeH: number
  hair: 'none' | 'short' | 'long'
  /** 'high': a tall bare forehead, the hair starting far back on the crown
   *  (Elotheans, from Simutronics' race art, Sekmeht 2026-12-11). */
  hairline: 'normal' | 'high'
  beard: 'none' | 'short' | 'long' | 'goatee'
  /** A patchy or sparse beard: skin shows through on the face. */
  beardSparse: boolean
  mustache: 'none' | 'thin' | 'full' | 'droop'
  /** Ears: human side ears, pointed side ears, or tall ears on top. */
  ears: 'side' | 'pointed' | 'none' | 'tall' | 'tufted'
  tail: 'none' | 'thick' | 'long'
  texture: 'none' | 'scales' | 'fur'
  /** A beast's face: 'wolf' (a Rakash in moonskin: pale muzzle, dark nose, a
   *  snarl with fangs, cheek tufts and a ruff) or 'cat' (a Prydaen: slit
   *  pupils, a pink nose, a cat's mouth, whiskers, pink inside the ears). */
  beastFace: 'none' | 'wolf' | 'cat' | 'lizard'
  /** A dark crest along the top of the head (a S'Kra Mur man, from Simutronics' art). */
  crest: boolean
  /** Little face touches from Simutronics' art: rosy cheeks and curly hair
   *  (Halflings), a big round nose (Gnomes). */
  blush: boolean
  curly: boolean
  bigNose: boolean
  /** Pale claws at the fingertips (a Rakash in moonskin). */
  claws: boolean
  barefoot: boolean
  /** Tufts of hair on the tops of bare feet (Halflings' "furry feet"). A paw
   *  (Prydaen, moonskin) is the body's own fur instead. */
  furryFeet: boolean
  bust: boolean
  /** A woman's figure: a pinched waist and wider hips (every race, S'Kra Mur
   *  included; `bust` is separate because she has none). */
  curvy: boolean
  palette: DollPalette
}

export interface DollPalette {
  skin: string; hair: string; tunic: string; pants: string
  boot: string; belt: string; buckle: string; eye: string; mouth: string
}

const CLOTHES = { tunic: '#4f6a3c', pants: '#6b4a2e', boot: '#4a3020', belt: '#33210f', buckle: '#c8a040' }

const HUMAN_MALE: BodyParams = {
  headH: 15, headW: 13, neckH: 2, neckW: 3,
  shoulderW: 11, waistW: 8, hipW: 8.4, torsoFrac: 0.37,
  armR: 3, forearmR: 2.6, handR: 2.5, thighR: 4, calfR: 3.2, armReach: 0.45,
  eyeW: 1, eyeH: 2, hair: 'short', hairline: 'normal', beard: 'none', beardSparse: false, mustache: 'none', ears: 'side', tail: 'none',
  texture: 'none', beastFace: 'none', crest: false, blush: false, curly: false, bigNose: false, claws: false, barefoot: false, furryFeet: false, bust: false, curvy: false,
  palette: { skin: '#d6a07a', hair: '#5a3a22', eye: '#1c1410', mouth: '#9a5a48', ...CLOTHES },
}

// Per race: what differs from a Human of the same gender. Applied over the
// gender base below, so a Dwarf woman is a Human woman with the Dwarf changes.
type RaceDelta = Partial<Omit<BodyParams, 'palette'>> & { palette?: Partial<DollPalette>; scale?: number }

const RACE_DELTA: Record<DollRace, RaceDelta> = {
  human: {},
  elf: { headH: 14, headW: 12, shoulderW: 10, waistW: 7, hipW: 7.6, torsoFrac: 0.35, scale: 0.88,
    ears: 'pointed', palette: { skin: '#e6c29c', hair: '#c9a85a' } },
  dwarf: { headH: 19, headW: 16, neckH: 1, neckW: 4, shoulderW: 14, waistW: 12, hipW: 12,
    torsoFrac: 0.47, scale: 1.35, beard: 'long', palette: { skin: '#c98a62', hair: '#8a4422' } },
  elothean: { headH: 16, headW: 12, hairline: 'high', shoulderW: 9.6, waistW: 6.8, hipW: 7.2, scale: 0.82,
    eyeW: 2, eyeH: 2, palette: { skin: '#e3cbb0', hair: '#2e2638' } },
  gortog: { headH: 13, headW: 13, neckH: 2, neckW: 5, shoulderW: 16, waistW: 12.5, hipW: 12,
    torsoFrac: 0.39, scale: 1.45, hair: 'none', palette: { skin: '#4c6a3a', mouth: '#2c3a20' } },
  halfling: { headH: 21, headW: 17, neckH: 1, shoulderW: 10.5, waistW: 9, hipW: 9.4, torsoFrac: 0.45,
    scale: 1.1, barefoot: true, furryFeet: true, blush: true, curly: true, palette: { skin: '#d8a27c', hair: '#6a4426', mouth: '#c27466' } },
  // Eyes 2×2 in a bright gold (Sekmeht, 2026-12-09: 1×2 amber on green
  // scales didn't read as eyes at all); the scale texture also stays off the
  // skin around them (shadeFigure).
  // A reptile's face (nostrils, a long mouth, a pale throat), and a crest on
  // the men (Simutronics' art; Sekmeht, 2026-12-11).
  // "Slitted pupils slash its eyes down the middle" (Concept:S'Kra_Mur): 3 wide.
  skramur: { neckH: 3, ears: 'none', hair: 'none', tail: 'thick', texture: 'scales', beastFace: 'lizard',
    eyeW: 3, eyeH: 2,
    bust: false, palette: { skin: '#7f9452', mouth: '#4a5a2c', eye: '#f2c230' } },
  // Outside moonskin a Rakash looks Human: no tail, human ears. Concept:Rakash
  // gives the tail and the tall curved ears to the "half-Human form", the furry
  // one with a short snout, which is moonskin (Sekmeht, 2026-12-11).
  rakash: { palette: { skin: '#c9996e', hair: '#4a3626', eye: '#6a4a18' } },
  // Feline all the time, no change of form (Sekmeht, 2026-12-11): short smooth
  // fur, pointed tufted ears, a long tail, "the glint of claws" at the hands,
  // bare feet, and hair (a "mane": Simutronics' art shows the male's long and
  // golden), so a LOOK's mane sets it like anyone's hair.
  prydaen: { shoulderW: 10.4, waistW: 7.4, scale: 0.95, ears: 'tufted', tail: 'long', hair: 'short', barefoot: true,
    texture: 'fur', claws: true, beastFace: 'cat', eyeW: 3, palette: { skin: '#b58a5c', hair: '#3a2a1c', eye: '#4a7a2a', mouth: '#c47872' } },
  gnome: { headH: 24, headW: 20, neckH: 1, shoulderW: 10, waistW: 9, hipW: 9.4, torsoFrac: 0.46,
    scale: 1.05, ears: 'pointed', bigNose: true, palette: { skin: '#e2b290', hair: '#9a9488' } },
  kaldar: { headH: 14, shoulderW: 13, waistW: 9.5, hipW: 9.6, scale: 1.2,
    palette: { skin: '#c48a62', hair: '#3c2a1a' } },
}

const LIMBS: Array<keyof BodyParams> = ['armR', 'forearmR', 'handR', 'thighR', 'calfR']

/**
 * A Rakash in moonskin, from a Rakash's own parameters. Elanthipedia ("Rakash",
 * "Moonskin"): "very much like wolf-men", still upright; fur over the body, a
 * snout, fangs, claws, "powerfully muscled". So: fur texture, a muzzle with
 * fangs, claws, a heavier build, and the wolf's tall ears and bushy tail, which
 * a Rakash has only in moonskin ("they grow fur and tails"; Sekmeht, 2026-12-11:
 * outside it they look Human, with no tail and no wolf's ears).
 */
export function moonskinParams(b: BodyParams): BodyParams {
  return {
    ...b, texture: 'fur', beastFace: 'wolf', claws: true, ears: 'tall', tail: 'thick', eyeW: 2, barefoot: true,
    shoulderW: b.shoulderW * 1.1, armR: b.armR * 1.12, forearmR: b.forearmR * 1.12, handR: b.handR * 1.08,
    // A dark mouth: the fangs are set inside it, and on a pale snout they show only against the dark.
    thighR: b.thighR * 1.06, calfR: b.calfR * 1.06, palette: { ...b.palette, mouth: '#3a1418' },
  }
}

/** The parameters for one race and gender. Pure; cache the RESULT of the rig, not this. */
export function bodyParams(race: DollRace, gender: DollGender): BodyParams {
  const base: BodyParams = gender === 'female'
    ? { ...HUMAN_MALE, shoulderW: 9.6, waistW: 7, hipW: 9.6, hair: 'long', bust: true, curvy: true,
        palette: { ...HUMAN_MALE.palette } }
    : { ...HUMAN_MALE, palette: { ...HUMAN_MALE.palette } }
  const { scale = 1, palette, ...rest } = RACE_DELTA[race]
  const out: BodyParams = { ...base, ...rest, palette: { ...base.palette, ...palette } }
  // A race's own widths are written for a man; keep a woman's torso relation.
  if (gender === 'female' && race !== 'human') {
    out.shoulderW = (rest.shoulderW ?? HUMAN_MALE.shoulderW) * 0.88
    out.waistW = (rest.waistW ?? HUMAN_MALE.waistW) * 0.88
    // Hips at least as wide as the shoulders (Sekmeht, 2026-12-08: "a splash
    // of beauty", curves you can see, nothing exaggerated).
    out.hipW = Math.max(out.hipW, out.waistW + 1.6, out.shoulderW)
  }
  const genderScale = gender === 'female' ? 0.9 : 1
  // A big race's legs take its whole scale; its arms less and its hands less
  // again, or a Gor'Tog's arms were as thick as its legs and its hands bigger
  // than its head (Sekmeht, 2026-12-09).
  const limbScale: Partial<Record<keyof BodyParams, number>> = {
    armR: Math.pow(scale, 0.7), forearmR: Math.pow(scale, 0.7), handR: Math.pow(scale, 0.5),
  }
  for (const k of LIMBS) (out[k] as number) = (out[k] as number) * (limbScale[k] ?? scale) * genderScale
  // Slimmer upper arms, so the bust and waist show between them.
  if (gender === 'female') out.armR *= 0.85
  if (race === 'skramur') { out.bust = false; out.crest = gender === 'male' }
  if (race === 'dwarf' && gender === 'female') out.beard = 'short'
  return out
}
