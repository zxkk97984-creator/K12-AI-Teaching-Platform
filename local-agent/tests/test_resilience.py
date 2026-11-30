from __future__ import annotations

import json
import subprocess
import sys
import threading
import time

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.service import probe_runtime_version
from tests.conftest import auth_headers, final_turn, invoke_body, load_payload, run_log


def _post_in_thread(client, body, holder, key):
    holder[key] = client.post("/v1/invocations", json=body, headers=auth_headers())


def test_worker_child_receives_only_approved_variables(client, monkeypatch):
    excluded = ("DATABASE_URL", "POSTGRES_DEV_PASSWORD", "APP_SESSION_SECRET", "LOCAL_AGENT_TOKEN")
    for key in excluded:
        monkeypatch.setenv(key, "synthetic-secret")
    monkeypatch.setenv("OPENCODE_GO_API_KEY", "synthetic-model-key")
    monkeypatch.setenv("PYTHONPATH", "synthetic-inherited-path")
    launcher = client.app.state.service.launcher
    launcher.settings = launcher.settings.model_copy(update={"fake_worker_script": None})
    child = subprocess.run(
        [
            sys.executable,
            "-c",
            "import json,os;print(json.dumps(sorted(os.environ)))",
        ],
        env=launcher._env(),
        capture_output=True,
        text=True,
        check=True,
    )
    names = json.loads(child.stdout)
    assert not set(excluded).intersection(names)
    assert "OPENCODE_GO_API_KEY" in names and "DSH_HOME" in names
    assert "synthetic-inherited-path" not in launcher._env()["PYTHONPATH"]


@pytest.mark.parametrize(
    ("exit_code", "stdout", "expected"),
    [
        (0, "0.2.2-rc.2\n", ("0.2.2-rc.2", "OK")),
        (0, "", (None, "VERSION_UNRECOGNIZED")),
        (1, "0.2.2-rc.2\n", (None, "RUNTIME_UNAVAILABLE")),
    ],
)
def test_runtime_version_probe_uses_isolated_home(service_env, monkeypatch, exit_code, stdout,
                                                 expected):
    settings = get_settings()

    def run(args, *, env, **kwargs):
        assert args == [str(settings.dsh_bin), "--version"]
        assert env["DSH_HOME"] == str(settings.dsh_home)
        assert not {"LOCAL_AGENT_TOKEN", "DATABASE_URL", "OPENCODE_GO_API_KEY"}.intersection(env)
        return subprocess.CompletedProcess(args, exit_code, stdout)

    monkeypatch.setattr(subprocess, "run", run)
    assert probe_runtime_version(settings) == expected


def test_unavailable_runtime_reports_not_ready(client):
    client.app.state.service.runtime_probe = "RUNTIME_UNAVAILABLE"
    ready = client.get("/health/ready")
    assert ready.status_code == 503
    assert ready.json()["runtime_probe"] == "RUNTIME_UNAVAILABLE"


def test_cancel_running_invocation(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "5000")
    monkeypatch.setenv("K12_FAKE_PHASE", "running")

    holder: dict = {}
    thread = threading.Thread(
        target=_post_in_thread,
        args=(client, invoke_body(payload, invocation_id="inv-cancel"), holder, "response"),
    )
    thread.start()
    time.sleep(1.0)
    cancel = client.post("/v1/invocations/inv-cancel/cancel", headers=auth_headers())
    assert cancel.status_code == 202, cancel.text
    assert cancel.json()["status"] == "CANCEL_REQUESTED"
    thread.join(timeout=30)
    assert not thread.is_alive()

    response = holder["response"]
    assert response.status_code == 200
    assert response.json()["status"] == "CANCELLED"
    assert response.json()["error"]["code"] == "CALL_CANCELLED"

    fetched = client.get("/v1/invocations/inv-cancel", headers=auth_headers())
    assert fetched.status_code == 200
    assert fetched.json()["status"] == "CANCELLED"


def test_cancel_unknown_invocation_is_404(client):
    response = client.post("/v1/invocations/does-not-exist/cancel", headers=auth_headers())
    assert response.status_code == 404


