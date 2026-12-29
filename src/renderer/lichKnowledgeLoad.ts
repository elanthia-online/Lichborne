// Lich knowledge, loaded for Sage — one copy for the whole app (v2.0.0, DESIGN §10.10)
//
// What dr-scripts' data files know (shared/lichKnowledge.ts) is read in main
// and is the same for every character, so it is world data: cached here at
// module scope by the Lich install and the files' sizes and times (pitfall
// #159), with the in-flight read kept so two characters asking at once read
// once. Nothing is read until a question needs it; asking again costs a few
// file stats in main, and a dr-scripts update that rewrites a file is picked
// up the next time a question asks.
import type { KnowledgeResult } from '../shared/lichKnowledge'

let cache: { lichPath: string; stamp: string; result: KnowledgeResult | null } | null = null
let inflight: { lichPath: string; stamp: string; p: Promise<KnowledgeResult | null> } | null = null

/** The knowledge for this Lich install, or null when none of its files is there. */
export async function loadLichKnowledge(lichPath: string): Promise<KnowledgeResult | null> {
  if (!lichPath) return null
  const stamp = await window.api.lichKnowledgeStamp(lichPath).catch(() => '')
  // No stamp (the check itself failed) is never a match: read again.
  if (stamp && cache && cache.lichPath === lichPath && cache.stamp === stamp) return cache.result
  if (stamp && inflight && inflight.lichPath === lichPath && inflight.stamp === stamp) return inflight.p
  const p = (async (): Promise<KnowledgeResult | null> => {
    const res = await window.api.lichKnowledge(lichPath)
    // Every file missing: there is no dr-scripts data here (no Lich, or a Lich
    // without dr-scripts). Said as "not found", never as an empty list.
    const result = res.files.length > 0 && res.files.every(f => f.missing) ? null : res
    // A file that failed to read is asked for again next time (main does the same).
    if (stamp && !res.files.some(f => f.error)) cache = { lichPath, stamp, result }
    return result
  })()
  inflight = { lichPath, stamp, p }
  p.finally(() => { if (inflight?.p === p) inflight = null }).catch(() => {})
  return p
}
