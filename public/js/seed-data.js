/**
 * Seed data for CONFRATERNIZAÇÃO FAST CALAFATE
 * All 4 Groups, 28 Players with classes, 16 Matches across Saturday & Sunday, and Official Rules.
 */

export function createInitialTournamentState() {
  const groups = [
    {
      id: "g1",
      name: "Grupo 1",
      shortName: "G1",
      captainTitle: "Capitão",
      captainId: "p-foguinho",
      color: "#E05A2B", // Clay Flame
      accentBg: "rgba(224, 90, 43, 0.14)",
      badgeEmoji: "🔥",
      players: [
        { id: "p-foguinho", name: "Foguinho", playerClass: "2ª classe", active: true },
        { id: "p-silvanir", name: "Silvanir", playerClass: "3ª classe", active: true },
        { id: "p-cleven", name: "Cleven", playerClass: "5ª classe", active: true },
        { id: "p-rafael", name: "Rafael", playerClass: "5ª classe", active: true },
        { id: "p-paulinho", name: "Paulinho", playerClass: "6ª classe", active: true },
        { id: "p-vinicius-fonseca", name: "Vinicius Fonseca", playerClass: "6ª classe", active: true },
        { id: "p-julio", name: "Julio", playerClass: "5ª classe", active: true },
      ],
    },
    {
      id: "g2",
      name: "Grupo 2",
      shortName: "G2",
      captainTitle: "Capitão",
      captainId: "p-diego",
      color: "#2563EB", // Electric Court Blue
      accentBg: "rgba(37, 99, 235, 0.14)",
      badgeEmoji: "⚡",
      players: [
        { id: "p-diego", name: "Diego", playerClass: "3ª classe", active: true },
        { id: "p-robson", name: "Robson", playerClass: "4ª classe", active: true },
        { id: "p-marcelo-ribeiro", name: "Marcelo Ribeiro", playerClass: "5ª classe", active: true },
        { id: "p-wilson", name: "Wilson", playerClass: "5ª classe", active: true },
        { id: "p-carlos", name: "Carlos", playerClass: "5ª classe", active: true },
        { id: "p-fernando-rodrigues", name: "Fernando Rodrigues", playerClass: "5ª classe", active: true },
        { id: "p-igor", name: "Igor", playerClass: "6ª classe", active: true },
      ],
    },
    {
      id: "g3",
      name: "Grupo 3",
      shortName: "G3",
      captainTitle: "Capitã",
      captainId: "p-gabi",
      color: "#9333EA", // Royal Amethyst
      accentBg: "rgba(147, 51, 234, 0.14)",
      badgeEmoji: "👑",
      players: [
        { id: "p-gabi", name: "Gabi", playerClass: "3ª classe", active: true },
        { id: "p-flavio", name: "Flávio", playerClass: "3ª classe", active: true },
        { id: "p-gustavo", name: "Gustavo", playerClass: "4ª classe", active: true },
        { id: "p-joao", name: "João", playerClass: "5ª classe", active: true },
        { id: "p-guilherme-zanolli", name: "Guilherme Zanolli", playerClass: "5ª classe", active: true },
        { id: "p-victor-vieira", name: "Victor Vieira", playerClass: "5ª classe", active: true },
        { id: "p-iago", name: "Iago", playerClass: "6ª classe", active: true },
      ],
    },
    {
      id: "g4",
      name: "Grupo 4",
      shortName: "G4",
      captainTitle: "Capitão",
      captainId: "p-andre",
      color: "#059669", // Wimbledon Emerald
      accentBg: "rgba(5, 150, 105, 0.14)",
      badgeEmoji: "🏆",
      players: [
        { id: "p-andre", name: "André", playerClass: "3ª classe", active: true },
        { id: "p-claudinei", name: "Claudinei", playerClass: "3ª classe", active: true },
        { id: "p-helder", name: "Hélder", playerClass: "4ª classe", active: true },
        { id: "p-daniel", name: "Daniel", playerClass: "4ª classe", active: true },
        { id: "p-alvaro", name: "Álvaro", playerClass: "4ª classe", active: true },
        { id: "p-vinicius-amantea", name: "Vinicius Amantea", playerClass: "5ª classe", active: true },
        { id: "p-ari", name: "Ari", playerClass: "6ª classe", active: true },
      ],
    },
  ];

  const rawMatches = [
    // SÁBADO
    { id: "m1", number: 1, day: "sabado", time: "08:00", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-cleven", "p-rafael"] }, teamB: { groupId: "g4", playerIds: ["p-daniel", "p-vinicius-amantea"] } },
    { id: "m2", number: 2, day: "sabado", time: "08:45", court: "Quadra 1", teamA: { groupId: "g3", playerIds: ["p-gabi", "p-iago"] }, teamB: { groupId: "g4", playerIds: ["p-andre", "p-ari"] } },
    { id: "m3", number: 3, day: "sabado", time: "09:30", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-silvanir", "p-paulinho"] }, teamB: { groupId: "g3", playerIds: ["p-flavio", "p-guilherme-zanolli"] } },
    { id: "m4", number: 4, day: "sabado", time: "10:15", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-foguinho", "p-vinicius-fonseca"] }, teamB: { groupId: "g2", playerIds: ["p-diego", "p-igor"] } },
    { id: "m5", number: 5, day: "sabado", time: "11:00", court: "Quadra 1", teamA: { groupId: "g2", playerIds: ["p-robson", "p-carlos"] }, teamB: { groupId: "g4", playerIds: ["p-claudinei", "p-alvaro"] } },
    { id: "m6", number: 6, day: "sabado", time: "11:45", court: "Quadra 1", teamA: { groupId: "g2", playerIds: ["p-marcelo-ribeiro", "p-wilson"] }, teamB: { groupId: "g3", playerIds: ["p-gustavo", "p-victor-vieira"] } },
    { id: "m7", number: 7, day: "sabado", time: "12:30", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-julio", "p-vinicius-fonseca"] }, teamB: { groupId: "g2", playerIds: ["p-fernando-rodrigues", "p-igor"] } },
    { id: "m8", number: 8, day: "sabado", time: "13:15", court: "Quadra 1", teamA: { groupId: "g3", playerIds: ["p-gabi", "p-guilherme-zanolli"] }, teamB: { groupId: "g4", playerIds: ["p-helder", "p-andre"] } },

    // DOMINGO
    { id: "m9", number: 9, day: "domingo", time: "08:00", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-silvanir", "p-julio"] }, teamB: { groupId: "g4", playerIds: ["p-claudinei", "p-helder"] } },
    { id: "m10", number: 10, day: "domingo", time: "08:45", court: "Quadra 1", teamA: { groupId: "g3", playerIds: ["p-gustavo", "p-joao"] }, teamB: { groupId: "g4", playerIds: ["p-daniel", "p-vinicius-amantea"] } },
    { id: "m11", number: 11, day: "domingo", time: "09:30", court: "Quadra 1", teamA: { groupId: "g2", playerIds: ["p-diego", "p-carlos"] }, teamB: { groupId: "g4", playerIds: ["p-andre", "p-alvaro"] } },
    { id: "m12", number: 12, day: "domingo", time: "10:15", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-rafael", "p-paulinho"] }, teamB: { groupId: "g3", playerIds: ["p-joao", "p-iago"] } },
    { id: "m13", number: 13, day: "domingo", time: "11:00", court: "Quadra 1", teamA: { groupId: "g2", playerIds: ["p-wilson", "p-carlos"] }, teamB: { groupId: "g4", playerIds: ["p-ari", "p-helder"] } },
    { id: "m14", number: 14, day: "domingo", time: "11:45", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-foguinho", "p-rafael"] }, teamB: { groupId: "g3", playerIds: ["p-gabi", "p-flavio"] } },
    { id: "m15", number: 15, day: "domingo", time: "12:30", court: "Quadra 1", teamA: { groupId: "g2", playerIds: ["p-robson", "p-fernando-rodrigues"] }, teamB: { groupId: "g3", playerIds: ["p-flavio", "p-victor-vieira"] } },
    { id: "m16", number: 16, day: "domingo", time: "13:15", court: "Quadra 1", teamA: { groupId: "g1", playerIds: ["p-cleven", "p-julio"] }, teamB: { groupId: "g2", playerIds: ["p-marcelo-ribeiro", "p-igor"] } },
  ];

  const matches = rawMatches.map((m) => ({
    ...m,
    status: "scheduled", // 'scheduled' | 'live' | 'finished' | 'wo'
    gamesA: 0,
    gamesB: 0,
    pointsA: 0, // 0 -> "0", 1 -> "15", 2 -> "30", 3 -> "40"
    pointsB: 0,
    server: "A", // 'A' | 'B'
    winner: null, // 'A' | 'B' | null
    gameLog: [], // Array of { gameNum, winner: 'A'|'B', decidingPoint: boolean, scoreAfter: '1-0' }
    pointHistory: [], // Undo stack for point-by-point scoring
    timer: {
      running: false,
      elapsedSeconds: 0,
      startedAt: null,
    },
    note: "",
    sidesSwapped: false,
  }));

  return {
    meta: {
      title: "Confraternização Fast Calafate",
      subtitle: "Torneio de Duplas • Fast Calafate",
      language: "pt", // 'pt' | 'en'
      rules: {
        targetGames: 6,
        noAd: true,
        tiebreak: false,
        estimatedMinutes: 40,
        slotIntervalMinutes: 45,
        scoringMode: "classic", // 'classic' (1 pt/win) | 'rugby' | 'laver' | 'hybrid'
      },
    },
    groups,
    matches,
    activeMatchId: "m1",
    tv: {
      scene: "broadcast", // 'broadcast' | 'standings' | 'schedule' | 'intermission'
      autoCycle: false,
      autoCycleSeconds: 20,
      soundEnabled: true,
      announcement: {
        active: false,
        text: "",
        badge: "AVISO",
        updatedAt: null,
      },
      celebration: {
        matchId: null,
        triggeredAt: null,
      },
    },
    _version: 1,
    _updatedAt: Date.now(),
  };
}
