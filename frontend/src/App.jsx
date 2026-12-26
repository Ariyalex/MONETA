import { useCallback, useEffect, useState } from "react";
import Sidebar from "./components/SidebarTemp";
import Header from "./components/Header";
import Dashboard from "./pages/Dashboard";
import NetworkTargets from "./pages/NetworkTargets";
import TargetDetail from "./pages/TargetDetail";
import IncidentDetail from "./pages/IncidentDetail";
import AIAnomalies from "./pages/AIAnomalies";
import Incidents from "./pages/Incidents";
import LogDetection from "./pages/LogDetection";
import AddTarget from "./pages/AddTarget";
import Profile from "./pages/Myprofile";
import Login from "./pages/Login";
import { getCurrentUser, login, logout } from "./services/authService";
import { getDashboardSummary } from "./services/dashboardService";
import {
  createMonitoringTarget,
  deleteMonitoringTarget,
  getMonitoringTargetsWithMeta,
  updateMonitoringTarget,
  updateMonitoringTargetStatus,
} from "./services/monitoringTargetService";
import { addIncidentNote, getIncidents, updateIncidentStatus } from "./services/incidentService";
import { getAnomalies } from "./services/detectionResultService";
import { checkPrometheusReady } from "./services/prometheusService";
import {
  buildIncidentPath,
  buildTargetPath,
  getPagePath,
  parseRoute,
} from "./utils/routes";

const getErrorMessage = (error) =>
  error?.response?.data?.message || error?.message || "Terjadi kesalahan saat menghubungi API.";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("id-ID");
};

const titleCase = (value = "") =>
  value
    .toLowerCase()
    .replace(/(^|_)\w/g, (letter) => letter.replace("_", " ").toUpperCase());

const normalizeTarget = (target) => ({
  ...target,
  type: target.probeType || target.type,
  status: target.isActive ? "Active" : "Paused",
});

const normalizeIncident = (incident) => ({
  ...incident,
  apiStatus: incident.status,
  status: titleCase(incident.status),
  priority: titleCase(incident.severity),
  target: incident.target?.name || incident.targetName || incident.targetAddress || "—",
  created: formatDate(incident.firstSeenAt || incident.createdAt),
  assignee: "—",
});

const normalizeAnomaly = (result) => {
  const score = result.anomalyScore;
  const incident = result.incident;

  return {
    ...result,
    title: incident?.title || `${result.modelName} detection`,
    target: result.target?.name || result.targetName || result.targetAddress || "—",
    description:
      incident?.description ||
      `Anomali terdeteksi oleh ${result.modelName} (${result.modelVersion}).`,
    severity: titleCase(incident?.severity || "Unclassified"),
    category: result.targetProbeType || result.target?.probeType || result.modelName,
    time: formatDate(result.windowEnd || result.createdAt),
    anomalyScore: score,
    value: score == null ? "—" : String(score),
  };
};

