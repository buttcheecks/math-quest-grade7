import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api';
import { useAuth } from '../auth-context';
import { Avatar } from '../components/Avatar';
import { Button, Card, Modal, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../icons';
import { Link } from '../router';
import { useToast } from '../toast';
import type {
  FriendRequestView,
  FriendsResponse,
  OnlineState,
  UserSearchResponse,
  UserSearchResult,
} from '../../shared/social';
import { useLanguage } from '../i18n';

function presenceLabel(online: OnlineState, english: boolean): string {
  if (online === null) return english ? 'Hidden' : 'حالته مخفية';
  return online ? (english ? 'Online now' : 'متصل الآن') : (english ? 'Offline' : 'غير متصل');
}

function presenceClass(online: OnlineState): string {
  if (online === null) return 'is-hidden';
  return online ? 'is-online' : 'is-offline';
}

export function FriendsScreen() {
  const { user } = useAuth();
  const { push } = useToast();
  const { text, language } = useLanguage();
  const [data, setData] = useState<FriendsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchTouched, setSearchTouched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; username: string } | null>(null);
  const searchSequence = useRef(0);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setLoading(true);
      else setRefreshing(true);
      try {
        const response = await api<FriendsResponse>('/api/social/friends');
        setData(response);
      } catch (error) {
        if (!quiet) push(errorMessage(error), 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [push],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Presence changes as friends connect; refresh periodically while the screen is open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    const sequence = ++searchSequence.current;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const response = await api<UserSearchResponse>(`/api/social/users?q=${encodeURIComponent(trimmed)}`);
        if (searchSequence.current === sequence) setResults(response.results);
      } catch (error) {
        if (searchSequence.current === sequence) {
          setResults([]);
          push(errorMessage(error), 'error');
        }
      } finally {
        if (searchSequence.current === sequence) setSearching(false);
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [push, query]);

  const incomingFor = (userId: string): FriendRequestView | undefined =>
    data?.incoming.find((request) => request.user.id === userId);

  async function sendRequest(username: string) {
    setBusy(`request:${username}`);
    try {
      const outcome = await api<{ status: 'pending' | 'accepted' }>('/api/social/friends/requests', {
        method: 'POST',
        body: { username },
      });
      push(
        outcome.status === 'accepted' ? text('أصبحتما صديقين الآن.', 'You are now friends.') : text('أُرسل طلب الصداقة، بانتظار الموافقة.', 'Friend request sent. Waiting for approval.'),
        'success',
      );
      setResults((current) =>
        current.map((result) =>
          result.user.username === username
            ? { ...result, relation: outcome.status === 'accepted' ? 'friend' : 'outgoing' }
            : result,
        ),
      );
      await load(true);
    } catch (error) {
      push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function respond(request: FriendRequestView, accept: boolean) {
    setBusy(`respond:${request.id}`);
    try {
      await api(`/api/social/friends/requests/${encodeURIComponent(request.id)}/${accept ? 'accept' : 'decline'}`, {
        method: 'POST',
      });
      push(
        accept ? text(`أصبح ${request.user.username} صديقك الآن.`, `${request.user.username} is now your friend.`) : text('رُفض طلب الصداقة.', 'Friend request declined.'),
        accept ? 'success' : 'info',
      );
      await load(true);
    } catch (error) {
      push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function removeFriend() {
    if (!removeTarget) return;
    setBusy(`remove:${removeTarget.id}`);
    try {
      await api(`/api/social/friends/${encodeURIComponent(removeTarget.id)}`, { method: 'DELETE' });
      push(text(`أُزيل ${removeTarget.username} من أصدقائك.`, `${removeTarget.username} was removed from your friends.`), 'info');
      setRemoveTarget(null);
      await load(true);
    } catch (error) {
      push(errorMessage(error), 'error');
    } finally {
      setBusy(null);
    }
  }

  if (!user) return null;

  const friends = data?.friends ?? [];
  const incoming = data?.incoming ?? [];
  const outgoing = data?.outgoing ?? [];
  const friendIds = new Set(friends.map((friend) => friend.user.id));

  return (
    <div className="page friends-page">
      <PageHeader
        eyebrow={text('الفصل الثالث · الرفاق', 'Chapter Three · Friends')}
        title={text('الأصدقاء', 'Friends')}
        description={text('ابحث عن لاعبين بالاسم، ووافق على الطلبات، وتابع من هو متصل الآن. تظهر حالة الاتصال فقط لمن يسمح بذلك في إعداداته.', 'Find players by username, respond to requests, and see who is online. Online status is shown only when a player allows it.')}
        actions={
          <div className="friends-actions">
            <Button variant="ghost" size="sm" icon="refresh" loading={refreshing} onClick={() => void load(true)}>
              {text('تحديث', 'Refresh')}
            </Button>
            <Link to="/leaderboard" className="text-link">
              {text('ترتيب الأصدقاء', 'Friends leaderboard')} <Icon name="arrow-left" size={14} />
            </Link>
          </div>
        }
      />

      <Card eyebrow={text('ابحث عن رفيق', 'Find a friend')} title={text('أضف لاعبًا بالاسم', 'Add a player by username')} className="friend-search-card">
        <form
          className="friend-search"
          onSubmit={(event) => {
            event.preventDefault();
            setSearchTouched(true);
          }}
        >
          <div className="friend-search-input">
            <Icon name="users" size={18} />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchTouched(true);
              }}
              placeholder={text('اكتب اسم لاعب (حرفان على الأقل)…', 'Enter a username (at least 2 characters)…')}
              aria-label={text('البحث عن لاعب بالاسم', 'Search players by username')}
              autoComplete="off"
              maxLength={30}
            />
          </div>
          {searching && <Spinner size={18} />}
        </form>
        <p className="friend-search-hint muted">
          {text('البحث يطابق جزءًا من الاسم. لا يمكن إرسال طلب لنفسك، والطلبات المتقابلة تصبح صداقة تلقائيًا.', 'Search matches part of a username. You cannot request yourself; mutual requests become friends automatically.')}
        </p>

        {query.trim().length >= 2 && (
          <div className="friend-search-results" aria-live="polite">
            {searching && results.length === 0 ? (
              <div className="friend-empty"><Spinner size={18} /> {text('جارٍ البحث…', 'Searching…')}</div>
            ) : results.length === 0 ? (
              <div className="friend-empty">
                {searchTouched ? text('لا يوجد لاعب مطابق بهذا الاسم.', 'No matching player found.') : ''}
              </div>
            ) : (
              results.map((result) => {
                const pendingIncoming = incomingFor(result.user.id);
                return (
                  <div key={result.user.id} className="friend-row">
                    <Avatar id={result.user.avatar} size={42} />
                    <div className="friend-identity">
                      <strong>{result.user.username}</strong>
                      <span>
                         {text('المستوى', 'Level')} {result.user.level.toLocaleString(language)} ·{' '}
                         {result.user.points.toLocaleString(language)} {text('نقطة', 'points')}
                      </span>
                    </div>
                    <span className={`presence-pill ${presenceClass(result.user.online)}`}>
                      {presenceLabel(result.user.online, language === 'en')}
                    </span>
                    <div className="friend-row-actions">
                      {result.relation === 'friend' ? (
                        <span className="friend-status is-friend">صديق</span>
                      ) : result.relation === 'outgoing' ? (
                        <span className="friend-status">بانتظار الموافقة</span>
                      ) : result.relation === 'incoming' && pendingIncoming ? (
                        <Button
                          size="sm"
                          icon="check"
                          loading={busy === `respond:${pendingIncoming.id}`}
                          onClick={() => void respond(pendingIncoming, true)}
                        >
                          {text('اقبل', 'Accept')}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="users"
                          loading={busy === `request:${result.user.username}`}
                          onClick={() => void sendRequest(result.user.username)}
                        >
                          {text('أضف', 'Add')}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </Card>

      {loading ? (
        <div className="friends-loading"><Spinner size={24} /> {text('جارٍ تحميل أصدقائك…', 'Loading your friends…')}</div>
      ) : (
        <div className="friends-grid">
          <Card
            eyebrow={text('الطلبات', 'Requests')}
            title={text('طلبات الصداقة', 'Friend requests')}
            className="friend-requests"
            action={
              incoming.length + outgoing.length > 0 ? (
                <span className="count-badge">{(incoming.length + outgoing.length).toLocaleString('ar')}</span>
              ) : undefined
            }
          >
            {incoming.length === 0 && outgoing.length === 0 ? (
              <p className="muted">{text('لا توجد طلبات صداقة معلّقة.', 'No pending friend requests.')}</p>
            ) : (
              <ul className="request-list">
                {incoming.map((request) => (
                  <li key={request.id} className="request-row">
                    <Avatar id={request.user.avatar} size={38} />
                    <div className="friend-identity">
                      <strong>{request.user.username}</strong>
                      <span>{text('يريد أن يضيفك · المستوى', 'Wants to add you · Level')} {request.user.level.toLocaleString(language)}</span>
                    </div>
                    <div className="request-actions">
                      <Button
                        size="sm"
                        icon="check"
                        loading={busy === `respond:${request.id}`}
                        onClick={() => void respond(request, true)}
                      >
                        {text('اقبل', 'Accept')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === `respond:${request.id}`}
                        onClick={() => void respond(request, false)}
                      >
                        {text('رفض', 'Decline')}
                      </Button>
                    </div>
                  </li>
                ))}
                {outgoing.map((request) => (
                  <li key={request.id} className="request-row is-outgoing">
                    <Avatar id={request.user.avatar} size={38} />
                    <div className="friend-identity">
                      <strong>{request.user.username}</strong>
                      <span>{text('أرسلت له طلبًا · بانتظار الرد', 'Request sent · awaiting reply')}</span>
                    </div>
                    <span className="friend-status">{text('معلّق', 'Pending')}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            eyebrow={text('رفاقك', 'Your friends')}
            title={`${text('قائمة الأصدقاء', 'Friends list')} (${friends.length.toLocaleString(language)})`}
            className="friend-list-card"
          >
            {friends.length === 0 ? (
              <div className="friend-empty is-large">
                <Icon name="users" size={30} />
                <p>{text('لا يوجد أصدقاء بعد. ابحث عن لاعبين بالاسم وابدأ ببناء فريقك.', 'No friends yet. Search for players by username to get started.')}</p>
              </div>
            ) : (
              <ul className="friend-list">
                {friends.map((friend) => (
                  <li key={friend.user.id} className="friend-row">
                    <span className={`presence-dot ${presenceClass(friend.user.online)}`} title={presenceLabel(friend.user.online, language === 'en')} />
                    <Avatar id={friend.user.avatar} size={42} />
                    <div className="friend-identity">
                      <strong>{friend.user.username}</strong>
                      <span>
                         {text('المستوى', 'Level')} {friend.user.level.toLocaleString(language)} · {friend.user.wins.toLocaleString(language)} {text('فوز', 'wins')}
                      </span>
                    </div>
                    <div className="friend-row-actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon="trash"
                        aria-label={text(`إزالة ${friend.user.username} من الأصدقاء`, `Remove ${friend.user.username} from friends`)}
                        onClick={() => setRemoveTarget({ id: friend.user.id, username: friend.user.username })}
                      >
                        {text('إزالة', 'Remove')}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {friendIds.size === 0 && (
              <div className="card-foot">
                 <span className="muted">{text('شارك اسمك مع أصدقائك ليضيفوك، أو ابحث عنهم هنا.', 'Share your username with friends or search for them here.')}</span>
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={Boolean(removeTarget)} onClose={() => setRemoveTarget(null)} title={text('إزالة صديق', 'Remove friend')} size="sm">
        <p>
          {text('هل تريد إزالة', 'Remove')} <strong>{removeTarget?.username}</strong> {text('من قائمة أصدقائك؟ يمكنكما إرسال طلب صداقة جديد لاحقًا.', 'from your friends list? You can send each other a new request later.')}
        </p>
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setRemoveTarget(null)}>{text('تراجع', 'Cancel')}</Button>
          <Button
            variant="danger"
            icon="trash"
            loading={busy === `remove:${removeTarget?.id}`}
            onClick={() => void removeFriend()}
          >
            {text('إزالة', 'Remove')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
