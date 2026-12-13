#!/bin/sh

set -e

set -x

echo "Deploying prisma migrations"

node /app/node_modules/prisma/build/index.js migrate deploy --schema ./apps/web/prisma/schema.prisma

echo "Starting web server"

node apps/web/server.js

