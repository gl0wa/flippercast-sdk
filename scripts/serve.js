import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const files = new Map([
  ['/', ['simulator/index.html', 'text/html']],
  ['/workshop.js', ['simulator/workshop.js', 'text/javascript']],
  ['/style.css', ['simulator/style.css', 'text/css']],
  ['/app.js', ['simulator/app.js', 'text/javascript']],
  ['/dist/sdk.js', ['dist/sdk.js', 'text/javascript']],
  ['/dist/templates.js', ['dist/templates.js', 'text/javascript']],
]);

export function simulator() {
  return createServer(async (req, res) => {
    const file = files.get(req.url);
    if (!file || req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      return res.writeHead(404).end();
    }
    try {
      const bytes = await readFile(new URL('../' + file[0], import.meta.url));
      res.writeHead(200, {
        'Content-Type': file[1] + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        'X-Content-Type-Options': 'nosniff',
      }).end(bytes);
    } catch {
      res.writeHead(500).end('Build the SDK first');
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  simulator().listen(4173, '127.0.0.1', () => console.log('Simulator at http://127.0.0.1:4173'));
}
