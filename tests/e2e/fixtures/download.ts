import { readFile } from "node:fs/promises";
import { type Download, type Page, test } from "@playwright/test";

export async function captureDownload(page: Page, action: () => Promise<unknown>) {
  const pending = page.waitForEvent("download");
  await action();
  const download = await pending;
  const path = test.info().outputPath(download.suggestedFilename());
  return { download, bytes: await saveDownload(download, path) };
}

// CI connects to remote browsers, where download.path() is unavailable.
export async function saveDownload(download: Download, path: string) {
  await download.saveAs(path);
  return readFile(path);
}
