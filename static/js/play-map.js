// Play mode: the full-screen map of the adventure's points, each a numbered circle by
// state (done, blocked or available). An available point the player is close enough to
// becomes a star. Tapping a point shows its card at the bottom, rendered by the page in a
// <template>, with the distance from the player kept up to date.
const mapElement = document.getElementById("map");
const points = JSON.parse(document.getElementById("play-points").textContent);
// In metres; 0 means from any distance.
const unlockDistance = Number(mapElement.dataset.unlockDistance);
const slot = document.getElementById("point-card");
const centerButton = document.getElementById("center-on-me");

const map = L.map(mapElement);
addMapTypes(map);

if (points.length) {
  map.fitBounds(
    points.map((point) => [point.lat, point.lng]),
    { padding: [48, 48], maxZoom: 17 },
  );
} else {
  map.setView([20, 0], 2);
}

// In sequential adventures, the dashed trail joins the points in order.
if (mapElement.dataset.sequential === "true") {
  L.polyline(
    points.map((point) => [point.lat, point.lng]),
    { className: "waypoint-trail", interactive: false },
  ).addTo(map);
}

// The player's last known position, null until there is one.
let player = null;
let selected = null;

// With "any distance" every available point is near, with or without a position.
function isNear(point) {
  return (
    point.state === "available" &&
    (unlockDistance === 0 ||
      (player !== null && player.distanceTo(point.latlng) <= unlockDistance))
  );
}

// The star's outline, in a 48 × 48 box.
const STAR =
  "M24 2l6.47 13.1 14.45 2.1-10.46 10.2 2.47 14.4L24 35l-12.93 6.8 2.47-14.4L3.08 17.2l14.45-2.1Z";

function pointIcon(point) {
  const number = `<span class="point__number">${Number(point.number)}</span>`;
  if (point.near) {
    return L.divIcon({
      className: "point-marker",
      html: `<span class="point point--near"><svg viewBox="0 0 48 48"><path d="${STAR}"/></svg>${number}</span>`,
      iconSize: [52, 52],
    });
  }
  const state = ["done", "blocked"].includes(point.state) ? point.state : "available";
  return L.divIcon({
    className: "point-marker",
    html: `<span class="point point--${state}">${number}</span>`,
    iconSize: [36, 36],
  });
}

// setIcon replaces the marker's element: the selection mark is applied again.
function updateIcon(point) {
  point.marker.setIcon(pointIcon(point));
  point.marker.setZIndexOffset(point.near ? 1000 : 0);
  point.marker.getElement().classList.toggle("point-marker--selected", point === selected);
}

for (const point of points) {
  point.latlng = L.latLng(point.lat, point.lng);
  point.near = isNear(point);
  point.marker = L.marker(point.latlng, {
    icon: pointIcon(point),
    title: `${point.number}. ${point.name}`,
    zIndexOffset: point.near ? 1000 : 0,
  }).addTo(map);
  point.marker.on("click", () => select(point));
}

// Under 1 km in whole metres, from there in kilometres with one decimal.
const lang = document.documentElement.lang || undefined;
const metres = new Intl.NumberFormat(lang, { style: "unit", unit: "meter", maximumFractionDigits: 0 });
const kilometres = new Intl.NumberFormat(lang, { style: "unit", unit: "kilometer", maximumFractionDigits: 1 });

function formatDistance(distance) {
  return distance < 1000 ? metres.format(distance) : kilometres.format(distance / 1000);
}

function updateCard() {
  if (!selected) return;
  slot.querySelector("[data-distance]").textContent = player
    ? formatDistance(player.distanceTo(selected.latlng))
    : mapElement.dataset.unavailable;
  const near = slot.querySelector("[data-near]");
  if (near) near.hidden = !selected.near;
}

function select(point) {
  const previous = selected;
  selected = point;
  if (previous) updateIcon(previous);
  updateIcon(point);
  const template = document.getElementById(`point-card-${point.id}`);
  slot.replaceChildren(document.importNode(template.content, true));
  slot.hidden = false;
  mapElement.classList.add("map--card-open");
  updateCard();
  // The point stays in view above the card.
  map.panInside(point.latlng, {
    paddingTopLeft: [32, 32],
    paddingBottomRight: [32, slot.offsetHeight + 40],
  });
}

function deselect() {
  if (!selected) return;
  const previous = selected;
  selected = null;
  updateIcon(previous);
  slot.hidden = true;
  slot.replaceChildren();
  mapElement.classList.remove("map--card-open");
}

map.on("click", deselect);
slot.addEventListener("click", (event) => {
  if (event.target.closest("[data-close]")) deselect();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") deselect();
});

// The player's position, followed while the page is open: a dot, and a halo as wide as
// the GPS accuracy. The map stays on the points; the centre button brings it to the
// player. Every fix updates which points are near and the card's distance.
let dot = null;
let accuracy = null;

centerButton.addEventListener("click", () => {
  map.setView(player, Math.max(map.getZoom(), 16));
});

map.on("locationfound", (event) => {
  player = event.latlng;
  if (dot) {
    dot.setLatLng(player);
    accuracy.setLatLng(player).setRadius(event.accuracy);
  } else {
    accuracy = L.circle(player, {
      radius: event.accuracy,
      className: "player-accuracy",
      interactive: false,
    }).addTo(map);
    dot = L.circleMarker(player, {
      radius: 8,
      className: "player-dot",
      interactive: false,
    }).addTo(map);
    centerButton.hidden = false;
  }
  for (const point of points) {
    const near = isNear(point);
    if (near !== point.near) {
      point.near = near;
      updateIcon(point);
    }
  }
  updateCard();
});

map.locate({ watch: true, enableHighAccuracy: true });
