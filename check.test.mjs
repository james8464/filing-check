import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { check, review } from './engine.mjs'

const examples = readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(
  /<textarea[^>]*>([^<]+)<\/textarea>/,
)[1]
test('published example includes two deliberate errors', () => {
  assert.deepEqual(
    review(examples).map((r) => r.status),
    ['Match', 'Mismatch', 'Mismatch', 'Match', 'Match'],
  )
  assert.match(review(examples)[2].hint, /FY2023/)
})
test('keeps negative growth and both years of evidence', () => {
  const result = check('Apple’s FY 2023 revenue growth was -2.80%.')
  assert.equal(result.status, 'Match')
  assert.deepEqual(
    result.evidence.map((r) => r.year),
    [2023, 2022],
  )
  assert.equal(check('FY2023 revenue growth = 2.8%').status, 'Mismatch')
})
test('rounding is inclusive at a half step and respects trailing zeros', () => {
  assert.equal(check('FY2024 revenue = 391.04bn').status, 'Match')
  assert.equal(check('FY2024 revenue = 391.04bn', true).status, 'Mismatch')
  assert.equal(check('FY2024 revenue = 391.040bn').status, 'Mismatch')
  assert.equal(check('FY2024 revenue = 391.035bn', true).status, 'Match')
})
test('normalises currency and distinguishes ratios from amounts', () => {
  assert.equal(check('2024 gross margin: USD 180,683 million').status, 'Match')
  assert.equal(check('FY2024 gross margin = 46.21%').status, 'Match')
  assert.equal(check('FY2024 gross margin = 180.683m').status, 'Mismatch')
  assert.equal(check('FY2024 gross margin = $46%').status, 'Unsupported')
})
test('reconciles operating income and balance sheet identities', () => {
  for (const year of [2022, 2023, 2024]) {
    const get = (metric) => check(year + ' ' + metric + ' = 0m').expected
    assert.equal(get('revenue') - get('cost of sales'), get('gross profit'))
    assert.equal(get('gross profit') - get('operating expenses'), get('operating income'))
    if (year !== 2022) assert.equal(get('assets'), get('liabilities') + get('equity'))
  }
})
test('preserves the source page and formula', () => {
  assert.equal(check('2024 equity = 56950m').evidence[0].page, 31)
  const r = check('FY2024 operating margin = 31.51%')
  assert.equal(r.evidence[0].page, 29)
  assert.equal(r.status, 'Match')
  assert.equal(r.formula, '123216 ÷ 391035 × 100')
})
test('preserves duplicate claims and skips blank lines', () => {
  assert.equal(review('FY2024 assets = 1m\r\n\nFY2024 assets = 1m').length, 2)
  assert.deepEqual(review('  '), [])
})
for (const input of [
  'FY2022 assets = 3m',
  'FY2022 revenue growth = 1%',
  'FY2025 revenue = 1bn',
  'FY2024 EPS = 6m',
  'Microsoft FY2024 sales = 391035m',
  'FY2024 sales = 39,1035m',
  'FY2024 sales = 391035',
  'FY2024 revenue = 391035m extra',
  'FY2024 revenue = 2e5m',
  'FY2024 revenue = 123456789012345m',
  'FY2024 constructor = 1m',
  'FY2024 revenue = EUR 391035m',
]) {
  test('unsupported: ' + input, () => assert.equal(check(input).status, 'Unsupported'))
}

test('flags billions labelled as millions without accepting the claim', () => {
  const result = check('FY2024 revenue = $391.035m', true)
  assert.equal(result.status, 'Mismatch')
  assert.match(result.hint, /USD bn/)
  assert.equal(result.unit, 'USD m')
})
test('flags millions labelled as billions on the balance sheet', () => {
  assert.match(check('FY2024 assets = $364,980bn').hint, /USD m/)
})
test('avoids unit hints for near misses, percentages and valid claims', () => {
  for (const claim of [
    '2024 revenue = 391.04m',
    '2024 net margin = 24,000%',
    '2024 assets = 364.98bn',
  ]) {
    assert.equal(check(claim).hint, undefined)
  }
})

test('Microsoft evidence, company guard and unsupported aggregate', () => {
  const ms = (s) => check(s, true, 'Microsoft')
  assert.equal(ms('Microsoft FY2024 revenue = 245.122bn').status, 'Match')
  assert.equal(ms('Apple FY2024 revenue = 245.122bn').status, 'Unsupported')
  assert.equal(ms('FY2024 operating expenses = 61575m').status, 'Unsupported')
  assert.match(ms('FY2024 net income = 72361m').hint, /2023/)
  assert.match(ms('FY2024 assets = 512.163m').hint, /USD bn/)
  assert.equal(ms('FY2024 assets = 512163m').evidence[0].page, 58)
  assert.equal(ms('FY2024 revenue = 245122m').evidence[0].page, 56)
  assert.match(ms('FY2024 revenue = 245122m').source, /msft-20240630/)
})
test('selected company applies to every row, including growth operands', () => {
  const [income, growth] = review(
    'FY2024 net income = 88136m\nFY2024 revenue growth = 15.7%',
    false,
    'Microsoft',
  )
  assert.equal(income.status, 'Match')
  assert.deepEqual(
    growth.evidence.map((row) => row.amount),
    [245122, 211915],
  )
  assert.equal(growth.status, 'Match')
})
