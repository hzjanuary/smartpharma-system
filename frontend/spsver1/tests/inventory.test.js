import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeImportDate, isEligibleForFefo } from '../src/utils/inventory.js';

test('valid import dates keep the exact calendar day', () => {
  assert.equal(normalizeImportDate('2/29/28'), '2028-02-29');
  assert.equal(normalizeImportDate('2027-5-1'), '2027-05-01');
  assert.equal(normalizeImportDate('5/1/2027'), '2027-05-01');
  assert.equal(normalizeImportDate(''), '');
});
test('invalid dates are rejected instead of rolling to another month', () => {
  assert.equal(normalizeImportDate('2027-02-29'), null);
  assert.equal(normalizeImportDate('2/30/28'), null);
  assert.equal(normalizeImportDate('2027-13-01'), null);
  assert.equal(normalizeImportDate('not a date'), null);
});
test('the FEFO queue suppresses expired, undated, and unavailable stock', () => {
  assert.equal(isEligibleForFefo({ risk_level: 'HIGH', days_to_expiry: 4, quantity: 2 }), true);
  assert.equal(isEligibleForFefo({ risk_level: 'EXPIRED', days_to_expiry: -1, quantity: 7 }), false);
  assert.equal(isEligibleForFefo({ risk_level: 'HIGH', days_to_expiry: -1, quantity: 7 }), false);
  assert.equal(isEligibleForFefo({ risk_level: 'LOW', days_to_expiry: 55, quantity: 0 }), false);
  assert.equal(isEligibleForFefo({ risk_level: 'LOW', days_to_expiry: null, quantity: 8 }), false);
});
