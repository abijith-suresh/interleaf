import { expect, type Page, test } from "@playwright/test";
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, StandardFonts } from "pdf-lib";
import { captureDownload } from "./fixtures/download";
import { expectDocumentReady } from "./fixtures/editor";
import { downloadDocument } from "./fixtures/toolbar";

async function source() {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const first = document.addPage([400, 600]);
  document.getForm().createTextField("name").addToPage(first, {
    x: 40,
    y: 420,
    width: 200,
    height: 24,
    font,
  });
  document.addPage([400, 600]);
  return {
    name: "unsaved.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await document.save()),
  };
}

async function load(page: Page) {
  await page.getByTestId("editor-upload-input").setInputFiles(await source());
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();
}

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto("/app");
  await load(page);
  await page.getByTestId("editor-document-view-button").click();
  await expectDocumentReady(page);
}

async function draft(page: Page, tool: "Add text" | "Add checkmark") {
  await page.getByRole("button", { name: tool, exact: true }).click();
  await expect(page.locator(".editor-text-layer")).toHaveAttribute("data-geometry-ready", "true");
  const frame = await page.locator(".editor-review-page").boundingBox();
  if (!frame) throw new Error("Missing page frame");
  await page.mouse.click(frame.x + frame.width * 0.4, frame.y + frame.height * 0.6);
}

/** Decoded content of the downloaded PDF's first page. */
async function download(page: Page) {
  const { bytes: pdfBytes } = await captureDownload(page, () => downloadDocument(page));
  const contents = (await PDFDocument.load(pdfBytes)).getPage(0).node.Contents();
  const streams =
    contents instanceof PDFArray
      ? Array.from({ length: contents.size() }, (_, index) => contents.lookup(index, PDFRawStream))
      : contents instanceof PDFRawStream
        ? [contents]
        : [];
  return streams
    .map((stream) => new TextDecoder().decode(decodePDFRawStream(stream).decode()))
    .join("\n")
    .toLowerCase();
}

const hex = (text: string) => Buffer.from(text, "latin1").toString("hex");

test("download saves an open text edit so the PDF matches the page", async ({ page }) => {
  await open(page);
  await draft(page, "Add text");
  const input = page.getByLabel("Text", { exact: true });
  await input.fill("Approved 2026-11-07");
  await page.getByRole("button", { name: "Save text", exact: true }).click();
  await expect(input).toHaveCount(0);
  await expectDocumentReady(page);

  await page.getByRole("button", { name: "Edit text: Approved 2026-11-07" }).click();
  await input.fill("CHANGED 2");
  const operators = await download(page);
  expect(operators).toContain(hex("CHANGED 2"));
  expect(operators).not.toContain(hex("Approved 2026-11-07"));
  await expect(input).toHaveCount(0);
  await expect(page.getByTestId("editor-undo-button")).toHaveAttribute(
    "aria-label",
    "Undo edit text"
  );
  await expect(page.getByRole("button", { name: "Edit text: CHANGED 2" })).toBeVisible();
});

test("page navigation and view switches save open text, checkmark, and field drafts", async ({
  page,
}) => {
  await open(page);
  const undo = page.getByTestId("editor-undo-button");
  const title = page.getByTestId("editor-viewer-title");

  await draft(page, "Add text");
  await page.getByLabel("Text", { exact: true }).fill("Kept on next");
  await page.getByTestId("editor-page-viewer-next").click();
  await expect(title).toHaveText("Page 2");
  await expect(undo).toHaveAttribute("aria-label", "Undo add text");

  await expectDocumentReady(page);
  await draft(page, "Add checkmark");
  await expect(page.getByRole("button", { name: "Drag checkmark to move it" })).toBeVisible();
  await page.getByRole("button", { name: "View page 1" }).click();
  await expect(title).toHaveText("Page 1");
  await expect(undo).toHaveAttribute("aria-label", "Undo add checkmark");
  await expect(page.getByRole("button", { name: "Edit text: Kept on next" })).toBeVisible();

  await expectDocumentReady(page);
  await page.getByRole("button", { name: "Fill fields", exact: true }).click();
  await page.getByRole("button", { name: "Fill field: name" }).click();
  await page.getByRole("textbox", { name: "Answer for name" }).fill("Ada");
  await page.getByTestId("editor-pages-view-button").click();
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();
  await expect(undo).toHaveAttribute("aria-label", "Undo fill field");

  // Undo removes each saved draft as its own change.
  await undo.click();
  await expect(undo).toHaveAttribute("aria-label", "Undo add checkmark");
});

