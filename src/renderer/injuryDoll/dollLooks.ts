// Injuries Doll — your character's own colours: skin, hair colour and length,
// and eyes, read from a LOOK at yourself (Sekmeht, 2026-12-10: "not every
// Gor'Tog is green").
//
// Pure, no React. `parseLooks` takes the lines of one LOOK reply and returns
// the game's own words; `looksPalette` turns them into colours and a hair
// shape for the doll. The word lists are Elanthipedia's Character Manager
// (https://elanthipedia.play.net/Character_Manager, read 2026-12-10); the
// colours are ours, chosen to read on the pixel figure.
//
// The sentence shapes are taken from real LOOKs in the session logs:
//   "You have stormy grey eyes.  You have cropped blue-black hair, with tanned skin."  (Agan)
//   "… tilted almond-shaped turquoise eyes, …  Your black hair is long and wavy, and is
//    worn arranged in an intricate Elven braid.  You have pale skin and a slender figure."  (Destynee)
//   "Binu has gold-flecked stormy grey eyes.  His golden brown hair is shoulder length and
//    thick, …  He has copper skin and an athletic build."  (Binu, LOOKed at by Agan)
//   "… silver-flecked steely grey eyes."  "You have green-grey skin and a well-defined build."  (Sekmeht)
//   "You have black eyes.  You are bald, with pale skin."  (Squabbles, a bald Rakash, 2026-12-11)
// A word is only taken when it is one of the Character Manager's own, so
// wound text ("bleeding from the eyes", "sores all over the skin", "a large
// skin rash") can never be read as a colour. Bald is read only from its own
// sentence ("You are bald"); a LOOK with no hair sentence at all (a headless
// corpse) keeps the last reading.

/** The game's own words from a LOOK, each optional (a headless corpse's LOOK
 *  has no eyes or hair, and keeps what was read before). */
export interface DollLooks {
  skin?: string; hairColor?: string; hairLength?: string; eye?: string
  /** "<colour> fur": a Prydaen's coat, or a Rakash's in moonskin. Kept apart
   *  from `skin` because a Rakash has both (the Character Manager's "Rakash
   *  (Moonskin Fur)" table pairs each fur with a human-form skin, and Shifting
   *  changes them separately). */
  fur?: string
  /** The second colour of a two-colour coat: "a grey and white coat" (Squabbles
   *  in moonskin, 2026-12-18) is grey fur with white markings, the Character
   *  Manager's "Fur Markings" for a Rakash in moonskin. */
  furMark?: string
  /** A coat's face masking (the Character Manager's "Secondary Colour"):
   *  "a silvered black and grey coat with grey masking" (Voltr, LOOKed at by
   *  Squabbles, 2026-12-18). */
  furMask?: string
  /** Facial hair, as the doll draws it (classes, not the game's words): set
   *  only by a LOOK that has a facial-hair sentence or "You are clean shaven." */
  beard?: 'none' | 'short' | 'long' | 'goatee'
  beardSparse?: boolean
  mustache?: 'none' | 'thin' | 'full' | 'droop'
}

// ── Colours ──────────────────────────────────────────────────────────────────
// null = a word that describes texture, not colour (smooth, pockmarked, …),
// or a pattern (calico, mottled): the race's own colour stays.

export const SKIN_COLORS: Record<string, string | null> = {
  // Most races
  'pale': '#f0d2bc', 'fair': '#e8bf9f', 'tanned': '#c68e62', 'rosy': '#e2a68e',
  'copper': '#b4703f', 'dark': '#7c4c2e', 'dark brown': '#5c3a24', 'black': '#3a261a',
  'ebon': '#2c1e18', 'translucent': '#f4e6de', 'blue-veined': '#e8d4ce',
  'smooth': null, 'pockmarked': null, 'leathery': null, 'weathered': null,
  'wrinkled': null, 'freckled': null,
  // Gor'Tog
  'pale green': '#9cb07a', 'green': '#5e8a3c', 'olive': '#7d7a3e', 'emerald': '#3f8a4e',
  'jade': '#4f8a6a', 'dusky olive': '#5e5c36', 'green-grey': '#6f7f62', 'dark green': '#3c5a2c',
  'bronze-green': '#8a7d3c', 'coppery-green': '#7d6c3a',
  // S'Kra Mur scales
  'grey': '#8a8a84', 'sorrel': '#9c5a32', 'brown': '#7a5232', 'green-brown': '#5e5a30',
  'golden': '#c8a040', 'silver': '#b8bcc0', 'white': '#e8e6e0', 'dark gold-edged': '#6e5a24',
  'red-gold': '#b8642c', 'mottled': null, 'speckled': null, 'camouflage': null,
  // Prydaen fur
  'blue-grey': '#7d8a99', 'sandy': '#c8aa78', 'tawny': '#c08a48', 'sepia': '#704a2c',
  'rust-colored': '#a0522d', 'orange': '#d07a32', 'creamy white': '#f0e6d0',
  'calico': null, 'tortoiseshell': null,
  // Rakash fur
  'blonde': '#d8bc7a', 'agouti': '#8a6e4c', 'tan': '#c09a6e', 'ruddy': '#a85a3a',
  'sable': '#3e2c22', 'silvered black': '#4a4a50', 'brindled': '#6e5038', 'fawn': '#c8a47a',
  'russet': '#8a4a2a', 'piebald': null, 'tri-color': null,
}

