import { useState, useRef, useEffect } from "react";
import { Menu, Bell, ChevronRight, LogOut, User, ChevronDown } from "lucide-react";

function Header({ onMenuClick, activePage, onNavigate, user, onLogout }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef(null);

  const initials = (user?.username || "User").slice(0, 2).toUpperCase();
  const pageNames = {
    overview: "Overview",
    targets: "Network Targets",
    incidents: "Incidents",
    anomalies: "AI Anomalies",
    "log-detection": "Log Detection",
    "add-target": "Add Network Target",
    "add-incident": "Create Incident",
    profile: "Profile",
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleOpenProfile = () => {
    setMenuOpen(false);
    if (onNavigate) {
      onNavigate("profile");
    }
  };

  const handleLogoutClick = () => {
    setMenuOpen(false);
    onLogout();
  };

  return (
    <header className="header">
      <div className="header-left">
        <button className="menu-button" onClick={onMenuClick} aria-label="Open navigation menu" type="button">
          <Menu size={23} />
        </button>

        <div className="breadcrumb">
          <span>Workspace</span>
          <ChevronRight size={15} />
          <strong>{pageNames[activePage] || "Overview"}</strong>
        </div>
      </div>

      <div className="header-right">
        <div className="live-indicator">
          <span></span>
          SYSTEM LIVE
        </div>

        <button className="notification-button" type="button">
          <Bell size={20} />
          <span></span>
        </button>

        <div className="profile-dropdown" ref={dropdownRef}>
          <button type="button" className="header-profile" onClick={() => setMenuOpen((prev) => !prev)} aria-expanded={menuOpen} aria-haspopup="menu">
            <div className="profile-avatar">{initials}</div>

            <div>
              <h4>{user?.username || "User"}</h4>
              <p>Signed in</p>
            </div>

            <ChevronDown size={16} />
          </button>

          {menuOpen && (
            <div className="profile-menu" role="menu">
              <button type="button" className="profile-menu-item" role="menuitem" onClick={handleOpenProfile}>
                <User size={16} />
                <span>Profile</span>
              </button>

              <button type="button" className="profile-menu-item danger" role="menuitem" onClick={handleLogoutClick}>
                <LogOut size={16} />
                <span>Logout</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
