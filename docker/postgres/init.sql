-- Runs once when the Postgres volume is first created.
-- Extensions (pg_trgm, citext) are created by the Prisma migrations, not here.
-- Separate database for the API end-to-end tests:
CREATE DATABASE hospital_test OWNER hospital;
