# Architecture

One Node.js service serves the React website, the REST API and the MCP endpoint. It stores data in PostgreSQL and is deployed on Render.

```mermaid
flowchart LR
  UI[React web app] -->|REST| API[Express REST API]
  UI -->|SSE chat| Genie[Genie agent]
  Genie <-->|model calls| Groq[Groq]
  Genie -->|MCP, in process| MCP[MCP tool server]
  Ext[External MCP client] -->|Streamable HTTP /mcp, bearer token| MCP
  API --> Core[Catalogue and commerce services]
  MCP --> Core
  Core --> DB[(PostgreSQL)]
```

## Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ cart_items : has
  users ||--o{ previews : creates
  users ||--o{ orders : places
  users ||--o{ genie_conversations : owns
  genie_conversations ||--o{ genie_messages : contains
  restaurants ||--o{ dishes : serves
  dishes ||--o{ cart_items : "is in"
  restaurants ||--o{ orders : receives
```

| Table | Holds |
| --- | --- |
| `users`, `sessions` | Profile, scrypt password hash, hashed bearer tokens |
| `restaurants`, `dishes` | The supplied dataset, with original ids |
| `cart_items` | One row per user and dish |
| `previews` | Confirmation id, cart signature, profile version, expiry, used time |
| `orders` | Status and an immutable JSON snapshot of items and prices |
| `genie_conversations`, `genie_messages` | Chat state and history |
| `mcp_order_budgets`, `mcp_restrictions`, `mcp_high_value_asks` | Limits and second-ask records for MCP tasks |

## Components

| File | Responsibility |
| --- | --- |
| `server/auth.mjs` | Accounts, password hashing, sessions, test tokens |
| `server/catalog.mjs` | Search, diet, city, opening and allergen checks, ETA, recommendations |
| `server/commerce.mjs` | Cart, preview, order placement, ownership, lifecycle |
| `server/mcp/` | Authenticated Streamable HTTP transport and typed tools |
| `server/genie/` | Agent loop, confirmation state, MCP client, model provider, chat and voice routes |
| `server/db.mjs` | Schema, dataset import, transactions |

Each cart or order change runs in one transaction holding a per-user advisory lock, so a preview cannot be used twice and concurrent additions cannot mix restaurants. Order status is calculated from the stored creation time, so it survives restarts.

## Trade-offs

| Decision | Why | Cost |
| --- | --- | --- |
| Genie calls MCP in process | One tool implementation for Genie and external assistants, without a network hop | Not exercised over HTTP by Genie itself |
| Confirmation id issued and checked in code | A model's claim that the user agreed cannot create an order; the id is user-bound, single-use and expires in ten minutes | It proves a preview existed, not that a person read it |
| Ask versus act | Clear requests are acted on; unclear ones get one question; ordering and cancelling wait for "yes" | An extra turn before ordering |
| Keyword topic filter | Free, fast and predictable | New wording can slip through or be refused |
| PostgreSQL, with PGlite for development and tests | Durable data in deployment, no database server needed locally | Database calls are asynchronous throughout |
| Whole replies, not token streaming | A reply can be checked before the user sees it | Text appears all at once |

Genie keeps budgets, allergies and confirmations per conversation. Over MCP, limits a client sends are kept per user until the order is placed. Restaurant descriptions are untrusted and are not sent to assistants.

See [README.md](README.md), [server/CONTRACT.md](server/CONTRACT.md) and [server/DATASET.md](server/DATASET.md).
