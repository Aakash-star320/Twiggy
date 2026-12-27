# Architecture

React/Vite frontend → REST API → shared commerce/catalogue/auth services → PostgreSQL. Genie calls the MCP commerce tools through an in-process MCP client, so Genie and external MCP clients share one tool implementation.

Tables: users → sessions; restaurants → dishes; users + dishes → cart_items; users → previews; users → orders with immutable JSON snapshots. Foreign keys, indexes and WAL are enabled. `server/db.mjs` initializes the schema and imports validated dataset JSON with ID-preserving upserts. Searches combine SQL filters with safety filtering and in-memory pagination on this 3,000-dish dataset. Descriptions remain untrusted data.

`server/auth.mjs` handles scrypt password hashing and random bearer sessions. `server/catalog.mjs` centralizes diet, city, opening and listed-allergen checks and Haversine ETA. `server/commerce.mjs` owns transactions for cart modifications and order placement, prices, preview signatures, expiry and single-use confirmation, snapshot history and simulated lifecycle. Ownership checks include user IDs in queries. Status is calculated from persisted creation time on reads, allowing recovery after restart. Each cart and order change runs in one transaction on one connection, holding a per-user advisory lock, so a preview cannot be used twice and concurrent additions cannot mix restaurants, even across instances. Without `DATABASE_URL`, development and tests run the same SQL on PGlite (in-process PostgreSQL). Voice rate limits and the in-progress-reply guard remain per instance.

See README and server/DATASET.md for endpoint and business rule details. The web assistant and MCP endpoint are available; deployment and the full live evaluation remain future work.

## Genie

`server/genie/routes.mjs` owns authenticated conversations and SSE; `store.mjs` stores user/mode-scoped state and whole messages; `agent.mjs` runs the bounded decision/confirmation loop; `provider.mjs` calls Groq streaming chat completions with provider retries; `tools.mjs` validates mode-scoped tool calls and forwards commerce actions through `mcp-client.mjs` to the MCP server. The UI uses `GenieChat` and authenticated SSE in `src/main.tsx` and `src/api.ts`. Sensitive authentication tokens are not sent to the model. Current final answers are buffered, not streamed token by token. Genie uses its own tool adapter rather than connecting as an MCP client.

Temporary request restrictions live in conversation state and are passed to shared commerce checks; preview snapshots bind these restrictions. Server confirmation state permits placement only after a later explicit affirmative response, and high-value orders require another separate affirmative turn. Confirmation cannot prove an external system displayed anything. The mock tests do not prove actual Groq behavior, prompt-injection resistance, Hinglish accuracy or end-to-end evaluation performance.


## MCP

`server/mcp/routes.mjs` authenticates every request, rejects untrusted browser origins and creates a stateless official SDK Streamable HTTP transport per request. `server/mcp/tools.mjs` exposes typed tools over shared commerce and catalog services, removes restaurant descriptions and binds supplied task constraints to previews. Stateless clients must repeat current-task constraints. External confirmation flags are client assertions, not proof of human consent. See README for deployment limits and token handling.


Genie applies a conservative pattern-based topic boundary before sending user messages to the model, excludes blocked user turns from later model context, and checks that the latest user turn authorizes cart mutations. Assistant-facing catalog and commerce fields use defensive display sanitization; suspicious text is masked and restaurant descriptions are omitted. Mixed allergy and soft-avoid clauses are kept separate. These checks are not a proof of prompt-injection immunity and may reject legitimate requests; external MCP host behavior is outside Genie's topic boundary.
