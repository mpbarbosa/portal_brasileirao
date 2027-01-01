/**
 * scripts/medias.ts
 * -----------------
 * Moves the mp4s and gifs of `docs/medias/` to and from GitHub Releases.
 *
 *   npm run medias -- fetch [filtro…] [--force]   # baixa e confere
 *   npm run medias -- publish                     # sobe, confere, grava RENDERED
 *   npm run medias -- check                       # disco e release contra RENDERED
 *
 * The rules are in `medias-core.ts`. `fetch` needs no credential: the repository
 * is public and so are its releases. `publish` and `check` use `gh`. A workstation
 * script, like `upload-video`; production never sees these files.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { assetName, isReleaseMedia, parseRendered, releaseTag, withPublished, type RenderedRow } from "@/medias-core";
import { SNAPSHOT_DATE } from "@/src/data/matches";

const REPO = "mpbarbosa/portal_brasileirao";
const MEDIAS = path.resolve(import.meta.dirname, "../docs/medias");
const RENDERED = path.join(MEDIAS, "RENDERED");

type PublishedRow = RenderedRow & { sha256: string; bytes: number };

const die = (message: string): never => {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
};

const digest = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** The file's hash and size, or `null` where there is no file. */
const measure = async (file: string): Promise<{ sha256: string; bytes: number } | null> => {
  try {
    const bytes = await readFile(path.join(MEDIAS, file));
    return { sha256: digest(bytes), bytes: bytes.length };
  } catch (reason) {
    if ((reason as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw reason;
  }
};

const mediaRows = async (): Promise<RenderedRow[]> =>
  parseRendered(await readFile(RENDERED, "utf8")).filter((row) => isReleaseMedia(row.file));

const isPublished = (row: RenderedRow): row is PublishedRow => row.sha256 !== undefined;

const gh = (args: string[]): string =>
  execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

interface Release {
  id: number;
  tag_name: string;
  draft: boolean;
}

/** Found through the list, because the by-tag endpoint does not answer for a draft. */
const findRelease = (tag: string): Release | null => {
  const lines = gh([
    "api", "--paginate", `repos/${REPO}/releases?per_page=100`,
    "--jq", ".[] | {id, tag_name, draft} | tojson",
  ]);
  const found = lines
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Release)
    .filter((release) => release.tag_name === tag);
  if (found.length > 1) die(`há ${found.length} releases com a tag ${tag}`);
  return found[0] ?? null;
};

/** Asset name → SHA-256, as GitHub computed it over the bytes it stored. */
const remoteAssets = (release: Release): Map<string, string> => {
  const lines = gh([
    "api", "--paginate", `repos/${REPO}/releases/${release.id}/assets?per_page=100`,
    "--jq", '.[] | select(.state == "uploaded") | [.name, (.digest // "")] | @tsv',
  ]);
  return new Map(
    lines
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [name, sum] = line.split("\t");
        return [name!, sum!.replace(/^sha256:/, "")] as const;
      }),
  );
};

