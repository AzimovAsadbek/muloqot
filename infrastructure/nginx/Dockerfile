FROM nginx:1.30-alpine-slim
# Keep the upstream nginx package and its http-context include layout.
RUN apk add --no-cache --upgrade busybox busybox-binsh ssl_client libssl3 libcrypto3 'zlib>=1.4-r0'
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
