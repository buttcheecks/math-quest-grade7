import { Button } from '../components/ui';
import { Icon } from '../icons';
import { navigate } from '../router';
import { useLanguage } from '../i18n';

export function NotFoundScreen() {
  const { text } = useLanguage();
  return (
    <div className="page not-found">
      <span className="not-found-rune" aria-hidden="true">∅</span>
      <span className="eyebrow">{text('الصفحة غير موجودة', 'Page not found')}</span>
      <h1>{text('هذا المسار غير متاح', 'This page is unavailable')}</h1>
      <p>{text('الصفحة التي تبحث عنها غير موجودة.', 'The page you are looking for does not exist.')}</p>
      <Button icon="home" onClick={() => navigate('/')}>
        {text('العودة إلى الرئيسية', 'Back to home')}
      </Button>
      <span className="not-found-hint">
        <Icon name="map" size={14} /> {text('تحقق من العنوان، أو عد إلى ملفك الشخصي.', 'Check the address or return to your profile.')}
      </span>
    </div>
  );
}
