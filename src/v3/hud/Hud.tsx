// The V3 HUD: what you would find in your pocket after a race weekend at Capo
// Apice in 1965. A folded programme with the times and the settings, a postage
// stamp with the map, number cards for the start, a paper ticket for every
// split, and one real instrument.
import './hud.css';
import { memo, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { LEADERBOARD_LIMIT, type LeaderboardData, type LeaderboardEntry } from '../../../lib/leaderboardShared';
import { PLAYER_COLORS } from '../../track';
import { INK, liveryFor } from '../look';
import { Apex, Arrow, Fold, Lamp, Laurel, FilmCamera, Lens, Moon, Sun, Unfold } from './marks';
import { Poster } from './Poster';

export type LapMoment = {
  id: number;
  /** Your own best, or a place on the leaderboard. */
  kind: 'best' | 'record';
  time: string;
  gap: string | null;
  /** Place on the board, counting from 1. */
  place: number | null;
};

export type HudActions = {
  /** Opens the switch between looks again. */
  unfold: () => void;
  fold: () => void;
  level: (id: string) => void;
  look: (id: string) => void;
  color: (color: string) => void;
  night: (night: boolean) => void;
  sound: () => void;
  lights: () => void;
  zoom: () => void;
  reset: () => void;
};

type HoldHandlers = Record<'onPointerDown' | 'onPointerUp' | 'onPointerLeave' | 'onPointerCancel', (event: PointerEvent) => void>;

export type HudProps = {
  /** The title is up: nobody has joined, so there is no race to report. */
  waiting: boolean;
  open: boolean;
  /** The switch between looks shows only the one in use. */
  folded: boolean;
  night: boolean;
  muted: boolean;
  lights: boolean;
  /** In reverse gear, where the brake drives the car. */
  reversing: boolean;
  /** Where the next press of the view button goes: closer, further out, or along behind the car. */
  nextView: 'in' | 'out' | 'follow';
  look: string;
  looks: readonly { id: string; label: string }[];
  level: string;
  levels: readonly { id: string; name: string }[];
  color: string;
  taken: readonly string[];
  lap: number;
  time: string;
  last: string | null;
  best: string | null;
  /** The place this lap is on course for, counting from 0. */
  podium: { place: number; label: string } | null;
  /** Set in Stunt Park, where jumps count and laps do not. */
  stunt: { jumps: number; lastAir: string | null; bestAir: string | null; bestSpin: string | null } | null;
  boards: LeaderboardData;
  boardStatus: 'loading' | 'ready' | 'error';
  format: (ms: number) => string;
  /** Null unless this browser holds the admin token. */
  admin: { resetting: boolean } | null;
  countdown: string | null;
  flash: { id: number; text: string; tone: 'ahead' | 'behind' | 'warn' | 'trick' } | null;
  moment: LapMoment | null;
  act: HudActions;
  hold: (key: string) => HoldHandlers;
  dial: RefObject<HTMLCanvasElement | null>;
  map: RefObject<HTMLCanvasElement | null>;
};

/** What React adds to any component; the project carries no React types to say so. */
type Keyed<P> = P & { key?: string | number };

/** The inks, for the stylesheet. */
export const inks = Object.fromEntries(Object.entries(INK).map(([name, hex]) => [`--${name}`, hex])) as CSSProperties;

/** Medal inks for first, second and third; then the rest of the board. */
const MEDALS = [INK.mustard, '#c9cfd2', '#cf8451', INK.turquoise, INK.turquoise];

export function Hud(props: HudProps) {
  const { waiting, open, night, level, stunt, countdown, flash, moment, podium, act, hold, lights } = props;
  // The time changes thirty times a second and the settings almost never, so
  // the settings are only drawn again when one of them changes
  const latest = useRef(act);
  useEffect(() => { latest.current = act; });
  const [steady] = useState((): HudActions => ({
    unfold: () => latest.current.unfold(),
    fold: () => latest.current.fold(),
    level: (id) => latest.current.level(id),
    look: (id) => latest.current.look(id),
    color: (color) => latest.current.color(color),
    night: (on) => latest.current.night(on),
    sound: () => latest.current.sound(),
    lights: () => latest.current.lights(),
    zoom: () => latest.current.zoom(),
    reset: () => latest.current.reset(),
  }));
  const zoom = { in: 'Zoom in (C)', out: 'Zoom out (C)', follow: 'Follow cam (C)' }[props.nextView];
  // One message at a time. A best lap and a record name the gap themselves, and
  // make way for the first split of the next lap; a trick waits for its turn
  const news = flash && (!moment || (flash.id > moment.id && flash.tone !== 'trick')) ? flash : null;

  return (
    <div className={`v3-print v3-hud ${night ? 'v3-night' : ''}`} style={inks}>
      <Poster up={waiting} />
      <section aria-label="Race programme" className="v3-programme" data-open={open} data-waiting={waiting}>
        <div className="v3-strip">
          <span aria-hidden="true" className="v3-shade" />
          {waiting ? (
            <button aria-expanded={open} className="v3-fold v3-tab" onClick={steady.fold} type="button">
              {open ? <Fold size={18} /> : <Unfold size={18} />}Programme
            </button>
          ) : (
            <>
              <div className="v3-paper">
                {stunt ? <Clock label="Stunt Park" text={String(stunt.jumps)} unit={stunt.jumps === 1 ? 'jump' : 'jumps'} /> : (
                  <>
                    <Figure className="v3-lap" label="Lap" value={String(props.lap)} />
                    <Clock label="Time" text={props.time} />
                  </>
                )}
              </div>
              <button aria-expanded={open} aria-label={open ? 'Collapse race HUD' : 'Expand race HUD'} className="v3-fold" onClick={steady.fold} type="button">
                {open ? <Fold size={20} /> : <Unfold size={22} />}
              </button>
            </>
          )}
        </div>
        <div className="v3-tag" data-folded={props.folded || undefined}>
          <span aria-hidden="true" className="v3-shade" />
          <div className="v3-paper">
            <span className="v3-label" id="v3-look-tag">Graphics</span>
            <Choice accent folded={props.folded} labelledBy="v3-look-tag" onPick={props.folded ? steady.unfold : steady.look} options={props.looks} picked={props.look} title="Graphics (1, 2, 3)" />
          </div>
        </div>
        <Sheet act={steady} boardStatus={props.boardStatus} boards={props.boards} color={props.color} format={props.format} last={props.last}
          best={props.best} level={level} levels={props.levels} look={props.look} looks={props.looks} muted={props.muted} night={night}
          resetting={props.admin ? props.admin.resetting : null} stunt={stunt} taken={props.taken} waiting={waiting} />
      </section>

      {!waiting && (
        <>
          <div className="v3-corner" data-podium={podium !== null || undefined}>
            <div aria-live="polite" className="v3-slot" data-next={moment !== null || undefined}>
              {moment?.kind === 'best' && <BestLap key={moment.id} leaving={news !== null} moment={moment} />}
              {news && <Ticket key={news.id} text={news.text} tone={news.tone} />}
            </div>
            {podium && (
              <span aria-label={`Current lap is on ${podium.label} pace`} className="v3-rosette" role="img" style={{ '--medal': MEDALS[podium.place] } as CSSProperties} title={`Current lap is on ${podium.label} pace`}>
                <b>{podium.place + 1}</b>
              </span>
            )}
          </div>
          {moment?.kind === 'record' && <Victory key={moment.id} leaving={news !== null} moment={moment} />}
          <Countdown value={countdown} />

          <div className="v3-instruments">
            <canvas aria-label="Rev counter" className="v3-dial" ref={props.dial} role="img" />
            {!stunt && <canvas aria-label="Track map" className="v3-map" ref={props.map} role="img" />}
          </div>

          <div className="v3-steer v3-touch">
            <button aria-label="Steer left" className="v3-button" type="button" {...hold('TouchLeft')}><Arrow size={30} to="left" /></button>
            <button aria-label="Steer right" className="v3-button" type="button" {...hold('TouchRight')}><Arrow size={30} to="right" /></button>
          </div>
          <div className="v3-pedals">
            <div className="v3-stack v3-stack-low">
              <button
                aria-label={zoom} className="v3-button v3-zoom"
                onPointerDown={(event) => { event.preventDefault(); act.zoom(); }} title={zoom} type="button"
              >
                {props.nextView === 'follow' ? <FilmCamera size={25} /> : <Lens size={25} to={props.nextView} />}
              </button>
              <button className="v3-button v3-brake v3-touch" type="button" {...hold('TouchBrake')}>{props.reversing ? 'Rev' : 'Brake'}</button>
            </div>
            <div className="v3-stack">
              <button
                aria-label={lights ? 'Turn headlights off (L)' : 'Turn headlights on (L)'} aria-pressed={lights} className="v3-button v3-lamp"
                onPointerDown={(event) => { event.preventDefault(); act.lights(); }} title="Headlights (L)" type="button"
              >
                <Lamp on={lights} size={26} />
              </button>
              <button className="v3-button v3-gas v3-touch" type="button" {...hold('TouchGas')}>Gas</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** A label over a figure, like a column on a timekeeper's card. */
function Figure({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  // A capital S after a number reads as a 5
  const seconds = value.endsWith('s');
  return (
    <div className={`v3-figure ${className}`} data-long={value.length > 1 ? value.length - 1 : undefined}>
      <span className="v3-label">{label}</span>
      <span className="v3-value">{seconds ? value.slice(0, -1) : value}{seconds && <small> sec</small>}</span>
    </div>
  );
}

/** The lap time, large, with the hundredths a size smaller. Or a count, with its unit. */
function Clock({ label, text, unit }: { label: string; text: string; unit?: string }) {
  const [whole, part] = text.split('.');
  const length = whole.length + (unit ? 1 : 0);
  return (
    <div className="v3-figure v3-clock" data-long={length > 5 ? 2 : length > 4 ? 1 : undefined}>
      <span className="v3-label">{label}</span>
      <span className="v3-value">{whole}{part && <small>.{part}</small>}{unit && <small> {unit}</small>}</span>
    </div>
  );
}

type SheetProps = Pick<HudProps, 'waiting' | 'night' | 'muted' | 'look' | 'looks' | 'level' | 'levels' | 'color' | 'taken' | 'last' | 'best' | 'stunt' | 'boards' | 'boardStatus' | 'format'>
  & { act: HudActions; resetting: boolean | null };

/** The part of the programme that folds away: settings and results. On the title the card has the level, and the tag the look. */
const Sheet = memo(function Sheet({ waiting, night, muted, look, looks, level, levels, color, taken, last, best, stunt, boards, boardStatus, format, act, resetting }: SheetProps) {
  const paint = (
    <Row id="v3-car" label="Car" note={liveryFor(color).name}>
      <div aria-labelledby="v3-car" className="v3-paints" role="radiogroup">
        {PLAYER_COLORS.map((paint) => <Paint color={paint} key={paint} mine={paint === color} onPick={act.color} taken={paint !== color && taken.includes(paint)} />)}
      </div>
    </Row>
  );
  return (
    <div className="v3-sheet">
      <span aria-hidden="true" className="v3-shade" />
      <div className="v3-paper">
        <div className="v3-scroll">
          {waiting ? paint : (
            <>
              <div className="v3-upper">
                <div className="v3-times" data-count={stunt ? 3 : 2}>
                  {stunt ? (
                    <>
                      <Figure label="Last air" value={stunt.lastAir ?? '--'} />
                      <Figure label="Best air" value={stunt.bestAir ?? '--'} />
                      <Figure label="Best spin" value={stunt.bestSpin ?? '--'} />
                    </>
                  ) : (
                    <>
                      <Figure label="Last lap" value={last ?? '--:--.--'} />
                      <Figure label="Best lap" value={best ?? '--:--.--'} />
                    </>
                  )}
                </div>
                <Row id="v3-level" label="Level">
                  <Choice labelledBy="v3-level" onPick={act.level} options={levels.map(({ id, name }) => ({ id, label: id === 'stunt' ? 'Stunt' : name }))} picked={level} />
                </Row>
                {paint}
              </div>
              <Row className="v3-looks" id="graphics-mode-label" label="Graphics">
                <Choice accent labelledBy="graphics-mode-label" onPick={act.look} options={looks} picked={look} title="Graphics (1, 2, 3)" />
              </Row>
            </>
          )}
          <div className="v3-lower">
            <Row id="v3-light" label="Light">
              <Choice
                labelledBy="v3-light" onPick={(id) => act.night(id === 'night')} picked={night ? 'night' : 'day'} title="Day or night (N)"
                options={[{ id: 'day', label: 'Day', mark: <Sun size={13} /> }, { id: 'night', label: 'Night', mark: <Moon size={12} /> }]}
              />
            </Row>
            <Row label="Sound">
              <button aria-label={muted ? 'Turn sound on (M)' : 'Turn sound off (M)'} aria-pressed={!muted} className="v3-choice" onClick={act.sound} style={{ '--of': 2, '--at': muted ? 1 : 0 } as CSSProperties} title="Sound (M)" type="button">
                <span aria-hidden="true" className="v3-pick" />
                <span data-on={!muted || undefined}>On</span>
                <span data-on={muted || undefined}>Off</span>
              </button>
            </Row>
            {stunt ? <p className="v3-hint">Hit the ramps with speed. Steer in the air to spin.</p> : (
              <Boards boards={boards} format={format} onReset={act.reset} resetting={resetting} status={boardStatus} />
            )}
            <p className="v3-keys"><span><b>WASD</b> or <b>arrows</b> to drive</span> <span><b>L</b> for lights</span> <span><b>C</b> for views</span> <span><b>M</b> for sound</span> <span><b>N</b> for night</span> <span><b>1 2 3</b> for graphics</span> <span className="v3-tip"><b>Stop</b> and <b>hold brake</b> for reverse</span></p>
          </div>
        </div>
      </div>
      {!waiting && (
        <div className="v3-spine">
          <h1>Apex Racer</h1>
          <Apex className="v3-spine-badge" dot={INK.cream} />
        </div>
      )}
    </div>
  );
});

function Row({ id, label, note, className = '', children }: { id?: string; label: string; note?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`v3-row ${className}`}>
      <div>
        <span className="v3-label" id={id}>{label}</span>
        {note && <em className="v3-label">{note}</em>}
      </div>
      {children}
    </div>
  );
}

type Option = { id: string; label: string; mark?: ReactNode };

/** One of a few, printed as a row of boxes with the chosen one inked in. Folded, that one is all there is. */
function Choice({ options, picked, onPick, labelledBy, accent, title, folded }: { folded?: boolean; options: readonly Option[]; picked: string; onPick: (id: string) => void; labelledBy: string; accent?: boolean; title?: string }) {
  const at = options.findIndex(({ id }) => id === picked);
  return (
    <div aria-labelledby={labelledBy} className="v3-choice" data-accent={accent} role="radiogroup" style={{ '--of': options.length, '--at': at, gridTemplateColumns: folded === undefined ? undefined : options.map(({ id }) => (folded && id !== picked ? '0fr' : '1fr')).join(' ') } as CSSProperties} title={title}>
      <span aria-hidden="true" className="v3-pick" />
      {options.map(({ id, label, mark }) => (
        <button aria-checked={id === picked} aria-label={folded ? `${label}, show the other looks` : undefined} data-on={id === picked || undefined} key={id} onClick={() => onPick(id)} role="radio" type="button">{mark}{label}</button>
      ))}
    </div>
  );
}

/** A chip of paint: the body colour with the band that runs over the car. */
function Paint({ color, mine, taken, onPick }: Keyed<{ color: string; mine: boolean; taken: boolean; onPick: (color: string) => void }>) {
  const { name, body, band } = liveryFor(color);
  return (
    <button
      aria-checked={mine} aria-label={taken ? `${name} (taken)` : name} className="v3-paint" disabled={taken} onClick={() => onPick(color)} role="radio"
      style={{ '--body': body, '--band': band } as CSSProperties} title={taken ? 'Taken by another driver' : name} type="button"
    />
  );
}

/** The results, once there are any. */
function Boards({ boards: { allTime, today }, status, format, resetting, onReset }: { boards: LeaderboardData; status: HudProps['boardStatus']; format: (ms: number) => string; resetting: boolean | null; onReset: () => void }) {
  const lists = Number(allTime.length > 0) + Number(today.length > 0);
  return (
    <>
      {lists > 0 && (
        <div className="v3-boards" data-lists={lists}>
          {allTime.length > 0 && <Board entries={allTime} format={format} title={`Top ${LEADERBOARD_LIMIT} all time`} />}
          {today.length > 0 && (
            <Board entries={today} format={format} title={`Top ${LEADERBOARD_LIMIT} today`}>
              {resetting !== null && <button className="v3-reset" disabled={resetting || status === 'loading'} onClick={onReset} type="button">{resetting ? 'Wait...' : 'Reset'}</button>}
            </Board>
          )}
        </div>
      )}
      {status === 'loading' && lists === 0 && <p className="v3-note">Loading top scores...</p>}
      {status === 'error' && <p className="v3-note v3-error">Leaderboard unavailable</p>}
    </>
  );
}

function Board({ title, entries, format, children }: { title: string; entries: LeaderboardEntry[]; format: (ms: number) => string; children?: ReactNode }) {
  return (
    <div className="v3-board">
      <div className="v3-board-head"><span>{title}</span>{children}</div>
      <ol aria-label={title}>
        {entries.map(({ initials, timeMs }, i) => (
          <li key={i}><i>{i + 1}</i> <b>{initials}</b><span aria-hidden="true" className="v3-dots" /><span>{format(timeMs)}</span></li>
        ))}
      </ol>
    </div>
  );
}

/** What just happened, on a ticket pushed out from behind the programme. */
function Ticket({ text, tone }: Keyed<Omit<NonNullable<HudProps['flash']>, 'id'>>) {
  const print = text.replace('±', '').replace(/(\d)s$/, '$1 sec');
  return (
    <div className="v3-ticket" data-long={print.length > 15 || undefined} data-tone={tone}>
      <span aria-hidden="true" className="v3-shade" />
      <span className="v3-paper">{print}</span>
    </div>
  );
}

function BestLap({ moment, leaving }: Keyed<{ moment: LapMoment; leaving: boolean }>) {
  return (
    <div className="v3-ticket v3-bestlap" data-leaving={leaving || undefined}>
      <span aria-hidden="true" className="v3-shade" />
      <span className="v3-paper">
        <span className="v3-label">Best lap</span>
        <strong>{moment.time}</strong>
        {moment.gap && <em>{moment.gap}</em>}
      </span>
    </div>
  );
}

/** A place on the leaderboard: the winner's wreath. */
function Victory({ moment, leaving }: Keyed<{ moment: LapMoment; leaving: boolean }>) {
  return (
    <div aria-live="polite" className="v3-victory" data-leaving={leaving || undefined} style={{ '--medal': MEDALS[(moment.place ?? 1) - 1] } as CSSProperties}>
      <div className="v3-disc">
        <Laurel className="v3-laurel" />
        <b>{moment.place}</b>
      </div>
      <div className="v3-ribbon" data-gap={moment.gap !== null || undefined} data-long={moment.time.length + (moment.gap?.length ?? 0) > 13 || undefined}>
        <span>New record</span>
        <p><strong>{moment.time}</strong>{moment.gap && <em>{moment.gap}</em>}</p>
      </div>
    </div>
  );
}

const CARDS = ['3', '2', '1', 'GO!'];

/** The starter's cards, slapped down one on top of the other. The pile goes when the cars do. */
function Countdown({ value }: { value: string | null }) {
  const at = value === null ? -1 : CARDS.indexOf(value);
  const [pile, setPile] = useState({ top: at, leaving: false });
  if (at >= 0 && (pile.top !== at || pile.leaving)) setPile({ top: at, leaving: false });
  if (at < 0 && pile.top >= 0 && !pile.leaving) setPile({ ...pile, leaving: true });
  const { leaving } = pile;
  useEffect(() => {
    if (!leaving) return;
    const id = window.setTimeout(() => setPile({ top: -1, leaving: false }), 350);
    return () => window.clearTimeout(id);
  }, [leaving]);

  return (
    <div className="v3-start" data-leaving={leaving || undefined}>
      <span aria-live="assertive" className="v3-spoken">{value}</span>
      {CARDS.slice(0, pile.top + 1).map((card, i) => (
        <div aria-hidden="true" className="v3-card" data-card={i} key={card}>
          <span className="v3-shade" />
          <span className="v3-paper"><b>{card === 'GO!' ? <>GO<i>!</i></> : card}</b></span>
        </div>
      ))}
    </div>
  );
}
