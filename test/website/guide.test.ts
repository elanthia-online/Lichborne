// The guide is the website's pages, and the app opens them at a heading: Sage's
// "read more" links and /guide. These hold the app's links to the built site.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
// Loaded by path: one is plain JavaScript and the other is renderer code, and
// neither belongs to this folder's type-check.
const load = (file: string): Promise<any> => import(path.join(root, file))

let out = ''
let site: { ids: Map<string, Set<string>> }
beforeAll(async () => {
  out = mkdtempSync(path.join(os.tmpdir(), 'lichborne-site-'))
  site = (await load('website/build.mjs')).build(out)
})
afterAll(() => rmSync(out, { recursive: true, force: true }))

const lands = (url: string) => {
  const [page, hash] = url.replace('https://lichborne.elanthia.online', '').split('#')
  return !!site.ids.get(page)?.has(hash ?? 'main')
}

describe('the guide on the website', () => {
  it('has every section the app can open', async () => {
    const { helpIndex } = await load('src/renderer/sage/helpGuide.ts')
    const links = helpIndex().docs.filter((d: any) => d.kind === 'guide').map((d: any) => d.link)
    expect(links.length).toBeGreaterThan(100)
    expect(links.filter((l: string) => !lands(l))).toEqual([])
  })

  it('opens at the section /guide names', async () => {
    const { findGuideSection } = await load('src/renderer/sage/helpGuide.ts')
    expect(findGuideSection('')?.url).toBe('https://lichborne.elanthia.online/guide/')
    expect(findGuideSection('maps')?.url).toBe('https://lichborne.elanthia.online/guide/maps/')
    expect(findGuideSection('moons')?.url).toBe('https://lichborne.elanthia.online/guide/experiences/#moons')
  })

  it("still gives Sage the What's New list", async () => {
    const { whatsNewText } = await load('src/renderer/sage/helpGuide.ts')
    expect(whatsNewText()).toMatch(/v\d+\.\d+\.\d+/)
  })

  // v2.0.0 opens the first two, and its release notes link to the third.
  it.each([
    ['docs/Lichborne-User-Guide.md', 50],
    ['AINOTICE.md', 1],
    ['docs/Lichborne-AI-Datacatalog.md', 1],
  ])('has every page %s points to', (file, atLeast) => {
    const old = readFileSync(path.join(root, file), 'utf8')
    const links = [...old.matchAll(/\]\((https:\/\/lichborne[^)]+)\)/g)].map(m => m[1])
    expect(links.length).toBeGreaterThanOrEqual(atLeast)
    expect(links.filter(l => !lands(l))).toEqual([])
  })
})