def test_timeout_while_running_is_upstream_uncertain(client, monkeypatch, tmp_runs):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "5000")
    monkeypatch.setenv("K12_FAKE_PHASE", "running")
    body = invoke_body(payload, invocation_id="inv-timeout", timeout_ms=1000)
    started = time.monotonic()
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    elapsed = time.monotonic() - started
    assert response.status_code == 200
    assert response.json()["status"] == "UPSTREAM_UNCERTAIN"
    assert response.json()["error"]["code"] == "UPSTREAM_UNCERTAIN"
    assert elapsed < 20

    replay = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert replay.status_code == 200
    assert replay.json()["status"] == "UPSTREAM_UNCERTAIN"
    assert run_log(tmp_runs) == ["inv-timeout"]


def test_timeout_before_inference_is_runtime_unavailable(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "5000")
    monkeypatch.setenv("K12_FAKE_PHASE", "prepared")
    body = invoke_body(payload, invocation_id="inv-timeout-prepared", timeout_ms=1000)
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["status"] == "FAILED"
    assert response.json()["error"]["code"] == "RUNTIME_UNAVAILABLE"
    assert response.json()["error"]["retry_hint"] == "BACKOFF_IF_NOT_STARTED"


def test_worker_failure_while_running_is_uncertain(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_PHASE", "running")
    monkeypatch.setenv("K12_FAKE_OK", "0")
    body = invoke_body(payload, invocation_id="inv-worker-fail")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["status"] == "UPSTREAM_UNCERTAIN"


def test_model_failure_maps_to_upstream_codes(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", "")
    monkeypatch.setenv("K12_FAKE_FINISH", "error")
    monkeypatch.setenv("K12_FAKE_FAILURE_CODE", "MISSING_CREDENTIAL")
    body = invoke_body(payload, invocation_id="inv-auth")
    body["timeout_ms"] = 15000
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["status"] == "FAILED"
    assert response.json()["error"]["code"] == "UPSTREAM_AUTH"


def test_truncated_output_is_invalid_output(client, monkeypatch):
    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", "")
    monkeypatch.setenv("K12_FAKE_FINISH", "max-tokens")
    body = invoke_body(payload, invocation_id="inv-truncated")
    response = client.post("/v1/invocations", json=body, headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["error"]["code"] == "INVALID_OUTPUT"


def test_capacity_limit_returns_429(service_env, monkeypatch):
    monkeypatch.setenv("LOCAL_AGENT_CONCURRENCY", "1")
    monkeypatch.setenv("LOCAL_AGENT_QUEUE_WAIT_SECONDS", "0.05")
    from app.config import get_settings

    get_settings.cache_clear()
    from app.main import app

    payload = load_payload()
    monkeypatch.setenv("K12_FAKE_RESPONSE", json.dumps(final_turn(payload)))
    monkeypatch.setenv("K12_FAKE_DELAY_MS", "1500")
    holder: dict = {}
    with TestClient(app) as client:
        thread = threading.Thread(
            target=_post_in_thread,
            args=(client, invoke_body(payload, invocation_id="inv-busy"), holder, "first"),
        )
        thread.start()
        time.sleep(0.5)
        second = client.post(
            "/v1/invocations",
            json=invoke_body(payload, invocation_id="inv-rejected"),
            headers=auth_headers(),
        )
        thread.join(timeout=30)
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "LOCAL_CAPACITY"
    assert holder["first"].status_code == 200


def test_payload_limit_is_rejected(service_env, monkeypatch):
    monkeypatch.setenv("LOCAL_AGENT_MAX_PAYLOAD_BYTES", "1024")
    from app.config import get_settings

    get_settings.cache_clear()
    from app.main import app

    with TestClient(app) as client:
        response = client.post("/v1/invocations", json=invoke_body(), headers=auth_headers())
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_ledger_marks_abandoned_run_uncertain(tmp_path):
    from app.ledger import Ledger

    ledger = Ledger(tmp_path / "ledger.sqlite3")
    try:
        outcome, _ = ledger.admit(
            invocation_id="inv-abandoned",
            request_digest="digest",
            operation="TEACH_TURN",
            agent_key="tutor-primary",
            asset_revision="rev",
        )
        assert outcome == "new"
        ledger.mark_running("inv-abandoned", 1234)
        time.sleep(0.05)  # the sweep cutoff must be strictly after the last update
        swept = ledger.sweep_uncertain(0)
        assert swept == 1
        row = ledger.get("inv-abandoned")
        assert row is not None
        assert row["status"] == "UPSTREAM_UNCERTAIN"
        envelope = json.loads(row["envelope"])
        assert envelope["error"]["code"] == "UPSTREAM_UNCERTAIN"
        assert envelope["error"]["retry_hint"] == "NEW_ATTEMPT"
    finally:
        ledger.close()
