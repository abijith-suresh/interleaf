import { expect, type Page, test } from "@playwright/test";
import { unzipSync } from "fflate";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import { captureDownload } from "./fixtures/download";
import { clickSelectionAction } from "./fixtures/toolbar";

async function makePages() {
  const pdf = await PDFDocument.create();
  for (const [width, height] of [
    [20000, 20000],
    [12000, 600],
    [600, 12000],
    [600, 1200],
  ]) {
    const page = pdf.addPage([width, height]);
    page.drawRectangle({ width, height, color: rgb(0.8, 0.2, 0.1) });
  }
  pdf.getPage(3).setRotation(degrees(90));
  return Buffer.from(await pdf.save());
}

async function expectFittedPage(page: Page, width: number, height: number, budget: number) {
  const stage = page.locator(".editor-review-stage");
  let allocation: { width: number; height: number; cssWidth: number } | undefined;
  // A queued resize can start between separate readiness and canvas reads.
  // Check the complete rendered frame in one browser turn, including its pixels.
  // The bitmap size tells a frame drawn for the current layout from an earlier one
  // that is only stretched to fit until the redraw finishes.
  // Large pages can take several seconds to redraw on a busy machine.
  await expect
    .poll(
      async () => {
        const snapshot = await stage.evaluate(
          (element, expected) => {
            const canvas = element.querySelector("canvas");
            if (!canvas) throw new Error("Missing review canvas");
            const bounds = canvas.getBoundingClientRect();
            const stageBounds = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            const availableWidth =
              element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            const availableHeight =
              element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
            const scale = Math.min(
              1.5,
              availableWidth / expected.width,
              availableHeight / expected.height
            );
            const bitmapScale = Math.min(
              scale * window.devicePixelRatio,
              Math.sqrt(expected.budget / (expected.width * expected.height))
            );
            const center = canvas
              .getContext("2d")
              ?.getImageData(
                Math.floor(canvas.width / 2),
                Math.floor(canvas.height / 2),
                1,
                1
              ).data;
            const allocation = {
              state: element.getAttribute("data-render-state"),
              width: canvas.width,
              height: canvas.height,
              cssWidth: bounds.width,
              cssHeight: bounds.height,
              fitError: Math.max(
                Math.abs(bounds.width - expected.width * scale),
                Math.abs(bounds.height - expected.height * scale)
              ),
              bitmapError: Math.max(
                Math.abs(canvas.width - expected.width * bitmapScale),
                Math.abs(canvas.height - expected.height * bitmapScale)
              ),
              left: bounds.left - stageBounds.left - parseFloat(style.paddingLeft),
              right: stageBounds.right - parseFloat(style.paddingRight) - bounds.right,
              top: bounds.top - stageBounds.top - parseFloat(style.paddingTop),
              bottom: stageBounds.bottom - parseFloat(style.paddingBottom) - bounds.bottom,
              overflowX: element.scrollWidth - element.clientWidth,
              overflowY: element.scrollHeight - element.clientHeight,
              center: center ? Array.from(center) : [],
            };
            return {
              allocation,
              checks: {
                ready: allocation.state === "ready",
                fitted: allocation.fitError < 1,
                currentBitmap: allocation.bitmapError < 2,
                positiveBitmap: allocation.width > 0 && allocation.height > 0,
                withinBudget: allocation.width * allocation.height <= expected.budget,
                aspectRatio:
                  Math.abs(
                    allocation.cssWidth / allocation.cssHeight - expected.width / expected.height
                  ) < 0.05,
                withinBounds: [
                  allocation.left,
                  allocation.right,
                  allocation.top,
                  allocation.bottom,
                ].every((distance) => distance >= -1),
                noOverflow: allocation.overflowX <= 1 && allocation.overflowY <= 1,
                redPixel: allocation.center[0] > 180,
                greenPixel: allocation.center[1] < 80,
                opaquePixel: allocation.center[3] === 255,
              },
            };
          },
          { width, height, budget }
        );
        allocation = snapshot.allocation;
        return snapshot;
      },
      { timeout: 10_000 }
    )
    .toMatchObject({
      checks: {
        ready: true,
        fitted: true,
        currentBitmap: true,
        positiveBitmap: true,
        withinBudget: true,
        aspectRatio: true,
        withinBounds: true,
        noOverflow: true,
        redPixel: true,
        greenPixel: true,
        opaquePixel: true,
      },
    });
  if (!allocation) throw new Error("Missing review allocation sample");
  return allocation;
}

