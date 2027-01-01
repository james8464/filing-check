import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { audit, csv, toClaim } from './audit.mjs'
import { reports } from './reports.mjs'
import { check, review, calculate, companies, groups, periods } from './engine.mjs'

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

const pair = readFileSync(new URL('./examples/comparison.txt', import.meta.url), 'utf8')
test('a mixed batch keeps the original line numbers, even after blank lines', () => {
  const report = audit(pair, false, 'Both')
  assert.deepEqual(report.summary, {
    total: 4,
    matches: 4,
    mismatches: 0,
    unsupported: 0,
    roundingSensitive: 2,
  })
  assert.deepEqual(
    report.results.map((r) => r.line),
    [1, 2, 4, 5],
  )
  assert.deepEqual(
    report.results.map((r) => r.evidence[0].page),
    [31, 58, 31, 58],
  )
  assert.equal(audit(pair, true, 'Both').summary.matches, 2)
})
test('mixed claims need an explicit company on every line', () => {
  const result = review(
    'Microsoft’s FY2024 revenue was 245122m\nFY2024 revenue = 391035m',
    true,
    'Both',
  )
  assert.equal(result[0].status, 'Match')
  assert.equal(result[1].status, 'Unsupported')
  assert.match(result[1].reason, /Start each line/)
  assert.equal(check('Microsoft’s FY2024 revenue was 245122m').status, 'Unsupported')
})
test('exact matches in the other filing are flagged, never silently substituted', () => {
  const result = check('FY2024 revenue = $245.122bn')
  assert.match(result.hint, /Microsoft/)
  assert.equal(result.status, 'Mismatch')
  assert.equal(result.issuer, 'Apple')
  assert.equal(check('FY2024 revenue = $245.12bn').hint, undefined)
})
test('working capital is a signed difference, current ratio uses the same facts', () => {
  const wc = check('FY2024 working capital = -23.405bn', true)
  assert.equal(wc.status, 'Match')
  assert.equal(wc.numerator, -23405)
  const ratio = check('FY2024 current ratio = 0.87×')
  assert.equal(ratio.status, 'Match')
  assert.equal(ratio.expected, 152987 / 176392)
  assert.deepEqual(ratio.evidence, wc.evidence)
  for (const value of ['$0.87x', '87%', '0.87m', '0.87']) {
    assert.equal(check('FY2024 current ratio = ' + value).status, 'Unsupported')
  }
})
test('growth uses the previous year as its denominator', () => {
  assert.equal(check('FY2024 R&D growth = +4.86%').status, 'Match')
  assert.equal(
    check('FY2023 gross profit growth = -1%').expected,
    ((169148 - 170782) * 100) / 170782,
  )
  assert.equal(check('FY2022 gross profit growth = -1%').status, 'Unsupported')
})
test('every available comparison can be checked and traced to a reported fact', () => {
  const facts = new Set()
  let supported = 0
  for (const company of companies)
    for (const year of periods)
      for (const label of Object.values(groups).flat()) {
        const figure = calculate(company, year, label)
        if (figure.reason) continue
        supported++
        for (const fact of figure.evidence) {
          facts.add([company, fact.year, fact.concept].join('|'))
          assert.ok(fact.concept)
          assert.equal(fact.amount, reports[company].data[fact.name][periods.indexOf(fact.year)])
        }
        const result = check(toClaim(figure), false, 'Both')
        assert.equal(result.status, 'Match', toClaim(figure))
        assert.deepEqual(result.evidence, figure.evidence)
        if (figure.unit === 'USD m') {
          const bn = calculate(company, year, label, 'bn')
          assert.equal(toClaim(bn), toClaim(figure))
          assert.equal(result.exact, true)
        }
      }
  assert.equal(facts.size, 59)
  assert.equal(supported, 111)
})
test('CSV quotes claims, prefixes formula-like input and keeps raw evidence numeric', () => {
  const input = '  =X("a","b")\nFY2024 working capital = -23405m'
  const report = audit(input)
  const rows = csv(report).trimEnd().split('\r\n')
  assert.equal(rows.length, 3)
  assert.ok(rows[1].includes(`"'  =X(""a"",""b"")"`))
  assert.ok(rows[2].includes(',-23405,-23405,'))
  assert.match(rows[2], /AssetsCurrent/)
  assert.equal(JSON.parse(JSON.stringify(report)).results[0].input, input.split('\n')[0])
})
test('CLI exit codes distinguish a clean batch, review and bad invocation', () => {
  const run = (args, input = pair) =>
    spawnSync(process.execPath, ['cli.mjs', ...args], {
      input,
      encoding: 'utf8',
      cwd: new URL('.', import.meta.url),
    })
  const clean = run(['Both'])
  assert.equal(clean.status, 0)
  assert.deepEqual(JSON.parse(clean.stdout), JSON.parse(JSON.stringify(audit(pair, false, 'Both'))))
  const flagged = run(['--csv', 'Both', '--exact'])
  assert.equal(flagged.status, 1)
  assert.equal(flagged.stdout, csv(audit(pair, true, 'Both')))
  assert.equal(run(['Both'], '\n').status, 2)
  assert.equal(run(['--invalid']).status, 2)
})

