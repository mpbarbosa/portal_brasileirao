---
name: campanha-video
description: Produce a "Campanha do clube" animation for the Brasileirão — the Manim scenes in scripts/manim/ (campanhas, pontos, velas) plus every artefact that ships beside one: the 1080p60 mp4, the gif, the capa, the -youtube.md copy, the docs/medias/RENDERED line and the club-page entry in src/data/club-videos.ts. Use this whenever someone wants a vídeo, animação, gif or capa of a club's campanha, asks to render or re-render velas/pontos/campanhas for a club, wants the YouTube título, descrição or tags for one, is uploading one and needs a thumbnail, wants a published video put on a club's page, or when tests/manim-renders.test.ts goes red after a sync-seed-data. Reach for it before inventing a new scene too — choosing the drawing and finishing the artefact set are the halves that get skipped.
---

# A campanha do clube, as a video

`scripts/manim/README.md` is the reference: it holds every decision behind these
drawings and the reasoning for each parameter. **Read it before changing a
scene.** This skill is the other half — the order the work goes in, what each
step's failure looks like, and which checks actually catch anything, because
almost nothing here fails loudly.

The animation is a divulgação artefact drawn from the app's own seed. Its whole
claim is that a number in the video is the number on the site, so nothing here
recomputes a standing: the scenes read `rank-history.ts` or call
`computeRankCandles`. A figure wrong in a video is wrong on the site too, which
is what you want.

## Choose the drawing before choosing the format

Three scenes exist, and they answer different questions:

| Scene | Subject | Answers |
|---|---|---|
| `campanhas.py` | **two** clubs | how two campanhas ran against each other, position by rodada, with each round's fixture beside it |
| `pontos.py` | **all twenty** | how far apart the division is, points × rodada, with the classificação re-ordering live |
| `velas.py` | **one** club | what happened *inside* each rodada — corpo abertura→fechamento, pavio best/worst, and pontos acumulados beneath |

The velas scene exists because a line joins the position at the **end** of a
round, so a club that sat 4th on Saturday and finished 9th because three rivals
played on Sunday draws the same segment as one that walked calmly down. If the
request is about a single club's season, that is almost always the drawing.

**A new question is usually a new scene, not a parameter on an old one.**
`export-pontos.ts` refuses a club argument on purpose, and `velas.py` draws one
club per run because two candle series in the same band of positions are
unreadable. Widening an existing scene to cover a second subject is how one
drawing comes to serve neither.

## The artefact set

A video is not one file. Every scene render owes:

| Artefact | Obligatory? | Why |
|---|---|---|
| `docs/medias/<name>.mp4` | yes | 1920×1080 60fps, the deliverable |
| `docs/medias/<name>-916.mp4` | only for Instagram Reels | 1080×1920 60fps, `VELAS_ASPECT=9:16`. **Not the tall version of the 4:5** — the Reels UI eats ~250px top, ~480px bottom and ~140px of right rail, so it has 8,81 safe units against the feed's 10,0. The chave and the credit live below the safe line on purpose; the post's caption has to repeat them |
| `docs/medias/<name>-45.mp4` | only for Instagram | 1080×1350 60fps, `VELAS_ASPECT=4:5` on `velas.py` — a **second cut of the same scene**, not a second scene, and the 16:9 comes out byte-identical with the variable unset. Feed and not Reels: the feed overlays nothing on the media. See the README under **O corte 4:5** |
| `docs/medias/<name>.gif` | yes, **except beside a `-45.mp4` or a `-916.mp4`** | 960×540 15fps, derived from the delivered mp4 — plays by itself in a README, an issue, a chat or a Reddit feed that will not open a player |
| `docs/medias/<name>-youtube.md` | before uploading | título, descrição and tags with their measured character counts; the copy existed only in a session transcript before this file did |
| `docs/medias/RENDERED` line | yes, per artefact | `tests/manim-renders.test.ts` names each file in both directions |
| a capa (`-miniatura*.png`) | only where the first seconds are empty | the two older videos have them; **the velas ones deliberately do not** — see the README |
| `src/data/club-videos.ts` entry | once published | the club page is where a club's own video belongs |

**The mp4s and gifs are not in git.** They live in the GitHub Release
`medias-<SNAPSHOT_DATE>`; `npm run medias -- fetch` gets them and step 7 publishes
them. Never `git add -f` one: a single redraw is ~500 MB in every clone for ever.

`RENDERED` is the count, never a sentence in a document — the README has
had a count go stale twice, once in the very paragraph warning that it would.

## The runbook

### 0. Ask whether there is anything to regenerate

```bash
./scripts/sync-schedule.sh --check
```

