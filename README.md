# QualityOps | Quick Heal website QA automation

A GitHub-hosted Playwright test runner, original dashboard, 12 coordinated workers, two-run flaky detection, Google Sheets history and Activepieces email alerts. No Docker, local installation or Jira required.

## 1. Upload to GitHub

1. Extract the ZIP.
2. Open https://github.com/RohitKumarGupta10/QUALITYOPS (or your own repository). Use **Add file > Upload files** and upload the contents of the ZIP, not a containing folder. The files `package.json`, `package-lock.json`, `playwright.config.ts`, `tests/`, `scripts/`, `dashboard/`, `config/`, and `.github/workflows/` must be at repository root. If the web uploader omits dot folders, create each of the three workflow files under `.github/workflows/` using **Add file > Create new file** and paste their contents.
3. Commit to the default branch `main`. Actions must be enabled, with GitHub-hosted runner access. The initial push triggers a production smoke run automatically. Do not retain an older CI or monitor workflow alongside this one.
4. Under **Settings > Pages**, choose **GitHub Actions** as source. Check company permission before publicly publishing any QA data.
5. Under **Settings > Secrets and variables > Actions > Variables**, create `DEPLOY_PAGES` = `true`. Without this variable, the workflow still produces a downloadable `quality-dashboard` artifact but does not attempt Pages deployment. 
6. Run **Actions > QualityOps | Playwright regression > Run workflow**. Choose Production, all, full, all, all, and wait for the run to complete. For GitHub Pages, open the actual URL shown by the Pages deployment job or Settings > Pages. The ordinary default URL is https://rohitkumargupta10.github.io/QUALITYOPS/. If an inherited custom domain redirects this URL, resolve the user-site Pages domain configuration or use the downloadable dashboard. Do not change another site's custom domain without approval.

## 2. Google Sheets (recommended: use your existing Activepieces)

Create a blank Google spreadsheet called **QualityOps Results**. Create seven tabs, exactly named `Runs`, `TestCases`, `Workers`, `Defects`, `Monitor`, `Compatibility`, `CompatibilityRuns`. Row 1 for each tab is supplied in `google-sheets/headers.json`.

Choose ONE of the following export methods. Do not give Sheets access to the email webhook.

### Option A: Activepieces, no Google Cloud key needed

1. Create a separate Activepieces flow **QualityOps Google Sheets**. Trigger: Webhook > Catch Webhook. Copy its webhook URL.
2. Add a **Loop on Items** for each array in the trigger body `rows.Runs`, `rows.TestCases`, `rows.Workers`, `rows.Defects`, `rows.Monitor`, `rows.Compatibility`, `rows.CompatibilityRuns` (arrays absent from an event should use an empty array; use a conditional branch or default value). In each loop use Google Sheets > Add Row, select the corresponding spreadsheet tab, and map the array items to columns in the exact order in headers.json. See also `google-sheets/sample-payload.json`. An array element is one row; index 0 is record_id. Connect Google via the Activepieces connection UI.
3. For duplicate prevention, use Google Sheets Find Row on record_id before adding; only insert if absent. Publish the flow. A successful webhook HTTP response means accepted, not necessarily that the asynchronous flow finished; inspect Activepieces run history.
4. In your GitHub repository, Settings > Secrets and variables > Actions > Secrets > New repository secret: `SHEETS_WEBHOOK_URL` = URL of this new flow. 
5. Manually run a small test (Production / foundation / smoke / all / all). Check the four regression report tabs. Monitor and compatibility tabs are populated by their separate workflows.

### Option B: direct Sheets API (no extra Activepieces flow)

If your organization permits a service account JSON key, create/choose a Google Cloud project, enable the Google Sheets API, create a dedicated service account and JSON key, then share only your spreadsheet with the service account's client_email as Editor. No broad Google Cloud project roles are required. Do not commit a private key.
* GitHub repository variable `GOOGLE_SHEET_ID`: value between /d/ and /edit in the spreadsheet URL.
* GitHub repository secret `GOOGLE_SERVICE_ACCOUNT_JSON`: entire JSON key file text.
* Leave `SHEETS_WEBHOOK_URL` unset. If both are set, the webhook method wins.
The direct method creates missing tabs/headers, appends RAW values and checks record_id before appending (best-effort retry deduplication; not a transactional database). If an existing tab contains an incompatible header, use a fresh spreadsheet. A 5-minute monitor may generate up to 288 summary rows/day; archive periodically or set `SHEETS_MONITOR_ENABLED=false` to disable only monitor exports. A report export requires a run to exist. Google APIs and Activepieces quotas/limits apply.

