import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { runBounded } from './batchQueue'

test('batch processing caps concurrency and preserves archive order', async () => {
  let active = 0, peak = 0
  const seen: number[] = []
  const results = await runBounded<number, number>(async submit => {
    for (let index = 0; index < 12; index++) await submit(index)
  }, 3, async index => {
    active++
    peak = Math.max(peak, active)
    await setTimeout(index ? 3 : 30)
    active--
    return index
  }, value => seen.push(value))
  assert.equal(peak, 3)
  assert.notEqual(seen[0], 0)
  assert.deepEqual(results, Array.from({ length: 12 }, (_, index) => index))
})

test('a fatal job drains active work before the batch rejects', async () => {
  let finished = false
  await assert.rejects(runBounded<number, number>(async submit => {
    await submit(0); await submit(1); await submit(2)
  }, 2, async index => {
    if (!index) throw new Error('disk failed')
    await setTimeout(5)
    finished = true
    return index
  }, () => {}), /disk failed/)
  assert.equal(finished, true)
})
