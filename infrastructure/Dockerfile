FROM node:24.22.3-alpine3.24 AS build
WORKDIR /srv
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY apps/api apps/api
COPY apps/web apps/web
COPY packages packages
COPY tsconfig.json .
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM alpine:3.24
RUN apk upgrade --no-cache && apk add --no-cache libstdc++ ca-certificates 'busybox>=1.37.0-r32' 'libcrypto3>=3.5.10-r0' && addgroup -g 1000 node && adduser -D -u 1000 -G node node
COPY --from=build /usr/local/bin/node /usr/local/bin/node
WORKDIR /srv
COPY --from=build /srv/node_modules node_modules
COPY --from=build /srv/packages/contracts packages/contracts
COPY --from=build /srv/apps/api/package.json apps/api/package.json
COPY --from=build /srv/apps/api/src apps/api/src
COPY --from=build /srv/apps/api/migrations apps/api/migrations
COPY --from=build /srv/apps/web/dist apps/web/dist
COPY package.json .
# Private source checkouts can arrive as 0700/0600. The non-root server must read
# its own code; ownership and write access stay with the image builder.
RUN chmod -R a+rX,go-w apps packages && chmod 0644 package.json && mkdir -p data && chown node:node data
USER node
ARG SOURCE_REVISION
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
ENV SOURCE_REVISION=$SOURCE_REVISION
ENV HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/srv/data/muloqot.sqlite
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","apps/api/src/main.ts"]
