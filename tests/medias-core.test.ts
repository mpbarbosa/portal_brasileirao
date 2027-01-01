import assert from "node:assert/strict";
import { test } from "node:test";

import { assetName, isReleaseMedia, parseRendered, releaseTag, withPublished } from "@/medias-core";

const SHA = "0123456789abcdef".repeat(4);
const OTHER = "f".repeat(64);

test("a row is read with and without its published hash", () => {
  assert.deepEqual(
    parseRendered(`# nota\n\nbahia/velas-bahia.mp4   2026-10-12  ${SHA}  42\nbahia/velas-bahia-youtube.md  2026-10-12\n`),
    [
      { file: "bahia/velas-bahia.mp4", snapshot: "2026-10-12", sha256: SHA, bytes: 42 },
      { file: "bahia/velas-bahia-youtube.md", snapshot: "2026-10-12" },
    ],
  );
});

test("a malformed row is refused rather than skipped", () => {
  const refused: [string, RegExp][] = [
    ["a.mp4", /data/],
    ["a.mp4 ontem", /data/],
    ["../a.mp4 2026-10-12", /fora de/],
    ["/etc/a.mp4 2026-10-12", /fora de/],
    [`a.md 2026-10-12 ${SHA} 1`, /só mp4 e gif/],
    ["a.mp4 2026-10-12 abc 1", /sha256 malformado/],
    [`a.mp4 2026-10-12 ${SHA}`, /tamanho/],
    [`a.mp4 2026-10-12 ${SHA} 0`, /tamanho/],
    [`a.mp4 2026-10-12 ${SHA} 1 x`, /colunas/],
    ["a.mp4 2026-10-12\na.mp4 2026-10-12", /duas vezes/],
  ];
  for (const [text, why] of refused) assert.throws(() => parseRendered(text), why, text);
});

test("only the video and the gif live outside git", () => {
  assert.ok(isReleaseMedia("a/b.mp4") && isReleaseMedia("b.gif"));
  assert.ok(!isReleaseMedia("b-miniatura.png") && !isReleaseMedia("b-youtube.md"));
});

test("an asset is named after its bytes, so a redraw never replaces one", () => {
  assert.equal(releaseTag("2026-10-12"), "medias-2026-10-12");
  assert.equal(assetName("bahia/velas-bahia.mp4", SHA), "velas-bahia.0123456789ab.mp4");
  assert.notEqual(assetName("bahia/velas-bahia.mp4", SHA), assetName("bahia/velas-bahia.mp4", OTHER));
});

test("publishing writes the hash and touches nothing else", () => {
  const before = `# nota\n\na.mp4    2026-10-12\nb.gif    2026-10-12  ${SHA}  7\na.md     2026-10-12\n`;
  const after = withPublished(before, new Map([["a.mp4", { sha256: SHA, bytes: 3 }], ["b.gif", { sha256: OTHER, bytes: 9 }]]));
  assert.equal(after, `# nota\n\na.mp4    2026-10-12  ${SHA}  3\nb.gif    2026-10-12  ${OTHER}  9\na.md     2026-10-12\n`);
  assert.equal(withPublished(before, new Map()), before);
});
