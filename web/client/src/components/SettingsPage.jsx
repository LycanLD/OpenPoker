import { useRef, useState } from 'react';
import { Check, ImagePlus, LogOut, Volume2, Palette, Languages, Accessibility } from 'lucide-react';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { formatDate } from '../lib/format';
import { runSweep } from '../lib/sweepNavigation';

function SettingRow({ icon, title, description, children }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
      <div className="flex min-w-0 gap-3">
        <span className="mt-0.5 text-[#9db3d1]">{icon}</span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-[#eef4fc]">{title}</p>
          {description && <p className="mt-0.5 text-xs leading-relaxed text-[#8ea3bf]">{description}</p>}
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function SettingsPage({ onBack, onLogout }) {
  const { user, logout, prepareLogout, completeLogout, updateProfile } = useAuth();
  const { language, setLanguage, sound, fourColorDeck, reduceMotion, update, t } = useSettings();
  const [username, setUsername] = useState(user.username || '');
  const [displayName, setDisplayName] = useState(user.displayName);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [profileError, setProfileError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const avatarInputRef = useRef(null);

  const handleLogout = (control) => {
    if (onLogout) {
      onLogout(control);
      return;
    }
    const work = prepareLogout();
    const change = () => completeLogout();
    if (!runSweep(control, work, change)) void work.then(change);
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    if (profileBusy || user.isGuest) return;
    setProfileBusy(true);
    setProfileError('');
    setProfileSaved(false);
    try {
      await updateProfile({ username: username.trim(), displayName: displayName.trim(), avatarUrl: avatarUrl || null });
      setProfileSaved(true);
    } catch (error) {
      setProfileError(error.message || t('errGeneric'));
    } finally {
      setProfileBusy(false);
    }
  };

  const selectAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type) || file.size > 256 * 1024) {
      setProfileError(t('avatarInvalid'));
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const side = Math.min(image.naturalWidth, image.naturalHeight, 384);
        canvas.width = side;
        canvas.height = side;
        const context = canvas.getContext('2d');
        if (!context) {
          setProfileError(t('avatarInvalid'));
          return;
        }
        const sx = Math.floor((image.naturalWidth - side) / 2);
        const sy = Math.floor((image.naturalHeight - side) / 2);
        context.drawImage(image, sx, sy, side, side, 0, 0, side, side);
        const webp = canvas.toDataURL('image/webp', 0.82);
        const encoded = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.82);
        if (encoded.length > 340_000) {
          setProfileError(t('avatarInvalid'));
          return;
        }
        setAvatarUrl(encoded);
        setProfileError('');
        setProfileSaved(false);
      };
      image.onerror = () => setProfileError(t('avatarInvalid'));
      image.src = String(reader.result || '');
    };
    reader.onerror = () => setProfileError(t('avatarInvalid'));
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header>
        <button
          type="button"
          onClick={(event) => onBack?.(event.currentTarget)}
          className="mb-3 text-xs font-medium text-[#94a8c4] transition hover:text-white"
        >
          ← {t('back')}
        </button>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[#f0f5fc]">{t('settings')}</h1>
        <p className="mt-1 text-sm text-[#94a8c4]">{t('settingsSubtitle')}</p>
      </header>

      <section className="panel rounded-2xl px-5 py-2">
        <SettingRow icon={<Languages className="size-4" />} title={t('language')}>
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
        </SettingRow>
      </section>

      <section className="panel rounded-2xl px-5 py-2">
        <SettingRow icon={<Volume2 className="size-4" />} title={t('sound')} description={t('soundDescription')}>
          <Switch
            label=""
            checked={sound}
            onChange={(checked) => update({ sound: checked })}
            color="#2563eb"
          />
        </SettingRow>
        <div className="h-px bg-white/[0.06]" />
        <SettingRow
          icon={<Palette className="size-4" />}
          title={t('fourColorDeck')}
          description={t('fourColorDescription')}
        >
          <Switch
            label=""
            checked={fourColorDeck}
            onChange={(checked) => update({ fourColorDeck: checked })}
            color="#2563eb"
          />
        </SettingRow>
        <div className="h-px bg-white/[0.06]" />
        <SettingRow
          icon={<Accessibility className="size-4" />}
          title={t('reduceMotion')}
          description={t('reduceMotionDescription')}
        >
          <Switch
            label=""
            checked={reduceMotion}
            onChange={(checked) => update({ reduceMotion: checked })}
            color="#2563eb"
          />
        </SettingRow>
      </section>

      <section className="panel rounded-2xl p-5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            disabled={user.isGuest}
            onClick={() => avatarInputRef.current?.click()}
            aria-label={t('changeAvatar')}
            className="group relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#7fb3ff]/30 bg-[#0c1b33] text-lg font-semibold text-[#9ecbff] transition hover:border-[#9ecbff]/70 disabled:cursor-default"
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="size-full object-cover" />
            ) : (
              user.displayName.slice(0, 1).toUpperCase()
            )}
            {!user.isGuest && (
              <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition group-hover:opacity-100">
                <ImagePlus className="size-5" />
              </span>
            )}
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8ea3bf]">{t('profile')}</p>
            <p className="mt-1 truncate text-lg font-semibold tracking-[-0.02em] text-[#f0f5fc]">{user.displayName}</p>
            <p className="truncate text-sm text-[#94a8c4]">{user.isGuest ? t('guestMode') : `@${user.username}`}</p>
          </div>
        </div>

        {user.isGuest ? (
          <p className="mt-4 text-xs leading-relaxed text-[#7c92af]">{t('guestNote')}</p>
        ) : (
          <form className="mt-5 flex flex-col gap-3" onSubmit={saveProfile}>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={selectAvatar}
            />
            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#aebbd0]">
              {t('username')}
              <GlassInput
                aria-label={t('username')}
                surface="liquid"
                size="md"
                value={username}
                onValueChange={(value) => {
                  setUsername(String(value));
                  setProfileSaved(false);
                }}
                minLength={3}
                maxLength={20}
                autoCapitalize="none"
                spellCheck={false}
                className="w-full"
                clearable={false}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#aebbd0]">
              {t('displayName')}
              <GlassInput
                aria-label={t('displayName')}
                surface="liquid"
                size="md"
                value={displayName}
                onValueChange={(value) => {
                  setDisplayName(String(value));
                  setProfileSaved(false);
                }}
                maxLength={24}
                className="w-full"
                clearable={false}
              />
            </label>
            <p className="text-xs text-[#7c92af]">
              @{user.username} · {t('memberSince', { date: formatDate(user.createdAt, language) })}
            </p>
            {profileError && <p role="alert" className="text-xs text-rose-300">{profileError}</p>}
            {profileSaved && <p className="text-xs text-sky-300">{t('profileSaved')}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <GlassButton type="submit" size="md" material="tinted" className="bg-[#2563eb] text-white" disabled={profileBusy}>
                {profileBusy ? t('loading') : t('save')}
              </GlassButton>
              <GlassButton size="md" icon={<LogOut className="size-4" />} iconPosition="start" onClick={(event) => handleLogout(event.currentTarget)}>
                {t('logout')}
              </GlassButton>
            </div>
          </form>
        )}
        {user.isGuest && (
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <GlassButton size="md" icon={<LogOut className="size-4" />} iconPosition="start" onClick={(event) => handleLogout(event.currentTarget)}>
              {t('logout')}
            </GlassButton>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#7c92af]">
              <Check className="size-3.5 text-[#7dd3fc]" />
              {t('playMoneyOnly')}
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
