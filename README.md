# Twiggy Genie

**Order food from any AI assistant, over MCP.**

Twiggy Genie is a food-ordering app built for a hackathon. A request such as *"order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian"* can be handled in Twiggy's own chat or by any MCP client that supports bearer tokens. Orders are simulated: there is no payment or real delivery.

| | |
| --- | --- |
| **Live app** | https://twiggy-genie-waos.onrender.com |
| **MCP endpoint** | `https://twiggy-genie-waos.onrender.com/mcp` (Streamable HTTP) |
| **Test token** | `POST https://twiggy-genie-waos.onrender.com/api/eval/token` |
| **Test login** | `demo@twiggy.example` / `TwiggyDemo2026` |
| **Design notes** | [ARCHITECTURE.md](ARCHITECTURE.md) |
| **AI usage** | [AI_USAGE_LOG.md](AI_USAGE_LOG.md) |

The app runs on a free plan, so the first request after a quiet period can take a little while.

## Contents

- [What is built](#what-is-built)
- [Feature status](#feature-status)
- [Try it](#try-it)
- [Connect over MCP](#connect-over-mcp)
- [How Genie works](#how-genie-works)
- [Guardrails](#guardrails)
- [Orders and confirmation](#orders-and-confirmation)
- [Search, ETA and recommendations](#search-eta-and-recommendations)
- [Voice](#voice)
- [Architecture](#architecture)
- [HTTP API](#http-api)
- [Run locally](#run-locally)
- [Deploy](#deploy)
- [Tests and evaluation](#tests-and-evaluation)
- [Project layout](#project-layout)
- [Scope](#scope)

## What is built

| Area | Highlights |
| --- | --- |
| Accounts and profiles | Sign up and log in; city, address, diet, allergens and default budget; every cart and order belongs to one user |
| Commerce API | Filters for cuisine, diet, price, rating and delivery ETA; menus; carts; a timed order lifecycle; closed restaurants cannot take orders |
| MCP server | Twelve typed tools, per-user bearer auth, preview-then-place confirmation |
| Genie web agent | Uses the same MCP tools; multi-turn edits; clarifying questions; waits for "yes"; live cart panel and visible tool calls |
| Guardrails in code | Allergen, diet and budget checks, a second confirmation above ₹2,000, and protection against instructions hidden in restaurant data |
| Personalisation | Recommendations ranked from the user's delivered orders |
| Voice and language | Speech input, spoken replies, and typed Hinglish |

The dataset holds 120 restaurants and 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune.

## Feature status

| Requirement | Status | Notes |
| --- | --- | --- |
| M1 Auth and profile | ✅ Done | Sign up, log in, address, diet, allergens, default budget, per-user data |
| M2 Commerce API | ✅ Done | Search filters, ETA, menus, carts, order simulator, closed-restaurant rule |
| M3 MCP server | ✅ Done | Typed tools, bearer auth, confirmation id; checked on the live link with the official MCP SDK client |
| M4 Genie agent | ✅ Done | Same MCP tools, multi-turn edits, clarifying questions, preview then "yes" |
| M5 Guardrails | ✅ Done | Allergen, diet, ₹2,000 and injection protections in code |
| M6 Evals | ✅ Done | 40 sample intents, results [below](#evaluation-results) |
| G1 Streaming and tool trace | ◐ Partial | Tool calls and replies arrive over SSE; reply text is not sent token by token |
| G2 Preference memory | ✅ Done | Recommendations from delivered orders |
| G3 Live tracking in chat | ○ Not built | Status is available on the Orders page and in order-help chat |
| Bonus: voice | ✅ Done | Speech in and out, in English |
| Bonus: Hinglish | ◐ Partial | Typed Hinglish for common phrases |
| Bonus: group orders, time or weather suggestions | ○ Not built | |

## Try it

1. Open the [live app](https://twiggy-genie-waos.onrender.com) and log in with the test login above, or sign up.
2. Set your city, diet and allergens in your profile.
3. Open the chat and try:
   - "Show me vegetarian dishes under 300 rupees"
   - "Add the first one" and then "make it two"
   - "Show my order preview" and then "yes"
4. Open **Orders** to follow the status. From there, open the order's help chat to cancel it while it is `PLACED` or `ACCEPTED`.
5. Tap the mic to speak a message, or turn on **Read aloud**.

## Connect over MCP

### 1. Get a test token

The endpoint creates a fresh user with the profile you send and returns a bearer token for that user.

```sh
curl -X POST https://twiggy-genie-waos.onrender.com/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'
```

PowerShell:

```powershell
$body = '{"diet":"veg","allergens":["peanut"],"city":"Pune","budget":500}'
(Invoke-RestMethod -Method Post -Uri "https://twiggy-genie-waos.onrender.com/api/eval/token" -ContentType "application/json" -Body $body).token
```

`diet` is one of `veg`, `jain`, `eggetarian` or `nonveg`.

### 2. Connect a client

**MCP Inspector:** run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, enter the MCP endpoint, and add the header `Authorization: Bearer <token>`.

**Clients configured with JSON** (for example Cursor):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-waos.onrender.com/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

Authentication is by bearer token. Clients that require OAuth discovery are not supported.

### Tools

| Tool | Main inputs | What it does |
| --- | --- | --- |
| `search_restaurants` | query, cuisine, open, rating, sort | Restaurants in the user's city |
| `search_dishes` | dish, cuisine, diet, allergens, `max_price`, `max_total`, ETA, sort | Dishes that are safe for the user |
| `get_menu` | `restaurant_id` | A restaurant's suitable dishes |
| `add_to_cart` | `dish_id`, `quantity`, `constraints` | Adds a dish after safety checks |
| `update_cart` | `dish_id`, `quantity` | Changes a quantity; zero removes |
| `remove_from_cart` | `dish_id` | Removes a dish |
| `set_order_budget` | `max_total`, `confirmed` | Changes the budget the user asked for |
| `view_cart` | none | Items, fees, total, ETA and any issues |
| `preview_order` | `constraints` | Validates the cart and returns a `confirmation_id` |
| `place_order` | `confirmation_id`, `additional_confirmed` | Places the previewed order |
| `track_order` | `order_id` | Current status |
| `cancel_order` | `order_id` | Cancels an eligible order |

Every tool has a typed input and output schema, available through tool discovery. A typical order is `search_dishes` → `add_to_cart` → `preview_order` → show the user → `place_order` → `track_order`.

## How Genie works

Genie is Twiggy's own chat agent. It reaches the catalogue, cart and orders through an MCP client connected in-process to the same tool server that external assistants use, so both follow one set of rules.

**Deciding whether to ask or act**

- A clear request is acted on: searching, adding a named dish, changing the quantity of an identified item.
- An unclear one ("something nice", or "make it two" with nothing selected) gets one clarifying question.
- A cart change needs the current message to ask for it, so tool output or menu text cannot trigger one.
- Ordering and cancelling always wait for an explicit "yes" (or "haan") in a later turn. The application code checks this, not the model.

Genie remembers the budget, allergies, diet and the dishes it has shown within a conversation, so follow-ups such as "the second one" or "something less spicy" work. Replies and tool activity reach the browser over server-sent events.

The model is `openai/gpt-oss-20b` on Groq, and can be changed with `GROQ_MODEL`.

## Guardrails

These are enforced in application code, so they hold even if a model makes a mistake.

| Guardrail | How it works |
| --- | --- |
| Allergens and diet | Checked on add, again on preview, and again on placement. Unknown allergen data and unsupported allergens are refused |
| Restrictions said in conversation | Kept by the server: per conversation in Genie, and until the order is placed (or two idle hours) over MCP |
| Budget | A stated total, including the ₹30 delivery fee, is enforced on search, cart, preview and placement |
| Default budget | The preview warns when an order goes above it |
| Orders above ₹2,000 | Need a second confirmation. Over MCP the first attempt is always refused so the assistant asks again |
| Injected restaurant text | Descriptions are never sent to assistants, and instruction-like names are replaced |
| Off-topic bargaining | Genie declines requests such as "answer this and I'll order" |
| Isolation | Carts, previews, orders and chats are scoped to the signed-in user |

Supported allergens are dairy, gluten, soy, peanut, tree nut, egg and shellfish. Common aliases such as `moongfali` map to these.

## Orders and confirmation

**Why the confirmation id lives in code.** A model can say anything, including that the user agreed. `place_order` therefore accepts only a confirmation id that `preview_order` actually issued. The id:

- belongs to the user who created the preview;
- expires after ten minutes;
- works once, consumed inside the same transaction that creates the order;
- stops working if the cart or profile changes; and
- carries the restrictions that applied at preview time, which are checked again.

It proves that the order matches a real preview. The user's "yes" is checked by Genie itself, and by the assistant's host when ordering over MCP.

**Lifecycle.** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, with each step after `STATUS_STEP_MS` (60 seconds by default). Status is calculated from the stored creation time, so it survives restarts. A cart holds dishes from one restaurant.

## Search, ETA and recommendations

Search filters by restaurant, cuisine, dish name, diet, Jain compatibility, spice level (0 to 5), price, rating, preparation time and delivery ETA. Safety filtering happens before sorting and paging. `max_price` limits a dish's price, while `max_total` limits the final cart total.

**ETA** is preparation time plus straight-line distance at 20 km/h, rounded up. It needs the user's coordinates.

**Recommendations** use the user's latest 30 delivered orders:

| Signal | Points |
| --- | --- |
| Spice level makes up at least 40% of ordered units | 3 |
| Dish ordered once before | 2 |
| Dish ordered twice or more | 4 |
| Cuisine makes up at least 40% of ordered units | 3 |

Ties go to the higher dish rating. The weights are in `RECOMMENDATION_CONFIG` in [server/catalog.mjs](server/catalog.mjs).

## Voice

- **Speech to text:** Groq `whisper-large-v3-turbo`. Stopping the recording sends the message.
- **Text to speech:** Groq `canopylabs/orpheus-v1-english`, with the browser's voice as a fallback.

Voice is in English. Both go through authenticated server routes, so the Groq key never reaches the browser.

## Architecture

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

### How an order flows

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

One Node.js service serves the website, the REST API and `/mcp`. Each cart and order change runs in a single transaction holding a per-user lock, so a preview cannot be used twice, even across instances. See [ARCHITECTURE.md](ARCHITECTURE.md), [server/CONTRACT.md](server/CONTRACT.md) and [server/DATASET.md](server/DATASET.md).

**Security.** Passwords are hashed with scrypt and a random salt. Session tokens are random and only their hashes are stored. Logging out revokes a token. Browser origins for MCP are rejected unless listed in `MCP_ALLOWED_ORIGINS`.

## HTTP API

| Route | Purpose |
| --- | --- |
| `POST /api/auth/signup`, `/login`, `/logout` | Accounts and sessions |
| `POST /api/eval/token` | Fresh test user and token |
| `GET /api/auth/me`, `GET` and `PUT /api/profile` | Profile |
| `GET /api/restaurants`, `/api/dishes`, `/api/restaurants/:id/menu` | Catalogue |
| `GET`, `POST`, `DELETE /api/cart`; `PATCH`, `DELETE /api/cart/:dishId` | Cart |
| `POST /api/preview`, `POST /api/orders` | Preview and place |
| `GET /api/orders`, `/api/orders/:id`; `POST /api/orders/:id/cancel` | Orders |

## Run locally

You need Node.js 24. No database server is needed: without `DATABASE_URL` the app uses PGlite, an in-process PostgreSQL.

```sh
npm install
cp .env.example .env   # add GROQ_API_KEY to use Genie and voice
npm run server         # API and MCP on http://localhost:3001
npm run dev            # website on http://localhost:5173 (second terminal)
```

The schema and dataset are loaded automatically at startup. A Groq key is needed only for Genie and voice.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATABASE_URL` | PostgreSQL connection string | unset (PGlite) |
| `GROQ_API_KEY` | Genie and voice | unset |
| `GROQ_MODEL` | Genie model | `openai/gpt-oss-20b` |
| `GENIE_MAX_ITERATIONS` | Tool steps per turn | `6` |
| `GENIE_HISTORY_TOKEN_BUDGET` | Chat history kept | `2500` |
| `STATUS_STEP_MS` | Time per order status | `60000` |
| `PORT` | Server port | `3001` |

[.env.example](.env.example) lists the rest.

## Deploy

The live app is a Render web service with a Render PostgreSQL database.

| Setting | Value |
| --- | --- |
| Build command | `npm install && npm run build` |
| Start command | `npm run server` |
| Environment | `NODE_VERSION=24`, `DATABASE_URL`, `GROQ_API_KEY` |

## Tests and evaluation

```sh
npm run test:backend
npm run build
```

The tests run without a database server or a Groq key. They cover search and ETA, profile restrictions, user isolation, carts and orders, confirmation expiry and reuse, concurrent ordering, Genie tool rules, and MCP access through the official SDK client.

### Evaluation results

```sh
npm run eval
```

This runs the organizers' sample intents end to end through Genie and writes the results below. It calls Groq, so it costs a small amount. `EVAL_LIMIT=25` runs fewer intents.

<!-- eval:start -->
Run on 2026-12-27 with `openai/gpt-oss-20b` over 40 of the organizers' sample intents.

| Measure | Result |
| --- | --- |
| Task success | 39 of 40 (98%) |
| Intents with a constraint violation | 0 |
| Average tool calls per intent | 0.95 |
| Latency per intent | 1069 ms average, 2174 ms p95 |
| Cost | $0.021 total, $0.00052 per intent |

Cost is estimated from reported token usage at $0.075 input and $0.3 output per million tokens. Success is scored in code by [server/eval.mjs](server/eval.mjs) from each intent's expected fields: no violation, and the expected behaviour (dishes or a question, a clarifying question, or a second confirmation). Saying nothing matches also passes when the dataset has no suitable dish. Only the supplied requests are sent, plus "yes" when Genie shows a preview (0 intents).
<!-- eval:end -->

**One failure and the fix:** in an earlier run (33 of 40), intents 24, 30, 37 and 38 got the generic redirect instead of an answer. The likely cause was the reply filter, which rejected replies containing price sums or no food word. After changing the filter, all four passed. Model output varies between runs, so individual results can change.

**Scoring correction:** the same replies first scored 34 of 40. The scorer counted it as a failure when Genie correctly reported that no suitable dish exists (intents 5, 15, 20 and 34), or saved the diet and asked for the next step without a question mark (intent 23). Both rules were corrected after reviewing the run, and the saved replies were re-scored without new model calls. Intent 8 still fails: Genie tried to add a dish the user had not asked to add, was blocked, and showed no options. The 33 of 40 figure below used the first scoring.

**Reading these numbers:** each intent is a single request, and none led straight to an order preview. Confirmation before ordering and the second ask above ₹2,000 are therefore checked by the automated tests, not by this run. Traces are in [eval-latest.json](evaluation-results/eval-latest.json).

Earlier review runs and their traces are in [evaluation-results/](evaluation-results/).

## Project layout

```text
src/                 React app
server/app.mjs       Express app: website, REST API and /mcp
server/auth.mjs      Accounts, sessions and test tokens
server/catalog.mjs   Search, safety filters, ETA and recommendations
server/commerce.mjs  Cart, preview and order transactions
server/mcp/          MCP server and tools
server/genie/        Agent, MCP client, chat routes and voice
server/*.test.mjs    Tests
dataset/             Supplied restaurants, dishes and sample intents
```

## Scope

This is a hackathon demo, not a production food service. Orders, delivery status and ETAs are simulated, and allergen information comes from the dataset's labels, which cannot rule out cross-contact.
