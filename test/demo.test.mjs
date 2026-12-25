import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// Browsers keep old demo files for a while. The version in each address makes them fetch the matching ones.
test('the demo asks for files of this version', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const file of ['demo/index.html', 'demo/demo.js', 'demo/site/site.js', 'demo/site/index.html', 'demo/site/curve.html', 'demo/site/dome.html', 'demo/site/cliff.html', 'demo/site/water.html', 'demo/site/canopy.html', 'demo/site/about.html']) {
    const found = [...(await readFile(file, 'utf8')).matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
    assert.ok(found.length > 0 && found.every((v) => v === version), `${file} should use ?v=${version}`);
  }
});

// pages.js imports index.js without a version. A browser with the old index.js in its cache would mix the two.
test('the multi-page demo asks for the matching engine', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const page of ['index', 'curve', 'dome', 'cliff', 'water', 'canopy', 'about']) {
    assert.ok((await readFile(`demo/site/${page}.html`, 'utf8')).includes(`"../../dist/index.js": "../../dist/index.js?v=${version}"`), page);
  }
});
