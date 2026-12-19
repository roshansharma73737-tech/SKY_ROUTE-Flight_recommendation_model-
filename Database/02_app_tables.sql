-- psql -U postgres -d skyroute -f 02_app_tables.sql   (run AFTER 01)
SET search_path = app;

-- ============ PAYMENT REGIONS (what each country can pay with) ============
CREATE TABLE payment_regions (
  region_code   CHAR(2) PRIMARY KEY,                 -- IN, US, GB ...
  country_name  VARCHAR(60) NOT NULL,
  currency      CHAR(3) NOT NULL,                    -- INR
  currency_symbol VARCHAR(4) NOT NULL,               -- ₹
  tax_percent   NUMERIC(5,2) NOT NULL DEFAULT 0,     -- GST for India
  timezone      VARCHAR(40) NOT NULL DEFAULT 'UTC',
  is_enabled    BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE payment_methods (
  id            SERIAL PRIMARY KEY,
  region_code   CHAR(2) NOT NULL REFERENCES payment_regions(region_code),
  method        VARCHAR(20) NOT NULL
                CHECK (method IN ('upi','card','netbanking','wallet')),
  display_name  VARCHAR(50) NOT NULL,
  config        JSONB NOT NULL DEFAULT '{}',         -- e.g. card networks
  sort_order    INT NOT NULL DEFAULT 0,
  is_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (region_code, method)
);

-- UPI apps, banks, wallets shown inside a method
CREATE TABLE payment_method_options (
  id            SERIAL PRIMARY KEY,
  method_id     INT NOT NULL REFERENCES payment_methods(id) ON DELETE CASCADE,
  code          VARCHAR(30) NOT NULL,
  name          VARCHAR(60) NOT NULL,
  sort_order    INT NOT NULL DEFAULT 0,
  is_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (method_id, code)
);

-- ============ USER & SECURITY ============
CREATE TABLE users (
  id                  BIGSERIAL PRIMARY KEY,
  full_name           VARCHAR(100) NOT NULL,
  email               VARCHAR(150) NOT NULL UNIQUE,
  phone               VARCHAR(15),
  country_code        CHAR(2) NOT NULL DEFAULT 'IN' REFERENCES payment_regions(region_code),
  password_hash       VARCHAR(255) NOT NULL,
  role                VARCHAR(20) NOT NULL DEFAULT 'user'
                      CHECK (role IN ('user','admin','gate_staff')),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  is_email_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  failed_login_count  INT NOT NULL DEFAULT 0,
  locked_until        TIMESTAMPTZ,
  last_login_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  ip_address  VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE login_history (
  id               BIGSERIAL PRIMARY KEY,
  user_id          BIGINT REFERENCES users(id) ON DELETE SET NULL,
  email_attempted  VARCHAR(150) NOT NULL,
  success          BOOLEAN NOT NULL,
  failure_reason   VARCHAR(50),
  ip_address       VARCHAR(45),
  user_agent       TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE password_resets (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE saved_passengers (
  id                BIGSERIAL PRIMARY KEY,
  user_id           BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name         VARCHAR(100) NOT NULL,
  dob               DATE,
  gender            VARCHAR(10),
  id_type           VARCHAR(20),
  id_number_masked  VARCHAR(30),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id             BIGSERIAL PRIMARY KEY,
  actor_user_id  BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action         VARCHAR(60) NOT NULL,
  entity_type    VARCHAR(40),
  entity_id      VARCHAR(40),
  details        JSONB,
  ip_address     VARCHAR(45),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ OFFERS ============
CREATE TABLE offers (
  id              BIGSERIAL PRIMARY KEY,
  code            VARCHAR(30) NOT NULL UNIQUE,
  description     TEXT,
  discount_type   VARCHAR(10) NOT NULL CHECK (discount_type IN ('percent','flat')),
  discount_value  NUMERIC(10,2) NOT NULL,
  max_discount    NUMERIC(10,2),
  min_amount      NUMERIC(10,2) NOT NULL DEFAULT 0,
  valid_from      TIMESTAMPTZ NOT NULL,
  valid_to        TIMESTAMPTZ NOT NULL,
  usage_limit     INT,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============ BOOKING ============
CREATE TABLE bookings (
  id            BIGSERIAL PRIMARY KEY,
  pnr           CHAR(6) UNIQUE,
  user_id       BIGINT NOT NULL REFERENCES users(id),
  flight_id     BIGINT NOT NULL REFERENCES flightdata.flights(id),
  status        VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','CONFIRMED','FAILED','EXPIRED','CANCELLED','REFUNDED')),
  base_amount   NUMERIC(10,2) NOT NULL,
  taxes         NUMERIC(10,2) NOT NULL DEFAULT 0,
  discount      NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_amount  NUMERIC(10,2) NOT NULL,
  currency      CHAR(3) NOT NULL DEFAULT 'INR',
  offer_id      BIGINT REFERENCES offers(id),
  expires_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at  TIMESTAMPTZ,
  cancelled_at  TIMESTAMPTZ
);

CREATE TABLE passengers (
  id              BIGSERIAL PRIMARY KEY,
  booking_id      BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  full_name       VARCHAR(100) NOT NULL,
  age             INT NOT NULL CHECK (age >= 0),
  gender          VARCHAR(10),
  passenger_type  VARCHAR(10) NOT NULL DEFAULT 'adult'
                  CHECK (passenger_type IN ('adult','child','infant')),
  seat_id         BIGINT REFERENCES flightdata.seats(id),
  seat_no         VARCHAR(4)
);

CREATE TABLE seat_holds (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  flight_id    BIGINT NOT NULL REFERENCES flightdata.flights(id),
  seat_id      BIGINT NOT NULL REFERENCES flightdata.seats(id),
  held_until   TIMESTAMPTZ NOT NULL,
  released_at  TIMESTAMPTZ
);

CREATE TABLE offer_redemptions (
  id           BIGSERIAL PRIMARY KEY,
  offer_id     BIGINT NOT NULL REFERENCES offers(id),
  user_id      BIGINT NOT NULL REFERENCES users(id),
  booking_id   BIGINT NOT NULL REFERENCES bookings(id),
  redeemed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ PAYMENT ============
CREATE TABLE payments (
  id                  BIGSERIAL PRIMARY KEY,
  booking_id          BIGINT NOT NULL REFERENCES bookings(id),
  region_code         CHAR(2) NOT NULL REFERENCES payment_regions(region_code),
  method_id           INT REFERENCES payment_methods(id),
  method              VARCHAR(20) CHECK (method IN ('upi','card','netbanking','wallet')),
  option_code         VARCHAR(30),                   -- bank / wallet / UPI app chosen
  gateway             VARCHAR(20) NOT NULL DEFAULT 'internal',
  gateway_order_id    VARCHAR(60) NOT NULL UNIQUE,
  gateway_payment_id  VARCHAR(60),
  upi_vpa_masked      VARCHAR(60),
  card_network        VARCHAR(20),
  card_last4          CHAR(4),                       -- never the full card or CVV
  amount_paise        BIGINT NOT NULL CHECK (amount_paise > 0),
  currency            CHAR(3) NOT NULL DEFAULT 'INR',
  status              VARCHAR(20) NOT NULL DEFAULT 'CREATED'
                      CHECK (status IN ('CREATED','PROCESSING','PAID','FAILED','REFUNDED')),
  signature_verified  BOOLEAN NOT NULL DEFAULT FALSE,
  failure_reason      TEXT,
  idempotency_key     VARCHAR(80) UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at             TIMESTAMPTZ
);

CREATE TABLE payment_events (
  id                BIGSERIAL PRIMARY KEY,
  payment_id        BIGINT REFERENCES payments(id),
  event_type        VARCHAR(60) NOT NULL,
  gateway_event_id  VARCHAR(80) UNIQUE,
  payload           JSONB NOT NULL,
  signature_valid   BOOLEAN NOT NULL,
  received_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id                 BIGSERIAL PRIMARY KEY,
  payment_id         BIGINT NOT NULL REFERENCES payments(id),
  booking_id         BIGINT NOT NULL REFERENCES bookings(id),
  gateway_refund_id  VARCHAR(60),
  amount_paise       BIGINT NOT NULL CHECK (amount_paise > 0),
  reason             TEXT,
  status             VARCHAR(15) NOT NULL DEFAULT 'INITIATED'
                     CHECK (status IN ('INITIATED','PROCESSED','FAILED')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at       TIMESTAMPTZ
);

-- ============ TICKET ============
CREATE TABLE tickets (
  id          BIGSERIAL PRIMARY KEY,
  booking_id  BIGINT NOT NULL UNIQUE REFERENCES bookings(id),
  pnr         CHAR(6) NOT NULL UNIQUE,
  qr_token    TEXT NOT NULL,
  pdf_path    VARCHAR(255),
  is_used     BOOLEAN NOT NULL DEFAULT FALSE,
  issued_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ticket_scans (
  id          BIGSERIAL PRIMARY KEY,
  ticket_id   BIGINT REFERENCES tickets(id),
  scanned_by  BIGINT REFERENCES users(id),
  result      VARCHAR(15) NOT NULL CHECK (result IN ('VALID','INVALID','ALREADY_USED')),
  scanned_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============ INDEXES ============
CREATE INDEX idx_pay_methods_region ON payment_methods (region_code, is_enabled, sort_order);
CREATE INDEX idx_login_user_time    ON login_history (user_id, created_at);
CREATE INDEX idx_login_ip_time      ON login_history (ip_address, created_at);
CREATE INDEX idx_refresh_user       ON refresh_tokens (user_id);
CREATE INDEX idx_bookings_user      ON bookings (user_id, status);
CREATE INDEX idx_bookings_expiry    ON bookings (status, expires_at);
CREATE INDEX idx_payments_booking   ON payments (booking_id);
CREATE INDEX idx_seat_holds_flight  ON seat_holds (flight_id, held_until);
CREATE INDEX idx_audit_actor        ON audit_logs (actor_user_id, created_at);