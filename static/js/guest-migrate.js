// Runs for a logged-in user: the progress made as a guest, kept in the browser (see
// guest-progress.js), goes to the server and is dropped from the browser. The page is
// reloaded when something was merged, so it shows it.
(async () => {
  const progress = guestProgress.all();
  if (!Object.keys(progress).length) return;
  try {
    const response = await fetch(document.body.dataset.migrateUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": document.body.dataset.csrf },
      body: JSON.stringify(progress),
    });
    if (!response.ok) return;
    const { migrated } = await response.json();
    guestProgress.clear();
    if (migrated) location.reload();
  } catch {
    // Offline: it is sent on the next page.
  }
})();
