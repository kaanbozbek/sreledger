# Three-minute walkthrough

Before presenting, run `python scripts/lab.py up` and give the automatic baseline experiments about three minutes. Let the two-minute traffic window settle and confirm payment has a measurable, passing SLO. Run this walkthrough on the local Compose stack.

| Time | Action | Evidence to show |
|---|---|---|
| 0:00–0:25 | Enter Backstage as Guest, open Reliability Engineering, then select payment-service | Show the calculated score, evidence sources, category weights, service dependency and recent history |
| 0:25–0:40 | Open Chaos Lab, select payment-service and run HTTP 500 for 30 seconds | Observe its baseline first. The coordinator generates real failing requests during injection |
| 0:40–1:05 | Open Grafana's Platform Reliability Overview. Reassess after the error fraction starts rising | The availability graph falls. The error-budget fraction can exceed 100% |
| 1:05–1:35 | Return to the payment details and inspect the SLO attainment check | The engine records FAIL with the measured SLI and target. The score and Gold gate change |
| 1:35–2:25 | Inspect Chaos Lab history, the native Tech Insights scorecard and catalog relations | The HTTP 500 trial records baseline, fault and restored success. Its own PASS means the expected errors and cleanup were observed |
| 2:25–3:00 | Reassess when the two-minute error window has drained. Open payment history | Compare the recorded low point with the recovered score and availability |

A scheduled refresh can extend the final step by one collection cycle. Keep the page open until the evidence timestamp advances. For an automated demonstration, `python tests/feedback.py` waits for each condition and checks the persisted regression. [Portal](http://localhost:17007/reliability) · [Grafana overview](http://localhost:13001/d/bank-platform)