## 3. Email integration

Keep your existing Activepieces email flow (Webhook > Send Email). Set repository secret `ACTIVEPIECES_WEBHOOK_URL` to the original email webhook URL. Map Subject to trigger `subject`, HTML email body to `bodyHtml` (plain body fallback: `body`). Keep your existing authorized recipients. A distinct Sheets webhook is optional, but never point both at the same flow. Scheduled regression emails are sent regardless of test outcome. Push/manual regression emails are sent for FAILED, FLAKY and ERROR; INCOMPLETE is visible in report/board, not sent on non-scheduled runs. Monitor alerts go out only for a new confirmed outage, not every probe; default threshold is two consecutive failures. A successful recovery re-arms future alerts. GitHub cache stores incident state; cache eviction, missing storage, or failed delivery can cause repeat notifications. No email sends until you configure the secret and publish the email flow.

## 4. Running tests

Actions > QualityOps | Playwright regression > Run workflow.
* Environment: Production or QA OCI. QA host inventory is provisional and must be checked with your team; update config/environments.json. QA never falls back to the production base.
* Website: all or a site slug.
* Scope: full or smoke (health, product, checkout, renewal, enterprise, crm).
* Priority: all, P1, P2, P3, P4 (the inventory may have no cases for some filters).
* Modules: all or comma-separated IDs: health,product,checkout,renewal,payment,enterprise,crm,ui,performance,security,seo. Payment is QA-only. Select full for audit modules.
The dashboard Test Runner helps select cases, previews selected count and copies settings. Its Run button opens the authenticated GitHub workflow page; paste/select the settings and click Run workflow there. No PAT or credentials in GitHub Pages; static Pages cannot execute tests/server jobs directly. Dashboard polls the latest published result every 30 seconds, not live in-progress logs. GitHub Actions displays running jobs. Every selected browser test runs twice with no retries; evidence has separate Build 1 and Build 2 HTML reports. The github-pages dashboard is latest snapshot (manual runs can replace full regression), whereas Sheets preserves history. Download evidence artifacts from the Actions run. Unzip HTML reports and open index.html.

## 5. Schedule (IST)

| Trigger | Execution | Email |
|---|---|---|
| 10:00 AM daily | Full production regression, all seven sites | Always |
| 2:00 PM daily | Full production regression, all seven sites | Always |
| Push to main | Production smoke | Failed / flaky / error only |
| Manual | User-selected pack | Failed / flaky / error only |
| 6:00 PM daily | Cross-platform homepage and responsive compatibility | Failed / flaky / error only |
| Every five minutes | Lightweight live HTTP/TLS probes | New confirmed outage only |

GitHub Actions schedules have a five-minute minimum and may start late or drop queued jobs. This is not guaranteed one-minute uptime monitoring. No server or Docker is required. Set variable `MONITOR_ENABLED=false` to stop scheduled probe execution; `MONITOR_FAILURE_THRESHOLD` sets confirmation threshold (default 2). A 5-minute monitor plus double regression across 7 sites consumes Actions minutes and storage; review account limits. Scheduled runs need default branch workflow, enabled Actions and access to GitHub-hosted runners. Queued regression runs share one concurrency group; a newer pending run may replace an older pending run.

## 6. Coverage and outputs

148 enumerated browser cases, including 1 QA-only payment visibility case; 147 production-eligible cases. 30 inventory pages across Quick Heal India, Global, US, Seqrite, Guardian, Foundation and Academy; 16 lightweight monitor URLs. Your full run may have blocked or skipped cases; these are explicitly not successes. Selector/browser behavior is not verified live. 
12 workers: Website Health, Product, Checkout, Renewal, Payment, Enterprise, Forms & CRM, UI & Responsive, Performance, Security & Consent, SEO & Accessibility, Defect Intelligence. These are deterministic CI workers; the final worker consolidates outcomes, not a browser test. No autonomous code-editing agents or automatic PR merging. Optional `GROQ_API_KEY` secret (and `GROQ_MODEL` variable) enables AI-assisted summary of sanitized test metadata; no model or external AI is needed otherwise. Review agents/ for optional human-approved coding-agent roles. Do not send company data to an AI provider without approval.

