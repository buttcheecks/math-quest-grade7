import type { AppContext, AppServer } from '../context';
import { requireRole } from '../auth';
import { HttpError, jsonResponse, nowIso, readJson } from '../http';
import { findUserByUsername } from '../repositories/users';
import { addClassroomStudentSchema, createClassroomSchema } from '../validation';

export async function handleTeacherRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  _server: AppServer,
): Promise<Response | null> {
  if (!url.pathname.startsWith('/api/teacher/')) return null;
  const auth = requireRole(req, ctx.db, ['teacher']);

  if (req.method === 'GET' && url.pathname === '/api/teacher/classrooms') {
    const classrooms = ctx.db.query(`
      SELECT c.id, c.name, c.created_at AS createdAt, COUNT(cs.student_id) AS studentCount
      FROM classrooms c
      LEFT JOIN classroom_students cs ON cs.classroom_id = c.id
      WHERE c.teacher_id = ?
      GROUP BY c.id
      ORDER BY c.created_at DESC
    `).all(auth.user.id);
    return jsonResponse({ classrooms });
  }

  if (req.method === 'POST' && url.pathname === '/api/teacher/classrooms') {
    const input = await readJson(req, createClassroomSchema);
    const id = crypto.randomUUID();
    const createdAt = nowIso();
    ctx.db.query('INSERT INTO classrooms (id, teacher_id, name, created_at) VALUES (?, ?, ?, ?)')
      .run(id, auth.user.id, input.name, createdAt);
    return jsonResponse({ id, name: input.name, createdAt, studentCount: 0 }, { status: 201 });
  }

  const classStudents = /^\/api\/teacher\/classrooms\/([^/]+)\/students$/.exec(url.pathname);
  if (classStudents) {
    const classroomId = decodeURIComponent(classStudents[1] ?? '');
    const classroom = ctx.db.query('SELECT id FROM classrooms WHERE id = ? AND teacher_id = ?')
      .get(classroomId, auth.user.id);
    if (!classroom) throw new HttpError(404, 'CLASSROOM_NOT_FOUND', 'الصف غير موجود.');

    if (req.method === 'GET') {
      const students = ctx.db.query(`
        SELECT
          u.id,
          u.username,
          u.points,
          u.xp,
          u.total_answered AS totalAnswered,
          u.total_correct AS totalCorrect,
          cs.joined_at AS joinedAt,
          COUNT(DISTINCT lp.level_id) AS levelsPlayed,
          COALESCE(SUM(lp.stars), 0) AS starsEarned,
          MAX(lp.updated_at) AS lastProgressAt
        FROM classroom_students cs
        JOIN users u ON u.id = cs.student_id
        LEFT JOIN level_progress lp ON lp.user_id = u.id
        WHERE cs.classroom_id = ? AND u.role = 'student'
        GROUP BY u.id
        ORDER BY u.username COLLATE NOCASE
      `).all(classroomId);
      return jsonResponse({ students });
    }

    if (req.method === 'POST') {
      const input = await readJson(req, addClassroomStudentSchema);
      const student = findUserByUsername(ctx.db, input.username);
      if (!student || student.role !== 'student') {
        throw new HttpError(404, 'STUDENT_NOT_FOUND', 'لم يتم العثور على حساب طالب بهذا الاسم.');
      }
      try {
        ctx.db.query('INSERT INTO classroom_students (classroom_id, student_id, joined_at) VALUES (?, ?, ?)')
          .run(classroomId, student.id, nowIso());
      } catch {
        throw new HttpError(409, 'STUDENT_ALREADY_IN_CLASS', 'هذا الطالب مضاف إلى الصف بالفعل.');
      }
      return jsonResponse({ id: student.id, username: student.username }, { status: 201 });
    }
  }

  const studentPath = /^\/api\/teacher\/classrooms\/([^/]+)\/students\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'DELETE' && studentPath) {
    const classroomId = decodeURIComponent(studentPath[1] ?? '');
    const studentId = decodeURIComponent(studentPath[2] ?? '');
    const removed = ctx.db.query(`
      DELETE FROM classroom_students
      WHERE classroom_id = ? AND student_id = ?
        AND EXISTS (SELECT 1 FROM classrooms WHERE id = ? AND teacher_id = ?)
    `).run(classroomId, studentId, classroomId, auth.user.id);
    if (removed.changes !== 1) throw new HttpError(404, 'STUDENT_NOT_FOUND', 'الطالب غير موجود في هذا الصف.');
    return jsonResponse({ removed: true });
  }

  return null;
}
