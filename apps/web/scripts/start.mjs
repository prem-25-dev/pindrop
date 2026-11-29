// Starts the built site from Next's standalone output (`npm start`).
// The standalone server does not include the static files or /public, so they are copied in first.
// The Docker image (deploy/web.Dockerfile) copies them at build time and runs server.js directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(web, '.next', 'standalone', 'apps', 'web');
if (!fs.existsSync(path.join(out, 'server.js'))) {
  console.error('No build found. Run `npm run build` first.');
  process.exit(1);
}
fs.cpSync(path.join(web, '.next', 'static'), path.join(out, '.next', 'static'), { recursive: true });
fs.cpSync(path.join(web, 'public'), path.join(out, 'public'), { recursive: true });

process.env.PORT ??= '3000';
process.env.HOSTNAME ??= '0.0.0.0';
process.chdir(out);
await import(pathToFileURL(path.join(out, 'server.js')).href);