Results: PASSED (both passes), FLAKY (one pass one failure), BROKEN (true failure or missing result), BLOCKED (known regional redirect), SKIPPED (precondition unmet), NOT_SELECTED (worker not requested). Quality gate fails on broken or infrastructure failure, with explicit warnings for incomplete/flaky coverage. A green workflow with warnings is NOT a fully verified regression. Dashboard and evidence are created before gate, even if tests fail. Reporting and integration failures remain separate and visible.

Production guard blocks browser POST/PUT/PATCH/DELETE except the explicitly allowlisted same-origin guest cart-add endpoint; prevents known order/payment/submit endpoints and WebSockets, and blocks service workers. Checkout only adds to an isolated guest cart and verifies checkout UI; never enters customer/payment data or clicks place-order/pay. Forms use read-only checks with no lead submission. QA payment coverage is UI visibility only, not an actual payment. Renewal tests inspect controls, not real license keys or transactions. No Salesforce backend verification, payment gateway settlement testing, load testing, intrusive vulnerability testing, complete accessibility audit, or Lighthouse score. Production network guards cannot guarantee safety against unknown side-effecting GET endpoints; review and approve test routes before enabling live runs. Raw screenshots/traces are restricted to Actions artifacts in accordance with repo access; public Pages publishes sanitized outcome summaries (still company test metadata, obtain approval). 

Edit `config/sites.json` to extend URL inventory and `config/environments.json` for staging hosts. Test selectors are in `tests/`. A new inventory entry may generate additional checks; check actual catalog and approvals. Do not weaken failing assertions or mark checkout failures skipped to force green. Test cases and actual results are separate. Refer to VALIDATION.md for what was validated before packaging.

## 7. macOS, Windows and Linux compatibility (new)

Upload the entire updated package to the repository root, replacing the previous versions of the files. Ensure `.github/workflows/compatibility.yml` is present. Keep the existing secrets, variables and Pages settings. No Docker or local Mac is necessary.

Open Actions > **QualityOps | Cross-platform compatibility** > Run workflow. Choose OS (`macos`, `windows`, `linux`, or `all`), browser (`chromium`, `firefox`, `webkit`, or `all`), then website. To try a small first run, use macos / webkit / seqrite. The scheduled run selects all nine OS/browser combinations at 6:00 PM IST. Each combination runs 14 existing read-only homepage and 390px viewport tests (two per site) twice, i.e., 252 planned browser executions with all sites and all combinations. This is separate from the existing full regression, which still uses Ubuntu + Chromium, and the five-minute monitoring job.

GitHub-hosted runner labels: ubuntu-24.04, windows-latest, macos-latest. Browser engines: Playwright Chromium, Firefox, WebKit. WebKit is not branded Safari; Chromium is not the installed Google Chrome or Edge channel. A 390px viewport is not an actual iPhone or Android device. The project has not performed real Mac/Windows/browser execution during packaging. Review runner capacity, account limits and charges (especially macOS) before enabling repeated runs. Set repository variable `COMPATIBILITY_ENABLED=false` to disable scheduled compatibility runs while keeping manual runs enabled.

**Reports:** Download the `compatibility-report` artifact and open index.html locally without software installation. The standalone report includes filters for OS, browser, website, desktop/narrow viewport, and result, plus filtered CSV export. Per-platform/browser Playwright reports and traces are separate evidence artifacts. The main GitHub Pages dashboard includes a Compatibility navigation link; the separate report is NOT automatically published to Pages, ensuring the regression dashboard is not overwritten or raced by compatibility runs.

**Google Sheets:** Create `Compatibility` for case-level results and `CompatibilityRuns` for matrix summaries, using updated headers.json. If using Activepieces, add two loops mapping rows.Compatibility and rows.CompatibilityRuns to the corresponding tabs, skip missing arrays, and use record_id to deduplicate. Existing five regression/monitor tabs and headers remain unchanged. Direct service account integration creates the two tabs when the first compatibility result is exported. Compatibility uses the existing email webhook payload and sends failure/flaky/error alerts only. No new secret required.

**Safety:** Compatibility checks are production read-only and do not run cart, payment, renewal submissions or lead creation. Results marked blocked/skipped are unverified coverage. Missing matrix results are infrastructure errors, not passes.
