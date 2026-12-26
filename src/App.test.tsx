import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { App } from './App'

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
