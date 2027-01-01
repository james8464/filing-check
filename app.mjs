import { reports } from './reports.mjs'
import { calculate, companies, defaultUnit, groups, periods } from './engine.mjs'
import { audit, csv, toClaim } from './audit.mjs'

import { sheetAudit } from './sheet.mjs'

const byId = (id) => document.getElementById(id)
const claims = byId('claims')
const picker = byId('issuer')
const filter = byId('filter')
const sample = {
  Apple: claims.defaultValue,
  Microsoft:
    'FY2024 revenue = $245.12bn\nFY2024 operating margin = 44.64%\nFY2024 net income = $72,361m\nFY2024 assets = $512.163m',
  Both: 'Apple FY2024 net income = $96,995m\nMicrosoft FY2024 revenue = $391,035m\nApple FY2024 working capital = $-23,405m\nMicrosoft FY2024 current ratio = 1.27x',
}
const drafts = { ...sample }
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 })
const format = (value) =>
  value !== 0 && Math.abs(value) < 1e-8 ? value.toExponential(3) : number.format(value)
function el(tag, text, cls = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
function action(text, handler, cls = 'link') {
  const button = el('button', text, cls)
  button.onclick = handler
  return button
}
for (const company of companies) byId(company.toLowerCase()).href = reports[company].filing

// The same evidence block is used in the reference table and the claim review.
function evidence(result) {
  const block = el('div', '', 'evidence')
  const { issuer, source, formula, expected, unit } = result
  const calculation = el('code', formula + ' = ' + format(expected) + ' ' + unit)
  for (const row of result.evidence) {
    const line = el('div', '', 'operand')
    line.append(
      el('span', 'FY' + row.year + '  ' + row.name),
      el('b', '$' + format(row.amount) + 'm'),
    )
    block.append(line)
  }
  // Show the neighbouring year when it explains a reported amount.
  const yearMatch = result.hint?.match(/matches FY(\d{4})/)
  if (yearMatch) {
    const other = calculate(issuer, Number(yearMatch[1]), result.metric, 'm')
    if (!other.reason) {
      const fact = other.evidence[0]
      const line = el('div', '', 'operand prior')
      line.append(
        el('span', 'FY' + fact.year + '  ' + fact.name),
        el('b', '$' + format(fact.amount) + 'm'),
      )
      block.append(line)
    }
  }
  if (result.evidence.length > 1 || result.denominator !== 1) block.append(calculation)
  const link = el('a', issuer + ' 10-K, p. ' + result.evidence[0].page)
  link.href = source
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  block.append(link)
  return block
}

let issuer = picker.value
let report
let limit = 50
claims.value = drafts[issuer]
function edit(result) {
  const start = claims.value
    .split('\n')
    .slice(0, result.line - 1)
    .reduce((n, s) => n + s.length + 1, 0)
  claims.focus()
  claims.setSelectionRange(start, start + result.input.length)
}
function formattedFigure(r, claimed) {
  if (r.reason) return ''
  const value = claimed ? r.claimed : r.expected
  const decimal = r.input.trim().match(/(\d+)\.(\d+)\s*(?:billion|million|bn|mn|m|b|%|x|×)\.?$/i)
  const precision = decimal?.[2].length || 0
  const currency = r.unit.startsWith('USD')
  const places = claimed ? precision : currency ? 3 : Math.max(3, precision + 1)
  const amount = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: claimed ? precision : 0,
    maximumFractionDigits: places,
  }).format(value)
  return currency ? '$' + amount + r.unit.slice(4) : amount + r.unit
}

