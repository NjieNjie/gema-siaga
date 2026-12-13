async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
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
