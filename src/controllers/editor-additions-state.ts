import type { PageState } from "../types/interfaces";

export function hasPageAdditions(
  page: Pick<PageState, "addedText" | "addedCheckmarks" | "fieldAnswers">
): boolean {
  return Boolean(
    page.addedText?.length || page.addedCheckmarks?.length || page.fieldAnswers?.length
  );
}

type PageToolMode = "read" | "place" | "edit" | "fields";
/** While a draft is open its own tool stays selected. */
export function activePageTool(state: {
  mode: PageToolMode;
  placing: "text" | "checkmark";
  draft?: "text" | "checkmark";
}) {
  if (state.draft) return state.draft;
  if (state.mode === "place") return state.placing;
  return state.mode === "fields" ? "fields" : "read";
}