/** Where a word means a different colour on a coat than on skin: "black"
 *  skin is a deep brown, a black coat is black (Rakash moonskin, Prydaen). */
const FUR_COLORS: Record<string, string> = { 'black': '#26252a' }
const furColor = (w: string | undefined) => (w ? (has(FUR_COLORS, w) ? FUR_COLORS[w] : SKIN_COLORS[w]) : null)

export const HAIR_COLORS: Record<string, string> = {
  'grey': '#8c8c8c', 'white': '#ece8e0', 'snow-white': '#f6f6f2', 'silver': '#c0c4c8',
  'platinum': '#e0dccc', 'silver-gilt': '#d8cfa0', 'flaxen': '#dcc88a', 'blonde': '#d8b868',
  'ash-blonde': '#c8b890', 'honey': '#c89a4a', 'golden': '#d0a030', 'amber': '#c07a20',
  'bright orange': '#ff7a1a', 'red': '#a8321e', 'ginger': '#c0602a', 'red-gold': '#c0702c',
  'strawberry': '#d08a6a', 'auburn': '#8a3a1e', 'russet': '#7a3a1c', 'golden brown': '#8a5e2a',
  'mouse brown': '#7a6450', 'light brown': '#8a6440', 'brunette': '#4e3020', 'brown': '#5a3a22',
  'dark brown': '#3e2818', 'black': '#1e1a18', 'blue-black': '#1a1c2c', 'bright green': '#3ac040',
  'deep blue': '#24408a', 'deep purple': '#4e2a6a', 'lavender': '#b49ad8',
}

export const EYE_COLORS: Record<string, string> = {
  'blue': '#3a6ad0', 'gold': '#d0a020', 'crystal blue': '#6ab0f0', 'sapphire': '#1e3aa0',
  'turquoise': '#30c0c0', 'blue-green': '#2a9a8a', 'emerald': '#1e9a4a', 'crystal green': '#6ae09a',
  'moss-green': '#6a8a3a', 'leaf-green': '#4aa03a', 'green': '#3a9a3a', 'jade': '#3a8a6a',
  'hazel': '#8a6a30', 'topaz': '#d09a3a', 'milky blue': '#a8c0e0', 'amber': '#d08a20',
  'ale-brown': '#8a5a20', 'brown': '#6a4020', 'dark': '#2a1e18', 'dark brown': '#3a2414',
  'black': '#121010', 'silver': '#c0c8d0', 'milky white': '#e8e8e0', 'steely grey': '#6a7a88',
  'stormy grey': '#5a6470', 'grey': '#8a8a8a', 'blue-grey': '#6a7a9a', 'violet': '#8a4ad0',
  'red': '#c02020', 'clear colored': '#d8e8f0',
}

/** The Character Manager's hair lengths → the doll's three hair shapes. */
export const HAIR_LENGTHS: Record<string, 'none' | 'short' | 'long'> = {
  'bald': 'none', 'thinning': 'short', 'cropped': 'short', 'short': 'short',
  'shoulder length': 'long', 'long': 'long', 'very long': 'long',
}

// ── Reading ──────────────────────────────────────────────────────────────────

const byLength = (o: object) => Object.keys(o).sort((a, b) => b.length - a.length)
const HAIR_WORDS = byLength(HAIR_COLORS)
const EYE_WORDS = byLength(EYE_COLORS)
const LENGTH_WORDS = byLength(HAIR_LENGTHS)

/** Own keys only: a bare `in` also finds built-ins ("constructor"), and a
 *  function as a colour would throw during render (bug check, 2026-12-11). */
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const SKIN_WORDS = byLength(SKIN_COLORS)

