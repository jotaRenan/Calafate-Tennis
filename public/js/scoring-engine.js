/**
 * Pure Tennis Scoring & Tournament Analytics Engine
 * Official Fast Calafate Rules:
 * - 6 Games pro-set
 * - NO-AD (40-40 = Deciding Point)
 * - No tiebreak (first pair to reach 6 games wins)
 */

export const POINT_LABELS = ["0", "15", "30", "40"];

export function formatPoint(pt) {
  return POINT_LABELS[Math.max(0, Math.min(3, pt || 0))];
}

export function getGroupById(state, groupId) {
  return state.groups.find((g) => g.id === groupId) || null;
}

export function getAllPlayers(state) {
  const list = [];
  for (const g of state.groups) {
    for (const p of g.players) {
      list.push({ ...p, groupId: g.id, groupName: g.name, groupColor: g.color, groupShort: g.shortName });
    }
  }
  return list;
}

export function getPlayerById(state, playerId) {
  for (const g of state.groups) {
    const found = g.players.find((p) => p.id === playerId);
    if (found) {
      return { ...found, groupId: g.id, groupName: g.name, groupColor: g.color, groupShort: g.shortName };
    }
  }
  return null;
}

export function getTeamDisplayPlayers(state, team) {
  return (team.playerIds || []).map((pid) => {
    const p = getPlayerById(state, pid);
    if (p) return p;
    return { id: pid, name: "A definir", playerClass: "", active: true, missing: true };
  });
}

export function formatPairNames(state, team, separator = " / ") {
  return getTeamDisplayPlayers(state, team)
    .map((p) => p.name)
    .join(separator);
}

export function getMatchById(state, matchId) {
  return state.matches.find((m) => m.id === matchId) || state.matches[0] || null;
}

export function isDecidingPoint(match, rules) {
  return Boolean(rules?.noAd) && match.pointsA === 3 && match.pointsB === 3 && match.status === "live";
}

/**
 * Returns { side: 'A'|'B'|'BOTH'|null, type: 'match'|'game'|null }
 */
export function getCriticalPointState(match, rules) {
  const target = rules?.targetGames || 6;
  if (match.status !== "live") return { side: null, type: null };

  const aCanWinGame = match.pointsA === 3;
  const bCanWinGame = match.pointsB === 3;
  const aMatchPt = aCanWinGame && match.gamesA === target - 1;
  const bMatchPt = bCanWinGame && match.gamesB === target - 1;

  if (aMatchPt && bMatchPt) return { side: "BOTH", type: "match" };
  if (aMatchPt) return { side: "A", type: "match" };
  if (bMatchPt) return { side: "B", type: "match" };
  if (aCanWinGame && bCanWinGame) return { side: "BOTH", type: "game" };
  if (aCanWinGame) return { side: "A", type: "game" };
  if (bCanWinGame) return { side: "B", type: "game" };
  return { side: null, type: null };
}

function snapshotMatchForUndo(match) {
  return {
    gamesA: match.gamesA,
    gamesB: match.gamesB,
    pointsA: match.pointsA,
    pointsB: match.pointsB,
    server: match.server,
    status: match.status,
    winner: match.winner,
    noScore: Boolean(match.noScore),
    gameLogLength: (match.gameLog || []).length,
  };
}

export function startMatchTimer(match) {
  if (!match.timer) match.timer = { running: false, elapsedSeconds: 0, startedAt: null };
  if (!match.timer.running) {
    match.timer.running = true;
    match.timer.startedAt = Date.now();
  }
}

export function pauseMatchTimer(match) {
  if (!match.timer) return;
  if (match.timer.running && match.timer.startedAt) {
    const delta = Math.floor((Date.now() - match.timer.startedAt) / 1000);
    match.timer.elapsedSeconds = Math.max(0, (match.timer.elapsedSeconds || 0) + delta);
  }
  match.timer.running = false;
  match.timer.startedAt = null;
}

