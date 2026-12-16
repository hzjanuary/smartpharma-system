import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';

const Sidebar = ({
  title = 'SmartPharma Operations',
  subtitle = '',
  roleLabel = '',
  roleTone = 'staff',
  menuItems = [],
  onLogout,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const handleSelectItem = (callback) => {
    setMobileOpen(false);
    if (typeof callback === 'function') {
      callback();
    }
  };

  return (
    <header className="ops-topbar">
      <div className="ops-topbar-inner">
        <div className="ops-brand-group">
          <span className="ops-brand-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.7" />
              <path d="M12 7V17M7 12H17" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </span>
          <div className="ops-brand-text">
            <span className="ops-brand-title">{title}</span>
            {roleLabel ? (
              <span className={`ops-role-pill ops-role-${roleTone}`}>{roleLabel}</span>
            ) : null}
          </div>
        </div>

        <nav className="ops-nav-desktop" aria-label="Điều hướng chính">
          {menuItems.map((item) => {
            if (item.to) {
              return (
                <NavLink
                  key={item.key}
                  to={item.to}
                  className={({ isActive }) => `ops-nav-link ${isActive ? 'active' : ''}`}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge !== null ? (
                    <span className={`ops-nav-badge ${item.badgeTone ? `tone-${item.badgeTone}` : ''}`}>
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                className={`ops-nav-link ${item.active ? 'active' : ''}`}
                aria-current={item.active ? 'page' : undefined}
                onClick={() => handleSelectItem(item.onClick)}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge !== null ? (
                  <span className={`ops-nav-badge ${item.badgeTone ? `tone-${item.badgeTone}` : ''}`}>
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="ops-topbar-right">
          {subtitle ? <span className="ops-user-chip">{subtitle}</span> : null}
          {onLogout && <button type="button" className="ops-logout-btn" onClick={onLogout}>
            Đăng xuất
          </button>}
          <button
            type="button"
            className="ops-mobile-toggle"
            aria-expanded={mobileOpen}
            aria-controls="ops-mobile-nav"
            aria-label={mobileOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {mobileOpen ? (
                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              ) : (
                <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <nav id="ops-mobile-nav" className="ops-nav-mobile" aria-label="Menu di động">
          <div className="ops-nav-mobile-list">
            {menuItems.map((item) => {
              if (item.to) {
                return (
                  <NavLink
                    key={`mobile-${item.key}`}
                    to={item.to}
                    className={({ isActive }) => `ops-mobile-link ${isActive ? 'active' : ''}`}
                    onClick={() => setMobileOpen(false)}
                  >
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge !== null ? (
                      <span className={`ops-nav-badge ${item.badgeTone ? `tone-${item.badgeTone}` : ''}`}>
                        {item.badge}
                      </span>
                    ) : null}
                  </NavLink>
                );
              }

              return (
                <button
                  key={`mobile-${item.key}`}
                  type="button"
                  className={`ops-mobile-link ${item.active ? 'active' : ''}`}
                  aria-current={item.active ? 'page' : undefined}
                  onClick={() => handleSelectItem(item.onClick)}
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge !== null ? (
                    <span className={`ops-nav-badge ${item.badgeTone ? `tone-${item.badgeTone}` : ''}`}>
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="ops-nav-mobile-footer">
            {subtitle ? <span className="ops-mobile-user">{subtitle}</span> : null}
            {onLogout && <button
              type="button"
              className="ops-mobile-logout"
              onClick={() => {
                setMobileOpen(false);
                if (onLogout) onLogout();
              }}
            >
              Đăng xuất hệ thống
            </button>}
          </div>
        </nav>
      ) : null}
    </header>
  );
};

export default Sidebar;
