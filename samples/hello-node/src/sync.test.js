import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BACKOFF_INTERVAL_MS,
  FAILURES_BEFORE_BACKOFF,
  LOG_DEDUPE_MS,
  MAX_IDLE_MS,
  MIN_POLL_INTERVAL_MS,
  changedSince,
  classifyStatus,
  createSyncState,
  forget,
  isRelevantMessageEvent,
  markAttempt,
  markChecked,
  markFailed,
  pruneIdle,
  shouldLog,
  shouldPoll,
  touch,
  track,
} from './sync.js';

const T0 = Date.parse('2026-11-25T09:00:00Z');

test('first poll runs, then waits for the minimum interval', () => {
  const state = createSyncState();
  assert.equal(shouldPoll(state, 'conversations', 'messaging', T0), true);
  markChecked(state, 'conversations', T0);
  assert.equal(shouldPoll(state, 'conversations', 'messaging', T0 + 60_000), false);
  assert.equal(shouldPoll(state, 'conversations', 'messaging', T0 + MIN_POLL_INTERVAL_MS.messaging), true);
});

test('unknown poll kinds are rejected', () => {
  assert.throws(() => shouldPoll(createSyncState(), 'x', 'everySecond', T0));
  assert.throws(() => shouldPoll(createSyncState(), 'x', 'constructor', T0));
});

test('a failed poll still waits for the minimum interval', () => {
  const state = createSyncState();
  markAttempt(state, 'conversations', T0);
  markFailed(state, 'conversations', T0);
  assert.equal(shouldPoll(state, 'conversations', 'messaging', T0 + 1000), false);
  assert.equal(shouldPoll(state, 'conversations', 'messaging', T0 + MIN_POLL_INTERVAL_MS.messaging), true);
  assert.equal(changedSince(state, 'conversations'), null);
});

test('keys that match Object.prototype names behave like any other key', () => {
  const state = createSyncState();
  assert.equal(shouldPoll(state, 'constructor', 'list', T0), true);
  assert.equal(changedSince(state, 'constructor'), null);
  const reloaded = JSON.parse(JSON.stringify(state));
  assert.equal(shouldPoll(reloaded, 'toString', 'list', T0), true);
  assert.equal(changedSince(reloaded, 'toString'), null);
  assert.equal(shouldLog(reloaded, 'hasOwnProperty', T0), true);

  markAttempt(reloaded, '__proto__', T0);
  markFailed(reloaded, '__proto__', T0);
  assert.equal(shouldPoll(reloaded, '__proto__', 'list', T0 + 1000), false);
  assert.equal(JSON.parse(JSON.stringify(reloaded)).failures.__proto__.count, 1);
  assert.equal(shouldLog(reloaded, '__proto__', T0), true);
  assert.equal(shouldLog(reloaded, '__proto__', T0 + 1000), false);
  track(reloaded, '__proto__', T0);
  assert.equal(Object.getPrototypeOf(reloaded.tracked), Object.prototype);
  assert.deepEqual(Object.keys(reloaded.tracked), ['__proto__']);
  assert.deepEqual(pruneIdle(reloaded, T0 + MAX_IDLE_MS), ['__proto__']);
});

test('changedSince is null first time, then the last check minus a minute', () => {
  const state = createSyncState();
  assert.equal(changedSince(state, 'leads'), null);
  markChecked(state, 'leads', T0);
  assert.equal(changedSince(state, 'leads'), '2026-11-25T08:59:00.000Z');
});

test('markChecked ignores an older startedAt so a late poll cannot rewind the checkpoint', () => {
  const state = createSyncState();
  markChecked(state, 'maintenance', T0 + 60_000);
  markChecked(state, 'maintenance', T0);
  assert.equal(changedSince(state, 'maintenance'), '2026-11-25T09:00:00.000Z');
});

test('repeated failures back off to hourly until a success', () => {
  const state = createSyncState();
  for (let i = 0; i < FAILURES_BEFORE_BACKOFF; i += 1) {
    markAttempt(state, 'rent', T0);
    markFailed(state, 'rent', T0);
  }
  assert.equal(shouldPoll(state, 'rent', 'list', T0 + 20 * 60_000), false);
  assert.equal(shouldPoll(state, 'rent', 'list', T0 + BACKOFF_INTERVAL_MS), true);
  markChecked(state, 'rent', T0 + BACKOFF_INTERVAL_MS);
  assert.equal(state.failures.rent, undefined);
});

test('404 means forget, other 4xx means skip, 408/429/5xx means retry later', () => {
  assert.equal(classifyStatus(200), 'ok');
  assert.equal(classifyStatus(201), 'ok');
  assert.equal(classifyStatus(404), 'forget');
  assert.equal(classifyStatus(400), 'skip');
  assert.equal(classifyStatus(403), 'skip');
  assert.equal(classifyStatus(405), 'skip');
  assert.equal(classifyStatus(409), 'skip');
  assert.equal(classifyStatus(408), 'retry-later');
  assert.equal(classifyStatus(429), 'retry-later');
  assert.equal(classifyStatus(503), 'retry-later');
});

test('tracked items are forgotten on 404 and pruned when idle', () => {
  const state = createSyncState();
  track(state, 'conv-a', T0);
  track(state, 'conv-b', T0);
  forget(state, 'conv-a');
  assert.deepEqual(Object.keys(state.tracked), ['conv-b']);

  touch(state, 'conv-b', T0 + 1000);
  assert.deepEqual(pruneIdle(state, T0 + MAX_IDLE_MS), []);
  assert.deepEqual(pruneIdle(state, T0 + 1000 + MAX_IDLE_MS), ['conv-b']);
  assert.deepEqual(Object.keys(state.tracked), []);
});

test('the same problem is logged at most once a day', () => {
  const state = createSyncState();
  assert.equal(shouldLog(state, 'conversation-not-found:conv-a', T0), true);
  assert.equal(shouldLog(state, 'conversation-not-found:conv-a', T0 + 25_000), false);
  assert.equal(shouldLog(state, 'conversation-not-found:conv-b', T0 + 25_000), true);
  assert.equal(shouldLog(state, 'conversation-not-found:conv-a', T0 + LOG_DEDUPE_MS), true);
});

test('message.created events are filtered before any API call', () => {
  const event = {
    conversationReference: 'message-abcde',
    senderRole: 'applicant',
    contextType: 'lead',
    isAutomated: false,
  };
  const filter = { senderRoles: ['applicant'], contextTypes: ['lead'] };
  assert.equal(isRelevantMessageEvent(event, filter), true);
  assert.equal(isRelevantMessageEvent({ ...event, senderRole: 'manager' }, filter), false);
  assert.equal(isRelevantMessageEvent({ ...event, isAutomated: true }, filter), false);
  assert.equal(isRelevantMessageEvent({ ...event, conversationReference: '' }, filter), false);
  assert.equal(isRelevantMessageEvent(event), true);
});
