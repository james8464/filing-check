# Filing Check

I built this to check figures I’d copied out of annual reports. The mistake I had in mind was getting the right number from the wrong column.

Here’s the net income row on [page 29 of Apple’s 2024 annual report](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm).

| USD millions | 2024 | 2023 | 2022 |
| --- | ---: | ---: | ---: |
| Net income | 93,736 | 96,995 | 99,803 |

If I type `FY2024 net income = $96,995m`, searching the PDF for 96,995 takes me straight to that row. It’s quite easy to miss that the date above it is **2023**.

[Open Filing Check](https://james8464.github.io/filing-check/) · [Try the spreadsheet](https://james8464.github.io/filing-check/#sheet) · [Compare Apple and Microsoft](https://james8464.github.io/filing-check/#compare)

## Try fixing the spreadsheet

I’ve put that mistake in **B3** of the [example table](examples/apple.tsv). Select the cell and you’ll see both years’ figures and a link to the filing. Click **Edit this cell** and replace `96,995` with `93,736`.

There’s still one error, in **B4**. I put 35% for operating margin. Apple’s operating income was $123,216m on sales of $391,035m, which works out to about 31.51%. You can check the division in the app.

To use your own figures, copy a block from Excel or Sheets, including the row names and fiscal years. Choose the company and whether your amounts are in millions or billions. The [spreadsheet view](https://james8464.github.io/filing-check/#sheet) checks each cell as you paste. You can export the results with the original values and cell references.

## Why I kept the trailing zeros

Apple’s 2024 sales were $391.035bn. Try these two lines in [Check figures](https://james8464.github.io/filing-check/#check).

```text
FY2024 revenue = $391.04bn
FY2024 revenue = $391.040bn
```

The first one passes. Rounding to two decimal places in billions leaves room for a $5m difference. The second line gives three decimal places, so the allowance falls to $500,000. The difference is still $5m.

That’s the convention I chose for this checker. If the extra zero is just spreadsheet formatting, you can see why the line was flagged and decide what to do with it. Select **Exact only** to remove the rounding allowance altogether.

## What’s included

I used 59 figures from Apple’s and Microsoft’s FY2024 filings. The income statements go back to FY2022 and the balance sheets to FY2023. You can check 23 metrics where the underlying figures are available. Apple’s financial year ends in September and Microsoft’s in June.

Everything runs in the browser against a [saved copy of the figures](reports.mjs). The checker can’t read an arbitrary report or tell you whether a conclusion you’ve drawn from the numbers is sound.

## Run it locally

With Node.js 22 or later and Python 3 installed, run these from the project folder.

```sh
node --test check.test.mjs
node cli.mjs Apple --tsv < examples/apple.tsv
python3 -m http.server 8000 --bind 127.0.0.1
```

The example returns exit code 1 because of the two errors above. Open [localhost:8000](http://127.0.0.1:8000/) for the browser version.

[Supported formats and SEC sources](REFERENCE.md) · [My working for the Apple example](Filing-Check.pdf) · [Calculation code](engine.mjs) · [Tests](check.test.mjs)

James Durup · Student project developed with OpenAI Codex assistance for implementation, tests and documentation. No affiliation with Apple, Microsoft or the SEC.
