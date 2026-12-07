/**
 * Set on <html> by the prerendered home page (diu.html, src/lib/homeFirstPaint.ts).
 * src/main.tsx reads it at startup, so this file imports nothing: whatever it imported
 * would join the app's entry chunk and change how the bundler splits shared code.
 */
export const FIRST_PAINT_ATTR = "data-first-paint";
