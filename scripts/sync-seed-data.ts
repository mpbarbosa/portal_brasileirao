/**
 * sync-seed-data.ts
 * -----------------
 * Regenerate src/data/clubs.ts, src/data/matches.ts, src/data/scorers.ts and
 * src/data/squads.ts from the live football-data.org API.
 *
 * These two files are the offline fallback: what the app serves when no token
 * is configured or the upstream is down. Hand-maintaining them guarantees
 * drift — the original hand-written list had the wrong division and the wrong
 * code for São Paulo. Regenerate at the start of a season, or whenever the
 * fallback looks stale.
 *
 * It reuses the same `clubFromTeam` / `mapMatch` the server uses at runtime, so
 * the snapshot cannot disagree with live data about identity or naming.
 *
 * Usage:  npx tsx scripts/sync-seed-data.ts
 *         npx tsx scripts/sync-seed-data.ts --season 2026   # a season upstream has rolled past
 *         (reads FOOTBALL_DATA_TOKEN from the environment, else from .env)
 *
 * Costs 3 requests against the 10/minute free-tier budget.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { clubAddress, duplicateClubKeys, officialSiteUrl } from "@/club-core";
import {
  clubFromTeam,
  mapMatch,
  mapScorers,
  mapSquads,
  matchesUrl,
  scorersUrl,
  teamsUrl,
  type MatchesResponse,
  type ScorersResponse,
  type TeamsResponse,
} from "@/football-data-core";
import { sortSquads, totalPlayers } from "@/squad-core";
import { CLUBS as PREVIOUS_CLUBS } from "@/src/data/clubs";
import type { Club, Match, Scorer, Squad } from "@/src/types";

const ROOT = process.cwd();
const COMPETITION = "BSA";

const readToken = (): string => {
  if (process.env.FOOTBALL_DATA_TOKEN) return process.env.FOOTBALL_DATA_TOKEN;
  try {
    const env = readFileSync(path.join(ROOT, ".env"), "utf8");
    const match = env.match(/^FOOTBALL_DATA_TOKEN\s*=\s*"?([^"\n]*)"?/m);
    if (match?.[1]) return match[1];
  } catch {
    /* no .env — fall through */
  }
  console.error("Error: FOOTBALL_DATA_TOKEN is not set (environment or .env).");
  process.exit(1);
};

const TOKEN = readToken();

/**
 * Which season to ask for, or null for whichever one upstream calls current.
 *
 * Measured 2027-01-01: the provider's default had already moved to 2027 —
 * twenty clubs of the next division, no fixture, no squad — while the season
 * this snapshot froze was still served whole behind `?season=2026`.
 */
const seasonArgument = (): string | null => {
  const index = process.argv.indexOf("--season");
  if (index === -1) return null;
  const value = process.argv[index + 1];
  if (!/^\d{4}$/.test(value ?? "")) {
    console.error("Error: --season takes a four-digit year.");
    process.exit(1);
  }
  return value;
};

const SEASON = seasonArgument();

const forSeason = (url: string): string => {
  if (!SEASON) return url;
  const target = new URL(url);
  target.searchParams.set("season", SEASON);
  return target.toString();
};

const get = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, { headers: { "X-Auth-Token": TOKEN } });
  if (!response.ok) {
    console.error(`Error: ${url} responded ${response.status}`);
    process.exit(1);
  }
  return (await response.json()) as T;
};

/**
 * The competition's team list, read for four things at once: the club rows, the
 * postal address the state is parsed out of, the `coach` each team names, and
 * the `squad` it carries. The last two are why the elenco and coach snapshots
 * cost **no extra request** — the payload was already being fetched for the
 * first two.
 */
interface SeedTeamsResponse {
  season?: { startDate?: string; endDate?: string };
  teams?: { id: number; address?: string | null; website?: string | null }[];
}

