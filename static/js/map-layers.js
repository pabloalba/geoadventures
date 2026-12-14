// The map types of the full-screen maps, from OpenStreetMap's free tile servers, and the
// menu to switch between them (its markup: includes/map_layers.html). Beyond a server's
// own highest zoom (maxNativeZoom) its tiles are scaled up, so every type zooms to street
// level. The chosen type is remembered on this device.
function addMapTypes(map) {
  const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const layers = {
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

  const storageKey = "geoadventures.mapLayer";
  const menu = document.getElementById("map-layers");
  const button = document.querySelector('[popovertarget="map-layers"]');
  let current = null;

  function show(name) {
    if (!layers[name]) name = "standard";
    if (current) map.removeLayer(current);
    current = layers[name].addTo(map);
    for (const item of menu.querySelectorAll("[data-layer]")) {
      item.setAttribute("aria-pressed", item.dataset.layer === name);
    }
    localStorage.setItem(storageKey, name);
  }

  show(localStorage.getItem(storageKey));

  menu.addEventListener("click", (event) => {
    const item = event.target.closest("[data-layer]");
    if (!item) return;
    show(item.dataset.layer);
    menu.hidePopover();
  });

  // The menu drops down from its button, aligned to the button's right edge.
  menu.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    const rect = button.getBoundingClientRect();
    menu.style.top = `${rect.bottom + 6}px`;
    menu.style.right = `${document.documentElement.clientWidth - rect.right}px`;
  });
}
