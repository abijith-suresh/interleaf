import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { blankPdf, encryptedFixture } from "./fixtures/files";

async function source(name: string) {
  return blankPdf(name, [{ width: 400, height: 600 }]);
}

async function singleFieldForm(name: string) {
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([400, 600]);
  pdf.getForm().createTextField("name").addToPage(sheet, { x: 40, y: 400, width: 200, height: 24 });
  return { name, mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) };
}

test("the mobile menu closes on Escape, outside click, and link navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.locator("details.mobile-nav");
  const summary = menu.locator("summary");
  const nav = page.getByRole("navigation", { name: "Main navigation" });

  // The editor action moves into the menu on phones.
  await expect(nav.locator(".nav-actions > .marketing-button")).toBeHidden();
  await expect(summary).toHaveAccessibleName("Menu");

  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toHaveJSProperty("open", true);
  await expect(menu.getByRole("link")).toHaveText(["Features", "FAQ", "Open editor"]);
  await expect(menu.getByRole("link", { name: "Open editor" })).toBeVisible();
  // The dropdown hangs from the trigger's right edge.
  const rightEdge = (selector: string) =>
    page.locator(selector).evaluate((node) => Math.round(node.getBoundingClientRect().right));
  expect(await rightEdge(".mobile-nav-panel")).toBe(await rightEdge(".mobile-nav-trigger"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveJSProperty("open", false);
  await expect(summary).toBeFocused();

  await summary.click();
  await page.mouse.click(10, 600);
  await expect(menu).toHaveJSProperty("open", false);

  await summary.click();
  await menu.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/faq\/?$/);
  await expect(page.locator("details.mobile-nav")).toHaveJSProperty("open", false);

  // A link to the page already shown never swaps the page, so it must close the menu itself.
  await page.locator("details.mobile-nav summary").click();
  await page.locator("details.mobile-nav").getByRole("link", { name: "FAQ" }).click();
  await expect(page.locator("details.mobile-nav")).toHaveJSProperty("open", false);

  await page.locator("details.mobile-nav summary").click();
  await page.locator("details.mobile-nav").getByRole("link", { name: "Open editor" }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.locator("details.mobile-nav[open]")).toHaveCount(0);
});

test("a wrong password is flagged on the input and announced; the dialog is modal", async ({
  page,
}) => {
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles({
    name: "protected.pdf",
    mimeType: "application/pdf",
    buffer: (await encryptedFixture()).buffer,
  });
  const dialog = page.getByRole("dialog", { name: "Password required" });
  const password = page.getByLabel("PDF password", { exact: true });
  await expect(password).toBeFocused();
  await expect(password).not.toHaveAttribute("aria-invalid", "true");
  expect(await dialog.evaluate((node) => (node as HTMLDialogElement).matches(":modal"))).toBe(true);

  await password.fill("wrong");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();

  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAccessibleDescription("Incorrect password. Try again.");
  await expect(dialog.getByRole("alert")).toHaveText("Incorrect password. Try again.");
  await expect(password).toHaveValue("");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("error toasts stay readable, pause on hover, and can be dismissed", async ({ page }) => {
  await page.clock.install();
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("text") });

  const toast = page.getByTestId("editor-toast");
  await expect(toast).toHaveAttribute("role", "alert");
  await page.clock.runFor(3500);
  await expect(toast).toBeVisible();

  await toast.hover();
  await page.clock.runFor(20_000);
  await expect(toast).toBeVisible();

  await page.mouse.move(5, 500);
  await page.clock.runFor(8100);
  await expect(toast).toHaveCount(0);
});

test("dismissing a toast from the keyboard moves focus back into the editor", async ({ page }) => {
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("text") });

  const dismiss = page.getByRole("button", { name: "Dismiss notification" });
  await dismiss.focus();
  await page.keyboard.press("Enter");

  await expect(page.getByTestId("editor-toast")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement === document.body))
    .toBe(false);
});

