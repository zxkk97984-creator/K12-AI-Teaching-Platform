"""In-process low-latency pub/sub hub for active teaching runs.

The database lease and ``AgentRun`` row remain the durable source of truth for
cross-process workers, reconnects and cancellation. When the API process runs
its in-process teaching worker, this hub wakes active SSE streams immediately
on every text delta or stage status update without waiting for DB polling.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field


@dataclass(frozen=True)
class LiveRunSnapshot:
    version: int
    draft: str | None
    draft_set: bool
    progress_label: str | None
    terminal: bool


@dataclass
class _RunChannel:
    version: int = 0
    draft: str | None = None
    draft_set: bool = False
    progress_label: str | None = None
    terminal: bool = False
    waiters: set[asyncio.Event] = field(default_factory=set)

    def snapshot(self) -> LiveRunSnapshot:
        return LiveRunSnapshot(
            version=self.version,
            draft=self.draft,
            draft_set=self.draft_set,
            progress_label=self.progress_label,
            terminal=self.terminal,
        )

    def notify(self) -> None:
        for waiter in list(self.waiters):
            waiter.set()


class RunStreamHub:
    """Process-local fan-out from teaching workers to browser SSE streams."""

    def __init__(self) -> None:
        self._channels: dict[str, _RunChannel] = {}

    def _channel(self, run_id: str) -> _RunChannel:
        channel = self._channels.get(run_id)
        if channel is None:
            channel = _RunChannel()
            self._channels[run_id] = channel
        return channel

    def get_live_state(self, run_id: str) -> LiveRunSnapshot | None:
        channel = self._channels.get(run_id)
        return channel.snapshot() if channel is not None else None

    def publish_draft(self, run_id: str, draft: str | None) -> None:
        channel = self._channel(run_id)
        if channel.terminal:
            return
        if channel.draft_set and channel.draft == draft:
            return
        channel.draft = draft
        channel.draft_set = True
        if draft:
            channel.progress_label = None
        channel.version += 1
        channel.notify()

    def publish_status(self, run_id: str, label: str | None) -> None:
        channel = self._channel(run_id)
        if channel.terminal:
            return
        if channel.progress_label == label:
            return
        channel.progress_label = label
        channel.version += 1
        channel.notify()

    def publish_terminal(self, run_id: str) -> None:
        channel = self._channels.get(run_id)
        if channel is None:
            return
        channel.draft = None
        channel.draft_set = True
        channel.progress_label = None
        channel.terminal = True
        channel.version += 1
        channel.notify()
        if not channel.waiters:
            self._channels.pop(run_id, None)

    @asynccontextmanager
    async def subscribe(self, run_id: str) -> AsyncIterator[asyncio.Event]:
        channel = self._channel(run_id)
        waiter = asyncio.Event()
        channel.waiters.add(waiter)
        try:
            yield waiter
        finally:
            channel.waiters.discard(waiter)
            if not channel.waiters and channel.terminal:
                self._channels.pop(run_id, None)


run_stream_hub = RunStreamHub()