/** Downloads one file, and puts it in place only once its hash is the record's. */
const download = async (row: PublishedRow): Promise<void> => {
  const url = `https://github.com/${REPO}/releases/download/${releaseTag(row.snapshot)}/${assetName(row.file, row.sha256)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  if (!response.ok) throw new Error(`${row.file}: ${url} respondeu ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const sha256 = digest(bytes);
  if (sha256 !== row.sha256) {
    throw new Error(`${row.file}: baixado com sha256 ${sha256}, e o RENDERED diz ${row.sha256}`);
  }
  const target = path.join(MEDIAS, row.file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(`${target}.part`, bytes);
  await rename(`${target}.part`, target);
};

const runFetch = async (filters: string[], force: boolean): Promise<void> => {
  const all = await mediaRows();
  const rows = all.filter((row) => filters.length === 0 || filters.some((text) => row.file.includes(text)));
  if (rows.length === 0) die(`nenhum mp4 ou gif do RENDERED contém: ${filters.join(", ")}`);

  const owed: PublishedRow[] = [];
  const unpublished: string[] = [];
  const different: string[] = [];
  for (const row of rows) {
    if (!isPublished(row)) {
      unpublished.push(row.file);
      continue;
    }
    const local = await measure(row.file);
    if (local?.sha256 === row.sha256) continue;
    if (local !== null && !force) different.push(row.file);
    else owed.push(row);
  }
  // A file that differs is either last snapshot's or a render nobody published
  // yet, and the second exists nowhere else. Overwriting it has to be asked for.
  if (different.length > 0) {
    die(
      `${different.length} arquivo(s) no disco não são os do RENDERED:\n    ${different.join("\n    ")}\n` +
        "  Se são de um snapshot anterior, repita com --force. Se são um render novo, publique-o antes.",
    );
  }

  console.log(`${rows.length - owed.length - unpublished.length} já conferem, ${owed.length} a baixar`);
  const queue = [...owed];
  const failures: string[] = [];
  const worker = async (): Promise<void> => {
    for (let row = queue.shift(); row !== undefined; row = queue.shift()) {
      try {
        await download(row);
        console.log(`  ✓ ${row.file}`);
      } catch (reason) {
        failures.push((reason as Error).message);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  if (failures.length > 0) die(`${failures.length} falharam:\n    ${failures.join("\n    ")}`);
  if (unpublished.length > 0) die(`sem sha256 no RENDERED, logo nunca publicados:\n    ${unpublished.join("\n    ")}`);
};

const runPublish = async (): Promise<void> => {
  const rows = await mediaRows();
  const stale = rows.filter((row) => row.snapshot !== SNAPSHOT_DATE);
  if (stale.length > 0) {
    die(
      `o seed é de ${SNAPSHOT_DATE} e estas linhas do RENDERED não:\n    ${stale.map((row) => row.file).join("\n    ")}\n` +
        "  Redesenhe e atualize a data antes de publicar.",
    );
  }

  const published = new Map<string, { sha256: string; bytes: number }>();
  const missing: string[] = [];
  for (const row of rows) {
    const local = await measure(row.file);
    if (local !== null) published.set(row.file, local);
    // Absent and already published is fine: one scene can be redrawn and
    // published without first downloading the other ninety-odd files.
    else if (isPublished(row)) published.set(row.file, { sha256: row.sha256, bytes: row.bytes });
    else missing.push(row.file);
  }
  if (missing.length > 0) die(`no RENDERED, sem sha256 e sem arquivo:\n    ${missing.join("\n    ")}`);

  const tag = releaseTag(SNAPSHOT_DATE);
  let release = findRelease(tag);
  if (release === null) {
    // A draft until every asset is read back, so a run that dies halfway never
    // shows a partial release. Running again resumes it.
    gh([
      "release", "create", tag, "-R", REPO, "--draft", "--target", "main",
      "--title", `Renders de docs/medias — ${SNAPSHOT_DATE}`,
      "--notes",
      `Os mp4 e gifs de \`docs/medias/\` desenhados do seed de ${SNAPSHOT_DATE}. ` +
        "Baixe com `npm run medias -- fetch`; `docs/medias/RENDERED` tem o SHA-256 de cada um.",
    ]);
    // The list lags a creation by a moment — measured, on the first publish.
    for (let tries = 0; release === null && tries < 10; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      release = findRelease(tag);
    }
    if (release === null) return die(`criei ${tag} e a API ainda não o lista — rode publish de novo`);
  }

  const before = remoteAssets(release);
  const owed = [...published].filter(([file, { sha256 }]) => before.get(assetName(file, sha256)) !== sha256);
  console.log(`${tag}: ${published.size - owed.length} já publicados, ${owed.length} a subir`);

  const lost: string[] = [];
  for (const [file, { sha256 }] of owed) if ((await measure(file))?.sha256 !== sha256) lost.push(file);
  if (lost.length > 0) die(`nem no disco nem no release ${tag}:\n    ${lost.join("\n    ")}`);

  const staging = await mkdtemp(path.join(tmpdir(), "medias-"));
  try {
    // `gh` names an asset after the file it is given, hence the links.
    const links: string[] = [];
    for (const [file, { sha256 }] of owed) {
      const source = path.join(MEDIAS, file);
      const link = path.join(staging, assetName(file, sha256));
      await symlink(source, link);
      links.push(link);
    }
    for (let at = 0; at < links.length; at += 10) {
      const batch = links.slice(at, at + 10);
      gh(["release", "upload", tag, "-R", REPO, ...batch]);
      console.log(`  ${Math.min(at + 10, links.length)}/${links.length}`);
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }

  const after = remoteAssets(release);
  const wrong = [...published].filter(([file, { sha256 }]) => after.get(assetName(file, sha256)) !== sha256);
  if (wrong.length > 0) die(`o release não confere em:\n    ${wrong.map(([file]) => file).join("\n    ")}`);
  if (release.draft) gh(["release", "edit", tag, "-R", REPO, "--draft=false"]);

  await writeFile(RENDERED, withPublished(await readFile(RENDERED, "utf8"), published));
  console.log(`✓ ${published.size} conferidos em ${tag}; sha256 gravados no RENDERED`);
};

const runCheck = async (): Promise<void> => {
  const rows = await mediaRows();
  const problems: string[] = [];
  let absent = 0;
  const byTag = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (!isPublished(row)) {
      problems.push(`${row.file}: sem sha256 — nunca publicado`);
      continue;
    }
    const local = await measure(row.file);
    if (local === null) absent += 1;
    else if (local.sha256 !== row.sha256) problems.push(`${row.file}: o arquivo no disco é outro`);

    const tag = releaseTag(row.snapshot);
    if (!byTag.has(tag)) {
      const release = findRelease(tag);
      if (release?.draft) problems.push(`${tag} ainda é rascunho, então o fetch não o alcança`);
      byTag.set(tag, release === null ? new Map() : remoteAssets(release));
    }
    if (byTag.get(tag)!.get(assetName(row.file, row.sha256)) !== row.sha256) {
      problems.push(`${row.file}: não está em ${tag} com esse sha256`);
    }
  }
  if (problems.length > 0) die(problems.join("\n  "));
  console.log(`✓ ${rows.length} no release; ${rows.length - absent} no disco, ${absent} a baixar`);
};

const [command, ...rest] = process.argv.slice(2);
const flags = rest.filter((token) => token.startsWith("--"));
const filters = rest.filter((token) => !token.startsWith("--"));
const unknown = flags.filter((flag) => !(command === "fetch" && flag === "--force"));
if (unknown.length > 0) die(`opção desconhecida: ${unknown.join(", ")}`);
if (command !== "fetch" && filters.length > 0) die(`${command} não aceita argumentos`);

if (command === "fetch") await runFetch(filters, flags.includes("--force"));
else if (command === "publish") await runPublish();
else if (command === "check") await runCheck();
else die("use: npm run medias -- fetch [filtro…] [--force] | publish | check");
