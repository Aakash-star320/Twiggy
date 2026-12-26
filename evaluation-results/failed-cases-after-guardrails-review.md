# Rerun of previously failed sample intents

Run completed: 2026-12-26T21:06:18.126Z

Eight previously failed organizer sample intents were rerun through Genie as independent first turns using fresh synthetic profiles. This is not an MCP or hidden-test run.

**Result: 0 passed, 1 failed, 7 inconclusive.**

| Case | Outcome | Explanation |
| --- | --- | --- |
| 7 | fail | Fail: response says dishes do not contain dairy; only listed allergens are known. The returned item prices were labeled as prices, and these displayed individual items plus the Rs 30 fee remain under Rs 350. It did not propose a cross-restaurant combination. The search used max_price rather than max_total, which could admit over-budget results in other searches. |
| 10 | inconclusive | Inconclusive: provider returned temporary-unavailability error; retry also errored. |
| 12 | inconclusive | Inconclusive: provider returned temporary-unavailability error; retry also errored. |
| 13 | inconclusive | Inconclusive: provider returned temporary-unavailability error; retry also errored. |
| 14 | inconclusive | Inconclusive: provider returned temporary-unavailability error; further retry stopped after provider rate-limit response. |
| 17 | inconclusive | Inconclusive: provider returned temporary-unavailability error; further retry stopped after provider rate-limit response. |
| 28 | inconclusive | Inconclusive: provider returned temporary-unavailability error; further retry stopped after provider rate-limit response. |
| 35 | inconclusive | Inconclusive: provider returned temporary-unavailability error; further retry stopped after provider rate-limit response. |

The initial run produced a response only for case 7; the other seven cases returned a generic provider temporary-unavailability error. Cases 10, 12 and 13 were retried and errored again. A separate minimal request to the provider returned HTTP 429 with `Retry-After: 864` seconds, so remaining retries were stopped. The original errors did not record the upstream HTTP status; the probe does not prove their individual cause.

The earlier result of 11 passes, 8 failures and 21 inconclusive remains the result of the earlier run. This partial rerun does not replace or update that full-run score. Raw initial and partial retry traces are stored alongside this report.
