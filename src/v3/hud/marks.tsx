// Small drawings printed on the HUD, in the same hand as the signs round the
// circuit. Each fills its box and takes its colour from the text around it.
import type { ReactNode } from 'react';

type MarkProps = { size?: number; className?: string };

const mark = (viewBox: string, drawing: ReactNode) => ({ size, className }: MarkProps) => (
  <svg aria-hidden="true" className={className} fill="currentColor" focusable="false" height={size} viewBox={viewBox} width={size}>
    {drawing}
  </svg>
);

/** The driving club's badge, as on its flags: an apex, clipped. */
export const Apex = ({ className, dot = 'var(--ink)' }: { className?: string; dot?: string }) => (
  <svg aria-hidden="true" className={className} focusable="false" viewBox="8 0 140 100">
    <path d="M8 100 62 0h32l54 100h-40L78 40 48 100Z" fill="currentColor" />
    <circle cx="78" cy="82" fill={dot} r="13" />
  </svg>
);

export const Unfold = mark('0 0 24 24', <path d="M3 4.5h18v3.4H3zM3 10.3h18v3.4H3zM3 16.1h18v3.4H3z" />);
export const Fold = mark('0 0 24 24', <path d="m5.6 3.2 6.4 6.4 6.4-6.4 2.4 2.4-6.4 6.4 6.4 6.4-2.4 2.4-6.4-6.4-6.4 6.4-2.4-2.4L9.6 12 3.2 5.6Z" />);

export const Sun = mark('0 0 24 24', (
  <>
    <circle cx="12" cy="12" r="5.2" />
    <path d="M10.9 0h2.2v4.4h-2.2zM10.9 19.6h2.2V24h-2.2zM0 10.9h4.4v2.2H0zM19.6 10.9H24v2.2h-4.4zM2.7 4.3l1.6-1.6 3.1 3.1-1.6 1.6zM16.6 18.2l1.6-1.6 3.1 3.1-1.6 1.6zM18.2 7.4l-1.6-1.6 3.1-3.1 1.6 1.6zM4.3 21.3l-1.6-1.6 3.1-3.1 1.6 1.6z" />
  </>
));
export const Moon = mark('0 0 24 24', <path d="M14.6 1.6a10.6 10.6 0 1 0 7.9 14.9A9.2 9.2 0 0 1 14.6 1.6Z" />);

/** A headlamp and its beam. Out: the beam is struck through. */
export const Lamp = ({ on, size, className }: MarkProps & { on: boolean }) => (
  <svg aria-hidden="true" className={className} fill="currentColor" focusable="false" height={size} viewBox="0 0 24 24" width={size}>
    <path d="M13.2 4.6c5 0 8.8 3.2 8.8 7.4s-3.8 7.4-8.8 7.4c-.8 0-1.2-.5-1.2-1.2V5.8c0-.7.4-1.2 1.2-1.2Z" />
    {on
      ? <path d="M1.6 5.6 9.8 6.8v2L1.6 7.9zM1.6 10.9h8.2v2.2H1.6zM1.6 16.1l8.2-.9v2l-8.2 1.2z" />
      : <path d="M1.6 10.9h8.2v2.2H1.6z" opacity=".45" />}
  </svg>
);

/** The arrow painted on the road before a bend, turned to point where it steers. */
export const Arrow = ({ to, size, className }: MarkProps & { to: 'left' | 'right' }) => (
  <svg aria-hidden="true" className={className} fill="currentColor" focusable="false" height={size} viewBox="0 0 100 100" width={size}>
    <path d="M4 50 52 10v26h44v28H52v26Z" transform={to === 'right' ? 'rotate(180 50 50)' : undefined} />
  </svg>
);

/** One leaf of the winner's wreath, lying along the x axis. */
const LEAF = 'M0 0C6-9 18-9 25 0 18 9 6 9 0 0Z';
/** Leaves up both sides of a circle of radius 60 round the origin, open at the top. */
const BRANCH = Array.from({ length: 9 }, (_, i) => {
  const angle = 100 + i * 17.5;
  return { angle, x: Math.cos((angle * Math.PI) / 180) * 60, y: Math.sin((angle * Math.PI) / 180) * 60, size: 1.06 - i * 0.045 };
});

export const Laurel = ({ className }: { className?: string }) => (
  <svg aria-hidden="true" className={className} fill="currentColor" focusable="false" viewBox="-88 -80 176 160">
    {[1, -1].map((side) => (
      <g key={side} transform={side === -1 ? 'scale(-1 1)' : undefined}>
        <path d="M4 62A62 62 0 0 1-50-36" fill="none" stroke="currentColor" strokeWidth="3.4" />
        {BRANCH.map(({ angle, x, y, size }) => (
          <g key={angle} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle + 90}) scale(${size.toFixed(2)})`}>
            <path d={LEAF} transform="rotate(-38) translate(2 0)" />
            <path d={LEAF} transform="rotate(34) translate(3 0)" />
          </g>
        ))}
      </g>
    ))}
  </svg>
);

/** A film camera, to go along behind the car. */
export const FilmCamera = ({ size, className }: MarkProps) => (
  <svg aria-hidden="true" className={className} fill="currentColor" height={size} viewBox="0 0 24 24" width={size}>
    <path d="M1.5 6h13.2v12H1.5ZM16.4 10.4l6.1-3.6v10.4l-6.1-3.6Z" />
  </svg>
);

/** A magnifying glass, to see more road or less. */
export const Lens = ({ to, size, className }: MarkProps & { to: 'in' | 'out' }) => (
  <svg aria-hidden="true" className={className} fill="none" height={size} stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24" width={size}>
    <circle cx="10" cy="10" r="7.2" />
    <path d="m15.2 15.2 6.6 6.6" strokeWidth="4.2" />
    <path d={to === 'in' ? 'M6.4 10h7.2M10 6.4v7.2' : 'M6.4 10h7.2'} strokeWidth="2.4" />
  </svg>
);

/** The cross in a box on the entry form, in two strokes of a crayon. */
export const Cross = mark('0 0 32 32', <path d="M5.8 4.6C10.4 8.6 19 17 28 25.8l-2.9 3C16.6 20.6 8.7 13 2.9 8.2ZM25.6 2.4C18.8 10.4 11 19.6 5.6 28.6l-3.4-2.2C7.8 17.4 15.6 8.4 22.7.6Z" />);
