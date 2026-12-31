/**
 * PRD §8 functional acceptance against the RTL stub fixture pack (build output +
 * service worker). Device TTS voices are absent in headless Chromium, which also
 * exercises the "no voice installed" path.
 */
import { expect, type Page, test } from "@playwright/test";

const HELLO_FORMAL = "سلامو";
const HELLO_CASUAL = "سلو";

async function open(page: Page, tab = "learn") {
  await page.goto(`./#${tab}`);
  await expect(page.locator(".app-header")).toBeVisible();
}

/** Completed lesson ids as stored in IndexedDB (idb-keyval's default store). */
function savedCompletions(page: Page) {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open("keyval-store");
        req.onsuccess = () => {
          const get = req.result
            .transaction("keyval")
            .objectStore("keyval")
            .get("yan:pack:fixture-rtl-stub");
          get.onsuccess = () => resolve(get.result?.completedLessonIds ?? []);
        };
      }),
  );
}

async function setContext(page: Page, label: string, option: string) {
  await page.locator(".app-header").getByLabel(label).selectOption({ label: option });
}

test("renders pack text with lang/dir from pack data (RTL fixture)", async ({ page }) => {
  await open(page, "use");
  await page.getByRole("button", { name: /Order a drink/ }).click();
  const native = page.locator(".phrase-native .native").first();
  await expect(native).toHaveAttribute("dir", "rtl");
  await expect(native).toHaveAttribute("lang", "x-stub");
  await expect(native).toHaveText(HELLO_FORMAL);
  await expect(page.getByText("Unverified").first()).toBeVisible();
});

test("context toggle updates scripts, builders, search, and audio source", async ({ page }) => {
  await open(page, "use");
  const builder = page.locator("[data-builder-id='b.want']");
  await expect(builder.locator(".phrase-native")).toHaveText("قهوا ورید");
  await expect(builder.locator("[data-audio-source]")).toHaveAttribute(
    "data-audio-source",
    "bundled",
  );

  await setContext(page, "Formality", "Casual");
  await expect(builder.locator(".phrase-native")).toHaveText("قهوا رید");
  await expect(builder.locator(".phrase-gloss")).toHaveText("want coffee");
  // The pregenerated clip was synthesised from the formal frame, so casual falls back.
  await expect(builder.locator("[data-audio-source]")).toHaveAttribute(
    "data-audio-source",
    "device",
  );

  await page.getByRole("button", { name: /Order a drink/ }).click();
  await expect(page.locator(".step .phrase-native").first()).toHaveText(HELLO_CASUAL);

  // Partial match (§5): formal + group has an exact variant; casual + group falls back to casual.
  await setContext(page, "Talking to", "A group");
  await expect(page.locator(".step .phrase-native").first()).toHaveText(HELLO_CASUAL);
  await setContext(page, "Formality", "Formal");
  await expect(page.locator(".step .phrase-native").first()).toHaveText("سلامون");

  await page.getByRole("button", { name: "Search" }).click();
  await page.getByLabel(/Search phrases/).fill("hello");
  await expect(page.locator(".card .phrase-native").first()).toHaveText("سلامون");
});

test("builder: pregenerated combo plays bundled; other combos are labelled fallback", async ({
  page,
}) => {
  await open(page, "use");
  const builder = page.locator("[data-builder-id='b.want']");
  await expect(builder.getByText("Practice audio")).toBeVisible();
  await builder.getByRole("combobox").selectOption({ label: "tea — chay" });
  await expect(builder.locator(".phrase-native")).toHaveText("چای ورید");
  await expect(builder.getByText("Fallback voice")).toBeVisible();
});

test("lesson drills need explicit answers; completion persists", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Start: / }).click();
  const finish = page.getByRole("button", { name: /Answer all 1 drills/ });
  await expect(finish).toBeDisabled();
  await page.getByRole("group", { name: "Answer choices" }).getByRole("button").first().click();
  await expect(page.locator(".outcome")).toBeVisible();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText("Lesson complete.")).toBeVisible();
  await expect.poll(() => savedCompletions(page)).toEqual(["l.1"]);
  await page.reload();
  await expect(page.getByText("1 of 8 lessons complete")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Continue: / })).toBeVisible();
});