test('the five examples in the Apple note reproduce the published output', () => {
  const readExample = (ext) =>
    readFileSync(new URL('./examples/apple.' + ext, import.meta.url), 'utf8')
  const result = audit(readExample('txt'), false, 'Apple')
  assert.deepEqual(JSON.parse(JSON.stringify(result)), JSON.parse(readExample('json')))
  const [wrongYear, previous, current, rounded, extraZero] = result.results
  assert.equal(wrongYear.difference, 3259)
  assert.equal(wrongYear.claimed, previous.expected)
  assert.equal(wrongYear.expected, current.claimed)
  assert.equal(rounded.status, 'Match')
  assert.equal(extraZero.status, 'Mismatch')
  assert.equal(rounded.difference, extraZero.difference)
  assert.equal(rounded.tolerance, 10 * extraZero.tolerance)
})

import { sheetAudit } from './sheet.mjs'

test('spreadsheet example reproduces both errors and retains original cell addresses', () => {
  const text = readFileSync(new URL('./examples/apple.tsv', import.meta.url), 'utf8')
  const r = sheetAudit(text)
  assert.equal(r.summary.matches, 6)
  assert.deepEqual(
    r.results.filter((c) => c.status === 'Mismatch').map((c) => c.cell),
    ['B3', 'B4'],
  )
  assert.match(r.results[2].hint, /FY2023/)
  assert.equal(r.results[2].raw, '96,995')
  assert.match(csv(r), /"B3","96,995"/)
})
test('spreadsheet checks preserve precision, accounting negatives and explicit units', () => {
  const input =
    'Metric\t2024\r\nRevenue\t391.04\r\nRevenue\t391.040\r\nWorking capital\t(23,405)m\r\nRevenue\t391035m'
  const r = sheetAudit(input, 'Apple', 'bn')
  assert.deepEqual(
    r.results.map((x) => x.status),
    ['Match', 'Mismatch', 'Match', 'Match'],
  )
  assert.equal(sheetAudit(input, 'Apple', 'bn', true).summary.matches, 2)
})
test('blank and unsupported cells keep their positions, including trailing gaps', () => {
  const r = sheetAudit(
    'Metric\t2024\t2023\nRevenue\t\t383285\n\nNet income\t93736\nUnknown\t=1+1\t5',
  )
  assert.deepEqual(
    r.results.map((c) => c.cell),
    ['B2', 'C2', 'B4', 'C4', 'B5', 'C5'],
  )
  assert.equal(r.summary.unsupported, 4)
  assert.ok(csv(r).includes("'=1+1"))
})
test('ambiguous headers, extra values and unknown units fail before an audit', () => {
  for (const header of [
    '2024\t2023',
    'Metric\t2024\tFY2024',
    'Metric\t2025',
    'Metric\t',
    'Metric 2024',
    'Metric\t2024\nRevenue\t1\t2',
  ])
    assert.throws(() => sheetAudit(header))
  assert.throws(() => sheetAudit('Metric\t2024\nSales\t1', 'Both'))
  assert.throws(() => sheetAudit('Metric\t2024\nSales\t1', 'Apple', 'k'))
})
test('spreadsheet CLI uses the same result and returns status 2 for invalid tables', () => {
  const input = 'Metric\tFY2024\nCurrent ratio\t1.27x'
  const run = (args) =>
    spawnSync(process.execPath, ['cli.mjs', 'Microsoft', ...args], { input, encoding: 'utf8' })
  assert.equal(run(['--tsv']).status, 0)
  assert.equal(run(['--tsv', '--exact']).status, 1)
  assert.equal(run(['--tsv', '--tsv-bn']).status, 2)
  assert.equal(run(['--tsv', '--csv']).stdout, csv(sheetAudit(input, 'Microsoft')))
})
