const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// Prevent db.js from opening a real MySQL connection pool during unit tests.
const dbModulePath = require.resolve(path.join(__dirname, '../src/config/db.js'));
require.cache[dbModulePath] = {
  id: dbModulePath,
  filename: dbModulePath,
  loaded: true,
  exports: {
    query: async () => {
      throw new Error('Unexpected default DB call in unit test');
    },
    getConnection: async () => {
      throw new Error('Unexpected default DB call in unit test');
    },
  },
};

const {
  createProductController,
  validateProductPayload,
  isValidIsoDate,
  PRODUCT_LIST_SQL,
} = require('../src/controller/productController');

const createMockResponse = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

const createMockPool = ({ onQuery } = {}) => {
  const events = [];
  const queries = [];
  const connection = {
    beginTransaction: async () => {
      events.push('beginTransaction');
    },
    query: async (sql, params) => {
      const tag = /INSERT INTO history_import/i.test(sql)
        ? 'insert:history_import'
        : /INSERT INTO product/i.test(sql)
          ? 'insert:product'
          : 'query';
      events.push(tag);
      queries.push({ sql, params });
      if (onQuery) {
        return onQuery(sql, params, queries.length);
      }
      return [{ insertId: 42 }];
    },
    commit: async () => {
      events.push('commit');
    },
    rollback: async () => {
      events.push('rollback');
    },
    release: () => {
      events.push('release');
    },
  };

  return {
    events,
    queries,
    dbClient: {
      getConnection: async () => {
        events.push('getConnection');
        return connection;
      },
      query: async () => {
        throw new Error('Unexpected pool.query call during transactional create');
      },
    },
  };
};

test('isValidIsoDate rejects invalid calendar dates and accepts valid YYYY-MM-DD', () => {
  assert.equal(isValidIsoDate('2026-12-31'), true);
  assert.equal(isValidIsoDate('2028-02-29'), true); // leap year
  assert.equal(isValidIsoDate('2026-02-29'), false); // non-leap year
  assert.equal(isValidIsoDate('2026-02-30'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('12/31/2026'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);
});

test('validateProductPayload trims strings and normalizes optional fields', () => {
  const result = validateProductPayload({
    product_code: '  SP-101  ',
    product_name: '  Paracetamol 500mg  ',
    category_id: '3',
    unit: '  Hộp  ',
    purchase_price: '12500',
    selling_price: '18000',
    quantity: '25',
    expiry_date: '2027-06-15',
    description: '  Hàng mẫu kiểm thử  ',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.data, {
    product_code: 'SP-101',
    product_name: 'Paracetamol 500mg',
    category_id: 3,
    unit: 'Hộp',
    purchase_price: 12500,
    selling_price: 18000,
    quantity: 25,
    expiry_date: '2027-06-15',
    description: 'Hàng mẫu kiểm thử',
  });
});

test('validateProductPayload rejects negative stock, fractional stock, negative price, and blank codes', () => {
  const invalidCases = [
    { product_code: '   ', product_name: 'Thuốc A' },
    { product_code: 'SP01', product_name: '   ' },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: -1 },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: '2.5' },
    { product_code: 'SP01', product_name: 'Thuốc A', purchase_price: -100 },
    { product_code: 'SP01', product_name: 'Thuốc A', selling_price: 'NaN' },
    { product_code: 'SP01', product_name: 'Thuốc A', category_id: '0' },
    { product_code: 'SP01', product_name: 'Thuốc A', expiry_date: '2026-02-30' },
  ];

  for (const payload of invalidCases) {
    const result = validateProductPayload(payload);
    assert.equal(result.ok, false, `Expected invalid payload: ${JSON.stringify(payload)}`);
    assert.ok(result.errors.length > 0);
  }
});

test('validateProductPayload enforces MySQL schema lengths, signed INT bounds, and decimal(10,2) prices', () => {
  const validBoundary = validateProductPayload({
    product_code: 'C'.repeat(50),
    product_name: 'N'.repeat(200),
    category_id: '2147483647',
    unit: 'U'.repeat(50),
    purchase_price: '99999999.99',
    selling_price: 99999999.99,
    quantity: '2147483647',
  });
  assert.equal(validBoundary.ok, true);
  assert.equal(validBoundary.data.category_id, 2147483647);
  assert.equal(validBoundary.data.quantity, 2147483647);
  assert.equal(validBoundary.data.purchase_price, 99999999.99);
  assert.equal(validBoundary.data.selling_price, 99999999.99);

  const validDecimalForms = validateProductPayload({
    product_code: 'SP-DEC',
    product_name: 'Thuốc thập phân',
    purchase_price: '12500.5',
    selling_price: 18000.25,
    quantity: 0,
  });
  assert.equal(validDecimalForms.ok, true);
  assert.equal(validDecimalForms.data.purchase_price, 12500.5);
  assert.equal(validDecimalForms.data.selling_price, 18000.25);

  const invalidBoundaries = [
    { product_code: 'C'.repeat(51), product_name: 'Thuốc A' },
    { product_code: 'SP01', product_name: 'N'.repeat(201) },
    { product_code: 'SP01', product_name: 'Thuốc A', unit: 'U'.repeat(51) },
    { product_code: 'SP01', product_name: 'Thuốc A', category_id: '2147483648' },
    { product_code: 'SP01', product_name: 'Thuốc A', category_id: 2147483648 },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: '2147483648' },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: 2147483648 },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: '1e2' },
    { product_code: 'SP01', product_name: 'Thuốc A', quantity: '0x10' },
    { product_code: 'SP01', product_name: 'Thuốc A', purchase_price: '100000000' },
    { product_code: 'SP01', product_name: 'Thuốc A', selling_price: 100000000 },
    { product_code: 'SP01', product_name: 'Thuốc A', purchase_price: '12.345' },
    { product_code: 'SP01', product_name: 'Thuốc A', selling_price: 12.345 },
    { product_code: 'SP01', product_name: 'Thuốc A', purchase_price: '0x10' },
    { product_code: 'SP01', product_name: 'Thuốc A', selling_price: '1e5' },
    { product_code: 'SP01', product_name: 'Thuốc A', purchase_price: '1E2' },
    { product_code: 'SP01', product_name: 'Thuốc A', selling_price: '-0.01' },
  ];

  for (const payload of invalidBoundaries) {
    const result = validateProductPayload(payload);
    assert.equal(result.ok, false, `Expected invalid boundary payload: ${JSON.stringify(payload)}`);
    assert.ok(result.errors.length > 0);
  }
});

