import React from 'react';

const SUIT_META = {
  s: { symbol: '♠', color: 'text-slate-900' },
  c: { symbol: '♣', color: 'text-slate-900' },
  h: { symbol: '♥', color: 'text-rose-600' },
  d: { symbol: '♦', color: 'text-rose-600' },
};

const SIZE_CLASSES = {
  xs: 'w-8 h-11 text-[10px] rounded',
  sm: 'w-10 h-14 text-xs rounded-md',
  md: 'w-12 h-[68px] sm:w-14 sm:h-20 text-sm rounded-lg',
  lg: 'w-14 h-20 sm:w-16 sm:h-[92px] text-base rounded-lg',
};

export default function PlayingCard({ card, faceDown = false, size = 'md', highlight = false }) {
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  if (faceDown || !card) {
    return (
      <div
        className={`${sizeClass} card-back-pattern border-2 border-white/90 shadow-md flex items-center justify-center select-none animate-dealIn`}
      >
        <div className="w-[72%] h-[78%] rounded-sm border border-sky-200/40" />
      </div>
    );
  }

  const rawRank = card[0];
  const suit = card[1];
  const rank = rawRank === 'T' ? '10' : rawRank;
  const meta = SUIT_META[suit] || SUIT_META.s;

  return (
    <div
      className={`${sizeClass} bg-white border ${
        highlight ? 'border-amber-400 ring-2 ring-amber-400/70 -translate-y-1' : 'border-slate-300'
      } shadow-lg relative flex flex-col justify-between p-1 select-none transition-transform animate-dealIn`}
    >
      <div className={`font-bold leading-none ${meta.color} flex flex-col items-start`}>
        <span>{rank}</span>
        <span className="text-[0.8em] leading-none">{meta.symbol}</span>
      </div>
      <div
        className={`absolute inset-0 flex items-center justify-center pointer-events-none ${meta.color} opacity-90`}
      >
        <span className={size === 'xs' ? 'text-sm' : size === 'sm' ? 'text-lg' : 'text-2xl sm:text-3xl'}>
          {meta.symbol}
        </span>
      </div>
      <div className={`font-bold leading-none ${meta.color} flex flex-col items-end rotate-180`}>
        <span>{rank}</span>
      </div>
    </div>
  );
}
