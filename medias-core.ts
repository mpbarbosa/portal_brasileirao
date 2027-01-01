/**
 * medias-core.ts
 * --------------
 * What `docs/medias/RENDERED` says, and where the bytes it names live.
 *
 * The mp4s and gifs are **not in git**. A redraw touches about a hundred of
 * them at once and neither format deltas against its previous version, so each
 * sync added some 500 MB to every clone for ever. They live in GitHub Releases,
 * one per season snapshot, and the record carries each one's SHA-256 and size.
 * The capas and the `-youtube.md` are small and stay committed.
 *
 * Pure, like every other `*-core.ts`: `scripts/medias.ts` does the I/O.
 */

/** One line of `RENDERED`. */
export interface RenderedRow {
  /** Path relative to `docs/medias/`. */
  file: string;
  /** The `SNAPSHOT_DATE` it was drawn from, as a person claimed it. */
  snapshot: string;
  /** Present only on a published mp4 or gif — see `withPublished`. */
  sha256?: string;
  bytes?: number;
}

/** Whether this artefact's bytes live in a release rather than in git. */
export const isReleaseMedia = (file: string): boolean => /\.(mp4|gif)$/i.test(file);

const parseLine = (raw: string): RenderedRow | null => {
  const line = raw.trim();
  if (!line || line.startsWith("#")) return null;
  const [file, snapshot, sha256, bytes, ...extra] = line.split(/\s+/);
  const bad = (why: string): never => {
    throw new Error(`RENDERED: ${why}: «${line}»`);
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot ?? "")) bad("data ausente ou malformada");
  // The path is joined onto `docs/medias` and written to by `fetch`.
  if (file!.startsWith("/") || file!.split("/").includes("..")) bad("caminho fora de docs/medias");
  if (extra.length > 0) bad("colunas demais");
  if (sha256 === undefined) return { file: file!, snapshot: snapshot! };
  if (!isReleaseMedia(file!)) bad("só mp4 e gif levam sha256");
  if (!/^[0-9a-f]{64}$/.test(sha256)) bad("sha256 malformado");
  if (!/^[1-9]\d*$/.test(bytes ?? "")) bad("tamanho ausente ou malformado");
  return { file: file!, snapshot: snapshot!, sha256, bytes: Number(bytes) };
};

/** Every row, refusing a malformed or repeated one rather than skipping it. */
export const parseRendered = (text: string): RenderedRow[] => {
  const rows = text
    .split("\n")
    .map(parseLine)
    .filter((row): row is RenderedRow => row !== null);
  const seen = new Set<string>();
  for (const { file } of rows) {
    if (seen.has(file)) throw new Error(`RENDERED: ${file} aparece duas vezes`);
    seen.add(file);
  }
  return rows;
};

/** The release holding one snapshot's renders. */
export const releaseTag = (snapshot: string): string => `medias-${snapshot}`;

/**
 * The asset's name inside its release, carrying the start of its own hash.
 *
 * That is what makes a release append-only: a scene fixed and redrawn inside
 * one snapshot becomes a NEW asset, so a commit still naming the old bytes can
 * still fetch them. Releases are flat, and the hash also keeps two same-named
 * files from different folders apart.
 */
export const assetName = (file: string, sha256: string): string =>
  file
    .split("/")
    .pop()!
    .replace(/\.([^.]+)$/, `.${sha256.slice(0, 12)}.$1`);

/**
 * `RENDERED` with the published hashes written in, every other byte untouched.
 *
 * `publish` calls this only AFTER reading the uploads back, so a hash in the
 * record means the bytes are in the release — which is how the test can refuse
 * a forgotten publish without touching the network.
 */
export const withPublished = (
  text: string,
  published: ReadonlyMap<string, { sha256: string; bytes: number }>,
): string =>
  text
    .split("\n")
    .map((raw) => {
      const row = parseLine(raw);
      const done = row === null ? undefined : published.get(row.file);
      if (row === null || done === undefined) return raw;
      const head = /^\s*\S+\s+\S+/.exec(raw)![0];
      return `${head}  ${done.sha256}  ${done.bytes}`;
    })
    .join("\n");