function resultRows(r, open) {
  const group = el('tbody', '', 'claim')
  const row = group.insertRow()
  const detail = group.insertRow()
  const body = detail.insertCell()
  body.colSpan = 5
  body.id = 'line-' + r.line
  body.className = 'body'
  const rounded = r.withinRounding && !r.exact
  const verdict = rounded && r.status === 'Match' ? 'Rounded' : r.status
  const toggle = el('button', String(r.line), 'toggle')
  toggle.setAttribute('aria-controls', body.id)
  toggle.setAttribute('aria-label', 'Details for line ' + r.line + ', ' + r.input)
  function expand(show) {
    toggle.setAttribute('aria-expanded', String(show))
    detail.hidden = !show
    row.classList.toggle('expanded', show)
  }
  row.onclick = () => expand(detail.hidden)
  expand(open)
  row.insertCell().append(toggle)
  const metric = el('th', '')
  metric.scope = 'row'
  if (r.reason) {
    metric.colSpan = 3
    metric.textContent = r.input
  } else {
    const name = r.metric.replace(/^./, (c) => c.toUpperCase()).replace(/r&d/i, 'R&D')
    const period = (issuer === 'Both' ? r.issuer + ' ' : '') + 'FY' + r.year
    metric.append(el('span', name), el('small', period))
  }
  row.append(metric)
  if (!r.reason) {
    row.insertCell().textContent = formattedFigure(r, true)
    const expected = row.insertCell()
    expected.textContent = formattedFigure(r, false)
    expected.title = format(r.expected) + ' ' + r.unit
  }
  const status = row.insertCell()
  status.className = r.status
  status.textContent = verdict
  if (r.reason) body.append(el('p', r.reason))
  else {
    const unit = r.unit === '%' ? 'percentage points' : r.unit
    if (r.hint) body.append(el('p', r.hint, 'note'))
    if (rounded)
      body.append(
        el(
          'p',
          r.tolerance
            ? 'Exact matching would flag this line.'
            : 'Allowing rounding would accept this line.',
          'note',
        ),
      )
    body.append(evidence(r))
    const difference = el('p', '', 'difference')
    difference.append(
      el(
        'span',
        'Difference ' +
          (r.unit.startsWith('USD')
            ? '$' + format(r.difference) + unit.slice(4)
            : format(r.difference) + ' ' + unit),
      ),
      el('span', 'Tolerance ±' + format(r.tolerance) + ' ' + unit),
    )
    body.append(difference)
  }
  const controls = el('div', '', 'row edit')
  controls.append(
    el('code', r.input),
    action('Edit line ' + r.line, () => edit(r)),
  )
  body.append(controls)
  return group
}

function visible(r) {
  if (filter.value === 'all') return true
  if (filter.value === 'issues') return r.status !== 'Match'
  if (filter.value === 'rounding') return r.withinRounding && !r.exact
  return filter.value === r.status
}
function renderResults() {
  const rows = report.results.filter(visible)
  const area = byId('results')
  const max = Math.min(limit, rows.length)
  const page = rows.slice(0, max)
  const first = page.find((r) => r.hint) || page.find((r) => r.status === 'Mismatch') || page[0]
  byId('lineCount').textContent = max + ' of ' + report.summary.total + ' shown'
  byId('more').hidden = max === rows.length
  const empty = byId('empty')
  empty.hidden = rows.length > 0
  empty.textContent = report.results.length
    ? 'No figures match this filter.'
    : 'Enter a figure or load an example.'
  area.replaceChildren(area.tHead, ...page.map((r) => resultRows(r, r === first)))
}

function render() {
  const strict = byId('exact').checked
  drafts[issuer] = claims.value
  report = audit(claims.value, strict, issuer)
  byId('guidance').textContent =
    issuer === 'Both'
      ? 'Start each line with Apple or Microsoft, then the year, metric and unit.'
      : 'One per line, with a fiscal year, metric and unit.'
  byId('rule').textContent = strict
    ? 'A rounded figure can fail even if it’s correct to the nearest million.'
    : 'Half a unit in the last place counts as a match. For 35%, that’s 34.5% to 35.5%, including both ends.'
  const { matches, mismatches, unsupported, total } = report.summary
  byId('export').disabled = byId('csv').disabled = !total
  byId('counts').textContent =
    matches +
    (matches === 1 ? ' match, ' : ' matches, ') +
    mismatches +
    (mismatches === 1 ? ' mismatch, ' : ' mismatches, ') +
    unsupported +
    ' unsupported'
  byId('exampleNote').textContent =
    claims.value === sample[issuer]
      ? 'I’ve included a couple of mistakes in this example. Open a row to see the working.'
      : ''
  limit = 50
  renderResults()
}
function selectCompany(next) {
  drafts[issuer] = claims.value
  issuer = picker.value = next
  claims.value = drafts[next]
  filter.value = 'all'
  render()
}
picker.onchange = () => selectCompany(picker.value)
claims.oninput = render
byId('round').onchange = byId('exact').onchange = render
filter.onchange = () => {
  limit = 50
  renderResults()
}
byId('more').onclick = () => {
  const index = limit
  limit += 50
  renderResults()
  byId('results').tBodies[index]?.querySelector('button').focus()
}
byId('help').onclick = () => {
  const formats = byId('formats')
  formats.hidden = !formats.hidden
  byId('help').setAttribute('aria-expanded', String(!formats.hidden))
}
byId('reset').onclick = () => {
  claims.value = sample[issuer]
  filter.value = 'all'
  byId('round').checked = true
  render()
}

