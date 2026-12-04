#!/bin/sh
# Run as the test user under xvfb-run and dbus-run-session, inside the isolated lab.
set -eu
export GTK_A11Y=atspi XDG_SESSION_TYPE=x11 XDG_CURRENT_DESKTOP=GNOME
export XDG_RUNTIME_DIR=/tmp/orca-runtime
mkdir -p -m 700 "$XDG_RUNTIME_DIR"
openbox >/tmp/window-manager.log 2>&1 &
mkdir -p "$HOME/.local/share/orca"
printf '%s\n' 'from orca import debug' 'if debug.debugFile: debug.debugFile.reconfigure(line_buffering=True)' >"$HOME/.local/share/orca/orca-customizations.py"
python3 -c "from gi.repository import Gio; Gio.Settings.new('org.gnome.desktop.a11y.applications').set_boolean('screen-reader-enabled', True); Gio.Settings.sync()"
printf 'pcm.!default { type null }\n' >"$HOME/.asoundrc"
mkdir -p "$HOME/.config/speech-dispatcher"
printf 'AudioOutputMethod "alsa"\nDefaultModule espeak-ng\nAddModule "espeak-ng" "sd_espeak-ng" "espeak-ng.conf"\n' >"$HOME/.config/speech-dispatcher/speechd.conf"
speech-dispatcher -d >/tmp/dispatcher.log 2>&1 || true
orca --debug-file=/tmp/orca.trace --debug -e speech >/tmp/orca-console 2>&1 &
orca_pid=$!
sleep 2
mkdir -p /tmp/orca-profile/Default
printf '%s\n' '{"translate":{"enabled":false},"intl":{"accept_languages":"uz,en-US,en"}}' > /tmp/orca-profile/Default/Preferences
path=/
if [ "${LAB_MODE:-room}" = in-person ]; then path=/yonma-yon; fi
chromium --no-sandbox --no-first-run --disable-dev-shm-usage --no-proxy-server \
  --disable-features=Translate --disable-translate --no-default-browser-check \
  --force-renderer-accessibility --ignore-certificate-errors-spki-list="$LAB_CERT_PIN" \
  --user-data-dir=/tmp/orca-profile --app="https://room.test:8443$path" >/tmp/chrome.log 2>&1 &
sleep 4
window=$(xdotool search --sync --onlyvisible --class chromium | tail -1)
xdotool windowactivate --sync "$window" || xdotool windowfocus --sync "$window"
key() { xdotool key --clearmodifiers "$1"; sleep 0.8; }
spoken() {
  for attempt in $(seq 1 30); do
    if grep -F 'SPEECH OUTPUT:' /tmp/orca.trace | grep -Fqi "$1"; then return 0; fi
    sleep 0.5
  done
  echo "Missing spoken output: $1" >&2
  return 1
}
tab_to() {
  for i in $(seq 1 32); do
    key Tab
    focused=$(python3 /lab/focus.py)
    if printf '%s\n' "$focused" | grep -Fqi "$1"; then return 0; fi
  done
  echo "Missing spoken focus: $1" >&2
  return 1
}
if [ "${LAB_MODE:-room}" = in-person ]; then
  tab_to 'Nima demoqchisiz'
  xdotool type --delay 60 'Chipta kerak'
  tab_to 'Katta qilib'
  key Return
  spoken 'Chipta kerak'
  python3 /lab/focus.py | grep -F 'Chipta kerak'
  tab_to 'Javob berish'
  key Return
  xdotool type --delay 60 'Soat 11'
  tab_to 'Katta qilib'
  key Return
  spoken 'Soat 11'
  python3 /lab/focus.py | grep -F 'Soat 11'
  kill -TERM "$orca_pid"
  wait "$orca_pid" || true
  echo 'Orca confirmed both presented turns and speaker handover'
  exit 0
fi
tab_to 'Suhbatni boshlash'
key Return
sleep 1
key shift+Tab
key Tab
sleep 1
xdotool type --delay 85 'Orca sinovi'
key Tab
xdotool type --delay 85 'Mehmon'
tab_to 'roziman'
key space
key Tab
key Return
sleep 2
tab_to 'Xabaringiz'
xdotool type --delay 85 'Salom sinov'
key ctrl+Return
sleep 2
tab_to 'Taklif qilish'
key Return
python3 /lab/peer_says.py &
peer=$!
for i in $(seq 1 50); do [ ! -e /tmp/peer-ready ] || break; sleep 0.3; done
test -e /tmp/peer-ready
key Escape
tab_to 'Xabaringiz'
touch /tmp/send-now
wait "$peer"
spoken 'Sinovchi. Xabar yetib keldi'
kill -TERM "$orca_pid"
wait "$orca_pid" || true
for label in 'Suhbatni boshlash' 'Xona nomi' 'Ismingiz' 'roziman' 'Orca sinovi' 'Ulangan' 'Xabaringiz' 'Sinovchi. Xabar yetib keldi'; do
  if grep -F 'SPEECH OUTPUT:' /tmp/orca.trace | grep -Fqi "$label"; then
    printf 'Orca output confirmed: %s\n' "$label"
  fi
done
