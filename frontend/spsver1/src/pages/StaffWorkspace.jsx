import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isEligibleForFefo, normalizeImportDate } from '../utils/inventory';
import SalesChart from '../components/SalesChart';
import Sidebar from '../components/Sidebar';
import { AI_URL, BACKEND_URL, requestJson } from '../utils/api';
import { clearSessionUser, getSessionUser } from '../utils/session';
import './RoleWorkspace.css';

const DEMO = import.meta.env.MODE === 'demo';

const LOW_STOCK_THRESHOLD = 10;

const defaultSummary = {
  stats: {
    expiring_products: 0,
    new_orders: 0,
    monthly_import: 0,
  },
  chart: {
    labels: [],
    values: [],
    label: 'Số lượng nhập kho theo ngày',
  },
  expiry_alerts: [],
};

const RISK_PRIORITY = {
  EXPIRED: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

const RISK_LABELS = {
  EXPIRED: 'Đã hết hạn',
  HIGH: 'Khẩn cấp (≤ 30 ngày)',
  MEDIUM: 'Theo dõi (31–90 ngày)',
  LOW: 'Ổn định (> 90 ngày)',
};

const getRiskBadgeClass = (riskLevel) => {
  if (riskLevel === 'EXPIRED' || riskLevel === 'HIGH') return 'badge-danger';
  if (riskLevel === 'MEDIUM') return 'badge-warning';
  return 'badge-success';
};

const toDisplayImage = (image) => {
  if (!image) return '/placeholder.svg';
  if (String(image).startsWith('http')) return image;
  return `${BACKEND_URL}/uploads/${image}`;
};

const normalizeExpiry = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('vi-VN');
};

const downloadFile = (content, fileName, type) => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

const csvLine = (values) => values.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',');

