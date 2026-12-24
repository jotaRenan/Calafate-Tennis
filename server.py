#!/usr/bin/env python3
"""
Fast Calafate Tennis Tournament — Real-Time Sync & Static Server
Zero external dependencies (Python 3 stdlib only).

Features:
- Serves Monitor 1 (Admin Control Desk) at /
- Serves Monitor 2 (Broadcast TV Scoreboard) at /scoreboard.html
- Real-time Server-Sent Events (SSE) at /api/events for instant multi-monitor & LAN sync
- JSON state persistence to data/tournament-state.json
- Live connected client counter so Admin sees how many displays are synced
"""

import json
import os
import queue
import socket
import sys
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
STATE_FILE = DATA_DIR / "tournament-state.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)


class StateHub:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._state = self._load_from_disk()
        self._version = int(self._state.get("_version", 0)) if isinstance(self._state, dict) else 0
        self._clients: dict[int, dict] = {}
        self._next_client_id = 1

    def _load_from_disk(self):
        if STATE_FILE.exists():
            try:
                with STATE_FILE.open("r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception as exc:
                print(f"[warn] Could not read state file: {exc}", file=sys.stderr)
        return None

    def _save_to_disk(self, state: dict) -> None:
        tmp_path = STATE_FILE.with_suffix(".tmp")
        with tmp_path.open("w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, STATE_FILE)

    def get_state(self):
        with self._lock:
            return self._state

    def set_state(self, new_state: dict) -> dict:
        with self._lock:
            self._version += 1
            new_state["_version"] = self._version
            new_state["_updatedAt"] = int(time.time() * 1000)
            self._state = new_state
            self._save_to_disk(new_state)
            payload = json.dumps(
                {"type": "state", "state": new_state, "clients": self._client_counts_locked()},
                ensure_ascii=False,
            )
            dead_ids = []
            for cid, info in self._clients.items():
                try:
                    info["queue"].put_nowait(payload)
                except queue.Full:
                    dead_ids.append(cid)
            for cid in dead_ids:
                self._clients.pop(cid, None)
            return new_state

    def _client_counts_locked(self) -> dict:
        total = len(self._clients)
        scoreboards = sum(1 for c in self._clients.values() if c["role"] == "scoreboard")
        admins = sum(1 for c in self._clients.values() if c["role"] == "admin")
        return {"total": total, "scoreboards": scoreboards, "admins": admins}

    def get_client_counts(self) -> dict:
        with self._lock:
            return self._client_counts_locked()

    def subscribe(self, role: str):
        q: queue.Queue = queue.Queue(maxsize=32)
        with self._lock:
            cid = self._next_client_id
            self._next_client_id += 1
            self._clients[cid] = {"queue": q, "role": role}
            counts = self._client_counts_locked()
            self._broadcast_presence_locked(counts)
        return cid, q

    def unsubscribe(self, cid: int) -> None:
        with self._lock:
            if cid in self._clients:
                self._clients.pop(cid, None)
                counts = self._client_counts_locked()
                self._broadcast_presence_locked(counts)

    def _broadcast_presence_locked(self, counts: dict) -> None:
        payload = json.dumps({"type": "presence", "clients": counts}, ensure_ascii=False)
        for info in self._clients.values():
            try:
                info["queue"].put_nowait(payload)
            except queue.Full:
                pass


HUB = StateHub()


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


class TournamentHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def log_message(self, format, *args):
        # Keep console output clean and helpful
        sys.stdout.write(f"[http] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def end_headers(self):
        # Prevent stale caching during active tournament edits
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/state":
            state = HUB.get_state()
            self._send_json({"state": state, "clients": HUB.get_client_counts()})
            return

        if parsed.path == "/api/network":
            port = self.server.server_port
            lan_ip = get_lan_ip()
            self._send_json(
                {
                    "localUrl": f"http://localhost:{port}",
                    "scoreboardLocalUrl": f"http://localhost:{port}/scoreboard.html",
                    "lanUrl": f"http://{lan_ip}:{port}",
                    "scoreboardLanUrl": f"http://{lan_ip}:{port}/scoreboard.html",
                    "clients": HUB.get_client_counts(),
                }
            )
            return

        if parsed.path == "/api/events":
            role = "scoreboard" if "role=scoreboard" in parsed.query else "admin"
            self._handle_sse(role)
            return

        super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/state":
            try:
                content_length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(content_length)
                body = json.loads(raw.decode("utf-8"))
                state = body.get("state", body)
                if not isinstance(state, dict):
                    self._send_json({"error": "Invalid state payload"}, HTTPStatus.BAD_REQUEST)
                    return
                saved = HUB.set_state(state)
                self._send_json({"ok": True, "state": saved, "clients": HUB.get_client_counts()})
            except Exception as exc:
                self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return

        self._send_json({"error": "Not found"}, HTTPStatus.NOT_FOUND)

    def _send_json(self, payload: dict, status=HTTPStatus.OK) -> None:
        encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def _handle_sse(self, role: str) -> None:
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        cid, q = HUB.subscribe(role)
        try:
            # Send initial handshake immediately
            init_payload = json.dumps(
                {
                    "type": "init",
                    "state": HUB.get_state(),
                    "clients": HUB.get_client_counts(),
                },
                ensure_ascii=False,
            )
            self.wfile.write(f"data: {init_payload}\n\n".encode("utf-8"))
            self.wfile.flush()

            while True:
                try:
                    msg = q.get(timeout=15)
                    self.wfile.write(f"data: {msg}\n\n".encode("utf-8"))
                    self.wfile.flush()
                except queue.Empty:
                    # Heartbeat comment to keep connection alive
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            HUB.unsubscribe(cid)


def main():
    port = int(os.environ.get("PORT", "8080"))
    host = os.environ.get("HOST", "0.0.0.0")
    server = ThreadingHTTPServer((host, port), TournamentHandler)
    server.daemon_threads = True
    lan_ip = get_lan_ip()
    print("\n🎾 CONFRATERNIZAÇÃO FAST CALAFATE — Live Scoreboard Server")
    print("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
    print(f"  Monitor 1 (Admin):      http://localhost:{port}/")
    print(f"  Monitor 2 (Scoreboard): http://localhost:{port}/scoreboard.html")
    print(f"  Wi-Fi / LAN Admin:      http://{lan_ip}:{port}/")
    print(f"  Wi-Fi / LAN Scoreboard: http://{lan_ip}:{port}/scoreboard.html")
    print("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    main()
