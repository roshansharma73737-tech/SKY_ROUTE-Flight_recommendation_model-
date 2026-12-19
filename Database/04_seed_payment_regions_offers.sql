-- psql -U postgres -d skyroute -f 04_seed_payment_regions_offers.sql
SET search_path = app;

-- Region: India
INSERT INTO payment_regions (region_code, country_name, currency, currency_symbol, tax_percent, timezone)
VALUES ('IN', 'India', 'INR', '₹', 5.00, 'Asia/Kolkata');

-- Methods available in India
INSERT INTO payment_methods (region_code, method, display_name, config, sort_order) VALUES
 ('IN', 'upi',        'UPI',                '{"vpa_regex": "^[a-zA-Z0-9.\\-_]{2,256}@[a-zA-Z]{2,64}$"}', 1),
 ('IN', 'card',       'Credit / Debit Card','{"networks": ["visa","mastercard","rupay"]}',               2),
 ('IN', 'netbanking', 'Net Banking',        '{}',                                                         3),
 ('IN', 'wallet',     'Wallets',            '{}',                                                         4);

-- UPI apps
INSERT INTO payment_method_options (method_id, code, name, sort_order)
SELECT id, v.code, v.name, v.ord FROM payment_methods m
JOIN (VALUES ('gpay','Google Pay',1), ('phonepe','PhonePe',2),
             ('paytm','Paytm',3), ('bhim','BHIM',4)) AS v(code,name,ord)
  ON TRUE
WHERE m.region_code = 'IN' AND m.method = 'upi';

-- Banks for net banking
INSERT INTO payment_method_options (method_id, code, name, sort_order)
SELECT id, v.code, v.name, v.ord FROM payment_methods m
JOIN (VALUES ('sbi','State Bank of India',1), ('hdfc','HDFC Bank',2),
             ('icici','ICICI Bank',3), ('axis','Axis Bank',4),
             ('kotak','Kotak Mahindra Bank',5)) AS v(code,name,ord)
  ON TRUE
WHERE m.region_code = 'IN' AND m.method = 'netbanking';

-- Wallets
INSERT INTO payment_method_options (method_id, code, name, sort_order)
SELECT id, v.code, v.name, v.ord FROM payment_methods m
JOIN (VALUES ('paytm_wallet','Paytm Wallet',1), ('amazonpay','Amazon Pay',2),
             ('mobikwik','MobiKwik',3)) AS v(code,name,ord)
  ON TRUE
WHERE m.region_code = 'IN' AND m.method = 'wallet';

-- Sample offers
INSERT INTO offers (code, description, discount_type, discount_value, max_discount, min_amount, valid_from, valid_to, usage_limit)
VALUES
 ('WELCOME10', '10% off your first booking, up to ₹500', 'percent', 10, 500, 2000, now(), now() + interval '1 year', NULL),
 ('FLAT300',   'Flat ₹300 off on bookings above ₹4000',  'flat',   300, NULL, 4000, now(), now() + interval '1 year', NULL);