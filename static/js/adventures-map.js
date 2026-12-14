// Full-screen map of the adventures page, on OpenStreetMap's public tiles.
const map = L.map("map", { worldCopyJump: true }).setView([20, 0], 2);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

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
