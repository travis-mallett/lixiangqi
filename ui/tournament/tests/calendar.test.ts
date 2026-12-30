import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Tournament } from '../src/interfaces';
import { initModule } from '../src/tournament.calendar';

test('calendar includes the last day, carries overnight events and separates only overlapping lanes', () => {
  const start = new Date(2024, 1, 29, 23, 30);
  const nextDay = new Date(2024, 2, 1);
  const tour = (id: string, date: Date) =>
    ({ id, fullName: id, startsAt: date.getTime(), minutes: 60 }) as Tournament;
  document.body.innerHTML = '<div id="tournament-calendar"></div>';
  try {
    initModule({
      data: {
        since: start.getTime(),
        to: nextDay.getTime(),
        tournaments: [
          tour('late', start),
          tour('early', nextDay),
          tour('adjacent', new Date(2024, 2, 1, 0, 30)),
        ],
      },
    });
    const days = document.querySelectorAll('#tournament-calendar day');
    assert.equal(days.length, 2);
    assert.equal(days[0].querySelector('date')?.textContent, '29/02');
    assert.equal(days[0].querySelector('a')?.title, 'late - Thursday, 29/02/2024 23:30');
    assert.equal(days[1].querySelector('date')?.textContent, '01/03');
    const lanes = days[1].querySelectorAll('lane');
    assert.equal(lanes.length, 2);
    assert.equal(lanes[0].querySelectorAll('a').length, 2);
    assert.ok(lanes[0].querySelector('a.yesterday[href="/tournament/late"]'));
    assert.ok(lanes[1].querySelector('a[href="/tournament/early"]'));
  } finally {
    document.getElementById('tournament-calendar')?.remove();
  }
});

test('empty calendar links back to open tournaments', () => {
  document.body.innerHTML = '<div id="tournament-calendar"></div>';
  try {
    initModule({ data: { since: null, to: null, tournaments: [] } });
    assert.ok(document.querySelector('#tournament-calendar a[href="/tournament"]'));
    assert.equal(document.querySelector('#tournament-calendar day'), null);
  } finally {
    document.getElementById('tournament-calendar')?.remove();
  }
});
