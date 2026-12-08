import { useState } from 'react';
import { downloadText, copyText } from '../api';
import { Icon } from '../icons';
import { useToast } from '../toast';
import { Button } from './ui';

export function RecoveryCodeList({
  codes,
  showConfirm,
  confirmLabel = 'حفظت هذه الأكواد',
  onConfirm,
  filename = 'أكواد-الاسترداد.txt',
}: {
  codes: string[];
  showConfirm?: boolean;
  confirmLabel?: string;
  onConfirm?: () => void;
  filename?: string;
}) {
  const { push } = useToast();
  const [confirmed, setConfirmed] = useState(false);

  async function handleCopy() {
    const ok = await copyText(codes.join('\n'));
    push(
      ok ? 'تم نسخ أكواد الاسترداد.' : 'تعذّر النسخ تلقائيًا. حدّد الأكواد وانسخها.',
      ok ? 'success' : 'error',
    );
  }

  function handleDownload() {
    const content = [
      'ماث كويست — أكواد استرداد الحساب',
      'يمكن استخدام كل كود مرة واحدة فقط. احتفظ بهذا الملف في مكان خاص.',
      '',
      ...codes,
      '',
      'استرد حسابك من: /recover',
    ].join('\n');
    downloadText(filename, content);
    push('تم تنزيل أكواد الاسترداد.', 'success');
  }

  return (
    <div className="recovery-panel">
      <div className="recovery-grid" aria-label="أكواد الاسترداد">
        {codes.map((code) => (
          <code key={code} className="recovery-code">
            {code}
          </code>
        ))}
      </div>
      <div className="recovery-actions">
        <Button variant="secondary" size="sm" icon="copy" onClick={handleCopy}>
          نسخ الكل
        </Button>
        <Button variant="secondary" size="sm" icon="download" onClick={handleDownload}>
          تنزيل
        </Button>
      </div>
      <p className="recovery-warning">
        <Icon name="alert" size={16} />
        تظهر هذه الأكواد مرة واحدة فقط. يعيدك كل كود إلى حسابك إذا نسيت كلمة المرور. احفظها في مكان
        خاص — أي شخص يملك كودًا يستطيع إعادة تعيين حسابك.
      </p>
      {showConfirm ? (
        <label className="check-row">
          <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>حفظت أكواد الاسترداد في مكان آمن.</span>
        </label>
      ) : null}
      {showConfirm ? (
        <Button size="lg" disabled={!confirmed} onClick={onConfirm} iconRight="arrow-left" className="full-width">
          {confirmLabel}
        </Button>
      ) : null}
    </div>
  );
}
