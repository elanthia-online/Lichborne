// Da'Maps — its own map.
//
// Da'Maps' map of the world (a DaWorldFile, worldFile.ts) holds every area,
// every room square with its position, colour and Lich room id, the lines
// between them, the place names and the building outlines. It is built here,
// in the app, from two things:
//   - the .damap maps, downloaded from the Da'Maps repository on GitHub into
//     Lichborne's own data folder (main/damapsDownload.ts), so a map fix
//     reaches players without a new Lichborne release;
//   - the player's own Lich map, which every square is matched against.
// The build (build/buildWorld.ts) is time-sliced so the window keeps drawing,
// and the result is kept until either input changes: a new download (the
// maps' commit or install time) or a reloaded Lich map (a new lichDb object).
// Every Da'Maps view asks for it with the same two, so they share one build.
//
// At run time each square is filled in from the Lich room it carries (indoor,
// forage, hunting, services, exits), which is also what the forage notes
// and `;go2` use.

import type { LichRoom } from '../mapTypes'
import { lichTitle } from '../mapTypes'
import {
  type DaArea, type DaArc, type DaArcCategory, type DaBuilding, type DaRoom,
  splitTags, isIndoor,
} from './daMapsData'
import type { DaWorldArea, DaWorldFile } from './worldFile'
import { buildWorldSteps, type BuildResult } from './build/buildWorld'
import { runSliced } from '../../../timeSlice'

export * from './worldFile'

/** square size on Da'Maps' map, in map units */
export const DA_ROOM_SIZE = 8

const CATS: DaArcCategory[] = ['cardinal', 'climb', 'go']

export interface DaWorld {
  file: DaWorldFile
  byKey: Map<string, DaWorldArea>
  /** Lich room id → every area key it's drawn in */
  keysOf: Map<number, string[]>
  /** one area per map for Global: each map's ground floor */
  globalKeys: string[]
}

let built: { lichDb: Map<number, LichRoom>; stamp: string; promise: Promise<DaWorld | null> } | null = null

/** Which download the maps are. */
function statusStamp(s: { installed: boolean; commit: string | null; installedAt: number | null; maps: number | null }): string {
  // The commit when the download had one (an Update that found nothing new
  // then rebuilds nothing), else the install time.
  return s.installed ? `${s.commit ?? s.installedAt ?? ''}|${s.maps ?? ''}` : ''
}

/**
 * Da'Maps' map, built from the downloaded maps and this Lich map. Null when no
 * maps are downloaded yet. Built once per (maps, Lich map); every Da'Maps view
 * shares it.
 */
export function loadDaWorld(lichDb: Map<number, LichRoom>): Promise<DaWorld | null> {
  return window.api.daMapsStatus().then(status => {
    const stamp = statusStamp(status)
    if (built && built.lichDb === lichDb && built.stamp === stamp) return built.promise
    const promise = !status.installed ? Promise.resolve(null) : window.api.daMapsRead().then(async ({ status: s, files }) => {
      if (!files.length) return null
      const r: BuildResult = await runSliced(buildWorldSteps({
        damaps: files, lichDb,
        sources: { maps: `${files.length} .damap maps${s.commit ? ` (${s.commit.slice(0, 7)})` : ''}`, lich: `${lichDb.size} rooms` },
      }))
      for (const line of r.log) console.warn(`[Da'Maps] ${line}`)
      return indexWorld(r.file)
    })
    const entry = { lichDb, stamp, promise }
    built = entry
    promise.catch(() => { if (built === entry) built = null })
    return promise
  })
}

/**
 * Drop the shared build, so the next loadDaWorld builds again from the files.
 * Called after every successful download: even an Update that found the same
 * commit replaced the folder, and the player clicked it expecting a refresh.
 */
export function forgetDaWorld() {
  built = null
}

