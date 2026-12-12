"""Automated unit + HTTP smoke tests for fetch-agent/."""

from __future__ import annotations

import asyncio
import io
import json
import os
import threading
import time
import unittest
from contextlib import redirect_stdout
from http.server import BaseHTTPRequestHandler, HTTPServer
from types import SimpleNamespace
from unittest.mock import patch

import agent
import fetch_users_ping


ORCHESTRATE_RESPONSE = {
    "planId": "11111111-2222-3333-4444-555555555555",
    "plan": {
        "university": "imperial",
        "title": "BUCS Nationals Trip",
        "event_date": "2027-03-13",
        "headcount": 15,
        "readiness_status": "ACTION_REQUIRED",
        "compliance_flags": [
            {"id": "c", "title": "Room booking", "dueDate": "2027-03-08", "leadTimeWorkingDays": 5},
            {"id": "a", "title": "Event Budget required", "dueDate": "2027-03-01", "leadTimeWorkingDays": 10},
            {"id": "b", "title": "Activity Proposal", "dueDate": "2027-03-01", "leadTimeWorkingDays": 10},
            {"id": "d", "title": "Late thing", "dueDate": "2027-03-10", "leadTimeWorkingDays": 3},
            {"id": "e", "title": "Info only", "dueDate": None, "leadTimeWorkingDays": None},
        ],
    },
    "paymentRouting": {
        "route": "Purchase Order",
        "warning": "Students are not authorised to sign supplier contracts on behalf of the Union.",
    },
    "riskItems": [
        {"hazard": "Road travel", "controls": "Two licensed drivers"},
        {"hazard": "Injury", "controls": "First aider present"},
        {"hazard": "Third", "controls": "should not appear"},
    ],
    "budgetItems": [
        {"item_type": "expense", "amount_gbp": 800},
        {"item_type": "income", "amount_gbp": 525},
    ],
    "telemetry": {"provider": "nebius-token-factory", "model": "test-model", "latencyMs": 1234, "tokensPerSec": 88.5},
}


class _MockServer:
    def __init__(self) -> None:
        self.ingest_calls: list[dict] = []
        self.llm_calls: list[dict] = []
        self.orchestrate_calls: list[dict] = []
        parent = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args) -> None:
                return

            def do_POST(self) -> None:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length).decode("utf-8")
                body = json.loads(raw or "{}")

                if self.path == "/api/v1/public/users":
                    parent.ingest_calls.append(
                        {
                            "ingest_key": self.headers.get("X-MS-Ingest-Key"),
                            "body": body,
                            "raw": raw,
                        }
                    )
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(b'{"ok": true}')
                    return

                if self.path == "/v1/chat/completions":
                    parent.llm_calls.append(
                        {
                            "auth": self.headers.get("Authorization"),
                            "body": body,
                        }
                    )
                    reply = {
                        "model": body.get("model"),
                        "choices": [
                            {
                                "message": {
                                    "content": "Found 2 direct flights and prepared booking options."
                                }
                            }
                        ],
                    }
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps(reply).encode("utf-8"))
                    return

                if self.path == "/api/orchestrate":
                    parent.orchestrate_calls.append(body)
                    if body.get("rawInput") == "trigger-500":
                        self.send_response(503)
                        self.send_header("Content-Type", "application/json")
                        self.end_headers()
                        self.wfile.write(b'{"error": "LLM not configured"}')
                        return
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps(ORCHESTRATE_RESPONSE).encode("utf-8"))
                    return

                self.send_response(404)
                self.end_headers()

        self._server = HTTPServer(("127.0.0.1", 0), Handler)
        self.base_url = f"http://127.0.0.1:{self._server.server_address[1]}"
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()


