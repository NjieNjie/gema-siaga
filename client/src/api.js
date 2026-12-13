async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || payload.detail || `HTTP ${response.status}`);
  }
  return payload;
}

export function fetchSystemStatus() {
  return fetchJson('/api/system/status');
}

export function fetchEarthquakes({ search = '', startDate = '', endDate = '', page = 1, selected = '', refresh = false } = {}) {
  const params = new URLSearchParams({ page: String(page) });
  if (search) params.set('search', search);
  if (startDate) params.set('start_date', startDate);
  if (endDate) params.set('end_date', endDate);
  if (selected) params.set('selected', selected);
  if (refresh) params.set('refresh', '1');
  return fetchJson(`/api/earthquakes?${params.toString()}`);
}

export function fetchScenarios() {
  return fetchJson('/api/scenarios');
}

export function fetchLocationAssessment({ lat, lng, eqId = '', scenarioId = '' }) {
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
  });
  if (eqId) params.set('eqId', eqId);
  if (scenarioId) params.set('scenarioId', scenarioId);
  return fetchJson(`/api/location/assess?${params.toString()}`);
}

export function fetchMultihazard(refresh = false) {
  return fetchJson(`/api/multihazard${refresh ? '?refresh=1' : ''}`);
}

export function fetchProvinces() {
  return fetchJson('/api/provinces');
}

export function fetchGroundMovements({ provinceId = '', search = '', page = 1 } = {}) {
  const params = new URLSearchParams({ page: String(page) });
  if (provinceId) params.set('province_id', provinceId);
  if (search) params.set('search', search);
  return fetchJson(`/api/ground-movement?${params.toString()}`);
}

export function fetchAuthConfig() {
  return fetchJson('/api/auth/config');
}

export function fetchAuthMe() {
  return fetchJson('/api/auth/me');
}

export function registerAccount({ name, email, password }) {
  return fetchJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  });
}

export function loginAccount({ email, password }) {
  return fetchJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function loginWithGoogle(credential) {
  return fetchJson('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
}

export function saveUserProfile({ savedLocations, checklist }) {
  return fetchJson('/api/auth/profile', {
    method: 'POST',
    body: JSON.stringify({ savedLocations, checklist }),
  });
}

export function logoutAccount() {
  return fetchJson('/api/auth/logout', { method: 'POST', body: '{}' });
}

export function fetchUxMetrics() {
  return fetchJson('/api/ux-metrics');
}

export function submitUxMetrics(payload) {
  return fetchJson('/api/ux-metrics', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendChatMessage({ message, history = [], context = {} }) {
  return fetchJson('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history, context }),
  });
}
