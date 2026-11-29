"""V4 phase 4: the inspector API is owner-scoped, admin-readable and text-free."""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass

import pytest

from app.integrations.knodo.fixture import teaching_response_payload
from app.integrations.knodo.operations import Operation
from app.integrations.knodo.types import GatewayResult, GatewayStatus, GatewayUsage
from app.jobs import teaching_worker
from app.modules.identity.models import UserRole
from app.modules.teaching.service import create_free_session, create_turn
from tests.identity_helpers import create_synthetic_user, login
from tests.teaching_helpers import create_app_client, teaching_settings

SENTINEL = "哨兵-CTX-API-9137"


class CaptureGateway:
    def continuation_scope(self, *_args, **_kwargs):
        return None

    async def invoke(self, operation: Operation, request: dict, **_kwargs) -> GatewayResult:
        payload = teaching_response_payload(Operation(operation), request)
        payload["source_refs"] = []
        payload["evidence_refs"] = []
        payload["action"] = None
        payload["followup_question"] = None
        return GatewayResult(
            invocation_id=str(uuid.uuid4()),
            operation=Operation(operation),
            mode="fixture",
            status=GatewayStatus.OK,
            output=payload,
            error=None,
            usage=GatewayUsage(input_bytes=1, output_bytes=1, duration_ms=1, upstream_calls=1),
            remote_metadata={
                "provider": "fixture",
                "usage": {"input_tokens": 12, "output_tokens": 3},
            },
            fixture=True,
        )


@dataclass(frozen=True)
class Turn:
    user: object
    run_id: uuid.UUID


async def _run_for(settings, db, username: str) -> Turn:
    user = await create_synthetic_user(settings, username=username, password="synthetic-pass-1")
    session = await create_free_session(db, settings=settings, user=user)
    run, _created = await create_turn(
        db,
        user=user,
        session=session,
        operation=Operation.TEACH_TURN.value,
        message=SENTINEL,
        idempotency_key=f"ctx-api-{username}",
    )
    assert await teaching_worker.execute_run(settings, CaptureGateway(), str(run.id)) == "SUCCEEDED"
    return Turn(user=user, run_id=run.id)


@pytest.mark.asyncio
async def test_owner_reads_their_trace_without_any_text(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    turn = await _run_for(settings, content_session, "ctx.api.owner")

    client = create_app_client(settings)
    async with client:
        assert (await login(client, "ctx.api.owner", "synthetic-pass-1")).status_code == 200
        response = await client.get(f"/api/v1/agent-runs/{turn.run_id}/context")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["notice"].startswith("只记录统计")
        assert body["sections"] and body["decision"] and body["budget"]
        assert body["decision"]["builder_mode"] == "shadow"
        serialized = json.dumps(body, ensure_ascii=False)
        assert SENTINEL not in serialized

        missing = await client.get(f"/api/v1/agent-runs/{uuid.uuid4()}/context")
        assert missing.status_code == 404


@pytest.mark.asyncio
async def test_another_student_cannot_read_the_trace(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    turn = await _run_for(settings, content_session, "ctx.api.first")
    await create_synthetic_user(settings, username="ctx.api.second", password="synthetic-pass-1")

    client = create_app_client(settings)
    async with client:
        assert (await login(client, "ctx.api.second", "synthetic-pass-1")).status_code == 200
        response = await client.get(f"/api/v1/agent-runs/{turn.run_id}/context")
        assert response.status_code == 404


@pytest.mark.asyncio
async def test_admin_sees_coverage_without_student_identity(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    await _run_for(settings, content_session, "ctx.api.admin.student")
    await create_synthetic_user(
        settings,
        username="ctx.api.admin",
        password="synthetic-pass-1",
        role=UserRole.ADMIN,
        stage=None,
        grade=None,
    )

    client = create_app_client(settings)
    async with client:
        assert (await login(client, "ctx.api.admin", "synthetic-pass-1")).status_code == 200
        response = await client.get("/api/v1/admin/ai/context-traces?limit=10")
        assert response.status_code == 200, response.text
        body = response.json()
        assert body["items"]
        assert set(body["coverage"]) == {"runs", "traces", "missing"}
        assert set(body["latency"]) == {"samples", "p50_ms", "p95_ms"}
        serialized = json.dumps(body, ensure_ascii=False)
        assert SENTINEL not in serialized
        assert "ctx.api.admin.student" not in serialized


@pytest.mark.asyncio
async def test_student_cannot_use_the_admin_endpoint(content_session, test_settings) -> None:
    settings = teaching_settings(test_settings)
    await create_synthetic_user(settings, username="ctx.api.notadmin", password="synthetic-pass-1")
    client = create_app_client(settings)
    async with client:
        assert (await login(client, "ctx.api.notadmin", "synthetic-pass-1")).status_code == 200
        response = await client.get("/api/v1/admin/ai/context-traces")
        assert response.status_code == 403
