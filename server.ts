import { randomBytes, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import "dotenv/config";
import express from "express";

import { CircuitBreaker } from "@/circuit-breaker-core";
import {
  fillStep,
  matchesCacheTtl,
  PLAYER_CACHE_TTL_MS,
  SCORERS_CACHE_TTL_MS,
  SQUADS_CACHE_TTL_MS,
  STANDINGS_CACHE_TTL_MS,
  TtlCache,
} from "@/cache-core";
import {
  authHeaders,
  clubsFromMatches,
  requireFixtures,
  mapPerson,
  mapScorers,
  mapSquads,
  requireStandings,
  forSeason,
  matchesUrl,
  isNoSuchResource,
  isPersonId,
  personUrl,
  ProviderStatusError,
  scorersUrl,
  seasonOf,
  standingsUrl,
  teamsUrl,
  type MatchesResponse,
  type PersonResponse,
  type ScorersResponse,
  type StandingsResponse,
  type TeamsResponse,
} from "@/football-data-core";
import { withBroadcasters, withVenues } from "@/broadcast-core";
import {
  createEnrichmentLoader,
  ENRICHMENT_BUDGET,
  enrichmentCacheControl,
} from "@/enrichment-core";
import { readMatchState, writeMatchState } from "@/match-state-store";
import { contestedPlayerIds, withGoals } from "@/goals-core";
import { withLineupNicknames, withLineups } from "@/escalacao-core";
import { withHighlights } from "@/match-core";
import {
  coachesOf,
  withClubDetails,
  withCoachOverrides,
  withDiscord,
  withFacebook,
  withHymns,
  withInstagram,
  withReddit,
  withTwitter,
  withWebsiteOverrides,
  withWikipedia,
  withYouTube,
} from "@/club-core";
import { slugify } from "@/slug-core";
import {
  compareForFeed,
  currentRound,
  matchesForRound,
  mergeByFreshness,
  withKickoffPrecision,
  parseRoundParam,
  withPlayedStatus,
  roundsOf,
} from "@/matches-core";
import { injectMeta, pageMeta, type MetaContext } from "@/page-meta-core";
import { decodable, namesSubject, parseRoute } from "@/route-core";
import { buildTrafficDashboard, selectSnapshotFiles } from "@/traffic-report-core";
import { buildStadiums } from "@/venue-core";
import { buildWeatherUrl, parseWeather } from "@/weather-core";
import { STADIUMS } from "@/src/data/stadiums";
import {
  canonicalUrl,
  pageStatus,
  requestOrigin,
  robotsTxt,
  sitemapEntries,
  sitemapXml,
} from "@/seo-core";
import {
  newAccountId,
  normaliseDisplayName,
  publicAccount,
  type Account,
} from "@/account-core";
import {
  hasPreferences,
  NO_PREFERENCES,
  parsePreferences,
  serialisePreferences,
} from "@/preferences-core";
import { openStore } from "@/account-store";
import {
  authorizeUrl,
  challengeFor,
  decodeIdTokenClaims,
  encodeSignInTransaction,
  GOOGLE_TOKEN_URL,
  newVerifier,
  readCallback,
  verifyClaims,
  type SignInTransaction,
} from "@/oauth-core";
import {
  clientKey,
  evictFull,
  freshBucket,
  spend,
  type Bucket,
  type BucketPolicy,
} from "@/rate-limit-core";
import {
  clearCookie,
  hashToken,
  isSameOriginRequest,
  mintToken,
  readCookie,
  serialiseCookie,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  sessionRecord,
  sessionState,
  shouldRenew,
} from "@/session-core";
import { jsonLdScript, structuredData } from "@/structured-data-core";
import { withPlayerOverrides, withScorerNames, withSquadOverrides } from "@/player-core";
import { sortSquads } from "@/squad-core";
import { computeStandings, countsTowardStandings } from "@/standings-core";
import { projectSeason } from "@/season-sim-core";
import { projectionKey, toProjectionPayload, type ProjectionPayload } from "@/projection-core";
import { buildEnvelope, seedSource, snapshotLabelFor } from "@/envelope-core";
import { CLUBS as SEED_CLUBS } from "@/src/data/clubs";
import { CLUB_HYMNS } from "@/src/data/club-hymns";
import { CLUB_INSTAGRAM } from "@/src/data/club-instagram";
import { CLUB_DISCORD } from "@/src/data/club-discord";
import { CLUB_FACEBOOK } from "@/src/data/club-facebook";
import { CLUB_REDDIT } from "@/src/data/club-reddit";
import { CLUB_TWITTER } from "@/src/data/club-twitter";
import { CLUB_YOUTUBE } from "@/src/data/club-youtube";
import { CLUB_WIKIPEDIA } from "@/src/data/club-wikipedia";
import { BROADCASTS } from "@/src/data/broadcasts";
import { GOALS } from "@/src/data/goals";
import { LINEUPS } from "@/src/data/escalacoes";
import { HIGHLIGHTS } from "@/src/data/highlights";
import { VENUES } from "@/src/data/venues";
import { SEED_MATCHES, SNAPSHOT_DATE } from "@/src/data/matches";
import { COACH_OVERRIDES } from "@/src/data/coach-overrides";
import { CLUB_WEBSITE_OVERRIDES } from "@/src/data/club-website-overrides";
import { PLAYER_NICKNAMES } from "@/src/data/player-nicknames";
import { PLAYER_OVERRIDES } from "@/src/data/player-overrides";
import { SEED_SCORERS } from "@/src/data/scorers";
import { SEED_SQUADS } from "@/src/data/squads";
import type {
  ApiEnvelope,
  Club,
  ClubCode,
  Match,
  Player,
  Scorer,
  Squad,
  Stadium,
  StandingsRow,
  TrafficDashboard,
  WeatherSnapshot,
} from "@/src/types";

/**
 * Injected by scripts/build.sh at bundle time. Running from source (tsx in
 * development) there is no bundler to define them, hence the guarded reads
 * below rather than a bare reference that would throw.
 */
declare const __BUILD_SHA__: string;
declare const __BUILD_TIME__: string;

const BUILD_SHA = typeof __BUILD_SHA__ === "string" ? __BUILD_SHA__ : "dev";
const BUILD_TIME = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : null;

const DEFAULT_PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const STRICT_PORT = process.env.STRICT_PORT === "true";
const IS_PRODUCTION = process.env.NODE_ENV === "production";
/**
 * Believe `X-Forwarded-Proto` / `X-Forwarded-Host` when a reverse proxy
 * terminates TLS in front of us. Off unless asked, because those headers are
 * attacker-controlled on a directly-exposed port and they feed the canonical
 * tag. They only matter at all when `APP_URL` is unset — which it is not on
 * any deployed host — so the safe default costs nothing.
 */
const TRUST_PROXY = process.env.TRUST_PROXY === "true";

/** Free-tier token from football-data.org. Unset is a supported state: the app
 *  runs on seed fixtures so a fresh clone works with no signup. */
const FOOTBALL_DATA_TOKEN = (process.env.FOOTBALL_DATA_TOKEN ?? "").trim();
/** Kill switch: force the fallback path without removing the token. */
const PROVIDER_DISABLED = process.env.DISABLE_FOOTBALL_DATA === "true";
/**
 * The **clima**'s own kill switch, separate from the provider's on purpose. The
 * two upstreams fail independently — Open-Meteo having a bad afternoon says
 * nothing about the scores — so one flag covering both would take the table off
 * the page to silence a weather card. It is also what the end-to-end suite sets,
 * for the reason it sets `DISABLE_FOOTBALL_DATA`: a spec that reached a live
 * forecast would assert against a sky that changes.
 */
const WEATHER_DISABLED = process.env.DISABLE_WEATHER === "true";
const FETCH_TIMEOUT_MS = Number(process.env.FOOTBALL_DATA_TIMEOUT_MS ?? 6000);
/** Conditions do not move faster than this, and a match page is read by many
 *  people at once — so twenty readers cost one upstream request. */
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;
/** Shorter than the provider's: the weather is a nicety on a page that has
 *  already rendered, and a slow third party must not hold a request open. */
const WEATHER_TIMEOUT_MS = Number(process.env.WEATHER_TIMEOUT_MS ?? 4000);

const providerEnabled = (): boolean => Boolean(FOOTBALL_DATA_TOKEN) && !PROVIDER_DISABLED;

/** The frozen seed's day, as the fallback notes print it. See `snapshotLabelFor`. */
const SNAPSHOT_LABEL = snapshotLabelFor(SNAPSHOT_DATE);

const cache = new TtlCache();
const breaker = new CircuitBreaker();

/**
 * Every correction this app makes to a club the provider described wrongly,
 * applied as one step.
 *
 * **A single composition point rather than a call per correction, and that is
 * the point of it.** Each correction has to run at five places — the frozen
 * list here, `withClubDetails`' three call sites, and the squads seed branch,
 * which reads `SEED_SQUADS`' own frozen club objects and never passes through
 * `CLUBS` at all — and no compiler can see that any of them is missing. Nesting
 * one call per correction at each of those five would make the next correction a
 * five-line change in five places; it is a one-line change here instead, and a
 * site that forgets the new correction is no longer possible because there is
 * nothing at a site to forget.
 *
 * The functions themselves stay separate and separately named in
 * `club-core.ts`, because each states the bar its own data file has to clear —
 * `coach-overrides.ts` wants two sources agreeing on who holds the job, and
 * `club-website-overrides.ts` wants an address that has stopped being the
 * club's. A single `Record<ClubCode, Partial<Club>>` would collapse two
 * different editorial rules into one shape and lose that.
 *
 * `tests/e2e/coaches.spec.ts` and `tests/e2e/club-website.spec.ts` assert the
 * five sites from the outside, one route at a time, which is what found the
 * squads seed branch when the coach correction shipped without it.
 */
const withClubCorrections = (clubs: Club[]): Club[] =>
  withWebsiteOverrides(withCoachOverrides(clubs, COACH_OVERRIDES), CLUB_WEBSITE_OVERRIDES);

/** The committed club list, plus the handles, subreddits, hymns and articles no
 *  provider supplies. Enriching once here means every payload built from CLUBS carries
 *  them.
 *
 *  `withClubCorrections` is last and is a *correction* rather than an
 *  enrichment: it covers every path that reads the frozen list — the seed
 *  branch of each cache, `/api/clubs`, and the `known` argument
 *  `withClubDetails` falls back to. It does **not** cover the live provider's
 *  own value, because `withClubDetails` prefers what the payload carries; each
 *  of its three call sites applies the corrections itself, and
 *  `tests/e2e/coaches.spec.ts` and `tests/e2e/club-website.spec.ts` are what
 *  make that a rule rather than something to remember. */
const CLUBS = withClubCorrections(
  withWikipedia(
    withHymns(
      withDiscord(
        withReddit(
          withFacebook(
            withYouTube(withTwitter(withInstagram(SEED_CLUBS, CLUB_INSTAGRAM), CLUB_TWITTER), CLUB_YOUTUBE),
            CLUB_FACEBOOK,
          ),
          CLUB_REDDIT,
        ),
        CLUB_DISCORD,
      ),
      CLUB_HYMNS,
    ),
    CLUB_WIKIPEDIA,
  ),
);

const app = express();

// The content API must be crawlable — this app renders on the client, so
// `Disallow: /api/` left Googlebot with an empty shell and a soft 404 on every
// page. `robotsTxt` in `seo-core.ts` carries the measurement. Keeping the JSON
// out of the *index* is the separate job, and this header is what does it: a
// crawler can only obey `noindex` on a resource it was allowed to fetch, which
// is exactly why the disallow could not do this job.
//
// A subresource's header does not propagate to the document that loaded it, so
// this does not noindex the pages rendered from these payloads.
//
// Mounted immediately after the app exists so it covers every /api route
// whatever order they are registered in: `app.use` applies only to what
// follows it, and /api/auth and /api/account are registered well above the
// content routes.
app.use("/api", (_req, res, next) => {
  res.setHeader("X-Robots-Tag", "noindex");
  next();
});

/** An envelope with this process's snapshot day bound in. The note and the key
 *  order are `buildEnvelope`'s. */
const envelope = <T>(
  data: T,
  source: ApiEnvelope<T>["source"],
  updatedAt: number,
): ApiEnvelope<T> => buildEnvelope(data, source, updatedAt, SNAPSHOT_LABEL);

/** Seed data, labelled by *why* it is being served — `seedSource`'s rule, fed
 *  this process's configuration. */
const seedEnvelope = <T>(data: T, now: number): ApiEnvelope<T> =>
  envelope(data, seedSource(providerEnabled()), now);

const fetchFromProvider = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, {
    headers: authHeaders(FOOTBALL_DATA_TOKEN),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    // The status travels with the error, because a 404 is an answer rather than
    // an outage and only the caller knows what it asked for. See
    // `isNoSuchResource`.
    throw new ProviderStatusError(url, response.status);
  }

  return (await response.json()) as T;
};

