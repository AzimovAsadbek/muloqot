import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ROOM_LIMIT } from '@muloqot/contracts';

test('the pilot TURN budget admits a full room while both transports gather candidates', () => {
  const example = readFileSync(
    new URL('../../../infrastructure/turnserver.conf.example', import.meta.url),
    'utf8',
  );
  function value(key: string) {
    const entries = example.split('\n').filter((line) => line.startsWith(key + '='));
    assert.equal(entries.length, 1, 'Expected one active ' + key + ' setting');
    const number = Number(entries[0].slice(key.length + 1));
    assert.ok(Number.isSafeInteger(number) && number > 0, key + ' must be a positive limit');
    return number;
  }

  // Budget for UDP and TCP on both audio and video before the browser selects a bundled path.
  const perGuest = (ROOM_LIMIT - 1) * 2 * 2;
  const room = ROOM_LIMIT * perGuest;
  assert.ok(value('user-quota') >= perGuest, 'Per-guest allocation quota');
  assert.ok(value('total-quota') >= room, 'Total allocation quota');
  assert.ok(value('max-port') - value('min-port') + 1 >= room, 'UDP relay port range');
  assert.ok(Math.floor(value('bps-capacity') / value('max-bps')) >= room, 'Bandwidth reservations');
});
