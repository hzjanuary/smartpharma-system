const db = require('../config/db');
const fs = require('fs');
const path = require('path');

const PRODUCT_LIST_SQL = `
    SELECT p.*, c.category_name
    FROM product p
    LEFT JOIN product_category c
    ON p.category_id = c.category_id
    WHERE p.status = 1
    ORDER BY p.created_at DESC, p.product_id DESC
`;

const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');
const MYSQL_INT_MAX = 2147483647;
const MAX_DECIMAL_PRICE = 99999999.99;
const DECIMAL_PRICE_REGEX = /^\d+(?:\.\d{1,2})?$/;

const resolveUploadFilePath = (fileName) => {
    if (typeof fileName !== 'string') return null;
    const trimmed = fileName.trim();
    if (!trimmed || trimmed.includes('\0') || /^https?:\/\//i.test(trimmed)) {
        return null;
    }

    const resolvedPath = path.resolve(UPLOADS_DIR, trimmed);
    const relative = path.relative(UPLOADS_DIR, resolvedPath);

    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
        return null;
    }

    return resolvedPath;
};

// Hàm hỗ trợ xóa file ảnh trong thư mục uploads
const defaultDeleteFile = (fileName) => {
    const filePath = resolveUploadFilePath(fileName);
    if (filePath && fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
    }
};

const safeDeleteFile = (deleteFile, fileName) => {
    if (!fileName) return;
    try {
        deleteFile(fileName);
    } catch (_cleanupError) {
        // Best-effort cleanup: never mask DB errors or fail an already committed write
    }
};

const parsePositiveInt = (value) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value >= 1 && value <= MYSQL_INT_MAX ? value : null;
    }
    if (typeof value !== 'string') return null;
    const raw = value.trim();
    if (!/^\d+$/.test(raw)) return null;
    const num = Number(raw);
    return Number.isSafeInteger(num) && num >= 1 && num <= MYSQL_INT_MAX ? num : null;
};

const parseNonNegativeInt = (value, defaultValue = 0) => {
    if (value === undefined || value === null) {
        return { ok: true, value: defaultValue };
    }
    if (typeof value === 'number') {
        if (!Number.isSafeInteger(value) || value < 0 || value > MYSQL_INT_MAX) {
            return { ok: false, value: null };
        }
        return { ok: true, value };
    }
    if (typeof value !== 'string') {
        return { ok: false, value: null };
    }
    const raw = value.trim();
    if (raw === '') {
        return { ok: true, value: defaultValue };
    }
    if (!/^\d+$/.test(raw)) {
        return { ok: false, value: null };
    }
    const num = Number(raw);
    if (!Number.isSafeInteger(num) || num < 0 || num > MYSQL_INT_MAX) {
        return { ok: false, value: null };
    }
    return { ok: true, value: num };
};

const parseDecimalPrice = (value, defaultValue = 0) => {
    if (value === undefined || value === null) {
        return { ok: true, value: defaultValue };
    }
    if (typeof value === 'number') {
        if (!Number.isFinite(value) || value < 0 || value > MAX_DECIMAL_PRICE) {
            return { ok: false, value: null };
        }
        const normalized = String(value);
        if (!DECIMAL_PRICE_REGEX.test(normalized)) {
            return { ok: false, value: null };
        }
        return { ok: true, value };
    }
    if (typeof value !== 'string') {
        return { ok: false, value: null };
    }
    const raw = value.trim();
    if (raw === '') {
        return { ok: true, value: defaultValue };
    }
    if (!DECIMAL_PRICE_REGEX.test(raw)) {
        return { ok: false, value: null };
    }
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > MAX_DECIMAL_PRICE) {
        return { ok: false, value: null };
    }
    return { ok: true, value: num };
};

const isValidIsoDate = (raw) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
};