/**
 * The season every competition request names: the one the committed seed holds.
 *
 * Derived rather than configured, so the live site and its fallback cannot
 * describe different championships, and the app moves to the next one when a
 * `sync-seed-data` is committed — not when the provider's default happens to
 * change. See `forSeason` for what that default did.
 */
const SEASON = seasonOf(SEED_MATCHES);

/** A competition-wide request, which must always name its season. `personUrl`
 *  has none and goes through `fetchFromProvider` directly. */
const fetchSeason = <T>(url: string): Promise<T> => fetchFromProvider<T>(forSeason(url, SEASON));

/**
 * Cache-then-network with a breaker in front: a warm entry short-circuits, an
 * open breaker skips the call entirely, and any failure degrades to the seed
 * rather than surfacing a 500. The order is `fillStep`'s; this does the I/O.
 */
const loadCached = async <T>(
  key: string,
  ttlMs: number,
  fetchValue: () => Promise<T>,
  seed: () => T,
): Promise<ApiEnvelope<T>> => {
  const now = Date.now();

  const step = fillStep({
    enabled: providerEnabled(),
    read: () => cache.read<T>(key, now),
    breakerOpen: () => breaker.isOpen(now),
  });
  if (step.kind === "local") return seedEnvelope(seed(), now);
  if (step.kind === "cached") return envelope(step.entry.value, "football-data", step.entry.storedAt);

  try {
    const value = await fetchValue();
    breaker.recordSuccess();
    const entry = cache.write(key, value, ttlMs, Date.now());
    return envelope(entry.value, "football-data", entry.storedAt);
  } catch (cause) {
    breaker.recordFailure(Date.now());
    console.error(`football-data (${key}) falhou:`, cause);
    return seedEnvelope(seed(), Date.now());
  }
};

interface MatchesPayload {
  rounds: number[];
  currentRound: number | null;
  matches: Match[];
  clubs: Club[];
}

/**
 * The player ids no scorer may be given, because two shirts on one of the club's
 * own team sheets both read as them — the elenco omitted somebody. See
 * `contestedPlayerIds`.
 *
 * Computed once, here, rather than inside `withGoals`: both inputs are committed
 * files, and the offline branch of `loadMatches` rebuilds the curated list on
 * every request, where a pass measured at about 35ms would be spent per page.
 * Read against the same `SEED_SQUADS` the scorers are resolved in below.
 */
const CONTESTED_PLAYER_IDS = contestedPlayerIds(LINEUPS, SEED_SQUADS);

/**
 * The team sheets with each player's apelido attached, resolved once here for the
 * reason `CONTESTED_PLAYER_IDS` is: both inputs are committed files and the
 * offline branch rebuilds the curated list per request. Read against the same
 * `SEED_SQUADS` and refused the same contested ids as the scorers.
 */
const LINEUPS_WITH_NICKNAMES = withLineupNicknames(
  LINEUPS,
  SEED_SQUADS,
  CONTESTED_PLAYER_IDS,
  PLAYER_NICKNAMES,
);

/**
 * The curated data a fixture list is served with — channels, venues, highlights,
 * goals and team sheets, none of which any provider carries.
 *
 * One function because both branches of `loadMatches` must apply the same chain,
 * and for as long as they each spelled it out, a merge added to one copy was the
 * offline/online split rule 6 of `docs/guides/CLEAN_ARCHITECTURE_GUIDE.md` warns
 * about — which the e2e suite cannot see, since it only ever runs the seed.
 */