async function setStagePadding(page: Page, padding: string) {
  await page.locator(".editor-review-stage").evaluate((stage, padding) => {
    (stage as HTMLElement).style.padding = padding;
    window.dispatchEvent(new Event("resize"));
  }, padding);
}

async function openReview(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/app");
  await page.getByTestId("editor-upload-input").setInputFiles({
    name: "preview-sizes.pdf",
    mimeType: "application/pdf",
    buffer: await makePages(),
  });
  await expect(page.getByTestId("editor-page-tile")).toHaveCount(4);
  await page.getByTestId("editor-document-view-button").click();
  return errors;
}

// The largest page must fill its bitmap budget while its CSS size goes on growing.
async function expectBudgetReached(page: Page, budget: number) {
  const first = await expectFittedPage(page, 20000, 20000, budget);
  expect(first.width * first.height).toBeGreaterThan(budget * 0.99);
  expect(first.cssWidth * 2).toBeGreaterThan(first.width);
}

// Asymmetric fractional padding must be honored, including at an unchanged outer size.
// Height limits the page in a landscape viewport and width in a portrait one, so the two
// callers check the vertical and the horizontal padding.
async function expectPaddingHonored(
  page: Page,
  viewport: { width: number; height: number },
  budget: number
) {
  await page.setViewportSize(viewport);
  const beforePadding = await expectFittedPage(page, 20000, 20000, budget);
  await setStagePadding(page, "11.5px 27px 19.25px 13px");
  const padded = await expectFittedPage(page, 20000, 20000, budget);
  expect(padded.cssWidth).not.toBeCloseTo(beforePadding.cssWidth, 0);
  await setStagePadding(page, "");
  await expectFittedPage(page, 20000, 20000, budget);
}

test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 3000, height: 2600 } });

  test("fits review pages independently of the bitmap budget and preserves exports", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const budget = 16_000_000;
    const errors = await openReview(page);
    await expectBudgetReached(page, budget);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(false);
    await expectPaddingHonored(page, { width: 844, height: 390 }, budget);

    for (const viewport of [
      { width: 320, height: 480 },
      { width: 844, height: 390 },
      { width: 667, height: 320 },
    ]) {
      await page.setViewportSize(viewport);
      for (const [index, width, height] of [
        [1, 20000, 20000],
        [2, 12000, 600],
        [3, 600, 12000],
        [4, 1200, 600],
      ]) {
        await page.getByRole("button", { name: `View page ${index}`, exact: true }).click();
        await expectFittedPage(page, width, height, budget);
      }
    }

    // Intrinsic rotation plus a workspace rotation remains the same in review,
    // PDF output and PNG output. Keep exports on the ordinary-sized last page.
    await page.getByTestId("editor-pages-view-button").click();
    await page.getByTestId("editor-page-tile").nth(3).click();
    await page.getByRole("button", { name: "Rotate page 4 90 degrees", exact: true }).click();
    await page.getByTestId("editor-document-view-button").click();
    await expectFittedPage(page, 600, 1200, budget);
    await page.getByTestId("editor-pages-view-button").click();
    const { bytes: pdfBytes } = await captureDownload(page, () =>
      clickSelectionAction(page, "editor-extract-button")
    );
    const pdf = await PDFDocument.load(pdfBytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getSize()).toEqual({ width: 600, height: 1200 });
    expect(pdf.getPage(0).getRotation().angle).toBe(180);
    const { bytes: pngBytes } = await captureDownload(page, () =>
      clickSelectionAction(page, "editor-export-selected-images-button")
    );
    const images = Object.entries(unzipSync(pngBytes)).filter(([name]) => name.endsWith(".png"));
    expect(images).toHaveLength(1);
    const png = Buffer.from(images[0][1]);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(2400);
    expect(errors).toEqual([]);
  });
});

test.describe("coarse pointer", () => {
  test.use({ deviceScaleFactor: 2, hasTouch: true, viewport: { width: 1800, height: 1600 } });

  test("uses the small bitmap budget on a wide screen", async ({ page }) => {
    const errors = await openReview(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await expectBudgetReached(page, 4_000_000);
    expect(errors).toEqual([]);
  });
});

test.describe("mobile fine pointer", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 390, height: 844 } });

  test("honors horizontal padding in a portrait viewport", async ({ page }) => {
    const errors = await openReview(page);
    await expectFittedPage(page, 20000, 20000, 4_000_000);
    await expectPaddingHonored(page, { width: 390, height: 800 }, 4_000_000);
    expect(errors).toEqual([]);
  });
});
