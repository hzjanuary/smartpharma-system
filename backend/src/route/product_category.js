const router = require('express').Router();
const product_category = require('../controller/product_categoryController');
const auth = require('../middleware/authMiddleware');

// Manager và Staff đã đăng nhập đều xem được danh mục
router.get('/', auth.verifyLogin, auth.verifyAnyRole(['manager', 'staff']), product_category.read);

// Chỉ manager được tạo, sửa, xóa danh mục
router.post('/', auth.verifyLogin, auth.verifyManager, product_category.create);
router.put('/:id', auth.verifyLogin, auth.verifyManager, product_category.update);
router.delete('/:id', auth.verifyLogin, auth.verifyManager, product_category.delete);

module.exports = router;