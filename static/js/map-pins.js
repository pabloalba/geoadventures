// Shared by the waypoint maps: the map tiles and the numbered pin markers.

function waypointTiles() {
  return L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  });
}

// An orange pin with the waypoint's number, its tip on the position. "other" is a muted
// pin, for the other waypoints shown as context.
function pinIcon(number, other = false) {
  return L.divIcon({
    className: other ? "pin-marker pin-marker--other" : "pin-marker",
    html: `<span class="pin"><span class="pin__number">${Number(number)}</span></span>`,
    iconSize: [36, 36],
    // The tip of the pin: the bottom corner of the rotated square.
    iconAnchor: [18, 43],
  });
}
