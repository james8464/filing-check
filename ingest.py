"""Regenerate the browser snapshot from pinned SEC Company Facts accessions."""
import json
import os
import sys
import urllib.request
from pathlib import Path
from datetime import date

reports = {
    'Apple': ('0000320193', '0000320193-24-000123', 'aapl-20240928.htm'),
    'Microsoft': ('0000789019', '0000950170-24-087843', 'msft-20240630.htm')
}
concepts = {
    'Total net sales': 'RevenueFromContractWithCustomerExcludingAssessedTax',
    'Total cost of sales': 'CostOfGoodsAndServicesSold',
    'Gross margin': 'GrossProfit',
    'Total operating expenses': 'OperatingExpenses',
    'Operating income': 'OperatingIncomeLoss',
    'Net income': 'NetIncomeLoss',
    'Research and development': 'ResearchAndDevelopmentExpense',
    'Total assets': 'Assets',
    'Total liabilities': 'Liabilities',
    'Total shareholders’ equity': 'StockholdersEquity',
    'Total current assets': 'AssetsCurrent',
    'Total current liabilities': 'LiabilitiesCurrent'
}

def extract(company, payload):
    cik, accession, document = reports[company]
    if int(payload['cik']) != int(cik):
        raise ValueError('Wrong issuer')
    data = {}
    for label, tag in concepts.items():
        if company == 'Microsoft' and tag == 'OperatingExpenses':
            continue  # No aggregate line in this filing.
        facts = payload['facts']['us-gaap'][tag]['units']['USD']
        balance = tag.startswith(('Assets', 'Liabilities', 'Stockholders'))
        values = []
        for year in ([2024, 2023] if balance else [2024, 2023, 2022]):
            matches = set()
            for row in facts:
                if row['accn'] != accession or row['form'] != '10-K':
                    continue
                end = date.fromisoformat(row['end'])
                if end.year != year or ('start' in row) == balance:
                    continue
                if not balance and not 360 <= (end-date.fromisoformat(row['start'])).days <= 371:
                    continue
                matches.add((row['end'], row['val']))
            if len(matches) != 1:
                raise ValueError((company, label, year, matches))
            _, value = matches.pop()
            if value % 1_000_000:
                raise ValueError('Unexpected precision')
            values.append(value // 1_000_000)
        data[label] = values
    for i in range(3):
        if data['Total net sales'][i]-data['Total cost of sales'][i] != data['Gross margin'][i]:
            raise ValueError('Gross profit mismatch')
        if 'Total operating expenses' in data and (
            data['Gross margin'][i] - data['Total operating expenses'][i] != data['Operating income'][i]
        ):
            raise ValueError('Operating income mismatch')
        if i < 2 and data['Total assets'][i] != data['Total liabilities'][i]+data['Total shareholders’ equity'][i]:
            raise ValueError('Balance sheet mismatch')
    url = f'https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession.replace("-", "")}/{document}'
    return dict(filing=url, data=data)

if __name__ == '__main__':
    output = {}
    for name, (cik, *_) in reports.items():
        if len(sys.argv) > 1:
            raw = (Path(sys.argv[1]) / (cik+'.json')).read_bytes()
        else:
            url = f'https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json'
            request = urllib.request.Request(url, headers={'User-Agent': os.environ['SEC_USER_AGENT']})
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read()
        output[name] = extract(name, json.loads(raw))
    Path(__file__).with_name('reports.mjs').write_text(
        'export const reports = ' + json.dumps(output, indent=2, ensure_ascii=False)
        + '\nexport const concepts = ' + json.dumps(concepts, indent=2, ensure_ascii=False)
        + '\n', encoding='utf-8')
