# Twiggy Genie

Twiggy Genie is a simulated food-ordering application with a React web interface, a Node.js commerce backend, an ordering assistant called Genie, and an authenticated Model Context Protocol (MCP) server. The supplied catalog covers six Indian cities and includes restaurants, dishes, dietary labels, listed allergens, prices, ratings, preparation times, and locations.

**All orders are simulated.** There is no real payment, restaurant acceptance, courier dispatch, or guaranteed delivery. Allergen labels describe only the data provided; they do not establish that a dish is allergen-free or safe from cross-contact.

## Contents

- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Accounts and test tokens](#accounts-and-test-tokens)
- [MCP server](#mcp-server)
- [Genie assistant](#genie-assistant)
- [Catalog and search](#catalog-and-search)
- [Order-history recommendations](#order-history-recommendations)
- [Cart, confirmation, and orders](#cart-confirmation-and-orders)
- [Commerce HTTP API](#commerce-http-api)
- [Safety and trust boundaries](#safety-and-trust-boundaries)
- [Testing and evaluation](#testing-and-evaluation)
- [Deployment considerations](#deployment-considerations)
- [Project layout](#project-layout)
- [Known limitations](#known-limitations)

## Quick start

### Requirements

- Node.js 24.
- PostgreSQL for deployment. Local development and tests need no database server: they use PGlite, an in-process PostgreSQL.
- npm.
- A Groq API key only if you want to use the Genie language-model assistant. Catalog browsing, the commerce API, tests, and the MCP server do not require a Groq key.

From the repository root:

```sh
npm install
```

Copy `.env.example` to `.env`. Set `GROQ_API_KEY` in `.env` if you intend to use Genie; never commit or share the key. Start the backend and frontend in separate terminals:

```sh
npm run server
```

```sh
npm run dev
```

Open the Vite URL printed by the frontend, normally `http://localhost:5173`. The backend listens on port `3001` by default. Vite proxies `/api` requests to the backend; MCP clients connect directly to the backend's `/mcp` endpoint.

With `DATABASE_URL` set the server uses that PostgreSQL database; otherwise it uses PGlite in `.data/pg`. On startup it initializes the schema, and imports the supplied JSON dataset on startup. The import is idempotent and preserves the dataset's original IDs. To run it manually:

```sh
node server/db.mjs
```

The database contains user and order information. Do not commit it or the connection string.

## Configuration

The backend's `npm run server` command loads `.env` if present. `.env.example` lists the supported settings.

| Variable | Purpose | Default |
| --- | --- | --- |
| `PORT` | Backend HTTP port. | `3001` |
| `DATABASE_URL` | PostgreSQL connection string. Required when deployed. | unset (PGlite) |
| `DATABASE_POOL_SIZE` | Maximum PostgreSQL connections per instance. | `10` |
| `STATUS_STEP_MS` | Simulated time per order-status transition. | `60000` |
| `GROQ_API_KEY` | Groq credential for Genie. Keep private. | Unset |
| `GROQ_MODEL` | Model used by the Genie provider. | `openai/gpt-oss-20b` |
| `GENIE_MAX_ITERATIONS` | Maximum model/tool iterations per turn, capped at 12. | `6` |
| `GENIE_HISTORY_TOKEN_BUDGET` | Approximate conversation history budget. | Code fallback: `2500`; `.env.example` sets `4000` |
| `MCP_ALLOWED_ORIGINS` | Comma-separated exact browser origins permitted for MCP. | Empty; browser-origin requests rejected |

## Architecture

```text
React / Vite UI -----> authenticated REST API -----> catalog + commerce -----> PostgreSQL
        |                       ^                         ^
        +---- Genie chat -------+                         |
                                                          |
External MCP client --> authenticated /mcp adapter -------+
```

The shared catalog handles filters, suitable dishes, delivery estimates, sorting, and order-history ranking. The shared commerce layer owns carts, prices, preview validation, order placement, ownership checks, and the simulated lifecycle. Both Genie and MCP delegate to these backend services.

Genie currently uses its own conversation-aware tool adapter. It is **not** an MCP client, so the broader goal of making Genie invoke the same tools over MCP remains incomplete. The MCP server exposes a separate typed adapter to the same underlying services. See [ARCHITECTURE.md](ARCHITECTURE.md) and [server/CONTRACT.md](server/CONTRACT.md) for implementation details.

## Accounts and test tokens

Users can sign up in the UI or through `POST /api/auth/signup`; `POST /api/auth/login` returns a token for an existing account. A profile includes a city, diet, listed allergens, budget, and optional delivery address and coordinates. Supported diets are `veg`, `jain`, `eggetarian`, and `nonveg`.

For a fresh, isolated test user, call the evaluation endpoint:

```sh
curl -X POST http://localhost:3001/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response has the form `{"token":"..."}`. In Windows PowerShell, `Invoke-RestMethod` is an alternative:

```powershell
$profile = @{ diet = 'veg'; allergens = @('peanut'); city = 'Bengaluru'; budget = 500 }
$response = Invoke-RestMethod -Method Post -Uri 'http://localhost:3001/api/eval/token' -ContentType 'application/json' -Body ($profile | ConvertTo-Json)
$token = $response.token
```

Use `Authorization: Bearer <token>` for protected HTTP and MCP requests. Tokens are random; their hashes are stored server-side. Passwords use Node's scrypt with a random salt. Logging out revokes the session. The evaluation endpoint creates users without authentication and must be restricted at deployment outside a controlled evaluation environment.

## MCP server

The MCP endpoint is **`http://localhost:3001/mcp`** when running locally. It uses the official MCP SDK and stateless Streamable HTTP with JSON responses. Authenticate every request, including tool discovery, using the user's bearer token. The server does not provide standalone GET or DELETE streams. Native clients without an `Origin` header are supported; browser origins are denied unless explicitly listed in `MCP_ALLOWED_ORIGINS`.

A successful tool call returns a typed `result` in `structuredContent` and as JSON text content. Clients should handle MCP tool errors as errors, rather than assuming every call completed. Never put a token in source code, a shared log, or a committed configuration file.

### Tools

| Tool | Main inputs | Behavior |
| --- | --- | --- |
| `search_restaurants` | Query, cuisine, open status, minimum restaurant rating, sort, pagination | Searches restaurants in the authenticated user's city. Descriptions are omitted. |
| `search_dishes` | Query, dish/restaurant/cuisine filters, diet, allergens, `max_price`, `max_total`, `quantity`, ETA, sort, pagination | Filters by the full estimated cart total when a limit is active. Supplying `max_total` records or tightens the active MCP cart budget. |
| `get_menu` | `restaurant_id` | Returns dishes suitable for the saved profile and omits the restaurant description. |
| `add_to_cart` | `dish_id`, optional `quantity`, optional `constraints` | Adds an eligible dish, enforcing profile and supplied task restrictions. |
| `update_cart` | `dish_id`, `quantity`, optional `constraints` | Sets an item's quantity; zero removes it. |
| `remove_from_cart` | `dish_id` | Removes the item from the cart. |
| `set_order_budget` | `max_total` (number or null), `confirmed: true` | Set, increase, or clear the active MCP cart budget after the user explicitly requests the change. |
| `view_cart` | None | Returns cart items, fees, total, active MCP budget, estimated ETA when available, and issues. |
| `preview_order` | Optional `constraints` | Validates the cart and returns a confirmation ID, expiry, total, and high-value confirmation flag. |
| `place_order` | `confirmation_id`, optional `additional_confirmed` | Places a simulated order using a valid preview. |
| `track_order` | `order_id` | Returns an order owned by the authenticated user. |
| `cancel_order` | `order_id` | Cancels an eligible order owned by the authenticated user. |

The MCP SDK exposes the complete input and output schemas through tool discovery. Search accepts these dish sort values: `name`, `price_asc`, `price_desc`, `rating`, `rating_asc`, `restaurant_rating`, `restaurant_rating_asc`, `spice_desc`, `spice_asc`, `prep_minutes`, `eta`, and `recommendation`. `rating` refers to the dish; restaurant rating has separate sort values. Prices are item prices, not final cart totals.

### Connecting an MCP client

Configure an MCP-compatible client to use Streamable HTTP at the endpoint above and send `Authorization: Bearer <token>` on every request. Some hosted assistants require OAuth discovery; this server provides bearer authentication but is not an OAuth authorization server, so such clients need an appropriate additional authorization layer.

The following example uses the installed official SDK to discover tools and search dishes. Run it from the project directory with `TWIGGY_TOKEN` set in the environment. It does not add or order anything.

```js
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const token = process.env.TWIGGY_TOKEN;
if (!token) throw new Error('Set TWIGGY_TOKEN first');
const client = new Client({ name: 'twiggy-example', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(
  new URL('http://localhost:3001/mcp'),
  { requestInit: { headers: { Authorization: `Bearer ${token}` } } },
);

try {
  await client.connect(transport);
  console.log((await client.listTools()).tools.map(tool => tool.name));
  const response = await client.callTool({
    name: 'search_dishes',
    arguments: { sort: 'price_asc', limit: 3 },
  });
  if (response.isError) throw new Error('Dish search failed');
  console.log(response.structuredContent.result);
} finally {
  await client.close();
}
```

### Temporary restrictions and confirmation

For a current-task hard restriction, supply `exclude_allergens` and `task_diet` to dish search. Pass `constraints: { excluded_allergens: [...], diet: "veg" }` as applicable to cart changes and `preview_order`. The preview stores the supplied restrictions and placement rechecks them. Unsupported listed-allergen requests fail closed.

MCP keeps an active total budget per user and cart across calls. Sending `max_total` to dish search, or inside cart/preview `constraints`, records or tightens it. Searches, menu results, cart increases, previews and placement use that active limit even if later MCP calls omit it. `set_order_budget` can increase or clear it only when the client supplies `confirmed: true`; the client must obtain the user's explicit approval first. This budget persists across conversations and orders until explicitly changed or cleared; it is not the saved profile budget. The server cannot infer a budget the client never communicates or prove that a client actually obtained consent to change it. MCP remains stateless for temporary allergen and diet restrictions: clients must preserve and resend those restrictions. Saved profile restrictions are checked independently.

An assistant should show the actual preview and obtain the user's explicit approval before calling `place_order`. For totals above Rs 2,000, it should obtain a separate additional approval before setting `additional_confirmed: true`. The server requires the ID and high-value flag, but an external client's flag is an assertion; the server cannot prove a person saw or approved the preview. The same caveat applies to confirmation before external cancellation calls.

## Genie assistant

Set `GROQ_API_KEY` before starting the backend. Genie can use catalog, cart, and order tools, and can use conversation context for follow-ups such as adjusting the quantity of an identified dish. The server stores owner-scoped conversations, messages, shown IDs, search conditions, restrictions, and pending confirmation state in PostgreSQL. History is trimmed as whole messages before calling the provider.

Ordering chat and order-help chat have different tool permissions. Ordering chat cannot track or cancel an order; order-help chat is tied to a selected user-owned order and exposes tracking and cancellation operations. The application requires a later affirmative user turn after showing a preview. Orders above Rs 2,000 require a second affirmative turn. Cancellation also requires confirmation in the app.

Genie keeps current-task allergies in a separate conversation field from firm non-allergy exclusions and soft avoids; saved profile allergies remain separate and authoritative. It does not silently save temporary avoids to the user's profile. The model is instructed not to offer relaxing allergies, and a response check blocks recognizable suggestions to remove an allergy or search for dishes containing it. This check is pattern-based, so it cannot catch every possible phrasing; backend restriction enforcement remains essential. Supported aliases include common terms such as `moongfali` for peanut. Unsupported task restrictions stop unsafe operations rather than pretending the dataset can verify them. The model can still misunderstand a request; model behavior needs live evaluation.

Genie is restricted to food discovery, ordering, carts, and order help. A conservative routing check redirects recognizable off-topic requests and attempts to trade an unrelated answer for an order; blocked user messages are kept in the chat record but not fed back into later model history. The current user turn must authorize cart mutations and preview requests. Catalog descriptions are omitted from assistant-facing results, and recognizable instruction-like catalog strings and addresses are replaced with safe display text. When a restaurant description is available and matches an instruction pattern, its sanitized restaurant result carries `suspected_prompt_injection: true`; this is a heuristic flag, not a definitive verdict, and does not disqualify the restaurant. These checks are pattern-based: they can miss novel phrasing or redirect a legitimate request, and they do not guarantee prompt-injection immunity. MCP is a tool server, so it cannot enforce topic behavior of a separate external assistant.

Tool activity is streamed to the UI through authenticated SSE. The final model response is currently buffered, rather than streamed token by token. Transient provider failures are retried within limits, tool iterations are capped, and tools are not replayed as a provider retry. A crash after order placement but before conversation state is saved can leave the chat stale; check Orders before retrying an uncertain action.

## Catalog and search

The supplied dataset contains 120 restaurants and 3,000 dishes across Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, and Pune, plus 40 sample intents. Dishes include `veg_type`, Jain compatibility, spice level, allergen labels, price, preparation time, and dish rating. Restaurant data includes city, cuisine, coordinates, open status, and restaurant rating. Spice values range from **0 to 5** in the data.

The importer reads JSON, validates records, and upserts them without deleting older records that might be referenced by orders. It stores restaurant descriptions as untrusted data. MCP responses omit those descriptions; remaining dataset text must still not be treated as instructions. The dataset does not provide complete ingredient lists, calories, cross-contact information, or live restaurant status. See [server/DATASET.md](server/DATASET.md) for the field and import details.

Search filters include restaurant, cuisine, dish name, diet, Jain compatibility, spice, price, ratings, preparation time, and ETA where available. Filtering and suitability checks occur before sorting and pagination. Explicit sorts can use history as a tie-breaker. A soft avoid normally groups dishes by the number of matching listed avoid items before applying the requested sort; `avoid_priority: "sort"` makes the requested sort primary. Neither behavior turns a soft avoid into a saved allergy.

`max_price` is the dish's item price. `max_total` limits the estimated final cart total, including existing items and the delivery fee; `quantity` is the number of units to add and defaults to one. Budgeted results expose `estimated_total_if_added` and `estimated_quantity`. When the cart is not empty, budgeted search returns only dishes from its restaurant. The actual cart and preview remain authoritative. ETA is a simulation: preparation time plus straight-line distance at an assumed 20 km/h, rounded up. It requires coordinates; missing information produces an unavailable ETA or rejects an ETA sort/filter instead of inventing one. The bounded dataset is sorted in application memory, so this implementation is not designed as a large-scale search engine.

## Order-history recommendations

A `recommendation` dish sort uses the authenticated user's latest 30 delivered, non-cancelled orders. The order simulator derives status from time; history uses the same effective status as commerce. Since there is no delivery timestamp, the window uses `created_at` descending, then order ID descending. Other users' orders are never included.

The backend calculates the score; the model does not receive numeric scores or rank the dataset itself. There is no minimum history requirement:

| Signal | Rule | Points |
| --- | --- | --- |
| Exact spice level | At least 40% of usable ordered dish units have the candidate's spice level. | 3 |
| Exact dish | Appeared in one separate delivered order. | 2 |
| Exact dish | Appeared in two or more separate delivered orders. | 4 total |
| Restaurant cuisine | At least 40% of usable ordered dish units are associated with that restaurant cuisine. | 3 |

Quantities count as dish units for spice and cuisine percentages. For the exact-dish signal, multiple units in one order still count as one order. Restaurant cuisine is a restaurant label, not proof of every dish's cuisine. Missing or unknown snapshot dishes do not contribute usable units. There is no ingredient-based scoring.

The settings live in `RECOMMENDATION_CONFIG` in [server/catalog.mjs](server/catalog.mjs). Recommendation ties use dish rating descending, then dish ID. With no usable history, all scores are zero and the same rating/ID order is used; `history_signal` tells the client whether usable history exists. Filters and hard restrictions always come first, and an explicit requested sort takes priority over the history score.

## Cart, confirmation, and orders

An explicit request-specific total budget is distinct from the saved profile budget. Genie captures common budget phrases in conversation state and uses the limit in search and commerce; MCP clients communicate it using `max_total` as described above. Cart increases, preview, and placement reject totals over a supplied active limit. Changing the limit requires an explicit user request. The saved profile budget alone is not an automatic hard cap.

A cart may contain dishes from one restaurant. The server checks restaurant availability, city, saved diet, and listed allergens when adding; it revalidates the cart when previewing and placing an order. Unknown allergen metadata or a saved allergy outside the supported labels fails closed. Profile changes can make an existing cart invalid.

The simulated total is the item subtotal plus a Rs 30 delivery fee. The cart's preparation component uses the maximum item preparation time. A preview records the current cart, profile version, and supplied request restrictions. Its confirmation ID:

- belongs to the user who created the preview;
- expires after ten minutes;
- is single-use and consumed transactionally;
- becomes invalid when the cart or profile changes; and
- requires an extra confirmation flag for totals above Rs 2,000.

The simulator progresses through `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, and `DELIVERED`. Status is calculated from the persisted creation time and the configured interval. Orders may be cancelled while `PLACED` or `ACCEPTED`. Prices and items are stored in order snapshots; carts and orders are user-owned.

## Commerce HTTP API

The REST API and MCP tools share the backend services but use different argument conventions. The REST API uses camelCase for cart and confirmation inputs; MCP uses the snake_case input names in the table above.

| Route | Purpose |
| --- | --- |
| `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout` | Account/session operations. |
| `POST /api/eval/token` | Create an isolated evaluation user and token. |
| `GET /api/auth/me`, `GET /api/profile`, `PUT /api/profile` | Read session/profile and update profile. |
| `GET /api/restaurants`, `GET /api/dishes`, `GET /api/restaurants/:id/menu` | Catalog browsing; supplying a valid bearer applies profile restrictions. |
| `GET /api/cart`, `POST /api/cart`, `PATCH /api/cart/:dishId`, `DELETE /api/cart/:dishId`, `DELETE /api/cart` | View and change the authenticated user's cart. |
| `POST /api/preview`, `POST /api/orders` | Preview and place a simulated order. |
| `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel` | List, inspect, and cancel owned orders. |

For REST cart addition use `{ "dishId": "...", "quantity": 1 }`; quantity updates use `{ "quantity": 2 }`. REST placement accepts `{ "confirmationId": "...", "additionalConfirmed": true }`, where the extra boolean is required for high-value orders. See [server/DATASET.md](server/DATASET.md) for detailed search filter names.

## Safety and trust boundaries

- **Identity and ownership:** MCP and private REST operations authenticate a bearer token. Carts, previews, and orders are scoped to that user. Logout revokes the token.
- **Diet and allergy:** Saved restrictions are enforced by backend checks, including when a caller directly attempts a cart mutation. Unknown allergen information and unsupported saved allergies fail closed. Listed labels cannot guarantee ingredient or cross-contact safety.
- **Request restrictions:** Genie keeps them in conversation state. MCP persists an explicitly communicated total budget per user/cart; current-task allergen and diet restrictions must still be supplied by the MCP client. A preview binds the restrictions it receives.
- **Order confirmation:** The backend requires an owned, current, unused preview. The Genie UI asks for approval in later turns. A third-party MCP client's statements about human consent cannot be independently verified by this server.
- **Untrusted content:** Dataset descriptions are not instructions. MCP removes restaurant descriptions; no prompt-injection defense can make arbitrary model output or untrusted text inherently reliable.
- **Transport:** Browser MCP origins are denied unless explicitly configured. The local endpoint is plain HTTP; remote use needs TLS and deployment controls.
- **Simulation:** ETAs, restaurant acceptance, and delivery status are simulated. Do not rely on them for real food safety or delivery decisions.

## Testing and evaluation

Run the backend suite and production frontend build:

```sh
npm run test:backend
npm run build
```

The backend suite covers catalog import and sorting, history ranking, saved and temporary restrictions, user isolation, cart and order behavior, confirmation expiry and replay, simulated status, Genie tool restrictions, and MCP interoperability using the official SDK client over a loopback HTTP server. In the latest full backend run, **68 backend tests passed** and the build completed. This is a recorded local run, not a guarantee about future changes or production deployment.

Genie tests use a mocked provider for many flows and do not measure live model intelligence. `npm run eval:genie` uses a configured Groq key, makes provider requests that can incur cost, and writes `.qa/genie-exploratory-eval.json`. It runs the first 25 sample intents as a single-turn exploratory harness; success and constraint violations require manual review. It does **not** establish full end-to-end task success, MCP evaluation results, cost, or multi-turn accuracy. No aggregate 25-intent success or cost numbers are claimed.

A separate manual first-turn review of all 40 organizer-provided sample intents is saved in [the evaluation report](evaluation-results/sample-intents-review.md), with raw traces and a four-case retry in the same directory. It found 11 passes, 8 failures, and 21 inconclusive cases before the later allergy-state and response-guard changes; it has not been rerun since those changes and is not an end-to-end or hidden-test score. The reproducible capture runner is `node --env-file-if-exists=.env server/eval-sample-intents.mjs`; it makes live provider requests and does not automatically grade them. Set `EVAL_IDS` to comma-separated case IDs to write a separate retry file.

A later rerun of all 40 sample intents is documented in [the full rerun review](evaluation-results/full-rerun-20261227-review.md): 15 passed, 9 failed, and 16 were inconclusive on the first turn. Separate fresh confirmation follow-ups are recorded in that report and its accompanying trace. These are manually reviewed results, not hidden MCP or full end-to-end scores.

The latest [organizer-intent multi-turn report](evaluation-results/organizer-intents-multiturn-review.md) covers all 40 supplied cases with synthetic follow-ups: 29 passed, 5 failed, and 6 were blocked by unavailable fixtures. The exact high-value case was blocked, although a separately disclosed user-accepted substitute exercised two confirmations. This manual Genie evaluation is not an official score or the hidden MCP test run; reported provider token usage and the unknown billed cost are in the report.

Limited earlier live English and Hinglish smoke checks exercised search, selecting and updating a dish, preview, and declining an order. They are not a replacement for a reproducible end-to-end evaluation. UI/browser integration should be verified separately for the deployed environment.

## Deployment considerations

No deployment or uptime guarantee is provided. Before exposing this application beyond a controlled environment:

1. Terminate HTTPS at a trusted reverse proxy and secure the service-to-proxy boundary.
2. Restrict or disable public access to `/api/eval/token` and add rate limiting and abuse controls.
3. Protect bearer tokens and provider keys; review browser token storage, session lifecycle, account recovery, and authentication controls.
4. Configure `MCP_ALLOWED_ORIGINS` only for browser origins you trust; native clients without `Origin` can still authenticate.
5. Use a backed-up PostgreSQL database and set `DATABASE_URL`. Cart and order transactions are serialized per user with advisory locks; voice rate limits and the in-progress-reply guard are still per instance.
6. Review access logs and monitoring so credentials, confirmation IDs, and sensitive user data are not exposed.
7. Add an appropriate authorization layer if a target hosted MCP client requires OAuth discovery.
8. Perform deployment-specific security, accessibility, and end-to-end testing.

## Project layout

```text
src/                       React application and frontend API client
server/app.mjs             Express API and MCP router mounting
server/auth.mjs            Accounts, profiles, sessions, and evaluation tokens
server/catalog.mjs         Search, safety filtering, ETA, and recommendations
server/commerce.mjs        Cart, preview, order transactions, and ownership
server/order-status.mjs    Shared simulated status calculation
server/mcp/                MCP Streamable HTTP adapter and tool definitions
server/genie/              Genie routes, conversations, provider, and tools
server/*.test.mjs          Backend, Genie, and MCP tests
server/genie-eval.mjs      Exploratory live-provider evaluation harness
dataset/twiggy_genie_v1/   Supplied dataset and sample intents
```

## Known limitations

- Genie calls the MCP commerce tools with an MCP client over an in-process transport, not over HTTP. It keeps budgets, allergies and confirmations per chat; `set_constraints` and `request_cancel` are chat-only tools.
- MCP keeps the budget, allergen and diet limits a client sends until an order is placed (allergen and diet limits also expire after two idle hours). A client that never sends them is only bound by the saved profile. The profile's default budget warns rather than blocks.
- Server-side confirmation flags do not prove human consent. A high-value MCP order is refused once so the client has to ask again.
- The evaluation harness is exploratory and does not provide the complete scored 25-intent end-to-end evaluation.
- The application has no OAuth server, real payments, real delivery tracking, or live restaurant data.
- Allergen data is incomplete and does not establish cross-contact safety. Ingredient and calorie information is unavailable.
- The MCP endpoint is stateless and does not provide standalone GET/DELETE streams or server-pushed tracking.
- The current in-memory catalog sorting approach is suited to this bounded single-node project, not a distributed high-scale deployment.
- Genie answer text is buffered, and uncertain order outcomes after a crash need manual reconciliation.
