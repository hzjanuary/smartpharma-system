const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

async function bootstrap() {
  const username = String(process.env.DEMO_ADMIN_USERNAME ?? '').trim();
  const password = process.env.DEMO_ADMIN_PASSWORD ?? '';
  if (!/^[a-zA-Z0-9_-]{3,50}$/.test(username) || Buffer.byteLength(password) < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Cấu hình DEMO_ADMIN_USERNAME và DEMO_ADMIN_PASSWORD (12–72 byte) trước.');
  }
  if (!process.env.DB_USER || !process.env.DB_NAME || !process.env.DB_PASS) {
    throw new Error('Thiếu cấu hình cơ sở dữ liệu cho tài khoản quản trị mẫu.');
  }
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    charset: 'utf8mb4',
  });
  try {
    const [rows] = await db.execute('SELECT role FROM user WHERE username = ?', [username]);
    if (rows.length) {
      if (rows[0].role !== 'manager') throw new Error('Tên này đã thuộc một nhân viên; không tự động nâng quyền.');
      console.log('Tài khoản quản trị mẫu đã có; không đổi mật khẩu.');
      return;
    }
    const hashed = await bcrypt.hash(password, 12);
    await db.execute(
      'INSERT INTO user (username, password, full_name, role) VALUES (?, ?, ?, ?)',
      [username, hashed, 'Quản trị kho mô phỏng', 'manager'],
    );
    console.log('Đã tạo tài khoản quản trị mẫu; mật khẩu không được in ra.');
  } finally {
    await db.end();
  }
}

bootstrap().catch((error) => {
  console.error(error.code ? 'Không thể khởi tạo tài khoản: ' + error.code : error.message);
  process.exitCode = 1;
});
