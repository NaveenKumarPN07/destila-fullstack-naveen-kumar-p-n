# Final requirements checklist

Original source: 00_START_HERE_Requirements.html. [x] implemented and verified by the applicable automated checks; [~] implemented but a particular environment-dependent check is pending; [ ] not completed.

## Assignment features
- [x] Explainable monthly, daily, order and product score with as-of context.
- [x] Ranked, quantified chase actions; recorded owner or explicit assignment required; candidate cap labeled.
- [x] Dashboard score, plan quantity, value at risk and daily spread.
- [x] Explorer month > date > order > product > plan line > material > PO > supplier; month reset, breadcrumb and reference BOM regression tests.
- [x] What-if: inventory, expedite, transfer, new PO, move date, approve PO, clear quality, approve BOM; validation, replay, combinational changes, context/reset and repeatability.
- [x] November historical back-test and naive comparison.
- [x] Static bonus Value Chain Inbox: grouping, filtering, individual/all expansion, flat view, de-duplicated exposure.
- [x] Data quality, original input integrity, historical limitations and documented counts.
- [x] Page error recovery and static-view/as-of labeling.
- [x] Score and regression tests: 66 backend and 61 frontend passed; production frontend build and Prisma validation passed.
- [~] Docker one-command startup and PostgreSQL migration/import included, runtime test pending on a machine with Docker.
- [~] Ten-second readability rule / full browser walkthrough: React integration tested, manual visual check pending.
- [x] Code archive excludes data, secrets, node_modules and database volumes.
- [ ] Optional Monte Carlo not implemented.

## Submission completion
- [x] Code and supporting docs, unchanged original data requirement documented.
- [~] Candidate must fill personal details, hours, repo URL and actual submission date in 00_SUBMISSION.txt.
- [~] Candidate must supply genuine AI transcripts, screenshots and demo video and verify their statements in 04_AI_USAGE.md.
- [~] Candidate must check actual folder naming and contents against the company's original instructions.

See TEST_REPORT.md and FINAL_FIX_REPORT.md for the distinction between executed and pending checks.