test('create rejects invalid and boundary payloads with 400 before DB and cleans up uploaded file', async () => {
  const pool = createMockPool();
  const deletedFiles = [];
  const controller = createProductController({
    dbClient: pool.dbClient,
    deleteFile: (name) => deletedFiles.push(name),
  });

  const invalidRequests = [
    {
      body: {
        product_code: 'SP-BAD',
        product_name: 'Mẫu tồn âm',
        quantity: '-5',
      },
      file: { filename: 'orphan-upload.png' },
    },
    {
      body: {
        product_code: 'C'.repeat(51),
        product_name: 'Quá độ dài mã',
        purchase_price: '1e5',
        quantity: '2147483648',
      },
      file: { filename: 'boundary-upload.png' },
    },
  ];

  for (const req of invalidRequests) {
    const res = createMockResponse();
    await controller.create(req, res);
    assert.equal(res.statusCode, 400);
  }

  assert.equal(pool.events.length, 0);
  assert.equal(pool.queries.length, 0);
  assert.deepEqual(deletedFiles, ['orphan-upload.png', 'boundary-upload.png']);
});

test('create executes beginTransaction, inserts, commit, release in order and skips history_import for zero stock', async () => {
  const poolWithStock = createMockPool();
  const controllerWithStock = createProductController({
    dbClient: poolWithStock.dbClient,
    deleteFile: () => {},
  });

  const reqWithStock = {
    body: {
      product_code: '  SP-042 ',
      product_name: ' Vitamin C 500mg ',
      category_id: '2',
      unit: 'Lọ',
      purchase_price: '20000.50',
      selling_price: 28000.25,
      quantity: '10',
      expiry_date: '2027-08-01',
    },
  };
  const res1 = createMockResponse();
  await controllerWithStock.create(reqWithStock, res1);

  assert.equal(res1.statusCode, 201);
  assert.equal(res1.body.product_id, 42);
  assert.deepEqual(poolWithStock.events, [
    'getConnection',
    'beginTransaction',
    'insert:product',
    'insert:history_import',
    'commit',
    'release',
  ]);
  assert.equal(poolWithStock.queries.length, 2);
  assert.equal(poolWithStock.queries[0].params[0], 'SP-042');
  assert.equal(poolWithStock.queries[0].params[4], 20000.5);
  assert.equal(poolWithStock.queries[0].params[5], 28000.25);
  assert.equal(poolWithStock.queries[0].params[6], 10);
  assert.match(poolWithStock.queries[1].sql, /INSERT INTO history_import/i);

  const poolZeroStock = createMockPool();
  const controllerZeroStock = createProductController({
    dbClient: poolZeroStock.dbClient,
    deleteFile: () => {},
  });

  const reqZeroStock = {
    body: {
      product_code: 'SP-043',
      product_name: 'Nước muối sinh lý',
      quantity: '0',
    },
  };
  const res2 = createMockResponse();
  await controllerZeroStock.create(reqZeroStock, res2);

  assert.equal(res2.statusCode, 201);
  assert.deepEqual(poolZeroStock.events, [
    'getConnection',
    'beginTransaction',
    'insert:product',
    'commit',
    'release',
  ]);
  assert.equal(poolZeroStock.queries.length, 1);
  assert.equal(poolZeroStock.queries[0].params[6], 0);
});

