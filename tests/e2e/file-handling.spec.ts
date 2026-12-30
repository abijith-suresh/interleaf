import { expect, type Page, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { captureDownload, saveDownload } from "./fixtures/download";
import { blankPdf, encryptedFixture } from "./fixtures/files";
import { clickSelectionAction, downloadDocument, openFiles } from "./fixtures/toolbar";

const broken = {
  name: "broken.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from("not a PDF at all"),
};

async function source(name: string, pageCount: number) {
  return blankPdf(
    name,
    Array.from({ length: pageCount }, () => ({ width: 400, height: 600 }))
  );
}

async function locked() {
  const buffer = (await encryptedFixture()).buffer;
  const pageCount = (await PDFDocument.load(buffer, { ignoreEncryption: true })).getPageCount();
  return { file: { name: "protected.pdf", mimeType: "application/pdf", buffer }, pageCount };
}

// Uncompressed, repetitive content that lossless optimization can shrink.
async function compressible(name: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < 4; index++) {
    const page = pdf.addPage([400, 600]);
    for (let line = 0; line < 40; line++)
      page.drawText(`Line ${line} repeats the same words`, { x: 20, y: 580 - line * 14, font });
  }
  const buffer = Buffer.from(await pdf.save({ useObjectStreams: false }));
  return { name, mimeType: "application/pdf", buffer };
}

async function compress(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByTestId("editor-download-menu-button").click();
  await page.getByTestId("editor-compress-button").click();
  const download = await pending;
  const path = test.info().outputPath(download.suggestedFilename());
  const bytes = await saveDownload(download, path);
  return { name: download.suggestedFilename(), buffer: bytes };
}

test("opening a batch unlocks the protected file, skips the broken one, and opens the rest", async ({
  page,
}) => {
  const protectedSource = await locked();
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles([protectedSource.file, broken, await source("report-6p.pdf", 2)]);

  await page.getByLabel("PDF password", { exact: true }).fill("623");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();

  const message = "Opened 2 of 3 files. broken.pdf isn't a valid PDF.";
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(protectedSource.pageCount + 2);
  await expect(page.getByTestId("editor-toast").last()).toHaveText(message);
  await expect(page.getByTestId("editor-status-message")).toHaveText(message);

  const pending = page.waitForEvent("download");
  await downloadDocument(page);
  expect((await pending).suggestedFilename()).toBe(
    `combined-${protectedSource.pageCount + 2}-pages.pdf`
  );
});

test("adding files to a workspace skips the broken one and adds the rest", async ({ page }) => {
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles(await source("report-6p.pdf", 2));
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(2);

  await page
    .getByTestId("editor-add-pdf-input")
    .setInputFiles([broken, await source("appendix.pdf", 3)]);

  const message = "Added 1 of 2 files. broken.pdf isn't a valid PDF.";
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(5);
  await expect(page.getByTestId("editor-toast").last()).toHaveText(message);
  await expect(page.getByTestId("editor-status-message")).toHaveText(message);

  const pending = page.waitForEvent("download");
  await downloadDocument(page);
  expect((await pending).suggestedFilename()).toBe("combined-5-pages.pdf");
});

test("a batch where every file fails stays on the uploader with the error", async ({ page }) => {
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles([broken, { ...broken, name: "also-broken.pdf" }]);

  await expect(page.getByTestId("editor-toast").last()).toHaveText(
    "Could not open 2 files. broken.pdf isn't a valid PDF. also-broken.pdf isn't a valid PDF."
  );
  await expect(page.getByTestId("editor-upload-input")).toBeAttached();
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(0);
});

