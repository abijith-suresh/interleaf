import { expect, test } from "@playwright/test";
import type { checkAddedText } from "./added-text";
import { type DevServer, startDevServer } from "./dev-server";

export function addedTextMatrix(checkmarks: boolean) {
  let server: DevServer;
  test.beforeAll(async () => {
    server = await startDevServer(checkmarks ? "checkmarks" : "added-text", test.info());
  });
  test.afterAll(async () => {
    await server?.close();
  });

  // Each case renders all four workspace rotations. Together they cover a negative CropBox,
  // a UserUnit with a rotated source page, and an encrypted source.
  for (const [unitIndex, intrinsicIndex, encrypted] of [
    [0, 0, false],
    [1, 1, false],
    [1, 1, true],
  ] as const)
    test(`unit=${[1, 1.5, 2][unitIndex]} intrinsic=${intrinsicIndex * 90} ${checkmarks ? "checkmarks in preview" : "saved preview"}, thumbnail, PDF and PNG share real PDF geometry and pixels, encrypted=${encrypted}`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(server.url);
      const result: Awaited<ReturnType<typeof checkAddedText>> = await page.evaluate(
        async ({ encrypted, unitIndex, intrinsicIndex, checkmarks }) => {
          const path = "/tests/e2e/fixtures/added-text.ts";
          return (await import(path)).checkAddedText(
            encrypted,
            unitIndex,
            intrinsicIndex,
            checkmarks
          );
        },
        { encrypted, unitIndex, intrinsicIndex, checkmarks }
      );
      expect(result.maxRoundtripError).toBeLessThan(0.000001);
      expect(result.results).toHaveLength(4);
      for (const entry of result.results) {
        expect(entry.strings).toContain("Original");
        expect(entry.strings).toContain("Added 123");
        expect(entry.physicalSize).toBeCloseTo(16);
        expect(entry.placementError).toBeLessThan(0.000001);
        expect(entry.directionError).toBeLessThan(0.000001);
        if (checkmarks) {
          expect(entry.nativeStrokeCount).toBe(2);
          expect(entry.nativeStrokeError).toBeLessThan(0.000001);
          expect(entry.addedInk).toBeGreaterThan(20);
        }
        expect(entry.pixels).toBe(0);
        expect(entry.thumbnail).toBe(0);
      }
      expect(result.pngDifferences).toHaveLength(4);
      expect(result.pngDifferences.every((difference) => difference === 0)).toBe(true);
      expect(errors).toEqual([]);
    });

  if (!checkmarks)
    test("protected PNG exports retain full source resolution", async ({ page }) => {
      await page.goto(server.url);
      const result = await page.evaluate(async () => {
        const path = "/tests/e2e/fixtures/added-text.ts";
        return (await import(path)).checkLargeProtectedPNG();
      });
      expect(result.size).toEqual([2400, 2000]);
      expect(result.area).toBeGreaterThan(4_000_000);
      expect(result.difference).toBe(0);
    });
}
