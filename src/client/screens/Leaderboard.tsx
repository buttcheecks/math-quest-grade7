import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api';
import { useAuth } from '../auth-context';
import { Avatar } from '../components/Avatar';
import { Button, Card, PageHeader, Spinner } from '../components/ui';
import { Icon } from '../icons';
import { Link, navigate } from '../router';
import { useToast } from '../toast';
import type { LeaderboardEntry, LeaderboardResponse, LeaderboardScope, OnlineState } from '../../shared/social';
import { useLanguage } from '../i18n';

function presenceLabel(online: OnlineState, english: boolean): string {
  if (online === null) return english ? 'Hidden' : 'مخفي';
  return online ? (english ? 'Online' : 'متصل') : (english ? 'Offline' : 'غير متصل');
}

function presenceClass(online: OnlineState): string {
  if (online === null) return 'is-hidden';
  return online ? 'is-online' : 'is-offline';
}

function rankClass(rank: number): string {
  if (rank === 1) return 'rank-gold';
  if (rank === 2) return 'rank-silver';
  if (rank === 3) return 'rank-bronze';
  return '';
}

function BoardRow({ entry, onMe }: { entry: LeaderboardEntry; onMe: boolean }) {
  const { text, language } = useLanguage();
  return (
    <li className={`board-row ${entry.isMe || onMe ? 'is-me' : ''} ${rankClass(entry.rank)}`}>
      <span className="board-rank">
        {entry.rank <= 3 ? <Icon name="crown" size={18} /> : entry.rank.toLocaleString('ar')}
      </span>
       <span className={`presence-dot ${presenceClass(entry.user.online)}`} title={presenceLabel(entry.user.online, language === 'en')} />
      <Avatar id={entry.user.avatar} size={40} />
      <div className="board-identity">
        <strong>
          {entry.user.username}
           {(entry.isMe || onMe) && <span className="you-badge">{text('أنت', 'You')}</span>}
        </strong>
        <span>
          {text('المستوى', 'Level')} {entry.user.level.toLocaleString(language)} · {entry.user.wins.toLocaleString(language)} {text('فوز', 'wins')} ·{' '}
          {entry.user.losses.toLocaleString(language)} {text('خسارة', 'losses')}
        </span>
      </div>
      <div className="board-points">
        <strong>{entry.user.points.toLocaleString(language)}</strong>
        <span>{text('نقطة', 'points')}</span>
      </div>
    </li>
  );
}

export function LeaderboardScreen() {
  const { user } = useAuth();
  const { push } = useToast();
  const { text, language } = useLanguage();
  const [scope, setScope] = useState<LeaderboardScope>('global');
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (nextScope: LeaderboardScope, quiet = false) => {
      if (!quiet) setLoading(true);
      else setRefreshing(true);
      try {
        const response = await api<LeaderboardResponse>(`/api/social/leaderboard?scope=${nextScope}`);
        setBoard(response);
      } catch (error) {
        push(errorMessage(error), 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [push],
  );

  useEffect(() => {
    setBoard(null);
    void load(scope);
  }, [load, scope]);

  if (!user) return null;

  const entries = board?.entries ?? [];
  const me = board?.me ?? null;
  const meInList = entries.some((entry) => entry.isMe);

  return (
    <div className="page leaderboard-page">
      <PageHeader
        eyebrow={text('الفصل الثالث · الصدارة', 'Chapter Three · Leaderboard')}
        title={text('لوحة الصدارة', 'Leaderboard')}
        description={text('ترتيب اللاعبين بنقاطهم المكتسبة من المستويات والمباريات. عند التساوي في النقاط تُرجَّح الخبرة، ثم الاسم.', 'Players are ranked by points earned in levels and matches. Ties are resolved by experience, then username.')}
        actions={
          <Button variant="ghost" size="sm" icon="refresh" loading={refreshing} onClick={() => void load(scope, true)}>
            {text('تحديث', 'Refresh')}
          </Button>
        }
      />

      <div className="board-tabs" role="tablist" aria-label={text('نطاق لوحة الصدارة', 'Leaderboard scope')}>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'global'}
          className={`board-tab ${scope === 'global' ? 'is-active' : ''}`}
          onClick={() => setScope('global')}
        >
          <Icon name="crown" size={16} /> {text('كل اللاعبين', 'Everyone')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'friends'}
          className={`board-tab ${scope === 'friends' ? 'is-active' : ''}`}
          onClick={() => setScope('friends')}
        >
          <Icon name="users" size={16} /> {text('أصدقائي', 'Friends')}
        </button>
        <Link to="/friends" className="text-link board-friends-link">
          {text('إدارة الأصدقاء', 'Manage friends')} <Icon name="arrow-left" size={14} />
        </Link>
      </div>

      <Card
        eyebrow={scope === 'global' ? text('كل اللاعبين', 'All players') : text('دائرتك', 'Your circle')}
        title={scope === 'global' ? text('أعلى النتائج', 'Top scores') : text('ترتيب الأصدقاء', 'Friends ranking')}
        className="board-card"
        action={
          board ? (
            <span className="board-total">
              {board.totalPlayers.toLocaleString(language)}{' '}
              {scope === 'global' ? text('لاعبًا', 'players') : text('داخل الترتيب', 'ranked')}
            </span>
          ) : undefined
        }
      >
        {loading ? (
          <div className="board-loading"><Spinner size={24} /> {text('جارٍ ترتيب اللاعبين…', 'Loading rankings…')}</div>
        ) : entries.length === 0 ? (
          <div className="board-empty">
            <Icon name="users" size={30} />
            <p>
              {scope === 'friends'
                 ? text('لا يوجد أصدقاء في الترتيب بعد. أضف أصدقاء لتقارن نتائجكم.', 'No friends are ranked yet. Add friends to compare scores.')
                 : text('لا يوجد لاعبون في الترتيب بعد.', 'No players are ranked yet.')}
            </p>
            {scope === 'friends' && (
              <Button size="sm" variant="secondary" icon="users" onClick={() => navigate('/friends')}>
                {text('اذهب إلى الأصدقاء', 'Go to friends')}
              </Button>
            )}
          </div>
        ) : (
          <ol className="board-list">
            {entries.map((entry) => (
              <BoardRow key={entry.user.id} entry={entry} onMe={false} />
            ))}
          </ol>
        )}
      </Card>

      {me && !meInList && !loading && (
        <Card eyebrow={text('موقعك', 'Your place')} title={text('ترتيبك الحالي', 'Your current rank')} className="board-me-card">
          <ol className="board-list is-single">
            <BoardRow entry={me} onMe />
          </ol>
          {scope === 'global' && (
            <div className="card-foot">
              <span className="muted">
                 {text(`أنت خارج أفضل ${entries.length.toLocaleString('ar')} لاعبًا، لكن ترتيبك محفوظ هنا.`, `You are outside the top ${entries.length.toLocaleString('en')} players shown, but your rank is listed here.`)}
              </span>
            </div>
          )}
        </Card>
      )}

      <p className="board-note muted">
         <Icon name="info" size={14} /> {text('تُحتسب النقاط والخبرة على الخادم فقط، ولا يمكن تعديل الترتيب من جهة العميل.', 'Points and experience are calculated on the server; client changes cannot alter rankings.')}
      </p>
    </div>
  );
}
