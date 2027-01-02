import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Search, UserMinus, UserPlus, X } from 'lucide-react';
import { GlassButton, GlassCard } from '@/components/liquid-glass';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { useSettings } from '../context/SettingsContext';
import {
  apiFriends,
  apiRemoveFriend,
  apiRespondFriendRequest,
  apiSearchUsers,
  apiSendFriendRequest,
} from '../lib/api';
import { translateApiError } from '../lib/format';

function Avatar({ user }) {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-xs font-semibold text-[#d6e2f2]">
      {user.displayName.slice(0, 1).toUpperCase()}
    </span>
  );
}

function PersonRow({ user, children }) {
  return (
    <GlassCard surface="frosted" material="tinted" className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#0b162a]/55 px-3 py-2.5 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-3">
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="size-9 shrink-0 rounded-full border border-white/10 object-cover" />
        ) : (
          <Avatar user={user} />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-[#eef4fc]">{user.displayName}</p>
          <p className="truncate text-xs text-[#8ea3bf]">@{user.username}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </GlassCard>
  );
}

export default function FriendsPage() {
  const { t } = useSettings();
  const [friends, setFriends] = useState([]);
  const [incoming, setIncoming] = useState([]);
  const [outgoing, setOutgoing] = useState([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const friendIds = useMemo(() => new Set(friends.map((friend) => friend.id)), [friends]);
  const outgoingIds = useMemo(() => new Set(outgoing.map((request) => request.toUserId)), [outgoing]);
  const incomingFromIds = useMemo(
    () => new Set(incoming.map((request) => request.fromUserId)),
    [incoming]
  );

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await apiFriends();
      setFriends(data.friends);
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const data = await apiSearchUsers(trimmed);
        setResults(data.users);
      } catch (caught) {
        setError(translateApiError(caught, t));
      } finally {
        setSearching(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query, t]);

  const sendRequest = async (userId) => {
    setBusy(userId);
    setError('');
    try {
      await apiSendFriendRequest(userId);
      await load();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy('');
    }
  };

  const respond = async (requestId, accept) => {
    setBusy(requestId);
    setError('');
    try {
      await apiRespondFriendRequest(requestId, accept);
      await load();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy('');
    }
  };

  const remove = async (friendId) => {
    setBusy(friendId);
    setError('');
    try {
      await apiRemoveFriend(friendId);
      await load();
    } catch (caught) {
      setError(translateApiError(caught, t));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="flex flex-col gap-7">
      <header>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[#f0f5fc]">{t('friends')}</h1>
        <p className="mt-1 text-sm text-[#94a8c4]">{t('friendsSubtitle')}</p>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </div>
      )}

      <GlassCard surface="frosted" material="tinted" className="rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl">
        <h2 className="text-sm font-semibold text-[#eef4fc]">{t('searchPlayers')}</h2>
        <div className="mt-3 max-w-xl">
          <GlassInput
            aria-label={t('searchPlayers')}
            size="lg"
            value={query}
            onValueChange={(value) => setQuery(String(value))}
            placeholder={t('searchPlayersPlaceholder')}
            start={<Search className="size-4" />}
            className="w-full"
            clearable
          />
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {searching && <p className="text-sm text-[#8ea3bf]">{t('loading')}</p>}
          {!searching && query.trim().length >= 2 && results.length === 0 && (
            <p className="text-sm text-[#8ea3bf]">{t('noResults')}</p>
          )}
          {results.map((user) => {
            const isFriend = friendIds.has(user.id);
            const isOutgoing = outgoingIds.has(user.id);
            const isIncoming = incomingFromIds.has(user.id);
            return (
              <PersonRow key={user.id} user={user}>
                {isFriend ? (
                  <span className="text-xs text-[#7dd3fc]">{t('friendsList')}</span>
                ) : isOutgoing ? (
                  <span className="text-xs text-[#94a8c4]">{t('requestSent')}</span>
                ) : isIncoming ? (
                  <span className="text-xs text-[#9ecbff]">{t('incoming')}</span>
                ) : (
                  <GlassButton
                    size="sm"
                    icon={<UserPlus className="size-3.5" />}
                    iconPosition="start"
                    disabled={busy === user.id}
                    onClick={() => sendRequest(user.id)}
                  >
                    {t('addFriend')}
                  </GlassButton>
                )}
              </PersonRow>
            );
          })}
        </div>
      </GlassCard>

      <section className="grid gap-4 lg:grid-cols-2">
        <GlassCard surface="frosted" material="tinted" className="rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl">
          <h2 className="text-sm font-semibold text-[#eef4fc]">{t('friendRequests')}</h2>
          <div className="mt-3 flex flex-col gap-2">
            {incoming.length === 0 && <p className="text-sm text-[#8ea3bf]">{t('incomingEmpty')}</p>}
            {incoming.map((request) => (
              <PersonRow key={request.id} user={request.fromUser}>
                <GlassButton
                  size="sm"
                  material="tinted"
                  className="bg-[#2563eb] text-white"
                  icon={<Check className="size-3.5" />}
                  iconPosition="start"
                  disabled={busy === request.id}
                  onClick={() => respond(request.id, true)}
                >
                  {t('accept')}
                </GlassButton>
                <GlassButton
                  size="sm"
                  icon={<X className="size-3.5" />}
                  iconPosition="start"
                  disabled={busy === request.id}
                  onClick={() => respond(request.id, false)}
                >
                  {t('decline')}
                </GlassButton>
              </PersonRow>
            ))}
          </div>

          {outgoing.length > 0 && (
            <>
              <h3 className="mt-5 text-xs font-medium uppercase tracking-[0.12em] text-[#8ea3bf]">
                {t('outgoing')}
              </h3>
              <div className="mt-2 flex flex-col gap-2">
                {outgoing.map((request) => (
                  <PersonRow key={request.id} user={request.toUser}>
                    <span className="text-xs text-[#94a8c4]">{t('pending')}</span>
                  </PersonRow>
                ))}
              </div>
            </>
          )}
        </GlassCard>

        <GlassCard surface="frosted" material="tinted" className="rounded-2xl border border-white/10 bg-[#0b162a]/70 p-5 backdrop-blur-xl">
          <h2 className="text-sm font-semibold text-[#eef4fc]">{t('friendsList')}</h2>
          <div className="mt-3 flex flex-col gap-2">
            {loading && <p className="text-sm text-[#8ea3bf]">{t('loading')}</p>}
            {!loading && friends.length === 0 && (
              <p className="text-sm leading-relaxed text-[#8ea3bf]">{t('noFriends')}</p>
            )}
            {friends.map((friend) => (
              <PersonRow key={friend.id} user={friend}>
                <GlassButton
                  size="sm"
                  icon={<UserMinus className="size-3.5" />}
                  iconPosition="start"
                  disabled={busy === friend.id}
                  onClick={() => remove(friend.id)}
                >
                  {t('remove')}
                </GlassButton>
              </PersonRow>
            ))}
          </div>
        </GlassCard>
      </section>
    </div>
  );
}
