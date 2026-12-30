import { expect, test } from "@playwright/test";

test("the demo has a text alternative and plays only on request", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const figure = page.getByRole("figure", { name: /The form moves to the front/ });
  const frame = figure.locator("[data-hero-demo]");
  await expect(frame).toHaveAttribute("aria-hidden", "true");
  const player = figure.getByRole("button", { name: /demo/ });
  const tracks = () =>
    frame.evaluate((node) => node.getAnimations({ subtree: true }).map((item) => item.playState));
  await expect(player).toHaveAccessibleName("Play demo");
  expect(await tracks()).toEqual([]);

  await player.press("Enter");
  await expect(player).toHaveAccessibleName("Pause demo");
  await expect.poll(tracks).toContain("running");
  await player.click();
  await expect(player).toHaveAccessibleName("Resume demo");
  await expect.poll(tracks).toContain("paused");
  expect(await tracks()).not.toContain("running");
  await player.click();
  await expect.poll(tracks).toContain("running");

  await frame.evaluate((node) => {
    for (const track of node.getAnimations({ subtree: true })) track.finish();
  });
  await expect(player).toHaveAccessibleName("Replay demo");
  const menu = frame.locator(".demo-download-menu");
  await expect(menu).toHaveCSS("opacity", "1");
  await expect(menu).toContainText("2 pages");
  await expect(menu).toContainText("Download PDF");
  await player.click();
  await expect.poll(tracks).toContain("running");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(player).toBeHidden();
  await expect.poll(tracks).toEqual([]);
  await expect(frame.locator(".demo-tile")).toHaveCount(2);
});

test("reduced motion starts with a static illustration", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const frame = page.locator("[data-hero-demo]");
  await expect(frame).toBeVisible();
  await expect(page.getByRole("button", { name: /demo/ })).toBeHidden();
  expect(await frame.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
});

test("the small-screen demo keeps both pages and controls in view", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  const figure = page.getByRole("figure");
  const player = figure.getByRole("button");
  await expect(player).toBeInViewport();
  await player.click();
  await player.click();
  for (const item of await figure.locator(".demo-tile, .demo-head, button").all()) {
    // Chromium may report a full tile as 0.99999976 at fractional sizes.
    await expect(item).toBeInViewport({ ratio: 0.999 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
