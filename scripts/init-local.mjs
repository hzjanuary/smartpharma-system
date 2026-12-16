import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const file = new URL('../.env', import.meta.url);
const hex = (n) => randomBytes(n).toString('hex');
const pairs = {
  MYSQL_ROOT_PASSWORD: hex(24),
  MYSQL_USER: 'smartpharma_local',
  MYSQL_PASSWORD: hex(24),
  DB_NAME: 'smartpharma_demo',
  SESSION_SECRET: hex(32),
  DEMO_ADMIN_USERNAME: 'demo_manager',
  DEMO_ADMIN_PASSWORD: hex(18),
};
const text = ['# Local-only generated credentials. Never commit or reuse.', ...Object.entries(pairs).map(([k, v]) => k + '=' + v), ''].join('\n');
try {
  await writeFile(file, text, { flag: 'wx', mode: 0o600 });
  console.log('Đã tạo .env cục bộ. Xem DEMO_ADMIN_USERNAME và DEMO_ADMIN_PASSWORD trong tệp để đăng nhập.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Đã có .env; không ghi đè thông tin hiện tại.');
}
