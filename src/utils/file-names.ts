import type { PageState } from "../types/interfaces";

/** A file name without its .pdf extension, or "interleaf" when nothing is left. */
export function fileStem(fileName: string): string {
  return fileName.replace(/\.pdf$/i, "").trim() || "interleaf";
}

/** Use the same workspace positions the user sees, even after reordering. */
export function exportFileName(
  pages: readonly PageState[],
  output: readonly PageState[],
  selection: readonly number[] | undefined,
  format: "pdf" | "png"
) {
  const source = output[0].sourceFile;
  const combined = output.some((page) => page.sourceFile !== source);
  const stem = combined ? "combined" : fileStem(source.name);
  const count = output.length;
  let scope = combined ? `-${count}-pages` : "";
  if (selection) {
    const positions = selection
      .filter((i) => pages[i] && !pages[i].markedForDeletion)
      .map((i) => i + 1);
    scope =
      count > 5
        ? `-${count}-selected-pages`
        : `-page${count === 1 ? "" : "s"}-${positions.join("-")}`;
  }
  return format === "pdf" ? `${stem}${scope || "-edited"}.pdf` : `${stem}${scope}-images.zip`;
}
