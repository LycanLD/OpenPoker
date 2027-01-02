import { Check, Club, Heart, Spade, Zap } from 'lucide-react';
import PlayingCard from './PlayingCard';
import { GlassCard } from '@/components/liquid-glass';
import { useSettings } from '../context/SettingsContext';

export const GAME_MODES = [
  {
    id: 'holdem',
    nameKey: 'gameHoldem',
    descKey: 'gameHoldemDesc',
    icon: Spade,
    accent: '#60a5fa',
  },
  {
    id: 'xidach',
    nameKey: 'gameXidach',
    descKey: 'gameXidachDesc',
    icon: Heart,
    accent: '#34d399',
  },
  {
    id: 'bacao',
    nameKey: 'gameBacao',
    descKey: 'gameBacaoDesc',
    icon: Club,
    accent: '#fbbf24',
  },
  {
    id: 'tienlen',
    nameKey: 'gameTienLen',
    descKey: 'gameTienLenDesc',
    icon: Zap,
    accent: '#fb7185',
  },
];

function ModeVisual({ mode }) {
  if (mode === 'holdem') {
    return (
      <div className="flex items-center justify-center gap-1">
        {['As', 'Kd', '7c'].map((card, index) => (
          <div key={card} className="mode-holdem-card" style={{ '--i': index }}>
            <PlayingCard card={card} size="xs" />
          </div>
        ))}
        {[0, 1].map((slot) => (
          <div
            key={slot}
            className="mode-slot h-11 w-8 rounded-[4px] border border-dashed border-white/15 bg-black/10"
          />
        ))}
      </div>
    );
  }

  if (mode === 'xidach') {
    return (
      <div className="relative h-[84px] w-[156px]">
        <div className="mode-xd-card-a absolute left-0 top-2 origin-bottom-right -rotate-[18deg] drop-shadow-[0_5px_10px_rgba(0,0,0,.35)]">
          <PlayingCard card="As" size="sm" />
        </div>
        <div className="mode-xd-card-b absolute left-[27px] top-0 origin-bottom-left rotate-[7deg] drop-shadow-[0_5px_10px_rgba(0,0,0,.35)]">
          <PlayingCard card="Kh" size="sm" />
        </div>
        <div className="mode-xd-drawn absolute left-[52px] top-1 drop-shadow-[0_5px_10px_rgba(0,0,0,.35)]">
          <PlayingCard card="Qc" size="sm" />
        </div>

        <div className="absolute right-0 top-0 h-[82px] w-[62px] rotate-[14deg]">
          <div className="mode-xd-draw card-back-pattern absolute left-0 top-[38px] h-[58px] w-[40px] -rotate-[18deg] rounded-[5px] border border-white/80 shadow-[0_5px_12px_rgba(0,0,0,.45)]" />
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
              className="mode-bacao-card absolute left-1/2 top-1"
              style={{
                '--fan-x': `${offset}px`,
                '--fan-r': `${angle}deg`,
                '--i': index,
                transform: `translateX(calc(-50% + ${offset}px)) rotate(${angle}deg)`,
              }}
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
            className="mode-tl-card absolute left-1/2 top-2"
            style={{
              '--fan-x': `${offset}px`,
              '--fan-lift': `${lift}px`,
              '--fan-r': `${angle}deg`,
              '--i': index,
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
            <GlassCard
              key={mode.id}
              surface="frosted"
              material="tinted"
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onClick={() => onChange(mode.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onChange(mode.id);
                }
              }}
              className={`mode-card group relative flex min-h-[200px] cursor-pointer select-none flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[#0b162a]/75 p-4 text-left outline-none backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-sky-300/70 ${
                selected ? 'ring-2 ring-sky-300/60' : ''
              }`}
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 transition-opacity duration-200"
                style={{
                  opacity: selected ? 1 : 0.55,
                  background: `radial-gradient(110% 75% at 50% 8%, ${mode.accent}${selected ? '2b' : '14'}, transparent 68%)`,
                }}
              />

              <div className="relative flex items-start justify-between gap-2">
                <span
                  className="grid size-9 place-items-center rounded-xl border backdrop-blur-md"
                  style={{
                    borderColor: `${mode.accent}4d`,
                    backgroundColor: `${mode.accent}1a`,
                    color: mode.accent,
                  }}
                >
                  <Icon className="size-[18px]" strokeWidth={1.8} />
                </span>
                {selected && (
                  <span
                    className="grid size-5 place-items-center rounded-full text-[#06101f] shadow-[0_0_12px_rgba(255,255,255,.18)]"
                    style={{ backgroundColor: mode.accent }}
                  >
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="pointer-events-none relative flex flex-1 items-center justify-center py-2">
                <div className="scale-[0.82] transition-transform duration-300 group-hover:scale-[0.88] sm:scale-90 lg:scale-100">
                  <ModeVisual mode={mode.id} />
                </div>
              </div>

              <p className="relative text-sm font-semibold tracking-[-0.01em] text-[#f0f5fc]">
                {t(mode.nameKey)}
              </p>
              <p className="relative mt-1 text-[11px] leading-relaxed text-[#9fb0c8]">{t(mode.descKey)}</p>
              <span
                aria-hidden
                className={`pointer-events-none absolute inset-x-4 bottom-0 h-px transition-opacity duration-200 ${
                  selected ? 'opacity-90' : 'opacity-0 group-hover:opacity-50'
                }`}
                style={{ background: `linear-gradient(90deg, transparent, ${mode.accent}, transparent)` }}
              />
            </GlassCard>
          );
        })}
      </div>
    </section>
  );
}
