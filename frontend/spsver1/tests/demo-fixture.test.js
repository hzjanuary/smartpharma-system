import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_ORIGIN, demoFixture, requestDemoJson } from '../src/demo/fixture.js';
import { isEligibleForFefo } from '../src/utils/inventory.js';

test('demo stock, chart and receipts reconcile with no negative estimated stock-out', () => {
  const a = demoFixture(new Date('2026-12-16T23:30:00Z'));
  assert.ok(a.products.length >= 10);
  assert.ok(a.products.every((product) => /^DEMO-\d{3}$/.test(product.product_code) && product.image == null));
  assert.equal(a.summary.chart.values.length, 7);
  assert.ok(a.summary.chart.values.every((qty) => qty > 0));
  assert.ok(a.products.every((p) =>
    a.history.filter((row) => row.product_id === p.product_id).reduce((n, row) => n + row.quantity, 0) >= p.quantity));
  assert.equal(a.summary.stats.expiring_products, 3);
});

test('FEFO recommendations are date ordered except expired and empty rows excluded from issue queue', () => {
  const a = demoFixture(new Date('2024-02-29T09:03:00Z'));
  const eligible = a.recommendations.filter(isEligibleForFefo);
  assert.ok(a.summary.expiry_alerts.some((item) => item.risk_level === 'EXPIRED'));
  assert.ok(eligible.length >= 8);
  assert.ok(eligible.every((item) => item.quantity > 0 && item.days_to_expiry >= 0));
  assert.deepEqual(eligible.map((item) => item.days_to_expiry), [8, 17, 28, 35, 49, 82, 98, 150, 180, 205]);
});

test('demo transport allows only five local fixture GET resources; it cannot write or reach real services', () => {
  assert.equal(requestDemoJson(`${DEMO_ORIGIN}/api/product`).length, 12);
  assert.throws(() => requestDemoJson(`${DEMO_ORIGIN}/api/product`, { method: 'POST' }));
  assert.throws(() => requestDemoJson(`${DEMO_ORIGIN}/api/auth/logout`));
  assert.throws(() => requestDemoJson('https://example.org/api/product'));
});