test("linguist depth is behind an optional expandable", async ({ page }) => {
  await open(page);
  await page.locator(".lesson-row", { hasText: "Voiced vs voiceless" }).click();
  const details = page.locator("details.linguist");
  await expect(details.getByText("Final devoicing")).toBeHidden();
  await details.locator("summary").click();
  await expect(details.getByText("Final devoicing")).toBeVisible();
});

test("Show-to-Local opens full screen and exits with one tap or Escape", async ({ page }) => {
  await open(page, "use");
  await page.getByRole("button", { name: "please point" }).click();
  const dialog = page.getByRole("dialog", { name: "Show to local" });
  await expect(dialog.locator(".show-local-text")).toHaveText("نشون");
  await expect(dialog.locator(".show-local-text")).toHaveAttribute("dir", "rtl");
  await dialog.getByRole("button", { name: /Close/ }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: /Order a drink/ }).click();
  await page
    .getByRole("button", { name: /^Show “hello/ })
    .first()
    .click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("search matches native, romanization, informal spellings, and gloss", async ({ page }) => {
  await open(page, "search");
  const input = page.getByLabel(/Search phrases/);
  for (const [query, gloss] of [
    ["قهوا", "coffee"],
    ["qahwa", "coffee"],
    ["koo", "where"],
    ["sold", "sold out"],
  ] as const) {
    await input.fill(query);
    await expect(page.locator(".card .phrase-gloss").first()).toHaveText(gloss);
  }
});

test("scratchpad shows a plain notice when no device voice exists", async ({ page }) => {
  await open(page, "search");
  await expect(page.getByText(/No offline Stubbish \(fixture\) voice/)).toBeVisible();
});

test("works offline after install: navigate, audio, search, Show-to-Local", async ({
  page,
  context,
}) => {
  await open(page);
  // Prompt-mode SW: the first install takes control on the next load.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Learn" })).toBeVisible();

  await page.getByRole("button", { name: "Use" }).click();
  await page.getByRole("button", { name: /Order a drink/ }).click();
  const hello = page.locator("[data-entry-id='x.hello']").first();
  await hello.locator("[data-audio-source='recording']").click();
  await expect(hello.locator(".audio-message")).toBeEmpty();
  const clipOk = await page.evaluate(async () => {
    const res = await fetch("packs/fixture-rtl-stub/audio/hello.mp3");
    return res.ok && (await res.blob()).size > 0;
  });
  expect(clipOk).toBe(true);

  await hello.getByRole("button", { name: /^Show/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Search" }).click();
  await page.getByLabel(/Search phrases/).fill("coffee");
  await expect(page.locator(".card .phrase-gloss").first()).toHaveText("coffee");
});

test("reset keeps Settings mounted and confirms the result", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^Start: / }).click();
  await page.getByRole("group", { name: "Answer choices" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Reset this pack" }).click();
  await expect(page.getByText("Progress reset.")).toBeVisible();
  await page.getByRole("button", { name: "Learn" }).click();
  await expect(page.getByText("0 of 8 lessons complete")).toBeVisible();
});

test("recordings are labelled and credited (amendment A4)", async ({ page }) => {
  await open(page, "use");
  await page.getByRole("button", { name: /Order a drink/ }).click();
  const hello = page.locator("[data-entry-id='x.hello']").first();
  await expect(hello.getByText("Native speaker")).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  const credits = page
    .getByRole("region", { name: "Audio credits" })
    .or(page.locator("section", { hasText: "Audio credits" }));
  await expect(credits.getByRole("link", { name: "Fixture Speaker" })).toBeVisible();
  await expect(credits.getByRole("link", { name: "CC0" })).toBeVisible();
});

test("honesty: no comprehension claim anywhere in the UI", async ({ page }) => {
  for (const tab of ["learn", "use", "search", "settings"]) {
    await open(page, tab);
    await expect(page.locator("body")).not.toContainText(/80\s*%\s*comprehension/i);
  }
});