const normalizeHeader = (header) =>
  String(header || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');

const parseSpreadsheetFile = async (file) => {
  if (DEMO) throw new Error('Bản demo chỉ cho phép đọc dữ liệu mẫu.');
  const [XLSX, data] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
  const workbook = XLSX.read(data, { type: 'array', raw: true });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
};

const sortFefoDeterministically = (items) =>
  [...items]
    .sort((a, b) => {
      const rankA = RISK_PRIORITY[a.risk_level] ?? 99;
      const rankB = RISK_PRIORITY[b.risk_level] ?? 99;
      if (rankA !== rankB) return rankA - rankB;

      const daysA = Number.isFinite(Number(a.days_to_expiry)) ? Number(a.days_to_expiry) : Number.MAX_SAFE_INTEGER;
      const daysB = Number.isFinite(Number(b.days_to_expiry)) ? Number(b.days_to_expiry) : Number.MAX_SAFE_INTEGER;
      if (daysA !== daysB) return daysA - daysB;

      const expA = String(a.expiry_date || '9999-12-31');
      const expB = String(b.expiry_date || '9999-12-31');
      if (expA !== expB) return expA.localeCompare(expB);

      const nameCmp = String(a.product_name || '').localeCompare(String(b.product_name || ''), 'vi');
      if (nameCmp !== 0) return nameCmp;

      return Number(a.product_id || a.lot_id || 0) - Number(b.product_id || b.lot_id || 0);
    })
    .map((item, idx) => ({
      ...item,
      deterministic_rank: idx + 1,
    }));

const emptyProductForm = {
  product_code: '',
  product_name: '',
  category_id: '',
  unit: '',
  purchase_price: '',
  selling_price: '',
  quantity: '',
  expiry_date: '',
  image: '',
  description: '',
};

const StaffWorkspace = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('dashboard');

  const [summary, setSummary] = useState(defaultSummary);
  const [fefoData, setFefoData] = useState([]);
  const [fefoStatus, setFefoStatus] = useState({ available: true, error: '' });

  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [importHistory, setImportHistory] = useState([]);
  const [productImportFile, setProductImportFile] = useState(null);
  const [stockOutImportFile, setStockOutImportFile] = useState(null);

  // Filters
  const [productSearch, setProductSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [fefoRiskFilter, setFefoRiskFilter] = useState('ALL');
  const [reportSearch, setReportSearch] = useState('');

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [formData, setFormData] = useState(emptyProductForm);

  const [stockOutTarget, setStockOutTarget] = useState(null);
  const [stockOutQty, setStockOutQty] = useState('1');
  const [stockOutError, setStockOutError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);

  // Global status & loading/error states
  const [status, setStatus] = useState({ text: '', isError: false });
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isWorking, setIsWorking] = useState(false);

  const user = DEMO ? null : getSessionUser();

  const categoriesMap = useMemo(() => {
    const map = {};
    categories.forEach((item) => {
      map[item.category_id] = item;
    });
    return map;
  }, [categories]);

  const productsById = useMemo(() => {
    const map = {};
    products.forEach((item) => {
      map[item.product_id] = item;
    });
    return map;
  }, [products]);

  const deterministicFefo = useMemo(() => sortFefoDeterministically(fefoData.filter(isEligibleForFefo)), [fefoData]);

  const filteredFefo = useMemo(() => {
    if (fefoRiskFilter === 'ALL') return deterministicFefo;
    return deterministicFefo.filter((item) => (item.risk_level || 'LOW') === fefoRiskFilter);
  }, [deterministicFefo, fefoRiskFilter]);

  const urgentFefoCount = useMemo(
    () => deterministicFefo.filter((item) => item.risk_level === 'HIGH').length,
    [deterministicFefo]
  );

  const stockOutReportRows = useMemo(() => {
    const importedByProductId = {};

    importHistory.forEach((row) => {
      const pid = Number(row.product_id || 0);
      if (!pid) return;
      importedByProductId[pid] = (importedByProductId[pid] || 0) + Number(row.quantity || 0);
    });

    return products
      .map((item) => {
        const importedQty = importedByProductId[item.product_id] || 0;
        const currentQty = Number(item.quantity || 0);
        const exportedQty = Math.max(importedQty - currentQty, 0);

        return {
          product_id: item.product_id,
          product_code: item.product_code || '',
          product_name: item.product_name || '',
          unit: item.unit || '',
          importedQty,
          currentQty,
          exportedQty,
        };
      })
      .filter((row) => row.importedQty > 0 || row.exportedQty > 0)
      .sort((a, b) => b.exportedQty - a.exportedQty || a.product_code.localeCompare(b.product_code));
  }, [importHistory, products]);

  const filteredStockOutRows = useMemo(() => {
    const q = reportSearch.trim().toLowerCase();
    if (!q) return stockOutReportRows;
    return stockOutReportRows.filter(
      (row) =>
        row.product_code.toLowerCase().includes(q) ||
        row.product_name.toLowerCase().includes(q)
    );
  }, [reportSearch, stockOutReportRows]);

  const totalEstimatedExported = useMemo(
    () => stockOutReportRows.reduce((sum, row) => sum + Number(row.exportedQty || 0), 0),
    [stockOutReportRows]
  );

  const lowStockRows = useMemo(
    () =>
      products
        .map((item) => ({
          product_id: item.product_id,
          product_code: item.product_code || '—',
          product_name: item.product_name || '—',
          unit: item.unit || '—',
          quantity: Number(item.quantity || 0),
        }))
        .filter((item) => item.quantity <= LOW_STOCK_THRESHOLD)
        .sort((a, b) => a.quantity - b.quantity || a.product_code.localeCompare(b.product_code)),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((item) => {
      if (categoryFilter && String(item.category_id) !== String(categoryFilter)) {
        return false;
      }
      const qty = Number(item.quantity || 0);
      if (stockFilter === 'out' && qty !== 0) return false;
      if (stockFilter === 'low' && (qty === 0 || qty > LOW_STOCK_THRESHOLD)) return false;
      if (stockFilter === 'healthy' && qty <= LOW_STOCK_THRESHOLD) return false;

      if (!q) return true;
      const code = String(item.product_code || '').toLowerCase();
      const name = String(item.product_name || '').toLowerCase();
      return code.includes(q) || name.includes(q);
    });
  }, [categoryFilter, productSearch, products, stockFilter]);

  const setMessage = (text, isError = false) => {
    setStatus({ text, isError });
  };

  useEffect(() => {
    if (!status.text) return undefined;
    const timer = setTimeout(() => setStatus({ text: '', isError: false }), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  // Escape key closes open dialogs
  useEffect(() => {
    if (!showModal && !stockOutTarget && !deleteTarget) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowModal(false);
        setStockOutTarget(null);
        setDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteTarget, showModal, stockOutTarget]);

  const loadSummary = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/dashboard/summary`);
    setSummary({ ...defaultSummary, ...payload });
  }, []);

  const loadFefo = useCallback(async () => {
    try {
      const payload = await requestJson(`${AI_URL}/api/v1/inventory-recommendation/from-db`, {
        credentials: 'omit',
      });
      setFefoData(Array.isArray(payload.recommendations) ? payload.recommendations : []);
      setFefoStatus({ available: true, error: '' });
    } catch (error) {
      setFefoData([]);
      setFefoStatus({
        available: false,
        error: error.message || 'Không kết nối được dịch vụ gợi ý FEFO.',
      });
    }
  }, []);

  const loadProducts = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/product`);
    const rows = Array.isArray(payload) ? payload : [];
    setProducts(
      rows.map((item) => ({
        ...item,
        expiry_date: normalizeExpiry(item.expiry_date),
        displayImage: toDisplayImage(item.image),
      }))
    );
  }, []);

  const loadCategories = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/product_category`);
    setCategories(Array.isArray(payload) ? payload : []);
  }, []);

  const loadImportHistory = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/history_import`);
    setImportHistory(Array.isArray(payload) ? payload : []);
  }, []);

  const loadAll = useCallback(async () => {
    setIsWorking(true);
    setLoadError('');
    const results = await Promise.allSettled([
      loadSummary(),
      loadFefo(),
      loadProducts(),
      loadCategories(),
      loadImportHistory(),
    ]);

    const coreFailures = results
      .filter((item, idx) => idx !== 1 && item.status === 'rejected')
      .map((item) => item.reason?.message || 'Lỗi tải dữ liệu');

    if (coreFailures.length > 0) {
      setLoadError(`Một số dữ liệu kho chưa thể tải: ${coreFailures[0]}`);
    }

    setIsWorking(false);
    setIsInitialLoading(false);
  }, [loadCategories, loadFefo, loadImportHistory, loadProducts, loadSummary]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogout = async () => {
    try {
      await fetch(`${BACKEND_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      clearSessionUser();
      navigate('/login');
    }
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (typeof imagePreview === 'string' && imagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreview);
    }
    setFormData((prev) => ({ ...prev, image: file }));
    setImagePreview(URL.createObjectURL(file));
  };

  const closeProductModal = () => {
    if (typeof imagePreview === 'string' && imagePreview.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreview);
    }
    setShowModal(false);
  };

  const openModal = (product = null) => {
    if (product) {
      setEditingId(product.product_id);
      setFormData({
        product_code: product.product_code ?? '',
        product_name: product.product_name ?? '',
        category_id: product.category_id ?? '',
        unit: product.unit ?? '',
        purchase_price: product.purchase_price ?? 0,
        selling_price: product.selling_price ?? 0,
        quantity: product.quantity ?? 0,
        expiry_date: product.expiry_date ?? '',
        image: product.image ?? '',
        description: product.description ?? '',
      });
      setImagePreview(product.displayImage || null);
    } else {
      setEditingId(null);
      setFormData(emptyProductForm);
      setImagePreview(null);
    }
    setShowModal(true);
  };

  const saveProduct = async (event) => {
    event.preventDefault();

    const payload = new FormData();
    Object.keys(formData).forEach((key) => {
      payload.append(key, formData[key] ?? '');
    });

    const url = editingId ? `${BACKEND_URL}/api/product/${editingId}` : `${BACKEND_URL}/api/product`;
    const method = editingId ? 'PUT' : 'POST';

    try {
      setIsWorking(true);
      const response = await fetch(url, {
        method,
        credentials: 'include',
        body: payload,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || `HTTP ${response.status}`);
      }

      closeProductModal();
      setMessage(editingId ? 'Cập nhật hàng hóa thành công.' : 'Thêm hàng hóa mới thành công.');
      await Promise.allSettled([loadProducts(), loadSummary(), loadFefo(), loadImportHistory()]);
    } catch (error) {
      setMessage(`Không thể lưu hàng hóa: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deleteTarget) return;

    try {
      setIsWorking(true);
      await requestJson(`${BACKEND_URL}/api/product/${deleteTarget.product_id}`, {
        method: 'DELETE',
      });
      setMessage(`Đã xóa sản phẩm "${deleteTarget.product_name}".`);
      setDeleteTarget(null);
      await Promise.allSettled([loadProducts(), loadSummary(), loadFefo()]);
    } catch (error) {
      setMessage(`Không thể xóa hàng hóa: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const buildProductUpdatePayload = (product, nextQty) => {
    const payload = new FormData();
    payload.append('product_code', product.product_code || '');
    payload.append('product_name', product.product_name || '');
    payload.append('category_id', product.category_id || '');
    payload.append('unit', product.unit || '');
    payload.append('purchase_price', product.purchase_price ?? 0);
    payload.append('selling_price', product.selling_price ?? 0);
    payload.append('quantity', String(nextQty));
    payload.append('expiry_date', product.expiry_date || '');
    payload.append('description', product.description || '');
    payload.append('image', product.image || '');
    return payload;
  };

  const openStockOutModal = (product) => {
    setStockOutTarget(product);
    setStockOutQty('1');
    setStockOutError('');
  };

  const handleConfirmStockOut = async (event) => {
    event.preventDefault();
    if (!stockOutTarget) return;

    const currentQty = Number(stockOutTarget.quantity || 0);
    const exportQty = Number(stockOutQty);

    if (!Number.isInteger(exportQty) || exportQty <= 0) {
      setStockOutError('Số lượng xuất kho phải là số nguyên dương.');
      return;
    }

    if (exportQty > currentQty) {
      setStockOutError(`Không thể xuất vượt quá tồn kho hiện tại (${currentQty}).`);
      return;
    }

    const payload = buildProductUpdatePayload(stockOutTarget, Math.max(currentQty - exportQty, 0));

    try {
      setIsWorking(true);
      const response = await fetch(`${BACKEND_URL}/api/product/${stockOutTarget.product_id}`, {
        method: 'PUT',
        credentials: 'include',
        body: payload,
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.message || `HTTP ${response.status}`);
      }

      setMessage(
        `Đã xác nhận xuất kho thủ công: -${exportQty} ${stockOutTarget.unit || ''} (${stockOutTarget.product_name}).`
      );
      setStockOutTarget(null);
      await Promise.allSettled([loadProducts(), loadSummary(), loadFefo()]);
    } catch (error) {
      setStockOutError(`Không thể xuất kho: ${error.message}`);
    } finally {
      setIsWorking(false);
    }
  };

  const handleExportStockOutReport = () => {
    if (stockOutReportRows.length === 0) {
      setMessage('Chưa có dữ liệu để xuất báo cáo xuất kho.', true);
      return;
    }

    const rows = [
      csvLine(['Mã sản phẩm', 'Tên sản phẩm', 'Đơn vị', 'Tổng nhập', 'Tồn hiện tại', 'Ước tính đã xuất']),
      ...stockOutReportRows.map((row) =>
        csvLine([row.product_code, row.product_name, row.unit, row.importedQty, row.currentQty, row.exportedQty])
      ),
    ];

    const fileName = `bao-cao-xuat-kho-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadFile(rows.join('\n'), fileName, 'text/csv;charset=utf-8;');
    setMessage('Đã tải xuống báo cáo xuất kho ước tính (CSV).');
  };

  const resolveCategoryIdFromCsv = (row, headerMap) => {
    const categoryIdRaw =
      row[headerMap.category_id] ??
      row[headerMap.danh_muc_id] ??
      row[headerMap.category] ??
      '';

    const numericCategoryId = Number(String(categoryIdRaw || '').trim());
    if (Number.isInteger(numericCategoryId) && numericCategoryId > 0) {
      return numericCategoryId;
    }

    const categoryNameRaw = row[headerMap.category_name] ?? row[headerMap.danh_muc] ?? '';
    const categoryName = String(categoryNameRaw || '').trim().toLowerCase();
    if (!categoryName) return '';

    const found = categories.find((item) => String(item.category_name || '').trim().toLowerCase() === categoryName);
    return found ? found.category_id : '';
  };

  const handleImportProductsFromFile = async () => {
    if (!productImportFile) {
      setMessage('Vui lòng chọn file Excel/CSV trước khi import sản phẩm.', true);
      return;
    }

    try {
      setIsWorking(true);

      const rawRows = await parseSpreadsheetFile(productImportFile);
      if (!rawRows.length) {
        throw new Error('File import không có dữ liệu sản phẩm.');
      }

      const rows = rawRows.map((row) => {
        const normalized = {};
        Object.entries(row).forEach(([key, value]) => {
          normalized[normalizeHeader(key)] = value;
        });
        return normalized;
      });

      const headerMap = Object.keys(rows[0] || {}).reduce((acc, key) => ({ ...acc, [key]: key }), {});

      if (headerMap.product_code === undefined || headerMap.product_name === undefined) {
        throw new Error('CSV/Excel cần tối thiểu cột product_code và product_name.');
      }

      let success = 0;
      let failed = 0;
      const failures = [];

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const get = (key) => row[headerMap[key]] ?? '';

        const productCode = String(get('product_code')).trim();
        const productName = String(get('product_name')).trim();

        if (!productCode || !productName) {
          failed += 1;
          failures.push(`Dòng ${i + 2}: thiếu product_code hoặc product_name`);
          continue;
        }

        const categoryId = resolveCategoryIdFromCsv(row, headerMap);
        if (!categoryId) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${productCode}): category_id/category_name không hợp lệ`);
          continue;
        }

        const form = new FormData();
        form.append('product_code', productCode);
        form.append('product_name', productName);
        form.append('category_id', String(categoryId));
        form.append('unit', String(get('unit') || get('don_vi') || ''));
        form.append('purchase_price', String(get('purchase_price') || get('gia_nhap') || 0));
        form.append('selling_price', String(get('selling_price') || get('gia_ban') || 0));
        form.append('quantity', String(get('quantity') || get('so_luong') || 0));
        const expiryDate = normalizeImportDate(get('expiry_date') || get('han_dung') || '');
        if (expiryDate === null) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${productCode}): hạn dùng không hợp lệ`);
          continue;
        }
        form.append('expiry_date', expiryDate);
        form.append('description', String(get('description') || get('mo_ta') || ''));
        form.append('image', String(get('image') || get('hinh_anh') || ''));

        try {
          const response = await fetch(`${BACKEND_URL}/api/product`, {
            method: 'POST',
            credentials: 'include',
            body: form,
          });

          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            const detail = payload.error && payload.error !== payload.message ? ` (${payload.error})` : '';
            throw new Error(`${payload.message || payload.error || `HTTP ${response.status}`}${detail}`);
          }

          success += 1;
        } catch (error) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${productCode}): ${error.message}`);
        }
      }

      await Promise.allSettled([loadProducts(), loadImportHistory(), loadSummary(), loadFefo()]);

      if (failed > 0) {
        setMessage(`Import sản phẩm hoàn tất: thành công ${success}, lỗi ${failed}. ${failures.slice(0, 2).join(' | ')}`, true);
      } else {
        setMessage(`Import sản phẩm thành công ${success} dòng.`);
      }
    } catch (error) {
      setMessage(`Import sản phẩm thất bại: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const handleBulkStockOutFromFile = async () => {
    if (!stockOutImportFile) {
      setMessage('Vui lòng chọn file Excel/CSV trước khi xuất kho hàng loạt.', true);
      return;
    }

    try {
      setIsWorking(true);

      const rawRows = await parseSpreadsheetFile(stockOutImportFile);
      if (!rawRows.length) {
        throw new Error('File xuất kho không có dữ liệu.');
      }

      const rows = rawRows.map((row) => {
        const normalized = {};
        Object.entries(row).forEach(([key, value]) => {
          normalized[normalizeHeader(key)] = value;
        });
        return normalized;
      });

      const productByCode = {};
      products.forEach((item) => {
        productByCode[String(item.product_code || '').trim().toLowerCase()] = item;
      });

      const qtyByProductId = Object.fromEntries(products.map((item) => [item.product_id, Number(item.quantity || 0)]));

      let success = 0;
      let failed = 0;
      const failures = [];

      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const code = String(row.product_code || row.ma_san_pham || row.sku || '').trim();
        const qtyRaw = row.export_quantity || row.so_luong_xuat || row.quantity || row.so_luong || '';
        const exportQty = Number(qtyRaw);

        if (!code) {
          failed += 1;
          failures.push(`Dòng ${i + 2}: thiếu product_code`);
          continue;
        }

        if (!Number.isInteger(exportQty) || exportQty <= 0) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${code}): số lượng xuất không hợp lệ`);
          continue;
        }

        const product = productByCode[code.toLowerCase()];
        if (!product) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${code}): không tìm thấy sản phẩm`);
          continue;
        }

        const currentQty = qtyByProductId[product.product_id] ?? Number(product.quantity || 0);
        if (exportQty > currentQty) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${code}): vượt quá tồn hiện tại (${currentQty})`);
          continue;
        }

        try {
          const payload = buildProductUpdatePayload(product, Math.max(currentQty - exportQty, 0));
          const response = await fetch(`${BACKEND_URL}/api/product/${product.product_id}`, {
            method: 'PUT',
            credentials: 'include',
            body: payload,
          });
          const result = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(result.message || `HTTP ${response.status}`);
          }

          qtyByProductId[product.product_id] = Math.max(currentQty - exportQty, 0);
          success += 1;
        } catch (error) {
          failed += 1;
          failures.push(`Dòng ${i + 2} (${code}): ${error.message}`);
        }
      }

      await Promise.allSettled([loadProducts(), loadSummary(), loadFefo(), loadImportHistory()]);

      if (failed > 0) {
        setMessage(`Xuất kho hàng loạt hoàn tất: thành công ${success}, lỗi ${failed}. ${failures.slice(0, 2).join(' | ')}`, true);
      } else {
        setMessage(`Xuất kho hàng loạt thành công ${success} dòng.`);
      }
    } catch (error) {
      setMessage(`Xuất kho hàng loạt thất bại: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const menuItems = [
    {
      key: 'dashboard',
      label: 'Tổng quan kho',
      active: activeTab === 'dashboard',
      onClick: () => setActiveTab('dashboard'),
    },
    {
      key: 'fefo',
      label: 'Hạn dùng & FEFO',
      active: activeTab === 'fefo',
      badge: urgentFefoCount > 0 ? urgentFefoCount : null,
      badgeTone: 'danger',
      onClick: () => setActiveTab('fefo'),
    },
    {
      key: 'products',
      label: 'Quản lý hàng hóa',
      active: activeTab === 'products',
      badge: products.length,
      onClick: () => setActiveTab('products'),
    },
    {
      key: 'stockout-report',
      label: 'Báo cáo xuất kho',
      active: activeTab === 'stockout-report',
      onClick: () => setActiveTab('stockout-report'),
    },
  ];

  const pageMeta = {
    dashboard: {
      eyebrow: 'Vận hành kho dược · Staff',
      title: 'Tổng quan tồn kho & cảnh báo ưu tiên',
      desc: 'Theo dõi lô cận hạn, cảnh báo tồn thấp và biến động nhập kho trong 7 ngày gần nhất.',
    },
    fefo: {
      eyebrow: 'Phân loại hạn dùng · FEFO xác định',
      title: 'Gợi ý ưu tiên xuất hàng theo FEFO',
      desc: 'Danh sách sắp xếp xác định theo mức rủi ro và số ngày còn lại. Gợi ý chỉ mang tính tham khảo — nhân viên chủ động xác nhận xuất kho.',
    },
    products: {
      eyebrow: 'Danh mục tồn kho · Staff',
      title: 'Quản lý hàng hóa & nhập xuất kho',
      desc: DEMO ? 'Xem danh mục mẫu và thử tìm kiếm, lọc theo nhóm hàng hoặc tình trạng tồn kho.' : 'Thêm, sửa, xóa sản phẩm, xuất kho thủ công hoặc xử lý nhập/xuất hàng loạt từ Excel/CSV.',
    },
    'stockout-report': {
      eyebrow: 'Đối soát tồn kho · Ước tính',
      title: 'Báo cáo xuất kho ước tính',
      desc: 'Tính từ tổng số lượng ghi nhận trong lịch sử nhập kho trừ tồn hiện tại; không thay thế báo cáo doanh thu bán lẻ POS.',
    },
  }[activeTab];

  return (
    <div className="ops-shell">
      <a href="#staff-main" className="skip-link">
        Chuyển đến nội dung chính
      </a>

      <Sidebar
        title="SmartPharma"
        roleLabel={DEMO ? 'Khách demo' : 'Staff Kho'}
        roleTone="staff"
        subtitle={DEMO ? 'SmartPharma System' : user ? `Tài khoản: ${user.username}` : 'Nhân viên kho'}
        menuItems={menuItems}
        onLogout={DEMO ? undefined : handleLogout}
      />

      <main className="ops-main" id="staff-main">
        {DEMO && <aside className="demo-notice" aria-label="Giới hạn bản demo">
          <strong>Bản demo · Dữ liệu giả lập</strong>
          <span>Không cần đăng nhập. Chỉ xem dữ liệu mẫu; không kết nối nhà thuốc, hệ thống bán hàng hay cơ sở dữ liệu thật.</span>
        </aside>}
        <header className="page-header">
          <div>
            <p className="page-header-eyebrow">{pageMeta.eyebrow}</p>
            <h1>{pageMeta.title}</h1>
            <p className="page-header-desc">{pageMeta.desc}</p>
          </div>

          <div className="btn-row">
            <button type="button" className="btn btn-secondary" onClick={loadAll} disabled={isWorking}>
              {isWorking ? 'Đang đồng bộ...' : 'Làm mới dữ liệu'}
            </button>
            {!DEMO && activeTab === 'products' ? (
              <button type="button" className="btn btn-primary" onClick={() => openModal()}>
                + Thêm hàng hóa
              </button>
            ) : null}
            {activeTab === 'stockout-report' ? (
              <button type="button" className="btn btn-primary" onClick={handleExportStockOutReport}>
                Xuất báo cáo CSV
              </button>
            ) : null}
          </div>
        </header>

        {loadError ? (
          <div className="state-panel state-error" role="alert">
            <p className="state-title">Có lỗi khi đồng bộ dữ liệu vận hành</p>
            <p className="state-desc">{loadError}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll} disabled={isWorking}>
              Thử đồng bộ lại
            </button>
          </div>
        ) : null}

        {isInitialLoading ? (
          <div className="state-panel state-loading" role="status" aria-live="polite">
            <p className="state-title">Đang tải dữ liệu kho dược phẩm...</p>
            <p className="state-desc">Đang tổng hợp chỉ số tồn kho, lịch sử nhập và danh sách gợi ý FEFO.</p>
          </div>
        ) : null}

        {!isInitialLoading && activeTab === 'dashboard' && (
          <>
            {summary.stats.expiring_products > 0 || lowStockRows.length > 0 ? (
              <section
                className={`alert-strip ${summary.stats.expiring_products > 0 ? 'tone-danger' : 'tone-warning'}`}
                aria-label="Cảnh báo ưu tiên trong ca"
              >
                <div className="alert-strip-content">
                  <p className="alert-strip-title">Cảnh báo cần kiểm tra trong ca trực</p>
                  <p className="alert-strip-text">
                    Hiện có <strong>{summary.stats.expiring_products}</strong> mặt hàng sắp hết hạn (≤ 30 ngày) và{' '}
                    <strong>{lowStockRows.length}</strong> mặt hàng tồn kho thấp (≤ {LOW_STOCK_THRESHOLD} đơn vị).
                  </p>
                </div>
                <div className="btn-row">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('fefo')}>
                    Xem gợi ý FEFO
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('products')}>
                    Mở kho hàng
                  </button>
                </div>
              </section>
            ) : null}

            <section className="kpi-grid" aria-label="Chỉ số kho chính">
              <article className={`kpi-card ${summary.stats.expiring_products > 0 ? 'urgency-danger' : 'urgency-brand'}`}>
                <div className="kpi-head">
                  <h2 className="kpi-label">Sắp hết hạn (≤ 30 ngày)</h2>
                  <span className={`kpi-tag ${summary.stats.expiring_products > 0 ? 'tag-danger' : ''}`}>Cảnh báo</span>
                </div>
                <p className="kpi-value">{summary.stats.expiring_products}</p>
                <p className="kpi-note">Mặt hàng còn tồn kho và hạn dùng trong 30 ngày tới.</p>
              </article>

              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Lượt nhập kho trong tuần</h2>
                  <span className="kpi-tag">{DEMO ? 'Phiếu mẫu' : 'Ghi nhận DB'}</span>
                </div>
                <p className="kpi-value">{summary.stats.new_orders}</p>
                <p className="kpi-note">Số phiếu nhập ghi nhận từ history_import tuần hiện tại (không phải đơn POS).</p>
              </article>

              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Tổng nhập trong tháng</h2>
                  <span className="kpi-tag">{DEMO ? 'Nhập mẫu' : 'Thực nhập'}</span>
                </div>
                <p className="kpi-value">{Number(summary.stats.monthly_import || 0).toLocaleString('vi-VN')}</p>
                <p className="kpi-note">Tổng đơn vị đã nhập kho trong tháng dương lịch hiện tại.</p>
              </article>

              <article className="kpi-card urgency-info">
                <div className="kpi-head">
                  <h2 className="kpi-label">Tổng xuất kho ước tính</h2>
                  <span className="kpi-tag tag-estimate">Ước tính</span>
                </div>
                <p className="kpi-value">{totalEstimatedExported.toLocaleString('vi-VN')}</p>
                <p className="kpi-note">Chênh lệch tổng nhập trừ tồn hiện tại; khác với doanh số bán lẻ thực tế.</p>
              </article>
            </section>

            <div className="split-grid">
              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Biến động nhập kho 7 ngày gần nhất</h2>
                    <p className="card-subtitle">
                      {DEMO ? 'Dữ liệu minh họa từ phiếu nhập kho mẫu.' : 'Số liệu thực ghi nhận từ bảng lịch sử nhập kho theo từng ngày.'}
                    </p>
                  </div>
                  <span className="badge badge-neutral">7 ngày</span>
                </div>
                <SalesChart
                  labels={summary.chart?.labels || []}
                  values={summary.chart?.values || []}
                  label={summary.chart?.label || 'Số lượng nhập kho theo ngày'}
                />
              </section>

              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>{DEMO ? 'Cảnh báo hạn dùng' : 'Cảnh báo hạn dùng (CSDL kho)'}</h2>
                    <p className="card-subtitle">Mặt hàng còn tồn đã hết hạn hoặc còn không quá 90 ngày.</p>
                  </div>
                  <span className="badge badge-warning">{(summary.expiry_alerts || []).length} mục</span>
                </div>
                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>Sản phẩm</th>
                        <th>Hạn dùng</th>
                        <th>Mức độ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(summary.expiry_alerts || []).length === 0 ? (
                        <tr>
                          <td colSpan={3} className="table-empty-cell">
                            Chưa có sản phẩm nào nằm trong ngưỡng cảnh báo hạn dùng.
                          </td>
                        </tr>
                      ) : (
                        (summary.expiry_alerts || []).map((item) => (
                          <tr key={`alert-${item.product_id}-${item.expiry_date}`}>
                            <td className="cell-strong">{item.product_name}</td>
                            <td className="mono">{formatDate(item.expiry_date)}</td>
                            <td>
                              <span className={`badge ${getRiskBadgeClass(item.risk_level)}`}>
                                {item.risk_level || 'LOW'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            <div className="split-even">
              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Cảnh báo tồn kho thấp hoặc hết hàng</h2>
                    <p className="card-subtitle">Ngưỡng theo dõi: tồn hiện tại ≤ {LOW_STOCK_THRESHOLD} đơn vị.</p>
                  </div>
                  <span className={`badge ${lowStockRows.length > 0 ? 'badge-warning' : 'badge-success'}`}>
                    {lowStockRows.length} SKU
                  </span>
                </div>
                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>Mã SP</th>
                        <th>Tên sản phẩm</th>
                        <th>Đơn vị</th>
                        <th className="num">Tồn hiện tại</th>
                        <th>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lowStockRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="table-empty-cell">
                            Tất cả sản phẩm đều có mức tồn kho an toàn (&gt; {LOW_STOCK_THRESHOLD} đơn vị).
                          </td>
                        </tr>
                      ) : (
                        lowStockRows.map((item) => (
                          <tr key={`low-stock-${item.product_id}`}>
                            <td className="mono">{item.product_code}</td>
                            <td className="cell-strong">{item.product_name}</td>
                            <td>{item.unit}</td>
                            <td className="num mono">{item.quantity}</td>
                            <td>
                              <span className={`badge ${item.quantity === 0 ? 'badge-danger' : 'badge-warning'}`}>
                                {item.quantity === 0 ? 'Hết hàng' : 'Sắp hết hàng'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Gợi ý ưu tiên FEFO (Xem nhanh)</h2>
                    <p className="card-subtitle">
                      Chỉ mang tính khuyến nghị theo hạn dùng; hệ thống không tự động trừ kho.
                    </p>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTab('fefo')}>
                    Xem toàn bộ
                  </button>
                </div>

                {!fefoStatus.available ? (
                  <div className="callout callout-warning" role="status">
                    Dịch vụ gợi ý AI FEFO tạm thời chưa phản hồi ({fefoStatus.error}). Vui lòng đối chiếu bảng Cảnh báo hạn dùng trực tiếp từ CSDL kho bên trên.
                  </div>
                ) : null}

                <div className="table-wrap">
                  <table className="data-table compact">
                    <thead>
                      <tr>
                        <th>Hạng</th>
                        <th>Tên thuốc</th>
                        <th className="num">Tồn</th>
                        <th>Hạn dùng</th>
                        <th>Mức độ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {deterministicFefo.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="table-empty-cell">
                            Chưa có gợi ý FEFO từ dịch vụ phân tích hạn dùng.
                          </td>
                        </tr>
                      ) : (
                        deterministicFefo.slice(0, 6).map((item) => (
                          <tr key={`dash-fefo-${item.deterministic_rank}-${item.lot_id || item.product_id}`}>
                            <td className="mono">#{item.deterministic_rank}</td>
                            <td className="cell-strong">{item.product_name}</td>
                            <td className="num mono">{item.quantity}</td>
                            <td className="mono">{formatDate(item.expiry_date)}</td>
                            <td>
                              <span className={`badge ${getRiskBadgeClass(item.risk_level)}`}>
                                {item.risk_level || 'LOW'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </>
        )}

        {!isInitialLoading && activeTab === 'fefo' && (
          <section className="card">
            <div className="callout callout-info">
              <strong>Lưu ý vận hành FEFO:</strong> Bảng dưới đây tổng hợp gợi ý ưu tiên xuất kho theo quy tắc
              First Expiry, First Out. Hàng hết hạn chỉ xuất hiện trong cảnh báo, không nằm trong danh sách ưu tiên.
              {DEMO ? 'Bản demo không điều chỉnh tồn kho.' : <>Danh sách được sắp xếp xác định và <strong>không tự động điều chỉnh số lượng tồn kho</strong> — mọi giao dịch xuất kho cần nhân viên kiểm tra thực tế và xác nhận qua nút Xuất thủ công.</>}
            </div>

            {!fefoStatus.available ? (
              <div className="state-panel state-error" role="alert">
                <p className="state-title">Dịch vụ AI FEFO chưa sẵn sàng</p>
                <p className="state-desc">{fefoStatus.error}</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={loadFefo} disabled={isWorking}>
                  Kiểm tra lại kết nối FEFO
                </button>
              </div>
            ) : null}

            <div className="toolbar">
              <div className="toolbar-filters">
                <label htmlFor="fefo-risk-filter" className="sr-only">
                  Lọc theo mức độ rủi ro hạn dùng
                </label>
                <select
                  id="fefo-risk-filter"
                  className="toolbar-select"
                  value={fefoRiskFilter}
                  onChange={(event) => setFefoRiskFilter(event.target.value)}
                >
                  <option value="ALL">Tất cả mức độ ({deterministicFefo.length})</option>
                  <option value="HIGH">HIGH — 0 đến 30 ngày</option>
                  <option value="MEDIUM">MEDIUM — 31 đến 90 ngày</option>
                  <option value="LOW">LOW — Trên 90 ngày</option>
                </select>
              </div>
              <span className="toolbar-meta">Hiển thị {filteredFefo.length} mục gợi ý</span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ưu tiên</th>
                    <th>Sản phẩm</th>
                    <th className="num">Tồn hiện tại</th>
                    <th>Hạn dùng</th>
                    <th className="num">Ngày còn lại</th>
                    <th>Mức rủi ro</th>
                    {!DEMO && <th>Thao tác thủ công</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredFefo.length === 0 ? (
                    <tr>
                      <td colSpan={DEMO ? 6 : 7} className="table-empty-cell">
                        Không có mặt hàng phù hợp với bộ lọc FEFO hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredFefo.map((item) => {
                      const matchedProduct = productsById[item.product_id];
                      const riskKey = item.risk_level || 'LOW';
                      return (
                        <tr key={`fefo-${item.deterministic_rank}-${item.lot_id || item.product_id}`}>
                          <td className="mono cell-strong">#{item.deterministic_rank}</td>
                          <td className="cell-strong">{item.product_name}</td>
                          <td className="num mono">{item.quantity}</td>
                          <td className="mono">{formatDate(item.expiry_date)}</td>
                          <td className="num mono">{item.days_to_expiry}</td>
                          <td>
                            <span className={`badge ${getRiskBadgeClass(riskKey)}`}>
                              {riskKey} · {RISK_LABELS[riskKey] || riskKey}
                            </span>
                          </td>
                          {!DEMO && <td>
                            {matchedProduct ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openStockOutModal(matchedProduct)}
                                disabled={isWorking || Number(matchedProduct.quantity || 0) <= 0}
                              >
                                Xuất thủ công
                              </button>
                            ) : (
                              <span className="cell-muted">Chỉ tham khảo</span>
                            )}
                          </td>}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {!isInitialLoading && activeTab === 'products' && (
          <>
            {!DEMO && <div className="split-even">
              <section className="card-subtle">
                <div className="card-title-group">
                  <h3>Import sản phẩm từ Excel / CSV</h3>
                  <p className="card-subtitle">
                    Bắt buộc: <span className="mono">product_code, product_name</span>. Hỗ trợ{' '}
                    <span className="mono">category_id / category_name, unit, purchase_price, selling_price, quantity, expiry_date</span>.
                  </p>
                </div>
                <div className="file-input-box">
                  <label htmlFor="staff-import-products-file" className="sr-only">
                    Chọn file Excel hoặc CSV để import sản phẩm
                  </label>
                  <input
                    id="staff-import-products-file"
                    type="file"
                    accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(event) => setProductImportFile(event.target.files?.[0] || null)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleImportProductsFromFile}
                    disabled={isWorking}
                  >
                    Import sản phẩm
                  </button>
                </div>
              </section>

              <section className="card-subtle">
                <div className="card-title-group">
                  <h3>Xuất kho hàng loạt từ Excel / CSV</h3>
                  <p className="card-subtitle">
                    Bắt buộc: <span className="mono">product_code</span> và{' '}
                    <span className="mono">export_quantity</span> (hoặc <span className="mono">so_luong_xuat</span>). Không xuất vượt tồn hiện tại.
                  </p>
                </div>
                <div className="file-input-box">
                  <label htmlFor="staff-bulk-stockout-file" className="sr-only">
                    Chọn file Excel hoặc CSV để xuất kho hàng loạt
                  </label>
                  <input
                    id="staff-bulk-stockout-file"
                    type="file"
                    accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(event) => setStockOutImportFile(event.target.files?.[0] || null)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleBulkStockOutFromFile}
                    disabled={isWorking}
                  >
                    Xuất kho hàng loạt
                  </button>
                </div>
              </section>
            </div>}

            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <h2>Danh sách hàng hóa trong kho</h2>
                  <p className="card-subtitle">
                    {DEMO ? 'Kho giả lập chỉ đọc. Dùng bộ lọc bên dưới để thử luồng vận hành.' : 'Nhân viên được thêm, sửa, xóa và xuất kho sản phẩm. Danh mục chuẩn do Admin quản lý.'}
                  </p>
                </div>
                <span className="toolbar-meta">
                  Hiển thị {filteredProducts.length} / {products.length} SKU
                </span>
              </div>

              <div className="toolbar">
                <div className="toolbar-filters">
                  <label htmlFor="product-search-input" className="sr-only">
                    Tìm kiếm theo mã hoặc tên sản phẩm
                  </label>
                  <input
                    id="product-search-input"
                    type="search"
                    className="toolbar-input"
                    placeholder="Tìm theo mã SP hoặc tên dược phẩm..."
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                  />

                  <label htmlFor="product-category-filter" className="sr-only">
                    Lọc theo danh mục
                  </label>
                  <select
                    id="product-category-filter"
                    className="toolbar-select"
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="">Tất cả danh mục</option>
                    {categories.map((cat) => (
                      <option key={cat.category_id} value={cat.category_id}>
                        {cat.category_name}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="product-stock-filter" className="sr-only">
                    Lọc theo trạng thái tồn kho
                  </label>
                  <select
                    id="product-stock-filter"
                    className="toolbar-select"
                    value={stockFilter}
                    onChange={(event) => setStockFilter(event.target.value)}
                  >
                    <option value="all">Mọi mức tồn kho</option>
                    <option value="out">Hết hàng (= 0)</option>
                    <option value="low">Sắp hết (1–{LOW_STOCK_THRESHOLD})</option>
                    <option value="healthy">Ổn định (&gt; {LOW_STOCK_THRESHOLD})</option>
                  </select>
                </div>

                {productSearch || categoryFilter || stockFilter !== 'all' ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setProductSearch('');
                      setCategoryFilter('');
                      setStockFilter('all');
                    }}
                  >
                    Xóa bộ lọc
                  </button>
                ) : null}
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ảnh</th>
                      <th>Mã SP</th>
                      <th>Tên sản phẩm</th>
                      <th>Danh mục</th>
                      <th>Đơn vị</th>
                      <th className="num">Giá nhập</th>
                      <th className="num">Giá bán</th>
                      <th className="num">Tồn kho</th>
                      <th>Hạn dùng</th>
                      {!DEMO && <th>Thao tác</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={DEMO ? 9 : 10} className="table-empty-cell">
                          {products.length === 0
                            ? 'Chưa có sản phẩm nào trong kho. Nhấn "Thêm hàng hóa" hoặc import CSV/Excel.'
                            : 'Không tìm thấy sản phẩm khớp bộ lọc hiện tại.'}
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((item) => {
                        const qty = Number(item.quantity || 0);
                        const qtyBadge =
                          qty === 0 ? 'badge-danger' : qty <= LOW_STOCK_THRESHOLD ? 'badge-warning' : 'badge-success';

                        return (
                          <tr key={item.product_id}>
                            <td>
                              <img className="product-thumb" src={item.displayImage} alt="" onError={(event) => {
                                const image = event.currentTarget;
                                if (!image.src.endsWith('/placeholder.svg')) image.src = '/placeholder.svg';
                              }} />
                            </td>
                            <td className="mono">{item.product_code}</td>
                            <td className="cell-strong">{item.product_name}</td>
                            <td>{item.category_name || categoriesMap[item.category_id]?.category_name || '—'}</td>
                            <td>{item.unit || '—'}</td>
                            <td className="num mono">{Number(item.purchase_price || 0).toLocaleString('vi-VN')}</td>
                            <td className="num mono">{Number(item.selling_price || 0).toLocaleString('vi-VN')}</td>
                            <td className="num">
                              <span className={`badge ${qtyBadge}`}>{qty.toLocaleString('vi-VN')}</span>
                            </td>
                            <td className="mono">{item.expiry_date || '—'}</td>
                            {!DEMO && <td>
                              <div className="btn-row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openStockOutModal(item)}
                                  disabled={isWorking || qty <= 0}
                                >
                                  Xuất kho
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openModal(item)}
                                  disabled={isWorking}
                                >
                                  Sửa
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger-soft btn-sm"
                                  onClick={() => setDeleteTarget(item)}
                                  disabled={isWorking}
                                >
                                  Xóa
                                </button>
                              </div>
                            </td>}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {!isInitialLoading && activeTab === 'stockout-report' && (
          <section className="card">
            <div className="callout callout-info">
              <strong>Phân biệt số liệu ước tính:</strong> Cột &ldquo;Ước tính đã xuất&rdquo; được suy ra từ công thức{' '}
              <span className="mono">max(Tổng nhập history_import − Tồn hiện tại, 0)</span>. Đây là chỉ số phục vụ kiểm kê kho nội bộ, không phải sổ doanh thu bán lẻ thực tế (POS).
            </div>

            <div className="toolbar">
              <div className="toolbar-filters">
                <label htmlFor="report-search-input" className="sr-only">
                  Tìm kiếm trong báo cáo xuất kho
                </label>
                <input
                  id="report-search-input"
                  type="search"
                  className="toolbar-input"
                  placeholder="Lọc theo mã hoặc tên sản phẩm..."
                  value={reportSearch}
                  onChange={(event) => setReportSearch(event.target.value)}
                />
              </div>
              <span className="toolbar-meta">
                Tổng ước tính đã xuất: {totalEstimatedExported.toLocaleString('vi-VN')} đơn vị
              </span>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Mã SP</th>
                    <th>Tên sản phẩm</th>
                    <th>Đơn vị</th>
                    <th className="num">Tổng đã nhập</th>
                    <th className="num">Tồn hiện tại</th>
                    <th className="num">Ước tính đã xuất</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStockOutRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="table-empty-cell">
                        Chưa có dữ liệu đối soát xuất kho phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredStockOutRows.map((row) => (
                      <tr key={`stockout-${row.product_id}`}>
                        <td className="mono">{row.product_code || '—'}</td>
                        <td className="cell-strong">{row.product_name}</td>
                        <td>{row.unit || '—'}</td>
                        <td className="num mono">{row.importedQty.toLocaleString('vi-VN')}</td>
                        <td className="num mono">{row.currentQty.toLocaleString('vi-VN')}</td>
                        <td className="num">
                          <span className="badge badge-info">{row.exportedQty.toLocaleString('vi-VN')}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {status.text ? (
          <div
            className={`toast-notify ${status.isError ? 'toast-error' : 'toast-success'}`}
            role="status"
            aria-live="polite"
          >
            <span>{status.text}</span>
            <button
              type="button"
              className="toast-dismiss"
              aria-label="Đóng thông báo"
              onClick={() => setStatus({ text: '', isError: false })}
            >
              ×
            </button>
          </div>
        ) : null}
      </main>

      {/* Add / Edit Product Modal */}
      {!DEMO && showModal && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeProductModal();
          }}
        >
          <div className="modal-box">
            <div className="modal-header-bar">
              <div>
                <h2 id="product-modal-title">{editingId ? 'Cập nhật hàng hóa' : 'Thêm hàng hóa mới'}</h2>
                <p>Danh mục được chọn từ cấu hình chuẩn của quản trị viên.</p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={closeProductModal}>
                Đóng
              </button>
            </div>

            <form className="form-grid" onSubmit={saveProduct}>
              <div className="field">
                <label htmlFor="prod-code">Mã sản phẩm</label>
                <input
                  id="prod-code"
                  name="product_code"
                  value={formData.product_code ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="prod-name">Tên sản phẩm</label>
                <input
                  id="prod-name"
                  name="product_name"
                  value={formData.product_name ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="prod-category">Danh mục</label>
                <select
                  id="prod-category"
                  name="category_id"
                  value={formData.category_id ?? ''}
                  onChange={handleInputChange}
                  required
                >
                  <option value="">Chọn danh mục</option>
                  {categories.map((item) => (
                    <option key={item.category_id} value={item.category_id}>
                      {item.category_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="prod-unit">Đơn vị tính</label>
                <input
                  id="prod-unit"
                  name="unit"
                  placeholder="Ví dụ: Hộp, Vỉ, Lọ..."
                  value={formData.unit ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="prod-purchase-price">Giá nhập (VNĐ)</label>
                <input
                  id="prod-purchase-price"
                  type="number"
                  min="0"
                  step="any"
                  name="purchase_price"
                  value={formData.purchase_price ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="prod-selling-price">Giá bán (VNĐ)</label>
                <input
                  id="prod-selling-price"
                  type="number"
                  min="0"
                  step="any"
                  name="selling_price"
                  value={formData.selling_price ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="prod-quantity">Số lượng tồn kho</label>
                <input
                  id="prod-quantity"
                  type="number"
                  min="0"
                  step="1"
                  name="quantity"
                  value={formData.quantity ?? ''}
                  onChange={handleInputChange}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="prod-expiry">Hạn sử dụng</label>
                <input
                  id="prod-expiry"
                  type="date"
                  name="expiry_date"
                  value={formData.expiry_date ?? ''}
                  onChange={handleInputChange}
                />
              </div>

              <div className="field full">
                <label htmlFor="prod-image-file">Ảnh sản phẩm (tải lên hoặc dán URL)</label>
                <input id="prod-image-file" type="file" accept="image/*" onChange={handleFileChange} />
                <input
                  id="prod-image-url"
                  aria-label="Hoặc dán đường dẫn URL ảnh sản phẩm"
                  name="image"
                  placeholder="Hoặc dán URL ảnh sản phẩm..."
                  value={typeof formData.image === 'string' ? formData.image : ''}
                  onChange={handleInputChange}
                />
                {imagePreview ? (
                  <img src={imagePreview} alt="Xem trước sản phẩm" className="product-thumb" />
                ) : null}
              </div>

              <div className="field full">
                <label htmlFor="prod-description">Ghi chú / Mô tả kho</label>
                <textarea
                  id="prod-description"
                  name="description"
                  value={formData.description ?? ''}
                  onChange={handleInputChange}
                />
              </div>

              <div className="field full modal-footer-bar">
                <button type="button" className="btn btn-secondary" onClick={closeProductModal}>
                  Hủy bỏ
                </button>
                <button type="submit" className="btn btn-primary" disabled={isWorking}>
                  {isWorking ? 'Đang lưu...' : editingId ? 'Lưu cập nhật' : 'Thêm sản phẩm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Stock-Out Modal */}
      {!DEMO && stockOutTarget && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stockout-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setStockOutTarget(null);
          }}
        >
          <div className="modal-box modal-sm">
            <div className="modal-header-bar">
              <div>
                <h2 id="stockout-modal-title">Xác nhận xuất kho thủ công</h2>
                <p>
                  {stockOutTarget.product_code} · {stockOutTarget.product_name}
                </p>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStockOutTarget(null)}>
                Đóng
              </button>
            </div>

            <form className="form-grid" onSubmit={handleConfirmStockOut}>
              <div className="field full">
                <div className="callout">
                  Tồn hiện tại: <strong className="mono">{stockOutTarget.quantity}</strong> {stockOutTarget.unit || 'đơn vị'}
                  {stockOutTarget.expiry_date ? (
                    <>
                      {' '}
                      · Hạn dùng: <strong className="mono">{stockOutTarget.expiry_date}</strong>
                    </>
                  ) : null}
                </div>
              </div>

              <div className="field full">
                <label htmlFor="stockout-qty-input">Số lượng xuất kho</label>
                <input
                  id="stockout-qty-input"
                  type="number"
                  min="1"
                  max={Number(stockOutTarget.quantity || 0)}
                  step="1"
                  value={stockOutQty}
                  onChange={(event) => {
                    setStockOutQty(event.target.value);
                    if (stockOutError) setStockOutError('');
                  }}
                  required
                />
                <p className="field-hint">
                  Tồn dự kiến sau khi xuất:{' '}
                  <strong className="mono">
                    {Math.max(Number(stockOutTarget.quantity || 0) - Math.max(Number(stockOutQty || 0), 0), 0)}
                  </strong>{' '}
                  {stockOutTarget.unit || 'đơn vị'}
                </p>
              </div>

              {stockOutError ? (
                <div className="field full">
                  <div className="state-panel state-error" role="alert">
                    <p className="state-desc">{stockOutError}</p>
                  </div>
                </div>
              ) : null}

              <div className="field full modal-footer-bar">
                <button type="button" className="btn btn-secondary" onClick={() => setStockOutTarget(null)}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={isWorking}>
                  {isWorking ? 'Đang cập nhật...' : 'Xác nhận trừ tồn kho'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {!DEMO && deleteTarget && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDeleteTarget(null);
          }}
        >
          <div className="modal-box modal-sm">
            <div className="modal-header-bar">
              <div>
                <h2 id="delete-modal-title">Xác nhận xóa hàng hóa</h2>
                <p>Thao tác này không thể hoàn tác nếu sản phẩm chưa phát sinh lịch sử nhập.</p>
              </div>
            </div>
            <p style={{ margin: 0, color: 'var(--ink-700)' }}>
              Bạn có chắc chắn muốn xóa sản phẩm <strong>{deleteTarget.product_name}</strong> (
              <span className="mono">{deleteTarget.product_code}</span>) khỏi kho không?
            </p>
            <div className="modal-footer-bar">
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Giữ lại
              </button>
              <button type="button" className="btn btn-danger" onClick={confirmDeleteProduct} disabled={isWorking}>
                {isWorking ? 'Đang xóa...' : 'Xóa sản phẩm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StaffWorkspace;
