import { Check, Club, Heart, Spade, Zap } from 'lucide-react';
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
              className={`group relative isolate overflow-hidden rounded-2xl border bg-gradient-to-br p-4 text-left transition duration-200 hover:-translate-y-0.5 ${mode.card} ${
                selected ? 'ring-2 ring-offset-2 ring-offset-[#060b16]' : 'opacity-85 hover:opacity-100'
              }`}
              style={selected ? { '--tw-ring-color': mode.accent } : undefined}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute -right-5 -bottom-6 opacity-[0.08] transition-transform duration-300 group-hover:scale-110"
              >
                <Icon className="size-28" strokeWidth={1.2} />
              </div>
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
              <p className="relative mt-4 text-sm font-semibold tracking-[-0.01em] text-[#f0f5fc]">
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