function indexWorld(file: DaWorldFile): DaWorld {
  const byKey = new Map(file.areas.map(a => [a.key, a]))
  const keysOf = new Map<number, string[]>()
  for (const a of file.areas) for (const r of a.rooms) {
    if (!r[1]) continue
    if (!keysOf.has(r[1])) keysOf.set(r[1], [])
    const ks = keysOf.get(r[1])!
    if (!ks.includes(a.key)) ks.push(a.key)
  }
  const globalKeys = file.areas.filter(a => a.floors[0] === a.key).map(a => a.key)
  return { file, byKey, keysOf, globalKeys }
}

/** One area of Da'Maps' map, filled in from the Lich rooms its squares carry. */
export function hydrateArea(a: DaWorldArea, lichDb: Map<number, LichRoom>): DaArea {
  const rooms: DaRoom[] = []
  const byId = new Map<number, DaRoom>()
  const byLich = new Map<number, DaRoom>()
  for (const [id, lid, x, y, fill, to, title, goTo, desc, indoor, area, exitList] of a.rooms) {
    const lr = lid ? lichDb.get(lid) : undefined
    const tags = splitTags(lr?.tags)
    const room: DaRoom = {
      id, lich: lid || null,
      fill: fill || undefined, stubTo: to || undefined, goTo: (to && goTo) || undefined,
      x, y, size: DA_ROOM_SIZE, lx: 0, ly: 0,
      title: lr ? lichTitle(lr) : title,
      indoor: indoor !== undefined ? !!indoor : lr ? isIndoor(lr) : false,
      category: tags.category,
      forage: tags.forage, hunting: tags.hunting, services: tags.services,
      exits: lr ? Object.values(lr.wayto ?? {}).filter((m): m is string => typeof m === 'string') : exitList ?? [],
      crossTo: to ? [to] : [],
      label: '', building: null, location: lr?.location ?? area ?? '',
      ...(desc?.length ? { desc } : {}),
    }
    rooms.push(room)
    byId.set(id, room)
    if (room.lich !== null && !byLich.has(room.lich)) byLich.set(room.lich, room)
  }
  const arcs: DaArc[] = a.lines.filter(([x, y]) => byId.has(x) && byId.has(y)).map(([x, y, c]) => ({ a: x, b: y, cat: CATS[c] ?? 'go' }))
  const buildings: DaBuilding[] = a.buildings.map(([name, x1, y1, x2, y2, ids, outline]) => ({
    name, x1, y1, x2, y2, rooms: ids, outline: !!outline, lx: 0, ly: 0, showLabel: false,
  }))
  buildings.forEach((b, i) => { for (const id of b.rooms) { const r = byId.get(id); if (r) r.building = i } })
  const texts = a.texts.map(([text, x, y]) => ({ text, x, y }))
  const moves = new Map((a.moves ?? []).map(([f, t, m]) => [`${f}>${t}`, m]))
  const xs = rooms.map(r => r.x).concat(texts.map(t => t.x)), ys = rooms.map(r => r.y).concat(texts.map(t => t.y))
  const bbox = rooms.length
    ? { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) }
    : { x1: 0, y1: 0, x2: 100, y2: 100 }
  return { image: a.key, name: a.name, rooms, byId, byLich, arcs, buildings, bbox, texts, moves, ...(a.art ? { art: a.art } : {}) }
}

// ── Pictures (painted backgrounds) ───────────────────────────────────────────
// A floor's picture is made by the DaMaps Editor and lives in the Da'Maps
// repository's art/ folder; the map file says where it sits (DaWorldArea.art).
// Main fetches it the first time it's shown and keeps it (damapsDownload.ts).

