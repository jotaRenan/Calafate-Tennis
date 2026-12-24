/**
 * Monitor 2 — Roland-Garros / Philippe-Chatrier Broadcast TV Scoreboard Controller
 * Subscribes in real time to Admin changes via SyncClient (SSE + BroadcastChannel)
 */

import { getDict } from "./i18n.js";
import { SyncClient } from "./sync-client.js";
import { soundFX } from "./sound-fx.js";
import { renderFastCalafateCrest, renderServeSlash } from "./rg-crest.js";
import {
  formatPoint,
  getGroupById,
  getTeamDisplayPlayers,
  formatPairNames,
  getMatchById,
  isDecidingPoint,
  getCriticalPointState,
  getLiveElapsedSeconds,
  formatDuration,
  computeGroupStandings,
  computePlayerStats,
  getTournamentProgress,
  getNextUpcomingMatches,
  getRecentFinishedMatches,
  getActiveScoringMode,
  formatPoints,
} from "./scoring-engine.js";

const CYCLE_SCENES = ["broadcast", "standings", "schedule"];

let state = null;
let prevSnapshot = null;
let lastCelebrationTs = 0;
let lastAnnouncementTs = 0;
let localSceneOverride = null;
let cycleTimer = null;
let celebrationDismissTimer = null;

const elStage = document.getElementById("tv-stage");
const elTicker = document.getElementById("tv-ticker");
const elAnnBar = document.getElementById("tv-announcement-bar");
const elCelebration = document.getElementById("celebration-overlay");

// Mount signature circular Fast Calafate crest in header
const crestSlot = document.getElementById("tv-crest-slot");
if (crestSlot) crestSlot.innerHTML = renderFastCalafateCrest(56, "tv-hdr");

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

const sync = new SyncClient({
  role: "scoreboard",
  onState(nextState) {
    const oldMatch = prevSnapshot ? getMatchById(prevSnapshot, prevSnapshot.activeMatchId) : null;
    const newMatch = getMatchById(nextState, nextState.activeMatchId);

    state = nextState;
    localSceneOverride = null;
    handleSoundAndCelebrations(oldMatch, newMatch, nextState);
    prevSnapshot = JSON.parse(JSON.stringify(nextState));
    setupAutoCycle();
    renderTV();
  },
});

function triggerVoiceAnnouncement(nextState) {
  const ann = nextState?.tv?.announcement;
  if (!ann?.active || !ann.text) return;
  const lang = nextState?.meta?.language || "pt";
  soundFX.announceWithVoice({
    badge: ann.badge,
    text: ann.text,
    lang,
    onStart: () => elAnnBar?.classList.add("is-speaking"),
    onEnd: () => elAnnBar?.classList.remove("is-speaking"),
  });
}

function handleSoundAndCelebrations(oldMatch, newMatch, nextState) {
  const soundOn = nextState.tv?.soundEnabled !== false;
  const isInitialHydration = !prevSnapshot;

  const annTs = nextState.tv?.announcement?.updatedAt || 0;
  if (annTs > lastAnnouncementTs) {
    const isFresh = Date.now() - annTs < 12000;
    lastAnnouncementTs = annTs;
    if (nextState.tv?.announcement?.active && soundOn && (!isInitialHydration || isFresh)) {
      triggerVoiceAnnouncement(nextState);
    }
  }

  const celebTs = nextState.tv?.celebration?.triggeredAt || 0;
  if (celebTs > lastCelebrationTs) {
    const isFresh = Date.now() - celebTs < 12000;
    lastCelebrationTs = celebTs;
    if (isFresh && nextState.tv?.celebration?.matchId) {
      triggerCelebration(nextState.tv.celebration.matchId);
      if (soundOn) soundFX.matchWin();
      return;
    }
  }

  if (!soundOn || !oldMatch || !newMatch || oldMatch.id !== newMatch.id) return;

  if (newMatch.gamesA > oldMatch.gamesA || newMatch.gamesB > oldMatch.gamesB) {
    if (newMatch.status === "finished") soundFX.matchWin();
    else soundFX.game();
  } else if (newMatch.pointsA !== oldMatch.pointsA || newMatch.pointsB !== oldMatch.pointsB) {
    if (newMatch.pointsA === 3 && newMatch.pointsB === 3) soundFX.decidingPoint();
    else soundFX.point();
  }
}

