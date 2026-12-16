const authRouter = require('./auth');
const productRouter = require('./product');
const history_importRouter = require('./history_import');
const product_categoryRouter = require('./product_category');
const dashboardRouter = require('./dashboard');
const adminRouter = require('./admin');
const authMiddleware = require('../middleware/authMiddleware');

const requireInventoryAccess = [
    authMiddleware.verifyLogin,
    authMiddleware.verifyAnyRole(['manager', 'staff']),
];

function route(app) {
    app.use('/api/auth', authRouter);
    app.use('/api/product', ...requireInventoryAccess, productRouter);
    app.use('/api/product_category', ...requireInventoryAccess, product_categoryRouter);
    app.use('/api/history_import', ...requireInventoryAccess, history_importRouter);
    app.use('/api/dashboard', ...requireInventoryAccess, dashboardRouter);
    app.use('/api/admin', adminRouter);
}

module.exports = route;