const withCuratedData = (matches: Match[]): Match[] =>
  withLineups(
    withGoals(
      withHighlights(
        withVenues(withBroadcasters(withKickoffPrecision([...matches].sort(compareForFeed)), BROADCASTS), VENUES),
        HIGHLIGHTS,
      ),
      GOALS,
      // The elencos the scorers are read against — the frozen list rather than
      // the live one, in both branches. `/api/squads` is a separate upstream
      // request and this route must not acquire a dependency on it to print a
      // name; the ids are the same provider's either way, and a scorer the seed
      // cannot place renders as the text it always did.
      SEED_SQUADS,
      CONTESTED_PLAYER_IDS,
    ),
    LINEUPS_WITH_NICKNAMES,
  );

/**
 * The frozen fixture list, repaired the way a live fill is.
 *
 * `sync-seed-data` copies what the provider serves, and the provider is where a
 * SCHEDULED record carrying a finished match's score came from — so a seed taken
 * during such a regression freezes it, and without the repair the offline pages
 * and table would call a played match unplayed while the live ones did not.
 * Computed per call because the repair asks whether a kickoff has passed.
 */
const seedMatches = (): Match[] => withPlayedStatus(SEED_MATCHES, Date.now());

const seedMatchesPayload = (): MatchesPayload => {
  const matches = seedMatches();
  return {
    rounds: roundsOf(matches),
    currentRound: currentRound(matches, Date.now()),
    matches: withCuratedData(matches),
    clubs: CLUBS,
  };
};

const loadStandings = (): Promise<ApiEnvelope<StandingsRow[]>> =>
  loadCached<StandingsRow[]>(
    "standings",
    STANDINGS_CACHE_TTL_MS,
    async () => {
      // `requireStandings` refuses a 2xx with an empty table rather than
      // caching a Classificação with no rows as live. See its comment.
      const rows = requireStandings(await fetchSeason<StandingsResponse>(standingsUrl()));
      // Same gap as fixtures: the standings payload has no website either.
      const enriched = withClubCorrections(
        withClubDetails(
          rows.map((row) => row.club),
          CLUBS,
        ),
      );
      return rows.map((row, index) => ({ ...row, club: enriched[index] }));
    },
    () => computeStandings(CLUBS, seedMatches()),
  );

/**
 * The freshest copy this process has seen of each fixture, carried across cache
 * fills so `mergeByFreshness` has something to compare the next one against.
 *
 * It lives beside the cache rather than in it because the two answer different
 * questions and expire on different terms: the cache entry answers "may I skip
 * the upstream call", and is *deleted* the moment it goes stale, which is
 * precisely when this is needed. A fill with nothing to compare against is a
 * fill that shows whatever upstream regressed to.
 *
 * Bounded by the size of the fixture list — one season, 380 records — because
 * only fixtures the newest response also carries are ever kept.
 */
const MATCH_STATE_FILE =
  process.env.MATCH_STATE_FILE ?? path.join(process.cwd(), "data", "match-state.json");

let freshestMatches: Match[] = readMatchState(MATCH_STATE_FILE);
/** What is already on disk, so an unchanged fill does not rewrite it. */
let persistedState = JSON.stringify(freshestMatches);

/**
 * Keep the file in step with the memory.
 *
 * Failure is logged and swallowed: this is a cache warmer, and a full disk or a
 * read-only mount must degrade to the process-local behaviour #281 shipped
 * rather than fail the request a reader is waiting on. The write is skipped
 * when nothing changed, which is the common case — a fill that agrees with what
 * we already held rewrites nothing.
 */
const rememberMatches = (matches: Match[]): void => {
  freshestMatches = matches;
  const next = JSON.stringify(matches);
  if (next === persistedState) return;

  try {
    writeMatchState(MATCH_STATE_FILE, next);
    persistedState = next;
  } catch (cause) {
    console.error("não foi possível gravar o estado das partidas:", cause);
  }
};

/** `loadCached`'s order — `fillStep` — around a fill that also merges against
 *  the remembered fixtures, which is why it is not a call to `loadCached`. */
const loadMatches = async (): Promise<ApiEnvelope<MatchesPayload>> => {
  const now = Date.now();

  const step = fillStep({
    enabled: providerEnabled(),
    read: () => cache.read<MatchesPayload>("matches", now),
    breakerOpen: () => breaker.isOpen(now),
  });
  if (step.kind === "local") return seedEnvelope(seedMatchesPayload(), now);
  if (step.kind === "cached") return envelope(step.entry.value, "football-data", step.entry.storedAt);

  try {
    const raw = await fetchSeason<MatchesResponse>(matchesUrl());
    // Upstream regresses individual records — a finished match comes back as
    // TIMED with no score, sometimes stamped older than the copy it destroys
    // and sometimes newer — so what this fill returned is not automatically
    // what we serve. `now` is what separates the second case from an honest
    // re-schedule. See `mergeByFreshness`.
    // `withPlayedStatus` wraps the merge's OUTPUT, and the order is the whole
    // of what makes it work. Applied to the incoming records instead — which
    // is how it shipped — it never reaches a record the merge decides on
    // *stamp*: `mergeByFreshness` returns a strictly-newer held copy
    // unmodified, and the host's held state was poisoned with the incoherent
    // records before this shipped. Reproduced rather than reasoned about: with
    // the repair before the merge that fixture stays SCHEDULED, and after it
    // reads FINISHED, from one held record and one incoming record.
    //
    // Wrapping the output also un-poisons the state, because `rememberMatches`
    // stores what this returns.
    //
    // `requireFixtures` refuses a 2xx carrying no fixtures before any of this
    // runs: an empty incoming list would otherwise wipe the memory, persist the
    // wipe and be cached as live. See its comment.
    const matches = withPlayedStatus(
      mergeByFreshness(freshestMatches, requireFixtures(raw), now),
      now,
    );
    rememberMatches(matches);
    const payload: MatchesPayload = {
      rounds: roundsOf(matches),
      currentRound: currentRound(matches, Date.now()),
      // The same chain as the seed branch, through the one function both call:
      // the suite exercises the seed and production this, which is exactly the
      // split that would hide a difference.
      matches: withCuratedData(matches),
      // Fixtures carry no website or handle; the committed club list does.
      clubs: withClubCorrections(withClubDetails(clubsFromMatches(raw), CLUBS)),
    };

    breaker.recordSuccess();
    const entry = cache.write("matches", payload, matchesCacheTtl(matches), Date.now());
    return envelope(entry.value, "football-data", entry.storedAt);
  } catch (cause) {
    breaker.recordFailure(Date.now());
    console.error("football-data (matches) falhou:", cause);
    return seedEnvelope(seedMatchesPayload(), Date.now());
  }
};

/** The absolute origin to build canonical and sitemap URLs from. Which headers
 *  are believed is `requestOrigin`'s rule; this only reads the request. */
const originFor = (req: express.Request): string =>
  requestOrigin(process.env.APP_URL, TRUST_PROXY, {
    protocol: req.protocol,
    host: req.get("host"),
    forwardedProto: req.get("x-forwarded-proto"),
    forwardedHost: req.get("x-forwarded-host"),
  });

/**
 * Crawl directives. Registered here, with the API routes, so they are matched
 * before the SPA fallback — served from the fallback they would be HTML.
 */
app.get("/robots.txt", (req, res) => {
  res.type("text/plain; charset=utf-8");
  res.set("Cache-Control", "public, max-age=3600");
  res.send(robotsTxt(originFor(req)));
});

/**
 * Every crawlable address, built from the payload the API already holds.
 *
 * This file is load-bearing rather than a nicety: the round picker is a
 * `<select>`, not a set of links, so every round but the current one — and with
 * it nearly every fixture page — has no inbound link anywhere on the site.
 *
 * Failure degrades to the four section URLs rather than a 500, on the same
 * reasoning as the API envelope.
 */
app.get("/sitemap.xml", async (req, res) => {
  let context: {
    clubs?: Club[];
    matches?: Match[];
    stadiums?: Stadium[];
    updatedAt?: string;
  } = {};

  try {
    const payload = await loadMatches();
    context = {
      clubs: payload.data.clubs,
      matches: payload.data.matches,
      stadiums: buildStadiums(payload.data.matches, payload.data.clubs, STADIUMS),
      updatedAt: payload.updatedAt,
    };
  } catch (cause) {
    console.error("sitemap: dados indisponíveis:", cause);
  }

  res.type("application/xml; charset=utf-8");
  res.set("Cache-Control", "public, max-age=3600");
  res.send(sitemapXml(originFor(req), sitemapEntries(context)));
});