/* ==================== CONFETTI & CELEBRATION ==================== */

let confettiParticles = [];
let confettiAnimId = null;

function launchConfetti(accentColor = "#C8A44D") {
  const canvas = document.getElementById("confetti-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = [accentColor, "#FFFFFF", "#D15422", "#1A9E5C", "#C8A44D", "#F3E5B8"];
  confettiParticles = Array.from({ length: 135 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * 240,
    w: 7 + Math.random() * 8,
    h: 5 + Math.random() * 10,
    vx: (Math.random() - 0.5) * 4.5,
    vy: 3 + Math.random() * 5.2,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  if (confettiAnimId) cancelAnimationFrame(confettiAnimId);
  const startTime = Date.now();

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = 0;
    for (const p of confettiParticles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06;
      p.rot += p.vrot;
      if (p.y < canvas.height + 40) alive++;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (alive > 0 && Date.now() - startTime < 8500) {
      confettiAnimId = requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      confettiAnimId = null;
    }
  }
  tick();
}

function triggerCelebration(matchId) {
  if (!state) return;
  const m = getMatchById(state, matchId);
  if (!m || !m.winner) return;

  const t = dict();
  const winTeam = m.winner === "A" ? m.teamA : m.teamB;
  const loseTeam = m.winner === "A" ? m.teamB : m.teamA;
  const winGroup = getGroupById(state, winTeam.groupId);
  const loseGroup = getGroupById(state, loseTeam.groupId);

  const scoreLabel = m.noScore ? "VITÓRIA" : `${m.gamesA} × ${m.gamesB}`;
  elCelebration.innerHTML = `
    <div class="celebration-card">
      <div class="celebration-top-bar">${escapeHtml(t.live.winnerBanner)} • ${escapeHtml(winGroup?.name || "")}</div>
      <div class="celebration-body">
        ${renderFastCalafateCrest(74, "celeb-crest")}
        <div class="celebration-names">${escapeHtml(formatPairNames(state, winTeam))}</div>
        <div style="font-size:1.05rem;color:rgba(255,255,255,0.75);font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
          VS ${escapeHtml(formatPairNames(state, loseTeam))} (${escapeHtml(loseGroup?.name || "")})
        </div>
        <div class="celebration-score-plate">
          <div class="celebration-score-games tabular">${scoreLabel}</div>
          <div class="celebration-score-tag">${m.status === "wo" ? "W.O." : "FINAL"}</div>
        </div>
      </div>
    </div>
  `;
  elCelebration.classList.remove("hidden");
  launchConfetti(winGroup?.color || "#C8A44D");

  clearTimeout(celebrationDismissTimer);
  celebrationDismissTimer = setTimeout(() => {
    elCelebration.classList.add("hidden");
  }, 8500);
}

elCelebration.addEventListener("click", () => {
  elCelebration.classList.add("hidden");
});

/* ==================== AUTO-CYCLE ==================== */

function setupAutoCycle() {
  clearInterval(cycleTimer);
  if (!state?.tv?.autoCycle) return;
  const ms = Math.max(8, state.tv.autoCycleSeconds || 20) * 1000;
  cycleTimer = setInterval(() => {
    const current = localSceneOverride || state.tv.scene || "broadcast";
    const idx = CYCLE_SCENES.indexOf(current);
    localSceneOverride = CYCLE_SCENES[(idx + 1) % CYCLE_SCENES.length];
    renderTV();
  }, ms);
}

/* ==================== SCENE 1: PHILIPPE-CHATRIER BROADCAST ==================== */

function renderBroadcastScene() {
  const t = dict();
  const lang = state.meta.language || "pt";
  const mode = getActiveScoringMode(state);
  const match = getMatchById(state, state.activeMatchId);
  const standings = computeGroupStandings(state);

  if (!match) {
    return `<div class="rg-scene-panel"><div class="rg-scene-body"><h2>${escapeHtml(t.tv.allDone)}</h2></div></div>`;
  }

  const groupA = getGroupById(state, match.teamA.groupId) || { name: "Grupo A", shortName: "G1", color: "#D15422" };
  const groupB = getGroupById(state, match.teamB.groupId) || { name: "Grupo B", shortName: "G2", color: "#2563EB" };
  const playersA = getTeamDisplayPlayers(state, match.teamA);
  const playersB = getTeamDisplayPlayers(state, match.teamB);
  const deciding = isDecidingPoint(match, state.meta.rules);
  const critical = getCriticalPointState(match, state.meta.rules);
  const targetGames = state.meta.rules.targetGames || 6;

  // Dynamic Championship Top Tab (like "1/8 FINALE SIMPLE DAMES" or "3 CHAMPIONSHIP POINTS")
  let topTabClass = "";
  let topTabContent = "";
  if (match.status === "finished" || match.status === "wo") {
    topTabClass = "is-winner";
    const winGroup = match.winner === "A" ? groupA : groupB;
    topTabContent = `🏆 ${escapeHtml(match.status === "wo" ? "VITÓRIA POR W.O." : "PARTIDA ENCERRADA")} • ${escapeHtml(winGroup.name)}`;
  } else if (deciding) {
    topTabClass = "is-alert";
    topTabContent = `⚡ ${escapeHtml(t.live.decidingPoint)} • 40 × 40${critical.type === "match" ? ` • ${escapeHtml(t.live.matchPoint)}` : ""}`;
  } else if (critical.type === "match") {
    topTabClass = "is-alert";
    const mpGroup = critical.side === "A" ? groupA : groupB;
    topTabContent = `★ ${escapeHtml(t.live.matchPoint)} • ${escapeHtml(mpGroup.name)}`;
  } else if (match.status === "live") {
    topTabContent = `<span class="rg-live-dot"></span> ${escapeHtml(t.tv.liveBadge)} • ${escapeHtml(t.tv.matchLabel(match.number))} • ${escapeHtml(t.days[match.day] || match.day)} ${escapeHtml(match.time)}`;
  } else {
    topTabContent = `${escapeHtml(t.tv.scheduledBadge)} • ${escapeHtml(t.tv.matchLabel(match.number))} • ${escapeHtml(t.days[match.day] || match.day)} ${escapeHtml(match.time)}`;
  }

  const renderRow = (side, group, players, games, points) => {
    const isServing = match.server === side && match.status !== "finished" && match.status !== "wo";
    const isWinner = match.winner === side;
    const isDone = match.status === "finished" || match.status === "wo";
    const pips = Array.from({ length: targetGames }, (_, i) => `<div class="rg-pip ${i < games ? "filled" : ""}"></div>`).join("");
    const namesHtml = players
      .map((p) => `<span>${escapeHtml(p.name)}</span>`)
      .join(`<span class="rg-slash-sep">/</span>`);
    const classesText = players.map((p) => p.playerClass).filter(Boolean).join(" • ");

    return `
      <div class="rg-score-row ${isWinner ? "is-winner" : ""}" style="--row-color:${group.color}">
        <div class="rg-team-cell">
          ${renderServeSlash(isServing)}
          <div class="rg-team-text">
            <div class="rg-group-kicker">
              <span class="rg-group-tag">${escapeHtml(group.name)}</span>
              ${isWinner ? `<span class="rg-winner-pill">★ VENCEDOR</span>` : ""}
            </div>
            <div class="rg-players-title">${namesHtml}</div>
            <div class="rg-sub-row">
              <span class="rg-classes-line">${escapeHtml(classesText)}</span>
              <div class="rg-pips-track">${pips}</div>
            </div>
          </div>
        </div>
        <div class="rg-games-cell tabular">${match.noScore ? (isWinner ? "✓" : "—") : games}</div>
        <div class="rg-points-cell tabular ${isDone ? "is-done" : ""}">${isDone ? "—" : formatPoint(points)}</div>
      </div>
    `;
  };

  const rowsOrder = match.sidesSwapped
    ? renderRow("B", groupB, playersB, match.gamesB, match.pointsB) + renderRow("A", groupA, playersA, match.gamesA, match.pointsA)
    : renderRow("A", groupA, playersA, match.gamesA, match.pointsA) + renderRow("B", groupB, playersB, match.gamesB, match.pointsB);

  const topGroup = match.sidesSwapped ? groupB : groupA;
  const botGroup = match.sidesSwapped ? groupA : groupB;
  const topSide = match.sidesSwapped ? "B" : "A";
  const botSide = match.sidesSwapped ? "A" : "B";

  const momentumHtml =
    match.gameLog && match.gameLog.length
      ? `
        <div class="rg-momentum" aria-label="Sequência de games">
          <div class="rg-momentum-labels">
            <span style="color:${topGroup.color}">${escapeHtml(topGroup.shortName)}</span>
            <span style="color:${botGroup.color}">${escapeHtml(botGroup.shortName)}</span>
          </div>
          <div class="rg-momentum-cols">
            ${match.gameLog
              .map(
                (g) => `
                <div class="rg-mcol ${g.decidingPoint ? "is-noad" : ""}" title="Game ${g.gameNum}: ${escapeHtml(g.scoreAfter)}${g.decidingPoint ? " (NO-AD)" : ""}">
                  <span class="rg-mbar ${g.winner === topSide ? "won" : ""}" style="${g.winner === topSide ? `background:${topGroup.color}` : ""}"></span>
                  <span class="rg-mnum tabular">${g.gameNum}</span>
                  <span class="rg-mbar ${g.winner === botSide ? "won" : ""}" style="${g.winner === botSide ? `background:${botGroup.color}` : ""}"></span>
                </div>
              `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const standingsHtml = standings
    .map(
      (r) => `
      <div class="rg-tower-row rank-${r.rank}" style="--g-color:${r.color}">
        <div class="rg-tower-rank tabular">${r.rank}</div>
        <div class="rg-tower-info">
          <div class="rg-tower-name">${escapeHtml(r.name)}</div>
          <div class="rg-tower-cap">${escapeHtml(r.captainTitle)}: ${escapeHtml(r.captainName)}</div>
          <div class="tower-form">
            ${r.form.map((f) => `<span class="tv-form-dot ${f}"></span>`).join("")}
          </div>
        </div>
        <div class="rg-tower-pts tabular">${formatPoints(r.points, lang)}</div>
        <div class="rg-tower-sg tabular ${r.gameDiff > 0 ? "pos" : r.gameDiff < 0 ? "neg" : ""}">${r.gameDiff > 0 ? "+" : ""}${r.gameDiff}</div>
      </div>
    `
    )
    .join("");

  return `
    <div class="broadcast-grid">
      <section class="rg-board-wrapper">
        <div class="rg-board-tab-row">
          <div class="rg-board-top-tab ${topTabClass}">${topTabContent}</div>
          <div class="rg-board-top-meta">${escapeHtml(match.court || "Quadra 1")} • ${escapeHtml(t.rules.badge)}</div>
        </div>

        <div class="rg-score-plate">
          <div class="rg-plate-colbar">
            <span class="col-teams">DUPLAS • // SAQUE</span>
            <span class="col-games">${escapeHtml(t.tv.games)}</span>
            <span class="col-pts">${escapeHtml(t.tv.points)}</span>
          </div>
          ${rowsOrder}
        </div>

        <div class="rg-board-footer">
          <span class="rg-footer-brand">FAST CALAFATE • BELO HORIZONTE</span>
          ${momentumHtml}
          <div class="rg-footer-right">
            <span class="rg-gold-crown">♛</span>
            <span>FAST CALAFATE</span>
          </div>
        </div>

        ${match.note ? `<div class="rg-note-strip">💬 ${escapeHtml(match.note)}</div>` : ""}
      </section>

      <aside class="rg-standings-plate">
        <div class="rg-standings-hdr">
          <h2 class="rg-standings-title">${escapeHtml(t.tv.standingsTitle)}</h2>
          <span class="rg-standings-rule">${escapeHtml(lang === "en" ? mode.shortEn : mode.shortPt)}</span>
        </div>
        <div class="rg-tower-colbar">
          <span>#</span>
          <span>${escapeHtml(t.standings.group)}</span>
          <span class="c-pts">${escapeHtml(t.tv.ptsShort)}</span>
          <span class="c-sg">${escapeHtml(t.tv.gameDiffShort)}</span>
        </div>
        <div class="rg-tower-list">${standingsHtml}</div>
      </aside>
    </div>
  `;
}

/* ==================== SCENE 2: FULL STANDINGS & MVP ==================== */

function renderStandingsScene() {
  const t = dict();
  const lang = state.meta.language || "pt";
  const mode = getActiveScoringMode(state);
  const standings = computeGroupStandings(state);
  const players = computePlayerStats(state).slice(0, 9);

  return `
    <div class="scene-standings-grid">
      <section class="rg-scene-panel">
        <div class="rg-scene-hdr">
          <h2 class="rg-standings-title">🏆 ${escapeHtml(t.standings.title)}</h2>
          <span class="rg-standings-rule">${escapeHtml(lang === "en" ? mode.shortEn : mode.shortPt)}</span>
        </div>
        <div class="rg-scene-body">
          <table class="tv-table">
            <thead>
              <tr>
                <th>#</th>
                <th>${t.standings.group}</th>
                <th style="text-align:center;">${t.standings.pts}</th>
                <th>${t.standings.played}</th>
                <th>${t.standings.wins}</th>
                <th>${t.standings.losses}</th>
                <th>${t.standings.gamesFor}</th>
                <th>${t.standings.gamesAgainst}</th>
                <th style="text-align:center;">${t.standings.gameDiff}</th>
              </tr>
            </thead>
            <tbody>
              ${standings
                .map(
                  (r) => `
                  <tr>
                    <td style="font-weight:900;font-size:1.2rem;color:${r.rank === 1 ? "var(--rg-gold)" : "#fff"};">${r.rank}</td>
                    <td>
                      <div style="display:flex;align-items:center;gap:10px;font-weight:800;text-transform:uppercase;">
                        <span class="group-dot" style="background:${r.color};width:11px;height:11px;"></span>
                        <span>${escapeHtml(r.name)}</span>
                      </div>
                      <div style="font-size:0.75rem;color:rgba(255,255,255,0.62);">${escapeHtml(r.captainTitle)}: ${escapeHtml(r.captainName)}</div>
                    </td>
                    <td class="tabular" style="text-align:center;background:var(--rg-emerald);color:#fff;font-weight:900;font-size:1.35rem;">${formatPoints(r.points, lang)}</td>
                    <td class="tabular">${r.played}</td>
                    <td class="tabular" style="font-weight:800;">${r.wins}</td>
                    <td class="tabular">${r.losses}</td>
                    <td class="tabular">${r.gamesFor}</td>
                    <td class="tabular">${r.gamesAgainst}</td>
                    <td class="tabular" style="text-align:center;background:#fff;color:${r.gameDiff > 0 ? "#117A43" : r.gameDiff < 0 ? "#B91C1C" : "var(--rg-ink)"};font-family:var(--font-mono);font-weight:800;">${r.gameDiff > 0 ? "+" : ""}${r.gameDiff}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
          <div style="margin-top:auto;padding-top:14px;font-size:0.84rem;color:rgba(255,255,255,0.72);font-weight:600;">
            ${escapeHtml(lang === "en" ? mode.descEn : mode.descPt)}
          </div>
        </div>
      </section>

      <section class="rg-scene-panel">
        <div class="rg-scene-hdr">
          <h2 class="rg-standings-title">★ ${escapeHtml(t.tv.mvpTitle)}</h2>
          <span class="rg-standings-rule">INDIVIDUAL</span>
        </div>
        <div class="rg-scene-body">
          <div class="mvp-list">
            ${players
              .map(
                (p, idx) => `
                <div class="mvp-row" style="--p-color:${p.groupColor}">
                  <span class="tabular" style="font-family:var(--font-mono);font-weight:800;color:${idx < 3 ? "var(--rg-gold)" : "rgba(255,255,255,0.55)"};">#${idx + 1}</span>
                  <div>
                    <div style="font-weight:800;font-size:1rem;text-transform:uppercase;">${escapeHtml(p.name)}</div>
                    <div style="font-size:0.72rem;color:rgba(255,255,255,0.65);">${escapeHtml(p.groupName)} • ${escapeHtml(p.playerClass)}</div>
                  </div>
                  <div class="tabular" style="text-align:center;padding:4px 6px;background:var(--rg-emerald);font-weight:900;">${p.wins}V</div>
                  <div class="tabular" style="text-align:center;padding:4px 6px;background:#fff;color:${p.gameDiff > 0 ? "#117A43" : p.gameDiff < 0 ? "#B91C1C" : "var(--rg-ink)"};font-family:var(--font-mono);font-weight:800;">${p.gameDiff > 0 ? "+" : ""}${p.gameDiff}</div>
                </div>
              `
              )
              .join("")}
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ==================== SCENE 3: SCHEDULE BOARD ==================== */

function renderScheduleScene() {
  const t = dict();

  const renderColumn = (dayKey) => {
    const matches = state.matches.filter((m) => m.day === dayKey);
    return `
      <section class="rg-scene-panel">
        <div class="rg-scene-hdr">
          <h2 class="rg-standings-title">📅 ${escapeHtml((t.days[dayKey] || dayKey).toUpperCase())}</h2>
          <span class="rg-standings-rule">${matches.length} JOGOS</span>
        </div>
        <div class="rg-scene-body">
          <div class="day-board-list">
            ${matches
              .map((m) => {
                const gA = getGroupById(state, m.teamA.groupId);
                const gB = getGroupById(state, m.teamB.groupId);
                const scoreText =
                  m.status === "scheduled"
                    ? "vs"
                    : m.status === "wo"
                    ? `${m.gamesA}×${m.gamesB} WO`
                    : m.noScore
                    ? m.winner === "A"
                      ? "✓ —"
                      : "— ✓"
                    : `${m.gamesA} × ${m.gamesB}`;
                return `
                  <div class="board-match-row ${m.status === "live" ? "is-live" : ""}">
                    <span class="board-time tabular">${escapeHtml(m.time)}</span>
                    <div class="board-pair" style="${m.winner === "A" ? "color:#6EE7B7;" : ""}">
                      <span class="group-dot" style="background:${gA?.color || "#fff"}"></span>
                      <span class="board-pair-text">${escapeHtml(formatPairNames(state, m.teamA))}</span>
                    </div>
                    <span class="board-score-pill tabular">${scoreText}</span>
                    <div class="board-pair right" style="${m.winner === "B" ? "color:#6EE7B7;" : ""}">
                      <span class="board-pair-text">${escapeHtml(formatPairNames(state, m.teamB))}</span>
                      <span class="group-dot" style="background:${gB?.color || "#fff"}"></span>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      </section>
    `;
  };

  return `
    <div class="schedule-board-grid">
      ${renderColumn("sabado")}
      ${renderColumn("domingo")}
    </div>
  `;
}

/* ==================== SCENE 4: INTERMISSION (RG TOWEL & HERITAGE HOMAGE) ==================== */

function renderIntermissionScene() {
  const t = dict();
  const upcoming = getNextUpcomingMatches(state);
  const next = upcoming[0];

  return `
    <div class="intermission-grid">
      <section class="rg-heritage-card">
        <div class="rg-heritage-band">CONFRATERNIZAÇÃO FAST CALAFATE</div>
        <div class="rg-heritage-center">
          ${renderFastCalafateCrest(132, "intermission-crest")}
          ${
            next
              ? `
              <div style="width:100%;border:2px solid rgba(255,255,255,0.3);background:rgba(0,46,33,0.65);padding:20px 22px;">
                <div style="font-size:0.82rem;font-weight:800;letter-spacing:0.14em;color:var(--rg-gold-light);margin-bottom:14px;text-transform:uppercase;">
                  ${escapeHtml(t.tv.upNext)} • ${escapeHtml((t.days[next.day] || next.day).toUpperCase())} ${escapeHtml(next.time)} • ${escapeHtml(next.court || "Quadra 1")}
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:6px;font-size:clamp(1.05rem,1.8vw,1.8rem);font-weight:900;text-transform:uppercase;letter-spacing:0.03em;line-height:1.18;">
                  <div style="white-space:nowrap;">${escapeHtml(formatPairNames(state, next.teamA))}</div>
                  <div style="color:var(--rg-clay-400);font-size:0.95em;line-height:1;">×</div>
                  <div style="white-space:nowrap;">${escapeHtml(formatPairNames(state, next.teamB))}</div>
                </div>
              </div>
            `
              : `<div style="font-family:var(--font-serif);font-size:1.5rem;color:var(--rg-gold);font-weight:800;">🏆 ${escapeHtml(t.tv.allDone)}</div>`
          }
        </div>
        <div class="rg-heritage-band">TORNEIO DE DUPLAS • FAST CALAFATE</div>
      </section>

      <section class="rg-scene-panel">
        <div class="rg-scene-hdr">
          <h3 class="rg-standings-title">📋 ${escapeHtml(t.rules.title)}</h3>
          <span class="rg-standings-rule">OFICIAL</span>
        </div>
        <div class="rg-scene-body" style="justify-content:center;">
          <ul class="rules-list-tv">
            ${t.rules.items.map((item) => `<li><span>🎾</span><span>${escapeHtml(item)}</span></li>`).join("")}
          </ul>
        </div>
      </section>
    </div>
  `;
}

/* ==================== TICKER & MAIN RENDER ==================== */

function renderTicker() {
  const t = dict();
  const upcoming = getNextUpcomingMatches(state, state.activeMatchId);
  const recent = getRecentFinishedMatches(state);

  const next = upcoming[0];
  const nextHtml = next
    ? `<span><strong>${escapeHtml((t.days[next.day] || next.day).toUpperCase())} ${escapeHtml(next.time)}:</strong> ${escapeHtml(formatPairNames(state, next.teamA))} × ${escapeHtml(formatPairNames(state, next.teamB))}</span>`
    : `<span>${escapeHtml(t.tv.allDone)}</span>`;

  const recentHtml = recent.length
    ? recent
        .slice(0, 3)
        .map((m) => {
          const gA = getGroupById(state, m.teamA.groupId);
          const gB = getGroupById(state, m.teamB.groupId);
          const winGrp = m.winner === "A" ? gA : gB;
          const scoreStr = m.noScore ? `venceu` : `${m.gamesA}×${m.gamesB}`;
          return m.noScore
            ? `<span><strong>${escapeHtml(winGrp?.name || "")}</strong> ${scoreStr} (${escapeHtml(formatPairNames(state, m.winner === "A" ? m.teamA : m.teamB))})</span>`
            : `<span>${escapeHtml(gA?.shortName || "")} <strong>${scoreStr}</strong> ${escapeHtml(gB?.shortName || "")} (${escapeHtml(formatPairNames(state, m.winner === "A" ? m.teamA : m.teamB))})</span>`;
        })
        .join(`<span style="opacity:0.35;">•</span>`)
    : `<span style="opacity:0.6;">${escapeHtml(t.tv.noResultsYet)}</span>`;

  elTicker.innerHTML = `
    <div class="ticker-section">
      <span class="ticker-tag">${escapeHtml(t.tv.upNext)}</span>
      <div class="ticker-items">${nextHtml}</div>
    </div>
    <div class="ticker-section">
      <span class="ticker-tag results">${escapeHtml(t.tv.recentResults)}</span>
      <div class="ticker-items">${recentHtml}</div>
    </div>
  `;
}

function renderTV() {
  if (!state) return;
  const t = dict();
  const progress = getTournamentProgress(state);
  const match = getMatchById(state, state.activeMatchId);

  document.getElementById("tv-title").textContent = (state.meta.title || t.appTitle).toUpperCase();
  document.getElementById("tv-rules-pill").textContent = t.rules.badge;
  document.getElementById("tv-progress-text").textContent = t.tv.progressLabel(progress.completed, progress.total);
  document.getElementById("btn-tv-sound").textContent = state.tv?.soundEnabled !== false ? "🔊" : "🔇";

  // Update Philippe-Chatrier top center emerald notch & court label
  const notchLabel = document.getElementById("tv-notch-label");
  const notchMain = document.getElementById("tv-notch-main");
  const courtEl = document.getElementById("tv-court-name");
  if (match) {
    if (notchLabel) notchLabel.textContent = `${t.tv.matchLabel(match.number)}`;
    if (notchMain) notchMain.textContent = formatDuration(getLiveElapsedSeconds(match));
    if (courtEl) courtEl.textContent = `${(match.court || "QUADRA 1").toUpperCase()} • FAST CALAFATE`;
  }

  // Announcement bar
  if (state.tv?.announcement?.active && state.tv.announcement.text) {
    document.getElementById("tv-ann-badge").textContent = state.tv.announcement.badge || "AVISO";
    document.getElementById("tv-ann-text").textContent = state.tv.announcement.text;
    elAnnBar.classList.remove("hidden");
  } else {
    elAnnBar.classList.add("hidden");
  }

  const activeScene = localSceneOverride || state.tv?.scene || "broadcast";
  if (activeScene === "standings") elStage.innerHTML = renderStandingsScene();
  else if (activeScene === "schedule") elStage.innerHTML = renderScheduleScene();
  else if (activeScene === "intermission") elStage.innerHTML = renderIntermissionScene();
  else elStage.innerHTML = renderBroadcastScene();

  renderTicker();
}

/* ==================== CONTROLS & LIVE CLOCK ==================== */

document.getElementById("btn-tv-fullscreen").addEventListener("click", () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

document.addEventListener("fullscreenchange", () => {
  const btn = document.getElementById("btn-tv-fullscreen");
  const t = dict();
  btn.textContent = document.fullscreenElement ? `✕ ${t.tv.exitFullscreen}` : `⛶ ${t.tv.fullscreen}`;
});

document.getElementById("btn-tv-sound").addEventListener("click", () => {
  soundFX.unlock();
  if (!state) return;
  state.tv.soundEnabled = !state.tv.soundEnabled;
  document.getElementById("btn-tv-sound").textContent = state.tv.soundEnabled ? "🔊" : "🔇";
  if (state.tv.soundEnabled) soundFX.point();
});

// Clicking the announcement ribbon replays the airport chime + voice announcement
elAnnBar.addEventListener("click", () => {
  soundFX.unlock();
  if (state?.tv?.announcement?.active) {
    triggerVoiceAnnouncement(state);
  }
});

// Unlock Web Audio & SpeechSynthesis on first interaction anywhere on the TV screen
window.addEventListener("pointerdown", () => soundFX.unlock(), { once: true });

// Live wall clock + top center emerald notch elapsed timer tick
setInterval(() => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const clockEl = document.getElementById("tv-clock");
  if (clockEl) clockEl.textContent = `${hh}:${mm}`;

  if (state) {
    const m = getMatchById(state, state.activeMatchId);
    const notchMain = document.getElementById("tv-notch-main");
    if (m && notchMain && m.timer?.running) {
      notchMain.textContent = formatDuration(getLiveElapsedSeconds(m));
    }
  }
}, 1000);

// Boot
sync.init();
