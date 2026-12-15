// Full-screen map of the adventures page, on OpenStreetMap's public tiles.
const map = L.map("map", { worldCopyJump: true }).setView([20, 0], 2);

addMapTypes(map);

// The adventures, each at its first quest: the ones the player has completed on a glow
// pin with a check, the ones in play on a green pin with footprints, the others on the
// orange pin with a flag. The player's own add a dark edge and a star badge. Tapping one
// shows its popup, rendered by the page in a <template> (its image loads only then).
const mapElement = document.getElementById("map");
const adventures = JSON.parse(document.getElementById("adventure-markers").textContent);

// A guest's progress is in their browser, not in the page: which adventures are started
// or completed comes from it, and the legend shows the "playing" entry when it applies.
const guest = mapElement.dataset.guest !== undefined;
if (guest) {
  for (const adventure of adventures) {
    const entry = guestProgress.get(adventure.id);
    adventure.played = entry !== null;
    adventure.completed = Boolean(entry?.finishedAt);
  }
  const playing = adventures.filter((a) => a.played && !a.completed).length;
  document.querySelector("[data-legend=playing]")?.toggleAttribute("hidden", !playing);
}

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

function adventurePopup(adventure) {
  const template = document.getElementById(`adventure-popup-${adventure.id}`);
  const popup = document.importNode(template.content, true).firstElementChild;
  if (guest) fillGuestPopup(popup, adventure);
  return popup;
}

// The popup is rendered as for a player who hasn't started: a guest's progress, the
// "Continue" label and the link to delete the progress are filled in and shown here.
function fillGuestPopup(popup, adventure) {
  const play = popup.querySelector("[data-play]");
  play.addEventListener("submit", () => guestProgress.start(adventure.id));
  const entry = guestProgress.get(adventure.id);
  if (!entry) return;
  const { done } = playStates({
    guest: true,
    adventure: adventure.id,
    quests: adventure.quests,
    sequential: adventure.sequential,
  });
  const progress = popup.querySelector(".adventure-progress");
  progress.querySelectorAll("li").forEach((segment, index) => {
    segment.classList.toggle("adventure-progress__done", index < done);
  });
  const count = progress.querySelector(".adventure-progress__count");
  count.textContent = count.textContent.replace("{done}", done);
  progress.querySelector("[data-note]").hidden = !(entry.finishedAt && done < adventure.quests.length);
  progress.hidden = false;
  for (const label of play.querySelectorAll("[data-label]")) {
    label.hidden = label.dataset.label !== "continue";
  }
  const remove = popup.querySelector("[data-delete]");
  remove.hidden = false;
  remove.addEventListener("confirmed", () => {
    guestProgress.remove(adventure.id);
    location.reload();
  });
}

const markers = [];

// The player's dot and its accuracy halo, once there is a position.
let dot = null;
let accuracy = null;

for (const adventure of adventures) {
  const marker = L.marker([adventure.lat, adventure.lng], {
    icon: adventureIcon(adventure),
    title: adventure.name,
    // Where pins overlap, the ones in play stay on top, then the completed ones, then
    // the player's own.
    zIndexOffset: adventure.completed ? 1500 : adventure.played ? 2000 : adventure.mine ? 1000 : 0,
  });
  marker.bindPopup(() => adventurePopup(adventure), {
    closeButton: false,
    className: "adventure-popup-wrapper",
    // Its width is set by the stylesheet.
    maxWidth: 320,
    // Panned to fit whole on the map; it may cover the map's buttons. Sideways, the
    // stylesheet leaves 1.5rem (24px) each side on phones: the same padding centres it.
    autoPanPadding: [24, 16],
  });
  markers.push({ adventure, marker });
}

const markersById = new Map(markers.map((entry) => [String(entry.adventure.id), entry]));

// The list view: the same adventures as cards, the nearest to the player first (in the
// page's order without a position). Tapping a card shows its adventure on the map. The
// chosen view is kept for the browser session.
const VIEW_KEY = "geoadventures:map-view";
const mapPage = mapElement.parentElement;
const listView = document.getElementById("list-view");
const listOrder = document.getElementById("list-view-order");
const listEmpty = document.getElementById("list-view-empty");
const viewButton = document.getElementById("view-button");
const cardList = listView.querySelector(".adventure-list");
const cards = [...cardList.querySelectorAll(".adventure-card")];

function distanceOf(card) {
  const { adventure } = markersById.get(card.dataset.adventure);
  return dot ? dot.getLatLng().distanceTo([adventure.lat, adventure.lng]) : null;
}

// Shows the cards that match the filters, with their distance; with reorder, also sorts
// them by it. Without reorder the cards keep their places, so they don't jump under the
// player's thumb as the position changes.
function updateList({ reorder = false } = {}) {
  let shown = 0;
  for (const card of cards) {
    card.hidden = !matches(markersById.get(card.dataset.adventure).adventure);
    if (!card.hidden) shown++;
    const distance = distanceOf(card);
    const away = card.querySelector("[data-distance]");
    away.hidden = distance === null;
    if (distance !== null) away.textContent = formatDistance(distance);
  }
  listEmpty.hidden = shown > 0;
  listEmpty.textContent = createdOnly && !filtered() ? listEmpty.dataset.created : listEmpty.dataset.empty;
  if (drafts) drafts.hidden = !createdOnly;
  if (createButton) createButton.hidden = !createdOnly;
  listOrder.textContent = dot ? listOrder.dataset.sorted : listOrder.dataset.unsorted;
  if (reorder && dot) {
    const sorted = cards.map((card) => [distanceOf(card), card]).sort((a, b) => a[0] - b[0]);
    cardList.append(...sorted.map(([, card]) => card));
  }
}

