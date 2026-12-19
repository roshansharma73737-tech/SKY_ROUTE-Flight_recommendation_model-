CREATE DATABASE skyroute;
\c skyroute

CREATE SCHEMA app;          -- real user data (Express)
CREATE SCHEMA flightdata;   -- synthetic data (FastAPI / data_gen)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'express_user') THEN
    CREATE USER express_user WITH PASSWORD 'express_pass';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'fastapi_user') THEN
    CREATE USER fastapi_user WITH PASSWORD 'fastapi_pass';
  END IF;
END $$;