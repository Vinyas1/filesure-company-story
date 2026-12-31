# FileSure — A Company's Story

FileSure turns fictional company filings into an evidence-linked report. The [bundled sample](filings.json) opens by default. The static app also accepts local JSON datasets in the same format and processes them in the browser.

## Submission overview

- **Problem.** Filing rows alone make it hard to tell which financial figures are comparable, which filings supersede others, and where the data is incomplete.
- **Features.** The company story, financial charts, filing timeline, and integrity centre link claims to source evidence. The Data Lens compares original and interpreted records, the Dataset Playground loads local JSON, and the Business Brief uses browser printing.
- **Architecture.** React and Vite render a single typed report. A pure TypeScript/Zod pipeline validates, normalizes, and reconciles the filings. A browser worker runs that same pipeline for local uploads.
- **Run and test.** Use Node.js 22.12+ within the 22.x series. Follow [local development](#local-development) for the Vite server, Vitest, TypeScript, the production build, and Playwright.
- **Data decisions.** Original row text and pointers stay available. Duplicate and superseded filings remain inspectable. Missing years are shown explicitly and suspicious values retain their filed amounts. See [DATA_DECISIONS.md](DATA_DECISIONS.md) for the rules and sample filing IDs.
- **Limits.** The sample is fictional. The report cannot establish filing completeness or legal status. Uploads are limited to 5 MiB and 10,000 rows, and long print briefs show the latest 12 financial-year entries.

## Local development

From the `filesure-company-story` project directory, use Node.js 22.12+ on the 22.x line. Install from the lockfile and start Vite.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. In Windows PowerShell, use `npm.cmd` wherever script execution policy blocks the `npm` PowerShell shim.

From the same project directory, run the unit tests, TypeScript check, build, and local build preview.

```sh
npm test
npm run typecheck
npm run build
npm run preview
```

`npm test` runs Vitest once. `npm run test:watch` reruns tests on changes. The build writes the static site to `dist/`, which is also the Vercel output directory for the Vite preset.

From the same project directory, install Playwright’s browsers once, then run the desktop, mobile, and print checks.

```sh
npx playwright install chromium firefox webkit
npm run test:e2e
```

Use `npx.cmd` if PowerShell blocks the `npx` shim. Playwright starts Vite on port 4173 and saves snapshots, Chromium-generated PDFs, and failure traces under `test-results/`. The print-media assertions run in all three engines. Chromium generates the PDF files.

## Using the report

- **Dataset playground** accepts UTF-8 JSON. The root object needs a nonblank `company` string and a `filings` array. An optional `note` can describe the dataset. Use the bundled file for examples of supported filing forms and fields. Files are limited to 5 MiB and 10,000 rows. A local browser worker runs the same report pipeline and prepares the evidence index. Failed imports leave the active report in place. Empty, partial, and fully usable files have distinct states. Reset restores the original sample. Local files are held in memory for the session.
- **Data Lens** searches original rows by ID and form, including duplicate, superseded, unknown, and invalid records. Raw JSON preserves the selected row's source spelling. Normalized values and reconciliation decisions link to the evidence drawer. Extra fields remain visible as source text.
- **Business brief** uses the browser print dialog. Select “Save as PDF” there to export. The brief includes exact monetary amounts and source IDs with row pointers. For large datasets it shows the latest 12 financial-year entries, selected major events, and representative cautions and errors. The full financial history, timeline, and issues remain available in the report.

## Architecture

| Path | Responsibility |
| --- | --- |
| `filings.json` | Original bundled input, loaded as text so it uses the same entry point as any future local import. |
| `src/domain/report.ts` | Pure `processDataset(text, datasetId)` entry point. Keeps source text, validates the envelope, establishes row provenance, and assembles the report. |
| `src/domain/schema.ts`, `normalize.ts`, `types.ts` | Zod schemas, field-level normalization, and typed source, report, and audit structures. |
| `src/domain/reconcile.ts` | Duplicate and revision decisions, chronological timeline, financial coverage, and issue detection. |
| `src/domain/financials.ts` | Pure comparisons, calculated profit margin, exact monetary display, and deterministic narrative templates. |
| `src/app/`, `src/main.tsx`, `src/styles.css`, `src/product.css` | Responsive report, Recharts visualization, local import, Data Lens, shared evidence dialog, and print brief. |
| `tests/` | Domain and rendered-shell tests using the original demo and synthetic cases for policy boundaries. |
| `e2e/` | Playwright checks for financial charts, evidence, dataset import and reset, Data Lens, the 320px layout, and print. |

## Data handling

- **Source provenance.** The exact JSON text and an immutable parsed snapshot stay with the report. Each row has a dataset-scoped source reference and JSON pointer even when its ID repeats or is missing. Figures and story claims reference the source rows. Successful calculations also expose their operands.
- **Units and precision.** Rupees, lakhs, and crores normalize to integer paise using the declared unit and the exact original numeric token, including exponent notation. The supported result range is the JavaScript safe integer range in paise. Out-of-range values, unknown units, and amounts finer than one paise produce issues and unavailable metrics. Profit differences use exact integer arithmetic.
- **Dates and periods.** Calendar-validated ISO and day-first filed dates order the dated timeline. Declared consecutive FY labels drive financial observations. A row with an invalid date can still provide usable financial data. Same-day events share a date group without implying an order of occurrence.
- **Duplicates and revisions.** Same-ID copies require matching source fields and a common normalized filed date. The ISO copy is the display representative when available. A sole explicitly marked revision can replace complete older Accounts versions for the same year when its filed date is strictly later. Conflicting IDs, competing revisions, and unresolved candidates remain visible and withhold selection.
- **Missing and questionable amounts.** Missing years are represented as coverage gaps. YoY requires adjacent comparable years. Revenue growth uses a positive prior-year base, and profit comparison is an INR difference with any profit-to-loss or loss-to-profit transition. Revenue at or below 20% of both immediate positive neighbours triggers a caution. The reported value stays visible and comparisons that touch that year are withheld.
- **Loan dates.** A same-lender and same-amount repayment filed before a registration creates a caution linked to both records. A confirmed connection or loan status would require an explicit identifier and supporting evidence.
- **Invalid input.** Malformed JSON, repeated properties within a JSON object, invalid envelopes, and datasets beyond 5 MiB or 10,000 rows return errors. Valid envelopes can produce empty or partial reports. Invalid and unfamiliar records remain inspectable. Sparse FY spans use gap ranges.

The input has no filing coverage guarantees, event-effective dates, or verified legal status. The demo's note and the “Filed” and “Financial year” labels keep those distinctions visible. Compact screen amounts can round to three decimals and percentages to one. The exact-value table and evidence retain precise normalized amounts. [DATA_DECISIONS.md](DATA_DECISIONS.md) records the main policies and the affected sample rows.

The worker keeps parsing, reconciliation, and evidence indexing off the main thread. Receiving the result and rendering the report still cost time. In a three-run Windows Chrome benchmark at 4× CPU throttling, the median longest main-thread task for a 10,000-row, 4.82 MiB synthetic file dropped from 1,409 ms to 932 ms. The rendered journey and Data Lens were bounded to 24 events and 8 rows respectively.

## Static deployment

Import the repository root in Vercel. [vercel.json](vercel.json) sets the Vite preset, install command `npm ci`, build command `npm run build`, and output directory `dist`. The package engine limits the build to Node.js 22. The report runs at the site root and uses section links. It needs no environment variables, backend, or special routing.
