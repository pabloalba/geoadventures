// Quests page: the map with a numbered pin per quest, and the list of quest
// cards, reordered by dragging their handle (or with the arrow keys on it). Every new
// order is saved at once and renumbers the cards and the pins.
const list = document.getElementById("quest-list");

if (list) {
  const mapElement = document.getElementById("quests-map");
  const quests = JSON.parse(document.getElementById("quest-markers").textContent);
  const status = document.getElementById("order-status");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const map = L.map(mapElement);
  questTiles().addTo(map);

  const markers = new Map();
  for (const quest of quests) {
    const marker = L.marker([quest.lat, quest.lng], {
      icon: pinIcon(quest.number),
      keyboard: false,
    }).addTo(map);
    marker.on("click", () => showCard(quest.id));
    markers.set(String(quest.id), marker);
  }
  map.fitBounds(
    quests.map((quest) => [quest.lat, quest.lng]),
    { padding: [48, 48], maxZoom: 17 },
  );

  // In sequential adventures, the dashed trail joins the quests in order.
  const trail =
    mapElement.dataset.sequential === "true"
      ? L.polyline([], { className: "quest-trail", interactive: false }).addTo(map)
      : null;

  const cards = () => [...list.querySelectorAll(".quest-card")];

  function renumber() {
    cards().forEach((card, index) => {
      for (const number of card.querySelectorAll(".pin__number, .quest-card__sr-number")) {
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
    card.classList.remove("quest-card--found");
    void card.offsetWidth; // Restarts the highlight if it is still running.
    card.classList.add("quest-card--found");
  }

  // One request at a time, so the server can't store them out of order: a move made
  // while one is on its way is sent after it, with the order of that moment.
  let saving = false;
  let resend = false;

  async function saveOrder() {
    renumber();
    if (saving) {
      resend = true;
      return;
    }
    saving = true;
    status.textContent = "";
    let ok;
    do {
      resend = false;
      const body = new URLSearchParams();
      for (const card of cards()) body.append("ids", card.dataset.id);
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
    } while (resend);
    saving = false;
    status.textContent = ok ? status.dataset.saved : status.dataset.error;
    status.classList.toggle("order-status--error", !ok);
  }

  Sortable.create(list, {
    handle: ".quest-card__handle",
    animation: reduceMotion ? 0 : 150,
    ghostClass: "quest-card--ghost",
    chosenClass: "quest-card--chosen",
    onEnd: (event) => {
      if (event.oldIndex !== event.newIndex) saveOrder();
    },
  });

  list.addEventListener("keydown", (event) => {
    const handle = event.target.closest(".quest-card__handle");
    if (!handle || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const card = handle.closest(".quest-card");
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
