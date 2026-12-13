import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botJoins } from '../src/meetingLinks.ts';

const ev = (title: string) => ({ id: 'e1', calendarId: 'c', title, start: '2026-12-14T02:00:00.000Z', end: '2026-12-14T02:05:00.000Z', feed: 'link', meetUrl: 'https://meet.google.com/abc-defg-hij' }) as any;
const joins = (title: string, overrides = {}, mode: any = undefined) => botJoins(ev(title), mode, overrides, () => false);

test('the notetaker skips events titled [Reminder], unless switched on for one', () => {
  assert.equal(joins('[Reminder] Friday Backlog Reminder'), false);
  assert.equal(joins('[REMINDER] RAD Budget Check', {}, 'all'), false);
  assert.equal(joins('[Reminder] Friday Backlog Reminder', { e1: true }), true);
  assert.equal(joins('P&P :: Weekly Stand-In'), true);
  assert.equal(joins('Reminder campaign review'), true);
});
