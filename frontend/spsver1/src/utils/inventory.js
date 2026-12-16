// Validate calendar days in UTC so they never depend on the operator's time zone.
export const normalizeImportDate = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(raw);
  if (!iso && !us) return null;
  const y = iso ? Number(iso[1]) : Number(us[3]) + (us[3].length === 2 ? 2000 : 0);
  const m = Number(iso ? iso[2] : us[1]);
  const d = Number(iso ? iso[3] : us[2]);
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
};

// Expired stock belongs in alerts, not in the issue-priority queue.
export const isEligibleForFefo = (item) => (
  item.risk_level !== 'EXPIRED'
  && item.days_to_expiry != null
  && String(item.days_to_expiry).trim() !== ''
  && Number.isFinite(Number(item.days_to_expiry))
  && Number(item.days_to_expiry) >= 0
  && Number.isFinite(Number(item.quantity))
  && Number(item.quantity) > 0
);
