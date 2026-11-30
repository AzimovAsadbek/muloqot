#!/bin/sh
set -eu
umask 077
printf 'static-auth-secret=%s\n' "$LAB_TURN_SECRET" >/tmp/turn.conf
awk '/^(user-quota|total-quota|max-bps|bps-capacity|min-port|max-port)=/' \
  /lab-turn-example.conf >>/tmp/turn.conf
set --
if [ "$LAB_UDP" = off ]; then set -- --no-udp; fi
exec turnserver -c /tmp/turn.conf --realm=mesh.test --use-auth-secret \
  --fingerprint --no-tls --no-dtls --no-cli --no-multicast-peers --no-software-attribute \
  --relay-ip=172.30.218.2 \
  --denied-peer-ip=0.0.0.0-255.255.255.255 --allowed-peer-ip=172.30.218.2 "$@"
