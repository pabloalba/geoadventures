// Waypoints page: the map with a numbered pin per waypoint, and the list of waypoint
// cards, reordered by dragging their handle (or with the arrow keys on it). Every new
// order is saved at once and renumbers the cards and the pins.
const list = document.getElementById("waypoint-list");

if (list) {
  const mapElement = document.getElementById("waypoints-map");
  const waypoints = JSON.parse(document.getElementById("waypoint-markers").textContent);
  const status = document.getElementById("order-status");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const map = L.map(mapElement);
  waypointTiles().addTo(map);

  const markers = new Map();
  for (const waypoint of waypoints) {
    const marker = L.marker([waypoint.lat, waypoint.lng], {
      icon: pinIcon(waypoint.number),
      keyboard: false,
    }).addTo(map);
    marker.on("click", () => showCard(waypoint.id));
    markers.set(String(waypoint.id), marker);
  }
  map.fitBounds(
    waypoints.map((w) => [w.lat, w.lng]),
    { padding: [48, 48], maxZoom: 17 },
  );

  // In sequential adventures, the dashed trail joins the waypoints in order.
  const trail =
    mapElement.dataset.sequential === "true"
      ? L.polyline([], { className: "waypoint-trail", interactive: false }).addTo(map)
      : null;

  const cards = () => [...list.querySelectorAll(".waypoint-card")];

  function renumber() {
    cards().forEach((card, index) => {
      for (const number of card.querySelectorAll(".pin__number, .waypoint-card__sr-number")) {
        number.textContent = index + 1;
      }
      markers.get(card.dataset.id).setIcon(pinIcon(index + 1));
    });
    trail?.setLatLngs(cards().map((card) => markers.get(card.dataset.id).getLatLng()));
  }

  // Tapping a pin brings its card into view and highlights it.
  function showCard(id) {
    const card = list.querySelector(`[data-id="${id}"]`);
    card.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
    card.classList.remove("waypoint-card--found");
    void card.offsetWidth; // Restarts the highlight if it is still running.
    card.classList.add("waypoint-card--found");
  }

  async function saveOrder() {
    renumber();
    const body = new URLSearchParams();
    for (const card of cards()) body.append("ids", card.dataset.id);
    status.textContent = "";
    let ok = false;
    try {
      const response = await fetch(list.dataset.orderUrl, {
        method: "POST",
        headers: { "X-CSRFToken": list.dataset.csrf },
        body,
      });
      ok = response.ok;
    } catch {
      ok = false;
    }
    status.textContent = ok ? status.dataset.saved : status.dataset.error;
    status.classList.toggle("order-status--error", !ok);
  }

  Sortable.create(list, {
    handle: ".waypoint-card__handle",
    animation: reduceMotion ? 0 : 150,
    ghostClass: "waypoint-card--ghost",
    chosenClass: "waypoint-card--chosen",
    onEnd: (event) => {
      if (event.oldIndex !== event.newIndex) saveOrder();
    },
  });

  list.addEventListener("keydown", (event) => {
    const handle = event.target.closest(".waypoint-card__handle");
    if (!handle || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const card = handle.closest(".waypoint-card");
    if (event.key === "ArrowUp" && card.previousElementSibling) {
      card.previousElementSibling.before(card);
    } else if (event.key === "ArrowDown" && card.nextElementSibling) {
      card.nextElementSibling.after(card);
    } else {
      return;
    }
    handle.focus();
    saveOrder();
  });

  renumber();
}
