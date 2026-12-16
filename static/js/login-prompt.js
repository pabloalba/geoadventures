// Offers the login to a guest who arrives from outside the app (a shared link, a bookmark,
// the installed app), once per browser session. Moving around the app never asks again: the
// referrer is then a page of this site.
const prompt = document.getElementById("login-prompt");
const KEY = "geoadventures:login-prompt-shown";

function cameFromApp() {
  try {
    return new URL(document.referrer).origin === location.origin;
  } catch {
    return false;
  }
}

if (prompt && !cameFromApp() && !sessionStorage.getItem(KEY)) {
  sessionStorage.setItem(KEY, "1");
  prompt.showModal();
}

// A tap on the backdrop dismisses.
prompt?.addEventListener("click", (event) => {
  if (event.target === prompt) prompt.close();
});
