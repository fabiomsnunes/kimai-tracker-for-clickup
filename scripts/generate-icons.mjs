/**
 * Generate PNG icons from the master SVG icons.
 *
 * Produces both default and active (timer-running) variants at all required sizes.
 *
 * Usage: node scripts/generate-icons.mjs
 */
import sharp from 'sharp';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const publicDir = resolve(rootDir, 'public');

const variants = [
  { svgFile: 'icon-128.svg', prefix: 'icon' },
  { svgFile: 'icon-active-128.svg', prefix: 'icon-active' },
];

const sizes = [16, 32, 48, 128];

for (const { svgFile, prefix } of variants) {
  const svgSource = readFileSync(resolve(publicDir, svgFile));

  for (const size of sizes) {
    const outputPath = resolve(publicDir, `${prefix}-${size}.png`);
    await sharp(svgSource, { density: Math.round((72 * size) / 128) * 4 })
      .resize(size, size)
      .png()
      .toFile(outputPath);
    console.log(`Generated ${outputPath} (${size}x${size})`);
  }
}

console.log('Done.');
