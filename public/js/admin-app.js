/**
 * Admin Control Center (Monitor 1) — Fast Calafate Tennis Tournament
 */

import { createInitialTournamentState } from "./seed-data.js";
import { getDict } from "./i18n.js";
import { SyncClient } from "./sync-client.js";
import { renderFastCalafateCrest } from "./rg-crest.js";
import {
  formatPoint,
  getGroupById,
  getAllPlayers,
  getTeamDisplayPlayers,
  formatPairNames,
  getMatchById,
  isDecidingPoint,
  getCriticalPointState,
  startMatchTimer,
  pauseMatchTimer,
  getLiveElapsedSeconds,
  formatDuration,
  awardPoint,
  adjustGame,
  setDirectScore,
  declareMatchWinner,
  undoLastAction,
  resetMatchScore,
  computeGroupStandings,
  computePlayerStats,
  computeHeadToHead,
  getTournamentProgress,
  getNextUpcomingMatches,
  SCORING_MODES,
  getActiveScoringMode,
  formatPoints,
} from "./scoring-engine.js";

const CLASSES = ["1ª classe", "2ª classe", "3ª classe", "4ª classe", "5ª classe", "6ª classe"];
const GROUP_PALETTE = ["#E05A2B", "#2563EB", "#9333EA", "#059669", "#D97706", "#DB2777", "#0891B2", "#4F46E5"];

let state = null;
let activeTab = "live"; // 'live' | 'schedule' | 'teams' | 'standings' | 'director'
let scheduleFilterDay = "all"; // 'all' | 'sabado' | 'domingo'
let liveFilterDay = "all";
let connectionMode = "local";
let clientCounts = { total: 1, scoreboards: 0, admins: 1 };
let networkInfo = null;
let scoreboardWindow = null;

const elNav = document.getElementById("nav-tabs");
const elWorkspace = document.getElementById("workspace");
const elModalBackdrop = document.getElementById("modal-backdrop");
const elModalCard = document.getElementById("modal-card");
const elToastStack = document.getElementById("toast-stack");

const adminCrestSlot = document.getElementById("admin-crest-slot");
if (adminCrestSlot) adminCrestSlot.innerHTML = renderFastCalafateCrest(44, "adm-hdr");

elModalBackdrop.addEventListener("click", (e) => {
  if (e.target === elModalBackdrop) elModalBackdrop.classList.add("hidden");
});

const sync = new SyncClient({
  role: "admin",
  onState(nextState) {
    state = nextState;
    renderAll();
  },
  onPresence(counts) {
    clientCounts = counts;
    renderSyncPill();
  },
  onConnection(mode) {
    connectionMode = mode;
    renderSyncPill();
  },
});

