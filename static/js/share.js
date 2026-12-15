// Buttons with data-share share their adventure's link (data-url, data-title, data-text):
// through the phone's share sheet when there is one, otherwise by copying the link.
// Listens while capturing: Leaflet stops clicks inside popups from bubbling.
const toast = document.getElementById("toast");
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("toast--visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("toast--visible"), 2500);
}

async function copy(url) {
  try {
    await navigator.clipboard.writeText(url);
    showToast(toast.dataset.copied);
  } catch {
    showToast(toast.dataset.failed);
  }
}

document.addEventListener(
  "click",
  async (event) => {
    const button = event.target.closest("[data-share]");
    if (!button) return;
    const { title, text } = button.dataset;
    const url = new URL(button.dataset.url, location.href).href;
    if (!navigator.share) return copy(url);
    try {
      await navigator.share({ title, text, url });
    } catch (error) {
      // Closing the share sheet is not an error.
      if (error.name !== "AbortError") copy(url);
    }
  },
  true,
);
