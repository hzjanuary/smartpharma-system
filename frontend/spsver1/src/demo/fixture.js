const DAY = 86_400_000;
export const DEMO_ORIGIN = 'https://smartpharma-demo.invalid';
const categories = [
  { category_id: 1, category_name: 'Chăm sóc cá nhân' },
  { category_id: 2, category_name: 'Vật tư sơ cứu' },
  { category_id: 3, category_name: 'Dụng cụ gia đình' },
];
const seed = [
  ['Gạc vô trùng Hera', 2, 'Hộp', 24, 8, 39000, 52000, 18],
  ['Băng cá nhân Mây', 2, 'Hộp', 56, 17, 22500, 31000, 37],
  ['Gel rửa tay Tầm', 1, 'Chai', 7, 28, 37000, 49000, 15],
  ['Khẩu trang Mộc', 3, 'Hộp', 82, 150, 32000, 45000, 32],
  ['Giấy lau Dừa', 1, 'Gói', 9, 49, 17000, 25000, 19],
  ['Băng cuộn Mộc', 2, 'Cuộn', 0, 12, 13500, 19000, 34],
  ['Túi chườm Tầm', 3, 'Cái', 22, 205, 68000, 89000, 11],
  ['Tăm bông Mây', 1, 'Hộp', 63, 82, 16000, 23000, 26],
  ['Dung dịch rửa tay Mộc', 1, 'Chai', 14, -9, 35000, 49000, 23],
  ['Miếng dán sơ cứu Dừa', 2, 'Hộp', 31, 35, 45000, 59900, 10],
  ['Bộ hộp chia đồ Hera', 3, 'Bộ', 38, 180, 45000, 62000, 21],
  ['Bông tẩy trang Tầm', 1, 'Gói', 67, 98, 26000, 34000, 74],
];
const iso = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const risk = (days) => days < 0 ? 'EXPIRED' : days <= 30 ? 'HIGH' : days <= 90 ? 'MEDIUM' : 'LOW';

export function demoFixture(now = new Date()) {
  const today = Math.floor(now.getTime() / DAY);
  const entries = seed.map(([name, category, unit, quantity, days, cost, price, issued], i) => ({
    product: {
      product_id: i + 1, product_code: `DEMO-${String(i + 1).padStart(3, '0')}`,
      product_name: name, category_id: category, category_name: categories[category - 1].category_name,
      unit, quantity, purchase_price: cost, selling_price: price, expiry_date: iso(today + days),
    },
    days,
    issued,
  }));
  const products = entries.map(({ product }) => product);
  const history = entries.flatMap(({ product, issued }, i) => {
    const total = product.quantity + issued;
    const early = Math.floor(total / 3);
    return [
      { import_id: i * 2 + 1, product_id: product.product_id, import_date: iso(today - i % 7), quantity: total - early },
      { import_id: i * 2 + 2, product_id: product.product_id, import_date: iso(today - 7 - i % 9), quantity: early },
    ];
  });
  const recommendations = entries.filter(({ product }) => product.quantity > 0)
    .sort((a, b) => a.days - b.days || a.product.product_id - b.product.product_id)
    .map(({ product, days }) => ({ ...product, days_to_expiry: days, risk_level: risk(days) }));
  const chartDays = Array.from({ length: 7 }, (_, i) => iso(today - 6 + i));
  const todayIso = iso(today);
  const weekStart = iso(today - (new Date(today * DAY).getUTCDay() + 6) % 7);
  const month = todayIso.slice(0, 7);
  const sum = (rows) => rows.reduce((out, row) => out + row.quantity, 0);
  return {
    categories: categories.map((category) => ({ ...category })),
    products,
    history,
    recommendations,
    summary: {
      stats: {
        expiring_products: recommendations.filter(({ risk_level }) => risk_level === 'HIGH').length,
        new_orders: history.filter(({ import_date }) => import_date >= weekStart).length,
        monthly_import: sum(history.filter(({ import_date }) => import_date.startsWith(month))),
      },
      chart: {
        labels: chartDays.map((day) => day.slice(8) + '/' + day.slice(5, 7)),
        values: chartDays.map((day) => sum(history.filter(({ import_date }) => import_date === day))),
        label: 'Số lượng nhập kho mẫu theo ngày',
      },
      expiry_alerts: recommendations.filter(({ days_to_expiry }) => days_to_expiry <= 90),
    },
  };
}

export function requestDemoJson(url, options = {}) {
  const address = new URL(url);
  if (address.origin !== DEMO_ORIGIN || address.search || address.hash || (options.method || 'GET').toUpperCase() !== 'GET') {
    throw new Error('Bản demo chỉ cho phép đọc dữ liệu mẫu.');
  }
  const fixture = demoFixture();
  switch (address.pathname) {
    case '/api/dashboard/summary': return fixture.summary;
    case '/api/product': return fixture.products;
    case '/api/product_category': return fixture.categories;
    case '/api/history_import': return fixture.history;
    case '/api/v1/inventory-recommendation/from-db': return { recommendations: fixture.recommendations };
    default: throw new Error('Đường dẫn không có trong bản demo.');
  }
}
