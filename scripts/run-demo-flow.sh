#!/usr/bin/env bash
# Builds the backend, starts a throwaway copy on port 8081 with mock WhatsApp, mock payments and its own database
# (hostel_management_e2e), runs scripts/demo-flow.js against it, then stops it. The real demo data is not touched.
#   DEMO_OWNER_PASSWORD=... bash scripts/run-demo-flow.sh
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
(cd backend && mvn -B -q -DskipTests package)
cp backend/target/*.jar "$work/app.jar"

cd backend
SERVER_PORT=8081 DB_NAME=hostel_management_e2e APP_DB_CREATEDATABASE=true DEV_SEED_ENABLED=true SCHEDULING_ENABLED=false \
WHATSAPP_MODE=MOCK WHATSAPP_ACCESS_TOKEN= WHATSAPP_PHONE_NUMBER_ID= PAYMENT_PROVIDER=mock SPRING_PROFILES_ACTIVE=dev \
UPLOAD_DIR="$work/uploads" java -jar "$work/app.jar" > "$work/backend.log" 2>&1 &
pid=$!
trap 'kill $pid 2>/dev/null || true; wait $pid 2>/dev/null || true' EXIT
cd ..

for _ in $(seq 1 90); do
  curl -sf http://localhost:8081/actuator/health >/dev/null 2>&1 && break
  kill -0 $pid 2>/dev/null || { echo "Backend stopped; see $work/backend.log"; exit 1; }
  sleep 2
done
node scripts/demo-flow.js http://localhost:8081 || { echo "Backend log: $work/backend.log"; exit 1; }
