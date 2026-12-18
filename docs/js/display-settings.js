/* global module */
(function (root, factory) {
  const displaySettings = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = displaySettings;
  }
  root.DebateTimerDisplay = displaySettings;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_ASPECT_RATIO = '16:9';
  const ASPECT_RATIO_SIZES = Object.freeze({
    '16:9': Object.freeze({ width: 1600, height: 900 }),
    '16:10': Object.freeze({ width: 1600, height: 1000 }),
    '4:3': Object.freeze({ width: 1200, height: 900 }),
    '21:9': Object.freeze({ width: 1680, height: 720 })
  });

  function normalizeAspectRatio(value) {
    return Object.hasOwn(ASPECT_RATIO_SIZES, value) ? value : DEFAULT_ASPECT_RATIO;
  }

  function getDesignSize(value) {
    const aspectRatio = normalizeAspectRatio(value);
    return { ...ASPECT_RATIO_SIZES[aspectRatio] };
  }

  function getNearestAspectRatio(width, height) {
    const ratio = Number(width) / Number(height);
    if (!Number.isFinite(ratio) || ratio <= 0) return DEFAULT_ASPECT_RATIO;
    return Object.entries(ASPECT_RATIO_SIZES).reduce(
      (nearest, [candidate, size]) => {
        const difference = Math.abs(ratio - size.width / size.height);
        return difference < nearest.difference ? { aspectRatio: candidate, difference } : nearest;
      },
      { aspectRatio: DEFAULT_ASPECT_RATIO, difference: Infinity }
    ).aspectRatio;
  }

  return Object.freeze({
    DEFAULT_ASPECT_RATIO,
    ASPECT_RATIO_SIZES,
    normalizeAspectRatio,
    getDesignSize,
    getNearestAspectRatio
  });
});