const validateProductPayload = (body = {}) => {
    const errors = [];

    const productCode = String(body.product_code ?? '').trim();
    if (!productCode) {
        errors.push('Mã sản phẩm không được để trống.');
    } else if (productCode.length > 50) {
        errors.push('Mã sản phẩm tối đa 50 ký tự.');
    }

    const productName = String(body.product_name ?? '').trim();
    if (!productName) {
        errors.push('Tên sản phẩm không được để trống.');
    } else if (productName.length > 200) {
        errors.push('Tên sản phẩm tối đa 200 ký tự.');
    }

    let categoryId = null;
    const rawCategory = body.category_id;
    if (rawCategory !== undefined && rawCategory !== null && String(rawCategory).trim() !== '') {
        categoryId = parsePositiveInt(rawCategory);
        if (!categoryId) {
            errors.push('Danh mục sản phẩm không hợp lệ.');
        }
    }

    const unit = String(body.unit ?? '').trim();
    if (unit.length > 50) {
        errors.push('Đơn vị tính tối đa 50 ký tự.');
    }

    const purchasePriceParsed = parseDecimalPrice(body.purchase_price, 0);
    if (!purchasePriceParsed.ok) {
        errors.push('Giá nhập phải là số thập phân không âm (tối đa 2 chữ số thập phân, tối đa 99999999.99).');
    }

    const sellingPriceParsed = parseDecimalPrice(body.selling_price, 0);
    if (!sellingPriceParsed.ok) {
        errors.push('Giá bán phải là số thập phân không âm (tối đa 2 chữ số thập phân, tối đa 99999999.99).');
    }

    const quantityParsed = parseNonNegativeInt(body.quantity, 0);
    if (!quantityParsed.ok) {
        errors.push('Số lượng tồn kho phải là số nguyên không âm.');
    }

    let expiryDate = null;
    const rawExpiry = body.expiry_date;
    if (rawExpiry !== undefined && rawExpiry !== null && String(rawExpiry).trim() !== '') {
        const trimmedExpiry = String(rawExpiry).trim();
        if (!isValidIsoDate(trimmedExpiry)) {
            errors.push('Hạn sử dụng không hợp lệ (định dạng YYYY-MM-DD).');
        } else {
            expiryDate = trimmedExpiry;
        }
    }

    const description =
        body.description === undefined || body.description === null
            ? ''
            : String(body.description).trim();

    if (errors.length > 0) {
        return { ok: false, errors };
    }

    return {
        ok: true,
        data: {
            product_code: productCode,
            product_name: productName,
            category_id: categoryId,
            unit,
            purchase_price: purchasePriceParsed.value,
            selling_price: sellingPriceParsed.value,
            quantity: quantityParsed.value,
            expiry_date: expiryDate,
            description,
        },
    };
};