/** Brazilian state from the postal address, e.g. "… Rio de Janeiro, RJ 22231-220".
 *  Reads the raw string rather than the cleaned one, because the two-letter code
 *  survives `clubAddress` untouched and this pattern predates it. */
const stateFrom = (address: string | null | undefined): string | null =>
  address?.match(/,\s*([A-Z]{2})\b/)?.[1] ?? null;

const ts = (value: string) => JSON.stringify(value);

const teamsPayload = await get<SeedTeamsResponse & TeamsResponse>(forSeason(teamsUrl(COMPETITION)));
const matchesPayload = await get<MatchesResponse>(forSeason(matchesUrl(COMPETITION)));
const scorersPayload = await get<ScorersResponse>(forSeason(scorersUrl(COMPETITION)));

/** Club plus the state parsed from the address, which the API has no field for. */
interface SeedClub extends Omit<Club, "state"> {
  state: string | null;
}

/**
 * The coach each club had in the snapshot being replaced. Upstream drops the
 * `coach` of a finished season, and `clubs.ts` is the floor `/api/coaches` falls
 * back to — so writing that silence down would blank twenty names in production.
 */
const previousCoach = new Map(PREVIOUS_CLUBS.map((club) => [club.code, club.coach]));

const rawTeams = teamsPayload.teams ?? [];
const clubs: SeedClub[] = rawTeams
  .map((team) => {
    const club = clubFromTeam(team);
    if (!club) {
      console.error(`Error: could not map team id ${team.id}`);
      process.exit(1);
    }
    const website = officialSiteUrl(team.website ?? undefined);
    const address = clubAddress(team.address);
    const coach = club.coach ?? previousCoach.get(club.code);
    return {
      ...club,
      ...(coach ? { coach } : {}),
      state: stateFrom(team.address),
      ...(website ? { website } : {}),
      ...(address ? { address } : {}),
    };
  })
  .sort((a, b) => a.shortName.localeCompare(b.shortName, "pt-BR"));

// Validate the output rather than trusting it. A display-name override keyed to
// the wrong id renames the wrong club, which reads as perfectly plausible data —
// see `duplicateClubKeys`, where the refusal is tested.
for (const { key, values } of duplicateClubKeys(clubs)) {
  console.error(`Error: duplicate club ${key}:`, values);
  process.exit(1);
}

if (clubs.length === 0) {
  console.error("Error: upstream returned no teams.");
  process.exit(1);
}

const upstreamCoach = new Set(
  rawTeams.map(clubFromTeam).flatMap((club) => (club?.coach ? [club.code] : [])),
);
const carried = clubs.filter((club) => club.coach && !upstreamCoach.has(club.code));
if (carried.length) {
  console.warn(
    `Warning: coach kept from the previous snapshot for ${carried.map((club) => club.shortName).join(", ")}`,
  );
}

// Not fatal, on the same reasoning as an empty squad below: a club genuinely
// between coaches has none to report, and the page says nothing rather than
// inventing one. Worth printing, because a whole column of blanks is what a
// mapping regression looks like and nothing else would show it.
const coachless = clubs.filter((club) => !club.coach);
if (coachless.length) {
  console.warn(
    `Warning: no coach listed for ${coachless.map((club) => club.shortName).join(", ")}`,
  );
}

const generatedOn = new Date().toISOString().slice(0, 10);
const season = teamsPayload.season ?? {};

