// Waypoint form: the position picker map, and adding options to a multiple choice quest.

// Position: the form shows a still preview map with the pin. The position is chosen in a
// full-screen picker, where the pin stays in the centre and the map moves under it: a
// swipe on the form can never move the waypoint by mistake. A new waypoint gets its pin
// at the user's location as soon as it is known, unless one was chosen first. The other
// waypoints of the adventure are shown as muted pins on both maps, for context, and
// listed below the picker's map: tapping one moves the map to it.
{
  const ZOOM = 17;
  const field = document.getElementById("position-field");
  const latInput = document.getElementById("id_lat");
  const lngInput = document.getElementById("id_lng");
  const { number, others } = JSON.parse(document.getElementById("map-data").textContent);

  function position() {
    if (!latInput.value || !lngInput.value) return null;
    return L.latLng(Number(latInput.value), Number(lngInput.value));
  }

  function addOthers(map) {
    for (const other of others) {
      L.marker([other.lat, other.lng], {
        icon: pinIcon(other.number, true),
        interactive: false,
        keyboard: false,
      }).addTo(map);
    }
  }

  // Without a position: the other waypoints, or else the world.
  function showSurroundings(map) {
    if (others.length) {
      map.fitBounds(
        others.map((w) => [w.lat, w.lng]),
        { padding: [48, 48], maxZoom: ZOOM },
      );
    } else {
      map.setView([20, 0], 2);
    }
  }

  const preview = L.map("position-map", {
    zoomControl: false,
    dragging: false,
    touchZoom: false,
    doubleClickZoom: false,
    scrollWheelZoom: false,
    boxZoom: false,
    keyboard: false,
  });
  waypointTiles().addTo(preview);
  addOthers(preview);
  let previewPin = null;

  function showPreview() {
    const latlng = position();
    field.toggleAttribute("data-set", Boolean(latlng));
    if (!latlng) {
      showSurroundings(preview);
      return;
    }
    if (previewPin) {
      previewPin.setLatLng(latlng);
    } else {
      previewPin = L.marker(latlng, { icon: pinIcon(number), interactive: false, keyboard: false });
      previewPin.addTo(preview);
    }
    preview.setView(latlng, ZOOM);
  }

  function setPosition(latlng) {
    latlng = latlng.wrap();
    latInput.value = latlng.lat.toFixed(6);
    lngInput.value = latlng.lng.toFixed(6);
    showPreview();
  }

  showPreview();

  if (!position() && navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!position()) setPosition(L.latLng(coords.latitude, coords.longitude));
      },
      () => {},
      { enableHighAccuracy: true },
    );
  }

  // The picker. Its map is made the first time it opens, once it has a size.
  const dialog = document.getElementById("position-picker");
  let picker = null;

  function openPicker() {
    dialog.showModal();
    if (picker) {
      picker.invalidateSize();
    } else {
      picker = L.map("picker-map", { worldCopyJump: true });
      waypointTiles().addTo(picker);
      addOthers(picker);
      // The pin lifts while the map moves, showing the exact point below it.
      picker.on("movestart", () => dialog.classList.add("picker--moving"));
      picker.on("moveend", () => dialog.classList.remove("picker--moving"));
      picker.on("locationfound", (event) => {
        picker.setView(event.latlng, Math.max(picker.getZoom(), ZOOM));
      });
    }
    const latlng = position();
    if (latlng) {
      picker.setView(latlng, ZOOM);
    } else {
      showSurroundings(picker);
      picker.locate({ enableHighAccuracy: true });
    }
  }

  document.getElementById("position-open").addEventListener("click", openPicker);
  // Tapping the preview opens the picker too (but not the map's attribution links).
  document.getElementById("position-map").addEventListener("click", (event) => {
    if (!event.target.closest("a")) openPicker();
  });
  document.getElementById("picker-locate").addEventListener("click", () => {
    picker.locate({ enableHighAccuracy: true });
  });
  for (const chip of dialog.querySelectorAll(".waypoint-chip")) {
    chip.addEventListener("click", () => {
      picker.setView([Number(chip.dataset.lat), Number(chip.dataset.lng)], Math.max(picker.getZoom(), ZOOM));
    });
  }
  document.getElementById("picker-cancel").addEventListener("click", () => dialog.close());
  document.getElementById("picker-confirm").addEventListener("click", () => {
    setPosition(picker.getCenter());
    dialog.close();
  });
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
