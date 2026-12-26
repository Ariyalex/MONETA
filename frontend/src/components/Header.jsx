import { Fragment, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellSlash,
  CaretDown,
  CaretRight,
  List,
  SignOut,
  UserCircle,
} from "@phosphor-icons/react";
import { buildTargetPath, getPagePath } from "../utils/routes";

const getBreadcrumbItems = (activePage, route) => {
  switch (activePage) {
    case "targets":
      return [{ label: "Network Targets" }];
    case "target-detail":
      return [
        { label: "Network Targets", path: getPagePath("targets") },
        { label: "Detail Target" },
      ];
    case "incidents":
      return [{ label: "Incidents" }];
    case "incident-detail":
      if (route?.targetId) {
        return [
          { label: "Network Targets", path: getPagePath("targets") },
          { label: "Detail Target", path: buildTargetPath(route.targetId) },
          { label: "Detail Insiden" },
        ];
      }
      return [
        { label: "Incidents", path: getPagePath("incidents") },
        { label: "Detail Insiden" },
      ];
    case "anomalies":
      return [{ label: "AI Anomalies" }];
    case "log-detection":
      return [{ label: "Log Detection" }];
    case "add-target":
      return [
        { label: "Network Targets", path: getPagePath("targets") },
        { label: "Tambah Target" },
      ];
    case "profile":
      return [{ label: "Profil Akun" }];
    default:
      return [{ label: "Overview" }];
  }
};

function Header({
  onMenuClick,
  activePage,
  route,
  prometheusConnected,
  onNavigate,
  onSelectPage,
  user,
  onLogout,
  notifications = [],
  notificationsEnabled = true,
  onToggleNotifications,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const dropdownRef = useRef(null);
  const notifRef = useRef(null);

  const initials = (user?.username || "User").slice(0, 2).toUpperCase();

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleOpenProfile = () => {
    setMenuOpen(false);
    onNavigate?.("profile");
  };

  const handleLogoutClick = () => {
    setMenuOpen(false);
    onLogout();
  };

  const handleOpenNotification = (item) => {
    setNotifOpen(false);
    onSelectPage?.(item.page);
  };

  const handleBreadcrumbClick = (event, path) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onSelectPage?.(path);
  };

  const breadcrumbItems = getBreadcrumbItems(activePage, route);
  const visibleNotifications = notificationsEnabled ? notifications : [];

  return (
    <header className="header">
      <div className="header-left">
        <button
          className="menu-button"
          onClick={onMenuClick}
          aria-label="Buka menu navigasi"
          type="button"
        >
          <List size={20} weight="regular" />
        </button>

        <nav className="breadcrumb" aria-label="Navigasi halaman">
          <a
            href="/"
            onClick={(event) => handleBreadcrumbClick(event, "/")}
          >
            MONETA
          </a>
          {breadcrumbItems.map((item, index) => {
            const isCurrent = index === breadcrumbItems.length - 1;
            return (
              <Fragment key={`${item.label}-${index}`}>
                <CaretRight size={13} weight="regular" aria-hidden="true" />
                {item.path && !isCurrent ? (
                  <a
                    href={item.path}
                    onClick={(event) => handleBreadcrumbClick(event, item.path)}
                  >
                    {item.label}
                  </a>
                ) : (
                  <strong aria-current={isCurrent ? "page" : undefined}>
                    {item.label}
                  </strong>
                )}
              </Fragment>
            );
          })}
        </nav>
      </div>

      <div className="header-right">
        <div className={`telemetry-pill ${prometheusConnected ? "connected" : "offline"}`}>
          <span className="status-dot" />
          <span>{prometheusConnected ? "Prometheus Terhubung" : "Prometheus Terputus"}</span>
        </div>

        <div className="notification-wrapper" ref={notifRef}>
          <button
            className={`icon-button ${notificationsEnabled ? "" : "muted"}`}
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            aria-label={notificationsEnabled ? "Notifikasi aktif" : "Notifikasi nonaktif"}
            aria-expanded={notifOpen}
            aria-haspopup="dialog"
          >
            {notificationsEnabled ? (
              <Bell size={18} weight="regular" />
            ) : (
              <BellSlash size={18} weight="regular" />
            )}
            {visibleNotifications.length > 0 && <span className="notif-badge-dot" />}
          </button>

          {notifOpen && (
            <div className="popover-panel notification-panel" role="dialog" aria-label="Notifikasi">
              <div className="notification-panel-header">
                <div>
                  <h4>Notifikasi</h4>
                  <p>
                    {notificationsEnabled
                      ? `${visibleNotifications.length} item perlu perhatian`
                      : "Notifikasi dimatikan"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notificationsEnabled}
                  aria-label="Aktifkan atau matikan notifikasi"
                  className={`notification-switch ${notificationsEnabled ? "on" : ""}`}
                  onClick={() => onToggleNotifications?.()}
                />
              </div>

              {notificationsEnabled ? (
                <div className="notification-list">
                  {visibleNotifications.map((item) => (
                    <button
                      type="button"
                      className="notification-item"
                      key={item.key}
                      onClick={() => handleOpenNotification(item)}
                    >
                      <div className="notification-item-top">
                        <strong>{item.title}</strong>
                        <span className={`notification-kind ${item.kind}`}>
                          {item.kind === "incident" ? "Insiden" : "Anomali"}
                        </span>
                      </div>
                      <p>
                        {item.target} · {item.detail}
                      </p>
                    </button>
                  ))}
                  {visibleNotifications.length === 0 && (
                    <div className="notification-empty">Tidak ada notifikasi baru.</div>
                  )}
                </div>
              ) : (
                <div className="notification-empty">
                  Aktifkan saklar untuk menampilkan notifikasi insiden dan anomali.
                </div>
              )}
            </div>
          )}
        </div>

        <div className="profile-dropdown" ref={dropdownRef}>
          <button
            type="button"
            className="header-profile"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
          >
            <div className="profile-avatar">{initials}</div>
            <span className="profile-name">{user?.username || "Admin"}</span>
            <CaretDown size={14} weight="regular" />
          </button>

          {menuOpen && (
            <div className="popover-panel profile-menu" role="menu">
              <button
                type="button"
                className="profile-menu-item"
                role="menuitem"
                onClick={handleOpenProfile}
              >
                <UserCircle size={16} weight="regular" />
                <span>Profil Akun</span>
              </button>

              <button
                type="button"
                className="profile-menu-item danger"
                role="menuitem"
                onClick={handleLogoutClick}
              >
                <SignOut size={16} weight="regular" />
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
