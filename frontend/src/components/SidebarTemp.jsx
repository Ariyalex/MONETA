import { LayoutDashboard, Network, BrainCircuit, AlertTriangle, X, Activity, Siren } from "lucide-react";

const menuItems = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "targets", label: "Network Targets", icon: Network },
  { id: "incidents", label: "Incidents", icon: AlertTriangle },
  { id: "anomalies", label: "Anomalies", icon: BrainCircuit },
  { id: "log-detection", label: "Log Detection", icon: Siren },
];

function Sidebar({ activePage, setActivePage, isOpen, onClose, user }) {
  const initials = (user?.username || "User").slice(0, 2).toUpperCase();
  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose}></div>}

      <aside className={`sidebar ${isOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <div className="brand-logo">
            <Activity size={23} />
          </div>

          <div className="brand-info">
            <h2>MONETA</h2>
            <span>NETWORK INTELLIGENCE</span>
          </div>

          <button className="close-sidebar" onClick={onClose} aria-label="Close navigation menu" type="button">
            <X size={21} />
          </button>
        </div>

        <div className="workspace-box">
          <span className="workspace-indicator"></span>

          <div>
            <h4>PROD-NOC-01</h4>
            <p>Production environment</p>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <nav className="sidebar-nav">
          {menuItems.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activePage === item.id ? "active" : ""}`}
                onClick={() => {
                  setActivePage(item.id);
                  onClose();
                }}
              >
                <Icon size={19} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="engine-card">
            <div className="engine-status">
              <span></span>
              TELEMETRY ENGINE
            </div>

            <h4>All services operational</h4>
            <p>Version 4.18.2</p>
          </div>

          <div className="sidebar-profile">
            <div className="profile-avatar">{initials}</div>

            <div>
              <h4>{user?.username || "User"}</h4>
              <p>Signed in</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