const createProductController = ({ dbClient = db, deleteFile = defaultDeleteFile } = {}) => ({
    // 1. CREATE PRODUCT
    create: async (req, res) => {
        const validation = validateProductPayload(req.body);
        if (!validation.ok) {
            if (req.file) safeDeleteFile(deleteFile, req.file.filename);
            return res.status(400).json({
                message: validation.errors[0],
                errors: validation.errors,
            });
        }

        const {
            product_code,
            product_name,
            category_id,
            unit,
            purchase_price,
            selling_price,
            quantity,
            expiry_date,
            description,
        } = validation.data;

        // Ưu tiên file từ máy tính (multer), nếu không có thì lấy link từ body
        const image = req.file ? req.file.filename : (req.body.image ?? '');

        const sql = `
            INSERT INTO product
            (product_code, product_name, category_id, unit, purchase_price, selling_price, quantity, expiry_date, image, description, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `;

        let connection;
        let transactionStarted = false;
        let newProductId;

        try {
            connection = await dbClient.getConnection();
            await connection.beginTransaction();
            transactionStarted = true;

            const [result] = await connection.query(sql, [
                product_code,
                product_name,
                category_id,
                unit,
                purchase_price,
                selling_price,
                quantity,
                expiry_date,
                image,
                description,
            ]);

            newProductId = result.insertId;

            // Nếu tạo mới sản phẩm mà có khai báo số lượng nhập ban đầu lớn hơn 0, ghi nhận vào lịch sử nhập kho
            if (quantity > 0) {
                const insertHistorySql = `
                    INSERT INTO history_import
                    (product_id, product_name, category_id, unit, purchase_price, quantity, image, description)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 'Nhập kho ban đầu khi tạo sản phẩm')
                `;
                await connection.query(insertHistorySql, [
                    newProductId,
                    product_name,
                    category_id,
                    unit,
                    purchase_price,
                    quantity,
                    image,
                ]);
            }

            await connection.commit();
            transactionStarted = false;
        } catch (error) {
            if (connection && transactionStarted) {
                try {
                    await connection.rollback();
                } catch (_rollbackError) {
                    // Keep original DB error while still cleaning up and releasing connection
                }
            }

            // Nếu lưu DB lỗi mà đã lỡ upload ảnh thì chỉ xóa ảnh mới upload
            if (req.file) safeDeleteFile(deleteFile, req.file.filename);

            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ message: 'Mã sản phẩm đã tồn tại!' });
            }
            if (error.code === 'ER_NO_REFERENCED_ROW_2') {
                return res.status(400).json({ message: 'Danh mục sản phẩm không hợp lệ!' });
            }
            return res.status(500).json({ message: 'Tạo sản phẩm thất bại!', error: error.message });
        } finally {
            if (connection) {
                connection.release();
            }
        }

        return res.status(201).json({
            message: 'Thêm sản phẩm thành công!',
            product_id: newProductId,
        });
    },

    // 2. READ PRODUCT (deterministic order: created_at DESC, product_id DESC)
    read: async (req, res) => {
        try {
            const [rows] = await dbClient.query(PRODUCT_LIST_SQL);
            return res.status(200).json(rows);
        } catch (error) {
            return res.status(500).json({ error: error.message });
        }
    },

    // 3. UPDATE PRODUCT
    update: async (req, res) => {
        try {
            const productId = parsePositiveInt(req.params?.id);
            if (!productId) {
                if (req.file) safeDeleteFile(deleteFile, req.file.filename);
                return res.status(400).json({ message: 'Mã định danh sản phẩm không hợp lệ!' });
            }

            const validation = validateProductPayload(req.body);
            if (!validation.ok) {
                if (req.file) safeDeleteFile(deleteFile, req.file.filename);
                return res.status(400).json({
                    message: validation.errors[0],
                    errors: validation.errors,
                });
            }

            const {
                product_code,
                product_name,
                category_id,
                unit,
                purchase_price,
                selling_price,
                quantity,
                expiry_date,
                description,
            } = validation.data;

            // Bước A: Lấy thông tin sản phẩm cũ để kiểm tra tồn tại và giữ lại ảnh cũ cho đến khi UPDATE thành công
            const [oldProduct] = await dbClient.query('SELECT image FROM product WHERE product_id = ?', [productId]);
            if (!oldProduct || oldProduct.length === 0) {
                if (req.file) safeDeleteFile(deleteFile, req.file.filename);
                return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
            }
            const oldImageName = oldProduct[0].image;

            // Bước B: Xác định ảnh mới (chưa xóa ảnh cũ trước khi DB cập nhật thành công)
            const finalImage = req.file
                ? req.file.filename
                : req.body.image !== undefined
                    ? req.body.image
                    : oldImageName;

            const sql = `
                UPDATE product SET
                    product_code = ?,
                    product_name = ?,
                    category_id = ?,
                    unit = ?,
                    purchase_price = ?,
                    selling_price = ?,
                    quantity = ?,
                    expiry_date = ?,
                    image = ?,
                    description = ?
                WHERE product_id = ?
            `;

            const [result] = await dbClient.query(sql, [
                product_code,
                product_name,
                category_id,
                unit,
                purchase_price,
                selling_price,
                quantity,
                expiry_date,
                finalImage,
                description,
                productId,
            ]);

            if (result.affectedRows === 0) {
                if (req.file) safeDeleteFile(deleteFile, req.file.filename);
                return res.status(404).json({ message: 'Không tìm thấy sản phẩm!' });
            }

            // Chỉ xóa ảnh cũ trên ổ đĩa sau khi UPDATE DB đã thành công (best-effort; không làm lỗi phản hồi và không xóa ảnh mới)
            if (req.file && oldImageName && !/^https?:\/\//i.test(String(oldImageName)) && oldImageName !== req.file.filename) {
                safeDeleteFile(deleteFile, oldImageName);
            }

            return res.status(200).json({ message: 'Cập nhật sản phẩm thành công!' });
        } catch (error) {
            if (req.file) safeDeleteFile(deleteFile, req.file.filename);
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ message: 'Mã sản phẩm đã tồn tại!' });
            }
            if (error.code === 'ER_NO_REFERENCED_ROW_2') {
                return res.status(400).json({ message: 'Danh mục sản phẩm không hợp lệ!' });
            }
            return res.status(500).json({ error: error.message });
        }
    },

    // 4. DELETE PRODUCT (Hard delete)
    delete: async (req, res) => {
        try {
            const productId = parsePositiveInt(req.params?.id);
            if (!productId) {
                return res.status(400).json({ message: 'Mã định danh sản phẩm không hợp lệ!' });
            }

            // Bước 1: Lấy tên file ảnh để chuẩn bị xóa ảnh khỏi ổ cứng
            const [productRows] = await dbClient.query('SELECT image FROM product WHERE product_id = ?', [productId]);
            if (productRows.length === 0) {
                return res.status(404).json({ message: 'Sản phẩm không tồn tại!' });
            }
            const imageName = productRows[0].image;

            // Bước 2: Xóa record khỏi database (Hard delete)
            const sql = `DELETE FROM product WHERE product_id = ?`;
            const [result] = await dbClient.query(sql, [productId]);

            if (result.affectedRows === 0) {
                return res.status(404).json({ message: 'Sản phẩm không tồn tại!' });
            }

            // Bước 3: Chỉ xóa ảnh khi database đã được xóa thành công và file không phải là URL ngoài
            if (imageName && !/^https?:\/\//i.test(String(imageName))) {
                safeDeleteFile(deleteFile, imageName);
            }

            return res.status(200).json({ message: 'Đã xóa sản phẩm thành công!' });
        } catch (error) {
            // Nếu có lỗi ràng buộc khoá ngoại, trả về lỗi báo cho FE
            if (error.code === 'ER_ROW_IS_REFERENCED_2') {
                return res.status(400).json({ message: 'Không thể xóa do sản phẩm đã phát sinh lịch sử xuất/nhập kho!' });
            }
            return res.status(500).json({ error: error.message });
        }
    },
});

const productController = createProductController();
productController.createProductController = createProductController;
productController.validateProductPayload = validateProductPayload;
productController.parsePositiveInt = parsePositiveInt;
productController.isValidIsoDate = isValidIsoDate;
productController.PRODUCT_LIST_SQL = PRODUCT_LIST_SQL;
productController.resolveUploadFilePath = resolveUploadFilePath;
productController.UPLOADS_DIR = UPLOADS_DIR;

module.exports = productController;