Nothing due means the chain redraws the same season and the mp4 comes back with
different bytes purely from the encoder — churn, and exactly what the
`Screenshots-unaffected:` trailer exists to avoid one directory over. What
*obliges* a re-render is `tests/manim-renders.test.ts` going red, and it only
goes red on a sync.

### 1. Work in a worktree, and check where your shell actually is

The chain writes generated files, which is the collision the worktree rule
exists to prevent, and the shared root lags `origin/main`. The prerequisites are
in the README's regeneration block — `npm ci` and a `python3 -m venv .venv-manim`
(~460 MB, minutes). Manim is deliberately not a dependency of this repository.

**Check `pwd` before a relative-path command, not once at the start.** A shell
whose directory silently reset to the root checkout wrote two of this pipeline's
files into the wrong tree in one session; the tell was `git status` in the root
showing edits nobody made there. Absolute paths cost nothing here.

### 2. Put the club in the palette before rendering it

`CLUB_COLOURS` in the scene maps provider code → tone, and a club missing from it
falls back to a grey. Take the tone from `pontos.py`, which already solved the
palette for all twenty by its own rule (distinguishable first, faithful second) —
copying it is what stops two videos of this project disagreeing about a club's
colour. Codes are the provider's numeric ids, never the `tla`: Corinthians and
Coritiba both report `COR`.

### 3. Export, render, and copy **before** the next render

```bash
npx tsx scripts/manim/export-velas.ts 1777 > scripts/manim/velas-bahia.json
VELAS_JSON=$PWD/scripts/manim/velas-bahia.json ./.venv-manim/bin/manim -qh scripts/manim/velas.py Velas
cp media/videos/velas/1080p60/Velas.mp4 docs/medias/bahia/velas-bahia.mp4
```

Every velas run writes the same `media/videos/velas/1080p60/Velas.mp4`, because
the path carries the **scene** name and not the club's. Batching the renders and
then the copies puts one club's drawing into every file, under all the right
names, with nothing anywhere to notice. A second club is a second payload beside
the first, never a `velas.json` overwritten — that JSON is the source of an mp4
already committed.

Use `-ql` (480p15, seconds) while the framing is still moving and `-qh` once.

### 4. Open the frames — this is the step that finds things

`manim` exiting 0 means it drew something, not that the something is legible.
Five framing defects in one session came from looking and none from any check:
an axis caption landing on round 1's own pavio, a key running off both edges of
the frame, a card's last row outside its own card, a zone tag underneath the
final candles, and a summary panel covering another label.

```bash
ffmpeg -v error -y -ss 12 -i docs/medias/<name>.mp4 -frames:v 1 /tmp/f.png
```

Then **read the image**. Sample the intro, a middle rodada and the closing panel
at least; a caption that only appears at the end is invisible in every other
frame. Watch for a frame caught mid-cross-fade — the cards swap with a
`Succession`, so a card at 20% opacity is the transition and not a defect.

### 5. Measure the label contrast in the encoded frame

The scenes carry a hand-written palette, so `npm run test:tokens` has never seen
it and nothing goes red when a label is too faint. `INK_FAINT` was used as
**text** across all three scenes and delivered 2.9–3.3:1 against this project's
floor of 4.5 — worst of all on `pontos.py`'s classificação column, which is the
key that makes twenty anonymous lines readable.

```bash
python3 .claude/skills/campanha-video/scripts/measure-contrast.py /tmp/f.png \
  --at "tique de pontos:-6.62,-2.35" \
  --at "crédito do site:4.52,-3.24"
```

`--at` takes the scene coordinates the source is written in, so a label placed at
`[4.52, -3.24, 0]` is sampled by passing those two numbers. It needs only python3
with PIL and numpy — not the Manim venv. Read what it prints, not just the
number: an empty box reports **NO INK** rather than a ratio, and a coloured glyph
means the box reached past the type to a candle or a bar and is reporting a
flattering figure about the wrong subject.

Two things only measurement in the *encoded* frame shows: a narrow glyph loses
its stems to h.264, so a lone `0` measured **2.96** where `50 pts` in the same
colour measured 3.36; and 18px of type on a 1080p frame is about 2 mm on a phone.

`INK_FAINT` is now régua — grid, frame, hairline — and never text. A graphical
mark has a floor of 3, so pass `--floor 3` for one.

### 5b. Check for photosensitive flashing

```bash
python3 scripts/manim/check-flashes.py docs/medias/<name>.mp4
```