function App() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const activePage = route.page;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [returnPath, setReturnPath] = useState("/");
  const [authStatus, setAuthStatus] = useState("checking");
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [summary, setSummary] = useState(null);
  const [targets, setTargets] = useState([]);
  const [targetSource, setTargetSource] = useState("prometheus");
  const [prometheusConnected, setPrometheusConnected] = useState(false);
  const [apiCapabilities, setApiCapabilities] = useState({
    dashboard: true,
    targets: true,
    incidents: true,
    anomalies: true,
  });
  const [incidents, setIncidents] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try {
      return window.localStorage.getItem("moneta.notifications") !== "off";
    } catch {
      return true;
    }
  });

  const navigate = useCallback((path, options = {}) => {
    if (typeof window === "undefined") return;
    const nextPath = path || "/";
    if (window.location.pathname !== nextPath) {
      if (options.replace) {
        window.history.replaceState({}, "", nextPath);
      } else {
        window.history.pushState({}, "", nextPath);
      }
    }
    setRoute(parseRoute(nextPath));
  }, []);

  const navigateToPage = useCallback(
    (page) => navigate(getPagePath(page)),
    [navigate],
  );

  const navigateToDestination = useCallback(
    (destination) => {
      if (typeof destination === "string" && destination.startsWith("/")) {
        navigate(destination);
      } else {
        navigateToPage(destination);
      }
    },
    [navigate, navigateToPage],
  );

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname));
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (route.notFound && window.location.pathname !== "/") {
      window.history.replaceState({}, "", "/");
    }
  }, [route]);

  const toggleNotifications = () => {
    setNotificationsEnabled((previous) => {
      const next = !previous;
      try {
        window.localStorage.setItem("moneta.notifications", next ? "on" : "off");
      } catch {
        // preferensi hanya bertahan selama sesi aktif jika storage diblokir
      }
      return next;
    });
  };

  const loadData = useCallback(async () => {
    setLoadingData(true);
    setPageError("");

    try {
      const [dashboardRes, targetRes, incidentRes, anomalyRes, promOk] = await Promise.allSettled([
        getDashboardSummary(),
        getMonitoringTargetsWithMeta(),
        getIncidents(),
        getAnomalies(),
        checkPrometheusReady(),
      ]);

      const settledErrors = [dashboardRes, targetRes, incidentRes, anomalyRes]
        .filter((res) => res.status === "rejected")
        .map((res) => res.reason);

      if (settledErrors.some((err) => err?.response?.status === 401)) {
        setUser(null);
        setAuthStatus("signed-out");
        return false;
      }

      const promAvailable = promOk.status === "fulfilled" ? promOk.value : false;
      setPrometheusConnected(promAvailable);

      const nextCaps = {
        dashboard: dashboardRes.status === "fulfilled",
        targets:
          targetRes.status === "fulfilled" ? targetRes.value.apiAvailable : false,
        incidents: incidentRes.status === "fulfilled",
        anomalies: anomalyRes.status === "fulfilled",
      };
      setApiCapabilities(nextCaps);

      if (dashboardRes.status === "fulfilled") {
        setSummary(dashboardRes.value.data);
      } else {
        setSummary(null);
      }

      if (targetRes.status === "fulfilled") {
        setTargets(targetRes.value.items.map(normalizeTarget));
        setTargetSource(targetRes.value.source);
      } else {
        setTargets([]);
      }

      if (incidentRes.status === "fulfilled") {
        setIncidents(incidentRes.value.map(normalizeIncident));
      } else {
        setIncidents([]);
      }

      if (anomalyRes.status === "fulfilled") {
        setAnomalies(anomalyRes.value.map(normalizeAnomaly));
      } else {
        setAnomalies([]);
      }

      const unexpectedFailure = settledErrors.find(
        (err) => err?.response?.status !== 404 && err?.response?.status !== 502,
      );
      if (unexpectedFailure) {
        setPageError(getErrorMessage(unexpectedFailure));
      }

      setHasLoadedData(true);
      return true;
    } catch (error) {
      if (error.response?.status === 401) {
        setUser(null);
        setAuthStatus("signed-out");
      }
      setPageError(getErrorMessage(error));
      return false;
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    getCurrentUser()
      .then((currentUser) => {
        if (!active) return;
        setUser(currentUser);
        setAuthStatus("authenticated");
        loadData();
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 401) {
          setAuthStatus("signed-out");
        } else {
          setAuthError(getErrorMessage(error));
          setAuthStatus("error");
        }
      });

    return () => {
      active = false;
    };
  }, [loadData]);

  const handleLogin = async (credentials) => {
    setAuthLoading(true);
    setAuthError("");

    try {
      const loggedInUser = await login(credentials);
      setUser(loggedInUser);
      setAuthStatus("authenticated");
      await loadData();
    } catch (error) {
      setAuthError(getErrorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      setUser(null);
      setSummary(null);
      setTargets([]);
      setIncidents([]);
      setAnomalies([]);
      setHasLoadedData(false);
      setAuthStatus("signed-out");
      navigate("/", { replace: true });
    } catch (error) {
      setPageError(getErrorMessage(error));
    }
  };

  const runMutation = async (mutation) => {
    setPageError("");

    try {
      await mutation();
      return await loadData();
    } catch (error) {
      const message = getErrorMessage(error);
      const refreshed = await loadData();
      setPageError(
        refreshed
          ? message
          : `${message} Data mungkin belum tersinkron karena pemuatan ulang gagal.`,
      );
      return false;
    }
  };

  const handleAddTarget = (formData) =>
    runMutation(async () => {
      await createMonitoringTarget({
        ...formData,
        intervalSeconds: Number(formData.intervalSeconds),
        timeoutSeconds: Number(formData.timeoutSeconds),
      });
      navigateToPage("targets");
    });

  const handleUpdateTarget = (id, changes, isActive) =>
    runMutation(async () => {
      await updateMonitoringTarget(id, changes);
      if (typeof isActive === "boolean") {
        await updateMonitoringTargetStatus(id, isActive);
      }
    });

  const handleDeleteTarget = (id) => runMutation(() => deleteMonitoringTarget(id));

  const handleUpdateIncident = (incident) =>
    runMutation(async () => {
      const nextStatus = incident.status.toUpperCase();
      const note = incident.note?.trim();

      if (nextStatus !== incident.apiStatus) {
        await updateIncidentStatus(incident.id, nextStatus, note);
      } else if (note) {
        await addIncidentNote(incident.id, note);
      }
    });

  const openAddPage = (page) => {
    if (activePage !== "add-target" && activePage !== "profile") {
      setReturnPath(window.location.pathname);
    }
    navigateToPage(page);
  };

  const openTargetDetail = (target) => {
    if (!target?.id) return;
    navigate(buildTargetPath(target));
  };

  const openIncidentDetail = (incident) => {
    if (!incident?.id) return;
    const parentTargetId = activePage === "target-detail" ? route.targetId : null;
    navigate(buildIncidentPath(incident, parentTargetId));
  };

  if (authStatus === "checking" || authStatus === "error") {
    return (
      <main className="auth-status-page">
        <section className="auth-status-card" role="status">
          <div className="auth-status-mark">MONETA</div>
          <h1>
            {authStatus === "checking"
              ? "Menghubungkan ke layanan MONETA..."
              : "Layanan API tidak terjangkau"}
          </h1>
          {authError && (
            <div className="inline-error" role="alert">
              {authError}
            </div>
          )}
          {authStatus === "error" && (
            <button
              type="button"
              className="primary-button"
              onClick={() => window.location.reload()}
            >
              Coba sambungkan ulang
            </button>
          )}
        </section>
      </main>
    );
  }

  if (authStatus === "signed-out") {
    return <Login onLogin={handleLogin} error={authError} loading={authLoading} />;
  }

  const notifications = [
    ...incidents
      .filter((incident) => incident.apiStatus === "OPEN" || incident.apiStatus === "INVESTIGATING")
      .slice(0, 5)
      .map((incident) => ({
        key: `incident-${incident.id}`,
        kind: "incident",
        page: buildIncidentPath(incident),
        title: incident.title,
        target: incident.target,
        detail: `${incident.priority} · ${incident.status}`,
      })),
    ...anomalies.slice(0, 3).map((anomaly) => ({
      key: `anomaly-${anomaly.id}`,
      kind: "anomaly",
      page: "/ai-anomalies",
      title: anomaly.title,
      target: anomaly.target,
      detail: anomaly.time,
    })),
  ];

  const renderPage = () => {
    switch (activePage) {
      case "overview":
        return (
          <Dashboard
            summary={summary}
            targets={targets}
            incidents={incidents}
            anomalies={anomalies}
            prometheusConnected={prometheusConnected}
            apiCapabilities={apiCapabilities}
            onAddTarget={() => openAddPage("add-target")}
            onViewTargets={() => navigateToPage("targets")}
            onViewIncidents={() => navigateToPage("incidents")}
            onViewAnomalies={() => navigateToPage("anomalies")}
          />
        );
      case "targets":
        return (
          <NetworkTargets
            targets={targets}
            apiAvailable={apiCapabilities.targets}
            targetSource={targetSource}
            onAddTarget={() => openAddPage("add-target")}
            onViewTarget={openTargetDetail}
            onRefresh={loadData}
          />
        );
      case "target-detail":
        return (
          <TargetDetail
            key={route.targetId || "target-detail"}
            targetId={route.targetId}
            targets={targets}
            incidents={incidents}
            anomalies={anomalies}
            apiAvailable={apiCapabilities.targets}
            targetSource={targetSource}
            onBack={() => navigateToPage("targets")}
            onRefresh={loadData}
            onUpdateTarget={handleUpdateTarget}
            onDeleteTarget={handleDeleteTarget}
            onViewIncident={openIncidentDetail}
          />
        );
      case "incident-detail":
        return (
          <IncidentDetail
            key={`${route.targetId || "incidents"}-${route.incidentId || "none"}`}
            incidentId={route.incidentId}
            incidents={incidents}
            onBack={() => navigate(route.backPath || "/incidents")}
            onRefresh={loadData}
            onUpdateIncident={handleUpdateIncident}
            backLabel={
              route.backPage === "target-detail"
                ? "Kembali ke Detail Target"
                : "Kembali ke Incidents"
            }
          />
        );
      case "anomalies":
        return (
          <AIAnomalies
            anomalies={anomalies}
            targets={targets}
            incidents={incidents}
            apiAvailable={apiCapabilities.anomalies}
          />
        );
      case "log-detection":
        return (
          <LogDetection
            anomalies={anomalies}
            targets={targets}
            apiAvailable={apiCapabilities.anomalies}
          />
        );
      case "incidents":
        return (
          <Incidents
            incidents={incidents}
            targets={targets}
            apiAvailable={apiCapabilities.incidents}
            onViewIncident={openIncidentDetail}
          />
        );
      case "add-target":
        return (
          <AddTarget
            onCancel={() => navigate(returnPath)}
            onSubmit={handleAddTarget}
          />
        );
      case "profile":
        return <Profile user={user} onCancel={() => navigate(returnPath)} />;
      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <Sidebar
        activePage={activePage}
        setActivePage={navigateToPage}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        user={user}
        targetCount={targets.length}
        prometheusConnected={prometheusConnected}
      />

      <div className="main-content">
        <Header
          activePage={activePage}
          route={route}
          user={user}
          prometheusConnected={prometheusConnected}
          onNavigate={openAddPage}
          onSelectPage={navigateToDestination}
          onLogout={handleLogout}
          notifications={notifications}
          notificationsEnabled={notificationsEnabled}
          onToggleNotifications={toggleNotifications}
          onMenuClick={() => setSidebarOpen(true)}
        />
        <main className="page-content">
          {pageError && (
            <div className="inline-error page-alert" role="alert">
              <span>{pageError}</span>
              <button type="button" className="secondary-button" onClick={loadData}>
                Coba lagi
              </button>
            </div>
          )}
          {loadingData && !hasLoadedData ? (
            <div className="loading-skeleton-stack" role="status" aria-label="Memuat data MONETA">
              <div className="skeleton-bar skeleton-title" />
              <div className="skeleton-bar skeleton-panel" />
              <div className="skeleton-bar skeleton-table" />
            </div>
          ) : (
            renderPage()
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
