-- psql -U postgres -d skyroute -f 03_grants.sql   (run after 02)

-- Express: full control of app, read flightdata, update seats/flights for bookings
GRANT USAGE ON SCHEMA app TO express_user;
GRANT ALL ON ALL TABLES    IN SCHEMA app TO express_user;
GRANT ALL ON ALL SEQUENCES IN SCHEMA app TO express_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT ALL ON TABLES    TO express_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT ALL ON SEQUENCES TO express_user;

GRANT USAGE ON SCHEMA flightdata TO express_user;
GRANT SELECT ON ALL TABLES IN SCHEMA flightdata TO express_user;
GRANT UPDATE ON flightdata.seats, flightdata.flights TO express_user;

-- FastAPI: full control of flightdata, NO access to app
GRANT USAGE ON SCHEMA flightdata TO fastapi_user;
GRANT ALL ON ALL TABLES    IN SCHEMA flightdata TO fastapi_user;
GRANT ALL ON ALL SEQUENCES IN SCHEMA flightdata TO fastapi_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA flightdata GRANT ALL ON TABLES    TO fastapi_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA flightdata GRANT ALL ON SEQUENCES TO fastapi_user;