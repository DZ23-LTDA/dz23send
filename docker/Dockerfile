FROM node:24.22.3-alpine3.24@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME/bin:$PNPM_HOME:$PATH"
ENV SKIP_ENV_VALIDATION="true"
ENV DOCKER_OUTPUT 1
ENV NEXT_TELEMETRY_DISABLED 1
ENV NEXT_PUBLIC_IS_CLOUD="false"
# The image build resolves a large pruned workspace from the public registry.
# Keep transient registry slowness from aborting a reproducible build while
# still failing after bounded retries.
ENV npm_config_fetch_timeout=600000
ENV npm_config_fetch_retries=5
ENV npm_config_fetch_retry_maxtimeout=300000
ENV pnpm_config_fetch_timeout=1200000
ENV pnpm_config_fetch_retries=5
ENV pnpm_config_fetch_retry_maxtimeout=300000
# The public registry is intermittently slow in the probe environment. Keep
# metadata requests bounded so one saturated connection does not invalidate the
# whole reproducible image build.
ENV npm_config_network_concurrency=4
ENV pnpm_config_network_concurrency=4

RUN corepack enable

FROM base AS builder
RUN apk add --no-cache libc6-compat
# Set working directory
WORKDIR /app
# Replace <your-major-version> with the major version installed in your repository. For example:
# RUN yarn global add turbo@^2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json ./
COPY ./apps/web ./apps/web
COPY ./packages ./packages
RUN pnpm add -g turbo@^2.11.10

# Generate a partial monorepo with a pruned lockfile for a target workspace.
# Assuming "web" is the name entered in the project's package.json: { name: "web" }
RUN pnpm turbo prune web --docker

# Add lockfile and package.json's of isolated subworkspace
FROM base AS installer
RUN apk add --no-cache libc6-compat
WORKDIR /app

# First install the dependencies (as they change less often)
COPY .gitignore .gitignore
COPY --from=builder /app/out/json/ .
COPY --from=builder /app/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

# Build arguments for version information
# Placed after install to preserve dependency cache when version changes
ARG APP_VERSION=unknown
ARG GIT_SHA=unknown

# Set version as environment variables for Next.js build
ENV NEXT_PUBLIC_APP_VERSION=$APP_VERSION
ENV NEXT_PUBLIC_GIT_SHA=$GIT_SHA

# Build the project
COPY --from=builder /app/out/full/ .

RUN pnpm turbo run build --filter=web...

# Produce an isolated production dependency tree for the runtime image. This
# keeps Prisma's CLI and engine closure local, so migrations never invoke pnpx
# or download packages at runtime.
RUN pnpm --filter web deploy --prod --legacy /app/runtime-web
RUN cd /app/runtime-web \
  && PRISMA_GENERATE_SKIP_AUTOINSTALL=1 \
    node /app/runtime-web/node_modules/prisma/build/index.js generate \
      --schema=/app/runtime-web/prisma/schema.prisma

FROM base AS runner
WORKDIR /app

COPY --from=installer /app/apps/web/next.config.js .
COPY --from=installer /app/apps/web/package.json .
COPY --from=installer /app/pnpm-lock.yaml .


# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=installer  /app/apps/web/.next/standalone ./
COPY --from=installer  /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=installer  /app/apps/web/public ./apps/web/public

# Copy prisma files
COPY --from=installer  /app/apps/web/prisma/schema.prisma ./apps/web/prisma/schema.prisma
COPY --from=installer  /app/apps/web/prisma/migrations ./apps/web/prisma/migrations
# Copy the isolated production dependency tree, including Prisma and its
# migration engines.
COPY --from=installer /app/runtime-web/node_modules ./node_modules

# pnpm deploy keeps transitive Prisma packages in the virtual store. Expose
# the package links the CLI resolves from the image root without relying on a
# workspace symlink layout.
RUN for package in engines engines-version debug fetch-engine get-platform config; do \
    target=$(find "/app/node_modules/.pnpm" -type d -path "*/node_modules/@prisma/$package" | head -n 1); \
    if [ -n "$target" ] && [ ! -e "/app/node_modules/@prisma/$package" ]; then \
      ln -s "$target" "/app/node_modules/@prisma/$package"; \
    fi; \
  done

# The runtime only needs to read the traced application and execute Node.
# Keep the image non-root; deployment-specific bind permissions belong to the
# service definition, not the application image.
USER node

# set this so it throws error where starting server
ENV SKIP_ENV_VALIDATION="false"

COPY  ./docker/start.sh ./start.sh

CMD ["sh", "start.sh"]
