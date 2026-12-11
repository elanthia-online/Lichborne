// Status icons for the Injuries Doll — little pixel pictures beside the figure
// for what the game reports about the whole body, not one part: dead,
// stunned, bleeding, poisoned, diseased (the Icon Bar's indicators; stunned
// added 2026-12-10, Sekmeht), and infected,
// which the game shows only in HEALTH (Sekmeht, 2026-12-08: a bacterium,
// shown until a reply no longer says it). Sekmeht, 2026-12-07: keep the
// figure bright when dead and show a skull and crossbones beside it instead
// of greying it out.
//
// Each icon is a small character grid (one letter per colour) turned into one
// SVG path per colour, with a dark outline added round every filled pixel, so
// it reads on a light theme and a dark one alike. Depicted colours, like the
// figure's own palette (UX #9a); the outline is what carries contrast.
//
// Acid and on fire are DRAWN but not yet SHOWN (Sekmeht asked for both): the
// game sends no indicator for either, and no message for either has been
// captured (Knowledge.md), so nothing switches them on. Once a capture shows
// the start and end messages, the doll can read them and add the icon.
//
// Pure and built once, on first use.

export type StatusIcon = 'dead' | 'stunned' | 'bleeding' | 'poisoned' | 'diseased' | 'infected' | 'burning' | 'acid'

/** One colour of an icon: a CSS class suffix and its path. */
export interface IconLayer { cls: string; d: string }
export interface IconArt { w: number; h: number; layers: IconLayer[] }

// Letters → colour classes (styles in experiences.css, .idoll-ic-<cls>).
//   w bone   k socket   r blood   h blood highlight   c cork   l glass
//   g poison   b bubble   y germ   s germ spot
//   f flame (outer)   o flame (middle)   e flame (core)   a acid   d acid shine
//   m bacterium   n bacterium spot   q flagellum
//   z star   x star core   t sparkle
const GRIDS: Record<StatusIcon, string[]> = {
  // 11×11 like the bacterium, so it draws the same size as the others (a
  // 13×15 skull stood a third taller, Sekmeht 2026-12-08).
  dead: [
    '..wwwwwww..',
    '.wwwwwwwww.',
    '.wwkkwkkww.',
    '.wwkkwkkww.',
    '..wwwkwww..',
    '...wkwkw...',
    'ww.......ww',
    '..ww...ww..',
    '....www....',
    '..ww...ww..',
    'ww.......ww',
  ],
  // Seeing stars (Sekmeht, 2026-12-10): one four-point star and two sparkles,
  // 11×11 like the skull above it.
  stunned: [
    '........t..',
    '.......ttt.',
    '...z....t..',
    '...z.......',
    '..zzz......',
    'zzzxzzz....',
    '..zzz......',
    '...z.......',
    '...z....t..',
    '.......ttt.',
    '........t..',
  ],
  bleeding: [
    '....r....',
    '....r....',
    '...rrr...',
    '...rrr...',
    '..rrrrr..',
    '..rhrrr..',
    '.rhhrrrr.',
    '.rhrrrrr.',
    '.rrrrrrr.',
    '..rrrrr..',
    '...rrr...',
  ],
  poisoned: [
    '...ccc...',
    '...ccc...',
    '....l....',
    '...lgl...',
    '..lgggl..',
    '.lgbgggl.',
    '.lgggbgl.',
    '.lgggggl.',
    '.lggbggl.',
    '..lllll..',
  ],
  diseased: [
    '....y....',
    '.y..y..y.',
    '..yyyyy..',
    '..ysyyy..',
    'yyyyyysyy',
    '..yyyyy..',
    '..ysyyy..',
    '.y..y..y.',
    '....y....',
  ],
  infected: [
    '.q.......q.',
    '..q.....q..',
    '...mmmmm...',
    '..mmmmmmm..',
    '.mmnmmmnmm.',
    '.mmmmnmmmm.',
    '.mmnmmmmnm.',
    '..mmmmmmm..',
    '...mmmmm...',
    '..q.....q..',
    '.q.......q.',
  ],
  burning: [
    '....f....',
    '...ff....',
    '...fof...',
    '..ffof.f.',
    '.ffoeoff.',
    '.foeeeof.',
    'ffoeeeoff',
    'fooeeeoof',
    '.fooeoof.',
    '..fffff..',
  ],
  acid: [
    '....a....',
    '....a....',
    '...aaa...',
    '...aaa...',
    '..aaaaa..',
    '..adaaa..',
    '.addaaaa.',
    '.adaaaaa.',
    '.aaaaaaa.',
    '..aaaaa..',
    '...aaa...',
    '.a.....a.',
    'a.a...a.a',
  ],
}

const CLASS: Record<string, string> = {
  w: 'bone', k: 'socket', r: 'blood', h: 'bloodhi', c: 'cork', l: 'glass',
  g: 'poison', b: 'bubble', y: 'germ', s: 'spot',
  f: 'flame', o: 'flamemid', e: 'flamecore', a: 'acid', d: 'acidhi',
  m: 'bact', n: 'bactspot', q: 'flagella',
  z: 'star', x: 'starcore', t: 'sparkle',
}

function build(grid: string[]): IconArt {
  // One pixel of margin all round for the outline.
  const h = grid.length + 2, w = Math.max(...grid.map(r => r.length)) + 2
  const at = (x: number, y: number) => (grid[y - 1]?.[x - 1] ?? '.')
  const runs = new Map<string, string>()
  const add = (cls: string, x: number, y: number) => runs.set(cls, (runs.get(cls) ?? '') + `M${x} ${y}h1v1h-1z`)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = at(x, y)
    if (c !== '.' && CLASS[c]) { add(CLASS[c], x, y); continue }
    // An empty pixel next to a filled one (8 directions) is outline.
    let near = false
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((dx || dy) && at(x + dx, y + dy) !== '.') { near = true; break }
    }
    if (near) add('outline', x, y)
  }
  // The outline first, so the colours draw over it.
  const order = ['outline', ...Object.values(CLASS)]
  return { w, h, layers: order.filter(c => runs.has(c)).map(cls => ({ cls, d: runs.get(cls)! })) }
}

let cache: Record<StatusIcon, IconArt> | null = null

/** The icon's art, built once. */
export function iconArt(icon: StatusIcon): IconArt {
  if (!cache) {
    cache = {
      dead: build(GRIDS.dead), stunned: build(GRIDS.stunned), bleeding: build(GRIDS.bleeding),
      poisoned: build(GRIDS.poisoned), diseased: build(GRIDS.diseased), infected: build(GRIDS.infected),
      burning: build(GRIDS.burning), acid: build(GRIDS.acid),
    }
  }
  return cache[icon]
}