Exits 1 past the WCAG 2.3.1 / ITU-R BT.1702 general flash limit (more than
three flashes a second over 25% of a 10° field). Run it on **every cut** being
published, and on the 16:9 first — its rows are packed tightest. The corrida de
barras failed it at a 0.45 s beat: bars crossing the dark gaps between rows are
moving stripes. A different easing curve does not help; spacing the moves out
does. `docs/guides/VIDEO_GUIDE.md` has the readings.

### 6. The gif, one palette per video

The commands are in the README under **O gif**, with the reasoning for every
parameter. The one thing to carry in your head: **never generate several gifs in
a loop against one `/tmp/palette.png`.** The palette is extracted from the video
it is about to colour, and reusing a neighbour's draws one club in another club's
colours with nothing to announce it.

The gif is *larger* than the mp4 that made it, at half the resolution and a
quarter of the frames. That is the format, not a bad parameter, and it is why the
gif never replaces the mp4.

### 7. Register it, and expect the test to be the thing that tells you

Add a line per artefact to `docs/medias/RENDERED` with the seed's
`SNAPSHOT_DATE`, in the same commit. The test checks **both** directions, and the
quiet one is a file present and unlisted — it is then exempt from the staleness
check for ever and nothing says so.

Then publish the mp4s and gifs, which uploads them, reads them back and writes
each SHA-256 into `RENDERED`. Until it has run, the test is red on purpose: the
bytes exist only on your disk.

```bash
npm run medias -- publish
```

**A new `-youtube.md` in `docs/medias/` reddens that test too.** It has caught two
people, both surprised, because the file is copy rather than a render. It is
listed like the rest: the text quotes the snapshot's own figures in its título,
descrição and tags, so it ages with the video it accompanies — and wrong copy is
worse than an old video, being what people read before they watch.

```bash
node --import tsx --test tests/manim-renders.test.ts
```

### 8. Write the copy before uploading

Follow an existing `docs/medias/*-youtube.md` — the limits at the top, pasteable
blocks below, the reasoning beside each choice. **Measure the blocks against the
file** rather than asserting the counts: título ≤100, descrição ≤5000 with only
the first two lines visible before "mostrar mais", tags ≤500 counted with the
`, ` separators exactly as pasted.

A 21-second video cannot have chapters — YouTube wants three of at least 10s.
And YouTube takes the **filename** as the provisional título, so an upload of
`velas-bahia.mp4` sits in the form as `velasbahia` until somebody changes it.

### 9. Publish, then put it on the club page

**A video that is not public yet answers 403, not 404.** That is the state a
freshly uploaded render sits in, including a scheduled one, and it is why the
club-page entry cannot be written on the day the video is rendered:

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  "https://www.youtube.com/oembed?url=https%3A//www.youtube.com/watch%3Fv%3D<id>&format=json"
```

Wait for the 200, then take the **título and canal from oEmbed's own strings**
rather than retyping them — that is `src/data/club-videos.ts`'s own rule, and the
only way to tell a video from a reupload. A single-club video goes under one
code; the two-club comparação belongs under both, which is that file working
rather than a duplicate.

**That file is an appearance path**, so the screenshots gate goes red on the
commit. Check whether a captured page can actually move before reaching for the
camera: the only club page in `docs/screenshots/` is Palmeiras', so an entry
under another code cannot move a pixel — and a `Screenshots-unaffected:` trailer
naming that, in the message's last paragraph beside `Co-Authored-By:`, clears it.

### 9b. Recovering the id of a video somebody else uploaded

You will usually not have the link: the render happens in one session and the
upload in another, and **nothing in the repository records the id** — the
`-youtube.md` holds the copy and stops there. Ask the channel instead of asking
the person, because the channel answers in two commands, needs no API key and
cannot misremember.

Start from a video you already have. Any entry in `club-videos.ts` gives you the
channel through oEmbed, and the channel page gives you its id:

```bash
curl -s "https://www.youtube.com/oembed?url=https%3A//www.youtube.com/watch%3Fv%3DdoMq2ELvtrc&format=json" \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["author_url"])'
# https://www.youtube.com/@MarceloBarbosa1971

curl -sL -A "Mozilla/5.0" "https://www.youtube.com/@MarceloBarbosa1971" \
  | grep -o '"browseId":"UC[A-Za-z0-9_-]\{22\}"' | head -1
