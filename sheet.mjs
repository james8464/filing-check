import { check, companies, periods } from './engine.mjs'
import { summarize } from './audit.mjs'

function amount(raw, unit) {
  // Keep the displayed precision: 391.04 and 391.040 have different tolerances.
  const value = raw
    .trim()
    .replace('−', '-')
    .replace(/^\((\$?)([\d,.]+)\)(m|bn|%|x)?$/i, '$1-$2$3')
  if (/^\$?[+-]?[\d,.]+$/.test(value)) return value + unit
  return value
}

export function sheetAudit(text, issuer = 'Apple', unit = 'm', strict = false) {
  if (!companies.includes(issuer)) throw Error('Choose Apple or Microsoft for this table.')
  if (!['m', 'bn'].includes(unit)) throw Error('Use m or bn for amounts.')
  if (text.length > 16000) throw Error('Paste up to 16,000 characters at a time.')
  const [header, ...lines] = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const [corner, ...columns] = header.split('\t')
  if (/^(?:FY\s*)?\d{4}$/i.test(corner.trim()))
    throw Error('Include a metric column before the first year.')
  const years = columns.map((s) => Number(s.trim().match(/^(?:FY\s*)?(\d{4})$/i)?.[1]))
  if (
    !years.length ||
    years.some((y) => !periods.includes(y)) ||
    new Set(years).size !== years.length
  )
    throw Error(
      'Start with a label column and distinct year columns from 2022 to 2024, separated by tabs.',
    )
  const results = []
  lines.forEach((line, i) => {
    if (!line.trim() && !line.includes('\t')) return
    const [name, ...cells] = line.split('\t')
    if (cells.length > years.length)
      throw Error('Row ' + (i + 2) + ' extends beyond the year headings.')
    years.forEach((year, j) => {
      const cell = String.fromCharCode(66 + j) + (i + 2)
      const raw = cells[j] ?? ''
      const label = name.trim()
      const input = 'FY' + year + ' ' + label + ' = ' + amount(raw, unit)
      let reason
      if (!label) reason = 'Missing row label.'
      else if (!raw.trim()) reason = 'Empty cell. Enter a value or leave it for review.'
      else if (/^[=+@]/.test(raw.trim()) && !/^\+[\d,.]+(%|x)?$/i.test(raw.trim()))
        reason = 'Paste the displayed value instead of a formula.'
      const result = reason
        ? { input, status: 'Unsupported', reason }
        : check(input, strict, issuer)
      results.push({ line: i + 2, cell, raw, label, year, ...result })
    })
  })
  if (!results.length) throw Error('Paste at least one row under the year headings.')
  return { ...summarize(results, strict, issuer), years, unit }
}
