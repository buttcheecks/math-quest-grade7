import { cp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const source = join(root, 'src', 'free');
const client = join(root, 'src', 'client');
const output = join(root, 'docs');

await rm(output, { recursive: true, force: true });
await mkdir(join(output, 'fonts'), { recursive: true });
await mkdir(join(output, 'icons'), { recursive: true });

for (const file of ['index.html', 'styles.css', 'sw.js', 'manifest.webmanifest']) {
  await cp(join(source, file), join(output, file));
}
await Bun.write(join(output, '.nojekyll'), '');
await cp(join(client, 'icon.svg'), join(output, 'icon.svg'));
await cp(join(client, 'icons'), join(output, 'icons'), { recursive: true });
for (const font of ['cairo-arabic.woff2', 'cairo-latin.woff2', 'messiri-arabic.woff2', 'messiri-latin.woff2']) {
  await cp(join(client, 'fonts', font), join(output, 'fonts', font));
}

const result = await Bun.build({
  entrypoints: [join(source, 'main.tsx')],
  outdir: output,
  naming: { entry: 'free.js' },
  target: 'browser',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

console.log(`Built standalone Math Quest PWA in ${output}`);
