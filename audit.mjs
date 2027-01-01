import { reports } from './reports.mjs'
import { companies, defaultUnit, review } from './engine.mjs'

export function audit(text, strict = false, issuer = 'Apple') {
  return summarize(review(text, strict, issuer), strict, issuer)
}

export function summarize(results, strict, issuer) {
  const filings = Object.fromEntries(
    companies.filter((c) => issuer === c || issuer === 'Both').map((c) => [c, reports[c].filing]),
  )
  return {
    issuer,
    filing: filings[issuer],
    filings,
    rule: strict ? 'exact' : 'half last place inclusive',
    summary: {
      total: results.length,
      matches: results.filter((r) => r.status === 'Match').length,
      mismatches: results.filter((r) => r.status === 'Mismatch').length,
      unsupported: results.filter((r) => r.status === 'Unsupported').length,
      roundingSensitive: results.filter((r) => r.withinRounding && !r.exact).length,
    },
    results,
  }
}

// A CSV cell can be interpreted as an instruction when opened in a spreadsheet.
// Preserve unmodified input in JSON. Escape text in CSV, but keep numbers numeric.
function field(value) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : String(value)
  return '"' + text.replaceAll('"', '""') + '"'
}
export function csv(report) {
  const rows = [
    [
      ...(report.years ? ['Cell', 'Original value'] : []),
      'Line',
      'Input',
      'Status',
      'Rule',
      'Company',
      'Fiscal year',
      'Metric',
      'Unit',
      'Claimed',
      'Expected',
      'Difference',
      'Tolerance',
      'Exact',
      'Within rounding',
      'Numerator',
      'Denominator',
      'Formula',
      'Review note',
      'Page',
      'Evidence (USD m)',
      '10-K',
    ],
  ]
  for (const r of report.results)
    rows.push([
      ...(report.years ? [r.cell, r.raw] : []),
      r.line,
      r.input,
      r.status,
      report.rule,
      r.issuer,
      r.year,
      r.metric,
      r.unit,
      r.claimed,
      r.expected,
      r.difference,
      r.tolerance,
      r.exact,
      r.withinRounding,
      r.numerator,
      r.denominator,
      r.formula,
      r.reason || r.hint,
      r.evidence?.[0].page,
      r.evidence?.map((e) => 'FY' + e.year + ' ' + e.concept + ' ' + e.amount).join(' | '),
      r.source,
    ])
  return rows.map((row) => row.map(field).join(',')).join('\r\n') + '\r\n'
}

// Use the exact reported millions for money. For a ratio, keep all six decimal
// places the claim syntax accepts. Exact mode can still flag a recurring decimal.
export function toClaim(result) {
  if (result.reason) throw new Error(result.reason)
  const { issuer, year, metric, expected, unit } = result
  const amount = unit === 'USD m' || unit === 'USD bn'
  const value = amount ? '$' + result.numerator + 'm' : expected.toFixed(6) + defaultUnit(metric)
  return issuer + ' FY' + year + ' ' + metric + ' = ' + value
}
