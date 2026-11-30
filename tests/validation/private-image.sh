#!/bin/sh
# Run the built non-root app without published ports, host media or credentials.
set -eu
docker run --rm -i --network none --read-only --tmpfs /tmp --entrypoint node "$1" --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {buildApp} from './apps/api/src/app.ts';
import {configuration} from './apps/api/src/config.ts';
assert.notEqual(process.getuid(),0);
const {app}=await buildApp(configuration({NODE_ENV:'production',APP_ORIGIN:'https://test.invalid',DATABASE_PATH:':memory:'}));
try {
  assert.equal((await app.inject('/healthz')).json().status,'ok');
  const home=await app.inject('/');
  assert.equal(home.statusCode,200);
  assert.match(home.body,/Imkon AI/i);
  assert.equal((await app.inject('/api/v1/capabilities')).json().reviewedSigns,false);
} finally {
  await app.close();
}
JS
