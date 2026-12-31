// The office on its own, with made-up sessions: node dev/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] ?? 4791);

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') {
    res.writeHead(302, { location: '/views/office.html' }).end();
    return;
  }
  const file = pathname === '/__sdk.js' ? join(root, 'dev/fake-sdk.js') : normalize(join(root, pathname));
  try {
    if (!file.startsWith(root + sep)) throw new Error('outside');
    const body = await readFile(file);
    res
      .writeHead(200, {
        'content-type': /\.m?js$/.test(file) ? 'text/javascript' : 'text/html',
        'cache-control': 'no-store',
      })
      .end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/views/office.html`));
