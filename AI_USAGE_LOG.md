# AI usage log

AI coding tools were used throughout this project. All generated code, documentation and results need the author's review.

## Tools

| Tool | Used for |
| --- | --- |
| OpenAI Codex | Examining the brief and dataset, the frontend and the first commerce backend, delegating independent components to agents, reviewing integration and running checks (as recorded in the earlier log) |
| AI assistance (earlier Genie revision) | Validated tool layer, Groq adapter, conversation persistence, confirmation control, chat UI and mock-provider tests |
| Claude Code (Claude) | Voice input and read-aloud, MCP guardrails, off-topic and reply filters, serving the site from the API, Genie over MCP, the PostgreSQL port, the evaluation script, documentation and deployment guidance |

Commits made with Claude Code carry a `Co-Authored-By: Claude` trailer in the git history, starting with the voice feature. Several changes were delegated to Claude subagents.

## Models inside the product

| Model (on Groq) | Purpose |
| --- | --- |
| `openai/gpt-oss-20b` | Genie agent |
| `whisper-large-v3-turbo` | Speech to text |
| `canopylabs/orpheus-v1-english` | Text to speech |

## Checks

Changes were checked with the automated tests and a production build. Evaluation numbers in the README come from live runs of `npm run eval`, with traces in [evaluation-results/](evaluation-results/). Earlier review runs were assessed by hand and are kept there too.
