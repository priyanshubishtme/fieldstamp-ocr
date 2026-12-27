import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { App } from './App'
import { defaults, prepare } from './utils/edit'

test('workspace starts local with two file pickers, three tabs and one header action', () => {
  const html = renderToStaticMarkup(<App />)
  const header = html.split('</header>')[0]
  assert.equal(header.match(/<button/g)?.length,4)
  assert.match(header, /aria-current="page".*Workspace.*Flags.*Excel.*Load Demo Batch/)
  assert.equal(html.match(/type="file"/g)?.length,2)
  assert.match(html, /Local OCR/)
  assert.match(html, /No photos yet/)
  assert.match(html, /<details.*<summary.*Processing log/)
  assert.doesNotMatch(html, /GPU|experimental|AI OCR fallback/)
})

test('only configured servers offer optional fallback and partial uploads show next step', () => {
  const html = renderToStaticMarkup(<App files={{zip:'survey.zip'}} aiConfigured />)
  assert.match(html, /AI OCR fallback/)
  assert.match(html, /Add the correction sheet/)
  assert.doesNotMatch(html, /checked=""/)
})

test('a loaded batch switches header to export and displays log entries', () => {
  const input = {path:'a.jpg', original:Uint8Array.of(255,216,255,217), clusters:[], engine:'Demo'}
  const html = renderToStaticMarkup(<App records={[prepare(input, defaults(input))]} log={['Loaded 6 photos']} />)
  assert.match(html, /Download ZIP/)
  assert.doesNotMatch(html.split('</header>')[0], /Load Demo Batch/)
  assert.match(html, /Loaded 6 photos/)
  assert.match(html, /Edit &amp; Compare/)
})
