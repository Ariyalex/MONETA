import { useCallback, useEffect, useState } from "react";
import Sidebar from "./components/SidebarTemp";
import Header from "./components/Header";
import Dashboard from "./pages/Dashboard";
import NetworkTargets from "./pages/NetworkTargets";
import AIAnomalies from "./pages/AIAnomalies";
import Incidents from "./pages/Incidents";
import LogDetection from "./pages/LogDetection";
import AddTarget from "./pages/AddTarget";
import Profile from "./pages/Myprofile";
import Login from "./pages/Login";
import { getCurrentUser, login, logout } from "./services/authService";
import { getDashboardSummary } from "./services/dashboardService";
import { createMonitoringTarget, deleteMonitoringTarget, getMonitoringTargets, updateMonitoringTarget, updateMonitoringTargetStatus } from "./services/monitoringTargetService";
import { addIncidentNote, getIncidents, updateIncidentStatus } from "./services/incidentService";
import { getAnomalies } from "./services/detectionResultService";

const getErrorMessage = (error) => error.response?.data?.message || error.message || "Terjadi kesalahan saat menghubungi API.";

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
};

const titleCase = (value = "") => value.toLowerCase().replace(/(^|_)\w/g, (letter) => letter.replace("_", " ").toUpperCase());

const normalizeTarget = (target) => ({
  ...target,
  type: target.probeType,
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
    description: incident?.description || `Anomaly detected by ${result.modelName} (${result.modelVersion}).`,
    severity: titleCase(incident?.severity || "Unclassified"),
    category: result.targetProbeType || result.target?.probeType || result.modelName,
    time: formatDate(result.windowEnd || result.createdAt),
    anomalyScore: score,
    value: score == null ? "—" : String(score),
  };
};

function App() {
  const [activePage, setActivePage] = useState("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [returnPage, setReturnPage] = useState("overview");
  const [authStatus, setAuthStatus] = useState("checking");
  const [user, setUser] = useState(null);
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [pageError, setPageError] = useState("");
  const [loadingData, setLoadingData] = useState(false);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [summary, setSummary] = useState(null);
  const [targets, setTargets] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [anomalies, setAnomalies] = useState([]);

  const loadData = useCallback(async () => {
    setLoadingData(true);
    setPageError("");

    try {
      const [dashboardResponse, targetData, incidentData, anomalyData] = await Promise.all([getDashboardSummary(), getMonitoringTargets(), getIncidents(), getAnomalies()]);

      setSummary(dashboardResponse.data);
      setTargets(targetData.map(normalizeTarget));
      setIncidents(incidentData.map(normalizeIncident));
      setAnomalies(anomalyData.map(normalizeAnomaly));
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
      setActivePage("overview");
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
      setPageError(refreshed ? message : `${message} Data mungkin belum tersinkron karena pemuatan ulang gagal.`);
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
      setActivePage("targets");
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
    if (activePage !== page) {
      setReturnPage(activePage);
    }
    setActivePage(page);
  };

  if (authStatus === "checking" || authStatus === "error") {
    return (
      <main className="auth-page">
        <section className="auth-card" role="status">
          <div className="auth-brand">MONETA</div>
          <h1>{authStatus === "checking" ? "Connecting to MONETA..." : "API unavailable"}</h1>
          {authError && (
            <div className="auth-error" role="alert">
              {authError}
            </div>
          )}
          {authStatus === "error" && (
            <button className="primary-button auth-submit" onClick={() => window.location.reload()}>
              Retry connection
            </button>
          )}
        </section>
      </main>
    );
  }

  if (authStatus === "signed-out") {
    return <Login onLogin={handleLogin} error={authError} loading={authLoading} />;
  }

  const renderPage = () => {
    switch (activePage) {
      case "overview":
        return (
          <Dashboard
            summary={summary}
            targets={targets}
            incidents={incidents}
            anomalies={anomalies}
            onAddTarget={() => openAddPage("add-target")}
            onViewIncidents={() => setActivePage("incidents")}
            onViewAnomalies={() => setActivePage("anomalies")}
          />
        );
      case "targets":
        return <NetworkTargets targets={targets} onAddTarget={() => openAddPage("add-target")} onUpdateTarget={handleUpdateTarget} onDeleteTarget={handleDeleteTarget} />;
      case "anomalies":
        return <AIAnomalies anomalies={anomalies} />;
      case "log-detection":
        return <LogDetection anomalies={anomalies} />;
      case "incidents":
        return <Incidents incidents={incidents} onUpdateIncident={handleUpdateIncident} />;
      case "add-target":
        return <AddTarget onCancel={() => setActivePage(returnPage)} onSubmit={handleAddTarget} />;
      case "profile":
        return <Profile user={user} onCancel={() => setActivePage(returnPage)} />;
      default:
        return null;
    }
  };

  return (
    <div className="app-container">
      <Sidebar activePage={activePage} setActivePage={setActivePage} isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} />

      <div className="main-content">
        <Header activePage={activePage} user={user} onNavigate={openAddPage} onLogout={handleLogout} onMenuClick={() => setSidebarOpen(true)} />
        <main className="page-content">
          {pageError && (
            <div className="api-error" role="alert">
              <span>{pageError}</span>
              <button type="button" onClick={loadData}>
                Retry
              </button>
            </div>
          )}
          {loadingData && !hasLoadedData ? (
            <div className="api-loading" role="status">
              Loading data from MONETA API...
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
