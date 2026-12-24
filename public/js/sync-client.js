/**
 * Dual-Layer Real-Time Sync Client
 * Layer 1 (when running server.py): SSE (/api/events) + REST (/api/state) -> Multi-device Wi-Fi + Disk Persistence
 * Layer 2 (GitHub Pages / Static / Offline): localStorage persistence + BroadcastChannel real-time 2nd-monitor sync
 */

import { createInitialTournamentState } from "./seed-data.js";

const STORAGE_KEY = "fast_calafate_tournament_state_v1";
const CHANNEL_NAME = "fast_calafate_live_sync_v1";

function isStaticHosting() {
  const { protocol, hostname } = window.location;
  if (protocol !== "http:" && protocol !== "https:") return true;
  return hostname.endsWith(".github.io") || hostname === "github.io";
}

export class SyncClient {
  constructor({ role = "admin", onState, onPresence, onConnection }) {
    this.role = role;
    this.tabId = `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.onState = onState || (() => {});
    this.onPresence = onPresence || (() => {});
    this.onConnection = onConnection || (() => {});
    this.state = null;
    this.mode = "local"; // 'server' | 'local'
    this.serverAvailable = false;
    this.peerScoreboards = new Set();
    this.clients = { total: 1, scoreboards: role === "scoreboard" ? 1 : 0, admins: role === "admin" ? 1 : 0 };
    this.channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
    this.eventSource = null;
    this._saveTimer = null;
    this._setupLocalSync();
  }

  _emitLocalPresence() {
    if (this.mode === "server") return;
    const sbCount = this.role === "scoreboard" ? this.peerScoreboards.size + 1 : this.peerScoreboards.size;
    this.clients = {
      total: sbCount + 1,
      scoreboards: sbCount,
      admins: this.role === "admin" ? 1 : 1,
    };
    this.onPresence(this.clients);
  }

  _setupLocalSync() {
    if (this.channel) {
      this.channel.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.tabId === this.tabId) return;

        if (msg.type === "state" && msg.state) {
          this._applyIncomingState(msg.state);
        } else if (msg.type === "ping") {
          this.channel.postMessage({ type: "pong", role: this.role, tabId: this.tabId });
          if (this.role === "admin" && this.state && msg.role === "scoreboard") {
            this.channel.postMessage({ type: "state", state: this.state, tabId: this.tabId });
          }
        } else if ((msg.type === "pong" || msg.type === "hello") && msg.role === "scoreboard") {
          this.peerScoreboards.add(msg.tabId);
          this._emitLocalPresence();
          if (this.role === "admin" && this.state) {
            this.channel.postMessage({ type: "state", state: this.state, tabId: this.tabId });
          }
        } else if (msg.type === "bye" && msg.role === "scoreboard") {
          this.peerScoreboards.delete(msg.tabId);
          this._emitLocalPresence();
        }
      };

      window.addEventListener("beforeunload", () => {
        try {
          this.channel.postMessage({ type: "bye", role: this.role, tabId: this.tabId });
        } catch (_) {}
      });
    }

    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          this._applyIncomingState(parsed);
        } catch (_) {}
      }
    });
  }

  _applyIncomingState(incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const currentVer = this.state?._version || 0;
    const incomingVer = incoming._version || 0;
    const currentTs = this.state?._updatedAt || 0;
    const incomingTs = incoming._updatedAt || 0;

    if (!this.state || incomingVer > currentVer || (incomingVer === currentVer && incomingTs > currentTs)) {
      this.state = incoming;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(incoming));
      } catch (_) {}
      this.onState(this.state);
    }
  }

  _loadLocalOrSeed() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.groups) && Array.isArray(parsed.matches)) {
          return parsed;
        }
      }
    } catch (_) {}
    const seeded = createInitialTournamentState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    } catch (_) {}
    return seeded;
  }

  _announceLocalPresence() {
    if (!this.channel) return;
    if (this.role === "scoreboard") {
      this.channel.postMessage({ type: "hello", role: "scoreboard", tabId: this.tabId });
      this.channel.postMessage({ type: "ping", role: "scoreboard", tabId: this.tabId });
    } else {
      this.channel.postMessage({ type: "ping", role: "admin", tabId: this.tabId });
    }
    this._emitLocalPresence();
  }

  async init() {
    // Load localStorage state immediately for zero-flicker paint
    const localInitial = this._loadLocalOrSeed();
    this.state = localInitial;
    this.onState(this.state);

    // On GitHub Pages or static file hosting, skip backend API calls completely
    if (isStaticHosting()) {
      this.mode = "local";
      this.serverAvailable = false;
      this.onConnection("local");
      this._announceLocalPresence();
      return this.state;
    }

    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) {
        const data = await res.json();
        this.serverAvailable = true;
        if (data.clients) {
          this.clients = data.clients;
          this.onPresence(this.clients);
        }
        if (data.state && Array.isArray(data.state.groups)) {
          this.state = data.state;
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
          } catch (_) {}
          this.onState(this.state);
        } else if (this.role === "admin") {
          await this.pushState(this.state, { immediate: true });
        }
        this.mode = "server";
        this.onConnection("server");
        this._connectSSE();
        return this.state;
      }
    } catch (_) {
      // Fall through to pure localStorage + BroadcastChannel mode
    }

    this.mode = "local";
    this.serverAvailable = false;
    this.onConnection("local");
    this._announceLocalPresence();
    return this.state;
  }

  _connectSSE() {
    if (this.eventSource) {
      this.eventSource.close();
    }
    const url = `/api/events?role=${encodeURIComponent(this.role)}`;
    const es = new EventSource(url);
    this.eventSource = es;

    es.onopen = () => {
      this.mode = "server";
      this.onConnection("server");
    };

    es.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.clients) {
          this.clients = msg.clients;
          this.onPresence(this.clients);
        }
        if ((msg.type === "state" || msg.type === "init") && msg.state) {
          this._applyIncomingState(msg.state);
        }
      } catch (_) {}
    };

    es.onerror = () => {
      this.onConnection("reconnecting");
    };
  }

  async pushState(nextState, { immediate = true } = {}) {
    nextState._version = (nextState._version || 0) + 1;
    nextState._updatedAt = Date.now();
    this.state = nextState;

    // 1. Always persist to device localStorage + instant BroadcastChannel sync to 2nd Monitor
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (_) {}
    if (this.channel) {
      this.channel.postMessage({ type: "state", state: nextState, tabId: this.tabId });
    }

    // 2. If running with local Python SSE server, also sync to disk & Wi-Fi devices
    if (!this.serverAvailable) return;

    const doPost = async () => {
      try {
        const res = await fetch("/api/state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ state: nextState }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.state?._version) {
            this.state._version = data.state._version;
          }
          if (data.clients) {
            this.clients = data.clients;
            this.onPresence(this.clients);
          }
          this.mode = "server";
          this.onConnection("server");
        }
      } catch (_) {
        this.mode = "local";
        this.onConnection("local");
      }
    };

    if (immediate) {
      await doPost();
    } else {
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(doPost, 120);
    }
  }

  async fetchNetworkInfo() {
    const fallbackBase = new URL("./", window.location.href).href;
    const fallbackScoreboard = new URL("scoreboard.html", window.location.href).href;

    if (!this.serverAvailable) {
      return {
        localUrl: fallbackBase,
        scoreboardLocalUrl: fallbackScoreboard,
        lanUrl: fallbackBase,
        scoreboardLanUrl: fallbackScoreboard,
      };
    }

    try {
      const res = await fetch("/api/network", { cache: "no-store" });
      const contentType = res.headers.get("content-type") || "";
      if (res.ok && contentType.includes("application/json")) return await res.json();
    } catch (_) {}
    return {
      localUrl: fallbackBase,
      scoreboardLocalUrl: fallbackScoreboard,
      lanUrl: fallbackBase,
      scoreboardLanUrl: fallbackScoreboard,
    };
  }
}
