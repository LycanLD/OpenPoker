import { Check, Club, Heart, Spade, Zap } from 'lucide-react';
import PlayingCard from './PlayingCard';
import { useSettings } from '../context/SettingsContext';

export const GAME_MODES = [
  {
    id: 'holdem',
    nameKey: 'gameHoldem',
    descKey: 'gameHoldemDesc',
    icon: Spade,
    accent: '#60a5fa',
    card: 'from-sky-500/25 via-blue-600/10 to-[#071120] border-sky-400/35',
    iconBox: 'border-sky-300/30 bg-sky-500/15 text-sky-200',
  },
  {
    id: 'xidach',
    nameKey: 'gameXidach',
    descKey: 'gameXidachDesc',
    icon: Heart,
    accent: '#34d399',
    card: 'from-emerald-500/25 via-teal-600/10 to-[#071120] border-emerald-400/35',
    iconBox: 'border-emerald-300/30 bg-emerald-500/15 text-emerald-200',
  },
  {
    id: 'bacao',
    nameKey: 'gameBacao',
    descKey: 'gameBacaoDesc',
    icon: Club,
    accent: '#fbbf24',
    card: 'from-amber-500/25 via-orange-600/10 to-[#071120] border-amber-400/35',
    iconBox: 'border-amber-300/30 bg-amber-500/15 text-amber-200',
  },
  {
    id: 'tienlen',
    nameKey: 'gameTienLen',
    descKey: 'gameTienLenDesc',
    icon: Zap,
    accent: '#fb7185',
    card: 'from-rose-500/25 via-pink-600/10 to-[#071120] border-rose-400/35',
    iconBox: 'border-rose-300/30 bg-rose-500/15 text-rose-200',
  },
];

function BackCard({ className = '' }) {
  return (
    <div
      className={`card-back-pattern h-14 w-10 rounded-[5px] border border-white/70 shadow-[0_6px_14px_rgba(0,0,0,.45)] ${className}`}
    />
  );
}

function ModeVisual({ mode }) {
  if (mode === 'holdem') {
    return (
      <div className="flex items-center justify-center gap-1">
        {['As', 'Kd', '7c'].map((card) => (
          <PlayingCard key={card} card={card} size="xs" />
        ))}
        {[0, 1].map((slot) => (
          <div
            key={slot}
            className="h-11 w-8 rounded-[4px] border border-dashed border-white/20 bg-black/10"
          />
        ))}
      </div>
    );
  }

  if (mode === 'xidach') {
    return (
      <div className="relative h-[84px] w-[156px]">
        <div className="absolute left-0 top-2 origin-bottom-right -rotate-[18deg] drop-shadow-[0_5px_10px_rgba(0,0,0,.35)]">
          <PlayingCard card="As" size="sm" />
        </div>
        <div className="absolute left-[27px] top-0 origin-bottom-left rotate-[7deg] drop-shadow-[0_5px_10px_rgba(0,0,0,.35)]">
          <PlayingCard card="Kh" size="sm" />
        </div>

        <div className="absolute right-0 top-0 h-[82px] w-[62px] rotate-[14deg]">
          {/* Bottom card slipping out from under the deck */}
          <div className="card-back-pattern absolute left-0 top-[38px] h-[58px] w-[40px] -rotate-[18deg] rounded-[5px] border border-white/80 shadow-[0_5px_12px_rgba(0,0,0,.45)]" />
          {/* Thick face-down deck */}
          <div className="card-back-pattern absolute left-[12px] top-[6px] h-[58px] w-[40px] rotate-[4deg] rounded-[5px] border border-white/55 opacity-80" />
          <div className="card-back-pattern absolute left-[10px] top-[4px] h-[58px] w-[40px] rotate-[2deg] rounded-[5px] border border-white/65 opacity-90" />
          <div className="card-back-pattern absolute left-[8px] top-[2px] h-[58px] w-[40px] rotate-[1deg] rounded-[5px] border border-white/75" />
          <div className="card-back-pattern absolute left-[6px] top-0 h-[58px] w-[40px] rounded-[5px] border border-white/90 shadow-[0_8px_16px_rgba(0,0,0,.5)]" />
        </div>
      </div>
    );
  }

  if (mode === 'bacao') {
    return (
      <div className="relative h-[68px] w-[124px]">
        {['As', '7d', '9h'].map((card, index) => {
          const offset = (index - 1) * 22;
          const angle = (index - 1) * 17;
          return (
            <div
              key={card}
              className="absolute left-1/2 top-1"
              style={{ transform: `translateX(calc(-50% + ${offset}px)) rotate(${angle}deg)` }}
            >
              <PlayingCard card={card} size="sm" />
            </div>
          );
        })}
      </div>
    );
  }

  const cards = ['3s', '4h', '5d', '6c', '7s'];
  return (
    <div className="relative h-[68px] w-[150px]">
      {cards.map((card, index) => {
        const offset = (index - 2) * 24;
        const angle = (index - 2) * 7;
        const lift = Math.abs(index - 2) * 2;
        return (
          <div
            key={card}
            className="absolute left-1/2 top-2"
            style={{
              transform: `translateX(calc(-50% + ${offset}px)) translateY(-${lift}px) rotate(${angle}deg)`,
            }}
          >
            <PlayingCard card={card} size="xs" />
          </div>
        );
      })}
    </div>
  );
}

export default function GameModeSelector({ value, onChange }) {
  const { t } = useSettings();
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-[#f0f5fc]">{t('chooseGame')}</h2>
        <p className="mt-1 text-sm text-[#8ea3bf]">{t('chooseGameSubtitle')}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {GAME_MODES.map((mode) => {
          const Icon = mode.icon;
          const selected = value === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(mode.id)}
              className={`group relative isolate flex min-h-[200px] flex-col overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left transition duration-200 hover:-translate-y-0.5 ${mode.card} ${
                selected ? 'ring-2 ring-offset-2 ring-offset-[#060b16]' : 'opacity-85 hover:opacity-100'
              }`}
              style={selected ? { '--tw-ring-color': mode.accent } : undefined}
            >
              <div className="flex items-start justify-between gap-2">
                <span className={`grid size-10 place-items-center rounded-xl border ${mode.iconBox}`}>
                  <Icon className="size-5" strokeWidth={1.8} />
                </span>
                {selected && (
                  <span
                    className="grid size-5 place-items-center rounded-full text-[#06101f]"
                    style={{ backgroundColor: mode.accent }}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="pointer-events-none flex flex-1 items-center justify-center py-2">
                <div className="scale-[0.82] transition-transform duration-300 group-hover:scale-[0.88] sm:scale-90 lg:scale-100">
                  <ModeVisual mode={mode.id} />
                </div>
              </div>

              <p className="relative text-sm font-semibold tracking-[-0.01em] text-[#f0f5fc]">
                {t(mode.nameKey)}
              </p>
              <p className="relative mt-1 text-[11px] leading-relaxed text-[#9fb0c8]">{t(mode.descKey)}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
