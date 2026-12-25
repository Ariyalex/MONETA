import {
  Brain,
  HardDrives,
  Pulse,
  SquaresFour,
  TerminalWindow,
  Warning,
  X,
} from "@phosphor-icons/react";

const MENU_ITEMS = [
  { id: "overview", label: "Overview", icon: SquaresFour },
  { id: "targets", label: "Network Targets", icon: HardDrives },
  { id: "incidents", label: "Incidents", icon: Warning },
  { id: "anomalies", label: "AI Anomalies", icon: Brain },
  { id: "log-detection", label: "Log Detection", icon: TerminalWindow },
];

function Sidebar({
  activePage,
  setActivePage,
  isOpen,
  onClose,
  user,
  targetCount = 0,
  prometheusConnected = false,
}) {
  const initials = (user?.username || "User").slice(0, 2).toUpperCase();

  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}

      <aside className={`sidebar ${isOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Pulse size={18} weight="bold" />
          </div>

          <div className="brand-info">
            <span className="brand-title">MONETA</span>
            <span className="brand-sub">Network Telemetry</span>
          </div>

          <button
            className="close-sidebar"
            onClick={onClose}
            aria-label="Tutup menu navigasi"
            type="button"
          >
            <X size={18} weight="regular" />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Menu utama">
          {MENU_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activePage === item.id ||
              (activePage === "target-detail" && item.id === "targets") ||
              (activePage === "incident-detail" && item.id === "incidents");
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${isActive ? "active" : ""}`}
                onClick={() => {
                  setActivePage(item.id);
                  onClose();
                }}
              >
                <Icon size={18} weight={isActive ? "fill" : "regular"} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="telemetry-status-box">
            <div className="telemetry-status-row">
              <span className={`status-dot ${prometheusConnected ? "up" : "down"}`} />
              <span>{prometheusConnected ? "Prometheus Aktif" : "Prometheus Terputus"}</span>
            </div>
            <p>{targetCount} endpoint terpantau</p>
          </div>

          <div className="sidebar-profile">
            <div className="profile-avatar">{initials}</div>
            <div>
              <strong>{user?.username || "Admin"}</strong>
              <span>Administrator</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
