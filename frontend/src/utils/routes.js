const PAGE_PATHS = {
  overview: "/",
  targets: "/network-targets",
  incidents: "/incidents",
  anomalies: "/ai-anomalies",
  "log-detection": "/log-detection",
  "add-target": "/add-target",
  profile: "/profile",
};

const decodeSegment = (value) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export function getPagePath(page) {
  return PAGE_PATHS[page] || "/";
}

export function buildTargetPath(targetOrKey) {
  const key =
    targetOrKey && typeof targetOrKey === "object"
      ? targetOrKey.name || targetOrKey.id
      : targetOrKey;
  return `${PAGE_PATHS.targets}/${encodeURIComponent(key || "")}`;
}

export function buildIncidentPath(incidentOrKey, targetOrKey) {
  const key =
    incidentOrKey && typeof incidentOrKey === "object"
      ? incidentOrKey.title || incidentOrKey.id
      : incidentOrKey;
  if (targetOrKey) {
    return `${buildTargetPath(targetOrKey)}/${encodeURIComponent("incidents")}/${encodeURIComponent(key || "")}`;
  }
  return `${PAGE_PATHS.incidents}/${encodeURIComponent(key || "")}`;
}

export function parseRoute(pathname) {
  const segments = pathname
    .replace(/\/+$/, "")
    .split("/")
    .filter(Boolean)
    .map(decodeSegment);

  if (segments.length === 0) {
    return { page: "overview" };
  }

  const [first, second, third, fourth] = segments;

  if (first === "network-targets") {
    if (segments.length === 1) return { page: "targets" };
    if (segments.length === 2) {
      return { page: "target-detail", targetId: second };
    }
    if (segments.length === 4 && third === "incidents") {
      return {
        page: "incident-detail",
        targetId: second,
        incidentId: fourth,
        backPage: "target-detail",
        backPath: buildTargetPath(second),
      };
    }
  }

  if (first === "incidents") {
    if (segments.length === 1) return { page: "incidents" };
    if (segments.length === 2) {
      return {
        page: "incident-detail",
        incidentId: second,
        backPage: "incidents",
        backPath: PAGE_PATHS.incidents,
      };
    }
  }

  if (segments.length === 1) {
    if (first === "ai-anomalies") return { page: "anomalies" };
    if (first === "log-detection") return { page: "log-detection" };
    if (first === "add-target") return { page: "add-target" };
    if (first === "profile") return { page: "profile" };
  }

  return { page: "overview", notFound: true };
}
