FROM debian:trixie-slim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends chromium coturn orca xvfb xauth dbus-x11 at-spi2-core xdotool socat iproute2 curl ca-certificates speech-dispatcher-espeak-ng fonts-dejavu-core python3-gi gir1.2-atspi-2.0 && rm -rf /var/lib/apt/lists/*
RUN useradd -m -s /bin/sh tester
RUN apt-get update && apt-get install -y --no-install-recommends openbox && rm -rf /var/lib/apt/lists/*
