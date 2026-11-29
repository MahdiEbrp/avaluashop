#!/usr/bin/env bash
#
# Idempotent local database for the dev server and the test suites.
#
# Uses two distinct PostgreSQL roles for defense-in-depth:
#   - shop_migrator: DDL owner used only for `prisma db push` (never SUPERUSER)
#   - shop:          least-privilege DML runtime user (`SELECT, INSERT, UPDATE, DELETE`)
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGDATA="${PGDATA_LOCAL:-/tmp/avaluashop-pgdata}"
PGPORT=5432
PGMIGRATOR_ROLE="shop_migrator"
PGMIGRATOR_PASSWORD="shop_migrator"
PGUSER_ROLE="shop"
PGPASSWORD_ROLE="shop"
PGDATABASE="avaluashop"
LOG="${PGDATA}.log"
MIGRATE_URL="postgresql://${PGMIGRATOR_ROLE}:${PGMIGRATOR_PASSWORD}@127.0.0.1:${PGPORT}/${PGDATABASE}?schema=public"
URL="postgresql://${PGUSER_ROLE}:${PGPASSWORD_ROLE}@127.0.0.1:${PGPORT}/${PGDATABASE}?schema=public"

say() { printf '\033[1m·\033[0m %s\n' "$*"; }
fail() { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

find_pgbin() {
   local found initdb
   found="$(ls -d /usr/lib/postgresql/*/bin /usr/pgsql-*/bin /usr/lib/pgsql/bin 2>/dev/null | sort -V | tail -1 || true)"
   if [ -z "$found" ]; then
      initdb="$(command -v initdb 2>/dev/null || true)"
      [ -n "$initdb" ] && found="$(dirname "$initdb")"
   fi
   [ -n "$found" ] || return 1
   echo "$found"
}

install_postgres() {
   if command -v apt-get >/dev/null; then
      say "installing postgresql (one time, ~20s)"
      sudo apt-get update -qq >/dev/null
      sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq postgresql postgresql-contrib >/dev/null
   elif command -v dnf >/dev/null; then
      say "installing postgresql (one time)"
      sudo dnf install -y -q postgresql-server >/dev/null
   else
      fail "postgresql is not installed and neither apt-get nor dnf is available"
   fi
}

running() { pg_isready -h 127.0.0.1 -p "$PGPORT" -q 2>/dev/null; }

grant_runtime_privileges() {
   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d "$PGDATABASE" -q <<SQL
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ${PGUSER_ROLE};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${PGUSER_ROLE};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${PGUSER_ROLE};
ALTER DEFAULT PRIVILEGES FOR ROLE ${PGMIGRATOR_ROLE} IN SCHEMA public
   GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${PGUSER_ROLE};
ALTER DEFAULT PRIVILEGES FOR ROLE ${PGMIGRATOR_ROLE} IN SCHEMA public
   GRANT USAGE, SELECT ON SEQUENCES TO ${PGUSER_ROLE};
SQL
}

boot() {
   PGBIN="$(find_pgbin || true)"
   if [ -z "${PGBIN:-}" ]; then
      install_postgres
      PGBIN="$(find_pgbin)" || fail "postgresql install did not produce binaries"
   fi
   say "postgres binaries: $PGBIN"

   if [ ! -s "$PGDATA/PG_VERSION" ]; then
      say "initialising a fresh cluster in .pgdata"
      mkdir -p "$PGDATA"
      "$PGBIN/initdb" -D "$PGDATA" -U "$USER" -A trust >/dev/null
   fi

   chmod 700 "$PGDATA"

   if running; then
      say "already accepting connections on ${PGPORT}"
   else
      if [ -f "$PGDATA/postmaster.pid" ]; then
         local stale_pid
         stale_pid="$(head -1 "$PGDATA/postmaster.pid")"
         if ! kill -0 "$stale_pid" 2>/dev/null; then
            say "clearing stale postmaster.pid (pid $stale_pid is gone)"
            rm -f "$PGDATA/postmaster.pid"
         fi
      fi
      say "starting postgres on 127.0.0.1:${PGPORT}"
      if ! "$PGBIN/pg_ctl" -D "$PGDATA" -l "$LOG" -w -t 30 \
            -o "-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1" start >/dev/null 2>&1; then
         say "existing cluster is unusable — rebuilding from scratch"
         tail -3 "$LOG" 2>/dev/null | sed 's/^/    /' || true
         rm -rf "$PGDATA"
         mkdir -p "$PGDATA"
         "$PGBIN/initdb" -D "$PGDATA" -U "$USER" -A trust >/dev/null
         chmod 700 "$PGDATA"
         "$PGBIN/pg_ctl" -D "$PGDATA" -l "$LOG" -w -t 30 \
            -o "-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1" start >/dev/null
      fi
   fi

   # Non-superuser migration owner + least-privilege runtime DML role
   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -tAc \
      "SELECT 1 FROM pg_roles WHERE rolname='$PGMIGRATOR_ROLE'" | grep -q 1 ||
      psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -q -c \
         "CREATE ROLE $PGMIGRATOR_ROLE LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$PGMIGRATOR_PASSWORD'"

   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -tAc \
      "SELECT 1 FROM pg_roles WHERE rolname='$PGUSER_ROLE'" | grep -q 1 ||
      psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -q -c \
         "CREATE ROLE $PGUSER_ROLE LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$PGPASSWORD_ROLE'"

   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -q -c \
      "ALTER ROLE $PGUSER_ROLE NOSUPERUSER NOCREATEDB NOCREATEROLE"

   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -tAc \
      "SELECT 1 FROM pg_database WHERE datname='$PGDATABASE'" | grep -q 1 ||
      psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d postgres -q -c \
         "CREATE DATABASE $PGDATABASE OWNER $PGMIGRATOR_ROLE"

   psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d "$PGDATABASE" -q -c \
      "ALTER SCHEMA public OWNER TO $PGMIGRATOR_ROLE"

   local rows
   rows="$(psql -h 127.0.0.1 -p "$PGPORT" -U "$USER" -d "$PGDATABASE" -tAc \
      "SELECT count(*) FROM \"Product\"" 2>/dev/null || true)"
   rows="${rows:-0}"

   if [ "$rows" = "0" ]; then
      say "pushing the Prisma schema (as ${PGMIGRATOR_ROLE})"
      ( cd "$ROOT" && DATABASE_URL="$MIGRATE_URL" npx prisma db push >/dev/null )
      grant_runtime_privileges
      say "seeding demo data (as least-privilege ${PGUSER_ROLE})"
      ( cd "$ROOT" && DATABASE_URL="$URL" npx prisma db seed 2>&1 | tail -3 )
   else
      grant_runtime_privileges
      say "already seeded ($rows products)"
   fi

   say "DATABASE_URL=$URL"
}

case "${1:-up}" in
   up)     boot ;;
   status) running && say "up on ${PGPORT}" || { say "down"; exit 1; } ;;
   stop)
      PGBIN="$(find_pgbin || true)"
      [ -n "${PGBIN:-}" ] && [ -s "$PGDATA/PG_VERSION" ] &&
         "$PGBIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null && say "stopped" ||
         say "nothing to stop"
      ;;
   *) fail "unknown command: $1 (use up|status|stop)" ;;
esac
