import type { ReactNode } from 'react';
import { useAuth } from '../auth-context';
import { Icon, type IconName } from '../icons';
import { Link, useLocation } from '../router';
import { Avatar } from './Avatar';
import { Logo } from './ui';
import { XpBar } from './XpBar';
import { useLanguage } from '../i18n';

const NAV: Array<{ to: string; label: string; icon: IconName }> = [
  { to: '/', label: 'المحمية', icon: 'home' },
  { to: '/adventure', label: 'الخريطة', icon: 'map' },
  { to: '/arena', label: 'الساحة', icon: 'users' },
  { to: '/leaderboard', label: 'الصدارة', icon: 'crown' },
  { to: '/profile', label: 'ملفي', icon: 'user' },
  { to: '/settings', label: 'الإعدادات', icon: 'settings' },
];

function isActive(path: string, to: string): boolean {
  return to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { text, language } = useLanguage();
  const location = useLocation();
  const path = location.split('?')[0] ?? '/';
  const isPlaying = path.startsWith('/play/');
  if (!user) return null;

  const navLabels = [
    text('المحمية', 'Home'),
    text('الخريطة', 'Map'),
    text('الساحة', 'Arena'),
    text('الصدارة', 'Leaderboard'),
    text('ملفي', 'Profile'),
    text('الإعدادات', 'Settings'),
  ];

  return (
    <div className={`app ${isPlaying ? 'app-playing' : ''}`}>
      <div className="ambient app-ambient" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="star-field" />
      </div>

      <header className="app-bar">
        <Link to="/" className="app-brand" aria-label={text('ماث كويست — الرئيسية', 'Math Quest — Home')}>
          <Logo compact />
        </Link>

        <nav className="app-nav" aria-label={text('التنقل الرئيسي', 'Main navigation')}>
          {NAV.map((item, index) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nav-link ${isActive(path, item.to) ? 'is-active' : ''}`}
              aria-current={isActive(path, item.to) ? 'page' : undefined}
            >
              <Icon name={item.icon} size={17} />
              <span>{navLabels[index]}</span>
            </Link>
          ))}
        </nav>

        <div className="app-bar-right">
          <span className="hud-points" title={text('إجمالي النقاط', 'Total points')}>
            <Icon name="spark" size={15} />
            <strong>{user.points.toLocaleString(language === 'ar' ? 'ar' : 'en')}</strong>
            <span>{text('نقطة', 'points')}</span>
          </span>
          <Link to="/profile" className="hud-profile">
            <Avatar id={user.avatar} size={36} />
            <span className="hud-profile-copy">
              <strong>{user.username}</strong>
              <small>{text('المستوى', 'Level')} {user.level}</small>
            </span>
          </Link>
          <button type="button" className="icon-btn bar-logout" onClick={() => void logout()} aria-label={text('تسجيل الخروج', 'Log out')} title={text('تسجيل الخروج', 'Log out')}>
            <Icon name="logout" size={18} />
          </button>
        </div>
      </header>

      <div className="app-progress">
        <XpBar user={user} showNumbers={false} />
      </div>

      <main className="app-main" id="main-content">
        {children}
      </main>

      <nav className="mobile-nav" aria-label={text('التنقل على الجوال', 'Mobile navigation')}>
        {NAV.map((item, index) => (
          <Link
            key={item.to}
            to={item.to}
            className={`mobile-nav-link ${isActive(path, item.to) ? 'is-active' : ''}`}
            aria-current={isActive(path, item.to) ? 'page' : undefined}
          >
            <Icon name={item.icon} size={20} />
            <span>{navLabels[index]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
