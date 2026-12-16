const DEMO_SKUS = Array.from({ length: 12 }, (_, index) => {
  const code = `DEMO-${String(index + 1).padStart(3, '0')}`;
  return [code, Object.freeze({
    src: `/demo-packshots/packshots-${Math.floor(index / 4) + 1}.webp`,
    left: index % 2 === 0 ? '0%' : '-100%',
    top: index % 4 < 2 ? '0%' : '-100%',
  })];
});
const photos = new Map(DEMO_SKUS);

export function getDemoPackshot(productCode, isDemo) {
  return isDemo === true ? photos.get(productCode) ?? null : null;
}
