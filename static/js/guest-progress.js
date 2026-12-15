// A guest's progress, kept in the browser (localStorage) instead of the database:
//   { [adventureId]: { startedAt, finishedAt?, attempts: [{ quest, given, isCorrect, outOfOrder, at }] } }
// Once the guest logs in, guest-migrate.js sends it to the server (guest_migrate view).
const GUEST_PROGRESS_KEY = "geoadventures:guest-progress";

const guestProgress = {
  all() {
    try {
      return JSON.parse(localStorage.getItem(GUEST_PROGRESS_KEY)) || {};
    } catch {
      return {};
    }
  },

  save(all) {
    try {
      if (Object.keys(all).length) localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(all));
      else localStorage.removeItem(GUEST_PROGRESS_KEY);
    } catch {
      // Without storage the progress is lost when the page is left.
    }
  },

  // The adventure's entry: it exists once the guest has started the adventure.
  get(id) {
    return this.all()[id] || null;
  },

  start(id) {
    const all = this.all();
    all[id] ??= { startedAt: new Date().toISOString(), attempts: [] };
    this.save(all);
  },

  // Stores an answer. Returns true when it completes the adventure: it is right and
  // every quest (questIds) has then a right answer, for the first time.
  addAttempt(id, { quest, given, isCorrect, outOfOrder }, questIds) {
    const all = this.all();
    const now = new Date().toISOString();
    const entry = (all[id] ??= { startedAt: now, attempts: [] });
    entry.attempts.push({ quest, given, isCorrect, outOfOrder, at: now });
    const right = new Set(entry.attempts.filter((a) => a.isCorrect).map((a) => a.quest));
    const finished = !entry.finishedAt && questIds.every((q) => right.has(q));
    if (finished) entry.finishedAt = now;
    this.save(all);
    return finished;
  },

  remove(id) {
    const all = this.all();
    delete all[id];
    this.save(all);
  },

  clear() {
    this.save({});
  },
};

// The state of each quest of an adventure, for the play pages (the server sends the
// context, see play_context in adventures/views.py): done (answered right), blocked
// (sequential adventures: every quest after the first one not done in order) or available.
// A quest answered right while blocked is done but doesn't unblock the next ones. A
// logged-in player's right answers come in the context, a guest's from the browser.
// Returns { states: {questId: state}, nextNumber (the quest to do before the blocked
// ones, null if none is blocked), done (how many quests are done) }.
function playStates(context) {
  const right = context.guest
    ? (guestProgress.get(context.adventure)?.attempts || []).filter((a) => a.isCorrect)
    : context.right;
  const done = new Set(right.map((a) => a.quest));
  const doneInOrder = new Set(right.filter((a) => !a.outOfOrder).map((a) => a.quest));
  const states = {};
  let nextNumber = null;
  context.quests.forEach((quest, index) => {
    if (context.sequential && nextNumber === null && !doneInOrder.has(quest)) {
      nextNumber = index + 1;
      states[quest] = done.has(quest) ? "done" : "available";
    } else if (done.has(quest)) {
      states[quest] = "done";
    } else {
      states[quest] = nextNumber ? "blocked" : "available";
    }
  });
  return { states, nextNumber, done: context.quests.filter((quest) => done.has(quest)).length };
}