function showView(view) {
  const list = view === "list";
  if (list) updateList({ reorder: true });
  listView.hidden = !list;
  mapPage.classList.toggle("map-page--list", list);
  const label = list ? viewButton.dataset.mapLabel : viewButton.dataset.listLabel;
  viewButton.setAttribute("aria-label", label);
  viewButton.title = label;
  try {
    sessionStorage.setItem(VIEW_KEY, view);
  } catch {
    // Without storage the view lasts until the page is left.
  }
}

viewButton.addEventListener("click", () => {
  map.closePopup();
  showView(listView.hidden ? "list" : "map");
});

listView.addEventListener("click", (event) => {
  const link = event.target.closest("[data-show-on-map]");
  if (!link) return;
  event.preventDefault();
  showView("map");
  const { marker } = markersById.get(link.closest(".adventure-card").dataset.adventure);
  map.setView(marker.getLatLng(), Math.max(map.getZoom(), 15));
  marker.openPopup();
});

// The "Created by you" tab of the list shows only the player's own adventures, on the
// list and on the map. It is kept for the browser session, and ?tab=created opens it.
const TAB_KEY = "geoadventures:list-tab";
const tabs = document.getElementById("list-view-tabs");
const createButton = document.getElementById("create-adventure");
const drafts = document.getElementById("list-view-drafts");
let createdOnly = false;

// Whether any filter is chosen.
function filtered() {
  return Object.values(filters).flat().length > 0;
}

function showTab(tab) {
  createdOnly = tab === "created";
  for (const option of tabs?.querySelectorAll("[data-tab]") ?? []) {
    if (option.dataset.tab === tab) option.setAttribute("aria-current", "page");
    else option.removeAttribute("aria-current");
  }
  try {
    sessionStorage.setItem(TAB_KEY, tab);
  } catch {
    // Without storage the tab lasts until the page is left.
  }
  applyFilters();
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

// The lowercase words of a text, ignoring accents.
function words(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/).filter(Boolean);
}

function matches(adventure) {
  const { name = [], progress = [], time = [], order = [], tags = [] } = filters;
  return (
    (!createdOnly || adventure.mine) &&
    words(name[0] ?? "").every((word) => words(adventure.name).some((w) => w.includes(word))) &&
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
  const name = filtersForm.elements.name.value.trim();
  if (name) chosen.name = [name];
  return chosen;
}

function fillForm() {
  for (const input of filtersForm.querySelectorAll("input[type=checkbox]")) {
    input.checked = (filters[input.name] || []).includes(input.value);
  }
  filtersForm.elements.name.value = filters.name?.[0] ?? "";
}

function applyFilters() {
  for (const { adventure, marker } of markers) {
    if (matches(adventure)) marker.addTo(map);
    else marker.remove();
  }
  updateList();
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
  for (const input of filtersForm.querySelectorAll("input[type=checkbox]")) input.checked = false;
  filtersForm.elements.name.value = "";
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

tabs?.addEventListener("click", (event) => {
  const option = event.target.closest("[data-tab]");
  if (option) showTab(option.dataset.tab);
});
let savedTab = null;
try {
  savedTab = sessionStorage.getItem(TAB_KEY);
} catch {
  // No kept tab.
}
const opened = new URLSearchParams(location.search).get("tab") || savedTab;
if (tabs && opened === "created") showTab("created");

// An open popup hides the legend and the map's buttons, which would cover it.
map.on("popupopen popupclose", (event) => {
  mapElement.classList.toggle("map--popup-open", event.type === "popupopen");
});

// The player's position, followed while the page is open: a dot, and a halo as wide as
// the GPS accuracy. The first fix centers the map at street level; later fixes only move
// the dot, so the map does not jump back while the player looks around. Until the first
// fix or a failure, a panel covers the world view; without a position (permission
// denied, no signal, timeout) the map stays on the world view.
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
    radius: 6,
    className: "player-dot",
    interactive: false,
    pane: "player",
  }).addTo(map);
  if (!sharedAdventure) map.setView(event.latlng, 16);
  centerButton.hidden = false;
  stopLocating();
});

// The first fix sorts the list; later ones only update its distances.
let listSorted = false;
map.on("locationfound", () => {
  updateList({ reorder: !listSorted });
  listSorted = true;
});

map.on("locationfound", (event) => {
  savePosition(event.latlng.lat, event.latlng.lng, event.accuracy, event.timestamp);
});

map.on("locationerror", stopLocating);

try {
  showView(new URLSearchParams(location.search).get("tab") === "created" ? "list" : sessionStorage.getItem(VIEW_KEY) || "map");
} catch {
  showView("map");
}

// A shared link (#adventure-<id>) opens that adventure's popup, and the first fix doesn't
// move the map away from it. An adventure the player can't see is ignored.
const sharedAdventure = markersById.get(location.hash.match(/^#adventure-(\d+)$/)?.[1]);
if (sharedAdventure) {
  showView("map");
  sharedAdventure.marker.addTo(map);
  map.setView(sharedAdventure.marker.getLatLng(), 16);
  sharedAdventure.marker.openPopup();
  stopLocating();
}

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
