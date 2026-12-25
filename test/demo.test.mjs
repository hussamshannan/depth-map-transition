import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// Browsers keep old demo files for a while. The version in each address makes them fetch the matching ones.
test('the demo asks for files of this version', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const file of ['demo/index.html', 'demo/demo.js', 'demo/site/site.js', 'demo/site/index.html', 'demo/site/road.html', 'demo/site/tide.html', 'demo/site/about.html']) {
    const found = [...(await readFile(file, 'utf8')).matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
    assert.ok(found.length > 0 && found.every((v) => v === version), `${file} should use ?v=${version}`);
  }
});
