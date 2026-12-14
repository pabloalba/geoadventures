// A quest's page in play mode: the player's live distance to the quest, and the challenge
// button, enabled while the player is within the adventure's unlock distance. With "any
// distance" (0) the page is rendered already near, and only the distance changes.
const page = document.querySelector("[data-quest]");
const target = { lat: Number(page.dataset.lat), lng: Number(page.dataset.lng) };
const unlockDistance = Number(page.dataset.unlockDistance);
const distanceText = page.querySelector("[data-distance]");
const challenge = page.querySelector("[data-challenge]");

// Great-circle distance in metres (haversine).
function distanceTo({ latitude, longitude }) {
  const rad = Math.PI / 180;
  const dLat = (target.lat - latitude) * rad;
  const dLng = (target.lng - longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(latitude * rad) * Math.cos(target.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Under 1 km in whole metres, from there in kilometres with one decimal.
const lang = document.documentElement.lang || undefined;
const metres = new Intl.NumberFormat(lang, { style: "unit", unit: "meter", maximumFractionDigits: 0 });
const kilometres = new Intl.NumberFormat(lang, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });

function formatDistance(distance) {
  return distance < 1000 ? metres.format(distance) : kilometres.format(distance / 1000);
}

function setNear(near) {
  for (const element of page.querySelectorAll("[data-when]")) {
    element.hidden = (element.dataset.when === "near") !== near;
  }
  if (near) {
    challenge.href = challenge.dataset.href;
    challenge.removeAttribute("aria-disabled");
  } else {
    challenge.removeAttribute("href");
    challenge.setAttribute("aria-disabled", "true");
  }
}

function unavailable() {
  distanceText.textContent = page.dataset.unavailable;
}

function showPosition(coords) {
  const distance = distanceTo(coords);
  distanceText.textContent = formatDistance(distance);
  if (challenge && unlockDistance > 0) setNear(distance <= unlockDistance);
}

// A recent position from the previous page stands in until the first fresh fix.
const kept = lastPosition();
if (kept) showPosition({ latitude: kept.lat, longitude: kept.lng });

if ("geolocation" in navigator) {
  navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, accuracy } = position.coords;
      savePosition(latitude, longitude, accuracy, position.timestamp);
      showPosition(position.coords);
    },
    unavailable,
    { enableHighAccuracy: true, maximumAge: 30000 },
  );
} else {
  unavailable();
}
