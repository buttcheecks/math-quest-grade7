import { networkInterfaces } from 'node:os';
import { config } from './config';
import { startServer } from './app';

const running = startServer();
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
console.log(`  قاعدة البيانات: ${config.dbPath}`);
console.log('  اضغط Ctrl+C للإيقاف.');
console.log('');

let closing = false;
function shutdown(signal: string): void {
  if (closing) return;
  closing = true;
  console.log(`\n  تم استلام ${signal}. جارٍ إغلاق ماث كويست…`);
  running.stop();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
