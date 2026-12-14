// Full-screen map of the adventures page, on OpenStreetMap's public tiles.
const map = L.map("map", { worldCopyJump: true }).setView([20, 0], 2);

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

// Map types from OpenStreetMap's free tile servers. Beyond a server's own highest zoom
// (maxNativeZoom) its tiles are scaled up, so every type zooms to street level.
const LAYERS = {
  standard: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: OSM,
  }),
  humanitarian: L.tileLayer("https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: `${OSM}, <a href="https://www.hotosm.org/">HOT</a>, <a href="https://openstreetmap.fr/">OSM France</a>`,
  }),
  cyclosm: L.tileLayer("https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: `${OSM}, <a href="https://www.cyclosm.org/">CyclOSM</a>`,
  }),
  opentopomap: L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    maxNativeZoom: 17,
    attribution: `${OSM}, SRTM, <a href="https://opentopomap.org/">OpenTopoMap</a> (CC-BY-SA)`,
  }),
};

// The chosen map type is remembered on this device.
const LAYER_KEY = "geoadventures.mapLayer";
const layerMenu = document.getElementById("map-layers");
const layerButton = document.querySelector('[popovertarget="map-layers"]');
let currentLayer = null;

function showLayer(name) {
  if (!LAYERS[name]) name = "standard";
  if (currentLayer) map.removeLayer(currentLayer);
  currentLayer = LAYERS[name].addTo(map);
  for (const item of layerMenu.querySelectorAll("[data-layer]")) {
    item.setAttribute("aria-pressed", item.dataset.layer === name);
  }
  localStorage.setItem(LAYER_KEY, name);
}

showLayer(localStorage.getItem(LAYER_KEY));

layerMenu.addEventListener("click", (event) => {
  const item = event.target.closest("[data-layer]");
  if (!item) return;
  showLayer(item.dataset.layer);
  layerMenu.hidePopover();
});

// The menu drops down from its button, aligned to the button's right edge.
layerMenu.addEventListener("beforetoggle", (event) => {
  if (event.newState !== "open") return;
  const rect = layerButton.getBoundingClientRect();
  layerMenu.style.top = `${rect.bottom + 6}px`;
  layerMenu.style.right = `${document.documentElement.clientWidth - rect.right}px`;
});

// The player's position, followed while the page is open: a dot, and a halo as wide as
// the GPS accuracy. The first fix centers the map at street level; later fixes only move
// the dot, so the map does not jump back while the player looks around. Without a
// position (permission denied, no signal) the map stays on the world view.
let dot = null;
let accuracy = null;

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
  }).addTo(map);
  map.setView(event.latlng, 16);
  centerButton.hidden = false;
});

map.locate({ watch: true, enableHighAccuracy: true });
