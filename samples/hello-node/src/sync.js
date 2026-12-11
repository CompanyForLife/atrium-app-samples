// Keeping in sync with COHO without wasting the organisation's credits.
// See atrium-app-developer-spec.md §5.7. Every Public API read costs 1 credit,
// every write costs 2. atrium/logs: first 500 successful writes per connection
// per UTC day are free, then 2. Failed calls cost nothing.
//
// The pattern:
//   1. Prefer events (triggers.events, e.g. message.created). Read only the record the event names.
//   2. Otherwise poll a list with a "changed since" filter (afterTime / updatedAfter).
//   3. Never re-read every tracked item on a timer. Always pass pageSize=100 on list calls, read a
//      full reference list (users, properties, rooms) at most once a day, and keep records you have
//      read: read one again only when an event or change filter says it changed.
//   4. 404 means gone: forget the reference. 400 means bad input: do not retry.
//   5. Back off after repeated failures and log each problem at most once a day.
//
// A poll looks like this:
//   if (!shouldPoll(state, 'maintenance', 'list')) return;
//   const startedAt = markAttempt(state, 'maintenance');
//   try {
//     // GET /maintenance?pageSize=100&updatedAfter=<changedSince(...)>, or no filter on the first run
//     await readMaintenanceUpdatedAfter(changedSince(state, 'maintenance'));
//     markChecked(state, 'maintenance', startedAt);
//   } catch { markFailed(state, 'maintenance'); }
// Leads have no change filter yet: page newest first and stop at the boundary from your last fully completed poll.
//
// State is a plain JSON-serialisable object so it can live in the app's saved state file.
// Keys are your own names (a list, a conversation reference); only own keys are ever read.

export const MIN_POLL_INTERVAL_MS = {
  messaging: 5 * 60 * 1000,
  list: 15 * 60 * 1000,
  report: 60 * 60 * 1000,
};

export const CHANGE_OVERLAP_MS = 60 * 1000;
export const MAX_IDLE_MS = 14 * 24 * 60 * 60 * 1000;
export const FAILURES_BEFORE_BACKOFF = 5;
export const BACKOFF_INTERVAL_MS = 60 * 60 * 1000;
export const LOG_DEDUPE_MS = 24 * 60 * 60 * 1000;

export function createSyncState() {
  const map = () => Object.create(null);
  return { lastAttempt: map(), lastCheck: map(), tracked: map(), failures: map(), lastLogged: map() };
}

// Reads and writes only the map's own keys, so names like 'constructor' or '__proto__'
// are safe, including on state reloaded from JSON (ordinary objects).
function own(map, key) {
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

function put(map, key, value) {
  Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });
}

// True when a poll of this kind may run now. Use with your own timer, and call
// markAttempt before the poll's first request so failed polls also wait.
export function shouldPoll(state, key, kind, now = Date.now()) {
  const interval = own(MIN_POLL_INTERVAL_MS, kind);
  if (!interval) throw new Error(`Unknown poll kind: ${kind}`);
  const failure = own(state.failures, key);
  if (failure && failure.count >= FAILURES_BEFORE_BACKOFF && now - failure.at < BACKOFF_INTERVAL_MS) {
    return false;
  }
  const last = own(state.lastAttempt, key) ?? own(state.lastCheck, key);
  return last === undefined || now - last >= interval;
}

// Call just before a poll starts, whether or not it will succeed. Returns the start
// time to pass to markChecked once the poll succeeds.
export function markAttempt(state, key, now = Date.now()) {
  state.lastAttempt ??= {};
  put(state.lastAttempt, key, now);
  return now;
}

// Builds the query string value for afterTime / updatedAfter, with a small overlap
// so records saved during the previous check are not missed. Null on the first run.
export function changedSince(state, key) {
  const last = own(state.lastCheck, key);
  return last === undefined ? null : new Date(last - CHANGE_OVERLAP_MS).toISOString();
}

// Call when a poll succeeded. Pass the time the poll started, not when it finished.
// Ignores an older startedAt so a late overlapping poll cannot move the checkpoint backwards.
export function markChecked(state, key, startedAt) {
  const previous = own(state.lastCheck, key);
  if (previous !== undefined && startedAt < previous) return;
  put(state.lastCheck, key, startedAt);
  delete state.failures[key];
}

export function markFailed(state, key, now = Date.now()) {
  const previous = own(state.failures, key);
  put(state.failures, key, { count: (previous?.count ?? 0) + 1, at: now });
}

// Track an item (e.g. a conversation reference) only after the call that created it succeeded.
export function track(state, reference, now = Date.now()) {
  put(state.tracked, reference, { lastChange: now });
}

export function touch(state, reference, now = Date.now()) {
  const item = own(state.tracked, reference);
  if (item) item.lastChange = now;
}

// Stop following an item: it finished, or COHO returned 404 for it.
export function forget(state, reference) {
  delete state.tracked[reference];
}

// Drops items with no change for MAX_IDLE_MS. Returns the references removed.
export function pruneIdle(state, now = Date.now()) {
  const removed = [];
  for (const [reference, item] of Object.entries(state.tracked)) {
    if (now - item.lastChange >= MAX_IDLE_MS) {
      delete state.tracked[reference];
      removed.push(reference);
    }
  }
  return removed;
}

// What to do with a Public API response status for a tracked item.
// 'ok' | 'forget' (404, gone for good) | 'retry-later' (408, 429, 5xx) | 'skip' (any other
// 4xx: the same request will fail again, so do not retry it).
export function classifyStatus(status) {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 404) return 'forget';
  if (status === 408 || status === 429 || status >= 500) return 'retry-later';
  return 'skip';
}

// True when a log for this problem key has not been written in the last day.
// Call before POST atrium/logs and log only when it returns true.
export function shouldLog(state, problemKey, now = Date.now()) {
  const last = own(state.lastLogged, problemKey);
  if (last !== undefined && now - last < LOG_DEDUPE_MS) return false;
  put(state.lastLogged, problemKey, now);
  return true;
}

// Filters a message.created event before reading anything from the Public API.
// Example: only react to applicants writing in lead conversations.
export function isRelevantMessageEvent(data, { senderRoles, contextTypes } = {}) {
  if (!data || typeof data.conversationReference !== 'string' || !data.conversationReference) return false;
  if (data.isAutomated) return false;
  if (senderRoles && !senderRoles.includes(data.senderRole)) return false;
  if (contextTypes && !contextTypes.includes(data.contextType)) return false;
  return true;
}
