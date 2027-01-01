import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { isReleaseMedia, parseRendered } from "@/medias-core";
import { SNAPSHOT_DATE } from "@/src/data/matches";

/**
 * The manim artefacts in `docs/medias/` are STALE BY CONSTRUCTION and nothing
 * else here can see it.
 *
 * The videos, gifs and capas are drawn from the seed. The capas are committed,
 * the way `og-default.png` is; the mp4s and gifs live in a GitHub Release per
 * snapshot, and somebody without Manim gets them with `npm run medias -- fetch`
 * (`medias-core.ts` says why). They describe one snapshot of one season for ever after —
 * and a `sync-seed-data` moves the season underneath them with every gate in
 * this repository staying green. The `docs/screenshots` guard does not look at
 * this directory; CI never opens an mp4; the bytes are compared by nothing.
 *
 * **So this reddens deliberately, and only on a sync.** `SNAPSHOT_DATE` moves
 * on a `sync-seed-data` run and on nothing else, which is exactly the property
 * `tests/player-core.test.ts` has and is praised for in `CLAUDE.md`: it cannot
 * go red on somebody's unrelated commit, and the person it interrupts is the
 * one person able to act on it.
 *
 * **What it checks is a person's CLAIM, not the bytes**, which is the same bound
 * `docs/screenshots/CAPTURED` carries and is worth knowing before trusting a
 * green run here: nothing stops somebody writing a new date over artefacts they
 * never redrew. It catches forgetting, which is the failure that actually
 * happens; it cannot catch lying, and no check on this side of the render can.
 *
 * **The bytes of an mp4 or gif ARE checked where they are present**, against the
 * hash `publish` recorded. A fresh checkout and CI have none of them, and there
 * an absent one passes only because its hash is written down, which `publish`
 * does only after reading the upload back.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MEDIAS = path.resolve(HERE, "../docs/medias");
const SCENES = path.resolve(HERE, "../scripts/manim");
const RENDERED = path.join(MEDIAS, "RENDERED");

const rendered = () => parseRendered(readFileSync(RENDERED, "utf8"));

/**
 * Every artefact under the directory, as a path relative to it — so a video in
 * `cruzeiro/` is listed as `cruzeiro/velas-cruzeiro.mp4` and is covered by the
 * staleness check above exactly as a flat one is.
 *
 * **It recurses, and that is load-bearing rather than tidy.** The per-club
 * folders arrived after this file did, and the flat `readdirSync` it replaced
 * would have reported the directory ENTRY `cruzeiro` as one unlisted artefact
 * while the three real files inside it became invisible — silently exempt from
 * the staleness check for ever, which is the precise failure the both-directions
 * test below exists to refuse, reached from the one angle it could not see.
 *
 * **A SYMLINK is an alias and never an artefact.** `palmeiras/` links the
 * two-club `campanhas-palmeiras-flamengo.*` beside its own velas, because that
 * video belongs to Palmeiras and to Flamengo at once and filing it under either
 * would assert it is about one of them. The bytes are listed once, under the
 * real path; giving the alias its own `RENDERED` line would be a second claim
 * about one file, and the two could then disagree about which snapshot drew it.
 * **Asking the FILESYSTEM whether something is a link is not enough**, and that
 * is a property of the checkout rather than of the repository. With
 * `core.symlinks=false` — set globally on at least one machine this repo is
 * developed on — git records mode `120000` faithfully and then materialises the
 * entry as a REGULAR FILE containing the target path as text, 35 bytes of
 * ASCII. `isSymbolicLink()` is then false for every one of them, and this test
 * demands a `RENDERED` line for an alias. So the index is asked as well: a link
 * is one the filesystem reports *or* one git records at mode `120000`, which
 * covers a fresh checkout on either kind of machine and an untracked link a
 * session has just created with `ln -s`.
 */
/** Paths git records at mode `120000`, relative to `docs/medias`. */
const gitLinkPaths = (): Set<string> => {
  try {
    const out = execFileSync("git", ["ls-files", "-s", "--", MEDIAS], {
      cwd: path.resolve(HERE, ".."),
      encoding: "utf8",
    });
    return new Set(
      out
        .split("\n")
        .filter((line) => line.startsWith("120000 "))
        .map((line) => path.relative(MEDIAS, path.resolve(HERE, "..", line.split("\t")[1]))),
    );
  } catch {
    // No git, or not a checkout. The filesystem check above still holds where
    // links are real, which is every machine with `core.symlinks` at its default.
    return new Set<string>();
  }
};

