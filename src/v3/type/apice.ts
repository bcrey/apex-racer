// The game's own typeface, drawn in scripts/v3/font. It ships inside the code,
// so lettering is ready before anything is painted with it.
import { APICE_BOLD_WOFF, APICE_REGULAR_WOFF } from './apiceData';

/** Font family name, for CSS and canvas. Weights 400 and 700, capitals only. */
export const APICE = 'Apice';

let loading: Promise<void> | null = null;

/** Makes the typeface available to the page. If a browser refuses it, text falls back rather than waiting. */
export function loadApice(): Promise<void> {
  loading ??= Promise.all(
    [[APICE_REGULAR_WOFF, '400'], [APICE_BOLD_WOFF, '700']].map(async ([data, weight]) => {
      const face = new FontFace(APICE, `url(data:font/woff;base64,${data})`, { weight });
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined, (error: unknown) => console.warn('Apice did not load', error));
  return loading;
}
