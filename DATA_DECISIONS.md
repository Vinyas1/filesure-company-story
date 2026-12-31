# FileSure data decisions

The bundled file describes a fictional company. A source reference identifies the dataset and the original array row. The filing ID alone cannot distinguish duplicate or conflicting rows.

| Decision | Policy | Example from the bundled sample |
| --- | --- | --- |
| Original records | Preserve the input text and freeze the parsed source. Data Lens shows exact row text. Reject repeated JSON property names, including equivalent escaped spellings. | Both copies of S1081 remain visible at `/filings/6` and `/filings/7`. |
| Filing dates and financial years | Validate calendar dates in ISO or day-first format. Order events by the normalized filed date. Use the explicitly declared FY for financial analysis. | S1129 was filed on 12 Jan 2021 for FY 2019-20. S1130 and S1131 share a filed date. |
| Duplicate IDs | Count equivalent copies once. Conflicting copies block selections for their affected years. Keep the full ID conflict and the evidence specific to each year. | S1081 has equivalent filed dates written as `29/10/2019` and `2019-10-29`. |
| Revised Accounts | Prefer a sole explicit, complete revision whose valid filed date is later than every competing version. Retain superseded rows and withhold ambiguous selections. | S1171 supersedes S1166 for FY 2021-22. The selected revenue is ₹4,12,90,000 and profit is ₹29,80,000. |
| Money and comparisons | Convert declared units into safe integer paise using the original decimal token. Preserve zero and negative amounts. Unsupported units and fractional paise remain unavailable. Revenue growth requires a positive prior-year base. Profit change uses exact subtraction. | S1204 declares crores. S1129 reports a loss of ₹22,60,000. |
| Missing years | Represent gaps explicitly. Withhold year-over-year comparisons when the adjacent financial year is missing. | FY 2020-21 has no Accounts row. |
| Anomaly threshold | A positive revenue figure at or below 20% of both immediate positive neighbours receives a caution. Retain the reported value and withhold year-over-year comparisons involving the flagged year. | S1239 reports FY 2023-24 revenue of ₹8,91,000, using its declared lakh unit. Its cause is unknown. |
| Possible loan date conflict | Flag an earlier repayment date for the same reported lender and amount. An explicit identifier would be needed to establish a link or loan status. | The date on S1190 precedes the date on S1102. |

Files must fit the UTF-8 JSON, 5 MiB, and 10,000-row limits. Invalid or unfamiliar rows remain inspectable when the envelope is usable. The dataset cannot establish statutory compliance, event-effective dates, causation, or filing completeness.
