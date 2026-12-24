// The title: a poster for the race weekend. The picture in it is the live
// scene. The page only says where things go: the letters of the name, the bell
// tower, the car and the gulls each have a place in the stylesheet, one for
// every shape of screen, and the photographer stands where it all comes out right.
import { useEffect, useState } from 'react';
import type { TitleMarks } from '../title';

/**
 * The name, and the space after each letter as a share of the size of the
 * type. Set by eye: left to itself, RAC jams and AP gapes.
 */
const NAME = [
  [['A', -0.015], ['P', 0.01], ['E', 0.035], ['X', 0]],
  [['R', 0.05], ['A', 0.05], ['C', 0.035], ['E', 0.025], ['R', 0]],
] as const;

/** Shown while nobody has joined. When the race starts the margins open and it is gone. */
export function Poster({ up }: { up: boolean }) {
  const [gone, setGone] = useState(!up);
  if (up && gone) setGone(false);
  useEffect(() => {
    if (up) return;
    const id = window.setTimeout(() => setGone(true), 700);
    return () => window.clearTimeout(id);
  }, [up]);
  if (gone) return null;
  return (
    <div className="v3-poster" data-leaving={!up || undefined}>
      <div aria-hidden="true" className="v3-margin" />
      <h1 className="v3-name">
        <span className="v3-spoken">Apex Racer</span>
        {NAME.map((word, i) => (
          <span aria-hidden="true" className="v3-word" key={i}>
            {word.map(([letter, after], k) => <i key={k} style={{ marginRight: `${after}em` }}>{letter}</i>)}
          </span>
        ))}
      </h1>
      <span aria-hidden="true" className="v3-tower" />
      <span aria-hidden="true" className="v3-spot" />
      {[0, 1, 2].map((i) => <span aria-hidden="true" className="v3-gull" key={i} />)}
      <p aria-hidden="true" className="v3-imprint">Lit. Polpo &amp; Figli — Capo Apice</p>
    </div>
  );
}

let last: { poster: Element; width: number; height: number; marks: TitleMarks } | null = null;

/** Where this page wants the parts of the picture. The same answer until the page changes shape. */
export function titleMarks(canvas: HTMLCanvasElement): TitleMarks | null {
  const poster = document.querySelector('.v3-poster');
  if (!poster) return null;
  const { clientWidth: width, clientHeight: height } = canvas;
  if (last?.poster === poster && last.width === width && last.height === height) return last.marks;
  const frame = canvas.getBoundingClientRect();
  const place = (element: Element) => {
    const box = element.getBoundingClientRect();
    return { x: box.left - frame.left + box.width / 2, left: box.left - frame.left, top: box.top - frame.top, bottom: box.bottom - frame.top, width: box.width };
  };
  const all = (name: string) => [...poster.querySelectorAll(name)];
  const [tower, spot] = [...all('.v3-tower'), ...all('.v3-spot')].map(place);
  const style = (name: string) => getComputedStyle(poster.querySelector(name)!);
  const size = parseFloat(style('.v3-name').fontSize);
  const marks: TitleMarks = {
    tower: { x: tower.x, top: tower.top, horizon: tower.bottom },
    car: { x: spot.x, y: spot.bottom, width: spot.width },
    puff: Number(style('.v3-spot').getPropertyValue('--puff')),
    letters: all('.v3-word i').map((letter) => {
      const { left, bottom } = place(letter);
      return { text: letter.textContent!, x: left, foot: bottom, size };
    }),
    gulls: all('.v3-gull').map(place).map(({ x, top, width }) => ({ x, y: top, span: width })),
  };
  last = { poster, width, height, marks };
  return marks;
}