/** The skin/fur word a descriptor ends with: a colour first ("short tawny"
 *  → tawny), else a texture word (which keeps the race's colour). */
function skinWordIn(text: string): string | undefined {
  return endsWithWord(text, SKIN_WORDS.filter(w => SKIN_COLORS[w])) ?? endsWithWord(text, SKIN_WORDS)
}

/** The longest known word that `text` ends with, as a whole word. */
function endsWithWord(text: string, words: string[]): string | undefined {
  const t = text.toLowerCase().trim()
  return words.find(w => t === w || t.endsWith(' ' + w))
}

/** The first known length word in `text`, longest first ("very long" before "long"). */
function lengthIn(text: string): string | undefined {
  const t = ' ' + text.toLowerCase() + ' '
  return LENGTH_WORDS.find(w => t.includes(' ' + w + ' '))
}

/** Skin, hair and eye words from the lines of one LOOK (at yourself, or at
 *  someone: the third-person forms are read too). Fields not found are left
 *  out. */
export function parseLooks(lines: readonly string[]): DollLooks {
  const out: DollLooks = {}
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ')
    // Clauses: a skin or eye phrase never crosses a comma or a full stop.
    for (const clause of line.split(/[.,;]/)) {
      if (out.eye === undefined) {
        const m = /([a-z][a-z' -]*?) eyes\b/i.exec(clause)
        const w = m && endsWithWord(m[1], EYE_WORDS)
        if (w) out.eye = w
      }
      if (out.skin === undefined || out.fur === undefined) {
        const m = /\b(?:have|has|with) ([a-z][a-z' -]*?) (skin|scales|fur)\b/i.exec(clause)
        const w = m && skinWordIn(m[1])
        if (w) {
          if (m![2].toLowerCase() === 'fur') { if (out.fur === undefined) out.fur = w }
          else if (out.skin === undefined) out.skin = w
        }
      }
      if (out.hairColor === undefined && out.hairLength === undefined
          && /^\s*(?:You are|He is|She is) bald\b/i.test(clause)) {
        // "You are bald, with pale skin."  (Squabbles, a Rakash)
        out.hairLength = 'bald'
      }
      if (out.hairColor === undefined && out.hairLength === undefined) {
        // "You have cropped blue-black hair"
        const m = /\b(?:have|has) ([a-z][a-z' -]*?) (?:hair|mane)\b/i.exec(clause)
        if (m) {
          const len = lengthIn(m[1]), col = endsWithWord(m[1], HAIR_WORDS)
          if (len || col) { if (len) out.hairLength = len; if (col) out.hairColor = col }
        }
      }
    }
    // A list after one "have": "You have a shallow-featured face, almond-shaped
    // slitted dark eyes and an elegant snout, black scales, a thick tail and an
    // athletic build." (Valadus, a S'Kra Mur, 2026-12-11). In such a sentence a
    // clause that is ONLY "<colour> skin|scales|fur" or "<length> <colour> hair"
    // counts; anything longer (a wound, "a large skin rash") never does.
    for (const sentence of line.split('.')) {
      if (!/^\s*(?:You have|(?:He|She|[A-Z][a-z']+) has)\b/.test(sentence)) continue
      // A bare colour before a comma colours the next part: "pale, freckled skin".
      let bare: string | undefined
      for (const part of sentence.replace(/^\s*(?:You have|(?:He|She|[A-Z][a-z']+) has)\s+/, '').split(/,\s*|\s+and\s+/)) {
        const p = part.trim().replace(/^(?:an?|some)\s+/i, '')
        const prev = bare
        bare = has(SKIN_COLORS, p.toLowerCase()) && SKIN_COLORS[p.toLowerCase()] ? p.toLowerCase() : undefined
        const sk = /^([a-z][a-z' -]*?) (skin|scales|fur)$/i.exec(p)
        if (sk) {
          let w = skinWordIn(sk[1])
          if (w && !SKIN_COLORS[w] && prev) w = prev
          if (w) {
            if (sk[2].toLowerCase() === 'fur') { if (out.fur === undefined) out.fur = w }
            else if (out.skin === undefined) out.skin = w
          }
          continue
        }
        const hr = /^([a-z][a-z' -]*?) (?:hair|mane)$/i.exec(p)
        if (hr && out.hairColor === undefined && out.hairLength === undefined) {
          const len = lengthIn(hr[1]), col = endsWithWord(hr[1], HAIR_WORDS)
          if (len) out.hairLength = len
          if (col) out.hairColor = col
        }
      }
    }
    readCoat(line, out)
    readFacialHair(line, out)
    // "Your black hair is long and wavy, …" (the length runs to the comma).
    if (out.hairColor === undefined && out.hairLength === undefined) {
      const m = /\b(?:Your|His|Her) ([a-z][a-z' -]*?) (?:hair|mane) is ([a-z][a-z' -]*)/i.exec(line)
      if (m) {
        const col = endsWithWord(m[1], HAIR_WORDS), len = lengthIn(m[2])
        if (col) out.hairColor = col
        if (len) out.hairLength = len
      }
    }
  }
  return out
}

/** "<colour> coat" or "<colour> and <marking> coat": the game's word for the
 *  fur of a Rakash in moonskin. From Squabbles (2026-12-18, `look` while in
 *  moonskin): "You have black eyes, a grey and white coat and a slender
 *  tail." Read only in a "You have" / "<Name> has" sentence (never "You are
 *  wearing … a boiled-leather coat"), and only when the words before "coat"
 *  END in a known colour, so "a black leather coat" never counts. */
function readCoat(line: string, out: DollLooks): void {
  if (out.fur !== undefined) return
  for (const sentence of line.split('.')) {
    if (!/^\s*(?:You have|(?:He|She|[A-Z][a-z']+) has)\b/.test(sentence)) continue
    // No commas inside: the words between the previous comma (or "have") and "coat".
    const m = /(?:^|,|\bhave|\bhas)\s+([a-z][a-z' -]*?) coat\b/i.exec(sentence)
    if (!m) continue
    const words = m[1].toLowerCase()
    const last = endsWithWord(words, SKIN_WORDS)
    if (!last) continue
    // "… coat with grey masking"
    const mask = /\bcoat with ([a-z][a-z' -]*?) masking\b/i.exec(sentence)
    const maskWord = mask ? endsWithWord(mask[1], SKIN_WORDS) : undefined
    if (maskWord) out.furMask = maskWord
    const before = words.slice(0, words.length - last.length).trimEnd()
    const first = before.endsWith(' and') || before === 'and'
      ? endsWithWord(before.replace(/\s*and$/, ''), SKIN_WORDS) : undefined
    if (first) { out.fur = first; out.furMark = last } else out.fur = last
    return
  }
}

/** A newer reading over an older one: only the fields the newer LOOK had. */
export function mergeLooks(old: DollLooks | null | undefined, next: DollLooks): DollLooks {
  const base: DollLooks = { ...(old ?? {}) }
  // A coat is always described whole: a newer one without markings or masking
  // has none (Shifting can remove them), so the old ones must not stay.
  if (next.fur !== undefined) { delete base.furMark; delete base.furMask }
  return { ...base, ...next }
}

/** True when two readings are the same. */
export function sameLooks(a: DollLooks | null | undefined, b: DollLooks | null | undefined): boolean {
  return (a?.skin ?? '') === (b?.skin ?? '') && (a?.hairColor ?? '') === (b?.hairColor ?? '')
    && (a?.hairLength ?? '') === (b?.hairLength ?? '') && (a?.eye ?? '') === (b?.eye ?? '')
    && (a?.fur ?? '') === (b?.fur ?? '') && (a?.furMark ?? '') === (b?.furMark ?? '') && (a?.furMask ?? '') === (b?.furMask ?? '') && (a?.beard ?? '') === (b?.beard ?? '')
    && !!a?.beardSparse === !!b?.beardSparse && (a?.mustache ?? '') === (b?.mustache ?? '')
}

/** A stored reading, checked: anything that isn't a known word is dropped. */
export function coerceLooks(v: unknown): DollLooks | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const out: DollLooks = {}
  if (typeof o.skin === 'string' && has(SKIN_COLORS, o.skin)) out.skin = o.skin
  if (typeof o.hairColor === 'string' && has(HAIR_COLORS, o.hairColor)) out.hairColor = o.hairColor
  if (typeof o.hairLength === 'string' && has(HAIR_LENGTHS, o.hairLength)) out.hairLength = o.hairLength
  if (typeof o.eye === 'string' && has(EYE_COLORS, o.eye)) out.eye = o.eye
  if (typeof o.fur === 'string' && has(SKIN_COLORS, o.fur)) out.fur = o.fur
  if (typeof o.furMark === 'string' && has(SKIN_COLORS, o.furMark)) out.furMark = o.furMark
  if (typeof o.furMask === 'string' && has(SKIN_COLORS, o.furMask)) out.furMask = o.furMask
  if (o.beard === 'none' || o.beard === 'short' || o.beard === 'long' || o.beard === 'goatee') out.beard = o.beard
  if (out.beard && typeof o.beardSparse === 'boolean') out.beardSparse = o.beardSparse
  if (o.mustache === 'none' || o.mustache === 'thin' || o.mustache === 'full' || o.mustache === 'droop') out.mustache = o.mustache
  return Object.keys(out).length ? out : null
}

/** What the doll draws from a reading: colour overrides for its palette and
 *  the hair shape. A field with no colour (a texture word) is left out. */
export interface DollFace { beard: 'none' | 'short' | 'long' | 'goatee'; sparse: boolean; mustache: 'none' | 'thin' | 'full' | 'droop' }
export interface DollLooksPalette { skin?: string; fur?: string; furMark?: string; furMask?: string; hair?: string; eye?: string; hairShape?: 'none' | 'short' | 'long'; face?: DollFace }
export function looksPalette(l: DollLooks | null | undefined): DollLooksPalette {
  if (!l) return {}
  const out: DollLooksPalette = {}
  if (l.beard || l.mustache) out.face = { beard: l.beard ?? 'none', sparse: !!l.beardSparse, mustache: l.mustache ?? 'none' }
  const fur = furColor(l.fur)
  if (fur) out.fur = fur
  const furMark = furColor(l.furMark)
  if (furMark) out.furMark = furMark
  const furMask = furColor(l.furMask)
  if (furMask) out.furMask = furMask
  const skin = l.skin ? SKIN_COLORS[l.skin] : null
  if (skin) out.skin = skin
  if (l.hairColor) out.hair = HAIR_COLORS[l.hairColor]
  if (l.eye) out.eye = EYE_COLORS[l.eye]
  if (l.hairLength) out.hairShape = HAIR_LENGTHS[l.hairLength]
  return out
}

// ── Eyes that stand out ──────────────────────────────────────────────────────
// An eye is one or two pixels with no outline, so an eye colour as bright as
// the skin round it disappears (Sekmeht's steely grey eyes on green-grey skin,
// 2026-12-11). `eyeOnSkin` keeps the eye's hue and moves it darker (or, when
// it is already the lighter of the two or darkening can't get there, lighter)
// until it reaches EYE_CONTRAST against the skin.

const EYE_CONTRAST = 2

function rgbOf(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = ([r, g, b]: [number, number, number]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
const hexOf = (c: number[]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')

/** The eye colour to draw on this skin: unchanged when it already stands out. */
export function eyeOnSkin(eye: string, skin: string): string {
  const e = rgbOf(eye), s = rgbOf(skin)
  if (!e || !s) return eye
  const ls = lum(s), le = lum(e)
  if (ratio(le, ls) >= EYE_CONTRAST) return eye
  const darker = (t: number) => e.map(v => v * (1 - t))
  const lighter = (t: number) => e.map(v => v + (255 - v) * t)
  const tryDir = (f: (t: number) => number[]) => {
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const h = hexOf(f(t))
      if (ratio(lum(rgbOf(h)!), ls) >= EYE_CONTRAST) return h
    }
    return null
  }
  const order = le > ls ? [lighter, darker] : [darker, lighter]
  return tryDir(order[0]) ?? tryDir(order[1]) ?? eye
}

// ── Moonskin ─────────────────────────────────────────────────────────────────
// A Rakash's change, from the game's own lines (Elanthipedia "Moonskin",
// read 2026-12-11). Start: "You feel a slight mental tug from the black moon
// Katamba, which quickly intensifies into an irresistable pull." (the game's
// spelling), then "As you regain control of your body -- now covered in fur
// and powerfully muscled -- …". End: "Just as your fur begins to fall out in
// clumps, dark oblivion washes over you.", then "You come to, feeling somewhat
// weak and shaky, and vulnerable without your claws." Only the player's own
// lines say "your"; another Rakash's change reads "<Name>'s fur begins to …".
// The approach warnings ("Your mental awareness of Katamba slowly waxes/wanes
// …") come before the change and are not taken as it.

/** true = moonskin began, false = it ended, null = not a change line. */
export function parseMoonskinLine(line: string): boolean | null {
  // "…your body -- now covered in fur …": only the player's own line says "your body".
  if (line.includes('mental tug from the black moon Katamba') || (line.includes('your body') && line.includes('now covered in fur and powerfully muscled'))) return true
  if (line.includes('your fur begins to fall out in clumps') || line.includes('vulnerable without your claws')) return false
  return null
}

/** What a LOOK at yourself says about moonskin, for a Rakash: fur named →
 *  in moonskin; skin named and no fur → human form; neither → unknown. Both
 *  forms captured on Squabbles: in human form "You are bald, with pale skin."
 *  (2026-12-11), in moonskin "You have black eyes, a grey and white coat and a
 *  slender tail." (2026-12-18; the coat is read as fur by readCoat). */
export function moonskinFromLook(l: DollLooks): boolean | null {
  if (l.fur) return true
  if (l.skin) return false
  return null
}

// ── Facial hair ──────────────────────────────────────────────────────────────
// From Vinari's clipper ladder (2026-12-11), every step a LOOK:
//   "You have a thick bushy mustache that droops heavily on your upper lip and a long shaggy beard."
//   "… a tangled, scruffy-looking mustache …", "… a large, thick, bristling mustache …",
//   "… a long narrow mustache that droops to either side of the mouth …",
//   "… a long thin mustache that droops towards the chin …", "… a long sparse mustache …",
//   "… a thin sparse mustache on your upper lip." (the beard shaved off), and
//   beards "long shaggy/stringy/tangled/fuzzy/thin/patchy", "patchy", "thin patchy";
//   then "You are clean shaven." The sentence names the mustache first, then
//   "and" the beard; a sentence naming only one means the other is gone.
// A worn beard writes itself the same way ("You have a full and luxurious
// beard … that tumble down your chest …", Sekmeht's): drawn like any beard,
// except on a race with no facial hair, where the doll ignores it.
// Elanthipedia "Facial Hair" (read 2026-12-11) has no LOOK wording but says
// clippers can SHAPE a long beard into a goatee: "goatee" in the sentence is
// drawn on the chin only (its wording unseen). Stubble (what grows back first)
// has no known LOOK text, so it is not read.

const FACE_OPEN = /^\s*(?:You have|(?:He|She|[A-Z][a-z']+) has)\s+/

function readFacialHair(line: string, out: DollLooks): void {
  for (const sentence of line.split('.')) {
    if (/^\s*(?:You are|He is|She is) clean[- ]shaven\b/i.test(sentence)) {
      out.beard = 'none'; out.mustache = 'none'; out.beardSparse = false
      continue
    }
    if (!FACE_OPEN.test(sentence) || !/\b(?:mu|mou)stache\b|\bbeard\b|\bgoatee\b/i.test(sentence)) continue
    const body = sentence.replace(FACE_OPEN, '')
    const mi = body.search(/\b(?:mu|mou)stache\b/i)
    let must: string | null = null, beard: string | null = null
    if (mi >= 0) {
      const after = body.slice(mi)
      const bm = /\band (?:an? )?([a-z ,'-]*?)\b(beard|goatee)\b(.*)$/i.exec(after)
      // Or the beard named first: "a long shaggy beard and a thin mustache"
      // (not seen in a capture; read rather than dropped).
      const bb = bm ? null : /^(?:an? )?([a-z ,'-]*?)\b(beard|goatee)\b(.*)$/i.exec(body.slice(0, mi).trim())
      must = bb ? bb[3].replace(/^\s*,?\s*and\s+(?:an?\s+)?/i, '') + after
        : body.slice(0, mi).split(/,? and /).pop()! + (bm ? after.slice(0, bm.index) : after)
      beard = bm ? bm[1] + ' ' + bm[2] + ' ' + bm[3] : bb ? bb[1] + ' ' + bb[2] : null
    } else {
      const bm = /^(?:an? )?([a-z ,'-]*?)\b(beard|goatee)\b(.*)$/i.exec(body.trim())
      beard = bm ? bm[1] + ' ' + bm[2] + ' ' + bm[3] : null
    }
    out.mustache = must == null ? 'none'
      : /droop/i.test(must) ? 'droop'
      : /\b(?:thick|bushy|large|bristling|tangled|scruffy|full|walrus|handlebar)\b/i.test(must) ? 'full' : 'thin'
    if (beard == null) { out.beard = 'none'; out.beardSparse = false }
    else {
      out.beard = /\bgoatee\b/i.test(beard) ? 'goatee' : /\b(?:long|massive)\b|down (?:your|his|her) chest/i.test(beard) ? 'long' : 'short'
      if (/\b(?:patchy|sparse|thin|wispy|scraggly)\b/i.test(beard)) out.beardSparse = true
      else out.beardSparse = false
    }
  }
}
