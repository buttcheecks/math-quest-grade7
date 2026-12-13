import { useEffect } from 'react';
import { useAuth } from './auth-context';
import { AppShell } from './components/AppShell';
import { AuthLayout } from './components/AuthLayout';
import { Logo, Spinner } from './components/ui';
import { navigate, useLocation } from './router';
import { ArenaScreen } from './screens/Arena';
import { AdminScreen } from './screens/Admin';
import { FriendsScreen } from './screens/Friends';
import { HubScreen } from './screens/Hub';
import { LeaderboardScreen } from './screens/Leaderboard';
import { LoginScreen } from './screens/Login';
import { NotFoundScreen } from './screens/NotFound';
import { OwnerSetupScreen } from './screens/OwnerSetup';
import { PlayScreen } from './screens/Play';
import { ProfileScreen } from './screens/Profile';
import { RecoverScreen } from './screens/Recover';
import { RegisterScreen } from './screens/Register';
import { SettingsScreen } from './screens/Settings';
import { TeacherScreen } from './screens/Teacher';
import { WorldsScreen } from './screens/Worlds';
import { useLanguage } from './i18n';

const PUBLIC_ROUTES = new Set(['/login', '/register', '/recover', '/owner-setup']);

function Splash({ message = 'جارٍ فتح البوابة…' }: { message?: string }) {
  const { text } = useLanguage();
  const englishMessage = message.includes('العودة') ? 'Returning to your account…' : 'Opening Math Quest…';
  return (
    <div className="splash">
      <div className="ambient" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="star-field" />
      </div>
      <div className="splash-inner">
        <Logo />
        <div className="splash-loader">
          <Spinner size={20} />
          <span>{text(message === 'جارٍ فتح البوابة…' ? 'جارٍ فتح ماث كويست…' : message, englishMessage)}</span>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const { status, settings, language, user } = useAuth();
  const location = useLocation();
  const path = location.split('?')[0] ?? '/';

  useEffect(() => {
    if (status === 'anonymous' && !PUBLIC_ROUTES.has(path)) {
      navigate('/login', true);
    } else if (status === 'authenticated' && PUBLIC_ROUTES.has(path) && path !== '/owner-setup') {
      navigate('/', true);
    }
  }, [status, path]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = settings?.reducedMotion ? 'true' : 'false';
  }, [settings?.reducedMotion]);

  useEffect(() => {
    const pageLanguage = path === '/owner-setup' ? 'en' : language;
    document.documentElement.lang = pageLanguage;
    document.documentElement.dir = pageLanguage === 'ar' ? 'rtl' : 'ltr';
  }, [language, path]);

  if (status === 'loading') return <Splash />;

  if (status === 'anonymous') {
    if (path === '/owner-setup') {
      return (
        <AuthLayout mode="owner-setup">
          <OwnerSetupScreen />
        </AuthLayout>
      );
    }
    if (path === '/register') {
      return (
        <AuthLayout mode="register">
          <RegisterScreen />
        </AuthLayout>
      );
    }
    if (path === '/recover') {
      return (
        <AuthLayout mode="recover">
          <RecoverScreen />
        </AuthLayout>
      );
    }
    return (
      <AuthLayout mode="login">
        <LoginScreen />
      </AuthLayout>
    );
  }

  if (path === '/owner-setup') {
    return (
      <AuthLayout mode="owner-setup">
        <OwnerSetupScreen />
      </AuthLayout>
    );
  }

  if (PUBLIC_ROUTES.has(path)) return <Splash message="جارٍ العودة إلى رحلتك…" />;

  let screen = <NotFoundScreen />;
  const playMatch = /^\/play\/([^/]+)$/.exec(path);
  if (path === '/') screen = <HubScreen />;
  else if (path === '/adventure') screen = <WorldsScreen />;
  else if (path === '/arena') screen = <ArenaScreen />;
  else if (path === '/friends') screen = <FriendsScreen />;
  else if (path === '/leaderboard') screen = <LeaderboardScreen />;
  else if (playMatch) screen = <PlayScreen levelId={playMatch[1] ?? ''} />;
  else if (path === '/profile') screen = <ProfileScreen />;
  else if (path === '/settings') screen = <SettingsScreen />;
  else if (path === '/admin' && user?.role === 'owner') screen = <AdminScreen />;
  else if (path === '/teacher' && user?.role === 'teacher') screen = <TeacherScreen />;

  return <AppShell>{screen}</AppShell>;
}
