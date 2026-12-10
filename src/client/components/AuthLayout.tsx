import type { ReactNode } from 'react';
import { Icon } from '../icons';
import { Logo } from './ui';
import { useLanguage } from '../i18n';

export function AuthLayout({ children, mode }: { children: ReactNode; mode: 'login' | 'register' | 'recover' | 'owner-setup' }) {
  const { text } = useLanguage();
  const isOwnerSetup = mode === 'owner-setup';
  const copy = {
    login: {
      eyebrow: 'تعلّم الرياضيات',
      body: 'تقدمك وإنجازاتك بانتظارك. سجّل الدخول لمواصلة التعلّم.',
      eyebrowEn: 'Math practice',
      bodyEn: 'Your progress and achievements are waiting. Sign in to keep learning.',
    },
    register: {
      eyebrow: 'ابدأ التعلّم',
      body: 'أنشئ اسم مستخدم واختر صورتك الرمزية، وابدأ التدرّب على الرياضيات.',
      eyebrowEn: 'Get started',
      bodyEn: 'Choose a nickname and take your first step toward stronger math skills.',
    },
    recover: {
      eyebrow: 'استرداد الحساب',
      body: 'استخدم أحد أكواد الاسترداد لمرة واحدة التي حفظتها عند إنشاء حسابك.',
      eyebrowEn: 'Account recovery',
      bodyEn: 'Use one of the single-use recovery codes you saved when you created your account.',
    },
    'owner-setup': {
      eyebrow: 'إعداد آمن لمرة واحدة',
      body: 'تهيئة حساب المالك تتطلب رمزًا خاصًا يضبطه مسؤول الخدمة في Render.',
      eyebrowEn: 'Secure one-time setup',
      bodyEn: 'Owner setup requires a private token configured by the service operator.',
    },
  }[mode];

  return (
    <div className="auth-page">
      <div className="ambient" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
        <span className="star-field" />
      </div>

      <aside className="auth-aside">
        <Logo />
        <div className="auth-aside-body">
          <span className="eyebrow">{isOwnerSetup ? copy.eyebrowEn : text(copy.eyebrow, copy.eyebrowEn)}</span>
          <h1>
            {isOwnerSetup ? 'Build your math skills.' : text('أتقن الرياضيات.', 'Build your math skills.')}
            <br />
            <em>{isOwnerSetup ? 'One step at a time.' : text('خطوة بخطوة.', 'One step at a time.')}</em>
          </h1>
          <p>{isOwnerSetup ? copy.bodyEn : text(copy.body, copy.bodyEn)}</p>
          <ul className="feature-list">
            <li>
              <span className="feature-icon"><Icon name="map" size={18} /></span>
              <span>{isOwnerSetup ? 'Grade 7 math practice, organized by topic' : text('تدرّب على رياضيات الصف السابع حسب الموضوع', 'Grade 7 math practice, organized by topic')}</span>
            </li>
            <li>
              <span className="feature-icon"><Icon name="chart" size={18} /></span>
              <span>{isOwnerSetup ? 'Clear progress and friendly math challenges' : text('تقدّم واضح وتحديات رياضية', 'Clear progress and friendly math challenges')}</span>
            </li>
            <li>
              <span className="feature-icon"><Icon name="shield" size={18} /></span>
              <span>{isOwnerSetup ? 'Use a nickname. No email address required.' : text('اسم مستعار خاص. بلا بريد إلكتروني.', 'Use a nickname. No email address required.')}</span>
            </li>
          </ul>
        </div>
        <div className="auth-aside-foot">
          <span className="seal">VII</span>
          <span>{isOwnerSetup ? 'Grade 7 · Mathematics' : text('الصف السابع · منهج الرياضيات', 'Grade 7 · Mathematics')}</span>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-mobile-brand">
          <Logo />
        </div>
        <div className="auth-card">{children}</div>
        <p className="auth-footnote">
          <Icon name="lock" size={13} /> {isOwnerSetup ? 'Passwords are protected. Use a nickname, not your real name.' : text('كلمات المرور مشفّرة. استخدم اسمًا مستعارًا، لا اسمك الحقيقي أبدًا.', 'Passwords are protected. Use a nickname, not your real name.')}
        </p>
      </main>
    </div>
  );
}
