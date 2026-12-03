#!/usr/bin/env bash
set -Eeuo pipefail

: "${CI_DB_ADMIN_PASSWORD:?CI_DB_ADMIN_PASSWORD es obligatorio}"
: "${CI_DB_MIGRATOR_PASSWORD:?CI_DB_MIGRATOR_PASSWORD es obligatorio}"
: "${CI_DB_APP_PASSWORD:?CI_DB_APP_PASSWORD es obligatorio}"

export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=postgres PGUSER=postgres
export PGPASSWORD="$CI_DB_ADMIN_PASSWORD"

psql -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE seguria_test_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD '${CI_DB_MIGRATOR_PASSWORD}';
CREATE ROLE seguria_test_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD '${CI_DB_APP_PASSWORD}';
CREATE DATABASE seguria_test ENCODING 'UTF8' TEMPLATE template0;
REVOKE ALL ON DATABASE seguria_test FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE seguria_test TO seguria_test_migrator;
GRANT CONNECT ON DATABASE seguria_test TO seguria_test_app;
COMMENT ON DATABASE seguria_test IS 'seguria:test';
SQL

export PGDATABASE=seguria_test
psql -v ON_ERROR_STOP=1 -c "ALTER SCHEMA public OWNER TO seguria_test_migrator;"
psql -v ON_ERROR_STOP=1 -c "REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO seguria_test_app;"
psql -v ON_ERROR_STOP=1 -c "CREATE SCHEMA seguria_meta AUTHORIZATION seguria_test_migrator; REVOKE ALL ON SCHEMA seguria_meta FROM PUBLIC;"
psql -v ON_ERROR_STOP=1 -c "ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seguria_test_app;"
psql -v ON_ERROR_STOP=1 -c "ALTER DEFAULT PRIVILEGES FOR ROLE seguria_test_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO seguria_test_app;"

# Secretos de autenticación efímeros, generados en cada ejecución y nunca impresos.
CI_JWT_ACCESS_SECRET=$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")
CI_CSRF_SECRET=$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")
cat > .env.test <<EOF
NODE_ENV=test
HOST=127.0.0.1
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=seguria_test
DB_POOL_MAX=5
DB_APP_USER=seguria_test_app
DB_APP_PASSWORD=$CI_DB_APP_PASSWORD
JWT_ACCESS_SECRET=$CI_JWT_ACCESS_SECRET
CSRF_SECRET=$CI_CSRF_SECRET
JWT_ISSUER=seguria-api
JWT_AUDIENCE=seguria-web
COOKIE_SECURE=false
EOF
cat > .env.test.migrations <<EOF
DB_MIGRATOR_USER=seguria_test_migrator
DB_MIGRATOR_PASSWORD=$CI_DB_MIGRATOR_PASSWORD
EOF
chmod 600 .env.test .env.test.migrations
