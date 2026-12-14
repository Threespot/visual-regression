const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PNG } = require('pngjs');
const { compareScreenshots } = require('../src/compare');

function solid(width, height, [r, g, b]) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r;
    png.data[i + 1] = g;
    png.data[i + 2] = b;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

test('identical screenshots pass', () => {
  const result = compareScreenshots(solid(10, 10, [255, 255, 255]), solid(10, 10, [255, 255, 255]));
  assert.equal(result.passed, true);
});

test('a height difference of up to 2px compares the shared area', () => {
  const result = compareScreenshots(solid(10, 100, [255, 255, 255]), solid(10, 98, [255, 255, 255]));
  assert.equal(result.passed, true);
  assert.equal(result.numDiffPixels, 0);
});

test('a height difference within tolerance still fails on real pixel changes', () => {
  const result = compareScreenshots(solid(10, 100, [255, 255, 255]), solid(10, 99, [0, 0, 0]));
  assert.equal(result.passed, false);
  assert.match(result.reason, /pixels differ/);
});

test('a height difference over 2px is a size mismatch', () => {
  const result = compareScreenshots(solid(10, 100, [255, 255, 255]), solid(10, 97, [255, 255, 255]));
  assert.equal(result.passed, false);
  assert.match(result.reason, /Size mismatch/);
});

test('a width difference is a size mismatch', () => {
  const result = compareScreenshots(solid(10, 100, [255, 255, 255]), solid(11, 100, [255, 255, 255]));
  assert.equal(result.passed, false);
  assert.match(result.reason, /Size mismatch/);
});
