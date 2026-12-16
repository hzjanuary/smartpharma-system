import React, { useCallback, useEffect, useState } from 'react';
import { BACKEND_URL, requestJson } from '../utils/api';

const resolveProductImage = (image) => {
  if (!image) return '/placeholder.svg';
  if (String(image).startsWith('http')) return image;
  return `${BACKEND_URL}/uploads/${image}`;
};

const formatPrice = (price) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(price || 0));

const ProductTable = ({ onEdit, onDelete }) => {
  const [products, setProducts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await requestJson(`${BACKEND_URL}/api/product`);
      setProducts(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Không thể kết nối với máy chủ.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  if (isLoading) {
    return (
      <div className="state-panel state-loading" role="status" aria-live="polite">
        <p className="state-title">Đang tải danh mục hàng hóa...</p>
        <p className="state-desc">Vui lòng chờ hệ thống đồng bộ dữ liệu tồn kho.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-panel state-error" role="alert">
        <p className="state-title">Không thể tải danh sách sản phẩm</p>
        <p className="state-desc">{error}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={fetchProducts}>
          Thử tải lại
        </button>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Ảnh</th>
            <th>Mã SP</th>
            <th>Tên sản phẩm</th>
            <th>Mô tả</th>
            <th className="num">Giá bán</th>
            <th className="num">Tồn kho</th>
            <th>Hạn dùng</th>
            {onEdit || onDelete ? <th>Thao tác</th> : null}
          </tr>
        </thead>
        <tbody>
          {products.length > 0 ? (
            products.map((product) => {
              const qty = Number(product.quantity ?? 0);
              const stockTone = qty === 0 ? 'badge-danger' : qty <= 10 ? 'badge-warning' : 'badge-success';

              return (
                <tr key={product.product_id}>
                  <td>
                    <img
                      className="product-thumb"
                      src={resolveProductImage(product.image)}
                      alt=""
                      onError={(event) => {
                        const image = event.currentTarget;
                        if (!image.src.endsWith('/placeholder.svg')) image.src = '/placeholder.svg';
                      }}
                    />
                  </td>
                  <td className="mono">{product.product_code || product.product_id}</td>
                  <td className="cell-strong">{product.product_name}</td>
                  <td className="cell-truncate" title={product.description || ''}>
                    {product.description || '—'}
                  </td>
                  <td className="num mono">{formatPrice(product.selling_price)}</td>
                  <td className="num">
                    <span className={`badge ${stockTone}`}>
                      {qty.toLocaleString('vi-VN')}
                    </span>
                  </td>
                  <td className="mono">
                    {product.expiry_date ? new Date(product.expiry_date).toLocaleDateString('vi-VN') : '—'}
                  </td>
                  {onEdit || onDelete ? (
                    <td>
                      <div className="btn-row">
                        {onEdit ? (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(product)}>
                            Sửa
                          </button>
                        ) : null}
                        {onDelete ? (
                          <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => onDelete(product)}>
                            Xóa
                          </button>
                        ) : null}
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={onEdit || onDelete ? 8 : 7} className="table-empty-cell">
                Chưa có sản phẩm nào trong kho dữ liệu.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default ProductTable;
