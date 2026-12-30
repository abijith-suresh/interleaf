import type { Page } from "@playwright/test";

/** Narrow layouts list Files, and Add files below 375px, under the toolbar's More menu. */
async function revealSourceActions(page: Page) {
  const more = page.getByTestId("editor-more-button");
  if ((await more.isVisible()) && (await more.getAttribute("aria-expanded")) !== "true")
    await more.click();
}

export async function openFiles(page: Page) {
  await revealSourceActions(page);
  await page.getByTestId("editor-files-button").click();
}

export async function clickAddFiles(page: Page) {
  const quick = page.getByTestId("editor-add-pdf-quick-button");
  if (await quick.isVisible()) {
    await quick.click();
    return;
  }
  await revealSourceActions(page);
  await page.getByTestId("editor-add-pdf-button").click();
}

/** Exports share one menu across screen sizes. */
export async function clickSelectionAction(page: Page, testId: string) {
  if (testId === "editor-extract-button" || testId === "editor-export-selected-images-button") {
    await page.getByTestId("editor-download-menu-button").click();
    await page.getByTestId(testId).click();
    return;
  }
  const more = page.getByTestId("editor-selection-more-button");
  if ((await more.isVisible()) && (await more.getAttribute("aria-expanded")) !== "true")
    await more.click();
  await page.getByTestId(testId).click();
}

/** Phone page actions contain zoom controls. Keep the disclosure open for repeated zooming. */
export async function revealPageZoom(page: Page) {
  const more = page.getByTestId("editor-page-actions-button");
  if ((await more.isVisible()) && (await more.getAttribute("aria-expanded")) !== "true") {
    await more.click();
    // Measure the 44px targets after the disclosure's scale animation finishes.
    await page.locator("#editor-page-actions").evaluate(async (panel) => {
      await Promise.all(panel.getAnimations().map((animation) => animation.finished));
    });
  }
}

export async function downloadDocument(page: Page) {
  await page.getByTestId("editor-download-menu-button").click();
  await page.getByTestId("editor-download-button").click();
}

export async function revealDocumentTools(page: Page) {
  const disclosure = page.getByRole("button", { name: /^Page tool:/ });
  if ((await disclosure.isVisible()) && (await disclosure.getAttribute("aria-expanded")) !== "true")
    await disclosure.click();
}
