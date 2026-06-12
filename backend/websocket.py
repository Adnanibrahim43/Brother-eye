"""
WebSocket connection manager with broadcast and per-client messaging.
Supports progress events during scraping / matching pipelines.
"""

from __future__ import annotations

import json
import logging
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)
        logger.info("WebSocket connected. Total: %d", len(self.active))

    def disconnect(self, ws: WebSocket) -> None:
        self.active = [c for c in self.active if c is not ws]
        logger.info("WebSocket disconnected. Total: %d", len(self.active))

    async def send(self, ws: WebSocket, event: str, data: Any = None) -> None:
        """Send a typed event to a single client."""
        try:
            await ws.send_text(json.dumps({"event": event, "data": data}))
        except Exception:
            self.disconnect(ws)

    async def broadcast(self, event: str, data: Any = None) -> None:
        """Broadcast a typed event to all connected clients."""
        if not self.active:
            return
        payload = json.dumps({"event": event, "data": data})
        dead: list[WebSocket] = []
        for ws in self.active:
            try:
                await ws.send_text(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


# Singleton used across the app
manager = ConnectionManager()
