// Tiny local web server that sends the same security headers as Firebase Hosting.
// npm start            -> http://localhost:5173
// EMULATOR=1 npm start -> uses the local Firebase emulators (for tests)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const TEST_CONFIG = `export const firebaseConfig={apiKey:'demo',authDomain:'x',projectId:'demo-galla',appId:'demo'};
export const emulator={auth:'http://127.0.0.1:9099',host:'127.0.0.1',port:8080};`;

export async function serve(port = 5173, { emulator = false } = {}) {
  const conf = JSON.parse(await readFile(join(here, 'firebase.json'), 'utf8'));
  const headers = Object.assign({}, ...conf.hosting.headers.filter((h) => h.source === '**').map((h) => Object.fromEntries(h.headers.map((x) => [x.key, x.value]))));
  if (emulator) headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:*");
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(path === '/' ? '/index.html' : path);
    try {
      const body = emulator && file.endsWith('config.js') ? TEST_CONFIG : await readFile(join(here, 'public', file));
      res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  await new Promise((r) => server.listen(port, r));
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(5173, { emulator: !!process.env.EMULATOR });
  console.log('Galla app: http://localhost:5173');
}
