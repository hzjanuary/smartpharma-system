import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './Login.css';
import { saveSessionUser } from '../utils/session';
import { BACKEND_URL } from '../utils/api';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const navigate = useNavigate();

  const handleLogin = async (event) => {
    event.preventDefault();
    const trimmedUsername = username.trim();

    if (!trimmedUsername || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username: trimmedUsername, password }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        saveSessionUser(data.user);
        const redirectPath = data?.user?.role === 'manager' ? '/admin' : '/staff';
        navigate(redirectPath);
      } else {
        setErrorMsg(data.message || 'Thông tin đăng nhập không chính xác.');
      }
    } catch {
      setErrorMsg('Không thể kết nối đến máy chủ xác thực. Vui lòng thử lại sau.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <a href="#login-form" className="skip-link">
        Chuyển đến biểu mẫu đăng nhập
      </a>

      <section className="login-editorial" aria-label="Giới thiệu hệ thống vận hành kho dược">
        <div className="login-editorial-inner">
          <header className="login-brand-bar">
            <span className="login-brand-mark" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.6" />
                <path d="M12 7V17M7 12H17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </span>
            <div>
              <span className="login-brand-name">SmartPharma Operations</span>
              <span className="login-brand-meta">Vận hành kho nhà thuốc</span>
            </div>
          </header>

          <div className="login-editorial-copy">
            <p className="login-editorial-kicker">Sổ kho nội bộ · Điều phối theo hạn dùng</p>
            <h1>
              Kho dược gọn gàng. Hạn dùng rõ ràng.
            </h1>
            <p className="login-editorial-lead">
              Không gian làm việc nội bộ dành cho quản trị viên và nhân viên kho nhà thuốc bán lẻ:
              theo dõi nhập xuất hàng loạt, cảnh báo tồn thấp và đối chiếu gợi ý FEFO trước khi xuất kho.
            </p>
          </div>

          <figure className="login-diagram" aria-label="Minh họa sơ đồ phân tầng hạn dùng FEFO">
            <svg
              className="login-diagram-svg"
              viewBox="0 0 460 176"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              role="img"
              aria-labelledby="fefo-diagram-title"
            >
              <title id="fefo-diagram-title">Sơ đồ minh họa phân tầng cảnh báo hạn dùng FEFO</title>
              <rect x="1" y="1" width="458" height="174" rx="10" fill="#163029" stroke="#284c42" />
              <line x1="20" y1="42" x2="440" y2="42" stroke="#24453c" />
              <text x="20" y="27" fill="#a8c9be" fontSize="11" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                FEFO PRIORITY LEDGER · MINH HỌA QUY TẮC
              </text>
              <text x="352" y="27" fill="#7fa89b" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                CHỈ GỢI Ý
              </text>

              {/* Row 1 - High urgency */}
              <rect x="20" y="56" width="420" height="30" rx="6" fill="#1c3a32" stroke="#2e564b" />
              <circle cx="36" cy="71" r="4.5" fill="#e86f78" />
              <text x="50" y="75" fill="#edf5f2" fontSize="11.5" fontFamily="IBM Plex Mono, monospace">
                #01 · SKU mẫu A-14
              </text>
              <text x="205" y="75" fill="#c7ddd5" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                0–30 ngày · Ưu tiên xuất trước
              </text>
              <rect x="374" y="62" width="54" height="18" rx="9" fill="#522127" />
              <text x="401" y="74.5" textAnchor="middle" fill="#ffc2c7" fontSize="10" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                HIGH
              </text>

              {/* Row 2 - Medium urgency */}
              <rect x="20" y="94" width="420" height="30" rx="6" fill="#19352e" stroke="#294d43" />
              <circle cx="36" cy="109" r="4.5" fill="#e4a948" />
              <text x="50" y="113" fill="#edf5f2" fontSize="11.5" fontFamily="IBM Plex Mono, monospace">
                #02 · SKU mẫu B-08
              </text>
              <text x="205" y="113" fill="#c7ddd5" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                31–90 ngày · Theo dõi
              </text>
              <rect x="366" y="100" width="62" height="18" rx="9" fill="#4b3818" />
              <text x="397" y="112.5" textAnchor="middle" fill="#f9d89c" fontSize="10" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                MEDIUM
              </text>

              {/* Row 3 - Low urgency */}
              <rect x="20" y="132" width="420" height="30" rx="6" fill="#163029" stroke="#25473e" />
              <circle cx="36" cy="147" r="4.5" fill="#6bc79e" />
              <text x="50" y="151" fill="#edf5f2" fontSize="11.5" fontFamily="IBM Plex Mono, monospace">
                #03 · SKU mẫu C-22
              </text>
              <text x="205" y="151" fill="#c7ddd5" fontSize="11" fontFamily="Be Vietnam Pro, sans-serif">
                &gt; 90 ngày · Tồn kho ổn định
              </text>
              <rect x="374" y="138" width="54" height="18" rx="9" fill="#1d4939" />
              <text x="401" y="150.5" textAnchor="middle" fill="#b4ebd0" fontSize="10" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
                LOW
              </text>
            </svg>
            <figcaption className="login-diagram-caption">
              Sơ đồ minh họa phân loại ngưỡng hạn dùng (dữ liệu giả lập). Thao tác xuất kho luôn do nhân viên xác nhận thủ công.
            </figcaption>
          </figure>

          <dl className="login-pillars">
            <div>
              <dt>FEFO xác định</dt>
              <dd>Xếp hạng mặt hàng theo ngày còn lại; gợi ý tham khảo tách biệt với thao tác trừ tồn kho.</dd>
            </div>
            <div>
              <dt>Phân tách vai trò</dt>
              <dd>Tự động điều hướng phiên làm việc vào không gian Admin hoặc Staff theo quyền tài khoản.</dd>
            </div>
            <div>
              <dt>Số liệu minh bạch</dt>
              <dd>Phân biệt rõ phiếu nhập ghi nhận trong CSDL với sản lượng xuất kho ước tính.</dd>
            </div>
          </dl>
        </div>
      </section>

      <main className="login-form-pane">
        <div className="login-card" id="login-form">
          <div className="login-card-header">
            <span className="login-card-badge">Xác thực phiên làm việc</span>
            <h2>Đăng nhập hệ thống</h2>
            <p className="login-subtitle">
              Sử dụng tài khoản nội bộ được cấp để truy cập bảng điều khiển quản trị hoặc vận hành kho.
            </p>
          </div>

          <form className="login-form" onSubmit={handleLogin} noValidate>
            <div className="login-field">
              <label htmlFor="login-username">Tên đăng nhập</label>
              <input
                id="login-username"
                name="username"
                type="text"
                autoComplete="username"
                placeholder="Nhập tên tài khoản nội bộ"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                disabled={isLoading}
                required
              />
            </div>

            <div className="login-field">
              <label htmlFor="login-password">Mật khẩu</label>
              <div className="login-password-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Nhập mật khẩu"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  disabled={isLoading}
                  required
                />
                <button
                  type="button"
                  className="login-toggle-pw"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? 'Ẩn' : 'Hiện'}
                </button>
              </div>
            </div>

            {errorMsg ? (
              <div className="login-error" role="alert">
                {errorMsg}
              </div>
            ) : null}

            <button type="submit" className="login-submit" disabled={isLoading}>
              {isLoading ? 'Đang xác thực phiên...' : 'Đăng nhập vào hệ thống'}
            </button>
          </form>

          <footer className="login-card-footer">
            <p>
              Không hỗ trợ tự đăng ký công khai. Liên hệ quản trị viên nhà thuốc nếu cần cấp mới hoặc phân quyền tài khoản.
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
};

export default Login;
