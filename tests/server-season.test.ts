import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import { seasonOf } from "@/football-data-core";
import { SEED_MATCHES } from "@/src/data/matches";

const SEASON = seasonOf(SEED_MATCHES) ?? "";

/**
 * The real server against a provider whose default season has moved on.
 *
 * It runs `server.ts` rather than testing `forSeason` alone, because what broke
 * production was a caller that named no season, and no pure function can see
 * its caller. A new competition route that forgets the season fails here only
 * if it is added below.
 */
const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });

let base = "";
let log = "";
let server: ReturnType<typeof spawn>;

before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ["--import", "tsx", "--import", "./tests/fixtures/provider-stub.mjs", "server.ts"],
    {
      env: {
        ...process.env,
        NODE_ENV: "development",
        DISABLE_HMR: "true",
        PORT: String(port),
        STRICT_PORT: "true",
        FOOTBALL_DATA_TOKEN: "stub",
        DISABLE_FOOTBALL_DATA: "",
        STUB_SEASON: SEASON,
        MATCH_STATE_FILE: path.join(mkdtempSync(path.join(tmpdir(), "season-")), "state.json"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  for (const stream of [server.stdout, server.stderr]) {
    stream?.on("data", (chunk) => (log += chunk));
  }
  for (let attempt = 0; attempt < 150; attempt += 1) {
    if (server.exitCode !== null) break;
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`the server did not start:\n${log}`);
});

after(() => {
  server?.kill();
});

const live = async (route: string) => {
  const payload = await fetch(`${base}/api/${route}`).then((r) => r.json());
  // The seed would also show a full season, so the source is part of the claim.
  assert.equal(payload.source, "football-data", `${route} fell back:\n${log}`);
  return payload.data;
};

test("all four competition feeds ask for the seed's season", async () => {
  assert.equal((await live("standings"))[0].points, 82);
  assert.equal((await live("matches")).matches.length, 1);
  assert.equal((await live("scorers")).length, 1);
  assert.equal((await live("squads"))[0].players.length, 1);

  const asked = [...log.matchAll(/PROVIDER (\S+)/g)].map((match) => new URL(match[1]));
  assert.deepEqual(
    [...new Set(asked.map((url) => url.pathname.split("/").pop()))].sort(),
    ["matches", "scorers", "standings", "teams"],
  );
  assert.deepEqual([...new Set(asked.map((url) => url.searchParams.get("season")))], [SEASON]);
});
