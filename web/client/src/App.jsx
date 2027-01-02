import AuthPage from './components/AuthPage';
import AuthenticatedApp from './components/AuthenticatedApp';
import { useAuth } from './context/AuthContext';
import { useSettings } from './context/SettingsContext';

export default function App() {
  const { user, loading, login, register, completeAuthentication, prepareGuest, completeGuestLogin } = useAuth();
  const { t } = useSettings();

  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#060b16]">
        <p className="text-sm text-[#8ea3bf]">{t('loading')}</p>
      </main>
    );
  }

  return user ? <AuthenticatedApp /> : (
    <AuthPage
      login={login}
      register={register}
      completeAuthentication={completeAuthentication}
      prepareGuest={prepareGuest}
      completeGuestLogin={completeGuestLogin}
    />
  );
}