test('create rolls back and releases connection when history_import fails, cleaning only newly uploaded image', async () => {
  const deletedFiles = [];
  const poolWithUpload = createMockPool({
    onQuery: async (_sql, _params, callNumber) => {
      if (callNumber === 1) {
        return [{ insertId: 77 }];
      }
      throw new Error('history_import insert failed');
    },
  });
  const controllerWithUpload = createProductController({
    dbClient: poolWithUpload.dbClient,
    deleteFile: (name) => deletedFiles.push(name),
  });

  const resUpload = createMockResponse();
  await controllerWithUpload.create(
    {
      body: {
        product_code: 'SP-077',
        product_name: 'Thuốc lỗi lịch sử',
        quantity: '5',
      },
      file: { filename: 'newly-uploaded.png' },
    },
    resUpload
  );

  assert.equal(resUpload.statusCode, 500);
  assert.deepEqual(poolWithUpload.events, [
    'getConnection',
    'beginTransaction',
    'insert:product',
    'insert:history_import',
    'rollback',
    'release',
  ]);
  assert.deepEqual(deletedFiles, ['newly-uploaded.png']);

  const deletedNoUpload = [];
  const poolNoUpload = createMockPool({
    onQuery: async (_sql, _params, callNumber) => {
      if (callNumber === 1) {
        return [{ insertId: 78 }];
      }
      throw new Error('history_import insert failed');
    },
  });
  const controllerNoUpload = createProductController({
    dbClient: poolNoUpload.dbClient,
    deleteFile: (name) => deletedNoUpload.push(name),
  });

  const resNoUpload = createMockResponse();
  await controllerNoUpload.create(
    {
      body: {
        product_code: 'SP-078',
        product_name: 'Thuốc không upload ảnh',
        quantity: '5',
        image: 'https://cdn.example.com/existing.png',
      },
    },
    resNoUpload
  );

  assert.equal(resNoUpload.statusCode, 500);
  assert.deepEqual(poolNoUpload.events, [
    'getConnection',
    'beginTransaction',
    'insert:product',
    'insert:history_import',
    'rollback',
    'release',
  ]);
  assert.deepEqual(deletedNoUpload, []);
});

test('read uses deterministic ordering with product_id tie-breaker', async () => {
  let executedSql = '';
  const sampleRows = [
    { product_id: 10, product_code: 'SP-10', created_at: '2026-12-16 10:00:00' },
    { product_id: 9, product_code: 'SP-09', created_at: '2026-12-16 10:00:00' },
  ];
  const controller = createProductController({
    dbClient: {
      query: async (sql) => {
        executedSql = sql;
        return [sampleRows];
      },
    },
    deleteFile: () => {},
  });

  const res = createMockResponse();
  await controller.read({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, sampleRows);
  assert.equal(executedSql, PRODUCT_LIST_SQL);
  assert.match(executedSql, /ORDER BY p\.created_at DESC,\s*p\.product_id DESC/i);
});

test('update preserves old image when DB UPDATE fails (e.g. duplicate product_code)', async () => {
  const deletedFiles = [];
  let callIndex = 0;
  const controller = createProductController({
    dbClient: {
      query: async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return [[{ image: 'existing-photo.jpg' }]];
        }
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      },
    },
    deleteFile: (name) => deletedFiles.push(name),
  });

  const req = {
    params: { id: '7' },
    body: {
      product_code: 'SP-DUP',
      product_name: 'Sản phẩm trùng mã',
      quantity: '5',
    },
    file: { filename: 'new-photo.jpg' },
  };
  const res = createMockResponse();

  await controller.update(req, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(deletedFiles, ['new-photo.jpg']);
});

