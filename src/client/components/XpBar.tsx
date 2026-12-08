import type { PublicUser } from '../../shared/types';

export function XpBar({ user, showNumbers = true }: { user: PublicUser; showNumbers?: boolean }) {
  const percent = Math.round(user.progress * 100);
  return (
    <div className="xp">
      <div className="xp-meta">
        <span className="xp-level">
          <span className="xp-level-dot" aria-hidden="true" />
          المستوى {user.level}
        </span>
        {showNumbers ? (
          <span className="xp-numbers">
            {user.xpIntoLevel} من {user.xpForNext} خبرة
          </span>
        ) : null}
      </div>
      <div
        className="xp-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label={`تقدم المستوى ${user.level}`}
      >
        <div className="xp-fill" style={{ width: `${Math.max(percent, 2)}%` }} />
      </div>
    </div>
  );
}
