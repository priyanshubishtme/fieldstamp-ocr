import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { App } from './App'
import { ExperimentalOcr } from './ExperimentalOcr'

test('empty workspace shows three tabs, demo action and expandable processing log', () => {
  const html = renderToStaticMarkup(<App />)
  assert.match(html, /aria-current="page"[^>]*>Workspace</)
  assert.match(html, />Flags</)
  assert.match(html, />Excel</)
  assert.match(html, /Load Demo Batch/)
  assert.match(html, /<details[^>]*><summary[^>]*>Processing log/)
})

test('a loaded batch switches the header to export and displays log entries', () => {
  const html = renderToStaticMarkup(<App hasBatch log={['Loaded 6 photos']} />)
  assert.match(html, /Download ZIP/)
  assert.doesNotMatch(html.split('</header>')[0], /Load Demo Batch/)
  assert.match(html, /Loaded 6 photos/)
})

test('the workspace links to the experiment and the experiment defaults to API mode', () => {
  assert.match(renderToStaticMarkup(<App />), /href="\/experimental"/)
  const html = renderToStaticMarkup(<ExperimentalOcr />)
  assert.match(html, /checked=""[^>]*value="api"/)
  assert.match(html, /name="mode" value="gpu"/)
  assert.match(html, /name="mode" value="cpu"/)
  assert.match(html, /href="\/">Back to Batch Studio/)
})
