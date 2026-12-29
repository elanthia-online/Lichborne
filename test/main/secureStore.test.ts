import * as fs from 'fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSecureStore, secureStorageAvailable, type SecureStore } from '../../src/main/secureStore'
import { fake } from '../stubs/electron'

const FILE = 'secrets.json'
const onDisk = () => JSON.parse(fs.readFileSync(fake.file(FILE), 'utf8')) as Record<string, string>
const setPlatform = (platform: NodeJS.Platform) => vi.spyOn(process, 'platform', 'get').mockReturnValue(platform)

let store: SecureStore

beforeEach(() => {
  fake.reset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  store = createSecureStore(FILE, 'secret')
})
afterEach(() => fake.cleanup())

describe('saving and loading', () => {
  it('returns what was saved, and keeps it out of the file as text', async () => {
    await store.save('a', 'pä$$ wörd')
    expect(await store.load('a')).toBe('pä$$ wörd')
    expect(fs.readFileSync(fake.file(FILE), 'utf8')).not.toContain('pä$$')
  })

  it('answers null for a key that was never saved', async () => {
    expect(await store.load('nobody')).toBeNull()
  })

  it('lists the saved keys', async () => {
    await store.save('a', '1')
    await store.save('b', '2')
    await store.remove('a')
    expect(store.keys()).toEqual(['b'])
  })

  it.skipIf(process.platform === 'win32')('makes the file readable by its owner only', async () => {
    await store.save('a', '1')
    expect(fs.statSync(fake.file(FILE)).mode & 0o777).toBe(0o600)
  })
})

describe('when the system cannot protect a secret', () => {
  it('writes nothing on Linux without a keyring', async () => {
    setPlatform('linux')
    fake.prefix = 'v10'
    expect(await secureStorageAvailable()).toBe(false)
    await store.save('a', 'secret')
    expect(fs.existsSync(fake.file(FILE))).toBe(false)
  })

  it.each(['win32', 'darwin'] as const)('accepts v10 on %s, where it is the protected format', async platform => {
    setPlatform(platform)
    fake.prefix = 'v10'
    expect(await secureStorageAvailable()).toBe(true)
    await store.save('a', 'secret')
    expect(await store.load('a')).toBe('secret')
  })

  it('keeps the old secret, and does not throw, when the prompt is refused', async () => {
    await store.save('a', 'old')
    fake.denied = true
    expect(await secureStorageAvailable()).toBe(false)
    await store.save('a', 'new')
    expect(await store.load('a')).toBeNull()
    fake.denied = false
    expect(await store.load('a')).toBe('old')
  })
})

describe('order', () => {
  it('does not bring back a secret deleted while its save was still running', async () => {
    fake.encryptDelays = [30]
    const saving = store.save('a', 'secret')
    await store.remove('a')
    await saving
    expect(await store.load('a')).toBeNull()
  })

  it('keeps the last of two saves, even when the first is slower', async () => {
    fake.encryptDelays = [30, 0]
    await Promise.all([store.save('a', 'first'), store.save('a', 'second')])
    expect(await store.load('a')).toBe('second')
  })

  it('keeps every one of many saves made at once', async () => {
    const names = Array.from({ length: 20 }, (_, i) => `k${i}`)
    await Promise.all(names.map(n => store.save(n, n)))
    expect(store.keys().sort()).toEqual([...names].sort())
  })

  it('carries on after an operation fails', async () => {
    await store.save('a', '1')
    const failing = vi.spyOn(JSON, 'stringify').mockImplementationOnce(() => { throw new Error('disk full') })
    await expect(store.remove('a')).rejects.toThrow('disk full')
    failing.mockRestore()
    expect(await store.load('a')).toBe('1')
  })
})

describe('when the system changes its key', () => {
  it('saves the secret again', async () => {
    await store.save('a', 'secret')
    const before = onDisk().a
    fake.shouldReEncrypt = true
    expect(await store.load('a')).toBe('secret')
    expect(onDisk().a).not.toBe(before)
  })

  it('does not overwrite a newer save with the old secret', async () => {
    await store.save('a', 'old')
    fake.shouldReEncrypt = true
    // Unordered, the new save would encrypt first (the load is still decrypting)
    // and the slow re-save would land on top of it.
    fake.encryptDelays = [0, 30]
    const loading = store.load('a')
    await store.save('a', 'new')
    expect(await loading).toBe('old')
    fake.shouldReEncrypt = false
    expect(await store.load('a')).toBe('new')
  })
})

it('moves a damaged file aside instead of overwriting it', async () => {
  fs.writeFileSync(fake.file(FILE), '{broken')
  await store.save('a', '1')
  expect(await store.load('a')).toBe('1')
  const kept = fs.readdirSync(fake.file('.')).filter(f => f.startsWith(`${FILE}.unreadable-`))
  expect(kept).toHaveLength(1)
  expect(fs.readFileSync(fake.file(kept[0]), 'utf8')).toBe('{broken')
})