/**
 * Render the SPA shell for one request: per-route metadata, structured data and
 * an honest status code.
 *
 * Shared by both halves of the fallback — the production static server and the
 * Vite dev middleware — rather than living only in the production branch. The
 * 404 rules and the JSON-LD are the parts most worth testing, and a dev server
 * that answered a cheerful 200 with a bare shell would put both beyond the
 * reach of the e2e suite.
 */
const renderShell = async (
  req: express.Request,
  res: express.Response,
  shell: string,
): Promise<void> => {
  const route = parseRoute(req.path);

  // Both come from the same cached payload the API serves — no extra upstream
  // request, and no call at all for the sections that name nothing.
  let context: MetaContext = {};
  if (namesSubject(route)) {
    try {
      const [matchesEnvelope, standingsEnvelope] = await Promise.all([
        loadMatches(),
        loadStandings(),
      ]);
      context = {
        clubs: matchesEnvelope.data.clubs,
        matches: matchesEnvelope.data.matches,
        standings: standingsEnvelope.data,
        // Derived from the same payload rather than fetched: no provider has a
        // stadium entity, so grouping the fixtures is what makes one.
        stadiums: buildStadiums(
          matchesEnvelope.data.matches,
          matchesEnvelope.data.clubs,
          STADIUMS,
        ),
      };
    } catch (cause) {
      // Metadata is a nicety; never fail the page over it. `pageStatus` reads
      // an absent list as "cannot prove this is missing" and answers 200, so a
      // provider outage degrades the metadata without 404-ing the catalogue.
      console.error("metadados: dados indisponíveis:", cause);
    }
  }

  const status = pageStatus(req.path, context);
  const origin = originFor(req);
  const meta = pageMeta(route, context, origin);

  res.status(status.status);
  res.set("Content-Type", "text/html; charset=utf-8");
  res.send(
    injectMeta(shell, meta, {
      canonicalUrl: canonicalUrl(origin, route, context) ?? undefined,
      noindex: !status.index,
      // A page that does not exist gets no structured data: describing a
      // SportsEvent on a 404 asserts the fixture is real.
      jsonLd: status.index
        ? jsonLdScript(structuredData(route, context, origin, meta.description, meta.image?.url))
        : undefined,
      // What this process is, so the page it serves can notice when it stops
      // being what a later process serves. `"dev"` under tsx, which is what the
      // client reads back and compares equal to.
      buildSha: BUILD_SHA,
    }),
  );
};

/* ------------------------------------------------------------------ *
 * Contas
 *
 * Phase 1 of `docs/accounts.md`. Everything below is inert unless the host
 * is configured for it — see `accountsEnabled`.
 * ------------------------------------------------------------------ */

/**
 * There is deliberately **no `SESSION_SECRET`**, and the plan's §3.9 expected
 * one.
 *
 * That section spends its length on the fact that a session secret has no safe
 * default: random-per-boot signs everybody out on every restart, and a
 * committed constant is a forged-session vulnerability in a public repo. Both
 * are true of a *signed* cookie. This does not have one. A session is 256 bits
 * of randomness stored as a SHA-256 digest in a table, so there is nothing to
 * sign, nothing to rotate, and no secret whose absence has to be handled.
 *
 * The same reasoning covers the sign-in transaction below: `state`, `nonce` and
 * the PKCE verifier only have to survive from our own response to our own next
 * request, and the `__Host-` prefix is what a browser enforces to keep any
 * other origin — including a sibling subdomain — from writing that cookie.
 */
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID ?? "").trim();
const GOOGLE_CLIENT_SECRET = (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();

/**
 * Where the database lives.
 *
 * Default is under the app directory rather than `/var/lib`, and that is a
 * property of the host rather than a preference: the systemd unit sets
 * `ProtectSystem=strict` with `ReadWritePaths=${DEPLOY_DIR}`, so anywhere else
 * is read-only to the process until `03_install_systemd_service.sh` is edited.
 * It is outside `dist/`, which both rsyncs delete and `express.static` serves.
 */
const ACCOUNTS_DB = process.env.ACCOUNTS_DB ?? path.join(process.cwd(), "data", "accounts.db");

/**
 * A local identity, for tests only.
 *
 * An OAuth round trip in the end-to-end suite would need a Google client and
 * network access, which would break the rule that a red build always means the
 * code broke. This is the `DISABLE_FOOTBALL_DATA` shape applied to sign-in.
 *
 * **It refuses to exist in production, and the check is at boot rather than per
 * request** — a misconfigured host dies loudly on start instead of serving an
 * open door that looks exactly like a working site.
 */
const ACCOUNTS_DEV_LOGIN = process.env.ACCOUNTS_DEV_LOGIN === "true";
if (ACCOUNTS_DEV_LOGIN && IS_PRODUCTION) {
  console.error(
    "[accounts] ACCOUNTS_DEV_LOGIN is set in production. That endpoint mints a session " +
      "for anybody who asks. Refusing to start.",
  );
  process.exit(1);
}

const GOOGLE_CONFIGURED = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);

/**
 * Opened once, at boot, and `null` when it cannot be.
 *
 * Null is a supported state: a fresh clone with an empty `.env` gets the app it
 * has always had, minus a feature it never mentions. Nothing here half-renders
 * — the control does not appear, and the routes 404.
 */
const accountStore =
  GOOGLE_CONFIGURED || ACCOUNTS_DEV_LOGIN ? openStore(ACCOUNTS_DB) : null;

const accountsEnabled = (): boolean => accountStore !== null;

/**
 * `Secure`, always — never from the request, and not from configuration either.
 *
 * Two separate reasons, and the second one is the one that bites.
 *
 * Behind nginx `req.protocol` is `"http"`, because Express's `trust proxy` is
 * off here on purpose (`TRUST_PROXY` is this app's own flag and feeds only the
 * canonical origin). A cookie that believed the request would ship without
 * `Secure` in production, which is a session that leaks over any plaintext hop.
 *
 * And a **`__Host-` cookie without `Secure` is refused by the browser
 * outright** — the prefix is a rule the browser enforces, not a naming
 * convention. Deriving this from `APP_URL` therefore made sign-in *silently do
 * nothing* on a fresh clone with no `.env`: the server set the cookie, the
 * browser dropped it, `/api/account/me` answered null, and nothing anywhere
 * reported an error. Found by trying it.
 *
 * Unconditional is safe for local development because `localhost` and
 * `127.0.0.1` are secure contexts, so a `Secure` cookie is accepted there over
 * plain http. (`curl` declines to *send* one over http, which is a property of
 * curl rather than of the browser — verify this path with Playwright.)
 */
const cookieOptions = { secure: true };

/** Every account response is personal. There is an nginx in front of this app,
 *  and that file is rewritten by certbot and by `04_setup_nginx.sh`, so "there
 *  is no shared cache in front" is a fact about a file nobody owns. */
const noStore = (res: express.Response): void => {
  res.set("Cache-Control", "private, no-store");
  res.set("Vary", "Cookie");
};

/** Reject a state-changing request that did not come from our own pages. The
 *  rule and its reasons are `isSameOriginRequest`'s; this only reads the request. */
const sameOrigin = (req: express.Request): boolean =>
  isSameOriginRequest(req.get("origin"), originFor(req));

const SIGN_IN_POLICY: BucketPolicy = { capacity: 10, refillMs: 60_000 };
const signInBuckets = new Map<string, Bucket>();

/** Keyed on `clientKey` — the address our own proxy appended, never the first
 *  entry of the header, which the client writes. In memory because there is one
 *  process; it resets on deploy, which is acceptable and is written down here
 *  rather than remembered. */
const rateLimited = (req: express.Request, now: number): boolean => {
  const key = clientKey(req.get("x-forwarded-for"), req.ip);
  const decision = spend(signInBuckets.get(key) ?? freshBucket(SIGN_IN_POLICY, now), SIGN_IN_POLICY, now);
  signInBuckets.set(key, decision.bucket);
  if (signInBuckets.size > 1000) evictFull(signInBuckets, SIGN_IN_POLICY, now);
  return !decision.allowed;
};

