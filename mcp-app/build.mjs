import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const esbuild = require('esbuild');
await esbuild.build({
  entryPoints: [path.join(HERE, 'src', 'app.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  outfile: path.join(HERE, 'bundle.js'),
});
const js = readFileSync(path.join(HERE, 'bundle.js'), 'utf8');
const html = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Gate Dashboard</title>\n</head>\n<body>\n<div id="root"><div class="empty">booting…</div></div>\n<script>\n' + js + '\n</script>\n</body>\n</html>\n';
mkdirSync(path.join(HERE, '..', 'mcp', 'dist'), { recursive: true });
writeFileSync(path.join(HERE, '..', 'mcp', 'dist', 'panel.html'), html);
console.log('panel.html written:', html.length, 'bytes');