test('update deletes old local image only after DB UPDATE succeeds and handles 404 cleanup', async () => {
  const deletedFiles = [];
  let callIndex = 0;
  const controllerSuccess = createProductController({
    dbClient: {
      query: async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return [[{ image: 'old-local.jpg' }]];
        }
        return [{ affectedRows: 1 }];
      },
    },
    deleteFile: (name) => deletedFiles.push(name),
  });

  const resOk = createMockResponse();
  await controllerSuccess.update(
    {
      params: { id: '12' },
      body: { product_code: 'SP-12', product_name: 'Thuốc B', quantity: '8' },
      file: { filename: 'fresh-local.jpg' },
    },
    resOk
  );

  assert.equal(resOk.statusCode, 200);
  assert.deepEqual(deletedFiles, ['old-local.jpg']);

  // Missing product (404) should remove the newly uploaded file
  const deletedOn404 = [];
  const controller404 = createProductController({
    dbClient: {
      query: async () => [[]],
    },
    deleteFile: (name) => deletedOn404.push(name),
  });

  const res404 = createMockResponse();
  await controller404.update(
    {
      params: { id: '999' },
      body: { product_code: 'SP-999', product_name: 'Không tồn tại', quantity: '1' },
      file: { filename: 'should-clean.jpg' },
    },
    res404
  );

  assert.equal(res404.statusCode, 404);
  assert.deepEqual(deletedOn404, ['should-clean.jpg']);
});

test('update keeps 200 success and never deletes accepted new image if deleting old image throws', async () => {
  const deleteAttempts = [];
  let callIndex = 0;
  const controller = createProductController({
    dbClient: {
      query: async () => {
        callIndex += 1;
        if (callIndex === 1) {
          return [[{ image: 'old-locked.jpg' }]];
        }
        return [{ affectedRows: 1 }];
      },
    },
    deleteFile: (name) => {
      deleteAttempts.push(name);
      if (name === 'old-locked.jpg') {
        throw new Error('EACCES: unable to unlink old image');
      }
    },
  });

  const res = createMockResponse();
  await controller.update(
    {
      params: { id: '12' },
      body: { product_code: 'SP-12', product_name: 'Thuốc B', quantity: '8' },
      file: { filename: 'accepted-new.jpg' },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.deepEqual(deleteAttempts, ['old-locked.jpg']);
});

test('update and delete reject invalid non-positive or out-of-range product id params with 400', async () => {
  const queries = [];
  const deletedFiles = [];
  const controller = createProductController({
    dbClient: {
      query: async (sql) => {
        queries.push(sql);
        return [[]];
      },
    },
    deleteFile: (name) => deletedFiles.push(name),
  });

  const resUpdate = createMockResponse();
  await controller.update(
    {
      params: { id: 'abc' },
      body: { product_code: 'SP-1', product_name: 'A', quantity: '1' },
      file: { filename: 'tmp.jpg' },
    },
    resUpdate
  );
  assert.equal(resUpdate.statusCode, 400);
  assert.deepEqual(deletedFiles, ['tmp.jpg']);

  const resUpdateOverflow = createMockResponse();
  await controller.update(
    {
      params: { id: '2147483648' },
      body: { product_code: 'SP-1', product_name: 'A', quantity: '1' },
      file: { filename: 'overflow-id.jpg' },
    },
    resUpdateOverflow
  );
  assert.equal(resUpdateOverflow.statusCode, 400);
  assert.deepEqual(deletedFiles, ['tmp.jpg', 'overflow-id.jpg']);

  const resDelete = createMockResponse();
  await controller.delete({ params: { id: '-3' } }, resDelete);
  assert.equal(resDelete.statusCode, 400);

  const resDeleteOverflow = createMockResponse();
  await controller.delete({ params: { id: '2147483648' } }, resDeleteOverflow);
  assert.equal(resDeleteOverflow.statusCode, 400);
  assert.equal(queries.length, 0);
});

test('photo cleanup uses the upload directory served by Express', () => {
  const { UPLOADS_DIR } = require('../src/controller/productController');
  assert.equal(UPLOADS_DIR, path.resolve(__dirname, '../uploads'));
});