test("an invalid draft blocks leaving it and shows why, while Cancel still discards", async ({
  page,
}) => {
  await open(page);
  let downloads = 0;
  page.on("download", () => downloads++);
  await draft(page, "Add text");
  const input = page.getByLabel("Text", { exact: true });
  await input.fill("Café");

  for (const leave of [
    () => page.getByTestId("editor-pages-view-button").click(),
    () => page.getByTestId("editor-page-viewer-next").click(),
    () => page.getByRole("button", { name: "View page 2" }).click(),
    () => downloadDocument(page),
  ]) {
    await leave();
    await expect(page.locator("#editor-text-error")).toContainText("basic Latin");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("Café");
    await expect(page.getByTestId("editor-viewer-title")).toHaveText("Page 1");
  }
  expect(downloads).toBe(0);
  await expect(page.getByTestId("editor-undo-button")).toHaveAttribute(
    "aria-label",
    "Nothing to undo"
  );

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(input).toHaveCount(0);
  await page.getByTestId("editor-pages-view-button").click();
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();
  await expect(page.getByTestId("editor-undo-button")).toHaveAttribute(
    "aria-label",
    "Nothing to undo"
  );
});

test("leaving the editor asks first only when the workspace has pages", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open editor" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  // Router navigation must never raise a browser alert.
  const alerts: string[] = [];
  page.on("dialog", (dialog) => {
    alerts.push(dialog.message());
    void dialog.dismiss();
  });
  const confirm = page.getByRole("dialog", { name: "Leave the editor?" });

  // An empty workspace has nothing to lose.
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/app$/);
  await expect(confirm).toHaveCount(0);

  await load(page);
  // The toolbar's Exit link carries the wordmark, so it is the one way out.
  const exit = page.getByTestId("editor-exit-link");
  await exit.click();
  await expect(confirm).toBeVisible();
  await expect(confirm).toHaveAccessibleDescription("Your pages aren't saved anywhere.");
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  // Escape stays and returns focus to the control that asked.
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(exit).toBeFocused();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();

  await exit.click();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page).toHaveURL(/\/app$/);

  // Back has already moved the address bar. Staying returns it to the editor.
  await page.goBack();
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();

  await exit.click();
  await confirm.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(alerts).toEqual([]);
});

test("reloading a workspace with pages asks first", async ({ page }) => {
  await page.goto("/app");
  await load(page);
  // Browsers show the unload prompt only after the user interacts with the page.
  await page.getByTestId("editor-page-count").click();
  const prompt = page.waitForEvent("dialog");
  void page.reload().catch(() => undefined);
  const dialog = await prompt;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  await expect(page.getByTestId("editor-page-grid")).toBeVisible();
});

test("selection and page actions save drafts and block invalid drafts", async ({ page }) => {
  await open(page);
  await page.getByTestId("editor-pages-view-button").click();
  await page.getByTestId("editor-page-tile").first().click();
  await page.getByTestId("editor-document-view-button").click();
  await expectDocumentReady(page);
  await draft(page, "Add text");
  const input = page.getByLabel("Text", { exact: true });
  await input.fill("Café");
  for (const action of [
    page.getByTestId("editor-document-rotate-button"),
    page.getByTestId("editor-document-duplicate-button"),
    page.getByTestId("editor-document-delete-button"),
    page.getByTestId("editor-document-export-image-button"),
    page.getByTestId("editor-rotate-button"),
    page.getByTestId("editor-duplicate-selected-button"),
    page.getByTestId("editor-delete-button"),
    page.getByTestId("editor-extract-button"),
    page.getByTestId("editor-export-selected-images-button"),
  ]) {
    if (!(await action.isVisible())) await page.getByTestId("editor-download-menu-button").click();
    await action.click();
    await expect(page.locator("#editor-text-error")).toContainText("basic Latin");
    await expect(input).toHaveValue("Café");
    await expect(input).toBeFocused();
  }
  await input.fill("Saved before marking");
  await page.getByTestId("editor-delete-button").click();
  await expect(input).toHaveCount(0);
  await expect(page.getByTestId("editor-page-count")).toHaveText("1 included · 1 excluded");
  await page.getByTestId("editor-undo-button").click();
  await expect(page.getByRole("button", { name: "Edit text: Saved before marking" })).toBeVisible();
  await expect(page.getByTestId("editor-undo-button")).toHaveAttribute(
    "aria-label",
    "Undo add text"
  );
});
