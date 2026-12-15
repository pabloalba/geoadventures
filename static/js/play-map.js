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

// The quests' states are worked out here (see playStates), and so is which legend
// entries apply (there is no legend without quests).
const context = JSON.parse(document.getElementById("play-context").textContent);
const { states, nextNumber } = playStates(context);
for (const point of points) point.state = states[point.id];
for (const state of ["done", "blocked"]) {
  const entry = document.querySelector(`[data-legend=${state}]`);
  if (entry) entry.hidden = !points.some((point) => point.state === state);
}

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
    { className: "quest-trail", interactive: false },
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

// The star's outline, in a 48 × 48 box: wide arms, so a two-digit number fits inside.
const STAR = "M24 2 31.64 13.48 44.92 17.2 36.36 28.02 36.93 41.8 24 37 11.07 41.8 11.64 28.02 3.08 17.2 16.36 13.48Z";

// The point's symbol, on the map and on its card: the star when near, otherwise the
// circle of its state. The star's number is drawn in its SVG, centred on it.
function pointSymbol(point) {
  const number = Number(point.number);
  if (point.near) {
    return `<span class="point point--near"><svg viewBox="0 0 48 48"><path d="${STAR}"/><text x="24" y="25.5">${number}</text></svg></span>`;
  }
  const state = ["done", "blocked"].includes(point.state) ? point.state : "available";
  return `<span class="point point--${state}"><span class="point__number">${number}</span></span>`;
}

function pointIcon(point) {
  const size = point.near ? 42 : 36;
  return L.divIcon({ className: "point-marker", html: pointSymbol(point), iconSize: [size, size] });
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

function updateCard() {
  if (!selected) return;
  slot.querySelector("[data-distance]").textContent = player
    ? formatDistance(player.distanceTo(selected.latlng))
    : mapElement.dataset.unavailable;
  for (const line of slot.querySelectorAll("[data-state]")) {
    line.hidden = line.dataset.state !== selected.state;
  }
  const next = slot.querySelector("[data-next-number]");
  if (nextNumber) next.textContent = next.textContent.replace("{n}", nextNumber);
  slot.querySelector("[data-near]").hidden = !selected.near;
  slot.querySelector("[data-symbol]").innerHTML = pointSymbol(selected);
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
  const covered = mapElement.getBoundingClientRect().bottom - slot.getBoundingClientRect().top;
  map.panInside(point.latlng, {
    paddingTopLeft: [32, 32],
    paddingBottomRight: [32, covered + 24],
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
// player. Every fix updates which points are near and the card's distance. Until the
// first fix or a failure, a panel veils the map, so points do not turn into stars a
// moment after it shows. With "any distance" nothing waits on the position: no panel.
let dot = null;
let accuracy = null;

// The dot has its own pane above the markers (600) and below popups (700), so markers
// never hide it; taps go through it to the markers below.
map.createPane("player");
map.getPane("player").style.zIndex = 650;
map.getPane("player").style.pointerEvents = "none";
const locating = document.getElementById("map-locating");

function stopLocating() {
  locating?.classList.add("map-locating--done");
}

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
      pane: "player",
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
  stopLocating();
});

map.on("locationfound", (event) => {
  savePosition(event.latlng.lat, event.latlng.lng, event.accuracy, event.timestamp);
});

map.on("locationerror", stopLocating);

// A recent position from the previous page stands in until the first fresh fix.
const kept = lastPosition();
if (kept) {
  map.fire("locationfound", {
    latlng: L.latLng(kept.lat, kept.lng),
    accuracy: kept.accuracy,
    timestamp: kept.timestamp,
  });
}

map.locate({ watch: true, enableHighAccuracy: true, maximumAge: 30000 });
