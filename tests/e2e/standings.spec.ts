import { ZONES } from "@/standings-core";
import { expect, test, type Page } from "@/tests/e2e/clock";
import { readMatches, serveMatches, unplayRound } from "@/tests/e2e/matches-payload";

/**
 * The suite runs against the frozen snapshot (DISABLE_FOOTBALL_DATA=true), so
 * these assertions hold on any machine at any time. Nothing here may depend on
 * live scores or league positions.
 */
test.describe("Classificação", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    // Wait for the table to finish populating before any test reads it.
    // allInnerTexts()/all() query immediately and do NOT auto-wait, unlike
    // expect(locator) — without this they sample a half-rendered table.
    await expect(page.locator("table tbody tr")).toHaveCount(20);
  });

  test("renders the full 20-club table", async ({ page }) => {
    const rows = page.locator("table tbody tr");
    await expect(rows).toHaveCount(20);
  });

  test("numbers positions 1 through 20 in order", async ({ page }) => {
    // The *visible* number. The leader's cell also carries an `sr-only` "—
    // líder", so the cell's own text is "1 — líder" and an equality against
    // "1" matches nothing — hidden text is still text, the same shape as the
    // forma pills and the club name that became a link. Reading the rendered
    // text off the DOM rather than trimming a known suffix, so this keeps
    // working if the wording changes.
    const positions = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const clone = cell.cloneNode(true) as HTMLElement;
          clone.querySelectorAll(".sr-only").forEach((hidden) => hidden.remove());
          return clone.textContent!.trim();
        }),
      );

    expect(positions).toEqual(Array.from({ length: 20 }, (_, index) => String(index + 1)));
  });

  const side = (page: Page, name: string) => page.getByRole("radio", { name });

  test("every banded row says which zone it is in, and the rest say nothing", async ({ page }) => {
    // `textContent`, not `innerText`. The zone rides in an absolutely
    // positioned `sr-only` span, and `innerText` inserts a space at that
    // boundary — "2 , Libertadores" — which is a rendering artefact and not
    // what the DOM or a screen reader gets. The mirror of the `toHaveText`
    // trap: that one reads textContent and misses the CSS uppercase.
    const said = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) => cells.map((cell) => cell.textContent!.trim()));

    expect(said).toHaveLength(20);
    // Read off the same bands the key uses rather than restated here.
    expect(said[0]).toContain("Libertadores");
    expect(said[4]).toContain("Pré-Libertadores");
    expect(said[5]).toContain("Sul-Americana");
    expect(said[19]).toContain("Rebaixamento");

    // The number survives — an `aria-label` on the cell would have replaced it.
    expect(said[4].startsWith("5")).toBe(true);

    // Silence in the middle is the correct announcement, not a gap.
    //
    // Scoped to the *zone* rather than to the whole cell, which is what this
    // test is about. It read `/^\d+$/` while the number and the zone were the
    // only two things in here; the variação is a third, and a claim about one
    // mark that is written as "nothing else exists" fails on the next mark to
    // arrive whether or not that mark is wrong. What may appear beside the
    // number is pinned by its own test below, so nothing is given up.
    for (const row of said.slice(11, 16)) {
      expect(row).toMatch(/^\d+\b/);
      expect(row).not.toMatch(/Libertadores|Americana|Rebaixamento/);
    }
  });

  test("the row names the zone and never restates the rule", async ({ page }) => {
    // Hearing "as quatro primeiras posições" on each of four consecutive rows
    // is the verbosity that makes people switch tables off. The key says the
    // rule once; the row says which band.
    const said = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) => cells.map((cell) => cell.textContent!));

    // The rule is `where` on each band, read off `ZONES` for the reason the
    // test above reads the names off it: a rewording there must not leave this
    // guarding a sentence nobody says any more.
    //
    // It was two literal words before — "posições" and "primeiras" — and they
    // were a proxy with a hole in it, since G5's rule is "a quinta posição" and
    // matches neither. Naming the four strings closes that and stops the guard
    // firing on any other sentence that happens to contain the word: the
    // variação says "caiu 2 posições", which is a movement rather than a rule
    // restated, and the old form could not tell the two apart.
    for (const row of said) {
      for (const zone of ZONES) {
        expect(row).not.toContain(zone.where);
      }
    }
  });

  test("a split claims no zones at all — no words, no rail, no key", async ({ page }) => {
    // Casa and Fora re-rank against a subset, so position 4 of the Casa table
    // is the fourth-best host and not a Libertadores place. #248 suppressed the
    // leader disc and the mark column for this reason and left the two marks
    // that state the bands outright.
    await side(page, "Casa").click();

    const said = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) => cells.map((cell) => cell.textContent!));
    expect(said.some((row) => /Libertadores|Americana|Rebaixamento/.test(row))).toBe(false);

    await expect(page.locator('ul[aria-label="Legenda das zonas da classificação"]')).toHaveCount(0);

    const railed = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) =>
        cells.filter((cell) => getComputedStyle(cell).borderLeftColor !== "rgba(0, 0, 0, 0)").length,
      );
    expect(railed).toBe(0);

    // And all three come back with the full table.
    await side(page, "Completa").click();
    await expect(page.locator('ul[aria-label="Legenda das zonas da classificação"]')).toHaveCount(1);
  });

  test("the season's numbers sit under the table, and are consistent with each other", async ({ page }) => {
    // One round still to play, produced: on a finished season "matches finished"
    // and "matches scheduled" are one number, and the last check says nothing.
    const body = await readMatches(page);
    unplayRound(body, 38);
    const finished = body.data.matches.filter((match) => match.status === "FINISHED").length;
    await serveMatches(page, body);
    await page.reload();

    const panel = page.locator("[data-league-stats]");
    await expect(panel).toBeVisible();

    // Below the table it summarises, not above it.
    const table = (await page.locator("table").boundingBox())!;
    const stats = (await panel.boundingBox())!;
    expect(stats.y).toBeGreaterThan(table.y);

    // Addressed by `data-figure`, not by regexing rendered prose: the wording
    // is pt-BR copy that may be revised, and a spec that breaks on a comma is a
    // spec that gets deleted.
    const figure = (name: string) => panel.locator(`[data-figure="${name}"]`);
    const num = async (name: string) =>
      Number((await figure(name).locator("[data-value]").innerText()).replace(",", "."));

    const goals = await num("gols");
    const perMatch = await num("gols-por-jogo");
    const played = Number((await figure("gols").locator("[data-hint]").innerText()).match(/\d+/)![0]);
    const [homeWins, ofPlayed] = (
      await figure("vitorias-do-mandante").locator("[data-hint]").innerText()
    )
      .match(/\d+/g)!
      .map(Number);

    // Derived rather than asserted against values: the snapshot ages.
    expect(played).toBeGreaterThan(0);
    expect(perMatch).toBeCloseTo(goals / played, 1);
    expect(ofPlayed).toBe(played);
    expect(homeWins).toBeLessThanOrEqual(played);
    // The average is over matches *finished*, never every one the season schedules.
    expect(finished).toBeLessThan(body.data.matches.length);
    expect(played).toBe(finished);
  });

  test("the leaderboards rank three clubs each and open their pages", async ({ page }) => {
    const panel = page.locator("[data-league-stats]");
    const boards = panel.locator("ol");
    await expect(boards).toHaveCount(2);

    for (const board of await boards.all()) {
      await expect(board.locator("li")).toHaveCount(3);
    }

    // The attack leader has scored at least as many as the club below it.
    const attack = boards.first().locator("li");
    const figures = await attack.locator("span.font-semibold").allInnerTexts();
    expect(Number(figures[0])).toBeGreaterThanOrEqual(Number(figures[1]));

    await attack.first().getByRole("link").click();
    await expect(page).toHaveURL(/\/clube\//);
  });

  test("the panel does not become a sixth destination", async ({ page }) => {
    // The design decision this item carries. MD3's navigation bar takes three
    // to five, there are five, and the fifth one's padding had to be measured
    // at 320dp to fit. A sixth breaks nothing and reddens nothing, which is
    // exactly why it is refused in a spec rather than left to review.
    await expect(page.locator("[data-league-stats]")).toBeVisible();
    await expect(page.locator('header nav[aria-label="Seções"] a')).toHaveCount(5);
  });


  test("Casa and Fora re-rank the table against a subset of the fixtures", async ({ page }) => {
    const clubs = async () =>
      (await page.locator("table tbody tr td:nth-child(2)").allInnerTexts())
        .map((cell) => cell.split("\n")[0].trim());

    const unsplit = await clubs();
    expect(unsplit).toHaveLength(20);

    await side(page, "Casa").click();
    const home = await clubs();
    await side(page, "Fora").click();
    const away = await clubs();

    // Every club is in every view — a split narrows which fixtures count, not
    // which clubs exist.
    expect([...home].sort()).toEqual([...unsplit].sort());
    expect([...away].sort()).toEqual([...unsplit].sort());
    // And the orders genuinely differ, or the control is doing nothing.
    expect(home).not.toEqual(unsplit);
    expect(away).not.toEqual(unsplit);
    expect(away).not.toEqual(home);
  });

  test("a split hides the whole-season marks rather than showing them beside partial tallies", async ({ page }) => {
    // The campanha is a trajectory through the *real* table and the forma is
    // the last five wherever they were played; either beside home-only tallies
    // describes a different table from the row it sits in.
    await expect(page.locator("table thead th").nth(3)).toHaveText("Campanha");

    await side(page, "Casa").click();

    const headers = (await page.locator("table thead th").allInnerTexts()).map((h) => h.trim());
    expect(headers).not.toContain("CAMPANHA");
    // The leader disc goes with it: position 1 of the Casa table is the best
    // host, not the líder.
    await expect(page.locator("table tbody tr td:first-child span.rounded-full")).toHaveCount(0);

    await side(page, "Completa").click();
    await expect(page.locator("table thead th").nth(3)).toHaveText("Campanha");
    await expect(page.locator("table tbody tr td:first-child span.rounded-full")).toHaveCount(1);
  });

  test("the control says which slice is showing, as state rather than as styling", async ({ page }) => {
    await expect(side(page, "Completa")).toHaveAttribute("aria-checked", "true");
    await expect(side(page, "Casa")).toHaveAttribute("aria-checked", "false");

    await side(page, "Casa").click();

    await expect(side(page, "Casa")).toHaveAttribute("aria-checked", "true");
    await expect(side(page, "Completa")).toHaveAttribute("aria-checked", "false");
  });

  test("the split resets to the full table on arrival, unlike the mark choice", async ({ page }) => {
    // Deliberately not persisted: this is a question asked of one table and
    // then done with, where the mark kind is how a reader likes the page drawn.
    await side(page, "Fora").click();
    await expect(side(page, "Fora")).toHaveAttribute("aria-checked", "true");

    await page.reload();

    await expect(side(page, "Completa")).toHaveAttribute("aria-checked", "true");
  });

  test("the mark column can show the forma instead of the campanha", async ({ page }) => {
    // textContent, not the rendered casing: the thead is uppercased in CSS, so
    // `toHaveText` sees "Campanha" where `innerText` would say "CAMPANHA".
    const header = page.locator("table thead th").nth(3);
    await expect(header).toHaveText("Campanha");
    await expect(page.locator("table tbody tr td:nth-child(4) svg")).toHaveCount(20);

    await page.getByRole("button", { name: "Ver a forma" }).click();

    await expect(header).toHaveText("Forma");
    // The campanha is gone from the column, not merely covered.
    await expect(page.locator("table tbody tr td:nth-child(4) svg")).toHaveCount(0);
    const strips = page.locator("table tbody tr td:nth-child(4) ul");
    await expect(strips).toHaveCount(20);
    // Five results at most, and each named in words — the pills are the club
    // page's, at the row size.
    const pills = strips.first().locator("li");
    expect(await pills.count()).toBeGreaterThan(0);
    expect(await pills.count()).toBeLessThanOrEqual(5);
    await expect(pills.first()).toHaveAccessibleName(/^(Vitória|Empate|Derrota)$/);
  });

  test("the plot toggle is hidden while the forma is showing, since it governs nothing", async ({ page }) => {
    await expect(page.getByRole("button", { name: /linha|barras/i })).toBeVisible();

    await page.getByRole("button", { name: "Ver a forma" }).click();

    await expect(page.getByRole("button", { name: /linha|barras/i })).toHaveCount(0);
    // And the way back is still offered.
    await expect(page.getByRole("button", { name: "Ver a campanha" })).toBeVisible();
  });

  test("the column choice survives a reload", async ({ page }) => {
    await page.getByRole("button", { name: "Ver a forma" }).click();
    await expect(page.locator("table thead th").nth(3)).toHaveText("Forma");

    await page.reload();

    await expect(page.locator("table thead th").nth(3)).toHaveText("Forma");
  });

  test("choosing the forma does not change the campanha elsewhere", async ({ page }) => {
    // The whole reason this is a second preference rather than a third member
    // of `CampaignPlotKind`. That kind is global — #235 made the campanha one
    // mark across the Classificação, the Painel do clube and the Partida page
    // — so folding "forma" into it would put pill strips on the club page
    // directly above its own Últimos resultados: the same five results twice.
    //
    // Two hops rather than one: the campanha left the club page for the
    // Painel, which is where the line and the candles are now read together.
    await page.getByRole("button", { name: "Ver a forma" }).click();
    await expect(page.locator("table thead th").nth(3)).toHaveText("Forma");

    await page.locator("table tbody tr td:nth-child(2) a").first().click();
    await page.locator("main a[data-panel-link]").click();

    // Excluding the candles and the Perfil's scatter, which are the other two
    // `role="img"` drawings on that page.
    const campaign = page.locator(
      "main svg[role='img']:not([data-candles]):not([data-scatter-svg])",
    );
    await expect(campaign).toHaveCount(1);
    await expect(campaign).toHaveAttribute("aria-label", /^Campanha: /);
  });

  test("the leader is marked, and marked in text as well as in colour", async ({ page }) => {
    const cells = page.locator("table tbody tr td:first-child");

    // A disc, and only on the leader — the row above the G4's other three,
    // which carry the same rail and the same ink as each other.
    const discs = cells.locator("span.rounded-full");
    await expect(discs).toHaveCount(1);
    await expect(cells.first().locator("span.rounded-full")).toHaveText(/^1/);

    // Hue is not a channel: the rail three columns away already taught this
    // table that. The word is what reaches a screen reader, and the disc's
    // fill is what reaches a grayscale capture.
    await expect(cells.first()).toContainText("líder");
    const fill = await discs.evaluate((el) => getComputedStyle(el).backgroundColor);
    const page_bg = await page.locator("body").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(fill).not.toBe(page_bg);
  });

  test("shows the Série A column headers", async ({ page }) => {
    const headers = await page.locator("table thead th").allInnerTexts();

    expect(headers.map((header) => header.trim())).toEqual([
      "#", "CLUBE", "P", "CAMPANHA", "J", "V", "E", "D", "SG", "%",
    ]);
  });

  test("lists Corinthians and Coritiba as separate clubs", async ({ page }) => {
    // Regression: both report tla "COR" upstream. Keying club identity on the
    // abbreviation merged them into a single row.
    // Second element child of the club cell: the first is the crest wrapper,
    // which always renders even when a club has no crest, so the name is always
    // at position 2. The name itself is a link when the drill-down is enabled
    // and a span when it is not.
    const names = page.locator("table tbody tr td:nth-child(2) > :nth-child(2)");

    await expect(names.filter({ hasText: /^Corinthians$/ })).toHaveCount(1);
    await expect(names.filter({ hasText: /^Coritiba$/ })).toHaveCount(1);
  });

  test("uses the corrected club display names, not the upstream ones", async ({ page }) => {
    // Second element child of the club cell: the first is the crest wrapper,
    // which always renders even when a club has no crest, so the name is always
    // at position 2. The name itself is a link when the drill-down is enabled
    // and a span when it is not.
    const names = page.locator("table tbody tr td:nth-child(2) > :nth-child(2)");

    await expect(names.filter({ hasText: /^Atlético-MG$/ })).toHaveCount(1);
    await expect(names.filter({ hasText: /^Athletico-PR$/ })).toHaveCount(1);
    // The upstream shortNames these replace.
    await expect(names.filter({ hasText: /^Mineiro$/ })).toHaveCount(0);
    await expect(names.filter({ hasText: /^Paranaense$/ })).toHaveCount(0);
  });

  test("points are consistent with wins and draws for every club", async ({ page }) => {
    const rows = await page.locator("table tbody tr").all();

    for (const row of rows) {
      const cells = await row.locator("td").allInnerTexts();
      // 0 #, 1 Clube, 2 P, 3 Campanha, 4 J, 5 V, 6 E, 7 D, 8 SG, 9 %.
      const [, , points, , , wins, draws] = cells.map((cell) => cell.trim());

      expect(Number(points)).toBe(Number(wins) * 3 + Number(draws));
    }
  });

  test("goal difference is signed", async ({ page }) => {
    // Addressed by index rather than :last-child — aproveitamento sits after
    // SG, and :last-child would sample a percentage and match nothing.
    const values = await page.locator("table tbody tr td:nth-child(9)").allInnerTexts();

    for (const value of values) {
      expect(value.trim()).toMatch(/^[+-]?\d+$/);
    }
  });

  test("aproveitamento is the points taken as a whole percentage", async ({ page }) => {
    const rows = await page.locator("table tbody tr").all();

    expect(rows.length).toBe(20);
    for (const row of rows) {
      const cells = await row.locator("td").allInnerTexts();
      const [, , points, , played, , , , , share] = cells.map((cell) => cell.trim());

      // Derived rather than asserted against a value: the snapshot ages, so
      // the only stable claim is that the column agrees with the two numbers
      // beside it. Zero played would read as an em dash, and the frozen season
      // has none — which the played assertion is here to notice.
      expect(Number(played)).toBeGreaterThan(0);
      expect(share).toBe(`${Math.round((Number(points) * 100) / (Number(played) * 3))}%`);
    }
  });

  test("every club row draws its campanha", async ({ page }) => {
    // Addressed by index, not :last-child — the campanha column sits between P
    // and J, and :last-child would sample the goal-difference number.
    const sparklines = page.locator("table tbody tr td:nth-child(4) svg");

    await expect(sparklines).toHaveCount(20);
  });

  const plotToggle = (page: Page) =>
    page.getByRole("button", { name: /ver a campanha em (barras|linha)/i });

  const campaignCells = (page: Page) => page.locator("table tbody tr td:nth-child(4)");

  test("the campanha column starts as a line and the toggle turns it into bars", async ({
    page,
  }) => {
    // The kinds are told apart by the element each draws, not by a class: a
    // polyline and a set of rects is the whole difference, and asserting on
    // markup that has to exist for the mark to render at all cannot pass
    // against an unchanged page.
    await expect(campaignCells(page).first().locator("polyline")).toHaveCount(1);
    await expect(campaignCells(page).first().locator("rect")).toHaveCount(0);

    await plotToggle(page).click();

    await expect(campaignCells(page).first().locator("polyline")).toHaveCount(0);
    // One column per round played, so a count rather than a value — the frozen
    // snapshot ages and the round advances with it.
    expect(await campaignCells(page).first().locator("rect").count()).toBeGreaterThan(0);
  });

  test("every row changes together, since the column is one choice", async ({ page }) => {
    await plotToggle(page).click();

    const withBars = campaignCells(page).locator("rect").first();
    await expect(withBars).toBeVisible();

    for (let index = 0; index < 20; index += 1) {
      await expect(campaignCells(page).nth(index).locator("polyline")).toHaveCount(0);
    }
  });

  test("the choice survives a reload", async ({ page }) => {
    // It is held in localStorage, like the theme. A control that forgets on
    // every visit is a control the reader has to press every visit.
    await plotToggle(page).click();
    await page.reload();
    await expect(page.locator("table tbody tr")).toHaveCount(20);

    await expect(campaignCells(page).first().locator("rect").first()).toBeVisible();
    await expect(campaignCells(page).first().locator("polyline")).toHaveCount(0);
  });

  test("the toggle names the mark it switches to", async ({ page }) => {
    // The page shows which mark is on; the button has to say what pressing it
    // gets you, and has to change its mind once pressed.
    await expect(plotToggle(page)).toHaveAccessibleName(/em barras/i);
    await plotToggle(page).click();
    await expect(plotToggle(page)).toHaveAccessibleName(/em linha/i);
  });

  test("bars are stated in words too, exactly as the line is", async ({ page }) => {
    // The accessible name describes the campanha, not the drawing, so choosing
    // a different mark must not change what a screen reader is told.
    const svg = campaignCells(page).first().locator("svg");
    const asLine = await svg.getAttribute("aria-label");

    await plotToggle(page).click();

    expect(await svg.getAttribute("aria-label")).toBe(asLine);
    expect(asLine).toMatch(/^Campanha: \d+º na \d+ª rodada/);
  });

  test("the toggle does not scroll away with the table", async ({ page }) => {
    // It sits outside the Surface that scrolls horizontally, for the reason the
    // zone key does: on a narrow screen the Campanha column is one of the
    // columns that scrolls, so a control inside that container would leave the
    // reader looking at the mark with its own control off-screen.
    await page.setViewportSize(NARROW);

    const before = (await plotToggle(page).boundingBox())!;
    await page.locator("table").evaluate((table) => {
      const scroller = table.parentElement!;
      scroller.scrollLeft = scroller.scrollWidth;
    });
    const after = (await plotToggle(page).boundingBox())!;

    expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  });

  test("the campanha is stated in words as well as drawn", async ({ page }) => {
    // The drawing is unreadable to a screen reader and may not render at all
    // under forced colours, so the same fact has to exist as text.
    const first = page.locator("table tbody tr td:nth-child(4) svg").first();

    // Never assert a position or a round number: the snapshot ages and the
    // table reorders. The shape of the sentence is what is being fixed here.
    await expect(first).toHaveAttribute(
      "aria-label",
      /^Campanha: \d+º na \d+ª rodada, \d+º na \d+ª rodada/,
    );
  });

  test("first place is drawn above last place", async ({ page }) => {
    // The y axis is inverted, and getting that backwards is invisible unless
    // something checks it: a climbing line has to mean a climbing club.
    const yOfLastPoint = async (nth: number) => {
      const points = await page
        .locator("table tbody tr")
        .nth(nth)
        .locator("td:nth-child(4) svg polyline")
        .getAttribute("points");
      const pairs = (points ?? "").trim().split(" ");
      return Number(pairs[pairs.length - 1].split(",")[1]);
    };

    expect(await yOfLastPoint(0)).toBeLessThan(await yOfLastPoint(19));
  });

  test("each club row shows a crest", async ({ page }) => {
    const crests = page.locator("table tbody tr td:nth-child(2) img");

    await expect(crests).toHaveCount(20);
    await expect(crests.first()).toHaveAttribute("src", /crests\.football-data\.org\/\d+\.png/);
  });

  test("crests are decorative, not announced twice", async ({ page }) => {
    // The club name sits beside every crest, so describing the image would make
    // a screen reader say the club twice.
    for (const crest of await page.locator("table tbody tr td:nth-child(2) img").all()) {
      await expect(crest).toHaveAttribute("alt", "");
      await expect(crest).toHaveAttribute("aria-hidden", "true");
    }
  });

  test("crests load lazily so twenty rows do not block paint", async ({ page }) => {
    await expect(page.locator("table tbody tr td:nth-child(2) img").first()).toHaveAttribute(
      "loading",
      "lazy",
    );
  });

  test("no crest request carries a Referer to the provider's CDN", async ({ page }) => {
    // Crests are the one asset class this app still hotlinks — the stadium and
    // player photographs are vendored to our own origin precisely so a reader's
    // browsing does not reach a third party. Without this, every row tells the
    // CDN which page of this site is being read, twenty times per render.
    //
    // The attribute is asserted *and* the header is read off the wire: a policy
    // the browser does not honour would leave the attribute looking right.
    const referers: (string | undefined)[] = [];
    page.on("request", (request) => {
      if (/crests\.football-data\.org/.test(request.url())) {
        referers.push(request.headers()["referer"]);
      }
    });

    await page.reload();
    await expect(page.locator("table tbody tr td:nth-child(2) img")).toHaveCount(20);
    await expect(page.locator("table tbody tr td:nth-child(2) img").first()).toHaveAttribute(
      "referrerpolicy",
      "no-referrer",
    );

    expect(referers.length).toBeGreaterThan(0);
    expect(referers.filter(Boolean)).toEqual([]);
  });

  test("a CDN that stops answering leaves letters, not twenty broken images", async ({ page }) => {
    // `route.abort` is a faithful stub *here*, which is not true of every use of
    // `page.route` in this suite — see the note in CLAUDE.md about a stub that
    // could not reproduce an incomplete-request-accounting bug. The mechanism
    // under test is the image element's own `error` event, and it fires
    // identically for an aborted request, a 404 and a 503. The 503 shape is the
    // realistic one, so it is the one driven below.
    await page.route(/crests\.football-data\.org/, (route) =>
      route.fulfill({ status: 503, body: "" }),
    );
    await page.reload();

    const cells = page.locator("table tbody tr td:nth-child(2)");
    await expect(cells).toHaveCount(20);
    // Every crest is replaced, not merely the first: the failure this covers is
    // a CDN outage, which takes all twenty at once.
    await expect(page.locator("table tbody tr td:nth-child(2) img")).toHaveCount(0);

    const marks = cells.locator("span[aria-hidden='true']").filter({ hasText: /^[A-Z]{1,3}$/ });
    await expect(marks).toHaveCount(20);
    await expect(marks.first()).toHaveText(/^[A-Z]{1,3}$/);

    // It occupies the crest's box rather than collapsing the row — the reason
    // the fallback exists at all is that the slot should not look broken.
    const box = await marks.first().boundingBox();
    expect(box?.width).toBeCloseTo(18, 0);
    expect(box?.height).toBeCloseTo(18, 0);
  });

  /**
   * Scroll the table container fully right and report how far it moved.
   * The container is the table's parent — `Surface` supplies the
   * `overflow-x-auto` box the sticky columns are pinned against.
   */
  const scrollTableRight = (page: Page) =>
    page.locator("table").evaluate((table) => {
      const container = table.parentElement as HTMLElement;
      container.scrollLeft = container.scrollWidth;
      return container.scrollLeft;
    });

  /** Narrow enough that the table must scroll. On a desktop viewport it fits
   *  the container outright, sticky positioning never engages, and an
   *  assertion about frozen columns would pass without testing anything. */
  const NARROW = { width: 380, height: 800 };

  test("the club column stays put while the numbers scroll", async ({ page }) => {
    await page.setViewportSize(NARROW);

    const cells = page.locator("table tbody tr").first().locator("td");
    const leftOf = async (nth: number) => (await cells.nth(nth).boundingBox())!.x;

    const clubBefore = await leftOf(1);
    const pointsBefore = await leftOf(2);

    expect(await scrollTableRight(page)).toBeGreaterThan(0);

    // Clube held its ground; the first number column slid away beneath it.
    expect(await leftOf(1)).toBeCloseTo(clubBefore, 0);
    expect(await leftOf(2)).toBeLessThan(pointsBefore);
  });

  test("the frozen columns stay flush against each other", async ({ page }) => {
    await page.setViewportSize(NARROW);
    await scrollTableRight(page);

    // Once pinned, Clube sits at a hard-coded offset that has to equal the
    // width of the position column. Change one without the other and the two
    // overlap or leave a gap — unscrolled they look fine either way, because
    // ordinary table layout puts them adjacent regardless.
    const cells = page.locator("table tbody tr").first().locator("td");
    const position = (await cells.nth(0).boundingBox())!;
    const club = (await cells.nth(1).boundingBox())!;

    expect(club.x).toBeCloseTo(position.x + position.width, 0);
  });

  test("the zone rail scrolls with the club, not away from it", async ({ page }) => {
    // The band rail rides on the position cell rather than the row: a row
    // scrolls, so a rail drawn on it would vanish under the frozen columns.
    await page.setViewportSize(NARROW);
    await scrollTableRight(page);

    const first = page.locator("table tbody tr").first().locator("td").first();

    await expect(first).toHaveCSS("border-left-width", "2px");
    // Still inside the visible box rather than scrolled off to its left.
    const container = (await page.locator("table").locator("..").boundingBox())!;
    const rail = (await first.boundingBox())!;
    expect(rail.x).toBeGreaterThanOrEqual(container.x - 1);
  });

  /**
   * The signs that the table goes on past the screen's right edge.
   *
   * Every assertion here is taken at NARROW *and* checked absent on a desktop
   * that fits the whole table, because the failure worth catching runs both
   * ways: a hint that never shows is the bug this exists for, and a hint that
   * always shows says "there is more" about a table with nothing hidden.
   */
  const fade = (page: Page) => page.locator("[data-scroll-fade]");
  const more = (page: Page) => page.locator("[data-scroll-more]");
  const WIDE = { width: 1280, height: 800 };

  test("a narrow table says there are more columns, until the reader reaches them", async ({ page }) => {
    await page.setViewportSize(NARROW);

    await expect(fade(page)).toHaveCSS("opacity", "1");
    await expect(more(page)).toBeVisible();

    await scrollTableRight(page);

    await expect(fade(page)).toHaveCSS("opacity", "0");
    await expect(more(page)).toBeHidden();
  });

  test("a table that fits draws no hint and adds no tab stop", async ({ page }) => {
    await page.setViewportSize(WIDE);
    const scroller = page.locator("table").locator("..");

    // Precondition, or every assertion below passes for the wrong reason.
    expect(
      await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await expect(fade(page)).toHaveCSS("opacity", "0");
    await expect(more(page)).toBeHidden();
    await expect(scroller).not.toHaveAttribute("tabindex");
    await expect(scroller).not.toHaveAttribute("role");
  });

  test("the chevron brings the next column into view without skipping one", async ({ page }) => {
    // The step has to be the width *beside* the frozen columns, not the box's:
    // the numbers scroll under Clube, so a step sized to the box carries the
    // column cut off at the right edge straight past the frozen edge unseen.
    await page.setViewportSize(NARROW);
    await page.emulateMedia({ reducedMotion: "reduce" });

    const scroller = page.locator("table").locator("..");
    const cutOff = await scroller.evaluate((el) => {
      const right = el.getBoundingClientRect().left + el.clientWidth;
      const headers = [...el.querySelectorAll("thead th")];
      return headers.findIndex((th) => th.getBoundingClientRect().right > right + 1);
    });
    expect(cutOff).toBeGreaterThan(1);

    await more(page).click();
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

    const placed = await scroller.evaluate((el, index) => {
      const headers = [...el.querySelectorAll("thead th")];
      const frozenRight = headers[1].getBoundingClientRect().right;
      const visibleRight = el.getBoundingClientRect().left + el.clientWidth;
      const th = headers[index].getBoundingClientRect();
      return { left: th.left, right: th.right, frozenRight, visibleRight };
    }, cutOff);

    expect(placed.left).toBeGreaterThanOrEqual(placed.frozenRight - 1);
    expect(placed.right).toBeLessThanOrEqual(placed.visibleRight + 1);
  });

  test("a press on the column under the fade reaches the cell, not the fade", async ({ page }) => {
    await page.setViewportSize(NARROW);
    const box = (await fade(page).boundingBox())!;

    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("td, th")?.tagName ?? null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );

    expect(hit).toBe("TD");
  });

  test("the frozen columns cast a shadow only once the numbers have moved", async ({ page }) => {
    // A pseudo-element's opacity, read off the page: this is a named-group
    // variant stacked on `after:`, and a Tailwind class that compiles is not a
    // Tailwind class that applies.
    await page.setViewportSize(NARROW);
    const shadow = () =>
      page
        .locator("table tbody tr")
        .first()
        .locator("td")
        .nth(1)
        .evaluate((cell) => getComputedStyle(cell, "::after").opacity);

    expect(await shadow()).toBe("0");
    await scrollTableRight(page);
    await expect.poll(shadow).toBe("1");
  });

  test("a keyboard reader can reach the hidden columns", async ({ page }) => {
    // The chevron is hidden from assistive technology on purpose; the scroller
    // itself is the keyboard path, and it scrolls both ways.
    await page.setViewportSize(NARROW);
    const scroller = page.getByRole("region", { name: "Classificação" });

    // ArrowRight, not End: End scrolls in the block direction, and this
    // scroller overflows only inline — the first version pressed End and
    // measured a scroll that could never happen.
    await scroller.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });

  test("the frozen columns leave the numbers most of a narrow screen", async ({ page }) => {
    // Clube is frozen, so its width is taken off the viewport permanently
    // rather than scrolling away — which makes it the one column that must
    // never absorb the table's `min-w` surplus. Auto layout hands surplus to
    // the widest column, and that was this one: 219px against 137px of content
    // at 360dp, leaving 59px of a 326px container for all seven data columns.
    //
    // Proportional rather than a pixel count, because the club names, the
    // crest and the font all legitimately move this number around. The
    // regression it catches is not subtle: it halves this ratio.
    //
    // **Measured at 380 alone for as long as it existed**, and 380 is where the
    // pair is roomiest of the phone widths the guide names: 0.646 there against
    // **0.781 at 320**, read off production at `e4bee8a`. The pair's content is
    // a fixed ~223px however narrow the screen, so the ratio only rises as the
    // viewport falls — the one width this spec skipped was the one that broke.
    // The state gives way below 360 (`STATE_LABEL`), which is what brings 320
    // back under the line.
    for (const width of [320, 360, 375, NARROW.width]) {
      await page.setViewportSize({ width, height: NARROW.height });

      const geometry = await page.locator("table").evaluate((table) => {
        const container = table.parentElement as HTMLElement;
        const headers = [...table.querySelectorAll("thead th")];
        const frozen = headers
          .slice(0, 2)
          .reduce((total, th) => total + th.getBoundingClientRect().width, 0);
        return { frozen, available: container.clientWidth };
      });

      expect(
        geometry.frozen / geometry.available,
        `the frozen pair takes ${geometry.frozen.toFixed(0)} of ${geometry.available}px at ${width}px`,
      ).toBeLessThan(0.7);
    }
  });

  test("no club name wraps to a second line", async ({ page }) => {
    // The guard above pushes the Clube column down onto its own minimum, and a
    // table column's minimum is the widest *unbreakable* run — so without
    // `whitespace-nowrap` the browser satisfies it by breaking "Vasco da Gama"
    // and dropping the state onto a second line, taking 12 of 20 rows from
    // 37px to 57px. That reads as a *narrower* column to anything measuring
    // width alone, which is exactly how it survived being measured here once
    // already. Height is what tells the truth, so height is what is asserted.
    await page.setViewportSize(NARROW);

    const heights = await page
      .locator("table tbody tr td:nth-child(2)")
      .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().height));

    expect(heights).toHaveLength(20);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  });

  test("the campanha column is no wider than the mark it holds", async ({ page }) => {
    // The other half of the surplus story above. Pinning Clube to its content
    // width moves the table's surplus to the next widest column, which is this
    // one — and unlike a tally, nothing inside it grows to fill the space, so
    // the sparkline stayed 72px and the blank opened up to its right: 164px of
    // column around a 72px mark at 1280px, read as a hole between Campanha and
    // J rather than as spacing.
    //
    // Measured as the gap to the next column rather than as a column width,
    // because that is the thing a reader sees. Only the cell's own padding
    // belongs there; the regression put seven times that in.
    await page.setViewportSize({ width: 1280, height: 800 });

    // Through the campanha cell, never `row.locator("svg").first()`. The row's
    // first svg was the sparkline only while the sparkline was the row's only
    // drawing; the variação put an 8px triangle in the first cell and this
    // began measuring the gap from *that* to J — a real failure, on a spec
    // about a column it no longer looked at. Same narrowing the Painel's
    // scatter forced on `data-scatter-svg`.
    const row = page.locator("table tbody tr").first();
    const mark = (await row.locator("td:nth-child(4) svg").first().boundingBox())!;
    const played = (await row.locator("td").nth(4).boundingBox())!;

    expect(played.x - (mark.x + mark.width)).toBeLessThan(32);
  });

  const movementMarks = (page: Page) =>
    page.locator("table tbody tr td:first-child svg[data-movement]");

  test("every row carries a variação, or no row does", async ({ page }) => {
    // All-or-nothing rather than a count, because both states are correct and
    // which one is showing depends on the snapshot: before the second round
    // there is no previous round to compare against and the column is properly
    // empty. What must never happen is *some* rows having one — that is a
    // lookup keyed on something the rows do not all carry, and it looks like
    // fourteen clubs standing still.
    const rows = await page.locator("table tbody tr").count();
    const marks = await movementMarks(page).count();

    expect(rows).toBe(20);
    expect([0, rows]).toContain(marks);
  });

  test("the variação says which way in its shape, not only in its colour", async ({ page }) => {
    // A climb and a fall have to be two marks in grayscale, to a red/green
    // colourblind reader and in forced-colours mode — the single-channel
    // failure the zone rail had to break a border style to escape. Here the
    // direction has a shape, so the geometry is what is asserted; the tones
    // agree with it and are not carrying it.
    const geometry = await movementMarks(page).evaluateAll((marks) => {
      const byDirection: Record<string, Set<string>> = {};
      for (const mark of marks) {
        const direction = (mark as SVGElement).dataset.movement!;
        const path = mark.querySelector("path")!.getAttribute("d")!;
        (byDirection[direction] ??= new Set()).add(path);
      }
      return Object.fromEntries(
        Object.entries(byDirection).map(([k, v]) => [k, [...v]]),
      );
    });

    // One geometry per direction, and never one shared between two of them.
    const drawn = Object.values(geometry).flat();
    for (const paths of Object.values(geometry)) expect(paths).toHaveLength(1);
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  test("every place climbed is a place another club fell", async ({ page }) => {
    // Positions at a round are a permutation, so the two totals agree exactly.
    // Read off the words each row says rather than off the glyphs, which is
    // what makes this end-to-end: it fails if the marks are keyed to the wrong
    // clubs, or measured against the wrong round, or read from a table other
    // than the campanha the row draws beside them — none of which any per-row
    // assertion can see, because every row looks plausible on its own.
    const said = await page
      .locator("table tbody tr td:first-child")
      .evaluateAll((cells) => cells.map((cell) => cell.textContent!));

    const total = (verb: string) =>
      said.reduce((sum, row) => {
        const found = row.match(new RegExp(`${verb} (\\d+) posi`));
        return sum + (found ? Number(found[1]) : 0);
      }, 0);

    expect(total("subiu")).toBe(total("caiu"));
  });

  test("a split has no variação either", async ({ page }) => {
    // Casa and Fora re-rank the division over a subset of the fixtures, so a
    // movement carried over from the whole-season campanha would describe a
    // different table from the one the row is in — the same reason the leader
    // disc, the rails and the mark column all go. #248 shipped having asked
    // three of those five, which is how the wrong two survive.
    await side(page, "Casa").click();
    await expect(movementMarks(page)).toHaveCount(0);

    await side(page, "Fora").click();
    await expect(movementMarks(page)).toHaveCount(0);

    // And it comes back, so the suppression is a condition rather than a
    // one-way door.
    await side(page, "Completa").click();
    await expect(movementMarks(page)).toHaveCount(20);
  });

  const zoneKey = (page: Page) =>
    page.getByRole("list", { name: /legenda das zonas/i });

  test("the zone rail has a key naming every band", async ({ page }) => {
    // The rail existed for months with nothing on the page saying what any
    // colour meant; the only explanation was a comment in the source. Four
    // bands now, not two — a band added to `ZONES` without a line here is a
    // mark on the page nothing accounts for.
    const key = zoneKey(page);

    await expect(key.getByRole("listitem")).toHaveCount(4);
    await expect(key).toContainText("G4");
    await expect(key).toContainText("Libertadores");
    await expect(key).toContainText("G5");
    await expect(key).toContainText("Pré-Libertadores");
    await expect(key).toContainText("G11");
    await expect(key).toContainText("Sul-Americana");
    await expect(key).toContainText("Z4");
    await expect(key).toContainText("Rebaixamento");
  });

  test("each band draws a rail of its own, and the row line stays solid", async ({ page }) => {
    // Measured in the page rather than read off a class list: the broken rail
    // is an arbitrary property, and a Tailwind class that compiles is not a
    // Tailwind class that applies. The last assertion is the one that catches
    // `border-dashed` — the whole-element utility, which would dash ROW_LINE's
    // 1px top border across every cell in the table rather than just the rail.
    const railAt = (position: number) =>
      page
        .locator("table tbody tr")
        .nth(position - 1)
        .locator("td")
        .first()
        .evaluate((cell) => {
          const style = getComputedStyle(cell);
          return {
            colour: style.borderLeftColor,
            side: style.borderLeftStyle,
            row: style.borderTopStyle,
          };
        });

    const [g4, g5, g11, middle, z4] = await Promise.all(
      [1, 5, 6, 13, 20].map((position) => railAt(position)),
    );

    // Three hues carry Libertadores, Sul-Americana and rebaixamento.
    expect(new Set([g4.colour, g11.colour, z4.colour]).size).toBe(3);
    // The pré-Libertadores band is the Libertadores hue, broken: the same
    // competition, not yet in it, on a channel that survives grayscale.
    expect(g5.colour).toBe(g4.colour);
    expect(g4.side).toBe("solid");
    expect(g5.side).toBe("dashed");
    expect(g5.row).toBe("solid");
    // 12th to 16th qualify for nothing, and keep the 2px of transparent rail
    // that lines every position cell's text up with every other.
    expect(middle.colour).toBe("rgba(0, 0, 0, 0)");
  });

  test("the key says which positions each zone covers, not just its colour", async ({ page }) => {
    // The rail is a border colour and nothing else, so hue is its only
    // channel — worthless to a red/green-colourblind reader and in any
    // grayscale capture. Naming the positions puts the same fact on the
    // position column, which every reader has. Asserted on text alone, since
    // that is precisely the half that survives without colour.
    const items = await zoneKey(page).getByRole("listitem").allInnerTexts();

    expect(items).toHaveLength(4);
    expect(items.find((item) => item.includes("G4"))).toMatch(/primeiras/i);
    expect(items.find((item) => item.includes("G5"))).toMatch(/quinta/i);
    expect(items.find((item) => item.includes("G11"))).toMatch(/sexta.*décima primeira/i);
    expect(items.find((item) => item.includes("Z4"))).toMatch(/últimas/i);

    // Counted in from the ends rather than written as ordinals: Z4 is derived
    // from the row count, so a hard-coded "17º ao 20º" would go quietly wrong
    // if the division ever changed size. See CONTEXT.md, G4 / Z4.
    expect(items.join(" ")).not.toMatch(/\d+\s*º/);
  });

  test("the key does not scroll away with the table", async ({ page }) => {
    // The table sits in a horizontally scrolling Surface. A key placed inside
    // it slides off to the left on exactly the narrow screen where a reader
    // needs it — and looks perfect on a desktop, where the table never
    // scrolls at all.
    await page.setViewportSize(NARROW);

    const key = zoneKey(page);
    const before = (await key.boundingBox())!;

    expect(await scrollTableRight(page)).toBeGreaterThan(0);

    const after = (await key.boundingBox())!;
    expect(after.x).toBeCloseTo(before.x, 0);
    expect(after.x).toBeGreaterThanOrEqual(0);
    expect(after.x + after.width).toBeLessThanOrEqual(NARROW.width + 1);
  });
});
