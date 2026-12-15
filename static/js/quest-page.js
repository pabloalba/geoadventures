// A quest's page in play mode: the player's live distance to the quest, and the challenge
// button, enabled while the player is within the adventure's unlock distance. With "any
// distance" (0) the page is rendered already near, and only the distance changes.
// What shows follows the quest's state (data-state: done, blocked or available), worked
// out here (see playStates), and whether the player is near (data-when).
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

const context = JSON.parse(document.getElementById("play-context").textContent);
const worked = playStates(context);
const state = worked.states[context.quest];
const next = page.querySelector("[data-next-number]");
next.textContent = next.textContent.replace("{n}", worked.nextNumber);
// A blocked quest asks first.
if (state === "blocked") {
  challenge.classList.add("button--out-of-order");
  challenge.dataset.confirm = challenge.dataset.blockedConfirm;
}

function setNear(near) {
  for (const element of page.querySelectorAll("[data-state], [data-when]")) {
    const inState = element.dataset.state === undefined || element.dataset.state === state;
    const inRange = element.dataset.when === undefined || (element.dataset.when === "near") === near;
    element.hidden = !(inState && inRange);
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

setNear(unlockDistance === 0);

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
