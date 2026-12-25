# Architecture

React/Vite frontend → REST API → shared synchronous commerce/catalogue/auth services → SQLite. Genie and MCP can later call the same services after authenticating the user; neither exists now.

Tables: users → sessions; restaurants → dishes; users + dishes → cart_items; users → previews; users → orders with immutable JSON snapshots. Foreign keys, indexes and WAL are enabled. `server/db.mjs` initializes the schema and imports validated dataset JSON with ID-preserving upserts. Searches combine SQL filters with safety filtering and in-memory pagination on this 3,000-dish dataset. Descriptions remain untrusted data.

`server/auth.mjs` handles scrypt password hashing and random bearer sessions. `server/catalog.mjs` centralizes diet, city, opening and listed-allergen checks and Haversine ETA. `server/commerce.mjs` owns transactions for cart modifications and order placement, prices, preview signatures, expiry and single-use confirmation, snapshot history and simulated lifecycle. Ownership checks include user IDs in queries. Status is calculated from persisted creation time on reads, allowing recovery after restart. SQLite serializes writers; this is suitable for a simple single-node app, not a claim of distributed scale. Runtime deployment must use persistent SQLite storage; concurrent multi-instance deployment needs a different persistence approach.

See README and server/DATASET.md for endpoint and business rule details. The UI remains under visual development and the AI assistant and MCP integration are future work.
