import { expect, test, type Page } from "@playwright/test";

// Mock mode, fake camera and mic (see playwright.config.ts).

async function startCooking(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /scrambled eggs/i })).toBeVisible();
  await expect(page.getByText("2 eggs")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("heading", { name: "Before we start" })).toBeVisible();
  const accept = page.getByRole("button", { name: "I understand, start" });
  await expect(accept).toBeDisabled();
  await page.getByText("I am 18 or older").click();
  await expect(accept).toBeEnabled();
  await accept.click();

  // The first fake-camera start in a fresh browser can take several seconds.
  await expect(page.locator("main[data-stage='gather']")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("status")).toHaveAttribute("data-status", "live");
}

const stageOf = (page: Page) => page.locator("main").getAttribute("data-stage");

test("consent copy matches the spec word for word", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click();
  for (const text of [
    "Your camera and microphone are sent live to Google's Gemini service so the coach can see and hear you. This app runs on Google's free tier, which means Google can use what you send to improve its products. Don't show or say anything private.",
    "This app is for adults, 18 or older.",
    "Keep your phone away from heat and splatter.",
    "The coach does not watch for fire or injury. You are in charge of your kitchen. Never leave a hot pan unattended.",
    "The coach can be wrong. Before you eat, check for yourself that no liquid egg remains.",
  ]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
});

test("opening /cook directly goes back to Welcome", async ({ page }) => {
  await page.goto("/cook");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("tap Next through all six stages to Done, then End", async ({ page }) => {
  await startCooking(page);
  await page.evaluate(() => window.__fakeLive!.setAutoAdvance(false));

  const steps: Array<[label: string, next: string]> = [
    ["I have everything", "whisk"],
    ["Eggs are whisked", "move_phone"],
    ["Phone is in place", "melt_butter"],
    ["Butter is melted", "cook"],
    ["No liquid egg left", "review"],
  ];
  for (const [label, next] of steps) {
    await page.waitForTimeout(1600); // the double-advance guard
    await page.getByRole("button", { name: label }).click();
    await expect(page.locator(`main[data-stage='${next}']`)).toBeVisible();
  }
  await expect(page.getByText("Check that no liquid egg remains.", { exact: true })).toBeVisible();

  // Let the fake coach finish its review so the Done screen has something to show.
  await expect(page.getByTestId("caption")).toContainText("a little sooner", { timeout: 10_000 });
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Finish" }).click();

  await expect(page.getByRole("heading", { name: "You made scrambled eggs." })).toBeVisible();
  await expect(page.getByTestId("review-lines")).toContainText("Next time, take the pan off the heat a little sooner.");

  const texts = await page.evaluate(() => window.__fakeLive!.stats.texts);
  expect(texts.at(-1)).toBe("[APP] The user ended the session. Say a short goodbye.");
  expect(texts.filter((t) => t.includes("Current stage")).length).toBeGreaterThanOrEqual(6);

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("a double tap moves one stage, not two", async ({ page }) => {
  await startCooking(page);
  await page.evaluate(() => window.__fakeLive!.setAutoAdvance(false));
  await page.waitForTimeout(300);
  const next = page.getByTestId("next");
  await next.click();
  await next.click();
  await page.waitForTimeout(300);
  expect(await stageOf(page)).toBe("whisk");
});

test("the fake coach advances a stage by itself and stale calls are rejected", async ({ page }) => {
  await startCooking(page);
  await expect(page.getByTestId("caption")).toContainText("coach", { timeout: 5000 });
  await expect(page.locator("main[data-stage='whisk']")).toBeVisible({ timeout: 15_000 });

  await page.evaluate(() => window.__fakeLive!.callNextStage("gather"));
  await page.waitForTimeout(200);
  expect(await stageOf(page)).toBe("whisk");
  const responses = await page.evaluate(() => window.__fakeLive!.stats.toolResponses);
  expect(responses.at(-2)).toMatchObject({ ok: true, current_stage: "whisk" });
  expect(responses.at(-1)).toEqual({
    ok: false,
    current_stage: "whisk",
    instruction: "The app is already on stage whisk. Continue coaching that stage.",
  });
});

test("frames and mic audio reach the session; mute keeps captions", async ({ page }) => {
  await startCooking(page);
  await expect
    .poll(() => page.evaluate(() => window.__fakeLive!.stats.frames), { timeout: 8000 })
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() => page.evaluate(() => window.__fakeLive!.stats.audioChunks), { timeout: 8000 })
    .toBeGreaterThan(5);

  // Never more than one frame per second.
  const before = await page.evaluate(() => window.__fakeLive!.stats.frames);
  await page.waitForTimeout(3000);
  const after = await page.evaluate(() => window.__fakeLive!.stats.frames);
  expect(after - before).toBeLessThanOrEqual(4);

  const mute = page.getByTestId("mute");
  await mute.click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Voice is off. Captions stay on.")).toBeVisible();
  await expect(page.getByTestId("caption")).not.toHaveText("Your coach will speak in a moment.");
});

test("a dropped connection shows Reconnecting, then recovers on the same stage", async ({ page }) => {
  await startCooking(page);
  await page.evaluate(() => window.__fakeLive!.setAutoAdvance(false));
  await page.waitForTimeout(300);
  await page.getByTestId("next").click();
  await expect(page.locator("main[data-stage='whisk']")).toBeVisible();

  await page.evaluate(() => {
    window.__fakeLive!.failNextConnects(2);
    window.__fakeLive!.drop();
  });
  const status = page.getByTestId("status");
  await expect(status).toHaveAttribute("data-status", "reconnecting");
  await expect(status).toContainText("Reconnecting");

  // Still usable while the coach is away.
  await page.waitForTimeout(1600); // the double-advance guard
  await page.getByTestId("next").click();
  await expect(page.locator("main[data-stage='move_phone']")).toBeVisible();

  await expect(status).toHaveAttribute("data-status", "live", { timeout: 10_000 });
  expect(await stageOf(page)).toBe("move_phone");
});

test("three failed reconnects show Connection lost with a working Retry", async ({ page }) => {
  await startCooking(page);
  await page.evaluate(() => {
    window.__fakeLive!.setAutoAdvance(false);
    window.__fakeLive!.failNextConnects(3);
    window.__fakeLive!.drop();
  });
  await expect(page.getByText("Connection lost")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("status")).toHaveAttribute("data-status", "live", { timeout: 10_000 });
});
