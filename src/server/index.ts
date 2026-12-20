import { networkInterfaces } from 'node:os';
import { config } from './config';
import { startServer } from './app';

import { cloudDatabase, supabase } from './cloud';
const storage = process.env.MATHQUEST_STORAGE ?? 'local';
if (!['local', 'supabase'].includes(storage)) throw Error('Unknown storage mode');
const sql = storage === 'supabase' ? supabase() : undefined;
const cloud = sql ? await cloudDatabase(sql).catch(() => {
  throw Error('Cannot restore Math Quest from Supabase. Check database configuration.');
}) : undefined;
const running = startServer({cloud});
const port = running.server.port;

console.log('');
console.log('  ⚔  خادم ماث كويست');
console.log(`  محلي:   http://localhost:${port}`);

for (const addresses of Object.values(networkInterfaces())) {
  for (const address of addresses ?? []) {
    if (address.family === 'IPv4' && !address.internal) {
      console.log(`  الشبكة: http://${address.address}:${port}`);
    }
  }
}
console.log(`  قاعدة البيانات: ${cloud ? 'Supabase' : config.dbPath}`);
console.log('  اضغط Ctrl+C للإيقاف.');
console.log('');

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`\n  تم استلام ${signal}. جارٍ إغلاق ماث كويست…`);
  running.stop();
  if (cloud) {
    await cloud.flush();
    cloud.db.close();
    await sql?.close();
  }
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