test("the page delete button names the action it takes", async ({ page }) => {
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles(await source("one.pdf"));
  const toggle = page.getByTestId("editor-page-delete-button");

  await expect(toggle).toHaveAccessibleName("Mark page 1 for deletion");
  await expect(toggle).not.toHaveAttribute("aria-pressed");
  await toggle.click();
  await expect(toggle).toHaveAccessibleName("Restore page 1");
  await expect(toggle).not.toHaveAttribute("aria-pressed");
  await toggle.click();
  await expect(toggle).toHaveAccessibleName("Mark page 1 for deletion");
});

for (const width of [375, 320]) {
  test(`phone view labels and Document header remain usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/app");
    await page.getByTestId("editor-upload-input").setInputFiles(await singleFieldForm("form.pdf"));
    for (const name of ["Pages", "Document"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button.locator(".editor-view-label")).toBeVisible();
      await expect(button).toHaveAccessibleName(name);
      const box = await button.boundingBox();
      if (!box) throw new Error(`Missing ${name} button`);
      // Firefox bounding boxes can report 44px as 43.999992px.
      expect(Number(box.height.toFixed(4))).toBeGreaterThanOrEqual(44);
      expect(Number(box.width.toFixed(4))).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByTestId("editor-download-menu-button")).toHaveAccessibleName(
      "Download options"
    );
    await page.getByRole("button", { name: "Document", exact: true }).click();
    const fieldCount = page.getByTestId("editor-page-field-count");
    await expect(fieldCount).toBeVisible();
    await expect(fieldCount).toHaveText("1 field");
    await expect
      .poll(async () => {
        const header = await page.locator(".editor-review-header").boundingBox();
        const tools = await page.getByRole("button", { name: /^Page tool:/ }).boundingBox();
        return Math.abs(
          (header?.y ?? 0) + (header?.height ?? 0) / 2 - (tools?.y ?? 0) - (tools?.height ?? 0) / 2
        );
      })
      .toBeLessThan(2);
    await page.getByRole("button", { name: /^Page tool:/ }).click();
    await expect(page.getByRole("button", { name: "Add text", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("editor-page-actions-button").click();
    await expect(page.getByRole("button", { name: "Fit page", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("editor-page-actions-button")).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const width of [1440, 375]) {
  test(`brand links use a decorative tile and plain wordmark at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/", "/app"]) {
      await page.goto(path);
      const brands = page.getByRole("link", { name: "Interleaf home", exact: true });
      await expect(brands).toHaveCount(path === "/" ? 2 : 1);
      for (const brand of await brands.all()) {
        await expect(brand).toHaveText("interleaf");
        const tile = brand.locator(".brand-tile");
        await expect(tile).toHaveAttribute("aria-hidden", "true");
        await expect(tile).toHaveAttribute("alt", "");
        await expect(tile).toHaveAttribute("src", "/mark.svg");
        await expect
          .poll(() => tile.evaluate((el) => (el as HTMLImageElement).naturalWidth))
          .toBeGreaterThan(0);
        await expect(brand.locator(".brand-i")).toHaveCount(0);
      }
      if (path === "/app") {
        await page.getByTestId("editor-upload-input").setInputFiles(await source("brand.pdf"));
        const workspaceBrand = page.locator(".editor-exit-row");
        await expect(workspaceBrand).toHaveAttribute("aria-label", "Back to Interleaf");
        await expect(workspaceBrand.locator(".editor-exit-brand")).toBeVisible({
          visible: width === 1440,
        });
        await expect(workspaceBrand).toBeVisible({ visible: width === 1440 });
        if (width === 375) {
          await page.getByTestId("editor-more-button").click();
          await expect(page.getByRole("link", { name: "Back", exact: true })).toBeVisible();
        }
        await expect(workspaceBrand.locator(".brand-tile")).toHaveAttribute("src", "/mark.svg");
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  });
}
