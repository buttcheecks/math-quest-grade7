import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage } from '../api';
import { Alert, Button, Card, Field } from '../components/ui';

interface Classroom {
  id: string;
  name: string;
  createdAt: string;
  studentCount: number;
}

interface ClassroomStudent {
  id: string;
  username: string;
  points: number;
  xp: number;
  totalAnswered: number;
  totalCorrect: number;
  joinedAt: string;
  levelsPlayed: number;
  starsEarned: number;
  lastProgressAt: string | null;
}

export function TeacherScreen() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [students, setStudents] = useState<ClassroomStudent[]>([]);
  const [className, setClassName] = useState('');
  const [studentName, setStudentName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadClasses = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api<{ classrooms: Classroom[] }>('/api/teacher/classrooms');
      setClassrooms(data.classrooms);
      setSelectedId((current) => data.classrooms.some((item) => item.id === current) ? current : data.classrooms[0]?.id ?? '');
      setError('');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStudents = useCallback(async () => {
    if (!selectedId) {
      setStudents([]);
      return;
    }
    try {
      const data = await api<{ students: ClassroomStudent[] }>(`/api/teacher/classrooms/${encodeURIComponent(selectedId)}/students`);
      setStudents(data.students);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    }
  }, [selectedId]);

  useEffect(() => { void loadClasses(); }, [loadClasses]);
  useEffect(() => { void loadStudents(); }, [loadStudents]);

  async function createClass(event: FormEvent) {
    event.preventDefault();
    if (!className.trim()) return;
    setSaving(true);
    setError('');
    try {
      const created = await api<Classroom>('/api/teacher/classrooms', {
        method: 'POST',
        body: { name: className.trim() },
      });
      setClassName('');
      setSelectedId(created.id);
      await loadClasses();
      setNotice('تم إنشاء الصف.');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function addStudent(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !studentName.trim()) return;
    setSaving(true);
    setError('');
    try {
      await api(`/api/teacher/classrooms/${encodeURIComponent(selectedId)}/students`, {
        method: 'POST',
        body: { username: studentName.trim() },
      });
      setStudentName('');
      setNotice('تمت إضافة الطالب إلى الصف.');
      await Promise.all([loadClasses(), loadStudents()]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  async function removeStudent(student: ClassroomStudent) {
    if (!selectedId || !window.confirm(`إزالة ${student.username} من هذا الصف؟`)) return;
    try {
      await api(`/api/teacher/classrooms/${encodeURIComponent(selectedId)}/students/${encodeURIComponent(student.id)}`, {
        method: 'DELETE',
      });
      setNotice('تمت إزالة الطالب من الصف.');
      await Promise.all([loadClasses(), loadStudents()]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : errorMessage(caught));
    }
  }

  const selectedClass = classrooms.find((item) => item.id === selectedId);
  const date = (value: string | null) => value
    ? new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(new Date(value))
    : '—';

  return (
    <div className="page teacher-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">مساحة المعلم</span>
          <h1>صفوفي</h1>
          <p className="page-description">أنشئ صفوفك، أضف حسابات الطلاب، وتابع تقدمهم في ماث كويست.</p>
        </div>
      </header>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <Card title="إنشاء صف" eyebrow="إدارة الصفوف">
        <form className="teacher-inline-form" onSubmit={(event) => void createClass(event)}>
          <Field
            label="اسم الصف"
            name="class-name"
            value={className}
            onChange={(event) => setClassName(event.target.value)}
            maxLength={80}
            placeholder="مثال: رياضيات الصف السابع"
          />
          <Button type="submit" loading={saving} disabled={className.trim().length < 2}>إنشاء الصف</Button>
        </form>
      </Card>

      {classrooms.length > 0 ? (
        <Card title="طلاب الصف" eyebrow={selectedClass?.name ?? 'اختر صفًا'}>
          <div className="teacher-class-toolbar">
            <label className="field">
              <span>الصف</span>
              <select className="input" value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                {classrooms.map((classroom) => (
                  <option key={classroom.id} value={classroom.id}>{classroom.name} ({classroom.studentCount})</option>
                ))}
              </select>
            </label>
            <form className="teacher-inline-form" onSubmit={(event) => void addStudent(event)}>
              <Field
                label="إضافة طالب باسم المستخدم"
                name="student-username"
                value={studentName}
                onChange={(event) => setStudentName(event.target.value)}
                maxLength={40}
                placeholder="اسم حساب الطالب"
              />
              <Button type="submit" variant="secondary" loading={saving} disabled={!studentName.trim()}>إضافة</Button>
            </form>
          </div>

          {students.length === 0 ? <p className="muted">لا يوجد طلاب في هذا الصف بعد.</p> : null}
          <div className="teacher-student-list">
            {students.map((student) => (
              <article className="teacher-student-row" key={student.id}>
                <div className="admin-account-main">
                  <strong>{student.username}</strong>
                  <small>
                    {student.totalAnswered
                      ? `الدقة ${Math.round((student.totalCorrect / student.totalAnswered) * 100)}٪ · ${student.totalAnswered} إجابة`
                      : 'لم يبدأ التدريب بعد'}
                  </small>
                  <small>{student.levelsPlayed} مستوى لُعب · {student.starsEarned} نجمة · {student.points} نقطة · آخر تقدم: {date(student.lastProgressAt)}</small>
                </div>
                <Button type="button" size="sm" variant="danger" onClick={() => void removeStudent(student)}>إزالة</Button>
              </article>
            ))}
          </div>
        </Card>
      ) : (
        <Card title="ابدأ بإنشاء صفك الأول">
          <p className="muted">{loading ? 'جارٍ تحميل الصفوف…' : 'بعد إنشاء الصف، يمكنك إضافة الطلاب ومتابعة تقدمهم هنا.'}</p>
        </Card>
      )}
    </div>
  );
}
