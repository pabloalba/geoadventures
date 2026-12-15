// Forms with data-confirm ask in the confirm dialog before they are submitted, and links
// with data-confirm before they are followed. The confirm button repeats the label of the
// form's submit button, or of the link. A form with data-local is not sent: it gets a
// "confirmed" event.
const dialog = document.getElementById("confirm-dialog");
let pending = null;

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!form.dataset.confirm) return;
  event.preventDefault();
  pending = form;
  const submitter = event.submitter || form.querySelector("[type=submit]");
  dialog.querySelector(".confirm__message").textContent = form.dataset.confirm;
  dialog.querySelector(".confirm__ok").textContent = submitter.textContent.trim();
  dialog.returnValue = "";
  dialog.showModal();
});

document.addEventListener("click", (event) => {
  const link = event.target.closest("a[data-confirm]");
  if (!link || !link.href) return;
  event.preventDefault();
  pending = link;
  dialog.querySelector(".confirm__message").textContent = link.dataset.confirm;
  dialog.querySelector(".confirm__ok").textContent = link.textContent.trim();
  dialog.returnValue = "";
  dialog.showModal();
});

// A tap on the backdrop cancels.
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

dialog.addEventListener("close", () => {
  if (dialog.returnValue === "ok") {
    if (pending instanceof HTMLFormElement) {
      // A form with data-local is handled by a script, which is told instead.
      if ("local" in pending.dataset) pending.dispatchEvent(new Event("confirmed"));
      else pending.submit();
    } else {
      location.href = pending.href;
    }
  }
  pending = null;
});
