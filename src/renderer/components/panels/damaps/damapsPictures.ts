// Da'Maps pictures — the painted backgrounds of Damiza's maps.
//
// A map she has painted names a picture per floor in its .damap file. The
// Graph map draws it under the rooms (its Paintings layer, `overlay.picture`).
// This module fetches a picture the first time its floor is shown and keeps it
// as an object URL, plus a brightened copy for light themes, made once in a
// worker and never as a live CSS filter (a picture this size would be
// re-filtered on every pan and zoom).
//
// `forgetDaPictures` releases them: after a map update (a picture may have
// changed) and 30 s after the last map drawing them goes (`holdDaPictures`,
// damapZones.ts). Until v1.2.0 this file also built the Da'Maps view's own
// world; that view is gone and Graph draws her maps as zones (damapZones.ts).

// ── Pictures (painted backgrounds) ───────────────────────────────────────────
// A floor's picture is made by the DaMaps Editor and lives in the Da'Maps
// repository's art/ folder; the map file says where it sits (its `art` list,
// build/damapFormat.ts).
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
  return filteredCopy(file, LIGHT_PICTURE_FILTER, lightUrls)
}

/** How a painted picture is drawn on a dark map (v1.2.0, Sekmeht: as painted
 *  it looked "blurry and faded out" there, and a plain brightness lift was
 *  still "not very sharp").
 *
 *  Measured on the Crossing's ground floor: every painted pixel is in the
 *  darkest quarter of the range (mean luminance 36 of 255, none above 63).
 *  The brickwork, roof ridges and road edges differ from the stone around
 *  them by a handful of shades, so on a near-black map they read as a soft
 *  grey shape: low contrast looks like blur. Brightening alone multiplies
 *  those few shades by the same number and stays soft. Two things make it
 *  crisp, and the picture stays a dark one:
 *    - a tone STRETCH, brightness then contrast, which spreads the shades
 *      apart (2.6 × 1.35 gives the details about 3.5 times the contrast);
 *    - real SHARPENING, an unsharp mask run over the copy in the worker,
 *      which is what keeps the lines crisp when the map is zoomed in and the
 *      picture is drawn larger than it was painted (3 pixels a map unit).
 *  Compared side by side on the real picture (tmp-graph-map/pic/). The values
 *  are Lichborne's; they are Damiza's to change, as the light ones were
 *  Kaesken's pick. */
export const DARK_PICTURE_FILTER = 'brightness(2.6) contrast(1.35) saturate(1.3)'
/** Unsharp-mask strength for the dark copy on a 1080p-style screen. */
export const DARK_PICTURE_SHARPEN = 1.2
/**
 * How strongly to sharpen for this screen. Sharpening works on the painting's
 * own pixels, and how big one of those pixels is on screen depends on the
 * monitor: zoomed in fully, it covers 2 screen pixels at 1080p and 4 on a 4K
 * screen at 200%. Compared side by side, drawn the way the map draws it
 * (tmp-graph-map/pic/dpi.tsx at pixel density 1 and 2): 1.2 is crisp at 1080p
 * and invisible as an effect, but on 4K the one-pixel sharpening edge is
 * enlarged into a bright outline round every roof and wall; 0.6 is clean there
 * and still crisp. So the strength scales down with the density, in steps so a
 * fractional ratio doesn't make a new copy: 1.2 at 100%, 1.0 at 125%, 0.8 at
 * 150%, 0.6 at 200%, never below 0.5.
 */
export function darkSharpenFor(dpr: number): number {
  const s = DARK_PICTURE_SHARPEN / Math.max(1, dpr || 1)
  return Math.max(0.5, Math.round(s * 5) / 5)
}
const darkUrls = new Map<string, Promise<string | null>>()
/** The picture made for a dark map, the same way as the light one: once per
 *  sharpening strength, in a worker, and kept. */
export function loadDaPictureDark(file: string, sharpen = DARK_PICTURE_SHARPEN): Promise<string | null> {
  return filteredCopy(file, DARK_PICTURE_FILTER, darkUrls, sharpen, `${file}|${sharpen}`)
}