const artUrls = new Map<string, Promise<string | null>>()
/** A floor's picture as an object URL, or null when it can't be had. Fetched once per file. */
export function loadDaPicture(file: string): Promise<string | null> {
  let p = artUrls.get(file)
  if (!p) {
    p = window.api.daMapsArt(file).then(bytes => {
      if (!bytes) { artUrls.delete(file); return null }
      const type = /\.webp$/i.test(file) ? 'image/webp' : /\.jpe?g$/i.test(file) ? 'image/jpeg' : 'image/png'
      return URL.createObjectURL(new Blob([bytes as BlobPart], { type }))
    }, () => { artUrls.delete(file); return null })
    artUrls.set(file, p)
  }
  return p
}
/** How a painted picture is drawn on a light map. The editor paints with dark
 *  brushes, made for a dark map; on a light one they're brightened and their
 *  own colours strengthened, so roads, dirt paths, bridges, rivers and roofs
 *  stay apart on white (Kaesken's pick, "H2"). */
export const LIGHT_PICTURE_FILTER = 'brightness(3) saturate(3) contrast(0.85) opacity(0.85)'
const lightUrls = new Map<string, Promise<string | null>>()
/** The picture made for a light map: drawn once through LIGHT_PICTURE_FILTER
 *  and kept, never filtered live (a filter on an <image> this big would be
 *  redone on every pan and zoom). Falls back to the picture as it is.
 *
 *  The drawing happens in a worker. Measured on the real Crossing ground floor
 *  (4530×4680, tmp-damaps-light/): about 2.6–2.9 s either way, but on the main
 *  thread one step blocks it for ~345 ms, a hitch in every character's game
 *  text; in a worker the longest block is ~31 ms. Same output. */
export function loadDaPictureLight(file: string): Promise<string | null> {
  let p = lightUrls.get(file)
  if (!p) {
    p = loadDaPicture(file).then(async url => {
      // not fetched: forget, so it's tried again next time (as loadDaPicture does)
      if (!url) { lightUrls.delete(file); return null }
      try {
        const blob = await lightenInWorker(url).catch(() => lightenHere(url))
        return blob ? URL.createObjectURL(blob) : url
      } catch { return url }
    })
    lightUrls.set(file, p)
  }
  return p
}

const LIGHTEN_WORKER = `
self.onmessage = async e => {
  const { bitmap, filter } = e.data
  try {
    const c = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = c.getContext('2d')
    ctx.filter = filter
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    self.postMessage({ blob: await c.convertToBlob({ type: 'image/webp', quality: 0.9 }) })
  } catch (err) { self.postMessage({ error: String(err) }) }
}`
let lightenWorkerUrl: string | null = null

/** Brighten in a worker, off the window's thread. Rejects when it can't. */
async function lightenInWorker(url: string): Promise<Blob> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') throw new Error('no worker')
  const bitmap = await createImageBitmap(await (await fetch(url)).blob())
  lightenWorkerUrl ??= URL.createObjectURL(new Blob([LIGHTEN_WORKER], { type: 'text/javascript' }))
  const w = new Worker(lightenWorkerUrl)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await new Promise<Blob>((ok, no) => {
      // The Crossing takes ~2.6 s; a worker silent for 30 s is stuck, and the
      // caller then makes the picture on the window's thread instead.
      timer = setTimeout(() => no(new Error('timed out')), 30_000)
      w.onmessage = e => e.data?.blob ? ok(e.data.blob) : no(new Error(e.data?.error ?? 'no picture'))
      w.onerror = e => no(new Error(e.message))
      w.postMessage({ bitmap, filter: LIGHT_PICTURE_FILTER }, [bitmap])
    })
  } finally { clearTimeout(timer); w.terminate() }
}

/** The same on the window's thread (Kaesken's original), if a worker can't. */
async function lightenHere(url: string): Promise<Blob | null> {
  const img = new Image(); img.src = url; await img.decode()
  const c = document.createElement('canvas')
  c.width = img.naturalWidth; c.height = img.naturalHeight
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.filter = LIGHT_PICTURE_FILTER
  ctx.drawImage(img, 0, 0)
  return new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.9))
}
/** Forget the pictures (the maps were updated, so a picture may have changed). */
export function forgetDaPictures() {
  for (const m of [artUrls, lightUrls]) {
    for (const p of m.values()) p.then(u => { if (u) URL.revokeObjectURL(u) })
    m.clear()
  }
}