const TRANSACTION_COOKIE = "__Host-pb_auth";
const TRANSACTION_TTL_MS = 10 * 60 * 1000;

/**
 * The session behind a request, or null.
 *
 * Renews on the way past when the session is more than halfway through its
 * life, which mints a **new** token rather than extending the old one: a
 * renewed session should not keep a value that has been in flight for a month.
 */
const currentAccount = (req: express.Request, res: express.Response): Account | null => {
  if (!accountStore) return null;

  const token = readCookie(req.get("cookie"), SESSION_COOKIE);
  if (!token) return null;

  const session = accountStore.findSession(hashToken(token));
  if (!session) return null;

  const now = Date.now();
  if (sessionState(session, now) === "expired") {
    accountStore.endSession(session.tokenHash);
    res.append("Set-Cookie", clearCookie(SESSION_COOKIE, cookieOptions));
    return null;
  }

  if (shouldRenew(session, now)) {
    const next = mintToken(randomBytes);
    accountStore.replaceSession(session.tokenHash, sessionRecord(next, session.accountId, now));
    res.append(
      "Set-Cookie",
      serialiseCookie(SESSION_COOKIE, next, { ...cookieOptions, maxAgeMs: SESSION_TTL_MS }),
    );
  }

  return accountStore.findAccount(session.accountId);
};

/** Start a session for an account, rotating any token the request arrived with.
 *  Never adopt a session identifier from outside. */
const beginSession = (res: express.Response, accountId: string, now: number): void => {
  if (!accountStore) return;
  const token = mintToken(randomBytes);
  accountStore.startSession(sessionRecord(token, accountId, now));
  res.append(
    "Set-Cookie",
    serialiseCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAgeMs: SESSION_TTL_MS }),
  );
};

/**
 * The reader's preferences, narrowed the way the client narrows them.
 *
 * The stored value goes through `parsePreferences`, the same function that
 * tolerates junk in `localStorage`, so a row written by a build that knew a key
 * this one does not is dropped rather than served. Storing the whole object
 * under one key keeps the two sides speaking the same shape.
 */
const preferencesOf = (accountId: string) => {
  if (!accountStore) return NO_PREFERENCES;
  return parsePreferences(accountStore.readPreferences(accountId).preferences);
};

/**
 * Absent feature, not broken feature. Answers the 404 when accounts are not
 * configured and reports whether it did, so a route reads
 * `if (refusedWithoutAccounts(res)) return;`.
 */
const refusedWithoutAccounts = (res: express.Response): boolean => {
  if (accountsEnabled()) return false;
  noStore(res);
  res.status(404).json({ error: "Contas não estão disponíveis nesta instalação." });
  return true;
};

/**
 * Sweep expired sessions hourly, and once at boot.
 *
 * `pruneSessions` existed through Phase 1 with nothing calling it. An expired
 * row authenticates nobody, so this is not a security fix — it is §5: a row
 * saying when a person was last here, kept for no stated purpose, is personal
 * data retained without a reason. `unref` so the timer never holds the process
 * open, which is what would make a container refuse to stop.
 */
if (accountStore) {
  const sweep = () => {
    const removed = accountStore.pruneSessions(Date.now());
    if (removed > 0) console.log(`[accounts] pruned ${removed} expired session(s)`);
  };
  sweep();
  setInterval(sweep, 60 * 60 * 1000).unref();
}

app.get("/api/auth/google", (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);

  if (!GOOGLE_CONFIGURED) {
    res.status(404).json({ error: "Entrar com o Google não está disponível." });
    return;
  }
  if (rateLimited(req, Date.now())) {
    res.status(429).json({ error: "Muitas tentativas. Tente de novo em instantes." });
    return;
  }

  const transaction: SignInTransaction = {
    state: mintToken(randomBytes),
    nonce: mintToken(randomBytes),
    verifier: newVerifier(randomBytes),
  };

  res.append(
    "Set-Cookie",
    serialiseCookie(TRANSACTION_COOKIE, encodeSignInTransaction(transaction), {
      ...cookieOptions,
      maxAgeMs: TRANSACTION_TTL_MS,
    }),
  );

  res.redirect(
    authorizeUrl({
      clientId: GOOGLE_CLIENT_ID,
      redirectUri: `${originFor(req)}/api/auth/callback`,
      state: transaction.state,
      nonce: transaction.nonce,
      codeChallenge: challengeFor(transaction.verifier),
    }),
  );
});

/**
 * Where Google sends the reader back.
 *
 * Every exit from here is a **redirect**, never a JSON body: this is a
 * top-level navigation in a browser, and the reader must end up on a page. The
 * failure exits carry a short reason in the query, which `SignInView` turns
 * into one pt-BR sentence — deliberately vaguer than the reason logged here,
 * because "audience mismatch" tells a reader nothing and an attacker probing
 * the callback a great deal.
 */
app.get("/api/auth/callback", async (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);

  const fail = (reason: string, detail?: string) => {
    console.warn(`[accounts] sign-in refused: ${detail ?? reason}`);
    res.redirect(`/entrar?erro=${encodeURIComponent(reason)}`);
  };

  // The refusals and their order are `readCallback`'s, including which exits
  // spend the transaction cookie: a state that has been presented once must
  // never be presentable again.
  const callback = readCallback(req.query, readCookie(req.get("cookie"), TRANSACTION_COOKIE));
  if (callback.clearsTransaction) {
    res.append("Set-Cookie", clearCookie(TRANSACTION_COOKIE, cookieOptions));
  }
  if (!callback.ok) return fail(callback.reason, callback.detail);
  const { code, transaction } = callback;

  let idToken: string;
  try {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: `${originFor(req)}/api/auth/callback`,
        grant_type: "authorization_code",
        code_verifier: transaction.verifier,
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!response.ok) return fail("provider", `token endpoint ${response.status}`);
    const payload = (await response.json()) as { id_token?: unknown };
    if (typeof payload.id_token !== "string") return fail("provider", "no id_token");
    idToken = payload.id_token;
  } catch (error) {
    return fail("provider", `token exchange failed: ${(error as Error).message}`);
  }

  const now = Date.now();
  const verdict = verifyClaims(decodeIdTokenClaims(idToken), {
    clientId: GOOGLE_CLIENT_ID,
    nonce: transaction.nonce,
    now,
  });
  if (!verdict.ok) return fail("provider", `claims: ${verdict.reason}`);

  const account = accountStore!.upsertAccount({
    id: newAccountId(() => randomUUID().replace(/-/g, "")),
    provider: "google",
    subject: verdict.subject,
    displayName: normaliseDisplayName(verdict.name),
    now,
  });

  beginSession(res, account.id, now);
  // Log the account id, which is opaque by construction, and never the
  // subject, the name, or anything that identifies a person.
  console.log(`[accounts] signed in ${account.id}`);
  res.redirect("/conta");
});

/**
 * A session with no third party, for tests.
 *
 * Registered only when `ACCOUNTS_DEV_LOGIN` is set, which cannot happen in
 * production — the process refuses to start above. Registering it conditionally
 * rather than guarding inside the handler means that in production the route
 * does not exist at all, which is a stronger statement than a route that exists
 * and declines.
 */
if (ACCOUNTS_DEV_LOGIN) {
  app.post("/api/auth/dev-login", express.json(), (req, res) => {
    if (refusedWithoutAccounts(res)) return;
    noStore(res);
    if (!sameOrigin(req)) {
      res.status(403).json({ error: "Origem inválida." });
      return;
    }

    const body = (req.body ?? {}) as { subject?: unknown; name?: unknown };
    const subject = typeof body.subject === "string" && body.subject ? body.subject : "dev";
    const now = Date.now();

    const account = accountStore!.upsertAccount({
      id: newAccountId(() => randomUUID().replace(/-/g, "")),
      provider: "dev",
      subject,
      displayName: normaliseDisplayName(typeof body.name === "string" ? body.name : "Torcedor"),
      now,
    });

    beginSession(res, account.id, now);
    res.json(publicAccount(account, preferencesOf(account.id)));
  });
}

