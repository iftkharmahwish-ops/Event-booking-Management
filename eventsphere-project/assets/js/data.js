function formatDisplayDate(dateString, timeString) {
  const date = new Date(`${dateString}T${timeString || "00:00"}`);
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: timeString ? "short" : undefined
  }).format(date);
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || "Request failed.");
  }

  return data;
}

function saveSession(user) {
  sessionStorage.setItem("eventsphere-session", JSON.stringify(user));
}

function getSession() {
  const raw = sessionStorage.getItem("eventsphere-session");
  return raw ? JSON.parse(raw) : null;
}

function clearSession() {
  sessionStorage.removeItem("eventsphere-session");
}
