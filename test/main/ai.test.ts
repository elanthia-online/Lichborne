import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { registerAIHandlers } from '../../src/main/ai'
import { claudeChatStream } from '../../src/main/ai/claudeProvider'
import { fake } from '../stubs/electron'

vi.mock('../../src/main/ai/claudeProvider', () => ({ claudeChatStream: vi.fn() }))

let sent: string[]
const event = { sender: { isDestroyed: () => false, send: (channel: string) => { sent.push(channel) } } }
const chat = (requestId: string) => fake.send('ai:chat', event, { requestId, messages: [] })

beforeEach(() => {
  fake.reset()
  sent = []
  // Like the real one: an aborted signal ends the call with an error.
  vi.mocked(claudeChatStream).mockReset().mockImplementation(async ({ signal }) => {
    signal?.throwIfAborted()
    return {} as never
  })
  registerAIHandlers()
})
afterEach(() => fake.cleanup())

it('reports a key as present as soon as saving it finishes, and gone after clearing', async () => {
  await fake.invoke('ai:set-key', 'text', 'sk-test')
  expect(await fake.invoke('ai:key-status')).toEqual({ text: true, embeddings: false, image: false })
  await fake.invoke('ai:clear-key', 'text')
  expect(await fake.invoke('ai:key-status')).toEqual({ text: false, embeddings: false, image: false })
})

it('sends the saved key to the provider', async () => {
  await fake.invoke('ai:set-key', 'text', 'sk-test')
  await chat('r1')
  expect(vi.mocked(claudeChatStream).mock.calls[0][0].apiKey).toBe('sk-test')
  expect(sent).toEqual(['ai:chat-done'])
})

it('honours a Stop pressed before the key has been read', async () => {
  await fake.invoke('ai:set-key', 'text', 'sk-test')
  const running = chat('r1')
  fake.send('ai:chat-abort', event, 'r1')
  await running
  expect(vi.mocked(claudeChatStream).mock.calls.every(([o]) => o.signal?.aborted)).toBe(true)
  expect(sent).toEqual(['ai:chat-done'])
})

it('says so when there is no key', async () => {
  await chat('r1')
  expect(claudeChatStream).not.toHaveBeenCalled()
  expect(sent).toEqual(['ai:chat-error'])
})