const artefacts = (): string[] => {
  const linkPaths = gitLinkPaths();
  const walk = (dir: string, prefix: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink() || linkPaths.has(rel)) return [];
      if (entry.isDirectory()) return walk(path.join(dir, entry.name), rel);
      return rel === "RENDERED" ? [] : [rel];
    });
  return walk(MEDIAS, "").sort();
};

test("every committed render was drawn from the season the seed now describes", () => {
  for (const { file, snapshot } of rendered()) {
    assert.equal(
      snapshot,
      SNAPSHOT_DATE,
      `docs/medias/${file} was drawn from ${snapshot} and the seed is now ${SNAPSHOT_DATE}.\n` +
        `    Re-export, re-render and re-draw the capas — scripts/manim/README.md has the four\n` +
        `    commands — then write the new date into docs/medias/RENDERED in the same commit.`,
    );
  }
});

test("the record and the directory name the same artefacts", () => {
  const rows = new Map(rendered().map((row) => [row.file, row]));
  const files = artefacts();

  // Both directions, because they fail differently and only one of them is
  // loud. A listed file that is gone breaks a command somebody runs; an
  // artefact that is PRESENT and unlisted is the quiet one — it is simply
  // exempt from the staleness check above, for ever, and nothing says so.
  // An mp4 or gif may be absent: the next test holds those.
  for (const file of rows.keys()) {
    if (isReleaseMedia(file)) continue;
    assert.ok(files.includes(file), `docs/medias/RENDERED names ${file}, which is not there`);
  }
  for (const file of files) {
    assert.ok(rows.has(file), `docs/medias/${file} is not in RENDERED, so nothing checks whether it is stale`);
  }
});

test("every mp4 and gif is published, and a local copy is the published one", () => {
  const files = new Set(artefacts());
  const rows = rendered().filter((row) => isReleaseMedia(row.file));
  assert.ok(rows.length > 0, "RENDERED names no mp4 or gif at all");
  for (const { file, sha256, bytes } of rows) {
    assert.ok(
      sha256 !== undefined,
      `docs/medias/${file} has no sha256 in RENDERED, so its bytes are in no release — npm run medias -- publish`,
    );
    if (!files.has(file)) continue;
    const local = readFileSync(path.join(MEDIAS, file));
    assert.ok(
      local.length === bytes && createHash("sha256").update(local).digest("hex") === sha256,
      `docs/medias/${file} is not the file RENDERED names.\n` +
        `    A new render: npm run medias -- publish\n` +
        `    Left over from an older snapshot: npm run medias -- fetch --force`,
    );
  }
});

/**
 * The gate that keeps them out. `.gitignore` is the convenience and this is the
 * rule: `git add -f` walks past the first, and one redraw committed by mistake
 * is half a gigabyte in every clone for ever. Aliases are links, 35 bytes each,
 * and stay tracked.
 */
test("git tracks no mp4 or gif under docs/medias", () => {
  const tracked = execFileSync("git", ["ls-files", "-s", "--", MEDIAS], {
    cwd: path.resolve(HERE, ".."),
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line && !line.startsWith("120000 "))
    .map((line) => line.split("\t")[1]!)
    .filter(isReleaseMedia);
  assert.deepEqual(tracked, [], "publish them instead (npm run medias -- publish) and git rm --cached");
});

test("the exported payloads the scenes read were taken from the same seed", () => {
  // The renders are drawn from these, so a fresh JSON under a stale video is
  // the halfway state a person lands in mid-regeneration. Checking it here
  // rather than only in RENDERED means the message names the step that is
  // missing rather than the whole chain.
  //
  // Read the DIRECTORY, not a list written here — the same move the artefact
  // check above makes, for the same reason: a payload that is present and
  // unlisted is exempt from this check for ever and nothing says so. That is
  // not hypothetical for this scene, because `velas.py` draws one club per
  // run, so a second club is a second payload beside the first.
  for (const name of readdirSync(SCENES).filter((file) => file.endsWith(".json"))) {
    const payload = JSON.parse(
      readFileSync(path.join(SCENES, name), "utf8"),
    ) as { snapshot: string };
    assert.equal(
      payload.snapshot,
      SNAPSHOT_DATE,
      `scripts/manim/${name} was exported from ${payload.snapshot} and the seed is now ${SNAPSHOT_DATE}`,
    );
  }
});