class FetchAgentSmokeTests(unittest.TestCase):
    def setUp(self) -> None:
        agent.reset_history()
        self.mock = _MockServer()
        self._orig_env = dict(os.environ)
        os.environ["NEBIUS_API_KEY"] = "test-nebius-key"
        os.environ["NEBIUS_BASE_URL"] = f"{self.mock.base_url}/v1"
        os.environ["NEBIUS_MODEL_ID"] = "meta-llama/Meta-Llama-3.1-8B-Instruct"

        os.environ["WEB_APP_URL"] = self.mock.base_url
        os.environ["MS_USERS_ENDPOINT"] = f"{self.mock.base_url}/api/v1/public/users"
        os.environ["MS_PROJECT_ID"] = "proj_fetch_smoke"
        os.environ["MS_INGEST_KEY"] = "test-ingest-key"

    def tearDown(self) -> None:
        self.mock.close()
        os.environ.clear()
        os.environ.update(self._orig_env)

    def test_end_to_end_readiness_pack_and_telemetry(self) -> None:
        sender = "agent1qtestuser0001"
        reply = asyncio.run(
            agent.handle_user_query(
                "15 judoka to BUCS Nationals March 13-14, hotel + minibus, £800 total spend",
                sender=sender,
                sla_seconds=5.0,
            )
        )
        self.assertTrue(reply.startswith("**Society Ops Autopilot (Imperial & Exeter)**"))
        self.assertIn("ACTION REQUIRED", reply)
        self.assertIn("Imperial College Union", reply)
        # Top 3 deadlines, soonest first; the 4th dated flag and the undated one are excluded.
        self.assertLess(reply.index("Event Budget required"), reply.index("Room booking"))
        self.assertNotIn("Late thing", reply)
        self.assertNotIn("Info only", reply)
        self.assertIn("Purchase Order", reply)
        self.assertIn("not authorised to sign supplier contracts", reply)
        # Break-even: income 525 / 15 = £35/head; 800 / 35 -> 23 attendees.
        self.assertIn("break-even at 23 paying attendees", reply)
        self.assertIn("Road travel: Two licensed drivers", reply)
        self.assertIn("Injury: First aider present", reply)
        self.assertNotIn("should not appear", reply)
        self.assertIn("Model: test-model | 1234ms | 88.5 tok/s", reply)
        self.assertIn(f"{self.mock.base_url}/plan/11111111-2222-3333-4444-555555555555", reply)

        self.assertEqual(self.mock.orchestrate_calls[0]["university"], "imperial")
        self.assertEqual(self.mock.orchestrate_calls[0]["mode"], "plan")

        self.assertEqual(len(self.mock.ingest_calls), 1)
        ping = self.mock.ingest_calls[0]
        self.assertNotIn(sender, ping["raw"])
        self.assertEqual(ping["ingest_key"], "test-ingest-key")
        self.assertEqual(ping["body"]["channel"], "fetch")
        self.assertTrue(ping["body"]["hashed_person_id"].startswith("u_"))

    def test_university_and_mode_detection(self) -> None:
        from society_ops import detect_mode, detect_university

        self.assertEqual(detect_university("180 guests, FIXR tickets, Exeter Guild charity ball"), "exeter")
        self.assertEqual(detect_university("ICU minibus to BUCS"), "imperial")
        self.assertEqual(detect_university("a quiet movie night"), "imperial")  # default
        chat = "Treasurer: ok so the trip\nPresident: yes 18 people\nSecretary: do we tell the union"
        self.assertEqual(detect_mode(chat), "chat_extract")
        self.assertEqual(detect_mode("15 judoka to BUCS Nationals: hotel"), "plan")

    def test_exeter_detected_in_request(self) -> None:
        asyncio.run(
            agent.handle_user_query(
                "Exeter Guild charity ball, 180 guests", sender="agent1qx", sla_seconds=5.0, track_usage=False
            )
        )
        self.assertEqual(self.mock.orchestrate_calls[0]["university"], "exeter")

    def test_orchestrator_error_returns_branded_fallback(self) -> None:
        reply = asyncio.run(
            agent.handle_user_query("trigger-500", sender="agent1qerr", sla_seconds=5.0, track_usage=False)
        )
        self.assertIn("Temporary Tool Error", reply)
        self.assertIn("Society Ops Autopilot (Imperial & Exeter)", reply)
        self.assertIn("status: fallback_error", reply)

    def test_missing_web_app_url_is_handled(self) -> None:
        os.environ["WEB_APP_URL"] = ""
        reply = asyncio.run(agent.handle_user_query("anything", sender="agent1qn", sla_seconds=5.0, track_usage=False))
        self.assertIn("status: fallback_error", reply)

    def test_session_control_frames_extract_empty_text_and_skip_telemetry(self) -> None:
        frames = [
            SimpleNamespace(type="start-session"),
            SimpleNamespace(type="end-session"),
            SimpleNamespace(type="text", text="   "),
        ]
        self.assertEqual(agent.extract_user_text(frames), "")
        reply = asyncio.run(agent.handle_user_query("   ", sender="agent1qempty", track_usage=True))
        self.assertEqual(reply, "")
        self.assertEqual(self.mock.ingest_calls, [])

    def test_placeholder_seed_detection(self) -> None:
        self.assertTrue(agent.is_placeholder_seed(""))
        self.assertTrue(agent.is_placeholder_seed("replace-with-a-unique-random-seed-phrase"))
        self.assertFalse(agent.is_placeholder_seed("9f86d081884c7d659a2feaa0c55ad015"))

    def test_sla_timeout_guard_returns_fast_fallback(self) -> None:
        async def slow_worker(_prompt: str) -> dict:
            await asyncio.sleep(2.0)
            return {"text": "too late", "model": "slow", "latency_ms": 2000}

        started = time.perf_counter()
        reply = asyncio.run(
            agent.handle_user_query(
                "Slow request",
                sender="agent1qslowtest",
                sla_seconds=0.15,
                worker=slow_worker,
                track_usage=False,
            )
        )
        elapsed = time.perf_counter() - started
        self.assertLess(elapsed, 0.8)
        self.assertIn("Fast Fallback (SLA Guard Triggered)", reply)
        self.assertIn("status: fallback_timeout", reply)

    def test_telemetry_never_raises_on_network_failure(self) -> None:
        with patch("urllib.request.urlopen", side_effect=OSError("unreachable")) as request:
            fetch_users_ping._post_ping("agent1qunreachable")
        request.assert_called_once()

    def test_local_test_cli_does_not_track(self) -> None:
        output = io.StringIO()
        with (
            patch("sys.argv", ["agent.py", "--local-test", "BUCS trip, £800 spend"]),
            redirect_stdout(output),
        ):
            agent.main()
        self.assertIn("**Society Ops Autopilot (Imperial & Exeter)**", output.getvalue())
        self.assertEqual(len(self.mock.orchestrate_calls), 1)
        self.assertEqual(self.mock.ingest_calls, [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
