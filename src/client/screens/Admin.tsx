import { useEffect, useState, type FormEvent } from 'react';
import type { Role } from '../../shared/types';
import { api, ApiError, errorMessage } from '../api';
import { Alert, Button, Card, Field, Modal, Stat } from '../components/ui';
import { useLanguage } from '../i18n';

interface AdminAccount {
  id: string;
  username: string;
  role: Role;
  createdAt: string;
  points: number;
  xp: number;
  totalAnswered: number;
  totalCorrect: number;
  lastActiveAt: string | null;
}

interface AdminSummary {
  accounts: number;
  students: number;
  teachers: number;
  owners: number;
}

function roleName(role: Role): string {
  if (role === 'owner') return 'مالك المنصة';
  if (role === 'teacher') return 'معلم';
  return 'طالب';
}

export function AdminScreen() {
  const { language } = useLanguage();
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pending, setPending] = useState<AdminAccount | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ search, role: roleFilter });
    Promise.all([
      api<{ accounts: AdminAccount[] }>(`/api/admin/accounts?${params}`),
      api<AdminSummary>('/api/admin/summary'),
    ])
      .then(([accountData, summaryData]) => {
        if (!active) return;
        setAccounts(accountData.accounts);
        setSummary(summaryData);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, roleFilter, refreshKey]);

  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch(searchText.trim());
  }

  async function changeRole() {
    if (!pending || reason.trim().length < 3) return;
    setSaving(true);
    setError('');
    const role = pending.role === 'student' ? 'teacher' : 'student';
    try {
      await api(`/api/admin/accounts/${encodeURIComponent(pending.id)}/role`, {
        method: 'PATCH',
        body: { role, reason: reason.trim() },
      });
      setPending(null);
      setReason('');
      setRefreshKey((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  const number = (value: number) => value.toLocaleString(language === 'ar' ? 'ar' : 'en');
  const date = (value: string | null) =>
    value ? new Intl.DateTimeFormat(language === 'ar' ? 'ar' : 'en', { dateStyle: 'medium' }).format(new Date(value)) : '—';

  return (
    <div className="page admin-page">
      <header className="page-head admin-page-head">
        <div>
          <span className="eyebrow">إدارة المنصة</span>
          <h1>إدارة الحسابات</h1>
          <p>ابحث عن الحسابات وامنح صلاحية المعلم أو أزلها. تُسجّل تغييرات الأدوار مع سببها.</p>
        </div>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="admin-stat-grid">
        <Stat label="الحسابات" value={number(summary?.accounts ?? 0)} />
        <Stat label="الطلاب" value={number(summary?.students ?? 0)} />
        <Stat label="المعلمون" value={number(summary?.teachers ?? 0)} />
      </div>

      <Card title="الحسابات" eyebrow="إدارة المعلمين">
        <form className="admin-filters" onSubmit={submitSearch}>
          <Field
            label="البحث باسم المستخدم"
            name="account-search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            maxLength={50}
            placeholder="اكتب اسم المستخدم"
          />
          <label className="field">
            <span>تصفية حسب الدور</span>
            <select className="input" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <option value="all">كل الأدوار</option>
              <option value="student">الطلاب</option>
              <option value="teacher">المعلمون</option>
              <option value="owner">المالك</option>
            </select>
          </label>
          <Button type="submit" variant="secondary">بحث</Button>
        </form>

        {loading ? <p className="muted">جارٍ تحميل الحسابات…</p> : null}
        {!loading && accounts.length === 0 ? <p className="muted">لا توجد حسابات مطابقة.</p> : null}
        <div className="admin-account-list">
          {accounts.map((account) => (
            <article className="admin-account-row" key={account.id}>
              <div className="admin-account-main">
                <strong>{account.username}</strong>
                <span className={`role-badge role-${account.role}`}>{roleName(account.role)}</span>
                <small>تاريخ الإنشاء: {date(account.createdAt)} · آخر نشاط: {date(account.lastActiveAt)}</small>
                <small>
                  {number(account.points)} نقطة · {number(account.xp)} XP · الدقة{' '}
                  {account.totalAnswered ? `${Math.round((account.totalCorrect / account.totalAnswered) * 100)}٪` : '—'}
                </small>
              </div>
              {account.role !== 'owner' ? (
                <Button
                  size="sm"
                  variant={account.role === 'student' ? 'secondary' : 'danger'}
                  onClick={() => {
                    setPending(account);
                    setReason('');
                  }}
                >
                  {account.role === 'student' ? 'ترقية إلى معلم' : 'إزالة صلاحية المعلم'}
                </Button>
              ) : (
                <span className="muted">حساب محمي</span>
              )}
            </article>
          ))}
        </div>
      </Card>

      <Modal
        open={Boolean(pending)}
        onClose={() => {
          if (!saving) setPending(null);
        }}
        title={pending?.role === 'student' ? 'تأكيد ترقية الحساب' : 'تأكيد إزالة صلاحية المعلم'}
        size="sm"
      >
        {pending ? (
          <div className="admin-confirm">
            <p>
              {pending.role === 'student'
                ? `هل تريد ترقية ${pending.username} إلى معلم؟`
                : `هل تريد إعادة ${pending.username} إلى دور الطالب؟`}
            </p>
            <Field
              label="سبب التغيير (سيُحفظ في سجل الإجراءات)"
              name="role-change-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              autoFocus
            />
            <div className="modal-actions">
              <Button variant="ghost" onClick={() => setPending(null)} disabled={saving}>إلغاء</Button>
              <Button variant={pending.role === 'student' ? 'primary' : 'danger'} loading={saving} onClick={() => void changeRole()}>
                تأكيد التغيير
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
