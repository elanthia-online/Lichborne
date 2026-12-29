import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { savePassword } from '../../src/main/passwords'
import { runSimuCoin } from '../../src/main/simucoin/client'
import { registerSimuCoinHandlers } from '../../src/main/simucoin'
import { fake } from '../stubs/electron'

vi.mock('../../src/main/simucoin/client', () => ({ runSimuCoin: vi.fn() }))

let running = 0
let mostAtOnce = 0

beforeEach(() => {
  fake.reset()
  running = mostAtOnce = 0
  vi.mocked(runSimuCoin).mockReset().mockImplementation(async account => {
    mostAtOnce = Math.max(mostAtOnce, ++running)
    await new Promise(resolve => setTimeout(resolve, 10))
    running--
    return { account, state: 'claimed', balance: 1, amount: 1, message: '', nextAt: null, checkedAt: 0 } as never
  })
  registerSimuCoinHandlers()
})
afterEach(() => fake.cleanup())

it('claims once when the same account is asked for twice at once', async () => {
  await savePassword('ACCT', 'pw')
  const [first, second] = await Promise.all([
    fake.invoke('simucoin:check', 'ACCT', true),
    fake.invoke('simucoin:check', 'ACCT', true),
  ])
  expect(runSimuCoin).toHaveBeenCalledTimes(1)
  expect(runSimuCoin).toHaveBeenCalledWith('ACCT', 'pw', true)
  expect(second).toBe(first)
})

it('runs different accounts one after the other', async () => {
  await savePassword('ONE', '1')
  await savePassword('TWO', '2')
  await Promise.all([fake.invoke('simucoin:check', 'ONE'), fake.invoke('simucoin:check', 'TWO')])
  expect(runSimuCoin).toHaveBeenCalledTimes(2)
  expect(mostAtOnce).toBe(1)
})

it('does not contact the store for an account with no saved password', async () => {
  expect(await fake.invoke('simucoin:check', 'NOBODY', true)).toMatchObject({ state: 'auth-failed' })
  expect(await fake.invoke('simucoin:has-password', 'NOBODY')).toBe(false)
  expect(runSimuCoin).not.toHaveBeenCalled()
})