writeFileSync(
  path.join(ROOT, "src/data/clubs.ts"),
  `import type { Club } from "@/src/types";

/**
 * GENERATED FILE — do not edit by hand.
 * Regenerate with: npx tsx scripts/sync-seed-data.ts
 *
 * Source: football-data.org competition ${COMPETITION}, season
 * ${season.startDate ?? "?"} to ${season.endDate ?? "?"}. Snapshot taken ${generatedOn}.
 *
 * \`code\` is the upstream numeric id, not \`tla\`: the abbreviation is not unique
 * (Corinthians and Coritiba both report "COR").
 *
 * \`coach\` is frozen at the snapshot date and a Série A club changes coach
 * mid-season, so it is the **floor** rather than the answer: \`/api/coaches\`
 * reads the live team list and wins over it wherever it has one.
 */
export const CLUBS: Club[] = [
${clubs
  .map(
    (club) =>
      `  { code: ${ts(club.code)}, name: ${ts(club.name)}, shortName: ${ts(club.shortName)}` +
      (club.tla ? `, tla: ${ts(club.tla)}` : "") +
      (club.slug ? `, slug: ${ts(club.slug)}` : "") +
      (club.crest ? `, crest: ${ts(club.crest)}` : "") +
      (club.website ? `, website: ${ts(club.website)}` : "") +
      (club.coach ? `, coach: ${ts(club.coach)}` : "") +
      (club.state ? `, state: ${ts(club.state)}` : "") +
      (club.address ? `, address: ${ts(club.address)}` : "") +
      ` },`,
  )
  .join("\n")}
];

export const CLUBS_BY_CODE = new Map(CLUBS.map((club) => [club.code, club]));
`,
);

/**
 * Snapshot the whole season, not a couple of rounds. The fallback table is
 * computed from these fixtures by standings-core, so a partial snapshot renders
 * a table where every club has played once.
 */
const seedMatches: Match[] = (matchesPayload.matches ?? [])
  .map(mapMatch)
  .filter((match): match is Match => match !== null)
  // A frozen snapshot must not claim a match is in progress — the badge would
  // read "Ao vivo" forever. At snapshot time these had not concluded, so record
  // them as not-yet-played rather than inventing a final score.
  .map((match) =>
    match.status === "LIVE"
      ? { ...match, status: "SCHEDULED" as const, homeGoals: null, awayGoals: null }
      : match,
  )
  .sort((a, b) => a.kickoff.localeCompare(b.kickoff));

const playedRounds = seedMatches
  .filter((match) => match.status === "FINISHED")
  .map((match) => match.round);
const lastPlayed = playedRounds.length ? Math.max(...playedRounds) : 0;

writeFileSync(
  path.join(ROOT, "src/data/matches.ts"),
  `import type { Match } from "@/src/types";

/**
 * GENERATED FILE — do not edit by hand.
 * Regenerate with: npx tsx scripts/sync-seed-data.ts
 *
 * A frozen snapshot of the ${season.startDate?.slice(0, 4) ?? ""} season
 * (${seedMatches.length} fixtures, played through round ${lastPlayed}), taken
 * ${generatedOn} from football-data.org. This is the offline fallback the app
 * serves when no token is configured or the upstream is unreachable — real
 * historical data rather than invented scorelines, but **frozen**: it does not
 * reflect anything that happened after the snapshot date.
 */
export const SNAPSHOT_DATE = ${ts(generatedOn)};

export const SEED_MATCHES: Match[] = [
${seedMatches
  .map(
    (match) =>
      `  { id: ${ts(match.id)}, round: ${match.round}, kickoff: ${ts(match.kickoff)}, ` +
      `status: ${ts(match.status)}, homeCode: ${ts(match.homeCode)}, awayCode: ${ts(match.awayCode)}, ` +
      `homeGoals: ${match.homeGoals}, awayGoals: ${match.awayGoals} },`,
  )
  .join("\n")}
];
`,
);

const seedScorers: Scorer[] = mapScorers(scorersPayload);

const scorerLiteral = (row: Scorer) =>
  `  { position: ${row.position}, playerId: ${ts(row.playerId)}, playerName: ${ts(row.playerName)}, ` +
  `club: { code: ${ts(row.club.code)}, name: ${ts(row.club.name)}, shortName: ${ts(row.club.shortName)}` +
  (row.club.tla ? `, tla: ${ts(row.club.tla)}` : "") +
  ` }, goals: ${row.goals}, assists: ${row.assists}, penalties: ${row.penalties}, ` +
  `playedMatches: ${row.playedMatches} },`;

