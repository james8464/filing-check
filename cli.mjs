import { readFileSync } from 'node:fs'
import { audit, csv } from './audit.mjs'

import { sheetAudit } from './sheet.mjs'

const usage =
  'Usage: node cli.mjs [Apple|Microsoft|Both] [--exact] [--csv] [--tsv|--tsv-bn] < claims.txt'
const args = process.argv.slice(2)
const positional = args.filter((arg) => !['--exact', '--csv', '--tsv', '--tsv-bn'].includes(arg))
const sheet = args.includes('--tsv') || args.includes('--tsv-bn')
const [issuer = 'Apple'] = positional
if (args.includes('--help')) {
  console.log(usage)
} else if (
  (sheet && issuer === 'Both') ||
  (args.includes('--tsv') && args.includes('--tsv-bn')) ||
  positional.length > 1 ||
  !['Apple', 'Microsoft', 'Both'].includes(issuer)
) {
  console.error(usage)
  process.exitCode = 2
} else {
  const text = readFileSync(0, 'utf8')
  let report
  try {
    report = sheet
      ? sheetAudit(text, issuer, args.includes('--tsv-bn') ? 'bn' : 'm', args.includes('--exact'))
      : audit(text, args.includes('--exact'), issuer)
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
  process.stdout.write(
    args.includes('--csv') ? csv(report) : JSON.stringify(report, null, 2) + '\n',
  )
  if (!report.results.length) process.exitCode = 2
  else if (report.summary.matches !== report.summary.total) process.exitCode = 1
}
