/**
 * Generate PNG icons from the master SVG icon.
 * Usage: node scripts/generate-icons.mjs
 */
import sharp from 'sharp';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const publicDir = resolve(rootDir, 'public');

const svgSource = readFileSync(resolve(publicDir, 'icon-128.svg'));

const sizes = [16, 32, 48, 128];

for (const size of sizes) {
  const outputPath = resolve(publicDir, `icon-${size}.png`);
  await sharp(svgSource, { density: Math.round((72 * size) / 128) * 4 })
    .resize(size, size)
    .png()
    .toFile(outputPath);
  console.log(`Generated ${outputPath} (${size}x${size})`);
}

console.log('Done.');
