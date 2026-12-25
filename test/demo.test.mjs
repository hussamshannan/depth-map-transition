import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';

// Browsers keep old demo files for a while. The version in each address makes them fetch the matching ones.
test('the demo asks for files of this version', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const file of ['demo/index.html', 'demo/demo.js', 'demo/site/site.js', 'demo/site/index.html', 'demo/site/curve.html', 'demo/site/dome.html', 'demo/site/cliff.html', 'demo/site/silk.html', 'demo/site/peaks.html', 'demo/site/about.html']) {
    const found = [...(await readFile(file, 'utf8')).matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
    assert.ok(found.length > 0 && found.every((v) => v === version), `${file} should use ?v=${version}`);
  }
});

// pages.js imports index.js without a version. A browser with the old index.js in its cache would mix the two.
test('the multi-page demo asks for the matching engine', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  for (const page of ['index', 'curve', 'dome', 'cliff', 'silk', 'peaks', 'about']) {
    assert.ok((await readFile(`demo/site/${page}.html`, 'utf8')).includes(`"../../dist/index.js": "../../dist/index.js?v=${version}"`), page);
  }
});

// The engine's own files import each other without a version, so each needs one in the import map.
test('no part of the engine can come from an old cache', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const parts = [...(await readFile('dist/index.js', 'utf8')).matchAll(/from '\.\/(\w+\.js)'/g)].map((m) => m[1]);
  for (const page of ['demo/index.html', 'demo/site/index.html', 'demo/site/dome.html', 'demo/site/about.html']) {
    const html = await readFile(page, 'utf8');
    for (const part of parts) assert.ok(html.includes(`dist/${part}?v=${version}"`), `${page} ${part}`);
  }
});

// Every picture has a wide file and a phone file, each with a depth map of its own.
test('the demo pictures have a phone version', async () => {
  for (const [file, count] of [['demo/index.html', 6], ...['index', 'curve', 'dome', 'cliff', 'silk', 'peaks', 'about'].map((page) => [`demo/site/${page}.html`, 1])]) {
    const html = await readFile(file, 'utf8');
    const scenes = html.match(/<picture data-(?:depth-scene|id)[^]*?<\/picture>/g) ?? [];
    assert.equal(scenes.length, count, file);
    for (const scene of scenes) {
      assert.match(scene, /<source media="[^"]+" srcset="[^"]+-mobile\.jpg" data-depth-map="[^"]+-mobile\.depth\.jpg"/, file);
      for (const [, path] of scene.matchAll(/(?:src|srcset|data-depth-map|data-depth-video)="([^"]+)"/g)) await access(new URL(path, new URL(`../${file}`, import.meta.url)));
    }
  }
});
