import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { getDemoPackshot } from './packshots.js';

test('the 12 exact demo SKUs use distinct crops in registry order', () => {
  const positions = [['0%', '0%'], ['-100%', '0%'], ['0%', '-100%'], ['-100%', '-100%']];
  for (let i = 0; i < 12; i++) {
    const code = `DEMO-${String(i + 1).padStart(3, '0')}`;
    const [left, top] = positions[i % 4];
    assert.deepEqual(getDemoPackshot(code, true), {
      src: `/demo-packshots/packshots-${Math.floor(i / 4) + 1}.webp`, left, top,
    });
    assert.equal(getDemoPackshot(code, false), null);
  }

  for (const code of ['DEMO-000', 'DEMO-013', 'demo-001', 'DEMO-001 ', '__proto__', null]) {
    assert.equal(getDemoPackshot(code, true), null);
  }
});

test('the three WebP atlases are local and under the 160 KiB photo budget', async () => {
  let total = 0;
  for (let group = 1; group <= 3; group++) {
    const image = await readFile(new URL(`../../public/demo-packshots/packshots-${group}.webp`, import.meta.url));
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    total += image.length;
  }
  assert.ok(total < 160 * 1024);
});
