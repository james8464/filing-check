import { readFileSync } from 'node:fs'
import { audit, csv } from './audit.mjs'

const usage = 'Usage: node cli.mjs [Apple|Microsoft|Both] [--exact] [--csv] < claims.txt'
const args = process.argv.slice(2)
const positional = args.filter((arg) => !['--exact', '--csv'].includes(arg))
const [issuer = 'Apple'] = positional
if (args.includes('--help')) {
  console.log(usage)
} else if (positional.length > 1 || !['Apple', 'Microsoft', 'Both'].includes(issuer)) {
  console.error(usage)
  process.exitCode = 2
} else {
  const report = audit(readFileSync(0, 'utf8'), args.includes('--exact'), issuer)
  process.stdout.write(
    args.includes('--csv') ? csv(report) : JSON.stringify(report, null, 2) + '\n',
  )
  if (!report.results.length) process.exitCode = 2
  else if (report.summary.matches !== report.summary.total) process.exitCode = 1
}
