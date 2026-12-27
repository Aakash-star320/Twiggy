# Architecture

One Node.js service serves the React website, the REST API and the MCP endpoint. It stores data in PostgreSQL and is deployed on Render.

```mermaid
flowchart TB
  subgraph Clients
    UI["React web app<br/>discover, chat, live cart, orders, profile, voice"]
    Ext["External AI assistant or MCP client"]
  end

  subgraph Server["One Node.js service (Express)"]
    Static["Website files"]
    Auth["Sign-up, login, bearer tokens, test tokens"]
    REST["REST API<br/>catalogue, profile, cart, orders"]
    Voice["Voice routes<br/>rate limited"]

    subgraph Genie["Genie agent"]
      Chat["Chat routes (SSE)"]
      Scope["Topic filter"]
      Loop["Agent loop and ask-or-act rules"]
      Confirm["Yes checks and per-chat limits"]
      Client["MCP client"]
    end

    subgraph MCP["MCP server"]
      Transport["/mcp Streamable HTTP<br/>token and origin checks"]
      Tools["12 typed tools"]
      Limits["Per-user budget and restriction memory<br/>second ask above Rs 2,000"]
      Sanitise["Removes descriptions and injected text"]
    end

    subgraph Core["Shared services"]
      Catalog["Catalogue<br/>search, diet, allergen, city, ETA, recommendations"]
      Commerce["Commerce<br/>cart, preview, confirmation id, order"]
      Status["Order status simulator"]
    end
  end

  DB[("PostgreSQL")]
  Data["Dataset: 120 restaurants, 3,000 dishes"]
  LLM["Groq LLM"]
  Speech["Groq Whisper and Orpheus"]

  UI --> Static
  UI --> Auth
  UI --> REST
  UI --> Chat
  UI --> Voice
  Voice --> Speech
  Chat --> Scope --> Loop
  Loop <--> LLM
  Loop --> Confirm --> Client
  Client -->|in process| Tools
  Ext -->|bearer token| Transport --> Tools
  Tools --- Limits
  Tools --- Sanitise
  REST --> Catalog
  REST --> Commerce
  Tools --> Catalog
  Tools --> Commerce
  Commerce --> Status
  Auth --> DB
  Catalog --> DB
  Commerce --> DB
  Chat --> DB
  Data -->|loaded at startup| DB
```

## How an order flows

```mermaid
sequenceDiagram
  actor U as User
  participant A as Genie or AI assistant
  participant M as MCP tools
  participant C as Commerce
  participant D as PostgreSQL
  U->>A: "Spicy veg under 300, no peanuts"
  A->>M: search_dishes
  M->>C: filter by diet, allergen, budget, city
  A-->>U: options
  U->>A: "Add the first one"
  A->>M: add_to_cart
  M->>C: safety checks
  A->>M: preview_order
  C->>D: save preview, expires in 10 minutes
  C-->>A: cart, total, confirmation id
  A-->>U: preview, "Place it?"
  U->>A: "yes"
  A->>M: place_order(confirmation id)
  C->>D: lock user, re-check, use id once, create order
  A-->>U: order placed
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
