-- psql -U postgres -d skyroute -f 01_flightdata_tables.sql
SET search_path = flightdata;

CREATE TABLE airports (
  id         SERIAL PRIMARY KEY,
  code       CHAR(3) NOT NULL UNIQUE,
  name       VARCHAR(120) NOT NULL,
  city       VARCHAR(80)  NOT NULL,
  state      VARCHAR(80),
  latitude   NUMERIC(9,6) NOT NULL,
  longitude  NUMERIC(9,6) NOT NULL
);

CREATE TABLE airlines (
  id            SERIAL PRIMARY KEY,
  code          CHAR(2) NOT NULL UNIQUE,
  name          VARCHAR(80) NOT NULL,
  price_factor  NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  delay_factor  NUMERIC(4,2) NOT NULL DEFAULT 1.00
);

CREATE TABLE flights (
  id                BIGSERIAL PRIMARY KEY,
  flight_number     VARCHAR(10) NOT NULL,
  airline_id        INT NOT NULL REFERENCES airlines(id),
  origin_id         INT NOT NULL REFERENCES airports(id),
  destination_id    INT NOT NULL REFERENCES airports(id),
  departure_time    TIMESTAMPTZ NOT NULL,
  arrival_time      TIMESTAMPTZ NOT NULL,
  duration_minutes  INT NOT NULL CHECK (duration_minutes > 0),
  stops             INT NOT NULL DEFAULT 0,
  cabin_class       VARCHAR(20) NOT NULL DEFAULT 'economy'
                    CHECK (cabin_class IN ('economy','premium_economy','business')),
  base_price        NUMERIC(10,2) NOT NULL CHECK (base_price > 0),
  current_price     NUMERIC(10,2) NOT NULL CHECK (current_price > 0),
  total_seats       INT NOT NULL,
  available_seats   INT NOT NULL,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (origin_id <> destination_id),
  CHECK (arrival_time > departure_time),
  CHECK (available_seats >= 0 AND available_seats <= total_seats)
);

CREATE TABLE seats (
  id            BIGSERIAL PRIMARY KEY,
  flight_id     BIGINT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
  seat_no       VARCHAR(4) NOT NULL,
  seat_type     VARCHAR(10) CHECK (seat_type IN ('window','middle','aisle')),
  extra_price   NUMERIC(8,2) NOT NULL DEFAULT 0,
  is_available  BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (flight_id, seat_no)
);

CREATE TABLE price_history (
  id                 BIGSERIAL PRIMARY KEY,
  flight_id          BIGINT NOT NULL REFERENCES flights(id) ON DELETE CASCADE,
  price              NUMERIC(10,2) NOT NULL,
  days_to_departure  INT,
  recorded_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE flight_status (
  id             BIGSERIAL PRIMARY KEY,
  flight_id      BIGINT NOT NULL UNIQUE REFERENCES flights(id) ON DELETE CASCADE,
  status         VARCHAR(15) NOT NULL DEFAULT 'ON_TIME'
                 CHECK (status IN ('ON_TIME','DELAYED','CANCELLED','DEPARTED','ARRIVED')),
  delay_minutes  INT NOT NULL DEFAULT 0,
  delay_reason   VARCHAR(60),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- user_id is a plain number on purpose (no foreign key to the app schema)
CREATE TABLE user_searches (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT,
  origin_code       CHAR(3) NOT NULL,
  destination_code  CHAR(3) NOT NULL,
  travel_date       DATE NOT NULL,
  passengers        INT NOT NULL DEFAULT 1,
  sort_priority     VARCHAR(15),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chat_messages (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT,
  session_id  VARCHAR(40) NOT NULL,
  role        VARCHAR(10) NOT NULL CHECK (role IN ('user','assistant')),
  content     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_flights_route_date ON flights (origin_id, destination_id, departure_time);
CREATE INDEX idx_flights_departure  ON flights (departure_time);
CREATE INDEX idx_seats_flight_avail ON seats (flight_id, is_available);
CREATE INDEX idx_price_hist_flight  ON price_history (flight_id, recorded_at);
CREATE INDEX idx_searches_user      ON user_searches (user_id, created_at);
CREATE INDEX idx_chat_session       ON chat_messages (session_id, created_at);