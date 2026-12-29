// Sage's help search — keyword ranking over the help corpus (v2.0.0, DESIGN §10; pure, harnessed).
//
// BM25 with the section's TITLE counted several times over, so "how do I make
// a highlight" lands on the Highlights section before a section that merely
// mentions highlights. No embeddings and no model: it runs with nothing
// installed, which is what lets Sage answer from the guide when no AI is
// connected (the non-AI baseline, guardrail #3).
//
// buildHelpIndex() is called once per app (sage/helpGuide.ts caches it);
// searchHelp() is a few hundred microseconds on the whole guide.
import type { HelpDoc } from './helpCorpus'

const STOP = new Set(('a an and are as at be but by can could do does for from get go has have how i if in into is it its '
  + 'me my of on or so that the their them then there these this to up use was we what when where which who why will with '
  + 'would you your lichborne please tell show want need make set should did much many any some about am im ive dont cant not no all just like').split(' '))

// Words players type → the word the guide uses.
const SYNONYMS: Record<string, string> = {
  colour: 'color', colours: 'color', colors: 'color', coloured: 'color', colored: 'color',
  hilite: 'highlight', hilight: 'highlight',
  gag: 'mute', gags: 'mute', squelch: 'mute', ignore: 'mute',
  sub: 'substitute', subs: 'substitute', replace: 'substitute',
  hotkey: 'macro', hotkeys: 'macro', keybind: 'macro', keybinds: 'macro', keybinding: 'macro', shortcut: 'macro', shortcuts: 'macro',
  font: 'font', fonts: 'font', textsize: 'font',
  login: 'connect', logon: 'connect', signin: 'connect',
  backup: 'backup', backups: 'backup',
  char: 'character', chars: 'character', alt: 'character', alts: 'character',
  multibox: 'overview', multiboxing: 'overview',
  skin: 'theme', skins: 'theme',
  windows: 'window', panels: 'panel',
  bigger: 'size', larger: 'size', smaller: 'size', big: 'size', small: 'size', tiny: 'size', huge: 'size',
  text: 'font', letters: 'font', typeface: 'font',
  reconnect: 'connect', disconnect: 'connect', dropped: 'connect',
  walk: 'walk', travel: 'walk', go2: 'walk', goto: 'walk',
  // "What did I miss?" is the Catch Me Up question, and the guide's own word
  // for it is the command's. Without this the search ranked sections that
  // merely say "away" above it, and the answer named the feature with no
  // command (measured 2026-12-25, tmp-sage/tempask.ts).
  missed: 'catchup', miss: 'catchup', recap: 'catchup', afk: 'catchup',
}

function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2)
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

/** Text → the terms it is indexed and searched by. */
export function helpTerms(text: string): string[] {
  const out: string[] = []
  for (const raw of text.toLowerCase().match(/[a-z0-9']+/g) ?? []) {
    const w = raw.replace(/'s$/, '').replace(/'/g, '')
    // A bare number ("50 ranks") matches any section that happens to hold it.
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue
    const mapped = Object.prototype.hasOwnProperty.call(SYNONYMS, w) ? SYNONYMS[w] : w
    out.push(stem(mapped))
  }
  return out
}

export interface HelpIndex {
  docs: HelpDoc[]
  /** term → [doc index, weighted count] pairs */
  postings: Map<string, [number, number][]>
  lengths: number[]
  avgLength: number
}

const TITLE_WEIGHT = 4

export function buildHelpIndex(docs: HelpDoc[]): HelpIndex {
  const postings = new Map<string, [number, number][]>()
  const lengths: number[] = []
  docs.forEach((d, i) => {
    const counts = new Map<string, number>()
    const add = (t: string, n: number) => counts.set(t, (counts.get(t) ?? 0) + n)
    for (const t of helpTerms(d.title)) add(t, TITLE_WEIGHT)
    for (const t of helpTerms(d.path)) add(t, 1)
    const body = helpTerms(d.text)
    for (const t of body) add(t, 1)
    lengths.push(body.length + 1)
    for (const [t, n] of counts) {
      const list = postings.get(t)
      if (list) list.push([i, n]); else postings.set(t, [[i, n]])
    }
  })
  const avgLength = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length)
  return { docs, postings, lengths, avgLength }
}

export interface HelpHit { doc: HelpDoc; score: number }

const K1 = 1.4
const B = 0.6

/**
 * The best-matching documents, best first. `minShare` drops hits scoring under
 * that share of the top one, so one strong match doesn't drag weak ones along.
 */
export function searchHelp(index: HelpIndex, query: string, limit = 4, minShare = 0.45): HelpHit[] {
  const terms = [...new Set(helpTerms(query))]
  if (terms.length === 0 || index.docs.length === 0) return []
  const scores = new Map<number, number>()
  const N = index.docs.length
  for (const t of terms) {
    const list = index.postings.get(t)
    if (!list) continue
    const idf = Math.log(1 + (N - list.length + 0.5) / (list.length + 0.5))
    for (const [i, n] of list) {
      const norm = n * (K1 + 1) / (n + K1 * (1 - B + B * index.lengths[i] / index.avgLength))
      scores.set(i, (scores.get(i) ?? 0) + idf * norm)
    }
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])
  if (ranked.length === 0) return []
  const top = ranked[0][1]
  return ranked
    .filter(([, s]) => s >= top * minShare)
    .slice(0, limit)
    .map(([i, score]) => ({ doc: index.docs[i], score }))
}

/**
 * How much of the question the best hit covers: the share of the question's
 * terms it contains.
 */
export function helpConfidence(index: HelpIndex, query: string, hit: HelpHit | undefined): number {
  if (!hit) return 0
  const terms = [...new Set(helpTerms(query))]
  if (terms.length === 0) return 0
  const i = index.docs.indexOf(hit.doc)
  let found = 0
  for (const t of terms) if (index.postings.get(t)?.some(([d]) => d === i)) found++
  return found / terms.length
}

/**
 * Does the guide plausibly cover this question, or is the best hit a word
 * coincidence (a question about the game, not the client)?
 *
 * Judged on the question's terms the guide KNOWS at all: "how do I make a
 * highlight for lava drakes" is a highlight question, and "lava" and "drake"
 * being absent from the guide must not count against it (measured: counting
 * them dropped the help, and the model then invented a command). Of those
 * known terms the best hit must hold at least half. Deliberately lenient: a
 * stray guide section costs a little room in the prompt, a missing one costs
 * the answer; the prompt tells the model not to stretch unrelated text.
 */
export function helpCovers(index: HelpIndex, query: string, hit: HelpHit | undefined): boolean {
  if (!hit) return false
  const known = [...new Set(helpTerms(query))].filter(t => index.postings.has(t))
  if (known.length === 0) return false
  const i = index.docs.indexOf(hit.doc)
  let found = 0
  for (const t of known) if (index.postings.get(t)!.some(([d]) => d === i)) found++
  return found / known.length >= 0.5
}
