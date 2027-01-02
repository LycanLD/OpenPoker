import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { playSound } from '../lib/sound';

const SUIT_META = {
  s: { symbol: '♠', label: 'spades' },
  c: { symbol: '♣', label: 'clubs' },
  h: { symbol: '♥', label: 'hearts' },
  d: { symbol: '♦', label: 'diamonds' },
};

const SIZE_CLASSES = {
  xs: 'w-8 h-11 text-[10px] rounded-[9px]',
  sm: 'w-10 h-14 text-xs rounded-[10px]',
  md: 'w-12 h-[68px] sm:w-14 sm:h-20 text-sm rounded-[12px]',
  lg: 'w-14 h-20 sm:w-16 sm:h-[92px] text-base rounded-[14px]',
};

const RANK_LABELS = {
  T: '10',
  J: 'J',
  Q: 'Q',
  K: 'K',
  A: 'A',
};

function suitColor(suit, fourColor) {
  if (!fourColor) return suit === 'h' || suit === 'd' ? 'text-[#c2394a]' : 'text-[#141917]';
  if (suit === 'h') return 'text-[#c2394a]';
  if (suit === 'd') return 'text-[#2a6fb5]';
  if (suit === 'c') return 'text-[#1a7a4b]';
  return 'text-[#141917]';
}

export default function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  highlight = false,
  animateDeal = false,
  dealDelay = 0,
  reveal = false,
}) {
  const { fourColorDeck, reduceMotion, sound } = useSettings();
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  const ref = useRef(null);
  const hasCard = Boolean(card);
  const showFace = hasCard && !faceDown;
  const [faceUp, setFaceUp] = useState(showFace && !animateDeal);

  useLayoutEffect(() => {
    if (!animateDeal || reduceMotion || !ref.current) return undefined;
    const element = ref.current;
    const decks = [...document.querySelectorAll('[data-deck-origin]')];
    const deck = decks.find((candidate) => {
      const rect = candidate.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    if (!deck) return undefined;
    const cardRect = element.getBoundingClientRect();
    const deckRect = deck.getBoundingClientRect();
    const dx = deckRect.left + deckRect.width / 2 - (cardRect.left + cardRect.width / 2);
    const dy = deckRect.top + deckRect.height / 2 - (cardRect.top + cardRect.height / 2);
    if (animateDeal) playSound('card', sound);
    const animation = element.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(0.86) rotate(-7deg)`, opacity: 0 },
        { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
      ],
      {
        duration: 420,
        delay: dealDelay,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        fill: 'backwards',
      }
    );
    return () => animation.cancel();
    // The deal animation is intentionally only measured when the card mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!reveal || reduceMotion || !ref.current) return undefined;
    const center = document.querySelector('[data-table-center]');
    if (!center) return undefined;
    const cardRect = ref.current.getBoundingClientRect();
    const centerRect = center.getBoundingClientRect();
    const dx = (centerRect.left + centerRect.width / 2 - (cardRect.left + cardRect.width / 2)) * 0.16;
    const dy = (centerRect.top + centerRect.height / 2 - (cardRect.top + cardRect.height / 2)) * 0.16;
    const animation = ref.current.animate(
      [
        { transform: 'translate(0, 0) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(1.06)`, offset: 0.5 },
        { transform: 'translate(0, 0) scale(1)' },
      ],
      { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    );
    return () => animation.cancel();
  }, [reveal, reduceMotion]);

  useEffect(() => {
    if (showFace) {
      const id = requestAnimationFrame(() => setFaceUp(true));
      return () => cancelAnimationFrame(id);
    }
    setFaceUp(false);
    return undefined;
  }, [showFace]);

  const rawRank = card?.[0] || '';
  const suit = card?.[1] || 's';
  const rank = RANK_LABELS[rawRank] || rawRank;
  const meta = SUIT_META[suit] || SUIT_META.s;
  const color = suitColor(suit, fourColorDeck);

  return (
    <div
      ref={ref}
      className={`${sizeClass} card-3d relative select-none ${
        highlight ? 'ring-2 ring-[#60a5fa]/80 ring-offset-1 ring-offset-[#0b244a]' : ''
      } ${reveal ? 'card-reveal' : ''}`}
    >
      <div className={`card-flipper ${faceUp ? 'is-face-up' : ''}`}>
        <div className="card-face card-face-back card-back-pattern border border-white/75 shadow-[0_6px_16px_rgba(0,0,0,.45)]">
          <div className="absolute inset-[9%] rounded-[inherit] border border-[#7fb3ff]/35" />
        </div>
        <div className="card-face card-face-front bg-[#f7f4ec] border border-black/15 shadow-[0_6px_16px_rgba(0,0,0,.45)]">
          {hasCard ? (
            <div className="relative flex h-full w-full flex-col justify-between p-1">
              <div className={`flex flex-col items-start font-bold leading-none ${color}`}>
                <span>{rank}</span>
                <span className="text-[0.78em] leading-none">{meta.symbol}</span>
              </div>
              <div className={`pointer-events-none absolute inset-0 flex items-center justify-center ${color}`}>
                <span className={size === 'xs' ? 'text-base' : size === 'sm' ? 'text-xl' : 'text-2xl sm:text-3xl'}>
                  {meta.symbol}
                </span>
              </div>
              <div className={`flex rotate-180 flex-col items-end font-bold leading-none ${color}`}>
                <span>{rank}</span>
                <span className="text-[0.78em] leading-none">{meta.symbol}</span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
