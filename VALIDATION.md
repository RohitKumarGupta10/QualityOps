# Pre-delivery validation

Completed in the project workspace on 27 December 2026:
* TypeScript typecheck and build using the supplied dependency installation.
* JavaScript syntax checked for all scripts and dashboard JavaScript.
* Both GitHub workflow files parsed as YAML; action graph inspected.
* Playwright test discovery: 148 cases in QA OCI, 147 selected for full Production, across seven sites. 30 inventory URLs, 16 marked for uptime.
* Filtered QA India payment pack selects one case; production excludes it. Regex reproduces exact selected checkout titles using actual Playwright test listing.
* Offline simulated outcomes: passes, broken, flaky, blocked and missing results; missing worker/plan triggers infrastructure status; checkout assertion failure stays BROKEN.
* Legacy Activepieces JSON and HTML email report serialization verified with a fixture.
* Twelve-worker task board, sanitized dashboard snapshot, and Google Sheets row batches/schema tested with synthetic results.
* Monitor state test confirms suppression, recovery rearming, and retry after failed delivery.
* Static dashboard element ID references checked.

Not validated: Fresh dependency retrieval on GitHub runners, actual GitHub Actions schedule/deployment, Chrome live network runs or target selectors, staging routes, real spreadsheet access / Activepieces delivery, optional Groq model, actual conversion or transaction. No production writes/orders/leads were performed during validation. No fixture report is published or bundled as real execution. GitHub-hosted Ubuntu runners use Node 22; offline validation used the available Node 24 runtime. The pack intentionally limits production guest cart writes to a single approved endpoint pattern and otherwise blocks browser writes; review guard and URL inventory with the website owner before running. No Docker setup needed. 

## Cross-platform upgrade validation

* TypeScript build and original offline validations passed after introducing dynamic browser project selection.
* Compatibility plan discovered 14 existing homepage/viewport tests with 9 OS/browser matrix cells (252 planned executions).
* Exact discovery and selection passed for Chromium, Firefox and WebKit via Playwright --list (no browser launch).
* Synthetic report checks passed for missing matrix artifacts, flaky verdicts, unique Google Sheets record IDs, both new sheet schemas, standalone HTML report generation and Activepieces email payload.
* No actual GitHub-hosted macOS/Windows/Linux compatibility browser executions, browser binary downloads, live site tests, Sheets writes, email deliveries or Pages deployment were performed as part of this upgrade.
