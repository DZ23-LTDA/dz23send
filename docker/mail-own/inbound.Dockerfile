# The inbound service has no architecture-specific build dependencies. Keep
# compilation on the native builder and reserve ARM64 emulation for the final
# runtime image smoke test.
FROM --platform=$BUILDPLATFORM node:24.22.3-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS build
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PNPM_HOME:$PATH"
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/inbound/package.json apps/inbound/tsconfig.json ./apps/inbound/
COPY apps/inbound/src ./apps/inbound/src
RUN pnpm install --frozen-lockfile --filter @dz23/inbound
RUN pnpm --filter @dz23/inbound run build

FROM node:24.22.3-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5
WORKDIR /app
RUN addgroup -S dz23 && adduser -S dz23 -G dz23 \
  && mkdir -p /var/lib/dz23 \
  && chown -R dz23:dz23 /var/lib/dz23
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/inbound/package.json ./apps/inbound/package.json
COPY --from=build /app/apps/inbound/node_modules ./apps/inbound/node_modules
COPY --from=build /app/apps/inbound/dist ./apps/inbound/dist
USER dz23
CMD ["node", "apps/inbound/dist/server.js"]
