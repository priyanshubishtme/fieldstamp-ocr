import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractValues, locateValue } from './tokenLocate'
import type { OcrWord } from '../types'

test('ACC: 5.089 m isolates the value', () => {
  const words = ['ACC:', '5.089', 'm'].map((text, i) => ({ text, box: { x: i / 10, y: 0.8, width: 0.08, height: 0.03 } }))
  assert.deepEqual(locateValue(words, 'accuracy', '5.089'), words[1].box)
  assert.equal(extractValues('ACC: 5.089 m').accuracy, '5.089')
  assert.equal(locateValue(words, 'accuracy', '5.08'), undefined)
})

test('signed coordinates and elevation retain their minus signs', () => {
  assert.deepEqual(extractValues('Lat: -12.250°\nLong: -4.5°\nElev: -3 m'), {
    latitude: '-12.250', longitude: '-4.5', elevation: '-3',
  })
})

test('attached labels and units require verified symbol boxes', () => {
  const word: OcrWord = { text: 'ACC:5.089m', box: { x: 0, y: 0.8, width: 0.625, height: 0.05 } }
  assert.equal(locateValue([word], 'accuracy', '5.089'), undefined)
  word.symbols = Array.from(word.text, (text, index) => ({
    text, confidence: 90, box: { ...word.box, x: index / 16, width: 1 / 16 },
  }))
  const box = locateValue([word], 'accuracy', '5.089')!
  assert.equal(box.x, 0.25)
  assert.equal(box.width, 0.3125)
  assert.ok(Math.abs(box.height - 0.05) < 1e-10)
  word.symbols[5].confidence = 10
  assert.equal(locateValue([word], 'accuracy', '5.089'), undefined)
})

test('uncertain duplicates stay ambiguous and unrelated labeled values are excluded', () => {
  const box = { x: 0, y: 0.8, width: 0.04, height: 0.03 }
  const line = (words: string[], y: number) => words.map((text, i) => ({ text, box: { ...box, x: i * 0.07, y } }))
  const acc = line(['ACC:', '5.089', 'm', 'Elev:', '5.089'], 0.8)
  assert.deepEqual(locateValue(acc, 'accuracy', '5.089'), acc[1].box)
  const another = { ...line(['ACC:5.089m'], 0.9)[0], confidence: 20 }
  assert.equal(locateValue([...acc, another], 'accuracy', '5.089'), undefined)
  const note = line(['Note:', 'Farm'], 0.8)
  assert.deepEqual(locateValue(note, 'note', 'Farm'), note[1].box)
})

test('missing numeric fields cannot borrow a neighboring value and AM/PM stays inside time', () => {
  assert.deepEqual(extractValues('ACC:  Elev: 34 m'), { elevation: '34' })
  const words = ['Time:', '9:15', 'PM'].map((text,i) => ({text,box:{x:i/10,y:0.8,width:0.08,height:0.03}}))
  const time = locateValue(words, 'time', '9:15 PM')!
  assert.equal(time.x,0.1)
  assert.ok(Math.abs(time.width - 0.18) < 1e-6)
})
