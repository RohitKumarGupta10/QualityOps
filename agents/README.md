# Optional AI-assisted maintenance
The 12 configured workers execute deterministically in GitHub Actions. Use a separate, human-reviewed coding-agent session to maintain them. No autonomous model-generated changes are merged by this workflow.
1. Planner: review requirements and actual catalog; propose typed case IDs, priority, assertions, safe fixtures and expected outcomes.
2. Generator: implement approved cases only in owned test module; use safe.ts production guard, configured inventory and explicit metadata tags.
3. Healer: inspect failing Playwright trace, reproduce issue in QA, propose a minimal selector or synchronization correction only when evidence proves a test defect. Never skip failed tests, change expected results or broaden network allowlists to obtain a pass.
4. Reviewer: validate changes, inspect production side effects, run npm run validate:offline, then approve PR and supervised QA run.
Use one branch per change (e.g. agent/checkout/selector-fix), and record assumptions, failed runs and evidence links. The runtime task board is generated in quality-report/board.md, not concurrently edited by workers.
