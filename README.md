# Filing Check

[Try the live checker](https://james8464.github.io/filing-check/) · [Calculation engine](engine.mjs) · [Test cases](check.test.mjs) · [Related FinQA study](https://github.com/james8464/finqa-reliability)

**A number can be accurate and still belong to the wrong year.** Apple reported $96,995 million in net income in FY2023. Paste that number into a FY2024 summary and this tool flags the discrepancy, identifies the matching year and points to page 29 of the original filing.

## Try it

Select Apple or Microsoft. Each company keeps a separate draft until reload. Paste one Apple claim per line for this example. The middle two examples contain deliberate errors.

```text
FY2024 revenue = $391.04bn
FY2024 operating margin = 35%
FY2024 net income = $96,995m
FY2023 revenue growth = -2.8%
```

Open a result to inspect the operands, year, unit, formula and source page. Toggle exact matching to see whether rounding drives a result. Download the evidence as JSON. Inputs stay in the browser and disappear on reload unless you export them.

## Design

My [FinQA analysis](https://james8464.github.io/finqa-reliability/) found that the benefit of running one model’s calculation shrank from 8.89 to 1.83 percentage points when the tolerance changed. Here, the reviewer can change the rule and see the effect on each individual claim.

1. Parse a fiscal year, a supported metric, a signed decimal and a unit. Unrecognised input stays visible as unsupported.
2. Look up the exact year and statement line. Normalise USD billions to millions. Compute margin as profit divided by sales and growth as the change divided by the prior year.
3. Compare integer cross-products with BigInt. The default allows half a unit in the last displayed decimal place, including ties. Exact mode requires equality. Display values use up to eight decimal places.
4. For monetary mismatches, check for an exact match in a different fiscal year or in the other unit. Try `FY2024 revenue = $391.035m`. The figure matches in billions, so the checker suggests reviewing the unit and keeps the original claim flagged.

## Scope and evidence

[Apple Inc. FY2024 Form 10-K, SEC accession 0000320193-24-000123](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm). [Microsoft FY2024 10-K](https://www.sec.gov/Archives/edgar/data/789019/000095017024087843/msft-20240630.htm) covers the income statement on page 56 and balance sheet on page 58. Microsoft has no aggregate operating expense fact here. With Microsoft selected, try `FY2024 net income = $72,361m` to see a prior-year match.

[ingest.py](ingest.py) imports 31 Apple and 28 Microsoft values from SEC Company Facts. Run `SEC_USER_AGENT="Project name contact@example.org" python3 ingest.py` with your own contact details. Alternatively pass a directory with 0000320193.json and 0000789019.json. It pins the filing accessions, selects annual or point-in-time USD facts, checks uniqueness and reconciles gross profit and the balance sheet before replacing the snapshot. Browser checks use only the committed snapshot.

For Apple, Operations cover FY2022–24 (page 29). Balance sheets cover FY2023–24 (page 31). Figures are in millions of US dollars. Growth needs two adjacent years.

This is a deterministic check of structured claims, including ones copied from AI output. It does not read arbitrary PDFs, call a model or verify an entire financial report. Unsupported prose, issuers outside these two, other currencies and missing years require review. The examples are constructed test cases. The tests measure software behaviour, not accuracy on real analyst reports.

## Run locally

Use Node.js 22+ for tests and a local HTTP server for the browser modules. No packages, API keys or build step are needed.

```sh
node --test check.test.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000. Tests cover period mix-ups, rounding, input rejection, source references and financial statement identities.

James Durup · Student project developed with OpenAI Codex assistance for implementation, tests and documentation. No affiliation with Apple or the SEC.
