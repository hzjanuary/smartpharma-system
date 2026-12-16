import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import SalesChart from '../components/SalesChart';
import Sidebar from '../components/Sidebar';
import { BACKEND_URL, requestJson } from '../utils/api';
import {
  clearSessionUser,
  fromBackendRole,
  getSessionUser,
  toBackendRole,
} from '../utils/session';
import './RoleWorkspace.css';

const LOW_STOCK_THRESHOLD = 10;

const emptySummary = {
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

const getRiskBadgeClass = (riskLevel) => {
  if (riskLevel === 'EXPIRED' || riskLevel === 'HIGH') return 'badge-danger';
  if (riskLevel === 'MEDIUM') return 'badge-warning';
  return 'badge-success';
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

const AdminWorkspace = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('users');

  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [registerForm, setRegisterForm] = useState({
    full_name: '',
    username: '',
    password: '',
    role: 'staff',
  });

  const [categories, setCategories] = useState([]);
  const [categorySearch, setCategorySearch] = useState('');
  const [categoryForm, setCategoryForm] = useState({ category_name: '', description: '' });
  const [editingCategoryId, setEditingCategoryId] = useState(null);

  const [summary, setSummary] = useState(emptySummary);
  const [products, setProducts] = useState([]);
  const [importHistory, setImportHistory] = useState([]);

  const [backupFile, setBackupFile] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const [status, setStatus] = useState({ text: '', isError: false });
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isWorking, setIsWorking] = useState(false);

  const currentUser = getSessionUser();

  const roleStats = useMemo(() => {
    const adminCount = users.filter((item) => fromBackendRole(item.role) === 'admin').length;
    const staffCount = users.filter((item) => fromBackendRole(item.role) === 'staff').length;
    return { adminCount, staffCount };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (item) =>
        String(item.username || '').toLowerCase().includes(q) ||
        String(item.full_name || '').toLowerCase().includes(q)
    );
  }, [userSearch, users]);

  const filteredCategories = useMemo(() => {
    const q = categorySearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (item) =>
        String(item.category_name || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q)
    );
  }, [categories, categorySearch]);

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
          product_code: item.product_code || '—',
          product_name: item.product_name || '—',
          unit: item.unit || '—',
          importedQty,
          currentQty,
          exportedQty,
        };
      })
      .filter((row) => row.importedQty > 0 || row.exportedQty > 0)
      .sort((a, b) => b.exportedQty - a.exportedQty || a.product_code.localeCompare(b.product_code));
  }, [importHistory, products]);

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

  const showStatus = (text, isError = false) => {
    setStatus({ text, isError });
  };

  useEffect(() => {
    if (!status.text) return undefined;
    const timer = setTimeout(() => setStatus({ text: '', isError: false }), 4000);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!confirmAction) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setConfirmAction(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmAction]);

  const loadUsers = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/admin`);
    setUsers(Array.isArray(payload) ? payload : []);
  }, []);

  const loadCategories = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/product_category`);
    setCategories(Array.isArray(payload) ? payload : []);
  }, []);

  const loadSummary = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/dashboard/summary`);
    setSummary({ ...emptySummary, ...payload });
  }, []);

  const loadProducts = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/product`);
    setProducts(Array.isArray(payload) ? payload : []);
  }, []);

  const loadImportHistory = useCallback(async () => {
    const payload = await requestJson(`${BACKEND_URL}/api/history_import`);
    setImportHistory(Array.isArray(payload) ? payload : []);
  }, []);

  const loadAll = useCallback(async () => {
    setIsWorking(true);
    setLoadError('');
    const results = await Promise.allSettled([
      loadUsers(),
      loadCategories(),
      loadSummary(),
      loadProducts(),
      loadImportHistory(),
    ]);

    const failures = results
      .filter((item) => item.status === 'rejected')
      .map((item) => item.reason?.message || 'Lỗi tải dữ liệu');

    if (failures.length > 0) {
      setLoadError(`Một số phân hệ quản trị chưa đồng bộ được: ${failures[0]}`);
    }

    setIsWorking(false);
    setIsInitialLoading(false);
  }, [loadCategories, loadImportHistory, loadProducts, loadSummary, loadUsers]);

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

  const handleChangeRole = async (userId, role) => {
    try {
      setIsWorking(true);
      await requestJson(`${BACKEND_URL}/api/admin/role`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          role: toBackendRole(role),
        }),
      });
      showStatus('Cập nhật vai trò người dùng thành công.');
      await loadUsers();
    } catch (error) {
      showStatus(`Cập nhật vai trò thất bại: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const handleRegisterUser = async (event) => {
    event.preventDefault();
    try {
      setIsWorking(true);
      await requestJson(`${BACKEND_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...registerForm,
          role: toBackendRole(registerForm.role),
        }),
      });
      setRegisterForm({ full_name: '', username: '', password: '', role: 'staff' });
      showStatus('Tạo tài khoản nhân sự mới thành công.');
      await loadUsers();
    } catch (error) {
      showStatus(`Không tạo được tài khoản: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const executeDeleteUser = async (user) => {
    try {
      setIsWorking(true);
      await requestJson(`${BACKEND_URL}/api/admin/${user.user_id}`, {
        method: 'DELETE',
      });
      showStatus(`Đã xóa tài khoản "${user.username}".`);
      setConfirmAction(null);
      await loadUsers();
    } catch (error) {
      showStatus(`Không thể xóa người dùng: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const requestDeleteUser = (user) => {
    if (!user?.user_id) return;
    const isSelf = currentUser?.username && currentUser.username === user.username;
    if (isSelf) {
      showStatus('Bạn không thể xóa tài khoản đang đăng nhập.', true);
      return;
    }
    setConfirmAction({
      title: 'Xác nhận xóa tài khoản',
      description: `Bạn có chắc chắn muốn xóa tài khoản "${user.username}" (${user.full_name || 'Chưa rõ họ tên'}) khỏi hệ thống?`,
      confirmLabel: 'Xóa tài khoản',
      onConfirm: () => executeDeleteUser(user),
    });
  };

  const handleSaveCategory = async (event) => {
    event.preventDefault();
    const payload = {
      category_name: categoryForm.category_name.trim(),
      description: categoryForm.description.trim(),
    };

    try {
      setIsWorking(true);
      if (editingCategoryId) {
        await requestJson(`${BACKEND_URL}/api/product_category/${editingCategoryId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        showStatus('Cập nhật danh mục hàng hóa thành công.');
      } else {
        await requestJson(`${BACKEND_URL}/api/product_category`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        showStatus('Thêm danh mục hàng hóa mới thành công.');
      }

      setCategoryForm({ category_name: '', description: '' });
      setEditingCategoryId(null);
      await loadCategories();
    } catch (error) {
      showStatus(`Không lưu được danh mục: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const handleEditCategory = (item) => {
    setEditingCategoryId(item.category_id);
    setCategoryForm({
      category_name: item.category_name || '',
      description: item.description || '',
    });
  };

  const executeDeleteCategory = async (category) => {
    try {
      setIsWorking(true);
      await requestJson(`${BACKEND_URL}/api/product_category/${category.category_id}`, {
        method: 'DELETE',
      });
      showStatus(`Đã xóa danh mục "${category.category_name}".`);
      setConfirmAction(null);
      if (editingCategoryId === category.category_id) {
        setEditingCategoryId(null);
        setCategoryForm({ category_name: '', description: '' });
      }
      await loadCategories();
    } catch (error) {
      showStatus(`Không xóa được danh mục: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const requestDeleteCategory = (category) => {
    setConfirmAction({
      title: 'Xác nhận xóa danh mục',
      description: `Bạn có chắc chắn muốn xóa danh mục "${category.category_name}"? Danh mục đang được sản phẩm tham chiếu sẽ không thể xóa.`,
      confirmLabel: 'Xóa danh mục',
      onConfirm: () => executeDeleteCategory(category),
    });
  };

  const handleExportReport = () => {
    const rows = [
      csvLine(['Chỉ số', 'Giá trị']),
      csvLine(['Sản phẩm sắp hết hạn (<= 30 ngày)', summary.stats.expiring_products]),
      csvLine(['Lượt nhập kho trong tuần (DB)', summary.stats.new_orders]),
      csvLine(['Tổng nhập kho trong tháng', summary.stats.monthly_import]),
      csvLine(['Tổng ước tính đã xuất kho (không phải doanh thu POS)', totalEstimatedExported]),
      '',
      csvLine(['Ngày', 'Số lượng nhập']),
      ...(summary.chart.labels || []).map((label, index) => csvLine([label, summary.chart.values?.[index] || 0])),
      '',
      csvLine(['Cảnh báo tồn kho thấp', 'Số lượng hiện tại', 'Mức độ']),
      ...lowStockRows.map((item) =>
        csvLine([`${item.product_code} - ${item.product_name}`, item.quantity, item.quantity === 0 ? 'HẾT HÀNG' : 'SẮP HẾT'])
      ),
      '',
      csvLine(['Cảnh báo hạn dùng', 'Hạn dùng', 'Mức độ']),
      ...(summary.expiry_alerts || []).map((item) =>
        csvLine([item.product_name, formatDate(item.expiry_date), item.risk_level || 'LOW'])
      ),
    ];

    const fileName = `bao-cao-he-thong-${new Date().toISOString().slice(0, 10)}.csv`;
    downloadFile(rows.join('\n'), fileName, 'text/csv;charset=utf-8;');
    showStatus('Đã tải xuống báo cáo thống kê hệ thống (CSV).');
  };

  const handleBackup = async () => {
    try {
      setIsWorking(true);
      const [usersData, categoriesData, productsData, summaryData] = await Promise.all([
        requestJson(`${BACKEND_URL}/api/admin`),
        requestJson(`${BACKEND_URL}/api/product_category`),
        requestJson(`${BACKEND_URL}/api/product`),
        requestJson(`${BACKEND_URL}/api/dashboard/summary`),
      ]);

      const payload = {
        generatedAt: new Date().toISOString(),
        meta: { app: 'SmartPharmaSystem', version: 1 },
        users: usersData,
        categories: categoriesData,
        products: productsData,
        dashboardSummary: summaryData,
      };

      const fileName = `smartpharma-backup-${new Date().toISOString().replaceAll(':', '-').slice(0, 19)}.json`;
      downloadFile(JSON.stringify(payload, null, 2), fileName, 'application/json;charset=utf-8;');
      showStatus('Sao lưu dữ liệu thành công. File JSON đã được tải xuống.');
    } catch (error) {
      showStatus(`Sao lưu thất bại: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const resolveCategoryId = (product, categoryMapByName, categoryMapById) => {
    if (categoryMapById[product.category_id]) return product.category_id;
    if (product.category_name && categoryMapByName[product.category_name]) {
      return categoryMapByName[product.category_name];
    }
    return null;
  };

  const uploadProduct = async (product, categoryId, existingByCode) => {
    const formData = new FormData();

    formData.append('product_code', product.product_code || '');
    formData.append('product_name', product.product_name || '');
    formData.append('category_id', categoryId || '');
    formData.append('unit', product.unit || '');
    formData.append('purchase_price', product.purchase_price ?? 0);
    formData.append('selling_price', product.selling_price ?? 0);
    formData.append('quantity', product.quantity ?? 0);
    formData.append('expiry_date', product.expiry_date ? String(product.expiry_date).slice(0, 10) : '');
    formData.append('description', product.description || '');
    formData.append('image', product.image || '');

    if (existingByCode) {
      await fetch(`${BACKEND_URL}/api/product/${existingByCode.product_id}`, {
        method: 'PUT',
        credentials: 'include',
        body: formData,
      });
    } else {
      await fetch(`${BACKEND_URL}/api/product`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
    }
  };

  const executeRestore = async () => {
    if (!backupFile) {
      showStatus('Vui lòng chọn file sao lưu JSON trước khi khôi phục.', true);
      return;
    }

    try {
      setIsWorking(true);
      setConfirmAction(null);
      const text = await backupFile.text();
      const backup = JSON.parse(text);

      const backupCategories = Array.isArray(backup.categories) ? backup.categories : [];
      const backupProducts = Array.isArray(backup.products) ? backup.products : [];
      const backupUsers = Array.isArray(backup.users) ? backup.users : [];

      const liveCategories = await requestJson(`${BACKEND_URL}/api/product_category`);
      const byId = Object.fromEntries((liveCategories || []).map((item) => [item.category_id, item]));

      for (const category of backupCategories) {
        const body = JSON.stringify({
          category_name: category.category_name,
          description: category.description || '',
        });

        if (byId[category.category_id]) {
          await requestJson(`${BACKEND_URL}/api/product_category/${category.category_id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
        } else {
          await requestJson(`${BACKEND_URL}/api/product_category`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          });
        }
      }

      const categoriesAfter = await requestJson(`${BACKEND_URL}/api/product_category`);
      const afterById = Object.fromEntries((categoriesAfter || []).map((item) => [item.category_id, item]));
      const afterByName = Object.fromEntries((categoriesAfter || []).map((item) => [item.category_name, item.category_id]));

      const liveProducts = await requestJson(`${BACKEND_URL}/api/product`);
      const productByCode = Object.fromEntries((liveProducts || []).map((item) => [item.product_code, item]));

      for (const product of backupProducts) {
        const categoryId = resolveCategoryId(product, afterByName, afterById);
        await uploadProduct(product, categoryId, productByCode[product.product_code]);
      }

      for (const user of backupUsers) {
        if (!user.username) continue;
        try {
          await requestJson(`${BACKEND_URL}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              full_name: user.full_name || user.username,
              username: user.username,
              password: 'Restore@123',
              role: user.role || 'staff',
            }),
          });
        } catch {
          // Bỏ qua tài khoản đã tồn tại
        }
      }

      await loadAll();
      showStatus('Khôi phục dữ liệu hoàn tất. Tài khoản tạo mới được đặt mật khẩu tạm: Restore@123.');
    } catch (error) {
      showStatus(`Khôi phục thất bại: ${error.message}`, true);
    } finally {
      setIsWorking(false);
    }
  };

  const requestRestore = () => {
    if (!backupFile) {
      showStatus('Vui lòng chọn file sao lưu JSON trước khi khôi phục.', true);
      return;
    }
    setConfirmAction({
      title: 'Xác nhận khôi phục dữ liệu từ file JSON',
      description: `Hệ thống sẽ đồng bộ danh mục, sản phẩm và tài khoản chưa tồn tại từ tệp "${backupFile.name}". Thao tác này có thể ghi đè thông tin sản phẩm trùng mã.`,
      confirmLabel: 'Tiến hành khôi phục',
      onConfirm: executeRestore,
    });
  };

  const menuItems = [
    {
      key: 'users',
      label: 'Người dùng & Phân quyền',
      active: activeTab === 'users',
      badge: users.length,
      onClick: () => setActiveTab('users'),
    },
    {
      key: 'categories',
      label: 'Danh mục hàng hóa',
      active: activeTab === 'categories',
      badge: categories.length,
      onClick: () => setActiveTab('categories'),
    },
    {
      key: 'stats',
      label: 'Thống kê & Báo cáo',
      active: activeTab === 'stats',
      badge: summary.stats.expiring_products > 0 ? summary.stats.expiring_products : null,
      badgeTone: 'danger',
      onClick: () => setActiveTab('stats'),
    },
    {
      key: 'backup',
      label: 'Sao lưu & Khôi phục',
      active: activeTab === 'backup',
      onClick: () => setActiveTab('backup'),
    },
  ];

  const pageMeta = {
    users: {
      eyebrow: 'Quản trị hệ thống · RBAC',
      title: 'Quản lý tài khoản & phân quyền nội bộ',
      desc: 'Cấp mới tài khoản nhân viên, điều chỉnh vai trò admin/staff và rà soát danh sách truy cập.',
    },
    categories: {
      eyebrow: 'Dữ liệu chuẩn · Danh mục',
      title: 'Quản lý danh mục dược phẩm',
      desc: 'Định nghĩa nhóm hàng chuẩn dùng chung cho nhân viên kho khi nhập mới hoặc import hàng loạt.',
    },
    stats: {
      eyebrow: 'Giám sát vận hành · Báo cáo',
      title: 'Thống kê tồn kho, hạn dùng & xuất báo cáo',
      desc: 'Theo dõi tổng quan nhập kho thực tế, cảnh báo hạn dùng, tồn kho thấp và xuất tệp CSV tổng hợp.',
    },
    backup: {
      eyebrow: 'An toàn dữ liệu · Backup / Restore',
      title: 'Sao lưu và khôi phục bản chụp JSON',
      desc: 'Xuất bản chụp dữ liệu hiện tại hoặc đồng bộ lại danh mục, sản phẩm và người dùng từ tệp sao lưu.',
    },
  }[activeTab];

  return (
    <div className="ops-shell">
      <a href="#admin-main" className="skip-link">
        Chuyển đến nội dung chính
      </a>

      <Sidebar
        title="SmartPharma"
        roleLabel="Admin Quản trị"
        roleTone="admin"
        subtitle={currentUser ? `Tài khoản: ${currentUser.username}` : 'Quản trị viên'}
        menuItems={menuItems}
        onLogout={handleLogout}
      />

      <main className="ops-main" id="admin-main">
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
            {activeTab === 'stats' ? (
              <button type="button" className="btn btn-primary" onClick={handleExportReport}>
                Xuất báo cáo CSV
              </button>
            ) : null}
            {activeTab === 'backup' ? (
              <button type="button" className="btn btn-primary" onClick={handleBackup} disabled={isWorking}>
                Tải bản sao lưu JSON
              </button>
            ) : null}
          </div>
        </header>

        {loadError ? (
          <div className="state-panel state-error" role="alert">
            <p className="state-title">Có lỗi khi tải dữ liệu quản trị</p>
            <p className="state-desc">{loadError}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadAll} disabled={isWorking}>
              Thử đồng bộ lại
            </button>
          </div>
        ) : null}

        {isInitialLoading ? (
          <div className="state-panel state-loading" role="status" aria-live="polite">
            <p className="state-title">Đang tải không gian quản trị...</p>
            <p className="state-desc">Đang lấy danh sách tài khoản, danh mục và số liệu tổng hợp kho.</p>
          </div>
        ) : null}

        {!isInitialLoading && activeTab === 'users' && (
          <>
            <section className="kpi-grid cols-3" aria-label="Tổng quan tài khoản">
              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Tổng tài khoản nội bộ</h2>
                  <span className="kpi-tag">Đang hoạt động</span>
                </div>
                <p className="kpi-value">{users.length}</p>
                <p className="kpi-note">Tất cả tài khoản được phép đăng nhập phiên session.</p>
              </article>
              <article className="kpi-card urgency-info">
                <div className="kpi-head">
                  <h2 className="kpi-label">Quản trị viên (Admin)</h2>
                  <span className="kpi-tag">Manager</span>
                </div>
                <p className="kpi-value">{roleStats.adminCount}</p>
                <p className="kpi-note">Quyền quản lý người dùng, danh mục, báo cáo và sao lưu.</p>
              </article>
              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Nhân viên kho (Staff)</h2>
                  <span className="kpi-tag">Vận hành</span>
                </div>
                <p className="kpi-value">{roleStats.staffCount}</p>
                <p className="kpi-note">Quyền quản lý sản phẩm, FEFO và xuất nhập hàng hóa.</p>
              </article>
            </section>

            <div className="split-grid">
              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Danh sách người dùng</h2>
                    <p className="card-subtitle">Thay đổi vai trò trực tiếp hoặc thu hồi quyền tài khoản không còn sử dụng.</p>
                  </div>
                  <span className="toolbar-meta">
                    {filteredUsers.length} / {users.length} tài khoản
                  </span>
                </div>

                <div className="toolbar">
                  <div className="toolbar-filters">
                    <label htmlFor="admin-user-search" className="sr-only">
                      Tìm kiếm người dùng theo tài khoản hoặc họ tên
                    </label>
                    <input
                      id="admin-user-search"
                      type="search"
                      className="toolbar-input"
                      placeholder="Tìm theo tên đăng nhập hoặc họ tên..."
                      value={userSearch}
                      onChange={(event) => setUserSearch(event.target.value)}
                    />
                  </div>
                </div>

                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Tài khoản</th>
                        <th>Họ và tên</th>
                        <th>Vai trò</th>
                        <th>Ngày tạo</th>
                        <th>Phân quyền / Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="table-empty-cell">
                            Không tìm thấy tài khoản nào phù hợp.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((item) => {
                          const viewRole = fromBackendRole(item.role);
                          const isSelf = currentUser?.username && currentUser.username === item.username;
                          return (
                            <tr key={item.user_id}>
                              <td className="mono">{item.user_id}</td>
                              <td className="cell-strong mono">
                                {item.username} {isSelf ? <span className="badge badge-neutral">Bạn</span> : null}
                              </td>
                              <td>{item.full_name || '—'}</td>
                              <td>
                                <span className={`badge ${viewRole === 'admin' ? 'badge-info' : 'badge-success'}`}>
                                  {viewRole === 'admin' ? 'admin' : 'staff'}
                                </span>
                              </td>
                              <td className="mono">{formatDate(item.created_at)}</td>
                              <td>
                                <div className="btn-row">
                                  <select
                                    aria-label={`Vai trò của ${item.username}`}
                                    className="inline-select"
                                    value={viewRole}
                                    onChange={(event) => handleChangeRole(item.user_id, event.target.value)}
                                    disabled={isWorking}
                                  >
                                    <option value="admin">admin</option>
                                    <option value="staff">staff</option>
                                  </select>
                                  <button
                                    type="button"
                                    className="btn btn-danger-soft btn-sm"
                                    onClick={() => requestDeleteUser(item)}
                                    disabled={isWorking || isSelf}
                                    title={isSelf ? 'Không thể tự xóa tài khoản đang đăng nhập' : undefined}
                                  >
                                    Xóa
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card">
                <div className="card-title-group">
                  <h2>Cấp tài khoản mới</h2>
                  <p className="card-subtitle">Chỉ quản trị viên đã xác thực mới được tạo tài khoản nội bộ.</p>
                </div>

                <form className="form-grid" onSubmit={handleRegisterUser}>
                  <div className="field full">
                    <label htmlFor="reg-full-name">Họ và tên</label>
                    <input
                      id="reg-full-name"
                      placeholder="Ví dụ: Nguyễn Minh Anh"
                      value={registerForm.full_name}
                      onChange={(event) => setRegisterForm((prev) => ({ ...prev, full_name: event.target.value }))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="reg-username">Tên đăng nhập</label>
                    <input
                      id="reg-username"
                      autoComplete="off"
                      placeholder="Ví dụ: minhanh_kho"
                      value={registerForm.username}
                      onChange={(event) => setRegisterForm((prev) => ({ ...prev, username: event.target.value }))}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="reg-password">Mật khẩu ban đầu</label>
                    <input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      value={registerForm.password}
                      onChange={(event) => setRegisterForm((prev) => ({ ...prev, password: event.target.value }))}
                      required
                    />
                  </div>
                  <div className="field full">
                    <label htmlFor="reg-role">Vai trò được cấp</label>
                    <select
                      id="reg-role"
                      value={registerForm.role}
                      onChange={(event) => setRegisterForm((prev) => ({ ...prev, role: event.target.value }))}
                    >
                      <option value="staff">staff — Nhân viên vận hành kho</option>
                      <option value="admin">admin — Quản trị hệ thống</option>
                    </select>
                  </div>

                  <div className="field full btn-row">
                    <button type="submit" className="btn btn-primary" disabled={isWorking}>
                      {isWorking ? 'Đang tạo...' : 'Tạo tài khoản mới'}
                    </button>
                  </div>
                </form>
              </section>
            </div>
          </>
        )}

        {!isInitialLoading && activeTab === 'categories' && (
          <div className="split-grid">
            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <h2>Danh mục hàng hóa hiện có</h2>
                  <p className="card-subtitle">Các nhóm sản phẩm chuẩn hóa cho quá trình nhập kho và kiểm kê.</p>
                </div>
                <span className="toolbar-meta">
                  {filteredCategories.length} / {categories.length} danh mục
                </span>
              </div>

              <div className="toolbar">
                <div className="toolbar-filters">
                  <label htmlFor="admin-category-search" className="sr-only">
                    Tìm kiếm danh mục hàng hóa
                  </label>
                  <input
                    id="admin-category-search"
                    type="search"
                    className="toolbar-input"
                    placeholder="Tìm theo tên hoặc mô tả danh mục..."
                    value={categorySearch}
                    onChange={(event) => setCategorySearch(event.target.value)}
                  />
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table compact">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Tên danh mục</th>
                      <th>Mô tả</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCategories.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="table-empty-cell">
                          {categories.length === 0
                            ? 'Chưa có danh mục hàng hóa nào. Hãy thêm danh mục mới ở biểu mẫu bên cạnh.'
                            : 'Không tìm thấy danh mục phù hợp từ khóa.'}
                        </td>
                      </tr>
                    ) : (
                      filteredCategories.map((item) => (
                        <tr key={item.category_id}>
                          <td className="mono">{item.category_id}</td>
                          <td className="cell-strong">{item.category_name}</td>
                          <td className="cell-muted">{item.description || '—'}</td>
                          <td>
                            <div className="btn-row">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleEditCategory(item)}
                                disabled={isWorking}
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-soft btn-sm"
                                onClick={() => requestDeleteCategory(item)}
                                disabled={isWorking}
                              >
                                Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="card-title-group">
                <h2>{editingCategoryId ? `Cập nhật danh mục #${editingCategoryId}` : 'Thêm danh mục mới'}</h2>
                <p className="card-subtitle">
                  {editingCategoryId
                    ? 'Đang chỉnh sửa danh mục đã chọn; nhấn Hủy để quay lại chế độ tạo mới.'
                    : 'Tên danh mục nên rõ ràng để nhân viên dễ ánh xạ khi import CSV/Excel.'}
                </p>
              </div>

              <form className="form-grid" onSubmit={handleSaveCategory}>
                <div className="field full">
                  <label htmlFor="cat-name">Tên danh mục</label>
                  <input
                    id="cat-name"
                    placeholder="Ví dụ: Giảm đau - Hạ sốt"
                    value={categoryForm.category_name}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, category_name: event.target.value }))}
                    required
                  />
                </div>
                <div className="field full">
                  <label htmlFor="cat-desc">Mô tả phân nhóm</label>
                  <textarea
                    id="cat-desc"
                    placeholder="Ghi chú phạm vi sản phẩm thuộc nhóm danh mục này..."
                    value={categoryForm.description}
                    onChange={(event) => setCategoryForm((prev) => ({ ...prev, description: event.target.value }))}
                  />
                </div>

                <div className="field full btn-row">
                  <button type="submit" className="btn btn-primary" disabled={isWorking}>
                    {editingCategoryId ? 'Lưu thay đổi' : 'Thêm danh mục'}
                  </button>
                  {editingCategoryId ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setEditingCategoryId(null);
                        setCategoryForm({ category_name: '', description: '' });
                      }}
                    >
                      Hủy chỉnh sửa
                    </button>
                  ) : null}
                </div>
              </form>
            </section>
          </div>
        )}

        {!isInitialLoading && activeTab === 'stats' && (
          <>
            <section className="kpi-grid" aria-label="Chỉ số vận hành hệ thống">
              <article className={`kpi-card ${summary.stats.expiring_products > 0 ? 'urgency-danger' : 'urgency-brand'}`}>
                <div className="kpi-head">
                  <h2 className="kpi-label">Sắp hết hạn (≤ 30 ngày)</h2>
                  <span className={`kpi-tag ${summary.stats.expiring_products > 0 ? 'tag-danger' : ''}`}>Cảnh báo</span>
                </div>
                <p className="kpi-value">{summary.stats.expiring_products}</p>
                <p className="kpi-note">Mặt hàng đang còn tồn và hạn dùng trong 30 ngày tới.</p>
              </article>

              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Lượt nhập kho trong tuần</h2>
                  <span className="kpi-tag">Ghi nhận DB</span>
                </div>
                <p className="kpi-value">{summary.stats.new_orders}</p>
                <p className="kpi-note">Số bản ghi trong history_import tuần hiện tại (không phải đơn bán lẻ POS).</p>
              </article>

              <article className="kpi-card urgency-brand">
                <div className="kpi-head">
                  <h2 className="kpi-label">Tổng nhập trong tháng</h2>
                  <span className="kpi-tag">Thực nhập</span>
                </div>
                <p className="kpi-value">{Number(summary.stats.monthly_import || 0).toLocaleString('vi-VN')}</p>
                <p className="kpi-note">Tổng đơn vị hàng hóa ghi nhận nhập kho tháng này.</p>
              </article>

              <article className="kpi-card urgency-info">
                <div className="kpi-head">
                  <h2 className="kpi-label">Tổng xuất kho ước tính</h2>
                  <span className="kpi-tag tag-estimate">Ước tính</span>
                </div>
                <p className="kpi-value">{totalEstimatedExported.toLocaleString('vi-VN')}</p>
                <p className="kpi-note">Suy ra từ tổng nhập trừ tồn hiện tại; tách biệt với doanh thu bán lẻ thực tế.</p>
              </article>
            </section>

            <section className="card">
              <div className="card-header">
                <div className="card-title-group">
                  <h2>Biến động nhập kho 7 ngày gần nhất</h2>
                  <p className="card-subtitle">Dữ liệu tổng hợp trực tiếp từ lịch sử nhập kho trong cơ sở dữ liệu.</p>
                </div>
                <span className="badge badge-neutral">7 ngày</span>
              </div>

              <SalesChart
                labels={summary.chart?.labels || []}
                values={summary.chart?.values || []}
                label={summary.chart?.label || 'Số lượng nhập kho theo ngày'}
              />
            </section>

            <div className="split-even">
              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Cảnh báo hạn dùng (≤ 90 ngày)</h2>
                    <p className="card-subtitle">Các lô hàng cần phối hợp với nhân viên kho để kiểm tra FEFO.</p>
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
                            Không có cảnh báo hạn dùng trong 90 ngày tới.
                          </td>
                        </tr>
                      ) : (
                        (summary.expiry_alerts || []).map((item) => (
                          <tr key={`expiry-${item.product_id}-${item.expiry_date}`}>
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

              <section className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <h2>Cảnh báo tồn kho thấp / hết hàng</h2>
                    <p className="card-subtitle">Ngưỡng cảnh báo: tồn hiện tại ≤ {LOW_STOCK_THRESHOLD} đơn vị.</p>
                  </div>
                  <span className={`badge ${lowStockRows.length > 0 ? 'badge-danger' : 'badge-success'}`}>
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
                        <th>Cảnh báo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lowStockRows.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="table-empty-cell">
                            Không có sản phẩm nào dưới ngưỡng tồn kho tối thiểu.
                          </td>
                        </tr>
                      ) : (
                        lowStockRows.map((item) => (
                          <tr key={`admin-low-${item.product_id}`}>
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
            </div>
          </>
        )}

        {!isInitialLoading && activeTab === 'backup' && (
          <div className="split-grid">
            <section className="card">
              <div className="card-title-group">
                <h2>Sao lưu và khôi phục dữ liệu (JSON)</h2>
                <p className="card-subtitle">
                  Sao lưu xuất toàn bộ danh mục, sản phẩm, người dùng và thống kê hiện tại thành tệp JSON. Khôi phục sẽ đồng bộ lại các bản ghi từ tệp JSON đã lưu.
                </p>
              </div>

              <div className="callout callout-warning">
                <strong>Cảnh báo thao tác khôi phục:</strong> Sản phẩm trùng <span className="mono">product_code</span> sẽ được cập nhật theo bản sao lưu; tài khoản chưa tồn tại trong CSDL sẽ được khởi tạo với mật khẩu tạm <span className="mono">Restore@123</span>. Hãy tải một bản sao lưu mới trước khi tiến hành khôi phục.
              </div>

              <div className="card-subtle">
                <div className="field">
                  <label htmlFor="admin-backup-file">Chọn tệp sao lưu (.json)</label>
                  <div className="file-input-box">
                    <input
                      id="admin-backup-file"
                      type="file"
                      accept="application/json,.json"
                      onChange={(event) => setBackupFile(event.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={requestRestore}
                      disabled={isWorking || !backupFile}
                    >
                      Khôi phục dữ liệu
                    </button>
                  </div>
                  <p className="field-hint">
                    {backupFile ? `Đã chọn tệp: ${backupFile.name}` : 'Chưa có tệp sao lưu nào được chọn.'}
                  </p>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-title-group">
                <h2>Quy mô dữ liệu hiện tại</h2>
                <p className="card-subtitle">Số lượng bản ghi đang lưu trong hệ thống trước khi sao lưu hoặc khôi phục.</p>
              </div>

              <div className="table-wrap">
                <table className="data-table compact">
                  <thead>
                    <tr>
                      <th>Phân hệ dữ liệu</th>
                      <th className="num">Số bản ghi</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="cell-strong">Tài khoản người dùng</td>
                      <td className="num mono">{users.length.toLocaleString('vi-VN')}</td>
                    </tr>
                    <tr>
                      <td className="cell-strong">Danh mục hàng hóa</td>
                      <td className="num mono">{categories.length.toLocaleString('vi-VN')}</td>
                    </tr>
                    <tr>
                      <td className="cell-strong">Sản phẩm đang hoạt động</td>
                      <td className="num mono">{products.length.toLocaleString('vi-VN')}</td>
                    </tr>
                    <tr>
                      <td className="cell-strong">Bản ghi lịch sử nhập kho</td>
                      <td className="num mono">{importHistory.length.toLocaleString('vi-VN')}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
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

      {confirmAction && (
        <div
          className="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirmAction(null);
          }}
        >
          <div className="modal-box modal-sm">
            <div className="modal-header-bar">
              <div>
                <h2 id="admin-confirm-title">{confirmAction.title}</h2>
              </div>
            </div>
            <p style={{ margin: 0, color: 'var(--ink-700)', lineHeight: 1.55 }}>{confirmAction.description}</p>
            <div className="modal-footer-bar">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmAction(null)}>
                Hủy bỏ
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={confirmAction.onConfirm}
                disabled={isWorking}
              >
                {isWorking ? 'Đang xử lý...' : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminWorkspace;
