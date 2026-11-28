// Renders every clay icon (tile and object) from its vector original to a WebP picture.
// Run with: npm run icons -w @pinpoint/web
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const ui = (await import('../../../packages/ui/src/ClayIcon.tsx')) as Record<string, any>;
const mod = ui.ClayIcon ? ui : ui.default;
const out = path.join(here, '../public/clay-icons');
fs.mkdirSync(out, { recursive: true });

// about twice the largest size each is shown at, for sharp edges on high-density screens
const SIZES = { tile: 160, object: 420 } as const;
let n = 0;
for (const name of mod.clayIconNames as string[]) {
  for (const [variant, px] of Object.entries(SIZES)) {
    const svg = renderToStaticMarkup(React.createElement(mod.ClayIcon, { name, variant, size: px, vector: true }))
      .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
      // librsvg does not read CSS filters in style; the drop shadow is added by the page instead
      .replace(/filter:drop-shadow\([^)]*\)\)?;?/g, '');
    await sharp(Buffer.from(svg), { density: 72 }).resize(px, px).webp({ quality: 88, alphaQuality: 100 }).toFile(path.join(out, `${name}-${variant}.webp`));
    n++;
  }
}
console.log(`[icons] ${n} pictures in ${path.relative(process.cwd(), out)}`);
