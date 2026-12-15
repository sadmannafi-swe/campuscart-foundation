/** Zoom and pan maths for the full-screen photo viewer (src/components/commerce/ImageViewer.tsx). */

/** How far in a tap, click or double-tap zooms, and the most pinch or scroll can reach. */
export const TAP_ZOOM = 2.5;
export const MAX_ZOOM = 4;

/**
 * The size a photo is drawn at before zooming: as large as the stage allows with its own
 * proportions (portrait, landscape or square), never cropped or stretched. Small uploads
 * are enlarged to fit too, so a photo never sits small in a large empty frame.
 * `ratio` is width / height; 0 when not known yet (then nothing is drawn).
 */
export function fitSize(ratio: number, stage: { w: number; h: number }): { w: number; h: number } {
  if (!(ratio > 0) || stage.w <= 0 || stage.h <= 0) return { w: 0, h: 0 };
  const w = Math.min(stage.w, stage.h * ratio);
  return { w: Math.round(w), h: Math.round(w / ratio) };
}

/** Scale and offset (px from centred) of the photo in the viewer. */
export interface View {
  s: number;
  x: number;
  y: number;
}

/**
 * `view` zoomed to scale `s` around point `p` (px from the stage's centre): the part of
 * the photo under `p` stays under `p`. Then kept in bounds: a zoomed photo can't be
 * dragged past its edges, and a photo smaller than the stage stays centred.
 */
export function zoomAt(
  view: View,
  p: { x: number; y: number },
  s: number,
  photo: { w: number; h: number },
  stage: { w: number; h: number },
): View {
  const scale = Math.min(MAX_ZOOM, Math.max(1, s));
  const k = scale / view.s;
  return clampView(
    { s: scale, x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k },
    photo,
    stage,
  );
}

export function clampView(
  view: View,
  photo: { w: number; h: number },
  stage: { w: number; h: number },
): View {
  const maxX = Math.max(0, (photo.w * view.s - stage.w) / 2);
  const maxY = Math.max(0, (photo.h * view.s - stage.h) / 2);
  const clamp = (v: number, m: number) => (m === 0 ? 0 : Math.min(m, Math.max(-m, v)));
  return { s: view.s, x: clamp(view.x, maxX), y: clamp(view.y, maxY) };
}
