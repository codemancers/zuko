---
name: define-metric
description: Use when someone wants a new chart on the sales reports page, wants an existing metric changed, or asks what the report measures (for example "add a metric for prospects by sector", "break engaged vs closed down by campaign", "stop counting the Apollo import", "what does prospects per campaign actually count").
---

# Define a sales metric

A sales metric is a `sales_metric` record. Its `definition` is the whole metric as JSON: which object it counts, which records are in scope, how the bars are cut. The reports page reads those records, so a metric saved here appears on the page the next time someone opens it, and nothing is deployed.

Write one with `save_sales_metric`, never `create_record`. The same name replaces, so saving "Prospects by sector" twice edits the one metric.

## Before saving

1. `describe_object_type` on the object it reads. Every field in `needs`, `scope`, `dimension`, `series` and `period` must be a real field of that object, or the chart is blocked and nobody sees it.
2. Field names are not the labels people say. `domain` is labelled Sector; ask for the label and look it up rather than guessing a name.
3. When the scope names a value -- a status, a source, a type -- run `count_by_field` on that field and copy the value exactly as it comes back. Values are typed by people: "Apollo" and "Apollo saved data import" are different sources with different counts, and excluding the wrong one leaves the import in the chart.
4. Settle the scope in words before writing it. "Campaigns that ran" excludes drafts, scheduled and cancelled. "Prospects added individually" excludes the bulk Apollo import. "Prospects we're working" means someone has a task on them. If the person has not said which records they mean, ask once.

## The definition

- `object` — prospect, campaign, task, lead, deal, contact, company.
- `needs` — the fields the number cannot be computed without, including the one the dimension or period reads. Coverage is measured on the weakest of them, so name only the real inputs.
- `scope` — conditions: `present`, `absent`, `in` with `values`, `not` with `value`. Add `as` when the field path would mean nothing to a reader, such as `reverse:task_prospect`.
- `scopeLabel` — the population in plain words: "campaigns that ran". It is printed above the chart.
- `dimension` — what one bar is: `{ kind: 'month', field }` or `{ kind: 'value', field }`.
- `series` — splits each bar, drawn stacked.
- `period` — the date a record counts under, so the month filter can narrow this metric. Give it unless the metric is already cut by month.
- `measure` — what one unit is: Prospects, Campaigns, Activities.
- `horizontal` — true when the labels are long, like campaign or sector names.
- `always` — a caveat printed whatever the coverage, such as free-text values not grouping.

## Rules

- Name it the way the team says it: "Prospects created per month", not a sentence with the scope in brackets. The scope is `scopeLabel`, printed under the title.

- A breakdown the person asks for is the metric's own shape, not something they re-ask for later: "engaged vs closed by campaign" means `dimension` is the campaign and `series` is the status.
- Never invent a field, a status value or a source name. Read them from `describe_object_type`, or from `count_by_field` when you need the values that exist.
- Report the metric back in the person's own words after saving — the population and what one bar is — so a wrong scope is caught now rather than at standup.
- Changing a metric changes what the whole team reads tomorrow. Confirm before editing one you were not asked to touch.
