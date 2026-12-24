/**
 * Dual-Layer Real-Time Sync Client
 * Layer 1: Python Server SSE (/api/events) + REST (/api/state) -> Multi-monitor + Multi-device Wi-Fi + Disk Persistence
 * Layer 2: BroadcastChannel + localStorage -> Instant same-browser fallback even offline
 */

import { createInitialTournamentState } from "./seed-data.js";

const STORAGE_KEY = "fast_calafate_tournament_state_v1";
const CHANNEL_NAME = "fast_calafate_live_sync_v1";

export class SyncClient {
  constructor({ role = "admin", onState, onPresence, onConnection }) {
    this.role = role;
    this.onState = onState || (() => {});
    this.onPresence = onPresence || (() => {});
    this.onConnection = onConnection || (() => {});
    this.state = null;
    this.mode = "local"; // 'server' | 'local'
    this.clients = { total: 1, scoreboards: role === "scoreboard" ? 1 : 0, admins: role === "admin" ? 1 : 0 };
    this.channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;
    this.eventSource = null;
    this._saveTimer = null;
    this._setupLocalSync();
  }

  _setupLocalSync() {
    if (this.channel) {
      this.channel.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === "state" && msg.state) {
          this._applyIncomingState(msg.state);
        } else if (msg.type === "ping" && this.role === "scoreboard") {
          this.channel.postMessage({ type: "pong", role: "scoreboard" });
        } else if (msg.type === "pong" && this.role === "admin" && this.mode === "local") {
          this.clients = { total: 2, scoreboards: 1, admins: 1 };
          this.onPresence(this.clients);
        }
      };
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
    return createInitialTournamentState();
  }

  async init() {
    // Load local state immediately for zero-flicker paint
    const localInitial = this._loadLocalOrSeed();
    this.state = localInitial;
    this.onState(this.state);

    // Try connecting to the real-time SSE backend
    const isHttp = window.location.protocol === "http:" || window.location.protocol === "https:";
    if (!isHttp) {
      this.mode = "local";
      this.onConnection("local");
      if (this.channel && this.role === "admin") {
        this.channel.postMessage({ type: "ping" });
      }
      return this.state;
    }

    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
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
          // Seed server with initial tournament state on first boot
          await this.pushState(this.state, { immediate: true });
        }
        this.mode = "server";
        this.onConnection("server");
        this._connectSSE();
        return this.state;
      }
    } catch (_) {
      this.mode = "local";
      this.onConnection("local");
    }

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
      // Browser auto-reconnects SSE; notify UI briefly
      this.onConnection("reconnecting");
    };
  }

  async pushState(nextState, { immediate = true } = {}) {
    nextState._version = (nextState._version || 0) + 1;
    nextState._updatedAt = Date.now();
    this.state = nextState;

    // 1. Instant local mirror for same-browser 2nd monitor
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (_) {}
    if (this.channel) {
      this.channel.postMessage({ type: "state", state: nextState });
    }

    // 2. Persist & broadcast via Python SSE server
    const doPost = async () => {
      if (window.location.protocol !== "http:" && window.location.protocol !== "https:") return;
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
    try {
      const res = await fetch("/api/network", { cache: "no-store" });
      if (res.ok) return await res.json();
    } catch (_) {}
    return {
      localUrl: window.location.origin,
      scoreboardLocalUrl: `${window.location.origin}/scoreboard.html`,
      lanUrl: window.location.origin,
      scoreboardLanUrl: `${window.location.origin}/scoreboard.html`,
    };
  }
}
