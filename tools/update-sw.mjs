// Writes the offline file list and a content-based version into public/sw.js.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../public/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile()).map((d) => `${d.parentPath}/${d.name}`.replaceAll('\\', '/').replace(/\/+/g, '/').slice(root.replaceAll('\\', '/').length))
  .filter((f) => f !== 'sw.js' && !f.endsWith('.txt') && !f.startsWith('.')).sort();
const sw = readFileSync(root + 'sw.js', 'utf8');
const logic = sw.replace(/^const (VERSION|FILES) = .*;$/gm, '');
const hash = createHash('sha256').update(logic);
for (const f of files) hash.update(f).update(readFileSync(root + f));
const version = hash.digest('hex').slice(0, 12);
writeFileSync(root + 'sw.js', sw
  .replace(/^const VERSION = .*;$/m, `const VERSION = '${version}';`)
  .replace(/^const FILES = .*;$/m, `const FILES = ${JSON.stringify(files)};`));
console.log(`sw.js: version ${version}, ${files.length} files`);
