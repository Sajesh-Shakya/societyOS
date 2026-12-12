# PRD-2: Fetch.ai `ASI:One` Specialist Orchestrator Agent (`fetch-agent/`)

## Objective
Implement `run_specialist_task()` inside `nerdconf/shipmas-starter/fetch-agent/` so committee officers and judges can hire the agent directly inside `ASI:One` (`https://asi1.ai/ai/<handle>`), execute a real multi-step compliance + planning workflow in `<15s`, and receive a structured readiness pack + live Supabase permalink.

## Requirements (From Fetch.ai Playbook)
1. **Immediate Ack + 15s SLA Guard:** `agent.py` must emit `ChatAcknowledgement` immediately on `ChatMessage` receipt and wrap `run_specialist_task()` in `asyncio.wait_for(..., timeout=15.0)`.
2. **Direct Orchestration Call:** `run_specialist_task(prompt: str)` sends `POST ${WEB_APP_URL}/api/orchestrate` (with `timeout=12.0`), auto-detecting `'exeter'` vs `'imperial'` from the user's message (defaulting to `'imperial'` if unspecified).
3. **Telemetry Hook:** Call `ping_fetch_user(sender)` from `fetch_users_ping.py` (`channel="fetch"`, HMAC-SHA256 `hashed_person_id`) on every real session without logging raw addresses.
4. **Scannable Output Format:** Always begin the reply with the agent's explicit name (`**Society Ops Autopilot (Imperial & Exeter)**`) so judges verify it did not fall through to general chat, followed by:
   - Readiness status (`ACTION REQUIRED` / `READY`) & detected university
   - Top 3 deterministic Union/Guild deadlines & payment route
   - Break-even summary & top 2 risk controls
   - Nebius runtime telemetry line (`Model: <id> | <ms>ms | <tok/s> tok/s`)
   - Live shareable workspace & WhatsApp FAQ simulator URL: `${WEB_APP_URL}/plan/${planId}`
