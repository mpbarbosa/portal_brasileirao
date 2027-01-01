import { E2E_NOW, type Page } from "@/tests/e2e/clock";

/**
 * The `/api/matches` envelope as a spec rewrites it.
 *
 * Deliberately loose: every caller mutates fixtures in place, and a precise type
 * here would have to be cast away at each of them.
 */
export interface MatchesPayload {
  data: {
    matches: Record<string, any>[];
    // Loose for the matches' own reason, one line up: the payload carries a
    // crest, a `tla` and a state beside these two, and a spec that rewrites a
    // club name reads the `tla` to build one.
    clubs: (Record<string, any> & { code: string; shortName: string })[];
  };
}

/** Read the payload the server would answer with, once. */
export const readMatches = async (page: Page): Promise<MatchesPayload> =>
  (await page.request.get("/api/matches")).json();

/**
 * Serve a prepared payload for every `/api/matches` request the page makes.
 *
 * From memory, never `route.fetch()` per request: a proxying handler came back
 * as something other than the envelope under the suite's workers, and passed in
 * isolation.
 */
export const serveMatches = (page: Page, body: MatchesPayload) =>
  page.route("**/api/matches*", (route) => route.fulfill({ json: body }));

/**
 * A fixture that has been played and carries a score.
 *
 * Throws rather than returning undefined: a snapshot with no finished fixture is
 * a broken seed, not a state to skip past.
 */
export const finishedFixture = (body: MatchesPayload): Record<string, any> => {
  const match = body.data.matches.find(
    (m) => m.status === "FINISHED" && m.homeGoals !== null && m.awayGoals !== null,
  );
  if (!match) throw new Error("the /api/matches payload holds no finished fixture with a score");
  return match;
};

/**
 * Turn one fixture into a match still to be played, one minute after `E2E_NOW`.
 *
 * **Produced every time, never looked for.** Specs used to skip when the
 * snapshot had no round left to play, or when the next round had no curated
 * venue yet — both real states, the first reached at the end of every season,
 * and both reported by nothing but a `skipped` count. Rewriting a fixture runs
 * the same code path today and in December.
 *
 * The **latest** fixture by kickoff is the one rewritten, so the change touches
 * the least of the season a page derives from the payload.
 *
 * `E2E_NOW` and not `Date.now()`: this runs in Node, where the page's frozen
 * clock does not reach, and a kickoff dated from the wall clock is how a
 * "future" fixture ends up in the snapshot's past — the failure that silenced
 * `meu-time.spec.ts` for four hours.
 *
 * Everything only a played or curated fixture carries is dropped, so the page
 * cannot render scorers under an unplayed scoreline, and a spec that wants a
 * venue or a broadcast line says so by setting one.
 */
export const upcomingFixture = (body: MatchesPayload, clubCode?: string): Record<string, any> => {
  const [target] = latestFixtures(body, 1, clubCode);
  if (!target) throw new Error("the /api/matches payload holds no fixture at all");
  unplay(target);
  return target;
};

/**
 * Put the latest `count` fixtures in progress, at 1x0, half an hour in.
 *
 * Produced for `upcomingFixture`'s reason: the specs that want a live card used
 * to flip whatever the snapshot still listed as SCHEDULED, and the rodada-38
 * snapshot lists nothing.
 */
export const liveFixtures = (body: MatchesPayload, count = 1): Record<string, any>[] => {
  const targets = latestFixtures(body, count);
  if (targets.length < count) throw new Error(`the /api/matches payload holds no ${count} fixtures`);
  for (const target of targets) {
    unplay(target);
    target.status = "LIVE";
    target.homeGoals = 1;
    target.awayGoals = 0;
    target.kickoff = new Date(E2E_NOW.getTime() - 30 * 60_000).toISOString();
  }
  return targets;
};

/** Return a whole round to unplayed, kicking off together after `E2E_NOW`. */
export const unplayRound = (body: MatchesPayload, round: number): void => {
  const targets = body.data.matches.filter((match) => match.round === round);
  if (targets.length === 0) throw new Error(`the /api/matches payload holds no round ${round}`);
  targets.forEach(unplay);
};

const latestFixtures = (body: MatchesPayload, count: number, clubCode?: string) =>
  body.data.matches
    .filter((m) => !clubCode || m.homeCode === clubCode || m.awayCode === clubCode)
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff))
    .slice(0, count);

const unplay = (target: Record<string, any>): void => {
  target.status = "SCHEDULED";
  target.homeGoals = null;
  target.awayGoals = null;
  target.kickoff = new Date(E2E_NOW.getTime() + 60_000).toISOString();
  for (const key of [
    "goals",
    "highlights",
    "lineups",
    "referees",
    "broadcasters",
    "venue",
    "kickoffDateOnly",
  ]) {
    delete target[key];
  }
};