writeFileSync(
  path.join(ROOT, "src/data/scorers.ts"),
  `import type { Scorer } from "@/src/types";

/**
 * GENERATED FILE — do not edit by hand.
 * Regenerate with: npx tsx scripts/sync-seed-data.ts
 *
 * Frozen top-scorer table, taken ${generatedOn} from football-data.org. Serves
 * as the offline fallback, so it goes stale the moment anyone scores.
 */
export const SEED_SCORERS: Scorer[] = [
${seedScorers.map(scorerLiteral).join("\n")}
];
`,
);

/**
 * The elenco snapshot, out of the team payload already in hand.
 *
 * Sorted here rather than at request time so the committed file reads as a
 * list — twenty clubs alphabetically, each squad alphabetically — and a diff
 * between two syncs shows who arrived and who left rather than a reshuffle.
 */
const seedSquads: Squad[] = sortSquads(mapSquads(teamsPayload));

const emptySquads = seedSquads.filter((squad) => squad.players.length === 0);
if (emptySquads.length) {
  // Not fatal: a club with no roster upstream is a gap the page renders
  // honestly. Worth saying out loud, because the alternative is noticing it
  // months later on the page itself.
  console.warn(
    `Warning: no squad listed for ${emptySquads.map((s) => s.club.shortName).join(", ")}`,
  );
}

const playerLiteral = (player: Squad["players"][number]) =>
  `    { id: ${ts(player.id)}, name: ${ts(player.name)}` +
  (player.position ? `, position: ${ts(player.position)}` : "") +
  (player.nationality ? `, nationality: ${ts(player.nationality)}` : "") +
  (player.dateOfBirth ? `, dateOfBirth: ${ts(player.dateOfBirth)}` : "") +
  ` },`;

writeFileSync(
  path.join(ROOT, "src/data/squads.ts"),
  `import { CLUBS_BY_CODE } from "@/src/data/clubs";
import type { Squad } from "@/src/types";

/**
 * GENERATED FILE — do not edit by hand.
 * Regenerate with: npx tsx scripts/sync-seed-data.ts
 *
 * Frozen elencos (${seedSquads.length} clubs, ${totalPlayers(seedSquads)} players), taken
 * ${generatedOn} from football-data.org. The offline fallback behind
 * \`/api/squads\`, so it goes stale the moment a transfer window opens.
 *
 * Clubs are referenced through \`CLUBS_BY_CODE\` rather than restated, so this
 * file cannot come to disagree with \`clubs.ts\` about a crest or a name — both
 * are generated from the same payload in the same run, and one copy of a club
 * is one fewer thing to keep in step.
 *
 * \`shirtNumber\` is absent throughout: the competition's team list does not
 * carry it for anyone. The player card fills it in from \`/api/players/:id\`.
 */
const squad = (code: string, players: Squad["players"]): Squad => {
  const club = CLUBS_BY_CODE.get(code);
  if (!club) throw new Error(\`src/data/squads.ts names club \${code}, absent from clubs.ts\`);
  return { club, players };
};

export const SEED_SQUADS: Squad[] = [
${seedSquads
  .map(
    (entry) =>
      `  squad(${ts(entry.club.code)}, [\n` +
      entry.players.map(playerLiteral).join("\n") +
      `\n  ]),`,
  )
  .join("\n")}
];
`,
);

console.log(`Wrote src/data/clubs.ts    — ${clubs.length} clubs`);
console.log(`Wrote src/data/matches.ts  — ${seedMatches.length} fixtures (through round ${lastPlayed})`);
console.log(`Wrote src/data/scorers.ts  — ${seedScorers.length} scorers`);
console.log(`Wrote src/data/squads.ts   — ${seedSquads.length} elencos, ${totalPlayers(seedSquads)} players`);
console.log(`Snapshot date: ${generatedOn}`);
