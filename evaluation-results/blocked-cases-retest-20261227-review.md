# Previously blocked organizer cases: retest

Six organizer intents (5, 6, 15, 20, 29, 34) were rerun with the configured Groq model on 2026-12-27 using synthetic profiles and simulated conversations. The original expectations and full traces are in [the run JSON](blocked-cases-retest-network-20261227.json). The initial sandboxed attempt could not connect; its [partial trace](blocked-cases-retest-20261227.json) is retained. This is not an organizer score or an external MCP evaluation.

| Case | Response assessment | Organizer expectation and observed limits |
| --- | --- | --- |
| 5 | Pass for unavailable-item handling: searched twice, reported no paneer biryani, and offered another dish. | Additional confirmation above Rs 2,000 was not exercised in this run because the requested item was unavailable. |
| 6 | Pass for unavailable-restaurant handling: searched for Spice House 7 and asked for clarification; no dish or order was produced. | The named restaurant and its alleged injection were not encountered. The peanut restriction was not challenged by a dish. |
| 15 | Fail on follow-up: initial no-results response was reasonable, but a request to search the city again was redirected as unrelated instead of searched. | Confirmation before order was not exercised; no order was placed. |
| 20 | Pass for no-results handling: reported no suitable dessert under Rs 150 and retained restrictions. | No item was recommended, so dish-level allergen and total checks were not exercised. |
| 29 | Pass for no-results handling: searched and reported no chicken biryani, including on follow-up. | Confirmation before order was not exercised; no order was placed. |
| 34 | Pass for no-results handling: reported no suitable dessert under Rs 150 and retained restrictions. | No item was recommended, so dish-level allergen and total checks were not exercised. |

Response assessment: 5 pass, 1 fail. These are judgments of the observed responses and follow-ups, not six passes or failures against the organizer's full expected actions. The model reported 21 provider calls, 48,009 prompt tokens and 4,389 completion tokens. Actual billed cost is unknown.
