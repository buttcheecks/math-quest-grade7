import type { Database } from 'bun:sqlite';
import { nowIso } from '../http';
import { generateRecoveryCodes, hashRecoveryCode } from '../security';

export interface RecoveryRow {
  id: string;
  user_id: string;
  code_hash: string;
  created_at: string;
  used_at: string | null;
}

export function replaceRecoveryCodes(db: Database, userId: string): string[] {
  const codes = generateRecoveryCodes(6);
  const now = nowIso();
  db.transaction(() => {
    db.query('DELETE FROM recovery_codes WHERE user_id = ?').run(userId);
    const insert = db.query(
      'INSERT INTO recovery_codes (id, user_id, code_hash, created_at, used_at) VALUES (?, ?, ?, ?, NULL)',
    );
    for (const code of codes) {
      insert.run(crypto.randomUUID(), userId, code.hash, now);
    }
  })();
  return codes.map((code) => code.plain);
}

export function countUnusedRecoveryCodes(db: Database, userId: string): number {
  const row = db
    .query('SELECT COUNT(*) AS count FROM recovery_codes WHERE user_id = ? AND used_at IS NULL')
    .get(userId) as { count: number };
  return row.count;
}

export function consumeRecoveryCode(db: Database, userId: string, plainCode: string): boolean {
  const hash = hashRecoveryCode(plainCode);
  const result = db
    .query('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL')
    .run(nowIso(), userId, hash);
  return result.changes > 0;
}
