// Waypoint form: the position picker map, and adding options to a multiple choice quest.

// Position: tapping the map places the pin (or moves it there); the pin can be dragged.
// The other waypoints of the adventure are shown as muted pins, for context.
{
  const latInput = document.getElementById("id_lat");
  const lngInput = document.getElementById("id_lng");
  const { number, others } = JSON.parse(document.getElementById("map-data").textContent);

  const map = L.map("position-map", { worldCopyJump: true });
  waypointTiles().addTo(map);
  for (const other of others) {
    L.marker([other.lat, other.lng], {
      icon: pinIcon(other.number, true),
      interactive: false,
      keyboard: false,
    }).addTo(map);
  }

  let pin = null;

  function setPosition(latlng) {
    latlng = latlng.wrap();
    latInput.value = latlng.lat.toFixed(6);
    lngInput.value = latlng.lng.toFixed(6);
    if (pin) {
      pin.setLatLng(latlng);
      return;
    }
    pin = L.marker(latlng, { icon: pinIcon(number), draggable: true, zIndexOffset: 1000 }).addTo(map);
    pin.on("dragend", () => setPosition(pin.getLatLng()));
  }

  map.on("click", (event) => setPosition(event.latlng));

  // Opens on the waypoint; a new one opens on the other waypoints, or else on the
  // user's location (on the world view until it is known, or without it).
  if (latInput.value && lngInput.value) {
    setPosition(L.latLng(Number(latInput.value), Number(lngInput.value)));
    map.setView(pin.getLatLng(), 17);
  } else if (others.length) {
    map.fitBounds(
      others.map((w) => [w.lat, w.lng]),
      { padding: [48, 48], maxZoom: 17 },
    );
  } else {
    map.setView([20, 0], 2);
    map.locate({ setView: true, maxZoom: 17 });
  }
}

// Options: "Add option" copies the formset's empty form, numbered as the next form.
// Removing an option checks its delete box, which hides it (in CSS).
{
  const list = document.getElementById("option-list");
  const template = document.getElementById("option-template");
  const total = document.getElementById("id_options-TOTAL_FORMS");

  document.getElementById("add-option").addEventListener("click", () => {
    const index = Number(total.value);
    const html = template.innerHTML.replaceAll("__prefix__", index);
    list.insertAdjacentHTML("beforeend", html);
    total.value = index + 1;
    list.lastElementChild.querySelector(".option__text").focus();
  });

  // A removed option can't stay as the correct one.
  list.addEventListener("change", (event) => {
    if (!event.target.matches('.option__remove input')) return;
    const option = event.target.closest(".option");
    option.querySelector('[name="correct"]').checked = false;
  });
}