test("compression reports the saving, and an already optimal file keeps its name", async ({
  page,
}) => {
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles(await compressible("letter.pdf"));
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(4);

  const compressed = await compress(page);
  expect(compressed.name).toBe("letter-compressed.pdf");
  await expect(page.getByTestId("editor-toast").last()).toHaveText(
    /^Saved \d+% \(\d+ KB → \d+ KB\)\.$/
  );
  await expect(page.getByTestId("editor-status-message")).toHaveText(/^Export started\. Saved /);

  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles({
    name: "letter-compressed.pdf",
    mimeType: "application/pdf",
    buffer: compressed.buffer,
  });
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(4);

  const again = await compress(page);
  expect(again.name).toBe("letter-compressed.pdf");
  expect(again.buffer.equals(compressed.buffer)).toBe(true);
  await expect(page.getByTestId("editor-toast").last()).toHaveText(
    "Already optimal. Exported the original."
  );
  await expect(page.getByTestId("editor-status-message")).toHaveText(
    "Export started. Already optimal. Exported the original."
  );
});

test("Extract names the PDF after its first exported source", async ({ page }) => {
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles([await source("report.pdf", 1), await source("appendix.pdf", 1)]);
  await page.getByTestId("editor-page-tile").nth(1).click();
  const pending = page.waitForEvent("download");
  await clickSelectionAction(page, "editor-extract-button");
  expect((await pending).suggestedFilename()).toBe("appendix-page-2.pdf");
});

test("a phone download distinguishes pages 2 and 5 from all nine pages", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 });
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles(await source("request.pdf", 9));
  const tiles = page.getByTestId("editor-page-tile");
  await tiles.nth(1).click();
  await tiles.nth(4).click();
  await page.getByTestId("editor-download-menu-button").click();
  const menu = page.getByTestId("editor-download-menu");
  await expect(menu.getByText("All included pages · 9 pages")).toBeVisible();
  await expect(menu.getByText("Selected pages only · 2 pages")).toBeVisible();
  const selected = await captureDownload(page, () =>
    page.getByTestId("editor-extract-button").click()
  );
  expect(selected.download.suggestedFilename()).toBe("request-pages-2-5.pdf");
  expect((await PDFDocument.load(selected.bytes)).getPageCount()).toBe(2);
  const all = await captureDownload(page, () => downloadDocument(page));
  expect(all.download.suggestedFilename()).toBe("request-edited.pdf");
  expect((await PDFDocument.load(all.bytes)).getPageCount()).toBe(9);
});

test("dropping files over a page appends them and keeps skipped files in Files", async ({
  page,
}) => {
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles(await source("original.pdf", 2));
  const tiles = page.getByTestId("editor-page-tile");
  await expect(tiles).toHaveCount(2);
  const dataTransfer = await page.evaluateHandle(
    (bytes) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], "more.pdf", { type: "application/pdf" }));
      data.items.add(new File(["bad"], "bad.pdf", { type: "application/pdf" }));
      return data;
    },
    Array.from((await source("more.pdf", 3)).buffer)
  );
  await tiles.first().dispatchEvent("drop", { dataTransfer });
  await expect(tiles).toHaveCount(5);
  await page.getByTestId("editor-toast-dismiss").click();
  await page.getByTestId("editor-files-button").click();
  const skipped = page.getByRole("region", { name: "Files that could not open" });
  await expect(skipped).toContainText("bad.pdf");
  await skipped.getByRole("button", { name: "Dismiss" }).click();
  await expect(skipped).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId("editor-undo-button").click();
  await expect(tiles).toHaveCount(2);
});

test("choosing the same source twice reveals it each time and removal has an undo button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/app");
  await page
    .getByTestId("editor-upload-input")
    .setInputFiles([await source("long.pdf", 199), await source("last.pdf", 1)]);
  const last = page.getByTestId("editor-page-tile").last();
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(200);
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.locator(".editor-page-scroll").evaluate((element) => {
      element.scrollTop = 0;
    });
    await expect(last).not.toBeInViewport();
    await openFiles(page);
    await page.getByRole("button", { name: "last.pdf Select 1 page" }).click();
    await expect(last).toBeInViewport();
    await expect(last).toHaveAttribute("aria-pressed", "true");
  }
  await openFiles(page);
  await page.getByTestId("editor-file-remove").last().click();
  await expect(page.getByTestId("editor-file-item")).toHaveCount(1);
  await page.getByRole("button", { name: "Undo file removal" }).click();
  await expect(page.getByTestId("editor-file-item")).toHaveCount(2);
  await expect(last).toHaveAttribute("aria-pressed", "true");
});
