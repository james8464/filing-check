import { reports } from './reports.mjs'
import { calculate, companies, defaultUnit, groups, periods } from './engine.mjs'
import { audit, csv, toClaim } from './audit.mjs'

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
  block.append(el('code', formula + ' = ' + format(expected) + ' ' + unit))
  for (const row of result.evidence) {
    const line = el('div', '', 'operand')
    line.append(
      el('span', 'FY' + row.year + ' · ' + row.name),
      el('b', '$' + format(row.amount) + 'm'),
    )
    block.append(line)
  }
  const link = el('a', issuer + ' 10-K · p. ' + result.evidence[0].page + ' ↗')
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
function cardFor(r, open) {
  const card = el('details', '', 'card')
  card.open = open
  const title = el('summary', '', 'result')
  const rounded = r.withinRounding && !r.exact
  const verdict = rounded && r.status === 'Match' ? 'Rounded match' : r.status
  title.append(el('span', r.input), el('span', verdict, 'tag ' + r.status))
  const body = el('div', '', 'body')
  if (r.reason) body.append(el('p', r.reason))
  else {
    const unit = r.unit === '%' ? 'percentage points' : r.unit
    body.append(
      el('strong', format(r.expected) + ' ' + r.unit + ' expected'),
      el(
        'p',
        'Difference ' + format(r.difference) + ' ' + unit + ' · tolerance ±' + format(r.tolerance),
      ),
    )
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
    if (r.hint) body.append(el('p', r.hint, 'note'))
    body.append(evidence(r))
  }
  body.append(action('Edit line ' + r.line, () => edit(r)))
  card.append(title, body)
  return card
}

function visible(r) {
  if (filter.value === 'all') return true
  if (filter.value === 'issues') return r.status !== 'Match'
  if (filter.value === 'rounding') return r.withinRounding && !r.exact
  return filter.value === r.status
}
function renderCards() {
  const results = report.results.filter(visible)
  const area = byId('results')
  const first = results.find((r) => r.status === 'Mismatch') || results[0]
  const max = Math.min(limit, results.length)
  byId('lineCount').textContent = 'Showing ' + max + ' of ' + report.summary.total
  byId('more').hidden = max === results.length
  if (!results.length) {
    area.replaceChildren(
      el(
        'p',
        report.results.length
          ? 'No claims match this filter.'
          : 'Enter a claim or load the example to get started.',
      ),
    )
    return
  }
  const items = results.slice(0, max).map((r) => cardFor(r, r === first))
  area.replaceChildren(...items)
}
function render() {
  const strict = byId('exact').checked
  drafts[issuer] = claims.value
  report = audit(claims.value, strict, issuer)
  byId('guidance').textContent =
    issuer === 'Both'
      ? 'Start each line with Apple or Microsoft, then the year, metric and unit.'
      : 'Include the fiscal year, metric and unit.'
  byId('rule').textContent = strict
    ? 'Exact matches only. Even a correctly rounded figure can fail.'
    : 'Each claim allows half a unit in its last decimal place, including ties. So 35% allows ±0.5 percentage points.'
  const { matches, mismatches, unsupported, total } = report.summary
  byId('export').disabled = byId('csv').disabled = !total
  byId('counts').replaceChildren(
    ...[
      ['Match', matches],
      ['Mismatch', mismatches],
      ['Unsupported', unsupported],
    ].map(([label, count]) => {
      const item = el('div', label, label)
      item.prepend(el('b', count))
      return item
    }),
  )
  limit = 50
  renderCards()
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
  renderCards()
}
byId('more').onclick = () => {
  const index = limit
  limit += 50
  renderCards()
  byId('results').children[index]?.querySelector('summary').focus()
}
byId('reset').onclick = () => {
  claims.value = sample[issuer]
  filter.value = 'all'
  byId('round').checked = true
  render()
}

function download(ext) {
  const isCsv = ext === 'csv'
  const file = new Blob([isCsv ? csv(report) : JSON.stringify(report, null, 2)], {
    type: isCsv ? 'text/csv;charset=utf-8' : 'application/json',
  })
  const link = el('a', '')
  link.href = URL.createObjectURL(file)
  link.download = issuer.toLowerCase() + '-claim-review.' + ext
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
  byId('focusTitle').textContent = selected + (['m', 'bn'].includes(unit) ? ' · USD ' + unit : '')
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
    section.append(el('h3', company + ' · FY' + year.value))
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
function showView() {
  const compare = location.hash === '#compare'
  if (byId('checker').hidden !== compare) window.scrollTo(0, 0)
  byId('checker').hidden = compare
  byId('explorer').hidden = !compare
  for (const a of document.querySelectorAll('.views a')) {
    if (a.hash === (compare ? '#compare' : '#check')) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  if (compare) renderTable()
}
window.addEventListener('hashchange', showView)
render()
showView()
