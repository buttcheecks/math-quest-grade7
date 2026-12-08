import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const out = join(root, 'public');
const client = join(root, 'src', 'client');

await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'fonts'), { recursive: true });
await mkdir(join(out, 'icons'), { recursive: true });

await cp(join(client, 'index.html'), join(out, 'index.html'));
await cp(join(client, 'styles.css'), join(out, 'styles.css'));
await cp(join(client, 'sw.js'), join(out, 'sw.js'));
await cp(join(client, 'manifest.webmanifest'), join(out, 'manifest.webmanifest'));
await cp(join(client, 'icon.svg'), join(out, 'icon.svg'));
await cp(join(client, 'icons'), join(out, 'icons'), { recursive: true });
await cp(join(client, 'fonts', 'cairo-arabic.woff2'), join(out, 'fonts', 'cairo-arabic.woff2'));
await cp(join(client, 'fonts', 'cairo-latin.woff2'), join(out, 'fonts', 'cairo-latin.woff2'));
await cp(join(client, 'fonts', 'messiri-arabic.woff2'), join(out, 'fonts', 'messiri-arabic.woff2'));
await cp(join(client, 'fonts', 'messiri-latin.woff2'), join(out, 'fonts', 'messiri-latin.woff2'));

const result = await Bun.build({
  entrypoints: [join(client, 'main.tsx')],
  outdir: out,
  target: 'browser',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

console.log(`Built ${result.outputs.length} client bundle(s) into public/`);
for (const output of result.outputs) {
  console.log(`  ${output.path.replace(root + '/', '')} (${(output.size / 1024).toFixed(1)} kB)`);
}
