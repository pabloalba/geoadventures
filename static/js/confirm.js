// Forms with data-confirm ask in the confirm dialog before they are submitted. The
// confirm button repeats the label of the form's submit button.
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

// A tap on the backdrop cancels.
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

dialog.addEventListener("close", () => {
  if (dialog.returnValue === "ok") pending.submit();
  pending = null;
});
