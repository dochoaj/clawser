# clawser

[![npm version](https://img.shields.io/npm/v/clawser.svg)](https://www.npmjs.com/package/clawser)
[![license: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**A scriptable Chromium browser for agents that need to navigate like humans and keep their session.**

`clawser` gives AI agents and automation scripts a small, durable browser control layer. It can be used directly as a CLI, or run as a JSON-lines server that reads commands from `stdin` and writes structured responses to `stdout`.

It is designed for workflows where an agent needs to open real websites, inspect visible UI, click and type into page elements, preserve login state between runs, and stay inside explicit safety boundaries.

## Why clawser?

Most browser automation APIs are built for test suites. `clawser` is built for agent loops.

Agents do not usually want a full browser framework exposed directly. They need:

- a real browser with cookies, localStorage, IndexedDB, and login state
- readable snapshots of visible, actionable page elements
- stable element ids that can be clicked or typed into
- simple request/response messages over a stream
- guardrails for sensitive sessions, risky actions, and domain boundaries
- a human-friendly CLI for setup, debugging, and one-off browsing tasks

`clawser` wraps Playwright around that shape.

## Features

- **Agent mode over JSONL**: send one JSON command per line, receive one JSON response per line.
- **Human CLI**: open pages, inspect snapshots, click, type, scroll, evaluate code, and capture screenshots.
- **Persistent profiles**: keep cookies, localStorage, IndexedDB, and authenticated sessions across runs.
- **Actionable snapshots**: visible links, buttons, inputs, selects, labels, role elements, and editable regions get ids like `e1`, `e2`, `e3`.
- **Flexible targets**: act on snapshot ids, explicit CSS selectors, or Playwright selectors.
- **Domain allowlists**: restrict navigation to trusted domains with `--allow-domain`.
- **Read-only mode**: block typing and common risky submit/payment/destructive actions.
- **Secret handling**: type secrets without echoing them in JSON responses, or prompt through a real TTY.
- **Storage tools**: inspect cookies, export storage state, clear cookies, and inspect profile configuration.
- **Screenshots and eval**: capture full-page screenshots and run JavaScript in the page context.

## Installation

Install globally from npm:

```bash
npm install -g clawser
```

Then run:

```bash
clawser --help
```

For local development, clone the repo, install dependencies, and build the CLI:

```bash
git clone https://github.com/dochoaj/clawser.git
cd clawser
pnpm install
pnpm build
```

Run the built CLI:

```bash
pnpm clawser --help
```

For development, run the TypeScript entrypoint directly:

```bash
pnpm dev --help
```

## Quick Start: Human CLI

The CLI is useful for setup, debugging, screenshots, profile inspection, and one-off browser actions.

Open a page:

```bash
pnpm clawser open https://example.com
```

Open with a persistent profile:

```bash
pnpm clawser --profile work open https://example.com
```

Inspect profile configuration:

```bash
pnpm clawser --profile work profile-info
```

Use selectors directly when you already know the page structure:

```bash
pnpm clawser --profile work click "text=Sign in"
pnpm clawser --profile work type "css:#email" "person@example.com"
```

Take a full-page screenshot of the current page for a persistent profile:

```bash
pnpm clawser --profile work screenshot --out page.png
```

Run Chromium with a visible window:

```bash
pnpm clawser --headed --profile work open https://example.com
```

For multi-step navigation with snapshot element ids like `e1` and `e2`, use `serve` so the browser session and target map stay alive in one process.

```bash
pnpm clawser --profile work serve
```

When running commands from source during development:

```bash
pnpm dev --help
```

## Quick Start: Agent Mode

Start `clawser` as a JSON-lines process:

```bash
pnpm clawser serve
```

Then write one command per line to `stdin`:

```jsonl
{"id":"1","cmd":"open","url":"https://example.com"}
{"id":"2","cmd":"snapshot"}
{"id":"3","cmd":"eval","code":"document.title"}
{"id":"4","cmd":"screenshot","path":"example.png"}
```

Each response is a single JSON line:

```jsonl
{"id":"1","ok":true,"result":{"url":"https://example.com/","title":"Example Domain"}}
{"id":"2","ok":true,"result":{"url":"https://example.com/","title":"Example Domain","elements":[...]}}
```

Errors are structured and keep the original request id:

```jsonl
{"id":"9","ok":false,"error":"Unknown command: wat"}
```

This makes `clawser serve` easy to drive from agents, subprocess managers, shells, or any language that can read and write line-oriented JSON.

## Persistent Sessions

Use `--profile` to keep browser state between runs:

```bash
pnpm clawser --profile work open https://example.com
pnpm clawser --profile work serve
```

Named profiles are stored under:

```text
~/.clawser/profiles
```

Absolute paths are also supported:

```bash
pnpm clawser --profile /private/tmp/clawser-work serve
```

Persistent profiles keep browser state such as:

- cookies
- localStorage
- IndexedDB
- login sessions
- other Chromium profile data managed by Playwright

This is the core workflow for agents that need to log in once, then return later without repeating the login flow.

## Safety Boundaries

### Restrict Navigation

Use `--allow-domain` to prevent navigation outside trusted domains:

```bash
pnpm clawser --profile work --allow-domain example.com serve
```

The allowlist permits the exact hostname and its subdomains. Repeat the option for multiple domains:

```bash
pnpm clawser --allow-domain example.com --allow-domain auth.example.com serve
```

### Read-only Mode

Use `--read-only` when an agent should inspect a signed-in account without modifying it:

```bash
pnpm clawser --profile bank --allow-domain bank.example --read-only serve
```

Read-only mode blocks:

- typing into fields
- typing secrets
- clicks on buttons that look like common submit, payment, save, transfer, confirm, or delete actions

It is a practical guardrail, not a complete security sandbox. Use it together with domain allowlists and least-privilege profiles.

### Secrets

For agent-managed secrets, use `typeSecret`:

```jsonl
{"id":"1","cmd":"typeSecret","target":"e2","env":"ACCOUNT_PASSWORD"}
```

`typeSecret` accepts `text`, `value`, or `env`. The command response does not echo the secret value.

For interactive use, prefer `promptSecret` when a real TTY is available:

```jsonl
{"id":"2","cmd":"promptSecret","target":"e2","label":"Account password"}
```

`promptSecret` reads from `/dev/tty`, types the secret into the page, and keeps the value out of JSON responses.

## Snapshots and Targets

The `snapshot` command returns the current URL, title, and visible actionable elements. It scans page elements such as:

- links
- buttons
- inputs
- textareas
- selects
- labels
- summaries
- role-based elements
- contenteditable regions

Each visible snapshot element gets a stable `data-clawser-id` in the page and an id like `e4` in the response:

```json
{
  "id": "e4",
  "role": "button",
  "name": "Sign in",
  "text": "Sign in",
  "selector": "[data-clawser-id=\"e4\"]",
  "visible": true,
  "tag": "button",
  "rect": { "x": 32, "y": 120, "width": 96, "height": 36 }
}
```

Targets can be:

- snapshot ids, such as `e4`
- explicit CSS selectors, such as `css:#submit`
- Playwright selectors, such as `text=Sign in`

Snapshot ids remain directly actionable inside the same running `serve` session until the page navigates or reloads. After navigation, run `snapshot` again.

Sensitive input values are redacted in snapshots when the field name, placeholder, aria label, or type looks like a password, token, OTP, two-factor code, or secret.

## JSONL Command Reference

| Command | Payload | Result |
| --- | --- | --- |
| `open` | `{ "cmd": "open", "url": "https://example.com" }` | Current URL and title |
| `snapshot` | `{ "cmd": "snapshot" }` | Visible actionable elements |
| `click` | `{ "cmd": "click", "target": "e1" }` | `ok: true` |
| `type` | `{ "cmd": "type", "target": "e2", "text": "hello" }` | `ok: true` |
| `typeSecret` | `{ "cmd": "typeSecret", "target": "e2", "env": "PASSWORD" }` | `ok: true` |
| `promptSecret` | `{ "cmd": "promptSecret", "target": "e2", "label": "Password" }` | `ok: true` |
| `press` | `{ "cmd": "press", "key": "Enter" }` | `ok: true` |
| `scroll` | `{ "cmd": "scroll", "deltaY": 700 }` | `ok: true` |
| `waitFor` | `{ "cmd": "waitFor", "target": "e1" }` | `ok: true` |
| `wait` | `{ "cmd": "wait", "ms": 1000 }` | `ok: true` |
| `back` | `{ "cmd": "back" }` | Current URL and title |
| `forward` | `{ "cmd": "forward" }` | Current URL and title |
| `reload` | `{ "cmd": "reload" }` | Current URL and title |
| `url` | `{ "cmd": "url" }` | Current URL |
| `eval` | `{ "cmd": "eval", "code": "document.title" }` | Evaluation result |
| `screenshot` | `{ "cmd": "screenshot", "path": "page.png" }` | Screenshot path |
| `cookies` | `{ "cmd": "cookies" }` | Browser context cookies |
| `storageState` | `{ "cmd": "storageState" }` | Playwright storage state |
| `clearCookies` | `{ "cmd": "clearCookies" }` | `ok: true` |
| `profileInfo` | `{ "cmd": "profileInfo" }` | Profile, allowlist, and read-only settings |

## CLI Reference

Global options:

```bash
--headed                  run Chromium with a visible window
--profile <name-or-path>  persist browser state in a named profile or absolute path
--profile-dir <path>      base directory for named profiles
--allow-domain <domain>   restrict navigation to a domain; repeatable
--read-only               block typing and risky submit/payment actions
```

Commands:

```bash
clawser open <url>
clawser snapshot
clawser click <target>
clawser type <target> <text>
clawser type-secret <target> <text>
clawser prompt-secret <target> <label>
clawser press <key>
clawser scroll [deltaY]
clawser wait-for <target>
clawser wait <ms>
clawser back
clawser forward
clawser reload
clawser url
clawser eval <code>
clawser screenshot --out <path>
clawser cookies
clawser storage-state
clawser clear-cookies
clawser profile-info
clawser serve
```

## Development

Install dependencies:

```bash
pnpm install
```

Build TypeScript:

```bash
pnpm build
```

Run tests:

```bash
pnpm test
```

Run the CLI from source:

```bash
pnpm dev serve
```

Preview the npm package before publishing:

```bash
npm pack --dry-run
```

Publish a new release:

```bash
npm publish
```

## Project Shape

```text
src/cli.ts       CLI and JSONL server entrypoint
src/browser.ts   Playwright-backed browser driver
src/session.ts   Agent command dispatcher
src/snapshot.ts  Snapshot normalization and element data
src/targets.ts   Target classification
src/jsonl.ts     JSONL parsing and response serialization
src/profiles.ts  Profile path handling
src/secrets.ts   TTY secret prompting
test/            Vitest coverage for protocol and helpers
```

## Notes

- `clawser` uses Chromium through Playwright.
- `eval` runs JavaScript in the page context. Treat it as a powerful debugging and integration tool.
- Persistent profiles can contain sensitive authenticated state. Store them carefully.
- Domain allowlists and read-only mode reduce risk, but they are not a substitute for account-level permissions or human review for high-impact actions.

## License

MIT