function filteredCopy(file: string, filter: string, kept: Map<string, Promise<string | null>>, sharpen = 0, key = file): Promise<string | null> {
  let p = kept.get(key)
  if (!p) {
    p = loadDaPicture(file).then(async url => {
      // not fetched: forget, so it's tried again next time (as loadDaPicture does)
      if (!url) { kept.delete(key); return null }
      try {
        // The fallback on the window's thread only filters: sharpening 20
        // million pixels there would stall every character's game text.
        const blob = await lightenInWorker(url, filter, sharpen).catch(() => lightenHere(url, filter))
        return blob ? URL.createObjectURL(blob) : url
      } catch { return url }
    })
    kept.set(key, p)
  }
  return p
}

// Sharpening is an unsharp mask: each pixel is pushed away from the average of
// its four neighbours. It runs in strips of 512 rows so the worker never holds
// more than a few megabytes of pixels at once (the Crossing's floor is 87 MB
// as raw pixels); `carry` is the last ORIGINAL row of the strip above, because
// by then that strip has been written back sharpened. A transparent neighbour
// counts as the pixel itself, so the edge of a painted shape gets no halo.
const LIGHTEN_WORKER = `
self.onmessage = async e => {
  const { bitmap, filter, sharpen } = e.data
  try {
    const w = bitmap.width, h = bitmap.height
    const c = new OffscreenCanvas(w, h)
    const ctx = c.getContext('2d', sharpen ? { willReadFrequently: true } : undefined)
    ctx.filter = filter
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    if (sharpen) {
      ctx.filter = 'none'
      const STRIP = 512, row = w * 4
      let carry = null
      for (let y0 = 0; y0 < h; y0 += STRIP) {
        const rows = Math.min(STRIP, h - y0), below = y0 + rows < h ? 1 : 0
        const d = ctx.getImageData(0, y0, w, rows + below).data
        const out = new Uint8ClampedArray(rows * row)
        for (let y = 0; y < rows; y++) {
          const base = y * row, up = y > 0 ? base - row : -1, dn = y + 1 < rows + below ? base + row : -1
          for (let x = 0; x < w; x++) {
            const i = base + x * 4, a = d[i + 3]
            out[i + 3] = a
            if (!a) continue
            const l = x > 0 && d[i - 1] ? i - 4 : i, r = x < w - 1 && d[i + 7] ? i + 4 : i
            const u = up >= 0 ? (d[up + x * 4 + 3] ? up + x * 4 : i) : -1
            const b = dn >= 0 && d[dn + x * 4 + 3] ? dn + x * 4 : i
            const cu = u < 0 && carry && carry[x * 4 + 3] ? x * 4 : -1
            for (let k = 0; k < 3; k++) {
              const v = d[i + k], top = u >= 0 ? d[u + k] : cu >= 0 ? carry[cu + k] : v
              out[i + k] = v + (v - (d[l + k] + d[r + k] + top + d[b + k]) / 4) * sharpen
            }
          }
        }
        carry = d.slice((rows - 1) * row, rows * row)
        ctx.putImageData(new ImageData(out, w, rows), 0, y0)
      }
    }
    self.postMessage({ blob: await c.convertToBlob({ type: 'image/webp', quality: 0.9 }) })
  } catch (err) { self.postMessage({ error: String(err) }) }
}`
let lightenWorkerUrl: string | null = null

/** Draw the picture through a filter in a worker, off the window's thread. Rejects when it can't. */
async function lightenInWorker(url: string, filter: string, sharpen = 0): Promise<Blob> {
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
      w.postMessage({ bitmap, filter, sharpen }, [bitmap])
    })
  } finally { clearTimeout(timer); w.terminate() }
}

/** The same on the window's thread (Kaesken's original), if a worker can't. */
async function lightenHere(url: string, filter: string): Promise<Blob | null> {
  const img = new Image(); img.src = url; await img.decode()
  const c = document.createElement('canvas')
  c.width = img.naturalWidth; c.height = img.naturalHeight
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.filter = filter
  ctx.drawImage(img, 0, 0)
  return new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.9))
}
/** Forget the pictures (the maps were updated, so a picture may have changed). */
export function forgetDaPictures() {
  for (const m of [artUrls, lightUrls, darkUrls]) {
    for (const p of m.values()) p.then(u => { if (u) URL.revokeObjectURL(u) })
    m.clear()
  }
  // A map showing one of them must fetch it again, or it keeps a dead URL
  // until the floor changes (found in the v1.2.0 bug check).
  try { window.dispatchEvent(new Event(DA_PICTURES_FORGOTTEN)) } catch { /* no window */ }
}
/** Fired by forgetDaPictures: every URL handed out so far is revoked. */
export const DA_PICTURES_FORGOTTEN = 'lichborne:damaps-pictures-forgotten'