export function getLiveElapsedSeconds(match, nowMs = Date.now()) {
  if (!match || !match.timer) return 0;
  let total = match.timer.elapsedSeconds || 0;
  if (match.timer.running && match.timer.startedAt) {
    total += Math.max(0, Math.floor((nowMs - match.timer.startedAt) / 1000));
  }
  return total;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Award a single point to side 'A' or 'B' under NO-AD 6-game rules.
 * Returns event type: 'point' | 'deciding_point' | 'game' | 'match_win'
 */
export function awardPoint(state, matchId, side) {
  const match = getMatchById(state, matchId);
  if (!match) return null;
  const target = state.meta.rules.targetGames || 6;

  if (match.status === "finished" || match.status === "wo") return null;

  if (!match.pointHistory) match.pointHistory = [];
  match.pointHistory.push(snapshotMatchForUndo(match));
  if (match.pointHistory.length > 120) match.pointHistory.shift();

  if (match.status === "scheduled") {
    match.status = "live";
    startMatchTimer(match);
  }

  const wasDeciding = match.pointsA === 3 && match.pointsB === 3;
  const sideKey = side === "A" ? "pointsA" : "pointsB";
  const otherKey = side === "A" ? "pointsB" : "pointsA";

  // Check if this point wins the game (under NO-AD, reaching 4 from 3 ALWAYS wins, including 40-40)
  if (match[sideKey] >= 3) {
    if (side === "A") match.gamesA += 1;
    else match.gamesB += 1;

    match.pointsA = 0;
    match.pointsB = 0;
    match.server = match.server === "A" ? "B" : "A";

    if (!match.gameLog) match.gameLog = [];
    match.gameLog.push({
      gameNum: match.gamesA + match.gamesB,
      winner: side,
      decidingPoint: wasDeciding,
      scoreAfter: `${match.gamesA}×${match.gamesB}`,
      timestamp: Date.now(),
    });

    if (match.gamesA >= target || match.gamesB >= target) {
      match.status = "finished";
      match.winner = match.gamesA >= target ? "A" : "B";
      pauseMatchTimer(match);
      state.tv.celebration = {
        matchId: match.id,
        triggeredAt: Date.now(),
      };
      return "match_win";
    }
    return "game";
  }

  match[sideKey] += 1;
  if (match.pointsA === 3 && match.pointsB === 3) {
    return "deciding_point";
  }
  return "point";
}

/**
 * Directly increment/decrement games (+1 or -1)
 */
export function adjustGame(state, matchId, side, delta) {
  const match = getMatchById(state, matchId);
  if (!match) return null;
  const target = state.meta.rules.targetGames || 6;

  if (!match.pointHistory) match.pointHistory = [];
  match.pointHistory.push(snapshotMatchForUndo(match));

  if (match.status === "scheduled" && delta > 0) {
    match.status = "live";
    startMatchTimer(match);
  }

  const key = side === "A" ? "gamesA" : "gamesB";
  const nextVal = Math.max(0, Math.min(target, (match[key] || 0) + delta));
  const changed = nextVal !== match[key];
  match[key] = nextVal;
  match.pointsA = 0;
  match.pointsB = 0;

  if (changed && delta > 0) {
    match.server = match.server === "A" ? "B" : "A";
    if (!match.gameLog) match.gameLog = [];
    match.gameLog.push({
      gameNum: match.gamesA + match.gamesB,
      winner: side,
      decidingPoint: false,
      scoreAfter: `${match.gamesA}×${match.gamesB}`,
      timestamp: Date.now(),
    });
  } else if (changed && delta < 0 && match.gameLog?.length) {
    match.gameLog.pop();
  }

  if (match.gamesA >= target || match.gamesB >= target) {
    match.status = "finished";
    match.winner = match.gamesA >= target ? "A" : "B";
    pauseMatchTimer(match);
    state.tv.celebration = {
      matchId: match.id,
      triggeredAt: Date.now(),
    };
    return "match_win";
  } else if (match.status === "finished" || match.status === "wo") {
    match.status = "live";
    match.winner = null;
  }

  return delta > 0 ? "game" : "undo";
}

/**
 * Set a final or mid-match score directly (e.g., 6-3, 6-5, or W.O.)
 */
export function setDirectScore(state, matchId, gamesA, gamesB, { isWO = false, woWinner = null } = {}) {
  const match = getMatchById(state, matchId);
  if (!match) return null;
  const target = state.meta.rules.targetGames || 6;

  if (!match.pointHistory) match.pointHistory = [];
  match.pointHistory.push(snapshotMatchForUndo(match));

  if (isWO && woWinner) {
    match.gamesA = woWinner === "A" ? target : 0;
    match.gamesB = woWinner === "B" ? target : 0;
    match.pointsA = 0;
    match.pointsB = 0;
    match.status = "wo";
    match.winner = woWinner;
    pauseMatchTimer(match);
    state.tv.celebration = { matchId: match.id, triggeredAt: Date.now() };
    return "match_win";
  }

  match.gamesA = Math.max(0, Math.min(target, Number(gamesA) || 0));
  match.gamesB = Math.max(0, Math.min(target, Number(gamesB) || 0));
  match.pointsA = 0;
  match.pointsB = 0;
  match.noScore = false;

  if (match.gamesA >= target || match.gamesB >= target) {
    match.status = "finished";
    match.winner = match.gamesA >= match.gamesB ? "A" : "B";
    pauseMatchTimer(match);
    state.tv.celebration = { matchId: match.id, triggeredAt: Date.now() };
    return "match_win";
  } else if (match.gamesA > 0 || match.gamesB > 0) {
    match.status = "live";
    match.winner = null;
  } else {
    match.status = "scheduled";
    match.winner = null;
  }
  return "game";
}

/**
 * Fast Admin Match Winner Declaration (no point-by-point required!)
 * Supports exact 6-game scores, custom/shortened scores, W.O., or Winner-Only (noScore).
 */
export function declareMatchWinner(
  state,
  matchId,
  { winner, gamesA = null, gamesB = null, isWO = false, noScore = false, celebrate = true } = {}
) {
  const match = getMatchById(state, matchId);
  if (!match || (winner !== "A" && winner !== "B")) return null;
  const target = state.meta.rules.targetGames || 6;

  if (!match.pointHistory) match.pointHistory = [];
  match.pointHistory.push(snapshotMatchForUndo(match));

  match.pointsA = 0;
  match.pointsB = 0;
  match.winner = winner;
  pauseMatchTimer(match);

  if (isWO) {
    match.gamesA = winner === "A" ? target : 0;
    match.gamesB = winner === "B" ? target : 0;
    match.status = "wo";
    match.noScore = false;
  } else if (noScore) {
    match.gamesA = 0;
    match.gamesB = 0;
    match.status = "finished";
    match.noScore = true;
  } else {
    const gA = gamesA !== null && gamesA !== "" ? Math.max(0, Math.min(99, Number(gamesA) || 0)) : winner === "A" ? target : 0;
    const gB = gamesB !== null && gamesB !== "" ? Math.max(0, Math.min(99, Number(gamesB) || 0)) : winner === "B" ? target : 0;
    match.gamesA = gA;
    match.gamesB = gB;
    match.status = "finished";
    match.noScore = false;
  }

  if (celebrate) {
    state.tv.celebration = { matchId: match.id, triggeredAt: Date.now() };
  }
  return "match_win";
}

export function undoLastAction(state, matchId) {
  const match = getMatchById(state, matchId);
  if (!match || !match.pointHistory || match.pointHistory.length === 0) return false;

  const snap = match.pointHistory.pop();
  match.gamesA = snap.gamesA;
  match.gamesB = snap.gamesB;
  match.pointsA = snap.pointsA;
  match.pointsB = snap.pointsB;
  match.server = snap.server;
  match.status = snap.status;
  match.winner = snap.winner;
  match.noScore = Boolean(snap.noScore);
  if (Array.isArray(match.gameLog)) {
    match.gameLog = match.gameLog.slice(0, snap.gameLogLength);
  }
  return true;
}

export function resetMatchScore(state, matchId) {
  const match = getMatchById(state, matchId);
  if (!match) return;
  match.gamesA = 0;
  match.gamesB = 0;
  match.pointsA = 0;
  match.pointsB = 0;
  match.server = "A";
  match.status = "scheduled";
  match.winner = null;
  match.noScore = false;
  match.gameLog = [];
  match.pointHistory = [];
  match.timer = { running: false, elapsedSeconds: 0, startedAt: null };
}

export const SCORING_MODES = {
  classic: {
    id: "classic",
    labelPt: "Oficial • 1 pt por vitória",
    labelEn: "Official • 1 pt per win",
    shortPt: "1 PT/VITÓRIA • DESEMPATE: SALDO DE GAMES",
    shortEn: "1 PT/WIN • TIEBREAKER: GAME DIFF",
    descPt: "1 ponto por grupo a cada vitória. Critério de desempate: Saldo de Games (SG) → Games Pró (GP).",
    descEn: "1 point per group win. Tiebreaker: Game Differential (GD) → Games Won (GF).",
  },
  rugby: {
    id: "rugby",
    labelPt: "Bônus Domínio & Resistência (Estilo Rugby)",
    labelEn: "Dominance & Grit Bonus (Rugby Style)",
    shortPt: "3 PTS VIT • +1 DOMÍNIO (≥4G) • +1 DERROTA 5×6",
    shortEn: "3 PTS WIN • +1 DOMINANCE (≥4G) • +1 5–6 LOSS",
    descPt: "Vitória = 3 pts | Bônus +1 pt se vencer por 4+ games (6×0, 6×1, 6×2) | Ponto de Honra +1 pt na derrota por 5×6.",
    descEn: "Win = 3 pts | +1 bonus for winning by 4+ games (6–0 to 6–2) | +1 grit bonus for losing 5–6.",
  },
  laver: {
    id: "laver",
    labelPt: "Estilo Laver Cup (Domingo Dobrado)",
    labelEn: "Laver Cup Style (Double Sunday)",
    shortPt: "SÁBADO: 1 PT • DOMINGO: 2 PTS",
    shortEn: "SATURDAY: 1 PT • SUNDAY: 2 PTS",
    descPt: "Vitória no Sábado = 1 pt | Vitória no Domingo = 2 pts. Mantém todos os grupos vivos para viradas no domingo!",
    descEn: "Saturday win = 1 pt | Sunday win = 2 pts. Keeps every group in contention through Sunday!",
  },
  hybrid: {
    id: "hybrid",
    labelPt: "Vitória + Cada Game Vale Ouro",
    labelEn: "Win + Every Game Counts",
    shortPt: "3 PTS VITÓRIA + 0,5 PT POR GAME",
    shortEn: "3 PTS WIN + 0.5 PT PER GAME",
    descPt: "Vitória = 3 pts + 0,5 pt por cada game vencido (para vencedores e derrotados). Todo game soma direto na tabela.",
    descEn: "Win = 3 pts + 0.5 pt for every game won by either pair. Every game adds directly to the standings.",
  },
};

export function getActiveScoringMode(state) {
  const modeId = state?.meta?.rules?.scoringMode || "classic";
  return SCORING_MODES[modeId] || SCORING_MODES.classic;
}

export function formatPoints(val, lang = "pt") {
  const n = Number(val || 0);
  if (Number.isInteger(n)) return String(n);
  return lang === "pt" ? n.toFixed(1).replace(".", ",") : n.toFixed(1);
}

/**
 * Compute Live Group Standings with configurable scoring mode (default: 1 pt/win)
 * Tiebreakers:
 * 1. Points (DESC)
 * 2. Game Diff / Saldo de Games (DESC)
 * 3. Games For / Games Pró (DESC)
 * 4. Wins (DESC)
 * 5. Group order
 */
export function computeGroupStandings(state) {
  const modeId = state?.meta?.rules?.scoringMode || "classic";
  const table = new Map();
  state.groups.forEach((g, idx) => {
    const captain = g.players.find((p) => p.id === g.captainId) || g.players[0];
    table.set(g.id, {
      groupId: g.id,
      name: g.name,
      shortName: g.shortName,
      color: g.color,
      badgeEmoji: g.badgeEmoji,
      captainName: captain ? captain.name : "—",
      captainTitle: g.captainTitle || "Capitão",
      played: 0,
      live: 0,
      remaining: 0,
      points: 0,
      bonusPoints: 0,
      wins: 0,
      losses: 0,
      gamesFor: 0,
      gamesAgainst: 0,
      gameDiff: 0,
      winRate: 0,
      form: [],
      seedOrder: idx,
    });
  });

  for (const m of state.matches) {
    const a = table.get(m.teamA.groupId);
    const b = table.get(m.teamB.groupId);
    if (!a || !b) continue;

    if (m.status === "finished" || m.status === "wo") {
      a.played += 1;
      b.played += 1;
      a.gamesFor += m.gamesA;
      a.gamesAgainst += m.gamesB;
      b.gamesFor += m.gamesB;
      b.gamesAgainst += m.gamesA;

      const winnerRow = m.winner === "A" ? a : m.winner === "B" ? b : null;
      const loserRow = m.winner === "A" ? b : m.winner === "B" ? a : null;
      const winGames = m.winner === "A" ? m.gamesA : m.gamesB;
      const loseGames = m.winner === "A" ? m.gamesB : m.gamesA;
      const margin = winGames - loseGames;

      if (winnerRow && loserRow) {
        winnerRow.wins += 1;
        loserRow.losses += 1;
        winnerRow.form.push("W");
        loserRow.form.push("L");

        if (modeId === "rugby") {
          winnerRow.points += 3;
          if (margin >= 4) {
            winnerRow.points += 1;
            winnerRow.bonusPoints += 1;
          }
          if (loseGames === 5 && m.status !== "wo") {
            loserRow.points += 1;
            loserRow.bonusPoints += 1;
          }
        } else if (modeId === "laver") {
          const dayPts = m.day === "domingo" ? 2 : 1;
          winnerRow.points += dayPts;
          if (dayPts === 2) winnerRow.bonusPoints += 1;
        } else if (modeId === "hybrid") {
          winnerRow.points += 3 + winGames * 0.5;
          loserRow.points += loseGames * 0.5;
        } else {
          // Official Fast Calafate: 1 pt per group win
          winnerRow.points += 1;
        }
      }
    } else if (m.status === "live") {
      a.live += 1;
      b.live += 1;
    } else {
      a.remaining += 1;
      b.remaining += 1;
    }
  }

  const rows = Array.from(table.values()).map((r) => ({
    ...r,
    gameDiff: r.gamesFor - r.gamesAgainst,
    winRate: r.played > 0 ? Math.round((r.wins / r.played) * 100) : 0,
    form: r.form.slice(-5),
  }));

  rows.sort((x, y) => {
    if (y.points !== x.points) return y.points - x.points;
    if (y.gameDiff !== x.gameDiff) return y.gameDiff - x.gameDiff;
    if (y.gamesFor !== x.gamesFor) return y.gamesFor - x.gamesFor;
    if (y.wins !== x.wins) return y.wins - x.wins;
    return x.seedOrder - y.seedOrder;
  });

  rows.forEach((r, idx) => {
    r.rank = idx + 1;
  });

  return rows;
}

/**
 * Compute Individual Player Stats (MVP Leaderboard)
 */
export function computePlayerStats(state) {
  const stats = new Map();
  for (const g of state.groups) {
    for (const p of g.players) {
      stats.set(p.id, {
        playerId: p.id,
        name: p.name,
        playerClass: p.playerClass,
        active: p.active !== false,
        groupId: g.id,
        groupName: g.name,
        groupShort: g.shortName,
        groupColor: g.color,
        played: 0,
        wins: 0,
        losses: 0,
        gamesFor: 0,
        gamesAgainst: 0,
        gameDiff: 0,
        winRate: 0,
      });
    }
  }

  for (const m of state.matches) {
    if (m.status !== "finished" && m.status !== "wo") continue;

    for (const pid of m.teamA.playerIds || []) {
      const s = stats.get(pid);
      if (!s) continue;
      s.played += 1;
      s.gamesFor += m.gamesA;
      s.gamesAgainst += m.gamesB;
      if (m.winner === "A") s.wins += 1;
      else if (m.winner === "B") s.losses += 1;
    }

    for (const pid of m.teamB.playerIds || []) {
      const s = stats.get(pid);
      if (!s) continue;
      s.played += 1;
      s.gamesFor += m.gamesB;
      s.gamesAgainst += m.gamesA;
      if (m.winner === "B") s.wins += 1;
      else if (m.winner === "A") s.losses += 1;
    }
  }

  const rows = Array.from(stats.values()).map((s) => ({
    ...s,
    gameDiff: s.gamesFor - s.gamesAgainst,
    winRate: s.played > 0 ? Math.round((s.wins / s.played) * 100) : 0,
  }));

  rows.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.gameDiff !== a.gameDiff) return b.gameDiff - a.gameDiff;
    if (b.gamesFor !== a.gamesFor) return b.gamesFor - a.gamesFor;
    if (b.played !== a.played) return b.played - a.played;
    return a.name.localeCompare(b.name, "pt");
  });

  return rows;
}

