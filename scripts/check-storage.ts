// Run only on a new, empty project before any server is connected.
import { cloudDatabase, snapshot, supabase } from '../src/server/cloud';

if (process.argv[2] !== '--empty-project') throw Error('Requires --empty-project');
const sql = supabase();
try {
  const [head] = await sql`SELECT records FROM math_quest.head`;
  if (head?.records !== 0) throw Error('Refusing to test populated storage');
  const first = await cloudDatabase(sql);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  first.db.query(`INSERT INTO users(id,username,password_hash,points,xp,is_disabled,created_at,updated_at)
    VALUES (?,?,'disabled',27,42,1,?,?)`).run(id,'check'+id.slice(0,8),now,now);
  await first.flush();
  const second = await cloudDatabase(sql);
  try {
    const saved = second.db.query('SELECT points,xp FROM users WHERE id=?').values(id);
    if (saved[0]?.[0] !== 27 || saved[0]?.[1] !== 42) throw Error('Restore mismatch');
    first.db.query('UPDATE users SET xp=99 WHERE id=?').run(id);
    if (await first.flush().then(()=>true,()=>false)) throw Error('Stale writer accepted');
  } finally {
    second.db.query('DELETE FROM users WHERE id=? AND is_disabled=1').run(id);
    await second.flush();
    first.db.close();
    second.db.close();
  }
  const restored = await snapshot(sql);
  if (restored.query('SELECT id FROM users').get()) throw Error('Unexpected user after cleanup');
  restored.close();
  console.log('Verified restore, stale writer rejection and synthetic account cleanup');
} finally {
  await sql.close();
}
