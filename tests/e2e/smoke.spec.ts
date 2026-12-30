import { expect, test } from "@playwright/test";

test.skip(
  ({ browserName }) => browserName !== "chromium",
  "Static pages do not depend on the browser"
);

test("landing page renders", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Interleaf | Combine and organize PDFs in your browser");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
