import { expect, test, type Page } from "@/tests/e2e/clock";
import { readMatches, serveMatches, unplayRound } from "@/tests/e2e/matches-payload";

/**
 * The heading naming what this page is about.
 *
 * Scoped to `main` because the rodapé carries an `sr-only` level-2 heading of
 * its own on every page, and the player card another — an unscoped
 * `getByRole("heading", { level: 2 })` resolves to two elements and fails
 * strict mode. These specs were unambiguous only until the page grew a second
 * top-level section, which is the accident the scope removes.
 */
const pageHeading = (page: Page) => page.getByRole("main").getByRole("heading", { level: 2 });

const goToRounds = async (page: Page) => {
  await page.getByRole("link", { name: /^Jogos/ }).click();
  await expect(page.getByRole("combobox", { name: "Rodada" })).toBeVisible();
};

const currentRound = async (page: Page) =>
  Number(await page.getByRole("combobox", { name: "Rodada" }).inputValue());

test.describe("Jogos", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await goToRounds(page);
  });

  test("opens on a round that has fixtures", async ({ page }) => {
    const round = await currentRound(page);

    expect(round).toBeGreaterThan(0);
    await expect(pageHeading(page)).toHaveText(`${round}ª rodada`);
    expect(await page.locator("main ul > li").count()).toBeGreaterThan(0);
  });

  test("offers every round of the season", async ({ page }) => {
    const options = await page.getByRole("combobox", { name: "Rodada" }).locator("option").count();

    // A 20-club round robin is 38 rounds.
    expect(options).toBe(38);
  });

  /**
   * Both stepper specs pick their own round rather than starting from whatever
   * the page opened on, and that is not tidiness — it is the only shape of the
   * test that cannot go red on a day nobody changed anything.
   *
   * **The round the page opens on is computed on the SERVER**, by
   * `currentRound(matches, Date.now())` in `server.ts`, and shipped as a field
   * of `/api/matches`. The suite's clock fixture freezes the *browser's* clock
   * to `SNAPSHOT_DATE`; it cannot reach a Node process, so this one value is
   * the real wall clock reading a frozen snapshot — and it drifts as the
   * snapshot ages. `currentRound` answers "the earliest unconcluded fixture
   * whose kickoff is still ahead", so as the seed's unplayed rounds slip into
   * the past the answer climbs, reaches the **last** round of the season, and
   * sits there until that one passes too. On the last round the next control is
   * rightly disabled, and `before + 1` is a round that does not exist.
   *
   * That is exactly what took `main` red on 2026-11-29 (run 46320040288, both
   * projects): the snapshot is `2026-10-12`, the server answered **38**, and
   * the click waited 30s on a disabled button. It was green again by
   * 2026-12-02 with nothing fixed, because round 38's own kickoff had passed
   * and the answer fell back to 30 — a window, not a one-off, and it reopens
   * on the next snapshot that outlives its own fixtures.
   *
   * So these two are about the **control**, which behaves the same at every
   * round, and the two specs below already pin what it does at each end.
   */
  test("the next control advances one round", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("2");
    const before = await currentRound(page);
    await page.getByRole("button", { name: "Próxima rodada" }).click();

    expect(await currentRound(page)).toBe(before + 1);
    await expect(pageHeading(page)).toHaveText(`${before + 1}ª rodada`);
  });

  test("the previous control goes back one round", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("2");
    const before = await currentRound(page);
    await page.getByRole("button", { name: "Rodada anterior" }).click();

    expect(await currentRound(page)).toBe(before - 1);
    await expect(pageHeading(page)).toHaveText(`${before - 1}ª rodada`);
  });

  test("selecting a round from the list jumps to it", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("1");

    await expect(pageHeading(page)).toHaveText("1ª rodada");
    expect(await page.locator("main ul > li").count()).toBeGreaterThan(0);
  });

  test("the previous control is disabled on the first round", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("1");

    await expect(page.getByRole("button", { name: "Rodada anterior" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Próxima rodada" })).toBeEnabled();
  });

  test("the next control is disabled on the last round", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("38");

    await expect(page.getByRole("button", { name: "Próxima rodada" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Rodada anterior" })).toBeEnabled();
  });

  test("an early round shows finished matches with scores", async ({ page }) => {
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("1");

    const fixtures = page.locator("main ul > li");
    await expect(fixtures.first()).toContainText("Encerrado");
    // A finished fixture renders "home N × N away", not a bare "×".
    await expect(fixtures.first()).toContainText(/\d+\s*×\s*\d+/);
  });

  test("a late round shows unplayed fixtures without scores", async ({ page }) => {
    // Produced: a finished season's last round is as played as its first.
    const body = await readMatches(page);
    unplayRound(body, 38);
    await serveMatches(page, body);
    await page.goto("/");
    await goToRounds(page);

    await page.getByRole("combobox", { name: "Rodada" }).selectOption("38");

    await expect(page.locator("main ul > li").first()).toContainText("A realizar");
  });

  test("the nav entry always lands on the current round", async ({ page }) => {
    // /jogos means "whatever is current", so the menu is a fixed destination
    // rather than a way back to the round you were last looking at. That is
    // what Back is for — see the routing spec.
    const current = await currentRound(page);
    await page.getByRole("combobox", { name: "Rodada" }).selectOption("3");
    await expect(page).toHaveURL(/\/jogos\/3$/);

    await page.getByRole("link", { name: /^Classificação/ }).click();
    await goToRounds(page);

    await expect(page).toHaveURL(/\/jogos$/);
    await expect(pageHeading(page)).toHaveText(`${current}ª rodada`);
  });
});
