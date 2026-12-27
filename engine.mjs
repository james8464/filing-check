import { reports, concepts } from './reports.mjs'
export const filing = reports.Apple.filing
export const periods = [2024, 2023, 2022]
export const companies = Object.keys(reports)

// Each label in the table is also valid input. The right column names the
// reported line, so an alias never changes what gets cited in the evidence.
const amounts = {
  Revenue: 'Total net sales',
  'Cost of sales': 'Total cost of sales',
  'Gross profit': 'Gross margin',
  'Operating expenses': 'Total operating expenses',
  'Operating income': 'Operating income',
  'Net income': 'Net income',
  'R&D': 'Research and development',
  'Total assets': 'Total assets',
  'Total liabilities': 'Total liabilities',
  'Total equity': 'Total shareholders’ equity',
  'Total current assets': 'Total current assets',
  'Total current liabilities': 'Total current liabilities',
}
const ratios = {
  'Gross margin': 'Gross margin',
  'Operating margin': 'Operating income',
  'Net margin': 'Net income',
  'R&D intensity': 'Research and development',
}
const growth = {
  'Revenue growth': 'Total net sales',
  'Net income growth': 'Net income',
  'Operating income growth': 'Operating income',
  'Gross profit growth': 'Gross margin',
  'R&D growth': 'Research and development',
}
export const groups = {
  'Income statement': Object.keys(amounts).slice(0, 7),
  'Balance sheet': [...Object.keys(amounts).slice(7), 'Working capital', 'Current ratio'],
  'Margins and growth': [...Object.keys(ratios), ...Object.keys(growth)],
}

const lowerKeys = (obj) =>
  new Map(Object.entries(obj).map(([name, key]) => [name.toLowerCase(), key]))
const money = lowerKeys({
  ...amounts,
  ...Object.fromEntries(Object.keys(concepts).map((key) => [key, key])),
  sales: 'Total net sales',
  'net sales': 'Total net sales',
  assets: 'Total assets',
  liabilities: 'Total liabilities',
  equity: 'Total shareholders’ equity',
  'net profit': 'Net income',
})
const margins = lowerKeys(ratios)
const changes = lowerKeys(growth)
export const metrics = [
  ...new Set([
    ...money.keys(),
    ...margins.keys(),
    ...changes.keys(),
    'working capital',
    'current ratio',
  ]),
]
const normalise = (s) => s.trim().toLowerCase().replaceAll("'", '’').replace(/\s+/g, ' ')
const isBalance = (name) => /assets|liabilities|equity/.test(name)
const units = new Map([
  ['billion', 1000],
  ['bn', 1000],
  ['b', 1000],
  ['million', 1],
  ['m', 1],
  ['mn', 1],
  ['%', 1],
  ['x', 1],
])

export function defaultUnit(label) {
  const metric = normalise(label)
  if (margins.has(metric) || changes.has(metric)) return '%'
  return metric === 'current ratio' ? 'x' : 'm'
}

// This is the only path from a label to a calculation. The statement table,
// checker and command line all use it, including the missing-data rules.
export function calculate(issuer, year, label, unit = defaultUnit(label)) {
  if (!Object.hasOwn(reports, issuer)) return { reason: 'Select a supported company.' }
  const { filing: source, data } = reports[issuer]
  const i = periods.indexOf(year)
  if (i < 0) return { reason: 'Only FY2022–24 are in this filing.' }
  const metric = normalise(label)
  const change = changes.get(metric)
  const ratio = margins.get(metric)
  const factor = units.get(unit)
  const currency = factor && unit !== '%' && unit !== 'x'
  const key = currency ? money.get(metric) : undefined
  const evidence = []
  function operand(name, index = i) {
    const amount = data[name]?.[index]
    const page = (issuer === 'Apple' ? 29 : 56) + (isBalance(name) ? 2 : 0)
    evidence.push({ name, year: periods[index], amount, page, concept: concepts[name] })
    return amount
  }

  let numerator, denominator, formula
  if (key) {
    if (!Object.hasOwn(data, key))
      return { reason: 'This aggregate is unavailable in this filing.' }
    numerator = operand(key)
    denominator = factor
    formula = numerator + ' ÷ ' + factor
  } else if (unit === '%' && (change || ratio)) {
    if (change && i === periods.length - 1)
      return { reason: 'Growth needs the previous year, which is outside the filing.' }
    const a = operand(change || ratio)
    const b = change ? operand(change, i + 1) : operand('Total net sales')
    numerator = (change ? a - b : a) * 100
    denominator = b
    formula = (change ? '(' + a + ' − ' + b + ')' : a) + ' ÷ ' + b + ' × 100'
  } else if (
    (metric === 'working capital' && currency) ||
    (metric === 'current ratio' && unit === 'x')
  ) {
    const a = operand('Total current assets')
    const b = operand('Total current liabilities')
    numerator = currency ? a - b : a
    denominator = currency ? factor : b
    formula = currency ? '(' + a + ' − ' + b + ') ÷ ' + factor : a + ' ÷ ' + b
  } else {
    return { reason: 'Unsupported metric or unit. See the supported claims list.' }
  }
  if (evidence.some((row) => row.amount === undefined))
    return { reason: 'This balance sheet only covers FY2023 and FY2024.' }
  if (!denominator) return { reason: 'The denominator is zero.' }
  return {
    issuer,
    metric,
    year,
    source,
    evidence,
    formula,
    numerator,
    denominator,
    unit: currency ? (factor === 1000 ? 'USD bn' : 'USD m') : unit,
    expected: numerator / denominator,
  }
}

