// A challenge's page: after an answer, its result opens in a dialog, with confetti when
// it is right. For a logged-in player the server renders the result dialog and the
// ?attempt in the URL is dropped, so reloading doesn't show it again. A guest's answer is
// checked by the server but kept in the browser (guest-progress.js): the page shows the
// part of the dialog that fits.
const result = document.getElementById("result");
const form = document.querySelector("form.challenge");
const isGuest = form.dataset.guest !== undefined;
const context = JSON.parse(document.getElementById("play-context").textContent);
const { states } = playStates(context);
const outOfOrder = states[context.quest] === "blocked";
// An answer to a blocked quest doesn't unblock the next one: the server is told.
form.elements.out_of_order.value = outOfOrder ? "1" : "";

function openResult() {
  result.showModal();
  // The dialog itself takes the focus, so its button doesn't show a focus ring on phones.
  result.focus();
  if (result.classList.contains("result--right")) confetti();
}

if (result) {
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

  if (!isGuest) {
    history.replaceState(null, "", location.pathname);
    openResult();
  }
}

// kind: "right", "finished" (the answer that completes the adventure), "wrong" or
// "unsent" (the answer didn't reach the server, or its reply was not understood).
function showResult(kind) {
  for (const part of result.querySelectorAll("[data-result]")) {
    part.hidden = !part.dataset.result.split(" ").includes(kind);
  }
  for (const title of result.querySelectorAll(".result__title")) title.removeAttribute("id");
  result.querySelector(".result__title:not([hidden])").id = "result-title";
  result.classList.toggle("result--right", kind === "right" || kind === "finished");
  result.classList.toggle("result--finished", kind === "finished");
  openResult();
}

if (isGuest) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    let answer;
    try {
      const response = await fetch(location.pathname, { method: "POST", body: new FormData(form) });
      if (!response.ok) throw new Error(response.statusText);
      answer = await response.json();
    } catch {
      showResult("unsent");
      return;
    }
    // An empty or unknown answer is not stored, as on the server.
    if (answer.given === null) return;
    const finished = guestProgress.addAttempt(
      context.adventure,
      {
        quest: context.quest,
        given: answer.given,
        isCorrect: answer.isCorrect,
        outOfOrder,
      },
      context.quests,
    );
    showResult(answer.isCorrect ? (finished ? "finished" : "right") : "wrong");
  });
}
