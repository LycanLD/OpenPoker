import { Home, LogOut, Settings, Users } from 'lucide-react';
import { runSweep } from '../lib/sweepNavigation';
import { GlassButton } from '@/components/liquid-glass';
import { GlassTabBar } from '@/components/liquid-glass/glass-tab-bar';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import loginBg from '../assets/login-bg.jpg';

export default function AppShell({ view, onViewChange, onLogout, showFriends = true, children }) {
  const { user, prepareLogout, completeLogout } = useAuth();
  const { t } = useSettings();

  const items = [
    { value: 'lobby', label: t('lobby'), icon: <Home className="size-5" strokeWidth={1.75} /> },
    ...(showFriends
      ? [{ value: 'friends', label: t('friends'), icon: <Users className="size-5" strokeWidth={1.75} /> }]
      : []),
    { value: 'settings', label: t('settings'), icon: <Settings className="size-5" strokeWidth={1.75} /> },
  ];

  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-[#060b16]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-20 bg-cover"
        style={{ backgroundImage: `url(${loginBg})`, backgroundPosition: '60% center' }}
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(4,9,18,.42) 0%, rgba(5,11,22,.68) 52%, rgba(4,9,18,.92) 100%)',
        }}
      />

      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#060b16]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt="" className="size-9 shrink-0 rounded-full border border-[#7fb3ff]/30 object-cover" />
            ) : (
              <span className="grid size-9 shrink-0 place-items-center rounded-full border border-[#7fb3ff]/30 bg-[#0c1b33] text-sm font-semibold text-[#9ecbff]">
                {user.displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-[-0.02em] text-[#f0f5fc]">{t('appName')}</p>
              <p className="truncate text-[11px] text-[#8ea3bf]">{t('playingAs', { name: user.displayName })}</p>
            </div>
          </div>
          <GlassButton
            size="sm"
            icon={<LogOut className="size-3.5" />}
            iconPosition="start"
            onClick={(event) => {
              const control = event.currentTarget;
              if (onLogout) {
                onLogout(control);
                return;
              }
              const work = prepareLogout();
              const change = () => completeLogout();
              if (!runSweep(control, work, change)) void work.then(change);
            }}
          >
            {t('logout')}
          </GlassButton>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-32 pt-6 sm:px-6 sm:pt-8">
        {children}
      </main>

      <div className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2">
        <GlassTabBar
          aria-label={t('appName')}
          value={view}
          onValueChange={onViewChange}
          items={items}
          className="app-tabbar"
          surface="frosted"
          lens="liquid"
          tint={0.5}
          blur={20}
          style={{
            width: items.length * 92 + 22,
            ['--tab-bar-accent']: '#9ecbff',
          }}
        />
      </div>
    </div>
  );
}