/**
 * Who is asking, or `null`.
 *
 * **Null rather than 401**, and that is not laziness: this is called on every
 * page load by a client that mostly has no session, and a 401 would put a red
 * line in the console of a perfectly healthy page for every signed-out reader —
 * which is most of them, permanently, by design.
 */
app.get("/api/account/me", (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);
  const account = currentAccount(req, res);
  res.json(account ? publicAccount(account, preferencesOf(account.id)) : null);
});

app.post("/api/auth/logout", (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Origem inválida." });
    return;
  }

  const token = readCookie(req.get("cookie"), SESSION_COOKIE);
  const all = req.query.todos === "true";

  if (token && accountStore) {
    const session = accountStore.findSession(hashToken(token));
    if (session) {
      if (all) accountStore.endAllSessions(session.accountId);
      else accountStore.endSession(session.tokenHash);
    }
  }

  res.append("Set-Cookie", clearCookie(SESSION_COOKIE, cookieOptions));
  res.status(204).end();
});

/**
 * Replace the reader's preference set.
 *
 * A whole-object PUT rather than a patch per key. That was cheap to say while
 * there was one key and is the load-bearing choice now that there are two: the
 * client always holds the complete set, so a patch would be a merge rule living
 * here that has to agree with `planSync` living there — a second place for the
 * two to disagree, over a body that saves a dozen bytes.
 *
 * What it costs is that a client sending a *partial* body silently clears
 * whatever it left out. That is the rule, not a bug — replace means replace —
 * and it is why `usePreferences` uploads `preferences` rather than the key it
 * just changed.
 */
app.put("/api/account/preferences", express.json({ limit: "4kb" }), (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Origem inválida." });
    return;
  }

  const account = currentAccount(req, res);
  if (!account) {
    res.status(401).json({ error: "Você não está conectado." });
    return;
  }

  // Narrowed through the same parser the client uses, so a body this build does
  // not understand becomes "follows nobody" rather than a stored surprise.
  const preferences = parsePreferences(JSON.stringify(req.body ?? {}));
  accountStore!.writePreference(
    account.id,
    "preferences",
    // `hasPreferences` rather than a check on one field: the row is deleted
    // only when there is nothing left to remember, so clearing a club does not
    // take a landing choice with it.
    hasPreferences(preferences) ? serialisePreferences(preferences) : null,
    Date.now(),
  );

  res.json(publicAccount(account, preferences));
});

/** The LGPD erasure right: a delete, in one transaction, cascading to every
 *  session. Not a flag, and not a support ticket. */
app.delete("/api/account", (req, res) => {
  if (refusedWithoutAccounts(res)) return;
  noStore(res);
  if (!sameOrigin(req)) {
    res.status(403).json({ error: "Origem inválida." });
    return;
  }

  const account = currentAccount(req, res);
  if (!account) {
    res.status(401).json({ error: "Você não está conectado." });
    return;
  }

  accountStore!.deleteAccount(account.id);
  res.append("Set-Cookie", clearCookie(SESSION_COOKIE, cookieOptions));
  console.log(`[accounts] deleted ${account.id}`);
  res.status(204).end();
});

/**
 * Register the SPA fallback, and the guard that has to come before it.
 *
 * `app.get("/{*splat}")` matches through a wildcard **parameter**, and Express
 * percent-decodes parameters while matching — so `/clube/%` throws `URIError`
 * inside the router and Express answers its own 400 error page before any
 * handler runs. Express 5 did not change that: `decodeParam` in
 * path-to-regexp v8 still throws, verified by removing this guard and watching
 * `/clube/%` answer 400 from Express rather than 404 from the app. A crawler will send one of those eventually. The guard decodes
 * first and, when it cannot, hands the request to the same renderer as any
 * other address that names nothing: the app, and a 404.
 */
const registerSpaFallback = (shellFor: (req: express.Request) => Promise<string>): void => {
  const serve: express.RequestHandler = async (req, res, next) => {
    try {
      await renderShell(req, res, await shellFor(req));
    } catch (cause) {
      next(cause);
    }
  };

  app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();

    return decodable(req.path) ? next() : serve(req, res, next);
  });

  // Express 5 (path-to-regexp v8) rejects a bare `"*"` at REGISTRATION time —
  // `Missing parameter name at index 1` — so the server would not boot at all.
  // `/{*splat}` is the same catch-all: verified against express 5.2.1 to match
  // `/`, any depth of deep link, and HEAD, while still 404-ing a POST and
  // leaving the `/api/*` routes registered above it untouched.
  app.get("/{*splat}", serve);
};

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    // What is actually running. `version` stayed at 0.1.0 for every deploy ever
    // made and answered nothing; the commit does.
    sha: BUILD_SHA,
    builtAt: BUILD_TIME,
    uptime: process.uptime(),
    // The Node the host is ACTUALLY running, which nothing else could answer.
    // `tsc --noEmit` is the only lint gate and it checks against @types/node,
    // so the host's major is what decides whether the gate checked the code
    // that shipped — and until this line, no file in the repo pinned it and no
    // endpoint reported it. The .nvmrc/engines/@types/node trio says what it
    // is SUPPOSED to be; this says what it is.
    node: process.versions.node,
    provider: providerEnabled() ? "football-data" : "seed",
  });
});

app.get("/api/clubs", async (_req, res) => {
  const matches = await loadMatches();
  res.json(envelope(matches.data.clubs, matches.source, Date.parse(matches.updatedAt)));
});

/**
 * The artilharia.
 *
 * `withScorerNames` is applied inside **both** branches rather than once around
 * the pair, so the corrected name is what the cache holds and the live and
 * offline answers cannot come to differ: the suite runs the seed branch and
 * production runs the other, which is exactly the split that hides a bug here.
 */
const loadScorers = (): Promise<ApiEnvelope<Scorer[]>> =>
  loadCached<Scorer[]>(
    "scorers",
    SCORERS_CACHE_TTL_MS,
    async () =>
      withScorerNames(
        mapScorers(await fetchSeason<ScorersResponse>(scorersUrl())),
        PLAYER_OVERRIDES,
      ),
    () => withScorerNames(SEED_SCORERS, PLAYER_OVERRIDES),
  );

app.get("/api/scorers", async (_req, res) => {
  const payload = await loadScorers();
  res.set("Cache-Control", "public, max-age=300");
  res.json(payload);
});

/**
 * Every club's elenco, from the one team-list request that carries all twenty.
 *
 * The clubs arriving on each squad are enriched the same way standings rows
 * are, and for the same reason: the team payload has no website, handle, hymn
 * or article, and the committed list does.
 */
const loadSquads = (): Promise<ApiEnvelope<Squad[]>> =>
  loadCached<Squad[]>(
    "squads",
    SQUADS_CACHE_TTL_MS,
    async () => {
      const squads = mapSquads(await fetchSeason<TeamsResponse>(teamsUrl()));
      const enriched = withClubCorrections(
        withClubDetails(
          squads.map((squad) => squad.club),
          CLUBS,
        ),
      );
      return withSquadOverrides(
        sortSquads(squads.map((squad, index) => ({ ...squad, club: enriched[index] }))),
        PLAYER_OVERRIDES,
      );
    },
    // The seed branch reads `SEED_SQUADS`, which carries its own frozen club
    // objects and never passes through `CLUBS` — so the correction has to be
    // applied here too. Found by `tests/e2e/coaches.spec.ts` rather than by
    // reading: `/api/clubs` was already right, and `/api/coaches` and
    // `/api/squads` served the wrong técnico from this one line.
    () =>
      withSquadOverrides(
        sortSquads(SEED_SQUADS).map((squad) => ({
          ...squad,
          club: withClubCorrections([squad.club])[0] ?? squad.club,
        })),
        PLAYER_OVERRIDES,
      ),
  );

app.get("/api/squads", async (_req, res) => {
  const payload = await loadSquads();
  // An elenco is the most static thing the app serves; see SQUADS_CACHE_TTL_MS.
  res.set("Cache-Control", "public, max-age=3600");
  res.json(payload);
});

