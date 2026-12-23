// The title: the live circuit inside a poster's margins, with the name along the foot.
import { useEffect, useState } from 'react';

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
      <div aria-hidden="true" className="v3-window" />
      <p className="v3-name"><span>Apex</span> <span>Racer</span></p>
      <p aria-hidden="true" className="v3-imprint">Lit. Polpo &amp; Figli — Capo Apice</p>
    </div>
  );
}

/** Where on screen the poster leaves room for the car, and how close to stand to it. */
export function titleStage(canvas: HTMLCanvasElement) {
  const room = document.querySelector('.v3-window')?.getBoundingClientRect();
  if (!room) return null;
  const frame = canvas.getBoundingClientRect();
  return {
    at: { x: room.left - frame.left + room.width / 2, y: room.top - frame.top + room.height / 2 },
    zoom: Math.min(3, Math.max(1.3, Math.min(room.width / 310, room.height / 150))),
  };
}
