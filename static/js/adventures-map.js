// Full-screen map of the adventures page, on OpenStreetMap's public tiles.
const map = L.map("map", { worldCopyJump: true }).setView([20, 0], 2);

addMapTypes(map);

// The adventures, each at its first quest: the ones the player has completed on a glow
// pin with a check, the ones in play on a green pin with footprints, the player's own on
// a dark pin with a star, the others' on the orange pin with a flag. The player's own
// completed or in play keep their state's pin, with a dark edge and a star badge. Tapping
// one shows its popup, rendered by the page in a <template> (its image loads only then).
const mapElement = document.getElementById("map");
const adventures = JSON.parse(document.getElementById("adventure-markers").textContent);

function adventureIcon(adventure) {
  const state = adventure.completed ? "completed" : adventure.played ? "played" : "";
  const own = adventure.mine && state;
  const kind = state || (adventure.mine ? "mine" : "");
  const classes = `adventure-pin${kind ? ` adventure-pin--${kind}` : ""}${own ? " adventure-pin--own" : ""}`;
  const badge = own ? '<span class="adventure-pin__badge"></span>' : "";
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

for (const adventure of adventures) {
  const marker = L.marker([adventure.lat, adventure.lng], {
    icon: adventureIcon(adventure),
    title: adventure.name,
    // Where pins overlap, the ones in play stay on top, then the completed ones, then
    // the player's own.
    zIndexOffset: adventure.completed ? 1500 : adventure.played ? 2000 : adventure.mine ? 1000 : 0,
  }).addTo(map);
  marker.bindPopup(() => adventurePopup(adventure.id), {
    closeButton: false,
    className: "adventure-popup-wrapper",
    // Its width is set by the stylesheet.
    maxWidth: 320,
    // Panned clear of the zoom and map type buttons.
    autoPanPaddingTopLeft: [16, 112],
    autoPanPaddingBottomRight: [16, 16],
  });
}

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