function download(ext, reportData = report) {
  const isCsv = ext === 'csv'
  const file = new Blob([isCsv ? csv(reportData) : JSON.stringify(reportData, null, 2)], {
    type: isCsv ? 'text/csv;charset=utf-8' : 'application/json',
  })
  const link = el('a', '')
  link.href = URL.createObjectURL(file)
  link.download =
    reportData.issuer.toLowerCase() + (reportData.years ? '-spreadsheet.' : '-claim-review.') + ext
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
byId('export').onclick = () => download('json')
byId('csv').onclick = () => download('csv')

// Explorer
let selected = 'Revenue'
const year = byId('year')
const money = byId('money')
const trend = byId('trend')
const trace = byId('trace')
const currentUnit = (label) => (defaultUnit(label) === 'm' ? money.value : defaultUnit(label))
function display(result) {
  if (result.reason) return '–'
  if (result.unit === '%' || result.unit === 'x') return result.expected.toFixed(2) + result.unit
  return format(result.expected)
}
function appendClaim(result) {
  const line = toClaim(result)
  const next = [drafts.Both, line].filter(Boolean).join('\n')
  if (next.length > claims.maxLength) {
    byId('notice').textContent = 'The two-company draft is full. Remove a line before adding more.'
    return
  }
  selectCompany('Both')
  claims.value = next
  render()
  location.hash = 'check'
  showView()
  edit(report.results.at(-1))
}
function renderTrace() {
  byId('notice').textContent = ''
  const unit = currentUnit(selected)
  byId('focusTitle').textContent = selected + (['m', 'bn'].includes(unit) ? ' in USD ' + unit : '')
  const series = [...periods]
    .reverse()
    .map((y) => companies.map((c) => calculate(c, y, selected, unit)))
  const available = series.flat().filter((r) => !r.reason)
  const max = Math.max(1, ...available.map((r) => Math.abs(r.expected)))
  const signed = available.some((r) => r.expected < 0)
  trend.replaceChildren()
  for (const pair of series) {
    if (pair.every((r) => r.reason)) continue
    const row = el('div', '', 'year')
    row.append(el('b', 'FY' + pair.find((r) => !r.reason).year))
    for (const [index, r] of pair.entries()) {
      const item = el('div', '', 'barRow')
      const rail = el('div', '', signed ? 'rail signed' : 'rail')
      const bar = el('span', '', index ? 'msft' : 'aapl')
      const value = r.expected ?? 0
      bar.style.width = (Math.abs(value) / max) * (signed ? 50 : 100) + '%'
      if (signed) bar.style[value < 0 ? 'right' : 'left'] = '50%'
      rail.append(bar)
      item.append(el('span', companies[index]), rail, el('b', display(r)))
      row.append(item)
    }
    trend.append(row)
  }
  const container = byId('operands')
  container.replaceChildren()
  for (const company of companies) {
    const r = calculate(company, Number(year.value), selected, unit)
    const section = el('div', '', 'detail')
    section.append(el('h3', company + ', FY' + year.value))
    if (r.reason) section.append(el('p', r.reason))
    else
      section.append(
        evidence(r),
        action('Add ' + company + ' claim', () => appendClaim(r), 'outline'),
      )
    container.append(section)
  }
}
function renderTable() {
  const body = byId('figures')
  body.replaceChildren()
  for (const [group, labels] of Object.entries(groups)) {
    const header = el('tr', '', 'group')
    const heading = el('th', group)
    heading.colSpan = 3
    header.append(heading)
    body.append(header)
    for (const label of labels) {
      const row = el('tr', '', selected === label ? 'selected' : '')
      const name = el('th', '')
      name.scope = 'row'
      const pick = action(label, () => {
        selected = label
        renderTable()
        trace.focus({ preventScroll: true })
        if (
          window.matchMedia('(max-width: 820px)').matches ||
          trace.getBoundingClientRect().top < 0
        )
          trace.scrollIntoView({ block: 'start' })
      })
      pick.setAttribute('aria-pressed', String(selected === label))
      name.append(pick)
      row.append(name)
      for (const company of companies) {
        const result = calculate(company, Number(year.value), label, currentUnit(label))
        const value = el('td', display(result))
        if (result.reason) value.setAttribute('aria-label', result.reason)
        row.append(value)
      }
      body.append(row)
    }
  }
  renderTrace()
}
money.onchange = year.onchange = renderTable
const sheetInput = byId('sheetInput')
let sheetReport
function renderSheet() {
  const table = byId('matrix')
  const detail = byId('cellDetail')
  table.replaceChildren()
  detail.replaceChildren()
  const summary = byId('sheetSummary')
  const csvButton = byId('sheetCSV')
  const jsonButton = byId('sheetJSON')
  try {
    sheetReport = sheetAudit(
      sheetInput.value,
      byId('sheetCompany').value,
      byId('sheetUnit').value,
      byId('sheetExact').checked,
    )
  } catch (error) {
    summary.textContent = error.message
    csvButton.disabled = jsonButton.disabled = true
    return
  }
  csvButton.disabled = jsonButton.disabled = false
  const { results, years, summary: totals } = sheetReport
  summary.textContent =
    totals.matches +
    ' of ' +
    totals.total +
    ' match · ' +
    totals.mismatches +
    ' mismatched · ' +
    totals.unsupported +
    ' unsupported'
  const header = table.createTHead().insertRow()
  header.append(el('th', 'Metric'), ...years.map((year) => el('th', 'FY' + year)))
  const body = table.createTBody()
  function inspect(r, button) {
    table.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
    button.setAttribute('aria-pressed', 'true')
    detail.replaceChildren(el('h3', r.cell + ' · ' + r.label + ' · FY' + r.year))
    if (r.reason) detail.append(el('p', r.reason))
    else {
      detail.append(
        el('p', 'Entered ' + r.raw + ' · Expected ' + format(r.expected) + ' ' + r.unit),
      )
      if (r.hint) detail.append(el('p', r.hint))
      if (!r.exact && r.withinRounding)
        detail.append(el('p', 'This passes only with rounding allowed.'))
      detail.append(evidence(r))
    }
    detail.append(
      action('Edit this cell', () => {
        const lines = sheetInput.value.split('\n')
        const row = lines[r.line - 1].split('\t')
        const column = years.indexOf(r.year) + 1
        let start = lines.slice(0, r.line - 1).join('\n').length + 1
        if (row.length <= column) {
          const end = start + lines[r.line - 1].length
          sheetInput.setRangeText('\t'.repeat(column - row.length + 1), end, end)
          start = end + column - row.length + 1
        } else start += row.slice(0, column).join('\t').length + 1
        sheetInput.focus()
        sheetInput.setSelectionRange(start, start + r.raw.length)
      }),
    )
  }
  const initial = results.find((r) => r.status !== 'Match') || results[0]
  let row
  results.forEach((r, i) => {
    if (i % years.length === 0) {
      row = body.insertRow()
      row.append(el('th', r.label || 'Missing label'))
    }
    const button = action(r.raw.trim() || 'Blank', () => inspect(r, button), 'cell ' + r.status)
    button.append(el('small', r.cell + ' · ' + r.status))
    button.setAttribute('aria-pressed', 'false')
    row.insertCell().append(button)
    if (r === initial) inspect(r, button)
  })
}
for (const id of ['sheetInput', 'sheetCompany', 'sheetExact', 'sheetUnit'])
  byId(id).oninput = renderSheet
byId('sheetCSV').onclick = () => download('csv', sheetReport)
byId('sheetJSON').onclick = () => download('json', sheetReport)
byId('sheetExample').onclick = () => {
  sheetInput.value = sheetInput.defaultValue
  byId('sheetCompany').value = 'Apple'
  byId('sheetUnit').value = 'm'
  byId('sheetExact').checked = false
  renderSheet()
}

function showView() {
  const compare = location.hash === '#compare'
  const sheet = location.hash === '#sheet'
  window.scrollTo(0, 0)
  byId('checker').hidden = compare || sheet
  byId('sheet').hidden = !sheet
  if (sheet) renderSheet()
  byId('explorer').hidden = !compare
  for (const a of document.querySelectorAll('.views a')) {
    if (a.hash === (compare ? '#compare' : sheet ? '#sheet' : '#check'))
      a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  if (compare) renderTable()
}
window.addEventListener('hashchange', showView)
render()
showView()
