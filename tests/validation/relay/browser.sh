#!/bin/sh
set -eu
python3 /lab/resources.py &
socat TCP4-LISTEN:9223,fork,reuseaddr TCP4:127.0.0.1:9222 &
exec chromium --headless --no-sandbox --disable-dev-shm-usage --no-first-run \
  --no-proxy-server --disable-background-networking --disable-renderer-backgrounding \
  --disable-background-timer-throttling --disable-backgrounding-occluded-windows \
  --use-fake-device-for-media-stream --use-fake-ui-for-media-stream \
  --autoplay-policy=no-user-gesture-required \
  --remote-debugging-port=9222 --user-data-dir=/tmp/profile about:blank
