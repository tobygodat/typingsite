import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(process.cwd(), 'dist');
const manifest = JSON.parse(await readFile(path.join(root, '.serve-manifest.json'), 'utf8'));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.txt': 'text/plain', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const port = Number(process.env.PORT || 5173);

const assets = new Map(await Promise.all(manifest.files.map(async (file) => {
  const pathname = `/${file}`;
  const full = path.resolve(root, `.${pathname}`);

  if (!full.startsWith(root + path.sep)) throw new Error(`Manifest path escapes dist/: ${file}`);
  const data = await readFile(full);

  return [pathname, {
    data,
    headers: {
      'Content-Type': types[path.extname(full)] || 'application/octet-stream',
      'Content-Length': data.byteLength,
      'Cache-Control': 'no-cache',
      'X-Stilltype-Build': manifest.version,
    },
  }];
})));

http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const asset = assets.get(pathname);

    if (!asset) {
      res.writeHead(404).end();

      return;
    }

    res.writeHead(200, asset.headers);
    res.end(req.method === 'HEAD' ? undefined : asset.data);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, '0.0.0.0', () => console.log(`Stilltype is ready at http://localhost:${port}`));
