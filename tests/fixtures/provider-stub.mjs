// Loaded with `--import` ahead of server.ts by `server-season.test.ts`. Answers
// football-data the way it did on 2027-01-01: a request naming no season gets
// the next one, well formed and empty. Every requested URL goes to stderr.
const team = (id, name) => ({ id, name, shortName: name, tla: "TST" });

globalThis.fetch = async (input) => {
  const url = new URL(String(input));
  if (url.hostname !== "api.football-data.org") throw new Error(`unexpected request: ${url}`);
  process.stderr.write(`PROVIDER ${url}\n`);

  const named = url.searchParams.get("season") === process.env.STUB_SEASON;
  const flamengo = team(1783, "CR Flamengo");
  const row = { position: 1, team: flamengo, playedGames: named ? 38 : 0, points: named ? 82 : 0 };
  const body = {
    standings: { standings: [{ type: "TOTAL", table: [row] }] },
    matches: {
      matches: named
        ? [{ id: 1, utcDate: "2026-01-29T00:30:00Z", status: "FINISHED", matchday: 1, homeTeam: team(1776, "São Paulo FC"), awayTeam: flamengo, score: { fullTime: { home: 2, away: 1 } } }]
        : [],
    },
    scorers: { scorers: named ? [{ player: { id: 1, name: "Artilheiro" }, team: flamengo, goals: 20 }] : [] },
    teams: { teams: [{ ...flamengo, squad: named ? [{ id: 1, name: "Jogador", position: "Goalkeeper" }] : [] }] },
  }[url.pathname.split("/").pop()];
  return Response.json(body);
};
