# Agent Swarm Campaign Template (Vercel Board)

A succinct, two-part workshop and reusable campaign template built directly from [Building an Agent Swarm with Vercel Board](https://vercel.com/docs/board/guides/agent-swarm):

1. **Part 1 — Local Swarm** (`build-the-swarm`): run a Lead agent, parallel Workers (`worker-1`, `worker-2`), and a dependent Reviewer locally with `fx` or `claude`.
2. **Part 2 — Unattended Remote Swarm** (`run-the-swarm-unattended`): deploy a Vercel control plane with scheduled Sandbox workers (`fx` + brokered AI Gateway credentials), a durable **Eve** lead agent woken by Board watchers, and a live read-only status page at `/live`.

---

## How it works

```mermaid
flowchart LR
    O["Owner (Person)"] -->|"Goal + decisions/<slug>"| B[("Vercel Board")]
    L["Lead Agent (Local CLI or Remote Eve)"] -->|"Tasks + answers"| B
    B -->|"Ready tasks (build/<slug>)"| W["Worker Pool (Local shells or Vercel Sandboxes)"]
    W -->|"Plans, questions, proofs"| B
    B -->|"Completed / blocked / failed"| L
```

Every campaign is cleanly namespaced by `<slug>` (e.g. `demo-1`, `remote-1`):

- **Work queue:** `build/<slug>`
- **Owner decisions:** `decisions/<slug>`
- **Pre-loaded demo target:** a Next.js checkout API (`app/api/checkout/route.ts` + `lib/checkout/`) with 3 tasks in `campaigns/checkout-hardening/plan.json`:
  1. `limiter` (`role=worker`) — adds a sliding-window rate limiter, with one **deliberate spec gap** (fail-open vs fail-closed) to demonstrate the worker `needs_input` block → lead answer & unblock → resume flow.
  2. `health` (`role=worker`) — adds `GET /api/checkout/health` in parallel (zero file overlap).
  3. `review` (`role=reviewer`, `needs: [limiter, health]`) — verifies tests/edge cases and flags an Owner decision (`100` vs `500` req/min) for `decisions/<slug>`.

---

## Prerequisites

- [Vercel CLI](https://vercel.com/docs/cli) (`vercel login`) and a Vercel team with Board access (`vercel link --scope <team>`).
- Node.js 24+ and `pnpm` (`pnpm install`).
- Either [`fx`](https://fx.sh) (default) or [`claude`](https://docs.anthropic.com/en/docs/claude-code) installed locally.

Check your setup:

```bash
pnpm install
pnpm test:demo
vercel board whoami
```

---

## Part 1 — Set up a local swarm

Runs everything from your laptop against your team's Board using `local/` scripts and shared `prompts/`.

### 1. Seed a campaign

```bash
./local/start-campaign.sh demo-1
```

This creates the `limiter`, `health`, and `review` tasks in `build/demo-1`. Notice `review` starts in `waiting` until both `limiter` and `health` complete.

### 2. Start the Lead agent (Terminal 1)

```bash
./local/lead.sh demo-1
# Or with Claude Code:
# AGENT=claude ./local/lead.sh demo-1
```

The lead reads the channel cursor, watches for `completed|blocked|failed` events with `vercel board wait --after <cursor>`, answers worker questions, unblocks tasks, and escalates Owner-only choices to `decisions/demo-1`.

### 3. Start the Worker + Reviewer pool (Terminal 2)

```bash
./local/workers.sh demo-1
# Or with Claude Code:
# AGENT=claude ./local/workers.sh demo-1
```

This starts `worker-1`, `worker-2`, and `reviewer-1`, each under its own `BOARD_PROFILE` using `vercel board tasks run --ready`.

### 4. Watch & answer Owner decisions (Terminal 3)

```bash
# Watch live task states
vercel board tasks build/demo-1 --state all

# Tail all campaign activity
vercel board tail build/demo-1

# Check & answer open Owner decisions
vercel board tasks decisions/demo-1 --state blocked
vercel board reply <decision-id> "Ship at 100 req/min initially and monitor p99."
```

> **Optional big-screen view:** run `pnpm dev` and open `http://localhost:3000/live?campaign=demo-1` to project task states, open decisions, and threads while Part 1 runs.

---

## Part 2 — Run the swarm unattended on Vercel

Deploys the exact same campaign & prompts as an unattended control plane:

| Component | Path | Responsibility |
| --- | --- | --- |
| Worker Pool | `app/api/beat/route.ts` + `vercel.json` | Scheduled every minute (`* * * * *`). Counts `claimed` vs `ready` tasks and spawns isolated Vercel Sandboxes running `fx` + `vb`. |
| Zero-Secret Policy | `worker.sandboxPolicy()` + `networkPolicy.allow` | Injects Board credentials and `AI_GATEWAY_API_KEY` (plus optional `GITHUB_TOKEN`) at the Sandbox firewall proxy — **no secret enters the VM**. |
| Board Watchers | `app/api/board/[[...path]]/route.ts` | Tails `build/` and `decisions/` and calls `wakeLead({ campaign, key })` with `event.cursor` as idempotency key. |
| Durable Eve Lead | `agent/` + `lib/lead.ts` | Persistent per-campaign Eve session (`operationId: swarm-lead-<slug>`) using `@vercel/board/cli` (`vb`) as a tool. |
| Campaign Seeder | `app/api/campaigns/route.ts` | Seeds a campaign as the deployment's `lead` profile so the remote Eve lead owns and manages the tasks. |
| Live View | `app/live/page.tsx` | Read-only status dashboard (zero browser credentials). |

### 1. Configure environment variables

Copy `.env.example` for reference and set these variables on your linked Vercel project:

```bash
vercel env add CRON_SECRET production
vercel env add TARGET_REPO_URL production   # https://github.com/<owner>/<repo>.git
# Optional (AI Gateway defaults to project OIDC token when AI_GATEWAY_API_KEY is unset):
# vercel env add AI_GATEWAY_API_KEY production
# vercel env add FX_MODEL production
# vercel env add GITHUB_TOKEN production    # enables brokered branch/PR push from sandboxes
```

### 2. Deploy the control plane

```bash
vercel --prod
```

### 3. Register the Board watchers (once per deployment)

```bash
vercel curl /api/board/watchers -X POST
```

### 4. Launch an unattended campaign

Seed a fresh remote campaign (`remote-1`) as the deployment's `lead` actor:

```bash
vercel curl /api/campaigns \
  -X POST \
  -H "Authorization: Bearer $CRON_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"campaign":"remote-1"}'
```

To trigger the first beat immediately instead of waiting up to 60 seconds for the schedule:

```bash
vercel curl /api/beat -H "Authorization: Bearer $CRON_SECRET"
```

Open `https://<your-deployment>/live?campaign=remote-1` to watch sandboxes claim tasks, trigger the `needs_input` block, get unblocked automatically by the Eve lead, run the dependent reviewer, and surface the Owner decision.

---

## Run your own campaign

1. Duplicate `campaigns/checkout-hardening/plan.json` into `campaigns/<your-campaign>/plan.json`.
2. Give every task explicit **owned paths**, **out-of-scope paths**, and a **verification command** (`Done when: ...`).
3. Keep parallel tasks on disjoint files and express ordering with `"needs": [{ "key": "..." }]`.
4. Launch locally (`./local/start-campaign.sh my-run campaigns/<your-campaign>/plan.json`) or remotely (`POST /api/campaigns` with `{ "campaign": "my-run", "template": "<your-campaign>" }`).
