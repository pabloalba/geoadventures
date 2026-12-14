// A point's page in play mode: the player's live distance to the point, and the quest
// button, enabled while the player is within the adventure's unlock distance. With "any
// distance" (0) the page is rendered already near, and only the distance changes.
const point = document.querySelector("[data-point]");
const target = { lat: Number(point.dataset.lat), lng: Number(point.dataset.lng) };
const unlockDistance = Number(point.dataset.unlockDistance);
const distanceText = point.querySelector("[data-distance]");
const quest = point.querySelector("[data-quest]");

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
  for (const element of point.querySelectorAll("[data-when]")) {
    element.hidden = (element.dataset.when === "near") !== near;
  }
  if (near) {
    quest.href = quest.dataset.href;
    quest.removeAttribute("aria-disabled");
  } else {
    quest.removeAttribute("href");
    quest.setAttribute("aria-disabled", "true");
  }
}

function unavailable() {
  distanceText.textContent = point.dataset.unavailable;
}

if ("geolocation" in navigator) {
  navigator.geolocation.watchPosition(
    (position) => {
      const distance = distanceTo(position.coords);
      distanceText.textContent = formatDistance(distance);
      if (quest && unlockDistance > 0) setNear(distance <= unlockDistance);
    },
    unavailable,
    { enableHighAccuracy: true },
  );
} else {
  unavailable();
}