const syntax =
  /^(?:(?:apple|microsoft)(?:['’]s)? )?(?:fy ?)?(20\d\d) ([a-z& '’]+?) *(?:=|:| was | is ) *(\$|usd *)?([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?) *(billion|million|bn|mn|m|b|%|x|×)\.?$/i
export function check(input, strict = false, issuer = 'Apple') {
  const unknown = (reason) => ({ input, status: 'Unsupported', reason })
  const line = input.trim().replace(/\s+/g, ' ')
  if (line.length > 512) return unknown('Use a maximum of 512 characters per claim.')
  const name = line.match(/^(apple|microsoft)\b/i)?.[1]
  const named = companies.find((c) => c.toLowerCase() === name?.toLowerCase())
  if (issuer === 'Both') {
    if (!named)
      return unknown('Start each line with Apple or Microsoft when checking both companies.')
    issuer = named
  }
  if (!Object.hasOwn(reports, issuer)) return unknown('Select a supported company.')
  if (named && named !== issuer)
    return unknown('The company in this claim differs from the selected filing.')
  const match = line.match(syntax)
  if (!match)
    return unknown('Use one claim per line, e.g. FY2024 revenue = $391.04bn. Include units.')
  const [, yearText, label, currency, number, unitText] = match
  const unit = unitText.toLowerCase().replace('×', 'x')
  if (currency && (unit === '%' || unit === 'x'))
    return unknown('A percentage or ratio cannot carry a currency symbol.')
  const result = calculate(issuer, Number(yearText), label, unit)
  if (result.reason) return unknown(result.reason)

  const clean = number.replaceAll(',', '')
  if (clean.replace(/[-+.]/g, '').length > 14)
    return unknown('Value exceeds the supported precision.')
  // Keep the written precision. A trailing zero narrows the rounding interval.
  const digits = clean.split('.')[1]?.length ?? 0
  const scale = 10n ** BigInt(digits)
  const scaledClaim = BigInt(clean.replace('.', ''))
  const { numerator, denominator, year, metric } = result
  const delta = scaledClaim * BigInt(denominator) - BigInt(numerator) * scale
  const abs = delta < 0n ? -delta : delta
  const exact = abs === 0n
  const withinRounding = 2n * abs <= BigInt(denominator)
  const accepted = strict ? exact : withinRounding

  let hint
  if (!accepted && result.evidence.length === 1) {
    const key = result.evidence[0].name
    const amounts = reports[issuer].data[key]
    const factor = BigInt(denominator)
    const alternative = amounts.findIndex(
      (value, j) => periods[j] !== year && scaledClaim * factor === BigInt(value) * scale,
    )
    const otherFactor = factor === 1000n ? 1n : 1000n
    const otherIssuer = companies.find((c) => c !== issuer)
    const otherAmount = reports[otherIssuer].data[key]?.[periods.indexOf(year)]
    if (alternative >= 0) {
      hint = 'This amount matches FY' + periods[alternative] + '. Check the column year.'
    } else if (scaledClaim * otherFactor === BigInt(numerator) * scale) {
      const otherUnit = otherFactor === 1n ? 'USD m' : 'USD bn'
      hint = 'This figure matches FY' + year + ' exactly in ' + otherUnit + '. Check the unit.'
    } else if (otherAmount !== undefined && scaledClaim * factor === BigInt(otherAmount) * scale) {
      hint = 'This amount matches ' + otherIssuer + ' in FY' + year + '. Check the company.'
    }
  }
  return {
    input,
    ...result,
    hint,
    claimed: Number(clean),
    difference: Number(delta) / Number(scale) / denominator,
    tolerance: strict ? 0 : 0.5 / Number(scale),
    exact,
    withinRounding,
    status: accepted ? 'Match' : 'Mismatch',
  }
}

export function review(text, strict = false, issuer = 'Apple') {
  return text
    .split(/\r\n?|\n/)
    .flatMap((line, i) => (line.trim() ? [{ line: i + 1, ...check(line, strict, issuer) }] : []))
}
