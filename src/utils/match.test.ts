import { test } from 'node:test'
import assert from 'node:assert/strict'
import { match } from './match'
import { parseSheet } from './xlsxParse'

const rows = parseSheet(new TextEncoder().encode('filename,record_id,block,site,activity,output_name\na.jpg,12,B,S,work,new.jpg\na.jpg,25,C,T,work,other.jpg'))
test('ambiguous ties stay unmatched even when a lower priority rule could select one', () => {
  assert.equal(match('B/S/work/a.jpg', rows), undefined)
  assert.equal(match('a.png', rows), undefined)
})
test('output names, isolated IDs and location', () => {
  assert.equal(match('new.jpg', rows), rows[0])
  assert.equal(match('image_25.jpg', rows), rows[1])
  assert.equal(match('image_125.jpg', rows), undefined)
  assert.equal(match('B/S/work/photo.jpg', rows), rows[0])
})

test('nested paths distinguish repeated filenames and compound IDs must be isolated', () => {
  const data = parseSheet(new TextEncoder().encode('filename,record_id\nNorth/frame.jpg,S-102\nSouth/frame.jpg,S-103'))
  assert.equal(match('south/frame.jpg', data), data[1])
  assert.equal(match('frame.jpg', data), undefined)
  assert.equal(match('IMG_S-102_copy.jpg', data), data[0])
  assert.equal(match('IMG_S-1020.jpg', data), undefined)
})
