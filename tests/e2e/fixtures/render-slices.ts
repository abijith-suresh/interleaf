/**
 * Chromium rasterizes a canvas differently depending on where its recorded draw
 * ops are flushed: thin widget borders at small scales shift by a few intensity
 * levels when a flush lands between two `transform` calls. PDF.js ends an
 * operator-list slice, and yields to the browser, once `Date.now()` passes a
 * 15 ms budget, so a render that is slow (cold, or on a loaded CI runner) is
 * cut at different ops and hashes differently from the same bytes rendered
 * warm. Pinning the clock for one render keeps it a single slice, so the app
 * render and the independent reference compare on schedule-free output.
 */
export async function withoutRenderSlices<T>(run: () => Promise<T>): Promise<T> {
  const now = Date.now,
    frozen = now();
  Date.now = () => frozen;
  try {
    return await run();
  } finally {
    Date.now = now;
  }
}