/**
 * Compute Head-to-Head Matrix between groups
 */
export function computeHeadToHead(state) {
  const matrix = {};
  for (const g1 of state.groups) {
    matrix[g1.id] = {};
    for (const g2 of state.groups) {
      matrix[g1.id][g2.id] = { wins: 0, losses: 0, gamesFor: 0, gamesAgainst: 0, scheduled: 0 };
    }
  }

  for (const m of state.matches) {
    const idA = m.teamA.groupId;
    const idB = m.teamB.groupId;
    if (!matrix[idA]?.[idB]) continue;

    if (m.status === "finished" || m.status === "wo") {
      matrix[idA][idB].gamesFor += m.gamesA;
      matrix[idA][idB].gamesAgainst += m.gamesB;
      matrix[idB][idA].gamesFor += m.gamesB;
      matrix[idB][idA].gamesAgainst += m.gamesA;
      if (m.winner === "A") {
        matrix[idA][idB].wins += 1;
        matrix[idB][idA].losses += 1;
      } else if (m.winner === "B") {
        matrix[idB][idA].wins += 1;
        matrix[idA][idB].losses += 1;
      }
    } else {
      matrix[idA][idB].scheduled += 1;
      matrix[idB][idA].scheduled += 1;
    }
  }
  return matrix;
}

export function getTournamentProgress(state) {
  const total = state.matches.length;
  const completed = state.matches.filter((m) => m.status === "finished" || m.status === "wo").length;
  const live = state.matches.filter((m) => m.status === "live").length;
  return { total, completed, live, percent: total ? Math.round((completed / total) * 100) : 0 };
}

export function getNextUpcomingMatches(state, excludeMatchId = null) {
  return state.matches.filter((m) => m.status === "scheduled" && m.id !== excludeMatchId);
}

export function getRecentFinishedMatches(state) {
  return state.matches
    .filter((m) => m.status === "finished" || m.status === "wo")
    .slice()
    .reverse();
}
