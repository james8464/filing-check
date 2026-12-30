# Filing Check

Apple reported net income of **$96,995 million**. You can find that exact number in its 2024 annual report. So why does Filing Check flag it when you enter it for 2024?

It’s the figure for 2023. Both years are on the same line, one column apart.

I built Filing Check to catch mistakes like this when copying figures from Apple’s and Microsoft’s annual reports. It shows the original row alongside your entry so you can decide whether to change the amount, year or units.

[Open Filing Check](https://james8464.github.io/filing-check/) · [Compare the statements](https://james8464.github.io/filing-check/#compare) · [Calculation code](engine.mjs) · [Tests](check.test.mjs) · [Related FinQA study](https://github.com/james8464/finqa-reliability)

## A figure in the wrong column

On page 29 of [Apple’s 2024 report](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm), the net income row looks like this.

| USD millions | 28 Sep 2024 | 30 Sep 2023 | 24 Sep 2022 |
| --- | ---: | ---: | ---: |
| Net income | 93,736 | 96,995 | 99,803 |

Here’s what happens when you change just the year, then just the amount in the [sample entries](examples/apple.txt).

| Input | Filing | Result |
| --- | ---: | --- |
| `FY2024 net income = $96,995m` | $93,736m | Mismatch |
| `FY2023 net income = $96,995m` | $96,995m | Match |
| `FY2024 net income = $93,736m` | $93,736m | Match |

The first entry is $3,259m out. The checker suggests looking at 2023. It leaves the edit to me because I might have meant 2024 and copied the wrong amount.

I also checked why `$391.04bn` passes for revenue and `$391.040bn` fails. [My working (PDF)](Filing-Check.pdf) · [Full output](examples/apple.json)

## Try it

Select **Apple** and paste these four lines. The operating margin is wrong and the net income belongs to the previous year.

```text
FY2024 revenue = $391.04bn
FY2024 operating margin = 35%
FY2024 net income = $96,995m
FY2023 revenue growth = -2.8%
```

Open a row to see the figures, calculation and source page. Toggle exact matching to see whether rounding drives a result. Filter by **Changed by rounding** to isolate those lines. **Edit line** selects the original claim. Both CSV and JSON include every result, even with a filter on. Inputs stay in the browser and disappear on reload unless you export them.

## Compare the two filings

Open [Compare statements](https://james8464.github.io/filing-check/#compare) and choose **Current ratio**. Microsoft reported $159,734m in current assets and $125,286m in current liabilities. Divide the two and you get 1.27495 to five decimal places. Rounding straight to two decimal places gives **1.27x**. Rounding to three first gives 1.275, which can make it look like **1.28x**.

Select **Add Microsoft claim** to try it in the checker. Each company has its own draft. The shared draft needs a name on every line, so a missing name can’t silently change which filing gets checked.

The table covers 23 metrics, including working capital, margins, R&D intensity and five growth rates. Apple’s fiscal year ends in September and Microsoft’s ends in June. The chart uses each company’s reported fiscal year.

## Design

My [FinQA analysis](https://james8464.github.io/finqa-reliability/) found that the benefit of running one model’s calculation shrank from 8.89 to 1.83 percentage points when the tolerance changed. Here, the reviewer can change the rule and see the effect on each individual claim.

1. Parse a fiscal year, a supported metric, a signed decimal and a unit. Unrecognised input stays visible as unsupported.
2. Look up the exact year and statement line. Normalise USD billions to millions. Compute margin as profit divided by sales and growth as the change divided by the prior year.
3. Compare integer cross-products with BigInt. The default allows half a unit in the last displayed decimal place, including ties. Exact mode requires equality. Display values use up to eight decimal places.
4. For monetary mismatches, check for an exact match in a different fiscal year or in the other unit, or for the other company in the same year. Try `FY2024 revenue = $391.035m`. The figure matches in billions, so the checker suggests reviewing the unit and keeps the original claim flagged.

## Filings and limitations

[Apple Inc. FY2024 Form 10-K, SEC accession 0000320193-24-000123](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm). [Microsoft FY2024 10-K](https://www.sec.gov/Archives/edgar/data/789019/000095017024087843/msft-20240630.htm) covers the income statement on page 56 and balance sheet on page 58. Microsoft has no aggregate operating expense fact here. With Microsoft selected, try `FY2024 net income = $72,361m` to see a prior-year match.

[ingest.py](ingest.py) imports 31 Apple and 28 Microsoft values from SEC Company Facts. Run `SEC_USER_AGENT="Project name contact@example.org" python3 ingest.py` with your own contact details. Alternatively pass a directory with 0000320193.json and 0000789019.json. It pins the filing accessions, selects annual or point-in-time USD facts, checks uniqueness and reconciles gross profit, Apple’s operating income and the balance sheets before replacing the snapshot. Browser checks use only the committed snapshot.

For Apple, Operations cover FY2022–24 (page 29). Balance sheets cover FY2023–24 (page 31). Figures are in millions of US dollars. Growth needs two adjacent years.

This is a deterministic check of structured claims, including ones copied from AI output. It does not read arbitrary PDFs, call a model or verify an entire financial report. Unsupported prose, issuers outside these two, other currencies and missing years require review. I wrote the examples to test the code. I haven’t measured accuracy on real analyst reports.

## Check a text file

The browser and the command line use the same calculations. Try the [four example claims](examples/comparison.txt) in both modes.

```sh
node cli.mjs Both < examples/comparison.txt
node cli.mjs Both --exact --csv < examples/comparison.txt > review.csv
```

The first command prints JSON. All four claims match. The second flags both rounded ratios in the CSV. Exit codes are `0` when every claim matches, `1` when a claim needs review and `2` for an empty file or invalid arguments. You can use `Apple` (the default) or `Microsoft` in place of `Both`.

JSON preserves the original line, numeric inputs, formula, source URL, page and SEC fact tags. CSV prefixes formula-like text with an apostrophe for spreadsheets. The browser accepts 16,000 characters per draft. Each claim can have up to 512 characters and six decimal places.

## Run locally

Use Node.js 22+ for tests and a local HTTP server for the browser modules. No packages, API keys or build step are needed.

```sh
node --test check.test.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000. The tests check all 111 available company, year and metric combinations against the parser. They also cover period mix-ups, rounding, input rejection, source references, statement identities, exports and command line behaviour.

James Durup · Student project developed with OpenAI Codex assistance for implementation, tests and documentation. No affiliation with Apple, Microsoft or the SEC.
