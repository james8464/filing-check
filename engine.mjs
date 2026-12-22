import { reports } from './reports.mjs'
export const filing = reports.Apple.filing
export const periods = [2024, 2023, 2022]
const aliases = {
  revenue: 'Total net sales',
  sales: 'Total net sales',
  'net sales': 'Total net sales',
  'gross profit': 'Gross margin',
  'operating expenses': 'Total operating expenses',
  'r&d': 'Research and development',
  assets: 'Total assets',
  liabilities: 'Total liabilities',
  equity: 'Total shareholders’ equity',
  'net profit': 'Net income',
  'cost of sales': 'Total cost of sales',
}
const ratios = {
  'gross margin': 'Gross margin',
  'operating margin': 'Operating income',
  'net margin': 'Net income',
  'r&d intensity': 'Research and development',
}
const growth = {
  'revenue growth': 'Total net sales',
  'net income growth': 'Net income',
  'operating income growth': 'Operating income',
}
const amountFields = new Map(Object.keys(reports.Apple.data).map((k) => [k.toLowerCase(), k]))
export const metrics = [
  ...new Set([
    ...Object.keys(aliases),
    ...amountFields.keys(),
    ...Object.keys(ratios),
    ...Object.keys(growth),
  ]),
]
const units = new Map([
  ['billion', 1000],
  ['bn', 1000],
  ['b', 1000],
  ['million', 1],
  ['m', 1],
  ['mn', 1],
  ['%', 1],
])
const syntax =
  /^(?:(?:apple|microsoft)(?:['’]s)?\s+)?(?:fy\s*)?(20\d\d)\s+([a-z& ’]+?)\s*(?:=|:|\swas\s|\sis\s)\s*(\$|usd\s*)?([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?)\s*(billion|million|bn|mn|m|b|%)\.?$/i
export function check(input, strict = false, issuer = 'Apple') {
  const unknown = (reason) => ({ input, status: 'Unsupported', reason })
  if (!Object.hasOwn(reports, issuer)) return unknown('Select a supported company.')
  const { filing, data } = reports[issuer]
  const named = input.trim().match(/^(apple|microsoft)\b/i)
  if (named && named[1].toLowerCase() !== issuer.toLowerCase())
    return unknown('The company in this claim differs from the selected filing.')
  const match = input.trim().match(syntax)
  if (!match)
    return unknown('Use one claim per line, e.g. FY2024 revenue = $391.04bn. Include units.')
  const [, yearText, label, currency, number, unitText] = match
  const year = Number(yearText),
    i = periods.indexOf(year)
  const metric = label.trim().toLowerCase().replace(/ +/g, ' ')
  const unit = unitText.toLowerCase(),
    percent = unit === '%'
  if (i < 0) return unknown('Only FY2022–24 are in this filing.')
  if (percent && currency) return unknown('A percentage cannot carry a currency symbol.')
  const own = (obj, key) => (Object.hasOwn(obj, key) ? obj[key] : undefined)
  const change = own(growth, metric),
    ratio = own(ratios, metric)
  const key = percent ? change || ratio : own(aliases, metric) || amountFields.get(metric)
  if (!key) return unknown('Unsupported metric or unit. See the supported claims list.')
  if (!Object.hasOwn(data, key))
    return unknown('This aggregate is unavailable in this filing.')
  const page = (issuer === 'Apple' ? 29 : 56) + (/assets|liabilities|equity/.test(key) ? 2 : 0)
  const source = (name, index) => ({
    name,
    year: periods[index],
    amount: data[name][index],
    page,
  })
  const evidence = [source(key, i)]
  if (evidence[0].amount === undefined)
    return unknown('This balance sheet only covers FY2023 and FY2024.')
  if (change && !periods[i + 1])
    return unknown('Growth needs the previous year, which is outside the filing.')
  if (percent) evidence.push(change ? source(key, i + 1) : source('Total net sales', i))
  const a = evidence[0].amount,
    b = evidence[1]?.amount
  const factor = units.get(unit)
  const numerator = percent ? (change ? a - b : a) * 100 : a
  const denominator = percent ? b : factor
  const formula = change
    ? '(' + a + ' − ' + b + ') ÷ ' + b + ' × 100'
    : ratio && percent
      ? a + ' ÷ ' + b + ' × 100'
      : a + ' ÷ ' + factor
  const clean = number.replaceAll(',', '')
  const digits = clean.split('.')[1]?.length ?? 0
  if (clean.replace(/[-+.]/g, '').length > 14)
    return unknown('Value exceeds the supported precision.')
  // Keep the written precision. A trailing zero narrows the rounding interval.
  const scale = 10n ** BigInt(digits)
  const scaledClaim = BigInt(clean.replace('.', ''))
  const delta = scaledClaim * BigInt(denominator) - BigInt(numerator) * scale
  const abs = delta < 0n ? -delta : delta
  // Cross-multiply to test half a unit in the last place without floating-point rounding.
  const accepted = strict ? abs === 0n : 2n * abs <= BigInt(denominator)
  let hint
  if (!accepted && !percent) {
    const alternate = data[key].findIndex(
      (value, j) => j !== i && scaledClaim * BigInt(factor) === BigInt(value) * scale,
    )
    const otherFactor = factor === 1000 ? 1n : 1000n
    if (alternate >= 0) {
      hint = 'This amount matches FY' + periods[alternate] + '. Check the column year.'
    } else if (scaledClaim * otherFactor === BigInt(a) * scale) {
      const otherUnit = otherFactor === 1n ? 'USD m' : 'USD bn'
      hint = 'This figure matches FY' + year + ' exactly in ' + otherUnit + '. Check the unit.'
    }
  }
  return {
    input,
    issuer,
    metric,
    year,
    hint,
    claimed: Number(clean),
    expected: numerator / denominator,
    unit: percent ? '%' : factor === 1000 ? 'USD bn' : 'USD m',
    formula,
    evidence,
    source: filing,
    difference: Number(delta) / Number(scale) / denominator,
    tolerance: strict ? 0 : 0.5 / Number(scale),
    status: accepted ? 'Match' : 'Mismatch',
  }
}
export function review(text, strict = false, issuer = 'Apple') {
  return text
    .split(/\r?\n/)
    .filter((s) => s.trim())
    .map((s) => check(s, strict, issuer))
}
