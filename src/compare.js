const { PNG } = require('pngjs');
const pixelmatch = require('pixelmatch');

const DEFAULT_THRESHOLD = 0.1;
const DEFAULT_MAX_DIFF_PIXEL_RATIO = 0.01;
const HEIGHT_TOLERANCE_PX = 2;

function cropHeight(png, height) {
  const cropped = new PNG({ width: png.width, height });
  png.data.copy(cropped.data, 0, 0, png.width * height * 4);
  return cropped;
}

function compareScreenshots(baselineBuffer, testBuffer, options = {}) {
  const threshold = options.threshold ?? DEFAULT_THRESHOLD;
  const maxDiffPixelRatio = options.maxDiffPixelRatio ?? DEFAULT_MAX_DIFF_PIXEL_RATIO;

  let baseline = PNG.sync.read(baselineBuffer);
  let test = PNG.sync.read(testBuffer);

  // Full-page captures of the same page can differ in height by a pixel or
  // two from sub-pixel rounding (seen in Firefox). Compare the shared area.
  const heightDelta = Math.abs(baseline.height - test.height);
  if (baseline.width === test.width && heightDelta > 0 && heightDelta <= HEIGHT_TOLERANCE_PX) {
    const height = Math.min(baseline.height, test.height);
    baseline = cropHeight(baseline, height);
    test = cropHeight(test, height);
  }

  if (baseline.width !== test.width || baseline.height !== test.height) {
    return {
      passed: false,
      reason: `Size mismatch — baseline ${baseline.width}x${baseline.height}, test ${test.width}x${test.height}`,
      numDiffPixels: null,
      diffRatio: null,
      diffBuffer: null,
    };
  }

  const { width, height } = baseline;
  const diff = new PNG({ width, height });
  const numDiffPixels = pixelmatch(
    baseline.data,
    test.data,
    diff.data,
    width,
    height,
    { threshold }
  );

  const diffRatio = numDiffPixels / (width * height);
  const passed = diffRatio <= maxDiffPixelRatio;

  return {
    passed,
    reason: passed
      ? null
      : `${numDiffPixels} pixels differ (${(diffRatio * 100).toFixed(3)}% of image)`,
    numDiffPixels,
    diffRatio,
    diffBuffer: PNG.sync.write(diff),
  };
}

module.exports = {
  compareScreenshots,
  DEFAULT_THRESHOLD,
  DEFAULT_MAX_DIFF_PIXEL_RATIO,
};
