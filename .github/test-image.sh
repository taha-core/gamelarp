#!/usr/bin/env bash
# Runs the GameLarp Docker image (already built and tagged "gamelarp") against a fresh database
# in Docker, the way Render runs it (512 MB of memory, settings from environment variables), and
# checks it end to end. Used by .github/workflows/ci.yml.
#
#   bash .github/test-image.sh mysql   # MySQL 8.4, like start.cmd
#   bash .github/test-image.sh tidb    # TiDB, like TiDB Cloud (README, "Put it online")
set -euo pipefail

case "${1:-}" in
  mysql)
    docker run -d --name db -p 3306:3306 -e MYSQL_ROOT_PASSWORD=ci-password mysql:8.4 >/dev/null
    port=3306 user=root pass=ci-password ;;
  tidb)
    docker run -d --name db -p 4000:4000 pingcap/tidb:v8.5.8 >/dev/null
    port=4000 user=root pass= ;;
  *) echo "usage: $0 mysql|tidb" >&2; exit 2 ;;
esac

sql() { MYSQL_PWD="$pass" mysql -h127.0.0.1 -P"$port" -u"$user" --batch --skip-column-names "$@"; }
fail() { echo "FAIL  $*"; exit 1; }
cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && docker inspect app >/dev/null 2>&1; then
    echo "--- server log (last 80 lines)"; docker logs app 2>&1 | tail -80
  fi
  docker rm -f app db >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

echo "Waiting for the database..."
for _ in $(seq 1 90); do sql -e "SELECT 1" >/dev/null 2>&1 && break; sleep 2; done
echo "Database: $(sql -e 'SELECT VERSION()')"

# The same kind of address the README gives for TiDB Cloud, minus TLS (this database is local).
url="jdbc:mysql://127.0.0.1:$port/gamelarp?createDatabaseIfNotExist=true&sslMode=DISABLED&allowPublicKeyRetrieval=true&serverTimezone=UTC&characterEncoding=UTF-8"
docker run -d --name app --network host --memory 512m \
  -e PORT=8090 -e DB_URL="$url" -e DB_USERNAME="$user" -e DB_PASSWORD="$pass" -e FEATURES=true gamelarp >/dev/null

wait_for_app() {
  local start; start=$(date +%s)
  for _ in $(seq 1 120); do
    if curl -fsS -o /dev/null http://127.0.0.1:8090/api/auth/me; then
      echo "Server answered after $(($(date +%s) - start)) s"; return 0
    fi
    [ "$(docker inspect -f '{{.State.Running}}' app)" = true ] || fail "the server stopped while starting"
    sleep 1
  done
  fail "the server did not start within 2 minutes"
}
wait_for_app
# Java goes on without its list of classes when a file changed since, only more slowly.
if docker logs app 2>&1 | grep "\[cds"; then fail "the list of classes made in the Dockerfile is not used"; fi

node .github/smoke-test.mjs http://127.0.0.1:8090
echo "Memory in use: $(docker stats --no-stream --format '{{.MemUsage}}' app)"

echo "Restarting the server: the tables already exist and the data must survive..."
docker restart app >/dev/null
wait_for_app
curl -fsS http://127.0.0.1:8090/api/games/hades/reviews | grep -q "Automated deployment check" \
  || fail "the review is gone after a restart"
echo "  ok    data survives a restart"

[ "$(sql gamelarp -e "SELECT COUNT(*) FROM library_entries")" = 1 ] || fail "expected 1 library row"
sql gamelarp -e "DELETE FROM users WHERE username LIKE 'ci\\_%'"
[ "$(sql gamelarp -e "SELECT COUNT(*) FROM library_entries")" = 0 ] \
  || fail "deleting a user did not delete their library (foreign key ON DELETE CASCADE)"
echo "  ok    deleting a user deletes their library"

# For information only: TiDB accepts CHECK constraints but enforces them only when
# tidb_enable_check_constraint is ON. The API validates everything first either way.
if sql gamelarp -e "INSERT INTO contact_messages (name, email, message) VALUES ('', '', '')" 2>/dev/null; then
  sql gamelarp -e "DELETE FROM contact_messages WHERE name = ''"
  echo "  info  CHECK constraints are not enforced here (the API's validation still applies)"
else
  echo "  info  CHECK constraints are enforced"
fi

echo "All image checks passed with $1."