```

Then read the channel's public feed, which is plain XML — id, title and
publication date per upload, with no JavaScript and no key:

```bash
curl -s "https://www.youtube.com/feeds/videos.xml?channel_id=<UC…>"
```

**`WebFetch` cannot do this and returns a page with no videos in it**, because
the channel listing is rendered by JavaScript; the fetch succeeds and the answer
is empty, which reads as an empty channel. `curl` with a browser User-Agent gets
the real HTML, and the feed avoids the question entirely.

**What absence in that feed means, exactly.** The feed lists **public** uploads
and only the most recent ones. So a title that is not there is *not public* —
which is a different claim from *never uploaded*: an unlisted or scheduled video
is missing from the feed too. Measured here: a **scheduled** one answers 403 at
oEmbed, so the two states are distinguishable once you hold the id — and for an
**unlisted** one, ask oEmbed rather than assuming either way, since that is the
only thing that says whether a club page could embed it. Say which of the three
you established.

**Derive the answer; this file deliberately states no total.** The list of clubs
with artefacts is `ls docs/medias/`, the list of public videos is the feed, and
what you want is the difference. The gap is wide — on 2026-09-06 all but one
club's velas were unpublished — and the shape worth carrying is that it is
**one published velas against however many folders exist**, not a number.

**The reason there is no number here is that the number moved twice while this
paragraph was being written.** The version this replaces said two clubs; the
true figure was eight; and between opening that correction and merging it, a
ninth and then a tenth club folder landed, so the corrected figure was stale
inside the pull request whose subject was stale figures. Nothing was careless
about any of the three readings — each was right when taken. Run the two
commands.

**The trap in the subtraction, which cost two wrong counts in one session: the
feed's club entries are not all velas.** One of them is the `campanhas`
Palmeiras × Flamengo, a comparação — so counting *club videos in the feed*
overstates published *velas*, and the two clubs it names both still have an
unpublished velas of their own. An entry in `club-videos.ts` does not mean that
club's velas shipped. Match on the **artefact**, never on the club.

**The feed 404s transiently, and a 404 is not an answer.** Measured
2026-09-06T04:45Z: the same URL that had answered 200 twice returned 404 on
three consecutive attempts, while oEmbed on a known video still answered 200 —
so the channel was fine and the endpoint was not. Re-ask before concluding
anything from it, and check oEmbed as the second opinion: *the feed is empty*
and *the feed would not talk to me* look identical if you only look once.

**And an unlisted video on a club page is a decision, not a detail.** Embedding
one publishes it to every reader of that page, which is what "unlisted" was
chosen to avoid. A 200 from oEmbed says the embed would work; it does not say
anybody wanted it. Ask.

## What verification is worth here

Ranked by what has actually caught something in this pipeline:

1. **Opening a frame.** Five defects, none visible to any other check.
2. **Sampling the pixels** of a label or a mark. One defect across three scenes,
   green everywhere else, including on its own pull request.
3. **`tests/manim-renders.test.ts`.** Catches forgetting, which is the failure
   that happens. It reads a person's claim about the bytes, never the bytes.
4. **Exit codes.** Catch a crash and nothing else. `manim` exits 0 over an
   illegible frame, `ffmpeg` over a gif coloured from the wrong palette.

So when reporting a render, say what you looked at. "Rendered, 21s, exit 0" is
not a claim about the video.

## Definition of done

- [ ] mp4 in `docs/medias/`, and the frames were opened and read
- [ ] labels measured in the encoded frame, ≥4.5 for text
- [ ] `scripts/manim/check-flashes.py` exits 0 for every cut being published
- [ ] gif beside it, from that mp4, with its own palette
- [ ] `-youtube.md` with counts measured against the file
- [ ] every new artefact listed in `docs/medias/RENDERED`
- [ ] `npm run medias -- publish` ran, and no mp4 or gif is staged
- [ ] `node --import tsx --test tests/manim-renders.test.ts` green, and `npm run test:unit`
- [ ] published → oEmbed answers 200 → `club-videos.ts` entry, with the trailer
- [ ] the loop closed — and step 9b is how you find out, in two commands,
      rather than guessing. **Run it; do not read a count out of this file.**
      The gap between `ls docs/medias/` and the channel's feed is wide and
      moves hourly — it changed twice while the correction to this very line
      was in review. Any total written here is wrong by the time you read it

## The open edges, so nobody rediscovers them

- **Nothing links a `-youtube.md` to the video it was written for.** The id lives
  in `club-videos.ts`, and only once the video reached a club page — so *inside*
  the repository the question has no answer: grep that file for the club's code
  and an absent entry tells you nothing about why. The channel's own feed does
  answer it, which is step 9b, and it is cheap enough that it belongs in the
  checklist rather than in a note.
- **Every club is another artefact.** One mp4, one gif, one payload, one copy
  document, several `RENDERED` lines and one more step in the regeneration chain
  — and the chain is where a forgotten club goes unnoticed, because `RENDERED`
  takes the new date either way.
