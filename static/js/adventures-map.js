// Full-screen map of the adventures page, on OpenStreetMap's public tiles.
const map = L.map("map", { worldCopyJump: true }).setView([20, 0], 2);

addMapTypes(map);

// The adventures, each at its first quest: the ones the player has completed on a glow
// pin with a check, the ones in play on a green pin with footprints, the others on the
// orange pin with a flag. The player's own add a dark edge and a star badge. Tapping one
// shows its popup, rendered by the page in a <template> (its image loads only then).
const mapElement = document.getElementById("map");
const adventures = JSON.parse(document.getElementById("adventure-markers").textContent);

function adventureIcon(adventure) {
  const state = adventure.completed ? "completed" : adventure.played ? "played" : "";
  const classes = `adventure-pin${state ? ` adventure-pin--${state}` : ""}${adventure.mine ? " adventure-pin--own" : ""}`;
  const badge = adventure.mine ? '<span class="adventure-pin__badge"></span>' : "";
  return L.divIcon({
    className: "adventure-marker",
    html: `<span class="${classes}">${badge}</span>`,
    iconSize: [36, 36],
    // The tip of the pin: the bottom corner of the rotated square.
    iconAnchor: [18, 43],
    popupAnchor: [0, -42],
  });
}

function adventurePopup(id) {
  const template = document.getElementById(`adventure-popup-${id}`);
  return document.importNode(template.content, true).firstElementChild;
}

const markers = [];

for (const adventure of adventures) {
  const marker = L.marker([adventure.lat, adventure.lng], {
    icon: adventureIcon(adventure),
    title: adventure.name,
    // Where pins overlap, the ones in play stay on top, then the completed ones, then
    // the player's own.
    zIndexOffset: adventure.completed ? 1500 : adventure.played ? 2000 : adventure.mine ? 1000 : 0,
  });
  marker.bindPopup(() => adventurePopup(adventure.id), {
    closeButton: false,
    className: "adventure-popup-wrapper",
    // Its width is set by the stylesheet.
    maxWidth: 320,
    // Panned clear of the zoom, map type and filter buttons.
    autoPanPaddingTopLeft: [16, 136],
    autoPanPaddingBottomRight: [16, 16],
  });
  markers.push({ adventure, marker });
}

// Filters, chosen in a sheet and kept for the browser session. Within a group, an
// adventure matches any chosen option; it must match every group with options chosen.
const FILTERS_KEY = "geoadventures:map-filters";
const filtersDialog = document.getElementById("filters");
const filtersForm = filtersDialog.querySelector("form");
const filtersCount = document.getElementById("filters-count");
let filters = {};

function progressOf(adventure) {
  return adventure.completed ? "completed" : adventure.played ? "playing" : "to-play";
}

function matches(adventure) {
  const { progress = [], time = [], order = [], tags = [] } = filters;
  return (
    (!progress.length || progress.includes(progressOf(adventure))) &&
    (!time.length || time.includes(adventure.time)) &&
    (!order.length || order.includes(adventure.sequential ? "sequential" : "any")) &&
    (!tags.length || tags.some((tag) => adventure.tags.includes(tag)))
  );
}

// The chosen options of the form, by group: { progress: ["completed"], ... }.
function readForm() {
  const chosen = {};
  for (const input of filtersForm.querySelectorAll("input:checked")) {
    (chosen[input.name] ??= []).push(input.value);
  }
  return chosen;
}

function fillForm() {
  for (const input of filtersForm.querySelectorAll("input")) {
    input.checked = (filters[input.name] || []).includes(input.value);
  }
}

function applyFilters() {
  for (const { adventure, marker } of markers) {
    if (matches(adventure)) marker.addTo(map);
    else marker.remove();
  }
  const count = Object.values(filters).flat().length;
  filtersCount.textContent = count;
  filtersCount.hidden = !count;
  try {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // Without storage the filters last until the page is left.
  }
}

document.getElementById("filters-button").addEventListener("click", () => {
  fillForm();
  filtersDialog.returnValue = "";
  filtersDialog.showModal();
});

document.getElementById("filters-reset").addEventListener("click", () => {
  for (const input of filtersForm.querySelectorAll("input")) input.checked = false;
});

// A tap on the backdrop closes the sheet without applying.
filtersDialog.addEventListener("click", (event) => {
  if (event.target === filtersDialog) filtersDialog.close();
});

filtersDialog.addEventListener("close", () => {
  if (filtersDialog.returnValue !== "apply") return;
  filters = readForm();
  applyFilters();
});

// The kept filters, through the form: options that no longer exist are dropped.
try {
  filters = JSON.parse(sessionStorage.getItem(FILTERS_KEY)) || {};
} catch {
  filters = {};
}
fillForm();
filters = readForm();
applyFilters();

// An open popup hides the legend and the centre button, which would cover its bottom.
map.on("popupopen popupclose", (event) => {
  mapElement.classList.toggle("map--popup-open", event.type === "popupopen");
});

// The player's position, followed while the page is open: a dot, and a halo as wide as
// the GPS accuracy. The first fix centers the map at street level; later fixes only move
// the dot, so the map does not jump back while the player looks around. Until the first
// fix or a failure, a panel covers the world view; without a position (permission
// denied, no signal, timeout) the map stays on the world view.
let dot = null;
let accuracy = null;

// The dot has its own pane above the markers (600) and below popups (700), so markers
// never hide it; taps go through it to the markers below.
map.createPane("player");
map.getPane("player").style.zIndex = 650;
map.getPane("player").style.pointerEvents = "none";
const locating = document.getElementById("map-locating");

function stopLocating() {
  locating.classList.add("map-locating--done");
}

// Shown once there is a position: brings the map back to the player, at least at
// street level.
const centerButton = document.getElementById("center-on-me");
centerButton.addEventListener("click", () => {
  map.setView(dot.getLatLng(), Math.max(map.getZoom(), 16));
});

map.on("locationfound", (event) => {
  if (dot) {
    dot.setLatLng(event.latlng);
    accuracy.setLatLng(event.latlng).setRadius(event.accuracy);
    return;
  }
  accuracy = L.circle(event.latlng, {
    radius: event.accuracy,
    className: "player-accuracy",
    interactive: false,
  }).addTo(map);
  dot = L.circleMarker(event.latlng, {
    radius: 8,
    className: "player-dot",
    interactive: false,
    pane: "player",
  }).addTo(map);
  map.setView(event.latlng, 16);
  centerButton.hidden = false;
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
