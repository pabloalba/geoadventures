// A challenge's page: after an answer, its result opens in a dialog, with confetti when
// it is right. The ?attempt in the URL is dropped, so reloading doesn't show it again.
const result = document.getElementById("result");

if (result) {
  history.replaceState(null, "", location.pathname);
  result.showModal();
  // The dialog itself takes the focus, so its button doesn't show a focus ring on phones.
  result.focus();
  if (result.classList.contains("result--right")) confetti();

  // A tap on the backdrop closes it, as "Try again" does.
  result.addEventListener("click", (event) => {
    if (event.target === result) result.close();
  });

  // Back to the answer, ready to change it.
  result.addEventListener("close", () => {
    const input = document.querySelector(".challenge input[type=text]");
    if (input) {
      input.focus();
      input.select();
    }
  });
}
