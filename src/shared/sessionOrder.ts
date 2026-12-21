// sessionOrder — put ONE window's sessions in its tab order, leaving every other
// window's sessions where they are (Qij, v1.3.2).
//
// Main keeps all sessions in one insertion-ordered Map, and the roster (and so
// Reconnect Last) follows that order. A window sends the ids of its tabs in
// order; this works out the new full list. Pure and electron-free so a harness
// can check it.
//
// Rules: only sessions the window OWNS move, and only within the slots they
// already hold, so other windows' characters keep their places. Ids the window
// doesn't own, or doesn't know, are ignored, as are repeats. An owned session
// the window didn't list (still logging in, no tab yet) keeps its relative order
// after the listed ones. Returns null when nothing would change.

export function reorderOwned<T>(
  all: T[],
  isOwned: (s: T) => boolean,
  idOf: (s: T) => string,
  order: string[],
): T[] | null {
  const mine = all.filter(isOwned)
  const byId = new Map(mine.map(s => [idOf(s), s]))
  const seen = new Set<string>()
  const listed: T[] = []
  for (const id of order) {
    const s = byId.get(id)
    if (s && !seen.has(id)) { seen.add(id); listed.push(s) }
  }
  const ordered = [...listed, ...mine.filter(s => !seen.has(idOf(s)))]
  if (ordered.every((s, i) => s === mine[i])) return null
  let k = 0
  return all.map(s => (isOwned(s) ? ordered[k++] : s))
}
