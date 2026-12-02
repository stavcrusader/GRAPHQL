const STORAGE_KEY = "zone01.profile.token";
let memoryToken = null;

// Reading expiry improves the UI; the API still validates the JWT itself.
export function tokenExpiry(token) {
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
    return Number.isFinite(payload.exp) ? payload.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export function saveSession(token) {
  memoryToken = token;
  try { sessionStorage.setItem(STORAGE_KEY, token); } catch {
    // If storage is disabled, the session works until refresh.
  }
}

export function readSession() {
  try { return memoryToken ?? sessionStorage.getItem(STORAGE_KEY); } catch { return memoryToken; }
}

export function clearSession() {
  memoryToken = null;
  try { sessionStorage.removeItem(STORAGE_KEY); } catch {
    // Browser storage may be unavailable.
  }
}