/**
 * Every club's head coach, keyed by club code.
 *
 * **A projection of the squads payload, not a second fetch.** The coach and the
 * elenco arrive on the same team objects, so this reads `loadSquads()` and
 * therefore shares its cache entry in both directions: opening a club page
 * warms the Jogadores page and vice versa, and the endpoint costs **nothing**
 * beyond the one team-list request the app already makes.
 *
 * It exists at all because the club page is not built from that payload. A
 * fixture names two clubs and no coach, and neither does a standings row, so
 * without this route the club page could only show whatever coach the last
 * `sync-seed-data` froze into `clubs.ts` — which for a Série A club is a claim
 * that expires quickly. Twenty names is a payload small enough that fetching it
 * separately is cheaper than putting the elenco behind the club page.
 *
 * A club upstream lists no coach for is **absent from the map** rather than
 * present with an empty name; see `coachesOf`.
 */
const loadCoaches = async (): Promise<ApiEnvelope<Record<ClubCode, string>>> => {
  const squads = await loadSquads();
  return { ...squads, data: coachesOf(squads.data.map((squad) => squad.club)) };
};

app.get("/api/coaches", async (_req, res) => {
  const payload = await loadCoaches();
  // Same cache as the elenco it is projected from, for the same reason: a coach
  // changes between matches at worst, never between requests.
  res.set("Cache-Control", "public, max-age=3600");
  res.json(payload);
});

/**
 * The player card's lookups: their own breaker, cache and budget, with the shared
 * breaker only as something to read. `/api/players/:id` must never go back
 * through `loadCached` — its id comes from a URL anybody can type, and three ids
 * nobody issued used to open the breaker every data route sits behind. See
 * `enrichment-core.ts`.
 */
const playerLookups = createEnrichmentLoader<Player>({
  ttlMs: PLAYER_CACHE_TTL_MS,
  budget: ENRICHMENT_BUDGET,
  upstreamDown: (now) => breaker.isOpen(now),
  isAbsent: isNoSuchResource,
  onFailure: (key, cause) => console.error(`football-data (${key}) falhou:`, cause),
});

/**
 * Enrichment for the player card: shirt number, position, nationality, birth
 * date. There is no seed for this — the card is built from data already on the
 * page and this only fills gaps — so the offline answer is an honest null
 * rather than invented detail.
 */
app.get("/api/players/:id", async (req, res) => {
  const id = req.params.id;
  if (!isPersonId(id)) {
    res.status(400).json({ error: "O identificador do jogador deve ser numérico." });
    return;
  }

  const answer = providerEnabled()
    ? await playerLookups.load(
        `player:${id}`,
        async () => {
          const person = mapPerson(await fetchFromProvider<PersonResponse>(personUrl(id)));
          // The name here renders nowhere — `mergePlayer` deliberately keeps the
          // card's existing one, so that correction already arrived with the squad
          // row or the scorer. The **nationality** does render, though: `mergePlayer`
          // takes `extra.nationality` in preference, so without this the card would
          // undo a correction the elenco had already applied, a second after opening.
          return person && withPlayerOverrides(person, PLAYER_OVERRIDES);
        },
        Date.now(),
      )
    : ({ kind: "unavailable" } as const);

  // What a browser may keep is `enrichmentCacheControl`'s rule: an answer for as
  // long as the server keeps it, and a non-answer — offline, over budget, or
  // upstream down — not at all, so the next time this card opens, it asks.
  res.set("Cache-Control", enrichmentCacheControl(answer, PLAYER_CACHE_TTL_MS));

  if (answer.kind === "answered") {
    res.json(envelope(answer.value, "football-data", answer.storedAt));
    return;
  }

  res.json(seedEnvelope(null, Date.now()));
});

/**
 * **Clima no estádio.**
 *
 * Keyed by stadium **slug**, and the coordinate is resolved here from
 * `STADIUMS` rather than accepted from the caller. The sibling app this was
 * modelled on takes `?lat&lng`, which is simpler and turns the deploy into an
 * open weather proxy for any point on earth — a cost somebody else pays, on our
 * bandwidth. A slug can only ever name one of nineteen grounds.
 *
 * The **envelope is the app's**, but the cache is not `loadCached`: that one is
 * wired to football-data's breaker and its `source`, and reusing it would put a
 * weather timeout on the provider's failure count. Fifteen minutes because
 * conditions do not move faster than that and a match page is read by many
 * people at once — twenty readers cost one upstream request.
 *
 * A ground with no coordinate, or a payload that will not parse, answers `null`
 * data rather than an error: the page then omits the card, which is what an
 * absent stadium fact already does for `opened`.
 */
