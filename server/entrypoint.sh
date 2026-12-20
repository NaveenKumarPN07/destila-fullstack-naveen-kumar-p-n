#!/bin/sh
set -e
# Fail early with a useful message before touching the database.
node --input-type=module -e "import { readAllTables } from './src/ingestion/csv-reader.js'; import { env } from './src/config/env.js'; readAllTables(env.dataDir);"
# 1. schema: apply migrations if the project has any, otherwise create the schema from schema.prisma
if [ -d prisma/migrations ] && [ "$(ls -A prisma/migrations 2>/dev/null)" ]; then
  npx prisma migrate deploy
else
  npx prisma db push --skip-generate
fi
# 2. data: idempotent import (skipped when the CSV checksum matches the last successful import)
node src/ingestion/import-all.js
# 3. API
exec node src/server.js
