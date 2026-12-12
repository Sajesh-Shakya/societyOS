"""
Society Ops Autopilot specialist task for the ASI:One agent (PRD-2).

Calls the deployed Next.js web app (POST {WEB_APP_URL}/api/orchestrate), which runs the
deterministic Imperial / Exeter rules engine plus Nebius generation, and formats a scannable
readiness pack. Pure-stdlib so it adds no dependencies.
"""

from __future__ import annotations

import json
import math
import os
import re
import urllib.error
import urllib.request
from typing import Any

AGENT_DISPLAY_NAME = "Society Ops Autopilot (Imperial & Exeter)"
ORCHESTRATE_TIMEOUT_SECONDS = 12.0

_EXETER = re.compile(r"\b(exeter|guild|fixr|my\.exeterguild)\b", re.I)
_IMPERIAL = re.compile(r"\b(imperial|icu|union|eactivities|bucs|sums)\b", re.I)
_CHAT_LINE = re.compile(r"^\s*\[?[A-Za-z][\w .'-]{0,30}\]?\s*:\s*\S", re.M)


def detect_university(text: str) -> str:
    """'exeter' if the message points at Exeter more than Imperial; 'imperial' by default."""
    exeter_hits = len(_EXETER.findall(text))
    imperial_hits = len(_IMPERIAL.findall(text))
    return "exeter" if exeter_hits > imperial_hits else "imperial"


def detect_mode(text: str) -> str:
    """Treat a multi-line message with 'Name: text' lines as a pasted committee chat."""
    return "chat_extract" if len(_CHAT_LINE.findall(text)) >= 3 else "plan"


def web_app_url() -> str:
    url = os.getenv("WEB_APP_URL", "").strip().rstrip("/")
    if not url:
        raise RuntimeError("WEB_APP_URL is not set")
    return url


def call_orchestrate(prompt: str, *, base_url: str | None = None, timeout: float = ORCHESTRATE_TIMEOUT_SECONDS) -> dict[str, Any]:
    """Blocking POST to /api/orchestrate. Raises RuntimeError with the server's message on failure."""
    base = (base_url or web_app_url()).rstrip("/")
    body = json.dumps(
        {"university": detect_university(prompt), "rawInput": prompt, "mode": detect_mode(prompt)}
    ).encode("utf-8")
    req = urllib.request.Request(
        f"{base}/api/orchestrate",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = json.loads(exc.read().decode("utf-8")).get("error", "")
        except Exception:
            pass
        raise RuntimeError(f"Orchestrator HTTP {exc.code}: {detail or 'request failed'}") from exc


def _gbp(value: float) -> str:
    return f"£{value:,.0f}" if float(value).is_integer() else f"£{value:,.2f}"


def break_even_summary(budget_items: list[dict[str, Any]], headcount: int) -> str:
    expense = sum(float(i.get("amount_gbp", 0)) for i in budget_items if i.get("item_type") == "expense")
    income = sum(float(i.get("amount_gbp", 0)) for i in budget_items if i.get("item_type") == "income")
    if headcount > 0 and income > 0:
        price = income / headcount
        needed = math.ceil(expense / price)
        return (
            f"Expenses {_gbp(expense)} vs planned income {_gbp(income)} "
            f"(~{_gbp(price)}/head): break-even at {needed} paying attendees of {headcount} expected."
        )
    return f"Expenses {_gbp(expense)}; no member income planned, so the society must fund the full amount."


def _fmt_date(iso: str | None) -> str:
    return iso or "date TBC"


def format_readiness_pack(data: dict[str, Any], web_app: str) -> str:
    plan = data["plan"]
    telemetry = data.get("telemetry") or {}
    uni_name = "Imperial College Union" if plan["university"] == "imperial" else "Exeter Students' Guild"
    status = "ACTION REQUIRED" if plan["readiness_status"] == "ACTION_REQUIRED" else "READY"

    dated = sorted(
        (f for f in plan["compliance_flags"] if f.get("dueDate")),
        key=lambda f: f["dueDate"],
    )[:3]
    if dated:
        deadlines = "\n".join(
            f"{i}. **{f['dueDate']}**: {f['title']} ({f['leadTimeWorkingDays']} working days before the event)"
            for i, f in enumerate(dated, start=1)
        )
    else:
        deadlines = "No dated submissions needed. " + (
            "Add an event date to compute deadlines." if not plan.get("event_date") else "Nothing blocks this event."
        )

    routing = data.get("paymentRouting") or {}
    route_line = f"**Payment route:** {routing['route']}" + (f". {routing['warning']}" if routing.get("warning") else "") if routing else ""

    controls = "\n".join(
        f"- {r['hazard']}: {r['controls']}" for r in (data.get("riskItems") or [])[:2]
    ) or "- No risk controls generated."

    tps = telemetry.get("tokensPerSec")
    telemetry_line = (
        f"Model: {telemetry.get('model', 'unknown')} | {telemetry.get('latencyMs', '?')}ms | "
        f"{tps if tps is not None else 'n/a'} tok/s"
    )
    if telemetry.get("provider") and telemetry["provider"] != "nebius-token-factory":
        telemetry_line += f" ({telemetry['provider']})"

    return "\n".join(
        [
            f"**{AGENT_DISPLAY_NAME}**",
            "",
            f"**Readiness:** {status} · **University:** {uni_name}",
            f"**Event:** {plan['title']} ({_fmt_date(plan.get('event_date'))})",
            "",
            "**Top deadlines**",
            deadlines,
            "",
            route_line,
            "",
            f"**Break-even:** {break_even_summary(data.get('budgetItems') or [], int(plan.get('headcount') or 0))}",
            "",
            "**Top risk controls**",
            controls,
            "",
            f"`{telemetry_line}`",
            "",
            f"**Live workspace & WhatsApp FAQ simulator:** {web_app}/plan/{data['planId']}",
        ]
    ).replace("\n\n\n", "\n\n")
