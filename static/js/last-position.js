// The player's last position, kept for the browser session: a page shows it at once while
// the GPS finds a fresh fix, instead of waiting seconds for the first one. Saved with the
// fix's own timestamp, so showing a kept position never makes it look newer.
const LAST_POSITION_KEY = "geoadventures:last-position";
const LAST_POSITION_MAX_AGE = 30 * 1000;

function savePosition(lat, lng, accuracy, timestamp) {
  try {
    sessionStorage.setItem(LAST_POSITION_KEY, JSON.stringify({ lat, lng, accuracy, timestamp }));
  } catch {
    // Without storage (private browsing, quota) each page waits for its own fix.
  }
}

// { lat, lng, accuracy, timestamp }, or null when there is none or it is too old to trust.
function lastPosition() {
  try {
    const position = JSON.parse(sessionStorage.getItem(LAST_POSITION_KEY));
    if (position && Date.now() - position.timestamp <= LAST_POSITION_MAX_AGE) return position;
  } catch {
    // Unreadable storage counts as no position.
  }
  return null;
}
