import { useMemo } from 'react';

const POSITIONS = {
  2: [
    [50, 90],
    [50, 10],
  ],
  3: [
    [50, 90],
    [22, 18],
    [78, 18],
  ],
  4: [
    [50, 90],
    [15, 54],
    [50, 8],
    [85, 54],
  ],
  5: [
    [50, 90],
    [15, 68],
    [28, 14],
    [72, 14],
    [85, 68],
  ],
  6: [
    [50, 90],
    [16, 76],
    [16, 22],
    [50, 7],
    [84, 22],
    [84, 76],
  ],
};

export default function GameTableSurface({
  seats,
  myPlayerId,
  renderSeat,
  center,
  activeSeatId = null,
  showDeck = false,
  heightClass = 'h-[470px] md:h-[560px]',
  className = '',
}) {
  const ordered = useMemo(() => {
    if (!seats.length) return [];
    const myIndex = seats.findIndex((seat) => seat.id === myPlayerId);
    if (myIndex <= 0) return seats;
    return [...seats.slice(myIndex), ...seats.slice(0, myIndex)];
  }, [seats, myPlayerId]);

  const count = ordered.length;
  const slots = POSITIONS[count] || POSITIONS[6];
  const activeIndex = activeSeatId ? ordered.findIndex((seat) => seat.id === activeSeatId) : -1;
  let deckPos = null;
  if (showDeck) {
    if (activeIndex >= 0) {
      const [x, y] = slots[activeIndex] || POSITIONS[6][activeIndex];
      deckPos = [x + (50 - x) * 0.45, y + (50 - y) * 0.45];
    } else {
      deckPos = [50, 50];
    }
  }

  return (
    <div className={`relative mx-auto flex w-full max-w-5xl items-center justify-center ${heightClass} ${className}`}>
      <div className="poker-rail flex h-[58%] w-[94%] items-center justify-center rounded-[44px] p-2.5 md:h-[70%] md:w-[78%] md:rounded-[48px] md:p-4">
        <div className="poker-felt relative flex h-full w-full items-center justify-center rounded-[36px] md:rounded-[40px]">
          <div className="pointer-events-none absolute inset-3 rounded-[28px] border border-white/[0.06] md:inset-4 md:rounded-[32px]" />
          {center}
        </div>
      </div>

      {showDeck && deckPos && (
        <div
          data-deck-origin
          aria-hidden
          className="pointer-events-none absolute z-30 transition-[left,top] duration-500 ease-out"
          style={{ left: `${deckPos[0]}%`, top: `${deckPos[1]}%`, transform: 'translate(-50%,-50%)' }}
        >
          <div className="relative h-11 w-8">
            <div className="card-back-pattern absolute left-1 top-0 h-10 w-7 rotate-6 rounded-[4px] border border-white/50 opacity-70 shadow-[0_4px_10px_rgba(0,0,0,.35)]" />
            <div className="card-back-pattern absolute left-0 top-0 h-11 w-8 -rotate-3 rounded-[4px] border border-white/75 shadow-[0_6px_14px_rgba(0,0,0,.45)]" />
          </div>
        </div>
      )}

      {ordered.map((seat, index) => {
        const [x, y] = slots[index] || POSITIONS[6][index];
        return (
          <div
            key={seat.id}
            className="absolute z-20"
            style={{ left: `${x}%`, top: `${y}%`, transform: 'translate(-50%,-50%)' }}
          >
            {renderSeat(seat, index === 0)}
          </div>
        );
      })}
    </div>
  );
}