function dict() {
  return getDict(state?.meta?.language || "pt");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(msg) {
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  elToastStack.appendChild(el);
  setTimeout(() => el.remove(), 2900);
}

async function commitState(toastMsg = null) {
  await sync.pushState(state, { immediate: true });
  renderAll();
  if (toastMsg) showToast(toastMsg);
}

function openSecondMonitorWindow() {
  const url = new URL("scoreboard.html", window.location.href).href;
  if (scoreboardWindow && !scoreboardWindow.closed) {
    scoreboardWindow.focus();
    return;
  }
  const features = "popup=yes,width=1366,height=800,left=120,top=60,menubar=no,toolbar=no,location=no,status=no";
  scoreboardWindow = window.open(url, "fast_calafate_scoreboard", features);
  if (!scoreboardWindow) {
    window.open(url, "_blank");
  }
}

/* ==================== TOPBAR & NAV ==================== */

function renderSyncPill() {
  if (!state) return;
  const t = dict();
  const pill = document.getElementById("sync-status-pill");
  const label = document.getElementById("sync-label");
  const clientsEl = document.getElementById("sync-clients");

  pill.classList.toggle("is-local", connectionMode !== "server");
  label.textContent = connectionMode === "server" ? t.liveSync : t.offlineSync;
  const sbCount = clientCounts?.scoreboards || 0;
  clientsEl.textContent = sbCount > 0 ? t.displaysConnected(sbCount) : t.noDisplayConnected;
}

function renderTopbarAndNav() {
  const t = dict();
  const progress = getTournamentProgress(state);

  document.getElementById("hdr-title").textContent = state.meta.title || t.appTitle;
  document.getElementById("hdr-subtitle").textContent = t.adminSubtitle;
  document.getElementById("hdr-progress").textContent = `${progress.completed}/${progress.total}`;
  document.getElementById("lbl-open-scoreboard").textContent = t.openScoreboard;
  document.getElementById("btn-lang-toggle").textContent = (state.meta.language || "pt").toUpperCase();
  renderSyncPill();

  const liveCount = progress.live;
  const tabs = [
    { id: "live", icon: "🎾", label: t.tabs.live, badge: liveCount > 0 ? `${liveCount} LIVE` : null },
    { id: "schedule", icon: "📅", label: t.tabs.schedule, badge: `${state.matches.length}` },
    { id: "teams", icon: "👥", label: t.tabs.teams, badge: `${state.groups.length}` },
    { id: "standings", icon: "🏆", label: t.tabs.standings, badge: null },
    { id: "director", icon: "📺", label: t.tabs.director, badge: null },
  ];

  elNav.innerHTML = tabs
    .map(
      (tab) => `
      <button class="nav-tab ${activeTab === tab.id ? "active" : ""}" data-tab="${tab.id}" type="button">
        <span>${tab.icon}</span>
        <span>${escapeHtml(tab.label)}</span>
        ${tab.badge ? `<span class="tab-badge">${escapeHtml(tab.badge)}</span>` : ""}
      </button>
    `
    )
    .join("");
}

/* ==================== TAB 1: LIVE SCORING DESK ==================== */

function renderLiveTab() {
  const t = dict();
  const match = getMatchById(state, state.activeMatchId);
  if (!match) {
    return `<div class="card"><div class="card-body">Nenhum jogo cadastrado.</div></div>`;
  }

  const groupA = getGroupById(state, match.teamA.groupId) || { name: "Grupo A", shortName: "A", color: "#E05A2B", players: [] };
  const groupB = getGroupById(state, match.teamB.groupId) || { name: "Grupo B", shortName: "B", color: "#2563EB", players: [] };
  const playersA = getTeamDisplayPlayers(state, match.teamA);
  const playersB = getTeamDisplayPlayers(state, match.teamB);
  const deciding = isDecidingPoint(match, state.meta.rules);
  const critical = getCriticalPointState(match, state.meta.rules);
  const elapsed = getLiveElapsedSeconds(match);
  const isOvertime = elapsed > (state.meta.rules.estimatedMinutes || 40) * 60;
  const allPlayers = getAllPlayers(state);

  // Filter matches for carousel
  const visibleMatches = state.matches.filter((m) => liveFilterDay === "all" || m.day === liveFilterDay);
  const standings = computeGroupStandings(state);

  const carouselHtml = visibleMatches
    .map((m) => {
      const gA = getGroupById(state, m.teamA.groupId);
      const gB = getGroupById(state, m.teamB.groupId);
      const isSelected = m.id === match.id;
      const statusPill =
        m.status === "live"
          ? `<span class="pill pill-live">● ${t.status.live}</span>`
          : m.status === "finished"
          ? `<span class="pill pill-finished">${t.status.finished}</span>`
          : m.status === "wo"
          ? `<span class="pill pill-wo">W.O.</span>`
          : `<span>${escapeHtml(m.time)}</span>`;

      return `
        <button class="match-chip ${isSelected ? "active" : ""} ${m.status === "live" ? "is-live" : ""}" data-select-match="${m.id}" type="button">
          <div class="match-chip-top">
            <span>#${m.number} • ${escapeHtml(t.days[m.day] || m.day)}</span>
            ${statusPill}
          </div>
          <div class="match-chip-row">
            <span class="match-chip-names">
              <span class="group-dot" style="background:${gA?.color || "#888"}"></span>
              ${escapeHtml(formatPairNames(state, m.teamA))}
            </span>
            <span class="match-chip-score tabular">${m.gamesA}</span>
          </div>
          <div class="match-chip-row">
            <span class="match-chip-names">
              <span class="group-dot" style="background:${gB?.color || "#888"}"></span>
              ${escapeHtml(formatPairNames(state, m.teamB))}
            </span>
            <span class="match-chip-score tabular">${m.gamesB}</span>
          </div>
        </button>
      `;
    })
    .join("");

  // Build player slot selector helper (same group players first, then other groups as subs)
  const buildPlayerSelect = (side, slotIdx, currentPlayerId, ownGroupId) => {
    const ownGroup = getGroupById(state, ownGroupId);
    const ownOpts = (ownGroup?.players || [])
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === currentPlayerId ? "selected" : ""}>${escapeHtml(p.name)} (${escapeHtml(p.playerClass)})${p.active === false ? " [Ausente]" : ""}</option>`
      )
      .join("");
    const otherOpts = allPlayers
      .filter((p) => p.groupId !== ownGroupId)
      .map(
        (p) =>
          `<option value="${p.id}" ${p.id === currentPlayerId ? "selected" : ""}>[${escapeHtml(p.groupShort)}] ${escapeHtml(p.name)}</option>`
      )
      .join("");

    return `
      <select class="sub-select" data-sub-side="${side}" data-sub-slot="${slotIdx}" title="${escapeHtml(t.live.swapPlayers)}">
        <optgroup label="${escapeHtml(ownGroup?.name || "Grupo")}">${ownOpts}</optgroup>
        <optgroup label="Substituto (Outro Grupo)">${otherOpts}</optgroup>
      </select>
    `;
  };

  const renderTeamCard = (side, group, players, games, points, keyHint) => {
    const isServing = match.server === side;
    const isWinner = match.winner === side;
    const targetGames = state.meta.rules.targetGames || 6;
    const pips = Array.from({ length: targetGames }, (_, i) => `<div class="game-pip ${i < games ? "filled" : ""}"></div>`).join("");
    const isLocked = match.status === "finished" || match.status === "wo";

    return `
      <div class="team-score-card ${isWinner ? "is-winner" : ""}" style="--team-color:${group.color}">
        <div class="team-card-top">
          <span class="team-badge">${escapeHtml(group.badgeEmoji || "🎾")} ${escapeHtml(group.name)}</span>
          <button class="serve-btn ${isServing ? "is-serving" : ""}" data-set-server="${side}" type="button">
            ${isServing ? `// ${t.live.serving}` : t.live.setServer}
          </button>
        </div>

        <div class="player-slots">
          ${players
            .map(
              (p, idx) => `
              <div class="player-slot-row">
                <div class="player-slot-name">
                  <span>${escapeHtml(p.name)}</span>
                  ${p.playerClass ? `<span class="class-tag">${escapeHtml(p.playerClass)}</span>` : ""}
                  ${p.active === false ? `<span class="warning-chip">⚠ Ausente</span>` : ""}
                </div>
                ${buildPlayerSelect(side, idx, p.id, group.id)}
              </div>
            `
            )
            .join("")}
        </div>

        <div class="score-readout">
          <div>
            <div class="score-cell-label">${t.tv.games}</div>
            <div class="score-cell-value tabular">${games}</div>
          </div>
          <div>
            <div class="score-cell-label">${t.tv.points}</div>
            <div class="score-cell-value points-val tabular">${isLocked ? "—" : formatPoint(points)}</div>
          </div>
        </div>

        <div class="game-pips" aria-label="${games} de ${targetGames} games">${pips}</div>

        <button class="btn-point-big" data-add-point="${side}" type="button" ${isLocked ? "disabled" : ""}>
          <span>${t.live.addPoint}</span>
          <span class="kbd-hint">${keyHint}</span>
        </button>

        <div class="game-adj-row">
          <button class="btn btn-secondary btn-sm" data-adj-game="${side}" data-delta="-1" type="button">${t.live.subGame}</button>
          <button class="btn btn-secondary btn-sm" data-adj-game="${side}" data-delta="1" type="button">${t.live.addGame}</button>
        </div>
      </div>
    `;
  };

  // Critical banner
  let alertBannerHtml = "";
  if (match.status === "finished" || match.status === "wo") {
    const winTeam = match.winner === "A" ? match.teamA : match.teamB;
    const winGroup = getGroupById(state, winTeam.groupId);
    const scoreText = match.noScore ? "VITÓRIA" : `${match.gamesA}×${match.gamesB}${match.status === "wo" ? " W.O." : ""}`;
    alertBannerHtml = `
      <div class="alert-banner alert-winner">
        <span>🏆 ${t.live.winnerBanner}: ${escapeHtml(winGroup?.name || "")} (${escapeHtml(formatPairNames(state, winTeam))}) — ${scoreText}</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm" style="background:rgba(255,255,255,0.2);color:#fff;" data-action="celebrate" type="button">🎉 TV</button>
          <button class="btn btn-sm" style="background:#FFFFFF;color:var(--rg-pine-900);" data-action="next-match" type="button">${t.live.nextMatch} →</button>
        </div>
      </div>
    `;
  } else if (deciding) {
    alertBannerHtml = `
      <div class="alert-banner alert-deciding">
        <span>⚡ ${t.live.decidingPoint} — 40 × 40!</span>
        <span>${critical.type === "match" ? `🔥 ${t.live.matchPoint}` : "PROX. PONTO VENCE O GAME"}</span>
      </div>
    `;
  } else if (critical.type === "match") {
    const mpTeam = critical.side === "A" ? groupA.name : groupB.name;
    alertBannerHtml = `
      <div class="alert-banner alert-matchpoint">
        <span>🔥 ${t.live.matchPoint} — ${escapeHtml(mpTeam)}!</span>
        <span>${match.gamesA}×${match.gamesB} (${formatPoint(match.pointsA)}–${formatPoint(match.pointsB)})</span>
      </div>
    `;
  }

  // Timeline chips
  const timelineHtml =
    match.gameLog && match.gameLog.length
      ? match.gameLog
          .map((g) => {
            const grp = g.winner === "A" ? groupA : groupB;
            return `
              <span class="timeline-chip ${g.decidingPoint ? "deciding" : ""}">
                <span class="group-dot" style="background:${grp.color}"></span>
                #${g.gameNum} • ${escapeHtml(grp.name)} (${g.scoreAfter})${g.decidingPoint ? " ⚡" : ""}
              </span>
            `;
          })
          .join("")
      : `<span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(t.live.noGamesYet)}</span>`;

  // Quick presets for 6-game pro-set
  const scoresA = [0, 1, 2, 3, 4, 5].map((b) => `<button class="preset-btn" data-quick-score="6-${b}" type="button">6×${b}</button>`).join("");
  const scoresB = [0, 1, 2, 3, 4, 5].map((a) => `<button class="preset-btn" data-quick-score="${a}-6" type="button">${a}×6</button>`).join("");

  // Scene buttons for right-side TV mirror
  const scenes = [
    { id: "broadcast", icon: "🎾", label: t.director.scenes.broadcast },
    { id: "standings", icon: "🏆", label: t.director.scenes.standings },
    { id: "schedule", icon: "📅", label: t.director.scenes.schedule },
    { id: "intermission", icon: "📢", label: t.director.scenes.intermission },
  ];

  return `
    <div class="match-strip-bar">
      <div class="filter-pills">
        <button class="filter-pill ${liveFilterDay === "all" ? "active" : ""}" data-live-day="all" type="button">${t.schedule.allDays} (${state.matches.length})</button>
        <button class="filter-pill ${liveFilterDay === "sabado" ? "active" : ""}" data-live-day="sabado" type="button">${t.days.sabado}</button>
        <button class="filter-pill ${liveFilterDay === "domingo" ? "active" : ""}" data-live-day="domingo" type="button">${t.days.domingo}</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <span class="pill pill-clay">${t.rules.badge}</span>
        <button class="btn btn-secondary btn-sm" data-action="next-match" type="button">${t.live.nextMatch} →</button>
      </div>
    </div>

    <div class="match-carousel">${carouselHtml}</div>

    <div class="live-grid">
      <!-- Left: Scoring Console -->
      <div class="card">
        <div class="card-header console-header">
          <div class="console-meta">
            <span class="pill ${match.status === "live" ? "pill-live" : match.status === "finished" ? "pill-finished" : match.status === "wo" ? "pill-wo" : "pill-scheduled"}">
              ${match.status === "live" ? "● " : ""}${escapeHtml(t.status[match.status] || match.status)}
            </span>
            <h2 class="card-title">#${match.number} • ${escapeHtml(t.days[match.day] || match.day)} ${escapeHtml(match.time)}</h2>
            <div id="live-timer-box" class="timer-box ${isOvertime ? "overtime" : ""}">
              <span>⏱</span>
              <span id="live-timer-val" class="tabular">${formatDuration(elapsed)}</span>
              <span style="font-size:0.7rem;opacity:0.6;">/40m</span>
              <button class="btn btn-ghost btn-xs" data-action="toggle-timer" type="button">${match.timer?.running ? "⏸" : "▶"}</button>
              <button class="btn btn-ghost btn-xs" data-action="reset-timer" type="button" title="Zerar cronômetro">↺</button>
            </div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-tv btn-sm" data-quick-result="${match.id}" type="button">🏆 ${state.meta.language === "en" ? "Set Winner" : "Definir Vencedor"}</button>
            ${
              match.status === "scheduled"
                ? `<button class="btn btn-success btn-sm" data-action="start-match" type="button">▶ ${t.live.startMatch}</button>`
                : match.status === "live"
                ? `<button class="btn btn-primary btn-sm" data-action="finish-match" type="button">✓ ${t.live.finishMatch}</button>`
                : `<button class="btn btn-secondary btn-sm" data-action="reopen-match" type="button">↺ ${t.live.reopenMatch}</button>`
            }
            <button class="btn btn-secondary btn-sm" data-action="undo" type="button" ${!match.pointHistory?.length ? "disabled" : ""}>↶ ${t.live.undo} (Z)</button>
            <button class="btn btn-ghost btn-sm" data-action="swap-sides" type="button" title="${escapeHtml(t.live.swapSides)}">⇄</button>
            <button class="btn btn-danger btn-sm" data-action="reset-match" type="button">${t.live.resetMatch}</button>
          </div>
        </div>

        <div class="card-body">
          ${alertBannerHtml}

          <div class="scoring-arena">
            ${
              match.sidesSwapped
                ? renderTeamCard("B", groupB, playersB, match.gamesB, match.pointsB, "P") +
                  renderTeamCard("A", groupA, playersA, match.gamesA, match.pointsA, "Q")
                : renderTeamCard("A", groupA, playersA, match.gamesA, match.pointsA, "Q") +
                  renderTeamCard("B", groupB, playersB, match.gamesB, match.pointsB, "P")
            }
          </div>

          <!-- Quick Score / Final Result -->
          <div class="quick-score-box">
            <div class="quick-score-title">⚡ ${t.live.quickScore}</div>
            <p class="quick-score-hint">${t.live.quickScoreHint}</p>
            <div class="preset-rows">
              <div class="preset-row">
                <span class="preset-row-label" style="color:${groupA.color}">● ${escapeHtml(groupA.name)} vence:</span>
                ${scoresA}
                <button class="preset-btn" data-wo="A" type="button">W.O.</button>
                <button class="preset-btn" data-win-only="A" type="button" title="Registrar vitória sem placar de games">Só Vencedor</button>
              </div>
              <div class="preset-row">
                <span class="preset-row-label" style="color:${groupB.color}">● ${escapeHtml(groupB.name)} vence:</span>
                ${scoresB}
                <button class="preset-btn" data-wo="B" type="button">W.O.</button>
                <button class="preset-btn" data-win-only="B" type="button" title="Registrar vitória sem placar de games">Só Vencedor</button>
              </div>
            </div>
          </div>

          <!-- Court & Commentary Note -->
          <div class="modal-grid-2" style="margin-top:14px;">
            <div class="field-group" style="margin-bottom:0;">
              <label class="field-label">${t.schedule.court}</label>
              <input id="inp-match-court" class="input-box" type="text" value="${escapeHtml(match.court || "")}" placeholder="${escapeHtml(t.live.courtPlaceholder)}" />
            </div>
            <div class="field-group" style="margin-bottom:0;">
              <label class="field-label">${t.live.matchNotes}</label>
              <input id="inp-match-note" class="input-box" type="text" value="${escapeHtml(match.note || "")}" placeholder="${escapeHtml(t.live.notePlaceholder)}" />
            </div>
          </div>

          <!-- Game Log -->
          <div style="margin-top:16px;">
            <div class="field-label">${t.live.gameTimeline}</div>
            <div class="timeline-chips">${timelineHtml}</div>
          </div>
        </div>
      </div>

      <!-- Right: Live 2nd Monitor Mirror & Quick TV Controls -->
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">📺 ${t.live.tvPreview}</h3>
            <button class="btn btn-tv btn-xs" data-action="open-tv" type="button">↗ Abrir</button>
          </div>
          <div class="card-body">
            <div class="tv-mirror-frame">
              <div class="tv-mirror-top">
                <span class="tv-mirror-live-dot">● ${escapeHtml((t.director.scenes[state.tv.scene] || state.tv.scene).toUpperCase())}</span>
                <span>#${match.number} • ${escapeHtml(match.court || "Quadra 1")}</span>
              </div>
              <div class="tv-mirror-plate">
                <div class="tv-mirror-row">
                  <div class="tv-mirror-bar" style="background:${groupA.color}"></div>
                  <div class="tv-mirror-namecell">
                    <div class="tv-mirror-names">${match.server === "A" ? "// " : ""}${escapeHtml(formatPairNames(state, match.teamA))}</div>
                    <div class="tv-mirror-sub">${escapeHtml(groupA.name)}</div>
                  </div>
                  <div class="tv-mirror-games tabular">${match.gamesA}</div>
                  <div class="tv-mirror-pts tabular">${match.status === "live" ? formatPoint(match.pointsA) : "—"}</div>
                </div>
                <div class="tv-mirror-row">
                  <div class="tv-mirror-bar" style="background:${groupB.color}"></div>
                  <div class="tv-mirror-namecell">
                    <div class="tv-mirror-names">${match.server === "B" ? "// " : ""}${escapeHtml(formatPairNames(state, match.teamB))}</div>
                    <div class="tv-mirror-sub">${escapeHtml(groupB.name)}</div>
                  </div>
                  <div class="tv-mirror-games tabular">${match.gamesB}</div>
                  <div class="tv-mirror-pts tabular">${match.status === "live" ? formatPoint(match.pointsB) : "—"}</div>
                </div>
              </div>
              ${
                state.tv.announcement?.active && state.tv.announcement.text
                  ? `<div style="margin-top:8px;padding:5px 9px;background:#fff;border-left:4px solid var(--rg-pine-800);font-size:0.7rem;color:var(--rg-pine-900);font-weight:800;">📢 ${escapeHtml(state.tv.announcement.text)}</div>`
                  : ""
              }
            </div>

            <div class="scene-switcher-grid">
              ${scenes
                .map(
                  (sc) => `
                  <button class="scene-btn ${state.tv.scene === sc.id ? "active" : ""}" data-set-scene="${sc.id}" type="button">
                    <span>${sc.icon}</span>
                    <span>${escapeHtml(sc.label)}</span>
                  </button>
                `
                )
                .join("")}
            </div>
          </div>
        </div>

        <!-- Mini Live Standings -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">🏆 ${t.tv.standingsTitle}</h3>
            <span class="pill pill-clay">${escapeHtml((state.meta.language === "en" ? getActiveScoringMode(state).labelEn : getActiveScoringMode(state).labelPt).split("•")[1]?.trim() || "1 pt/V")}</span>
          </div>
          <div class="card-body" style="padding:10px 14px;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>${t.standings.group}</th>
                  <th class="tabular">${t.standings.pts}</th>
                  <th class="tabular">${t.standings.gameDiff}</th>
                </tr>
              </thead>
              <tbody>
                ${standings
                  .map(
                    (row) => `
                    <tr>
                      <td><span class="rank-medal r${row.rank}">${row.rank}</span></td>
                      <td>
                        <div style="display:flex;align-items:center;gap:7px;font-weight:800;">
                          <span class="group-dot" style="background:${row.color}"></span>
                          <span>${escapeHtml(row.name)}</span>
                        </div>
                        <div style="font-size:0.72rem;color:var(--text-muted);">${escapeHtml(row.captainName)}</div>
                      </td>
                      <td class="tabular" style="font-family:var(--font-mono);font-weight:800;font-size:1.05rem;color:var(--clay-600);">${formatPoints(row.points, state.meta.language)}</td>
                      <td class="tabular" style="font-family:var(--font-mono);font-weight:700;color:${row.gameDiff > 0 ? "var(--success)" : row.gameDiff < 0 ? "var(--danger)" : "var(--text-muted)"};">${row.gameDiff > 0 ? "+" : ""}${row.gameDiff}</td>
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ==================== TAB 2: SCHEDULE & MATCH EDITOR ==================== */

function renderScheduleTab() {
  const t = dict();
  const daysToShow = scheduleFilterDay === "all" ? ["sabado", "domingo"] : [scheduleFilterDay];

  const renderDayBlock = (dayKey) => {
    const list = state.matches.filter((m) => m.day === dayKey);
    if (!list.length) return "";
    return `
      <section class="schedule-day-section">
        <h3 class="day-heading">📅 ${escapeHtml(t.days[dayKey] || dayKey)} <span class="pill pill-clay">${list.length} jogos</span></h3>
        <div class="schedule-grid">
          ${list
            .map((m) => {
              const gA = getGroupById(state, m.teamA.groupId);
              const gB = getGroupById(state, m.teamB.groupId);
              const playersA = getTeamDisplayPlayers(state, m.teamA);
              const playersB = getTeamDisplayPlayers(state, m.teamB);
              const hasAbsent = [...playersA, ...playersB].some((p) => p.active === false) && m.status !== "finished" && m.status !== "wo";
              const statusClass =
                m.status === "live" ? "pill-live" : m.status === "finished" ? "pill-finished" : m.status === "wo" ? "pill-wo" : "pill-scheduled";

              return `
                <div class="sched-card ${m.status === "live" ? "is-live" : ""}">
                  <div class="sched-top">
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span class="sched-time tabular">${escapeHtml(m.time)}</span>
                      <span style="font-size:0.76rem;color:var(--text-muted);font-weight:700;">Jogo #${m.number} • ${escapeHtml(m.court || "Quadra 1")}</span>
                    </div>
                    <span class="pill ${statusClass}">${m.status === "live" ? "● " : ""}${escapeHtml(t.status[m.status])}</span>
                  </div>

                  ${hasAbsent ? `<div class="warning-chip">⚠ ${escapeHtml(t.teams.absentWarning)}</div>` : ""}

                  <div class="sched-matchup">
                    <div class="sched-team-line ${m.winner === "A" ? "winner" : ""}">
                      <div class="sched-team-left">
                        <span class="sched-group-pill" style="background:${gA?.color || "#666"}">${escapeHtml(gA?.shortName || "G?")}</span>
                        <span class="sched-players">${escapeHtml(formatPairNames(state, m.teamA))}</span>
                      </div>
                      <span class="sched-score-num tabular">${m.noScore ? (m.winner === "A" ? "✓" : "—") : m.gamesA}</span>
                    </div>
                    <div class="sched-team-line ${m.winner === "B" ? "winner" : ""}">
                      <div class="sched-team-left">
                        <span class="sched-group-pill" style="background:${gB?.color || "#666"}">${escapeHtml(gB?.shortName || "G?")}</span>
                        <span class="sched-players">${escapeHtml(formatPairNames(state, m.teamB))}</span>
                      </div>
                      <span class="sched-score-num tabular">${m.noScore ? (m.winner === "B" ? "✓" : "—") : m.gamesB}</span>
                    </div>
                  </div>

                  <div class="sched-quick-win-bar">
                    <button class="sched-win-btn" data-quick-result="${m.id}" data-preselect-winner="A" type="button">
                      <span class="group-dot" style="background:${gA?.color || "#666"}"></span>
                      <span>🏆 ${escapeHtml(gA?.shortName || "A")} ${state.meta.language === "en" ? "Won" : "Venceu"}</span>
                    </button>
                    <button class="sched-win-btn" data-quick-result="${m.id}" data-preselect-winner="B" type="button">
                      <span class="group-dot" style="background:${gB?.color || "#666"}"></span>
                      <span>🏆 ${escapeHtml(gB?.shortName || "B")} ${state.meta.language === "en" ? "Won" : "Venceu"}</span>
                    </button>
                  </div>

                  <div class="sched-actions">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn btn-primary btn-xs" data-open-live="${m.id}" type="button">🎾 ${t.schedule.scoreNow}</button>
                      <button class="btn btn-tv btn-xs" data-quick-result="${m.id}" type="button">⚡ ${state.meta.language === "en" ? "Result" : "Resultado"}</button>
                      <button class="btn btn-secondary btn-xs" data-edit-match="${m.id}" type="button">✏️ ${t.schedule.editMatch}</button>
                    </div>
                    <button class="btn btn-ghost btn-xs" data-delete-match="${m.id}" type="button" title="${escapeHtml(t.schedule.deleteMatch)}">🗑</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </section>
    `;
  };

  return `
    <div class="match-strip-bar" style="margin-bottom:18px;">
      <div class="filter-pills">
        <button class="filter-pill ${scheduleFilterDay === "all" ? "active" : ""}" data-sched-day="all" type="button">${t.schedule.allDays}</button>
        <button class="filter-pill ${scheduleFilterDay === "sabado" ? "active" : ""}" data-sched-day="sabado" type="button">${t.days.sabado}</button>
        <button class="filter-pill ${scheduleFilterDay === "domingo" ? "active" : ""}" data-sched-day="domingo" type="button">${t.days.domingo}</button>
      </div>
      <button class="btn btn-primary" data-action="new-match" type="button">${t.schedule.addMatch}</button>
    </div>

    ${daysToShow.map(renderDayBlock).join("")}
  `;
}

/* ==================== TAB 3: TEAMS & ROSTER EDITOR ==================== */

function renderTeamsTab() {
  const t = dict();

  const groupCardsHtml = state.groups
    .map((group) => {
      const captain = group.players.find((p) => p.id === group.captainId);
      const otherGroups = state.groups.filter((g) => g.id !== group.id);

      const playersHtml = group.players
        .map((p) => {
          const isCap = group.captainId === p.id;
          const isAbsent = p.active === false;
          return `
            <div class="roster-row ${isAbsent ? "is-absent" : ""}">
              <button class="btn btn-xs ${isCap ? "btn-primary" : "btn-ghost"}" data-set-captain="${group.id}:${p.id}" type="button" title="${escapeHtml(t.teams.setCaptain)}">
                ${isCap ? "★" : "☆"}
              </button>
              <input class="input-inline" data-edit-player-name="${group.id}:${p.id}" value="${escapeHtml(p.name)}" placeholder="${escapeHtml(t.teams.playerName)}" />
              <select class="input-inline" data-edit-player-class="${group.id}:${p.id}">
                ${CLASSES.map((c) => `<option value="${c}" ${p.playerClass === c ? "selected" : ""}>${c}</option>`).join("")}
              </select>
              <button class="btn btn-xs ${isAbsent ? "btn-danger" : "btn-ghost"}" data-toggle-active="${group.id}:${p.id}" type="button" title="Disponibilidade">
                ${isAbsent ? "Ausente" : "OK"}
              </button>
              <select class="input-inline" style="width:74px;font-size:0.72rem;" data-move-player="${group.id}:${p.id}" title="${escapeHtml(t.teams.moveGroup)}">
                <option value="">⇄</option>
                ${otherGroups.map((og) => `<option value="${og.id}">→ ${escapeHtml(og.shortName)}</option>`).join("")}
              </select>
              <button class="btn btn-ghost btn-xs" data-delete-player="${group.id}:${p.id}" type="button" title="Remover">✕</button>
            </div>
          `;
        })
        .join("");

      return `
        <div class="group-card">
          <div class="group-card-banner" style="background:${group.color}">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:1.2rem;">${escapeHtml(group.badgeEmoji || "🔥")}</span>
              <input class="group-name-input" data-edit-group-name="${group.id}" value="${escapeHtml(group.name)}" />
              <select class="group-name-input" style="width:100px;font-size:0.8rem;" data-edit-captain-title="${group.id}">
                <option value="Capitão" ${group.captainTitle !== "Capitã" ? "selected" : ""}>Capitão</option>
                <option value="Capitã" ${group.captainTitle === "Capitã" ? "selected" : ""}>Capitã</option>
              </select>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <input type="color" value="${group.color}" data-edit-group-color="${group.id}" title="Cor do grupo" style="width:28px;height:28px;border:none;border-radius:6px;cursor:pointer;background:transparent;" />
            </div>
          </div>

          <div style="padding:10px 16px 0;font-size:0.78rem;color:var(--text-secondary);font-weight:700;display:flex;justify-content:space-between;">
            <span>★ ${escapeHtml(group.captainTitle || "Capitão")}: <strong>${escapeHtml(captain?.name || "—")}</strong></span>
            <span>${group.players.length} jogadores</span>
          </div>

          <div class="roster-list">${playersHtml}</div>

          <form class="add-player-bar" data-add-player-form="${group.id}">
            <input class="input-inline" name="playerName" placeholder="${escapeHtml(t.teams.playerName)}" required />
            <select class="input-inline" name="playerClass">
              ${CLASSES.map((c) => `<option value="${c}" ${c === "5ª classe" ? "selected" : ""}>${c}</option>`).join("")}
            </select>
            <button class="btn btn-primary btn-sm" type="submit">+ Add</button>
          </form>
        </div>
      `;
    })
    .join("");

  return `
    <div class="match-strip-bar" style="margin-bottom:18px;">
      <div>
        <h2 class="card-title" style="font-size:1.25rem;">${t.teams.title}</h2>
        <p style="margin:4px 0 0;font-size:0.85rem;color:var(--text-secondary);">${t.teams.subtitle}</p>
      </div>
      <button class="btn btn-primary" data-action="add-group" type="button">${t.teams.addGroup}</button>
    </div>

    <div class="teams-grid">${groupCardsHtml}</div>
  `;
}

/* ==================== TAB 4: STANDINGS & ANALYTICS ==================== */

function renderStandingsTab() {
  const t = dict();
  const lang = state.meta.language || "pt";
  const mode = getActiveScoringMode(state);
  const standings = computeGroupStandings(state);
  const playerStats = computePlayerStats(state);
  const h2h = computeHeadToHead(state);

  return `
    <div class="card" style="margin-bottom:18px;">
      <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:14px 20px;">
        <div>
          <div class="field-label" style="margin-bottom:3px;">⚖️ ${lang === "en" ? "Scoring System" : "Sistema de Pontuação Ativo"}</div>
          <div style="font-size:0.86rem;color:var(--text-secondary);font-weight:600;">${escapeHtml(lang === "en" ? mode.descEn : mode.descPt)}</div>
        </div>
        <select id="sel-scoring-mode" class="input-box" style="width:auto;min-width:290px;font-weight:700;">
          ${Object.values(SCORING_MODES)
            .map((m) => `<option value="${m.id}" ${m.id === mode.id ? "selected" : ""}>${escapeHtml(lang === "en" ? m.labelEn : m.labelPt)}</option>`)
            .join("")}
        </select>
      </div>
    </div>

    <div class="standings-layout">
      <div style="display:flex;flex-direction:column;gap:20px;">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">🏆 ${t.standings.title}</h2>
            <span class="pill pill-clay">${escapeHtml(lang === "en" ? mode.shortEn : mode.shortPt)}</span>
          </div>
          <div class="card-body" style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>${t.standings.rank}</th>
                  <th>${t.standings.group}</th>
                  <th>${t.standings.pts}</th>
                  <th>${t.standings.played}</th>
                  <th>${t.standings.wins}</th>
                  <th>${t.standings.losses}</th>
                  <th>${t.standings.gamesFor}</th>
                  <th>${t.standings.gamesAgainst}</th>
                  <th>${t.standings.gameDiff}</th>
                  <th>${t.standings.form}</th>
                </tr>
              </thead>
              <tbody>
                ${standings
                  .map(
                    (r) => `
                    <tr>
                      <td><span class="rank-medal r${r.rank}">${r.rank}</span></td>
                      <td>
                        <div style="display:flex;align-items:center;gap:8px;font-weight:800;">
                          <span class="group-dot" style="background:${r.color};width:11px;height:11px;"></span>
                          <span>${escapeHtml(r.name)}</span>
                        </div>
                        <div style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(r.captainTitle)}: ${escapeHtml(r.captainName)}</div>
                      </td>
                      <td class="tabular" style="font-family:var(--font-mono);font-weight:800;font-size:1.12rem;color:var(--clay-600);">${formatPoints(r.points, lang)}</td>
                      <td class="tabular">${r.played}</td>
                      <td class="tabular" style="font-family:var(--font-mono);font-weight:700;">${r.wins}</td>
                      <td class="tabular">${r.losses}</td>
                      <td class="tabular">${r.gamesFor}</td>
                      <td class="tabular">${r.gamesAgainst}</td>
                      <td class="tabular" style="font-family:var(--font-mono);font-weight:800;color:${r.gameDiff > 0 ? "var(--success)" : r.gameDiff < 0 ? "var(--danger)" : "inherit"};">${r.gameDiff > 0 ? "+" : ""}${r.gameDiff}</td>
                      <td>
                        <div class="form-pills">
                          ${r.form.length ? r.form.map((f) => `<span class="form-pill ${f}">${f}</span>`).join("") : `<span style="color:var(--text-muted)">—</span>`}
                        </div>
                      </td>
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Head-to-Head Matrix -->
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">⚔️ ${t.standings.h2hTitle}</h3>
          </div>
          <div class="card-body" style="overflow-x:auto;">
            <table class="h2h-table">
              <thead>
                <tr>
                  <th>Grupo</th>
                  ${state.groups.map((g) => `<th style="color:${g.color};font-weight:800;">${escapeHtml(g.shortName)}</th>`).join("")}
                </tr>
              </thead>
              <tbody>
                ${state.groups
                  .map(
                    (gRow) => `
                    <tr>
                      <th style="text-align:left;color:${gRow.color};font-weight:800;">${escapeHtml(gRow.name)}</th>
                      ${state.groups
                        .map((gCol) => {
                          if (gRow.id === gCol.id) return `<td class="h2h-self">—</td>`;
                          const cell = h2h[gRow.id]?.[gCol.id];
                          if (!cell || (cell.wins === 0 && cell.losses === 0)) {
                            return `<td style="color:var(--text-muted);font-size:0.75rem;">${cell?.scheduled || 0} agend.</td>`;
                          }
                          return `
                            <td class="tabular">
                              <strong>${cell.wins}–${cell.losses}</strong>
                              <div style="font-size:0.7rem;color:var(--text-muted);">(${cell.gamesFor}×${cell.gamesAgainst})</div>
                            </td>
                          `;
                        })
                        .join("")}
                    </tr>
                  `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Individual MVP Leaderboard -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🌟 ${t.standings.playersTitle}</h3>
        </div>
        <div class="card-body" style="max-height:660px;overflow-y:auto;">
          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>${t.standings.player}</th>
                <th>${t.standings.played}</th>
                <th>${t.standings.wins}</th>
                <th>${t.standings.gameDiff}</th>
              </tr>
            </thead>
            <tbody>
              ${playerStats
                .map(
                  (p, idx) => `
                  <tr>
                    <td class="tabular" style="font-family:var(--font-mono);font-weight:700;color:var(--text-muted);">${idx + 1}</td>
                    <td>
                      <div style="display:flex;align-items:center;gap:6px;font-weight:700;">
                        <span class="group-dot" style="background:${p.groupColor}"></span>
                        <span>${escapeHtml(p.name)}</span>
                        <span class="class-tag">${escapeHtml(p.playerClass)}</span>
                      </div>
                    </td>
                    <td class="tabular">${p.played}</td>
                    <td class="tabular" style="font-family:var(--font-mono);font-weight:800;">${p.wins}</td>
                    <td class="tabular" style="font-family:var(--font-mono);font-weight:700;color:${p.gameDiff > 0 ? "var(--success)" : p.gameDiff < 0 ? "var(--danger)" : "var(--text-muted)"};">${p.gameDiff > 0 ? "+" : ""}${p.gameDiff}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

/* ==================== TAB 5: TV DIRECTOR & BACKUP ==================== */

function renderDirectorTab() {
  const t = dict();
  const scenes = [
    { id: "broadcast", icon: "🎾", label: t.director.scenes.broadcast },
    { id: "standings", icon: "🏆", label: t.director.scenes.standings },
    { id: "schedule", icon: "📅", label: t.director.scenes.schedule },
    { id: "intermission", icon: "📢", label: t.director.scenes.intermission },
  ];

  const defaultScoreboardUrl = new URL("scoreboard.html", window.location.href).href;
  const lanUrl = networkInfo?.scoreboardLanUrl || defaultScoreboardUrl;
  const localUrl = networkInfo?.scoreboardLocalUrl || defaultScoreboardUrl;

  return `
    <div class="director-grid">
      <!-- Scene Control -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🎬 ${t.director.sceneLabel}</h3>
          <button class="btn btn-tv btn-sm" data-action="open-tv" type="button">📺 ${t.openScoreboard}</button>
        </div>
        <div class="card-body">
          <div class="scene-switcher-grid" style="margin-top:0;margin-bottom:16px;">
            ${scenes
              .map(
                (sc) => `
                <button class="scene-btn ${state.tv.scene === sc.id ? "active" : ""}" data-set-scene="${sc.id}" type="button" style="padding:14px 12px;font-size:0.86rem;">
                  <span style="font-size:1.15rem;">${sc.icon}</span>
                  <span>${escapeHtml(sc.label)}</span>
                </button>
              `
              )
              .join("")}
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;padding-top:12px;border-top:1px solid var(--border-subtle);">
            <label style="display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:0.88rem;cursor:pointer;">
              <span>🔄 ${t.director.autoCycle}</span>
              <input id="chk-autocycle" type="checkbox" ${state.tv.autoCycle ? "checked" : ""} style="width:18px;height:18px;" />
            </label>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
              <span style="font-size:0.84rem;color:var(--text-secondary);font-weight:600;">${t.director.cycleEvery}</span>
              <input id="inp-cycle-sec" class="input-inline" type="number" min="8" max="120" value="${state.tv.autoCycleSeconds || 20}" style="width:86px;text-align:center;" />
            </div>
            <label style="display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:0.88rem;cursor:pointer;">
              <span>🔊 ${t.director.soundLabel}</span>
              <input id="chk-sound" type="checkbox" ${state.tv.soundEnabled ? "checked" : ""} style="width:18px;height:18px;" />
            </label>
          </div>
        </div>
      </div>

      <!-- Live Announcement Banner -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📢 ${t.director.announcementTitle}</h3>
          ${state.tv.announcement?.active ? `<span class="pill pill-live">● NO AR</span>` : ""}
        </div>
        <div class="card-body">
          <div class="modal-grid-2">
            <div class="field-group">
              <label class="field-label">${t.director.announcementBadge}</label>
              <input id="inp-ann-badge" class="input-box" value="${escapeHtml(state.tv.announcement?.badge || "AVISO")}" />
            </div>
            <div class="field-group" style="justify-content:flex-end;">
              <div style="display:flex;gap:8px;">
                <button class="btn btn-primary" style="flex:1;" data-action="push-announcement" type="button">🚀 ${t.director.showAnnouncement}</button>
                <button class="btn btn-secondary" data-action="hide-announcement" type="button">${t.director.hideAnnouncement}</button>
              </div>
            </div>
          </div>

          <div class="field-group">
            <textarea id="inp-ann-text" class="input-box" rows="2" placeholder="${escapeHtml(t.director.announcementPlaceholder)}">${escapeHtml(state.tv.announcement?.text || "")}</textarea>
          </div>

          <div class="field-label" style="margin-bottom:8px;">${t.director.quickPresets}</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${t.director.presets
              .map(
                (pr, i) => `
                <button class="btn btn-secondary btn-sm" style="justify-content:flex-start;text-align:left;" data-preset-ann="${i}" type="button">
                  <span class="pill pill-clay">${escapeHtml(pr.badge)}</span>
                  <span style="font-weight:600;">${escapeHtml(pr.text)}</span>
                </button>
              `
              )
              .join("")}
          </div>
        </div>
      </div>

      <!-- Wi-Fi Multi-Device Access & Backup -->
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📡 ${t.director.networkTitle}</h3>
        </div>
        <div class="card-body">
          <p style="margin:0 0 10px;font-size:0.84rem;color:var(--text-secondary);">${t.director.networkHint}</p>
          <div class="field-group">
            <label class="field-label">2º Monitor (Mesmo Computador)</label>
            <div class="url-copy-row">
              <div class="url-code">${escapeHtml(localUrl)}</div>
              <button class="btn btn-secondary btn-sm" data-copy-url="${escapeHtml(localUrl)}" type="button">Copiar</button>
            </div>
          </div>
          <div class="field-group">
            <label class="field-label">Smart TV / Tablet / Celular (Wi-Fi Local)</label>
            <div class="url-copy-row">
              <div class="url-code">${escapeHtml(lanUrl)}</div>
              <button class="btn btn-secondary btn-sm" data-copy-url="${escapeHtml(lanUrl)}" type="button">Copiar</button>
            </div>
          </div>

          <hr style="border:none;border-top:1px solid var(--border-subtle);margin:18px 0;" />

          <h4 class="card-title" style="margin-bottom:12px;">💾 ${t.director.backupTitle}</h4>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" data-action="export-json" type="button">⬇ ${t.director.exportJson}</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              ⬆ ${t.director.importJson}
              <input id="inp-import-json" type="file" accept="application/json" style="display:none;" />
            </label>
            <button class="btn btn-danger btn-sm" data-action="reset-all" type="button">⚠ ${t.director.resetAll}</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ==================== MATCH EDIT / CREATE MODAL ==================== */

function openMatchModal(matchId = null) {
  const t = dict();
  const isNew = !matchId;
  const match = isNew
    ? {
        id: `m-${Date.now()}`,
        number: state.matches.length + 1,
        day: "sabado",
        time: "14:00",
        court: "Quadra 1",
        teamA: { groupId: state.groups[0]?.id || "g1", playerIds: [state.groups[0]?.players[0]?.id || "", state.groups[0]?.players[1]?.id || ""] },
        teamB: { groupId: state.groups[1]?.id || "g2", playerIds: [state.groups[1]?.players[0]?.id || "", state.groups[1]?.players[1]?.id || ""] },
      }
    : getMatchById(state, matchId);

  const allPlayers = getAllPlayers(state);

  const buildPlayerOptions = (groupId, selectedId) => {
    const own = allPlayers.filter((p) => p.groupId === groupId);
    const others = allPlayers.filter((p) => p.groupId !== groupId);
    return `
      <optgroup label="Jogadores do Grupo">
        ${own.map((p) => `<option value="${p.id}" ${p.id === selectedId ? "selected" : ""}>${escapeHtml(p.name)} (${escapeHtml(p.playerClass)})</option>`).join("")}
      </optgroup>
      <optgroup label="Outros Grupos (Substituto)">
        ${others.map((p) => `<option value="${p.id}" ${p.id === selectedId ? "selected" : ""}>[${escapeHtml(p.groupShort)}] ${escapeHtml(p.name)}</option>`).join("")}
      </optgroup>
    `;
  };

  elModalCard.innerHTML = `
    <div class="card-header">
      <h3 class="card-title">${isNew ? t.schedule.addMatch : `${t.schedule.editMatch} #${match.number}`}</h3>
      <button class="btn btn-ghost btn-sm" id="modal-close-btn" type="button">✕</button>
    </div>
    <form id="match-modal-form" class="card-body">
      <div class="modal-grid-2">
        <div class="field-group">
          <label class="field-label">${t.schedule.day}</label>
          <select class="input-box" name="day">
            <option value="sabado" ${match.day === "sabado" ? "selected" : ""}>${t.days.sabado}</option>
            <option value="domingo" ${match.day === "domingo" ? "selected" : ""}>${t.days.domingo}</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">${t.schedule.time}</label>
          <input class="input-box" name="time" value="${escapeHtml(match.time)}" required />
        </div>
      </div>

      <div class="field-group">
        <label class="field-label">${t.schedule.court}</label>
        <input class="input-box" name="court" value="${escapeHtml(match.court || "Quadra 1")}" />
      </div>

      <div class="modal-grid-2" style="margin-top:12px;">
        <div style="padding:12px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border-subtle);">
          <div class="field-label" style="margin-bottom:8px;">${t.schedule.teamA}</div>
          <div class="field-group">
            <label class="field-label">${t.schedule.group}</label>
            <select class="input-box" name="groupA" id="modal-group-a">
              ${state.groups.map((g) => `<option value="${g.id}" ${g.id === match.teamA.groupId ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">${t.schedule.player1}</label>
            <select class="input-box" name="pA1" id="modal-pa1">${buildPlayerOptions(match.teamA.groupId, match.teamA.playerIds[0])}</select>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label">${t.schedule.player2}</label>
            <select class="input-box" name="pA2" id="modal-pa2">${buildPlayerOptions(match.teamA.groupId, match.teamA.playerIds[1])}</select>
          </div>
        </div>

        <div style="padding:12px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border-subtle);">
          <div class="field-label" style="margin-bottom:8px;">${t.schedule.teamB}</div>
          <div class="field-group">
            <label class="field-label">${t.schedule.group}</label>
            <select class="input-box" name="groupB" id="modal-group-b">
              ${state.groups.map((g) => `<option value="${g.id}" ${g.id === match.teamB.groupId ? "selected" : ""}>${escapeHtml(g.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field-group">
            <label class="field-label">${t.schedule.player1}</label>
            <select class="input-box" name="pB1" id="modal-pb1">${buildPlayerOptions(match.teamB.groupId, match.teamB.playerIds[0])}</select>
          </div>
          <div class="field-group" style="margin-bottom:0;">
            <label class="field-label">${t.schedule.player2}</label>
            <select class="input-box" name="pB2" id="modal-pb2">${buildPlayerOptions(match.teamB.groupId, match.teamB.playerIds[1])}</select>
          </div>
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px;">
        <button class="btn btn-secondary" id="modal-cancel-btn" type="button">${t.schedule.cancel}</button>
        <button class="btn btn-primary" type="submit">${t.schedule.save}</button>
      </div>
    </form>
  `;

  elModalBackdrop.classList.remove("hidden");

  const closeModal = () => elModalBackdrop.classList.add("hidden");
  document.getElementById("modal-close-btn").onclick = closeModal;
  document.getElementById("modal-cancel-btn").onclick = closeModal;

  // Update player dropdowns when group changes
  document.getElementById("modal-group-a").onchange = (e) => {
    const gid = e.target.value;
    const grp = getGroupById(state, gid);
    document.getElementById("modal-pa1").innerHTML = buildPlayerOptions(gid, grp?.players[0]?.id || "");
    document.getElementById("modal-pa2").innerHTML = buildPlayerOptions(gid, grp?.players[1]?.id || "");
  };
  document.getElementById("modal-group-b").onchange = (e) => {
    const gid = e.target.value;
    const grp = getGroupById(state, gid);
    document.getElementById("modal-pb1").innerHTML = buildPlayerOptions(gid, grp?.players[0]?.id || "");
    document.getElementById("modal-pb2").innerHTML = buildPlayerOptions(gid, grp?.players[1]?.id || "");
  };

  document.getElementById("match-modal-form").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const updated = {
      day: fd.get("day"),
      time: String(fd.get("time")).trim(),
      court: String(fd.get("court")).trim() || "Quadra 1",
      teamA: { groupId: fd.get("groupA"), playerIds: [fd.get("pA1"), fd.get("pA2")] },
      teamB: { groupId: fd.get("groupB"), playerIds: [fd.get("pB1"), fd.get("pB2")] },
    };

    if (isNew) {
      state.matches.push({
        id: `m-${Date.now()}`,
        number: state.matches.length + 1,
        ...updated,
        status: "scheduled",
        gamesA: 0,
        gamesB: 0,
        pointsA: 0,
        pointsB: 0,
        server: "A",
        winner: null,
        gameLog: [],
        pointHistory: [],
        timer: { running: false, elapsedSeconds: 0, startedAt: null },
        note: "",
        sidesSwapped: false,
      });
    } else {
      Object.assign(match, updated);
    }

    closeModal();
    await commitState(isNew ? "Novo jogo adicionado!" : "Jogo atualizado!");
  };
}

/* ==================== QUICK WINNER / RESULT MODAL ==================== */

function openQuickResultModal(matchId, preselectedWinner = null) {
  const t = dict();
  const lang = state.meta.language || "pt";
  const match = getMatchById(state, matchId);
  if (!match) return;

  const gA = getGroupById(state, match.teamA.groupId) || { name: "Grupo A", shortName: "A", color: "#D15422" };
  const gB = getGroupById(state, match.teamB.groupId) || { name: "Grupo B", shortName: "B", color: "#2563EB" };
  const targetGames = state.meta.rules.targetGames || 6;

  let chosenWinner = preselectedWinner || match.winner || "A";
  let celebrateOnTv = match.id === state.activeMatchId;

  const closeModal = () => elModalBackdrop.classList.add("hidden");

  const renderModalContent = () => {
    const winGroup = chosenWinner === "A" ? gA : gB;
    const winPair = formatPairNames(state, chosenWinner === "A" ? match.teamA : match.teamB);
    const defaultGA = chosenWinner === "A" ? targetGames : Math.min(targetGames - 1, match.gamesA || 0);
    const defaultGB = chosenWinner === "B" ? targetGames : Math.min(targetGames - 1, match.gamesB || 0);

    const scorePills = [0, 1, 2, 3, 4, 5]
      .map((loserGames) => {
        const g1 = chosenWinner === "A" ? targetGames : loserGames;
        const g2 = chosenWinner === "B" ? targetGames : loserGames;
        return `<button class="quick-score-pill-lg" data-qr-score="${g1}-${g2}" type="button">${g1} × ${g2}</button>`;
      })
      .join("");

    elModalCard.innerHTML = `
      <div class="card-header">
        <div>
          <h3 class="card-title">🏆 ${lang === "en" ? "Declare Match Winner" : "Definir Vencedor da Partida"}</h3>
          <div style="font-size:0.76rem;color:var(--text-muted);font-weight:700;margin-top:2px;">
            #${match.number} • ${escapeHtml(t.days[match.day] || match.day)} ${escapeHtml(match.time)} • ${escapeHtml(match.court || "Quadra 1")}
          </div>
        </div>
        <button class="btn btn-ghost btn-sm" id="qr-close-btn" type="button">✕</button>
      </div>

      <div class="card-body">
        <div class="field-label" style="margin-bottom:8px;">1. ${lang === "en" ? "Who won?" : "Quem venceu a partida?"}</div>
        <div class="winner-pick-grid">
          <button class="winner-pick-card ${chosenWinner === "A" ? "selected" : ""}" style="--pick-color:${gA.color}" data-qr-pick="A" type="button">
            <div class="winner-pick-sub">${escapeHtml(gA.name)} ${chosenWinner === "A" ? "• ★ VENCEDOR" : ""}</div>
            <div class="winner-pick-title">${escapeHtml(formatPairNames(state, match.teamA))}</div>
          </button>
          <button class="winner-pick-card ${chosenWinner === "B" ? "selected" : ""}" style="--pick-color:${gB.color}" data-qr-pick="B" type="button">
            <div class="winner-pick-sub">${escapeHtml(gB.name)} ${chosenWinner === "B" ? "• ★ VENCEDOR" : ""}</div>
            <div class="winner-pick-title">${escapeHtml(formatPairNames(state, match.teamB))}</div>
          </button>
        </div>

        <div class="field-label">2. ${lang === "en" ? `Click a final score for ${winGroup.name} (1-click save):` : `Escolha o placar para ${winGroup.name} (salva em 1 clique):`}</div>
        <div style="font-size:0.75rem;color:var(--text-muted);margin-top:2px;">
          ${escapeHtml(winPair)}
        </div>

        <div class="quick-score-chips-grid">
          ${scorePills}
          <button class="quick-score-pill-lg alt" data-qr-wo="1" type="button">W.O. (${chosenWinner === "A" ? "6×0" : "0×6"})</button>
          <button class="quick-score-pill-lg alt" data-qr-noscore="1" type="button">${lang === "en" ? "Winner Only" : "Só Vencedor"}</button>
        </div>

        <form id="qr-custom-form" class="custom-score-row">
          <span class="field-label" style="margin:0;">${lang === "en" ? "Custom score:" : "Placar manual:"}</span>
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:0.76rem;font-weight:800;color:${gA.color}">${escapeHtml(gA.shortName)}</span>
            <input id="qr-custom-a" class="custom-score-input" type="number" min="0" max="99" value="${defaultGA}" />
            <span style="font-weight:800;">×</span>
            <input id="qr-custom-b" class="custom-score-input" type="number" min="0" max="99" value="${defaultGB}" />
            <span style="font-size:0.76rem;font-weight:800;color:${gB.color}">${escapeHtml(gB.shortName)}</span>
          </div>
          <button class="btn btn-primary btn-sm" type="submit" style="margin-left:auto;">✓ ${lang === "en" ? "Save Score" : "Salvar Placar"}</button>
        </form>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);flex-wrap:wrap;">
          <label style="display:inline-flex;align-items:center;gap:8px;font-size:0.8rem;font-weight:700;cursor:pointer;">
            <input id="qr-celebrate-chk" type="checkbox" ${celebrateOnTv ? "checked" : ""} />
            <span>🎉 ${lang === "en" ? "Show celebration on 2nd Monitor" : "Exibir comemoração no 2º Monitor (TV)"}</span>
          </label>
          <div style="display:flex;gap:8px;">
            ${
              match.status === "finished" || match.status === "wo"
                ? `<button class="btn btn-danger btn-xs" id="qr-clear-btn" type="button">↺ ${lang === "en" ? "Clear Result" : "Limpar Resultado"}</button>`
                : ""
            }
            <button class="btn btn-secondary btn-sm" id="qr-cancel-btn" type="button">${t.schedule.cancel}</button>
          </div>
        </div>
      </div>
    `;

    document.getElementById("qr-close-btn").onclick = closeModal;
    document.getElementById("qr-cancel-btn").onclick = closeModal;

    const celChk = document.getElementById("qr-celebrate-chk");
    celChk.onchange = () => {
      celebrateOnTv = celChk.checked;
    };

    const clearBtn = document.getElementById("qr-clear-btn");
    if (clearBtn) {
      clearBtn.onclick = async () => {
        resetMatchScore(state, match.id);
        closeModal();
        await commitState("Resultado limpo — jogo voltou para Agendado.");
      };
    }

    elModalCard.querySelectorAll("[data-qr-pick]").forEach((btn) => {
      btn.onclick = () => {
        chosenWinner = btn.dataset.qrPick;
        renderModalContent();
      };
    });

    elModalCard.querySelectorAll("[data-qr-score]").forEach((btn) => {
      btn.onclick = async () => {
        const [sA, sB] = btn.dataset.qrScore.split("-").map(Number);
        declareMatchWinner(state, match.id, {
          winner: chosenWinner,
          gamesA: sA,
          gamesB: sB,
          celebrate: celebrateOnTv,
        });
        closeModal();
        await commitState(`🏆 ${winGroup.name} venceu (${sA}×${sB})! Classificação atualizada!`);
      };
    });

    const woBtn = elModalCard.querySelector("[data-qr-wo]");
    if (woBtn) {
      woBtn.onclick = async () => {
        declareMatchWinner(state, match.id, {
          winner: chosenWinner,
          isWO: true,
          celebrate: celebrateOnTv,
        });
        closeModal();
        await commitState(`🏆 ${winGroup.name} venceu por W.O.!`);
      };
    }

    const noScoreBtn = elModalCard.querySelector("[data-qr-noscore]");
    if (noScoreBtn) {
      noScoreBtn.onclick = async () => {
        declareMatchWinner(state, match.id, {
          winner: chosenWinner,
          noScore: true,
          celebrate: celebrateOnTv,
        });
        closeModal();
        await commitState(`🏆 Vitória registrada para ${winGroup.name} (+1 pt)!`);
      };
    }

    document.getElementById("qr-custom-form").onsubmit = async (e) => {
      e.preventDefault();
      const sA = Number(document.getElementById("qr-custom-a").value) || 0;
      const sB = Number(document.getElementById("qr-custom-b").value) || 0;
      declareMatchWinner(state, match.id, {
        winner: chosenWinner,
        gamesA: sA,
        gamesB: sB,
        celebrate: celebrateOnTv,
      });
      closeModal();
      await commitState(`🏆 ${winGroup.name} venceu (${sA}×${sB})!`);
    };
  };

  renderModalContent();
  elModalBackdrop.classList.remove("hidden");
}

/* ==================== MAIN RENDER ==================== */

function renderAll() {
  if (!state) return;
  renderTopbarAndNav();

  if (activeTab === "live") elWorkspace.innerHTML = renderLiveTab();
  else if (activeTab === "schedule") elWorkspace.innerHTML = renderScheduleTab();
  else if (activeTab === "teams") elWorkspace.innerHTML = renderTeamsTab();
  else if (activeTab === "standings") elWorkspace.innerHTML = renderStandingsTab();
  else if (activeTab === "director") elWorkspace.innerHTML = renderDirectorTab();
}

/* ==================== EVENT DELEGATION ==================== */

document.getElementById("btn-open-scoreboard").addEventListener("click", openSecondMonitorWindow);

document.getElementById("btn-lang-toggle").addEventListener("click", async () => {
  if (!state) return;
  state.meta.language = state.meta.language === "pt" ? "en" : "pt";
  await commitState();
});

document.getElementById("btn-theme-toggle").addEventListener("click", () => {
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "light" : "dark");
  document.getElementById("btn-theme-toggle").textContent = isDark ? "🌙" : "☀️";
  localStorage.setItem("fast_calafate_admin_theme", isDark ? "light" : "dark");
});

elNav.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tab]");
  if (!btn) return;
  activeTab = btn.dataset.tab;
  renderAll();
});

elWorkspace.addEventListener("click", async (e) => {
  if (!state) return;
  const target = e.target.closest("button");
  if (!target) return;

  // Live day filter
  if (target.dataset.liveDay) {
    liveFilterDay = target.dataset.liveDay;
    renderAll();
    return;
  }

  // Schedule day filter
  if (target.dataset.schedDay) {
    scheduleFilterDay = target.dataset.schedDay;
    renderAll();
    return;
  }

  // Select active match
  if (target.dataset.selectMatch) {
    state.activeMatchId = target.dataset.selectMatch;
    await commitState();
    return;
  }

  // Open match in Live tab
  if (target.dataset.openLive) {
    state.activeMatchId = target.dataset.openLive;
    activeTab = "live";
    await commitState();
    return;
  }

  // Point-by-point
  if (target.dataset.addPoint) {
    const res = awardPoint(state, state.activeMatchId, target.dataset.addPoint);
    if (res === "match_win") await commitState("🏆 Partida finalizada! Placar atualizado na TV!");
    else if (res === "deciding_point") await commitState("⚡ Ponto Decisivo (NO-AD)!");
    else await commitState();
    return;
  }

  // Direct Game +/-
  if (target.dataset.adjGame) {
    const side = target.dataset.adjGame;
    const delta = Number(target.dataset.delta);
    adjustGame(state, state.activeMatchId, side, delta);
    await commitState();
    return;
  }

  // Quick final score presets
  if (target.dataset.quickScore) {
    const [gA, gB] = target.dataset.quickScore.split("-").map(Number);
    setDirectScore(state, state.activeMatchId, gA, gB);
    await commitState(`Placar registrado: ${gA}×${gB}`);
    return;
  }

  // W.O.
  if (target.dataset.wo) {
    declareMatchWinner(state, state.activeMatchId, { winner: target.dataset.wo, isWO: true, celebrate: true });
    await commitState("W.O. registrado!");
    return;
  }

  // Winner-only (without detailed game score)
  if (target.dataset.winOnly) {
    const side = target.dataset.winOnly;
    const m = getMatchById(state, state.activeMatchId);
    const grp = getGroupById(state, side === "A" ? m?.teamA.groupId : m?.teamB.groupId);
    declareMatchWinner(state, state.activeMatchId, { winner: side, noScore: true, celebrate: true });
    await commitState(`🏆 Vitória registrada para ${grp?.name || "dupla"} (+1 pt)!`);
    return;
  }

  // Quick Result Modal (from Live header or any Schedule card)
  if (target.dataset.quickResult) {
    openQuickResultModal(target.dataset.quickResult, target.dataset.preselectWinner || null);
    return;
  }

  // Set server
  if (target.dataset.setServer) {
    const m = getMatchById(state, state.activeMatchId);
    if (m) {
      m.server = target.dataset.setServer;
      await commitState();
    }
    return;
  }

  // Set TV Scene
  if (target.dataset.setScene) {
    state.tv.scene = target.dataset.setScene;
    await commitState(`2º Monitor → ${dict().director.scenes[state.tv.scene]}`);
    return;
  }

  // Edit match modal
  if (target.dataset.editMatch) {
    openMatchModal(target.dataset.editMatch);
    return;
  }

  // Delete match
  if (target.dataset.deleteMatch) {
    if (!confirm("Remover este jogo da programação?")) return;
    state.matches = state.matches.filter((m) => m.id !== target.dataset.deleteMatch);
    state.matches.forEach((m, idx) => (m.number = idx + 1));
    if (state.activeMatchId === target.dataset.deleteMatch) {
      state.activeMatchId = state.matches[0]?.id || null;
    }
    await commitState("Jogo removido.");
    return;
  }

  // Set captain
  if (target.dataset.setCaptain) {
    const [gid, pid] = target.dataset.setCaptain.split(":");
    const g = getGroupById(state, gid);
    if (g) {
      g.captainId = pid;
      await commitState("Capitão atualizado!");
    }
    return;
  }

  // Toggle player active/absent
  if (target.dataset.toggleActive) {
    const [gid, pid] = target.dataset.toggleActive.split(":");
    const g = getGroupById(state, gid);
    const p = g?.players.find((x) => x.id === pid);
    if (p) {
      p.active = p.active === false ? true : false;
      await commitState(p.active ? `${p.name} disponível` : `${p.name} marcado como ausente`);
    }
    return;
  }

  // Delete player
  if (target.dataset.deletePlayer) {
    if (!confirm(dict().teams.deletePlayerConfirm)) return;
    const [gid, pid] = target.dataset.deletePlayer.split(":");
    const g = getGroupById(state, gid);
    if (g) {
      g.players = g.players.filter((x) => x.id !== pid);
      if (g.captainId === pid) g.captainId = g.players[0]?.id || null;
      await commitState("Jogador removido.");
    }
    return;
  }

  // Quick preset announcement
  if (target.dataset.presetAnn !== undefined) {
    const preset = dict().director.presets[Number(target.dataset.presetAnn)];
    if (preset) {
      state.tv.announcement = { active: true, badge: preset.badge, text: preset.text, updatedAt: Date.now() };
      await commitState("📢 Aviso enviado para o 2º Monitor!");
    }
    return;
  }

  // Copy URL
  if (target.dataset.copyUrl) {
    try {
      await navigator.clipboard.writeText(target.dataset.copyUrl);
      showToast("Link copiado!");
    } catch (_) {
      showToast("Selecione e copie o link manualmente.");
    }
    return;
  }

  // General Actions
  const action = target.dataset.action;
  if (!action) return;

  const match = getMatchById(state, state.activeMatchId);
  if (action === "open-tv") {
    openSecondMonitorWindow();
  } else if (action === "start-match" && match) {
    match.status = "live";
    startMatchTimer(match);
    state.tv.scene = "broadcast";
    await commitState("🎾 Partida iniciada ao vivo!");
  } else if (action === "finish-match" && match) {
    match.status = "finished";
    match.winner = match.gamesA >= match.gamesB ? "A" : "B";
    pauseMatchTimer(match);
    state.tv.celebration = { matchId: match.id, triggeredAt: Date.now() };
    await commitState("🏆 Partida finalizada!");
  } else if (action === "reopen-match" && match) {
    match.status = "live";
    match.winner = null;
    await commitState("Partida reaberta.");
  } else if (action === "reset-match" && match) {
    if (!confirm("Zerar o placar desta partida?")) return;
    resetMatchScore(state, match.id);
    await commitState("Placar zerado.");
  } else if (action === "undo" && match) {
    if (undoLastAction(state, match.id)) {
      await commitState("↶ Última ação desfeita.");
    }
  } else if (action === "swap-sides" && match) {
    match.sidesSwapped = !match.sidesSwapped;
    await commitState();
  } else if (action === "celebrate" && match) {
    state.tv.celebration = { matchId: match.id, triggeredAt: Date.now() };
    await commitState("🎉 Comemoração disparada na TV!");
  } else if (action === "toggle-timer" && match) {
    if (match.timer?.running) pauseMatchTimer(match);
    else startMatchTimer(match);
    await commitState();
  } else if (action === "reset-timer" && match) {
    match.timer = { running: false, elapsedSeconds: 0, startedAt: null };
    await commitState();
  } else if (action === "next-match") {
    const upcoming = getNextUpcomingMatches(state, state.activeMatchId);
    if (upcoming.length > 0) {
      state.activeMatchId = upcoming[0].id;
      await commitState(`Selecionado: Jogo #${upcoming[0].number} (${upcoming[0].time})`);
    } else {
      showToast("Não há mais jogos agendados pendentes.");
    }
  } else if (action === "new-match") {
    openMatchModal(null);
  } else if (action === "add-group") {
    const idx = state.groups.length + 1;
    const color = GROUP_PALETTE[(idx - 1) % GROUP_PALETTE.length];
    state.groups.push({
      id: `g-${Date.now()}`,
      name: `Grupo ${idx}`,
      shortName: `G${idx}`,
      captainTitle: "Capitão",
      captainId: null,
      color,
      badgeEmoji: "🎾",
      players: [],
    });
    await commitState(`Grupo ${idx} criado!`);
  } else if (action === "push-announcement") {
    const badge = document.getElementById("inp-ann-badge")?.value?.trim() || "AVISO";
    const text = document.getElementById("inp-ann-text")?.value?.trim() || "";
    if (!text) return;
    state.tv.announcement = { active: true, badge, text, updatedAt: Date.now() };
    await commitState("📢 Aviso exibido no 2º Monitor!");
  } else if (action === "hide-announcement") {
    state.tv.announcement = { ...state.tv.announcement, active: false, updatedAt: Date.now() };
    await commitState("Aviso ocultado.");
  } else if (action === "export-json") {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `fast-calafate-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast("Backup JSON exportado!");
  } else if (action === "reset-all") {
    if (!confirm(dict().director.resetConfirm)) return;
    state = createInitialTournamentState();
    await commitState("Dados restaurados para a tabela original!");
  }
});

// Change events (inline player swap, roster edits, TV toggles, JSON import)
elWorkspace.addEventListener("change", async (e) => {
  if (!state) return;
  const el = e.target;

  // Quick player substitution in Live Desk
  if (el.dataset.subSide) {
    const m = getMatchById(state, state.activeMatchId);
    if (!m) return;
    const side = el.dataset.subSide;
    const slot = Number(el.dataset.subSlot);
    const team = side === "A" ? m.teamA : m.teamB;
    team.playerIds[slot] = el.value;
    await commitState("Substituição aplicada em tempo real!");
    return;
  }

  // Court / Note inputs
  if (el.id === "inp-match-court" || el.id === "inp-match-note") {
    const m = getMatchById(state, state.activeMatchId);
    if (!m) return;
    if (el.id === "inp-match-court") m.court = el.value.trim();
    if (el.id === "inp-match-note") m.note = el.value.trim();
    await commitState();
    return;
  }

  // Edit Group Name / Color / Captain Title
  if (el.dataset.editGroupName) {
    const g = getGroupById(state, el.dataset.editGroupName);
    if (g && el.value.trim()) {
      g.name = el.value.trim();
      await commitState("Nome do grupo atualizado!");
    }
    return;
  }
  if (el.dataset.editGroupColor) {
    const g = getGroupById(state, el.dataset.editGroupColor);
    if (g) {
      g.color = el.value;
      await commitState();
    }
    return;
  }
  if (el.dataset.editCaptainTitle) {
    const g = getGroupById(state, el.dataset.editCaptainTitle);
    if (g) {
      g.captainTitle = el.value;
      await commitState();
    }
    return;
  }

  // Edit Player Name / Class
  if (el.dataset.editPlayerName) {
    const [gid, pid] = el.dataset.editPlayerName.split(":");
    const p = getGroupById(state, gid)?.players.find((x) => x.id === pid);
    if (p && el.value.trim()) {
      p.name = el.value.trim();
      await commitState("Nome atualizado em todos os jogos!");
    }
    return;
  }
  if (el.dataset.editPlayerClass) {
    const [gid, pid] = el.dataset.editPlayerClass.split(":");
    const p = getGroupById(state, gid)?.players.find((x) => x.id === pid);
    if (p) {
      p.playerClass = el.value;
      await commitState();
    }
    return;
  }

  // Move Player to another Group
  if (el.dataset.movePlayer && el.value) {
    const [fromGid, pid] = el.dataset.movePlayer.split(":");
    const toGid = el.value;
    const fromG = getGroupById(state, fromGid);
    const toG = getGroupById(state, toGid);
    if (fromG && toG) {
      const idx = fromG.players.findIndex((x) => x.id === pid);
      if (idx >= 0) {
        const [player] = fromG.players.splice(idx, 1);
        toG.players.push(player);
        if (fromG.captainId === pid) fromG.captainId = fromG.players[0]?.id || null;
        await commitState(`${player.name} transferido para ${toG.name}!`);
      }
    }
    return;
  }

  // Scoring mode change
  if (el.id === "sel-scoring-mode") {
    if (!state.meta.rules) state.meta.rules = {};
    state.meta.rules.scoringMode = el.value;
    const mode = getActiveScoringMode(state);
    await commitState(`Pontuação: ${mode.labelPt}`);
    return;
  }

  // Director toggles
  if (el.id === "chk-autocycle") {
    state.tv.autoCycle = el.checked;
    await commitState();
    return;
  }
  if (el.id === "inp-cycle-sec") {
    state.tv.autoCycleSeconds = Math.max(8, Math.min(120, Number(el.value) || 20));
    await commitState();
    return;
  }
  if (el.id === "chk-sound") {
    state.tv.soundEnabled = el.checked;
    await commitState();
    return;
  }

  // JSON Import
  if (el.id === "inp-import-json" && el.files?.[0]) {
    try {
      const text = await el.files[0].text();
      const imported = JSON.parse(text);
      if (!Array.isArray(imported.groups) || !Array.isArray(imported.matches)) {
        throw new Error("Formato inválido");
      }
      state = imported;
      await commitState("Backup restaurado com sucesso!");
    } catch (err) {
      showToast("Erro ao importar JSON: " + err.message);
    }
  }
});

// Add Player form submission
elWorkspace.addEventListener("submit", async (e) => {
  const form = e.target.closest("[data-add-player-form]");
  if (!form || !state) return;
  e.preventDefault();
  const gid = form.dataset.addPlayerForm;
  const g = getGroupById(state, gid);
  if (!g) return;
  const fd = new FormData(form);
  const name = String(fd.get("playerName") || "").trim();
  const playerClass = String(fd.get("playerClass") || "5ª classe");
  if (!name) return;

  const newPlayer = { id: `p-${Date.now()}-${Math.floor(Math.random() * 999)}`, name, playerClass, active: true };
  g.players.push(newPlayer);
  if (!g.captainId) g.captainId = newPlayer.id;
  await commitState(`${name} adicionado ao ${g.name}!`);
});

// Keyboard shortcuts on Live Tab (Q = Point A, P = Point B, Z = Undo)
window.addEventListener("keydown", async (e) => {
  if (!state || activeTab !== "live") return;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const k = e.key.toLowerCase();
  if (k === "q") {
    awardPoint(state, state.activeMatchId, "A");
    await commitState();
  } else if (k === "p") {
    awardPoint(state, state.activeMatchId, "B");
    await commitState();
  } else if (k === "z") {
    if (undoLastAction(state, state.activeMatchId)) {
      await commitState("↶ Desfeito");
    }
  }
});

// Live 1-second timer tick (updates timer text smoothly without re-rendering inputs)
setInterval(() => {
  if (!state || activeTab !== "live") return;
  const m = getMatchById(state, state.activeMatchId);
  if (!m || !m.timer?.running) return;
  const valEl = document.getElementById("live-timer-val");
  const boxEl = document.getElementById("live-timer-box");
  if (valEl) {
    const elapsed = getLiveElapsedSeconds(m);
    valEl.textContent = formatDuration(elapsed);
    if (boxEl) {
      boxEl.classList.toggle("overtime", elapsed > (state.meta.rules.estimatedMinutes || 40) * 60);
    }
  }
}, 1000);

// Restore saved theme
const savedTheme = localStorage.getItem("fast_calafate_admin_theme");
if (savedTheme === "dark") {
  document.documentElement.setAttribute("data-theme", "dark");
  document.getElementById("btn-theme-toggle").textContent = "☀️";
}

// Boot
(async function boot() {
  await sync.init();
  networkInfo = await sync.fetchNetworkInfo();
  if (activeTab === "director") renderAll();
})();
