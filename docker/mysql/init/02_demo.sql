-- Newly written demo fixtures. No users, passwords, contacts or historical rows.
SET NAMES utf8mb4;
INSERT INTO product_category (category_id, category_name, description) VALUES
  (1, 'Vật tư mô phỏng', 'Danh mục phục vụ chạy thử'),
  (2, 'Chăm sóc mô phỏng', 'Danh mục phục vụ chạy thử'),
  (3, 'Bảo hộ mô phỏng', 'Danh mục phục vụ chạy thử');
INSERT INTO product (product_code, product_name, category_id, unit, purchase_price, selling_price, quantity, expiry_date, description, status) VALUES
  ('DEMO-201', 'Băng vải mô phỏng', 1, 'Cuộn', 9000, 14000, 0, DATE_ADD(CURRENT_DATE, INTERVAL 24 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-202', 'Gạc cuộn mô phỏng', 1, 'Hộp', 12000, 19000, 6, DATE_ADD(CURRENT_DATE, INTERVAL 12 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-203', 'Tấm chắn mô phỏng', 3, 'Cái', 15000, 22000, 42, DATE_ADD(CURRENT_DATE, INTERVAL 45 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-204', 'Găng tay mô phỏng', 3, 'Hộp', 23000, 34000, 97, DATE_ADD(CURRENT_DATE, INTERVAL 120 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-205', 'Khăn đóng gói mô phỏng', 2, 'Gói', 8000, 12000, 8, DATE_ADD(CURRENT_DATE, INTERVAL 15 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-206', 'Bông vải mô phỏng', 2, 'Gói', 9000, 16000, 123, DATE_ADD(CURRENT_DATE, INTERVAL 190 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-207', 'Băng giấy mô phỏng', 1, 'Cuộn', 7000, 10000, 214, DATE_ADD(CURRENT_DATE, INTERVAL 126 DAY), 'Hàng mô phỏng', 1),
  ('DEMO-208', 'Túi bảo quản mô phỏng', 2, 'Cái', 11000, 16000, 61, DATE_SUB(CURRENT_DATE, INTERVAL 2 DAY), 'Hàng mô phỏng', 1);
INSERT INTO history_import (product_id, product_name, category_id, unit, purchase_price, quantity, description, created_at)
  SELECT product_id, product_name, category_id, unit, purchase_price, quantity + 5 + MOD(product_id, 5), 'Phiếu nhập mô phỏng', TIMESTAMPADD(DAY, -MOD(product_id, 7), NOW())
  FROM product WHERE product_code LIKE 'DEMO-%';
