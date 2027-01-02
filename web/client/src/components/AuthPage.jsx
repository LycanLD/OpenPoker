import { useState } from 'react';
import { LogIn, Spade, UserPlus, UserRound } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { useSettings } from '../context/SettingsContext';
import { translateApiError } from '../lib/format';
import loginBg from '../assets/login-bg.jpg';
import { runSweep } from '../lib/sweepNavigation';

export default function AuthPage({ login, register, completeAuthentication, prepareGuest, completeGuestLogin }) {
  const { t, language, setLanguage } = useSettings();
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const control = event.nativeEvent.submitter || event.currentTarget.querySelector('button[type="submit"]');
    setError('');
    if (!username.trim()) {
      setError(t('authUsernameRequired'));
      return;
    }
    if (!password) {
      setError(t('authPasswordRequired'));
      return;
    }
    if (isRegister && password.length < 8) {
      setError(t('authInvalidPassword'));
      return;
    }
    setBusy(true);
    try {
      const request = isRegister
        ? register({
            username: username.trim(),
            password,
            displayName: displayName.trim() || undefined,
            inviteCode: inviteCode.trim() || undefined,
          })
        : login(username.trim(), password);
      const data = await request;
      const swept = runSweep(control, Promise.resolve(), () => completeAuthentication(data));
      if (!swept) completeAuthentication(data);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="animate-page-enter relative isolate flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="absolute inset-0 -z-20 bg-cover"
        style={{ backgroundImage: `url(${loginBg})`, backgroundPosition: '60% center' }}
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(4,9,18,.42) 0%, rgba(5,11,22,.68) 52%, rgba(4,9,18,.92) 100%)',
        }}
      />

      <section className="w-full max-w-[420px]">
        <div className="mb-4 flex justify-end">
          <GlassTabs
            aria-label={t('language')}
            surface="liquid"
            size="md"
            value={language}
            onValueChange={setLanguage}
            options={[
              { value: 'vi', label: t('vietnamese') },
              { value: 'en', label: t('english') },
            ]}
          />
        </div>
        <header className="mb-7 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl border border-[#7fb3ff]/35 bg-[#0a1628]/80 text-[#a8c9ff] shadow-[inset_0_1px_0_rgba(255,255,255,.1)] backdrop-blur">
            <Spade className="size-6" strokeWidth={1.8} />
          </div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#f3f6fc]">{t('appName')}</h1>
          <p className="mt-1.5 text-sm text-[#a8b7cd]">{t('tagline')}</p>
        </header>

        <div className="rounded-[26px] border border-white/10 bg-[#08101d]/78 p-5 shadow-[0_30px_80px_rgba(0,0,0,.5)] backdrop-blur-xl sm:p-7">
          <div className="mb-6 flex justify-center">
            <GlassTabs
              aria-label={isRegister ? t('register') : t('login')}
              surface="liquid"
              size="lg"
              value={mode}
              onValueChange={(value) => {
                setMode(value);
                setError('');
              }}
              options={[
                { value: 'login', label: t('login') },
                { value: 'register', label: t('register') },
              ]}
            />
          </div>

          <div key={mode} className="animate-auth-enter mb-5">
            <h2 className="text-xl font-semibold tracking-[-0.02em] text-[#f0f4fb]">
              {isRegister ? t('createYourAccount') : t('welcomeBack')}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-[#9fb0c8]">
              {isRegister ? t('registerSubtitle') : t('loginSubtitle')}
            </p>
          </div>

          <form className="flex flex-col" onSubmit={submit}>
            <div className="mb-4 flex flex-col gap-1.5">
              <label htmlFor="auth-username" className="px-1 text-xs font-medium text-[#aebbd0]">
                {t('username')}
              </label>
              <GlassInput
                id="auth-username"
                name="username"
                size="lg"
                value={username}
                onValueChange={(value) => setUsername(value)}
                placeholder={t('usernamePlaceholder')}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                className="w-full"
                clearable={false}
              />
            </div>

            <div
              className={`grid transition-[grid-template-rows,opacity,margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isRegister
                  ? 'mb-4 grid-rows-[1fr] opacity-100'
                  : 'pointer-events-none mb-0 grid-rows-[0fr] opacity-0'
              }`}
              aria-hidden={!isRegister}
            >
              <div
                className={`overflow-hidden transition-[opacity,transform] duration-300 ease-out ${
                  isRegister ? 'translate-y-0 opacity-100 delay-75' : 'translate-y-2 opacity-0'
                }`}
              >
                <div className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="auth-display-name" className="px-1 text-xs font-medium text-[#aebbd0]">
                      {t('displayName')} <span className="text-[#6f819a]">({t('optional')})</span>
                    </label>
                    <GlassInput
                      id="auth-display-name"
                      name="displayName"
                      size="lg"
                      value={displayName}
                      onValueChange={(value) => setDisplayName(value)}
                      placeholder={t('displayNamePlaceholder')}
                      autoComplete="nickname"
                      maxLength={24}
                      tabIndex={isRegister ? 0 : -1}
                      className="w-full"
                      clearable={false}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="auth-invite" className="px-1 text-xs font-medium text-[#aebbd0]">
                      {t('inviteCode')} <span className="text-[#6f819a]">({t('optional')})</span>
                    </label>
                    <GlassInput
                      id="auth-invite"
                      name="inviteCode"
                      size="lg"
                      value={inviteCode}
                      onValueChange={(value) => setInviteCode(value)}
                      placeholder={t('inviteCodePlaceholder')}
                      autoComplete="off"
                      tabIndex={isRegister ? 0 : -1}
                      className="w-full"
                      clearable={false}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mb-4 flex flex-col gap-1.5">
              <label htmlFor="auth-password" className="px-1 text-xs font-medium text-[#aebbd0]">
                {t('password')}
              </label>
              <GlassInput
                id="auth-password"
                name="password"
                type="password"
                size="lg"
                value={password}
                onValueChange={(value) => setPassword(value)}
                placeholder={t('passwordPlaceholder')}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                className="w-full"
                clearable={false}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="animate-auth-enter mb-4 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
              >
                {error}
              </p>
            )}

            <GlassButton
              type="submit"
              size="lg"
              material="tinted"
              className="w-full bg-[#2563eb] text-white"
              icon={isRegister ? <UserPlus className="size-4" /> : <LogIn className="size-4" />}
              iconPosition="start"
              disabled={busy}
            >
              {busy ? t('loading') : isRegister ? t('createAccount') : t('signIn')}
            </GlassButton>
          </form>

          {!isRegister && (
            <>
              <div className="my-5 flex items-center gap-3">
                <span className="h-px flex-1 bg-white/10" />
                <span className="text-[11px] uppercase tracking-[0.16em] text-[#6f819a]">{t('or')}</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <GlassButton
                size="lg"
                className="w-full"
                icon={<UserRound className="size-4" />}
                iconPosition="start"
                onClick={(event) => {
                  const guest = prepareGuest();
                  if (!runSweep(event.currentTarget, Promise.resolve(), () => completeGuestLogin(guest))) {
                    completeGuestLogin(guest);
                  }
                }}
              >
                {t('playAsGuest')}
              </GlassButton>
              <p className="mt-2 text-center text-[11px] leading-relaxed text-[#71829a]">{t('guestNote')}</p>
            </>
          )}

          <div className="mt-5 flex items-center justify-between gap-3 text-xs text-[#74859c]">
            <span>{t('playMoneyOnly')}</span>
            <button
              type="button"
              className="shrink-0 text-[#c8d7ea] underline decoration-white/20 underline-offset-4 transition hover:text-white"
              onClick={() => {
                setMode(isRegister ? 'login' : 'register');
                setError('');
              }}
            >
              {isRegister ? t('haveAccount') : t('noAccount')}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