app.get("/api/stadium-weather/:slug", async (req, res) => {
  const slug = slugify(req.params.slug);
  const facts = STADIUMS[slug];
  if (!facts) {
    res.status(404).json({ error: "Estádio não encontrado." });
    return;
  }

  const now = Date.now();
  const point = facts.coordinates;
  const key = `weather:${slug}`;
  const step = fillStep<WeatherSnapshot | null>({
    enabled: Boolean(point) && !WEATHER_DISABLED,
    read: () => cache.read<WeatherSnapshot | null>(key, now),
    // No breaker: one upstream's outage must not open the other's, and a
    // fifteen-minute cache already caps what a hard-down Open-Meteo costs.
    breakerOpen: () => false,
  });

  if (step.kind === "cached") {
    res.set("Cache-Control", "public, max-age=300");
    res.json(envelope(step.entry.value, "open-meteo", step.entry.storedAt));
    return;
  }
  // `!point` is already `local`; it is restated so the compiler knows the fetch
  // below has a coordinate to ask about.
  if (step.kind === "local" || !point) {
    res.json(envelope<WeatherSnapshot | null>(null, "fallback", now));
    return;
  }

  try {
    const response = await fetch(buildWeatherUrl(point), {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Open-Meteo respondeu ${response.status}`);
    const snapshot = parseWeather(await response.json(), new Date(now).toISOString());
    // (key, value, ttlMs, now) — not (…, now, ttlMs). Swapping the last two
    // still expires the entry at the right instant, because `expiresAt` is
    // their sum, so the only symptom is `storedAt` and it read
    // `1970-01-01T00:15:00Z` in `updatedAt` on every cache hit.
    cache.write(key, snapshot, WEATHER_CACHE_TTL_MS, now);
    res.set("Cache-Control", "public, max-age=300");
    res.json(envelope(snapshot, "open-meteo", now));
  } catch {
    // No breaker to tell — see `breakerOpen` above.
    res.json(envelope<WeatherSnapshot | null>(null, "fallback", now));
  }
});

/**
 * The traffic snapshots `shell_scripts/12_traffic_report.sh` writes on the host,
 * parsed into what `/trafego` draws.
 *
 * **The directory is the source of truth and nothing is committed.** The
 * sibling this was ported from commits its snapshots, because its host carries
 * a git checkout; this host carries a deploy directory, so the app reads the
 * files the timer wrote beside it. That removes a whole class of staleness —
 * there is no copy in git to drift from the host — and it is why the default
 * path is relative to `process.cwd()`, which under systemd is `DEPLOY_DIR`.
 *
 * `TRAFFIC_REPORTS_DIR` overrides it, and must work unset like every other
 * variable here: an unconfigured host, and every dev checkout, simply has no
 * such directory and gets the `fallback` envelope. That is the ordinary state,
 * not an error, which is why the read is wrapped rather than allowed to throw.
 *
 * Cached for 5 minutes because the timer writes once an hour, so a shorter TTL
 * would re-read a directory of files to produce the same bytes. The cache is
 * what bounds the cost of a directory that grows: every summary is read on a
 * miss, and `13_install_traffic_timer.sh` prunes to a month for the same
 * reason.
 */
const TRAFFIC_REPORTS_DIR = process.env.TRAFFIC_REPORTS_DIR
  ? path.resolve(process.env.TRAFFIC_REPORTS_DIR)
  : path.join(process.cwd(), "traffic-reports");
const TRAFFIC_CACHE_TTL_MS = 5 * 60 * 1000;

/** The snapshots `selectSnapshotFiles` chooses — the newest month, oldest first —
 *  read off the directory. Which files is the core module's rule; this lists and
 *  reads. A directory nobody pruned cannot make one request read ten thousand
 *  files: the timeline loses its oldest points rather than the page losing
 *  everything. */
const readTrafficReports = (): { file: string; text: string }[] => {
  try {
    return selectSnapshotFiles(readdirSync(TRAFFIC_REPORTS_DIR)).map((file) => ({
      file,
      text: readFileSync(path.join(TRAFFIC_REPORTS_DIR, file), "utf8"),
    }));
  } catch {
    // No directory, no permission, nothing written yet. All three are a page
    // that says so, never a 500 — the rule every route here follows.
    return [];
  }
};

app.get("/api/traffic-dashboard", (_req, res) => {
  const now = Date.now();
  const key = "traffic:dashboard";
  const hit = cache.read<ApiEnvelope<TrafficDashboard>>(key, now);
  if (hit) {
    res.set("Cache-Control", "public, max-age=300");
    res.json(hit.value);
    return;
  }

  const payload = buildTrafficDashboard(readTrafficReports(), new Date(now).toISOString());
  cache.write(key, payload, TRAFFIC_CACHE_TTL_MS, now);
  res.set("Cache-Control", "public, max-age=300");
  res.json(payload);
});

app.get("/api/standings", async (_req, res) => {
  const payload = await loadStandings();
  res.set("Cache-Control", "public, max-age=60");
  res.json(payload);
});

/**
 * The last projection served, and the state of the results it was computed from.
 *
 * `projectSeason` is seeded, so an unchanged key is an unchanged answer, and it
 * costs about 330ms of event loop for 10,000 iterations over a full season —
 * spent here, once per change in the results, rather than on every reader's
 * phone on every load. One entry, because only the current state is ever asked
 * for; nothing expires it but the key, and a key that holds for a week is a week
 * with no result to re-read.
 */
let projectionMemo: { key: string; payload: ProjectionPayload } | null = null;

/**
 * **Projeção** — title, G4 and Z4 odds, simulated from `/api/matches`.
 *
 * It carries that payload's envelope unchanged, because it is a derivation of it
 * rather than a second source: a projection built from the seed is `placeholder`
 * or `fallback` for exactly the reason the fixtures are.
 */
app.get("/api/projection", async (_req, res) => {
  const source = await loadMatches();
  const { clubs, matches } = source.data;
  const key = projectionKey(
    clubs.map((club) => club.code),
    matches,
  );
  if (projectionMemo?.key !== key) {
    const played = matches.filter(countsTowardStandings).length;
    projectionMemo = { key, payload: toProjectionPayload(projectSeason(clubs, matches), played) };
  }
  res.set("Cache-Control", "public, max-age=60");
  res.json({ ...source, data: projectionMemo.payload });
});

app.get("/api/matches", async (req, res) => {
  const requested = req.query.round;
  const payload = await loadMatches();

  if (requested === undefined) {
    res.set("Cache-Control", "public, max-age=30");
    res.json(payload);
    return;
  }

  const round = parseRoundParam(requested);
  if (round === null) {
    res.status(400).json({ error: "O parâmetro 'round' deve ser um inteiro positivo." });
    return;
  }

  res.set("Cache-Control", "public, max-age=30");
  res.json({
    ...payload,
    data: {
      ...payload.data,
      currentRound: round,
      matches: matchesForRound(payload.data.matches, round),
    },
  });
});

const isPortAvailable = (port: number, host: string) =>
  new Promise<boolean>((resolve, reject) => {
    const probe = createNetServer();

    probe.once("error", (error: NodeJS.ErrnoException) => {
      probe.close();
      if (error.code === "EADDRINUSE") {
        resolve(false);
        return;
      }
      reject(error);
    });

    probe.once("listening", () => {
      probe.close((closeError) => (closeError ? reject(closeError) : resolve(true)));
    });

    probe.listen(port, host);
  });

/** Walk to the next free port so a stale dev server doesn't block a restart. */
const resolveAppPort = async () => {
  let candidate = DEFAULT_PORT;

  while (!(await isPortAvailable(candidate, HOST))) {
    if (STRICT_PORT) {
      throw new Error(`Port ${candidate} is already in use.`);
    }
    candidate += 1;
  }

  return candidate;
};

/**
 * One process serves both halves: Vite runs as middleware in development, and
 * the built bundle is served statically in production.
 */
async function startServer() {
  const port = await resolveAppPort();
  const httpServer = createHttpServer(app);

  /**
   * How long an idle keep-alive connection is allowed to live.
   *
   * **Node's default is 5 seconds, and that is shorter than any pooling client
   * waits between two requests** — which makes the close instant a race rather
   * than a tidy-up. A client that holds a pooled connection and writes to it at
   * the moment the server has decided to close gets a TCP reset, and the
   * request never happens: `socket hang up` on one side of the millisecond,
   * `read ECONNRESET` on the other. It is not a defect of any one client —
   * Node's own `http.Agent` loses the same race.
   *
   * Measured rather than reasoned about. With the default the server closes an
   * idle connection at **~6.01s** (the 5s timeout plus Node's timer slack), and
   * a client reusing one at exactly that gap fails while every other gap is
   * clean:
   *
   *     gap    5800  6000  6200  7000  9000  15000  ms
   *     errors  0/8   2/8   0/8   0/8   0/8    0/8
   *
   * Shorter and the connection is still open; longer and the client has seen
   * the FIN while idle and discarded it. Only the ±100ms coincidence fails.
   * The same probe against a server with this value set is 0 errors in 32,
   * against 4 in 32 with the default, arms interleaved so one machine's load
   * could not favour either.
   *
   * This is what the end-to-end suite has been hitting for months: a
   * transport-level failure of a `page.request` call, never an assertion,
   * attributed in turn to the accounts area, to `goals.spec.ts`, to
   * `seo.spec.ts` and to `match-page.spec.ts` — because the route is
   * irrelevant. It is whichever request happens to reuse a connection at the
   * wrong millisecond.
   *
   * **65 seconds because nginx's own upstream `keepalive_timeout` defaults to
   * 60**, and the rule for an origin behind a proxy is that it must outlive the
   * proxy's idle timeout — otherwise the proxy is the client losing this race,
   * and it surfaces as an intermittent 502. Today `04_setup_nginx.sh` declares
   * no `upstream ... keepalive` block, so nginx opens a fresh connection per
   * request and production cannot hit this at all; the value is what makes
   * enabling upstream keep-alive later a performance change rather than an
   * incident. `headersTimeout` has to stay above it, or the invariant that a
   * request may finish arriving after an idle wait stops holding.
   */
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 70_000;

  if (IS_PRODUCTION) {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { index: false }));

    const indexHtml = readFileSync(path.join(distPath, "index.html"), "utf8");

    // Per-route metadata, injected server-side. A link preview never runs
    // JavaScript, so the client-side title alone would leave every shared URL
    // unfurling as the generic site name.
    registerSpaFallback(async () => indexHtml);
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === "true" ? false : { server: httpServer },
      },
      // "custom", not "spa": Vite's SPA fallback would serve index.html itself
      // for every unmatched path, with a 200 and an untouched head — taking the
      // handler below out of the loop and hiding the metadata, the JSON-LD and
      // the 404 rules from the whole e2e suite. Assets still resolve, because
      // `vite.middlewares` runs first and only unmatched paths fall through.
      appType: "custom",
    });
    app.use(vite.middlewares);

    const shellPath = path.join(process.cwd(), "index.html");

    registerSpaFallback(async (req) => {
      try {
        // Read per request rather than once: the shell is an editable source
        // file in development, and HMR does not reach a string captured at boot.
        // Vite percent-decodes this URL to resolve which HTML file is being
        // asked for, so a path that could not be decoded in the first place has
        // to arrive as the shell's own address. It is the same document either
        // way — only the lookup differs — and without this the guard above
        // turns a 400 from the router into a 500 from here.
        const url = decodable(req.originalUrl) ? req.originalUrl : "/";
        return await vite.transformIndexHtml(url, readFileSync(shellPath, "utf8"));
      } catch (cause) {
        vite.ssrFixStacktrace(cause as Error);
        throw cause;
      }
    });
  }

  httpServer.listen(port, HOST, () => {
    if (port !== DEFAULT_PORT) {
      console.warn(`Port ${DEFAULT_PORT} was busy, using ${port} instead.`);
    }
    console.log(
      `Portal Brasileirão running on port ${port} ` +
        `(fonte: ${providerEnabled() ? "football-data.org" : "dados congelados"})`,
    );
  });
}

void startServer();
