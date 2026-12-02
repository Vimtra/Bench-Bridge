/** Current time in ms. Server components render once per request, so reading the clock is fine. */
export const nowMs = () => Date.now();
