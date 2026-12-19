Get-Clipboard | Set-Content -Path "read.md" -Encoding UTF8

================================================================================
SKYROUTE - FLIGHT BOOKING & AI RECOMMENDATION PLATFORM
================================================================================

SkyRoute is a full-stack flight search, ML recommendation, booking, payment,
and e-ticketing platform. It combines a Node.js/Express main backend, a Python
FastAPI machine learning service, a PostgreSQL 16 database, and a plain
HTML/CSS/JS frontend.

No paid APIs or external LLM keys are required.


KEY FEATURES
------------
1. Flight Search & Smart Routing
   - Direct flights and 1-stop connecting itineraries via NetworkX graph search.
   - Multi-criteria ranking ("Best", "Cheapest", "Fastest", "Fewest Stops")
     scoring flights 0-100 on price, duration, stops/detour, and delay risk.
   - Personalized ranking weights combining trip context ML with user history.
   - Nearby date (+/- 3 days) and nearby airport (within 250 km) alternatives.

2. Machine Learning Intelligence (Scikit-Learn)
   - Fare Forecasting & Advice: Predicts price trends (+1, +3, +7 days) and
     recommends BUY_NOW, WAIT, or NEUTRAL (HistGradientBoostingRegressor, R2 0.96).
   - Delay Risk Prediction: Estimates probability of 15+ min delay with
     LOW/MEDIUM/HIGH indicators and route/airline/time factors.
   - Preference Ranker: Predicts preferred sort order from trip parameters.
   - Graceful fallbacks: Runs with rule-based/airline-average fallbacks even if
     trained .joblib model files are absent.

3. Built-in Flight Assistant Chatbot
   - Answers live route queries (e.g., "cheapest flight from Ahmedabad to
     Delhi") directly from PostgreSQL.
   - Answers booking, payment, refund, and ticket FAQs using TF-IDF + cosine
     similarity against a customizable JSON knowledge base.

4. Booking, Payments & E-Ticketing
   - 10-minute seat hold system with automatic expiry and seat release.
   - Adult, child, and infant (10% fare) pricing in paise to avoid rounding bugs.
   - Discount offer codes with per-user and global redemption limits.
   - Region-based checkout supporting UPI (VPA validation & masking), Cards
     (Luhn, Visa/Mastercard/RuPay, CVV, expiry checks), NetBanking, and Wallets.
   - HMAC-signed payment verification and instant full refunds on cancellation.
   - Auto-generated 6-character PNR, digitally signed QR code PNG, downloadable
     PDF e-ticket, public QR verification, and gate-staff ticket scanning.

5. Security & Operations
   - JWT access tokens + rotating SHA-256 hashed refresh tokens with reuse
     detection and 5-attempt login lockout.
   - Role-based access control (user, gate_staff, admin).
   - Admin dashboard APIs: revenue/booking stats, user management, one-time
     password reset tokens, flight toggles, and audit logs.
   - Live background simulation of flight fares and flight delay statuses.


TECH STACK
----------
- Backend API       : Node.js (>=18), Express 4, Joi, JWT, bcryptjs, PDFKit,
                      QRCode, Helmet, Compression, Morgan, express-rate-limit
- ML & Recommender  : Python (>=3.11), FastAPI, Uvicorn, SQLAlchemy, Pandas,
                      NumPy, Scikit-Learn, Joblib, NetworkX, APScheduler
- Database          : PostgreSQL (>=14, tested on 16)
- Frontend          : Plain HTML, CSS, and JavaScript
- Process Manager   : PM2 (Express), Systemd / Uvicorn (FastAPI)


PROJECT STRUCTURE
-----------------
skyroute/
├── data_gen/             Synthetic data generator (10 files)
├── backend-node/         Express main backend (54 source files)
│   ├── src/
│   │   ├── config/       env.js, db.js
│   │   ├── middleware/   auth, role, validate, rateLimit, errorHandler
│   │   ├── routes/       auth, user, flight, recommend, booking, payment,
│   │   │                 ticket, offer, assistant, admin
│   │   ├── controllers/  Request handlers
│   │   ├── payments/     Region service, gateway, HMAC signature, providers,
│   │   │                 card/Luhn/UPI validators
│   │   ├── services/     auth, booking, refund, ticket, qr, pdf, offer, audit,
│   │   │                 recommender.client.js
│   │   ├── jobs/         expireBookings.js, cleanupTokens.js
│   │   └── utils/        pnr, hmac, mask, logger
│   └── storage/          Generated QR PNGs and PDF tickets
├── recommender-py/       FastAPI + ML service
│   ├── app/
│   │   ├── core/         config, db, security
│   │   ├── models/       SQLAlchemy ORM models (flightdata schema)
│   │   ├── schemas/      Pydantic request/response schemas
│   │   ├── routers/      flights, recommendations, prices, assistant
│   │   ├── services/     routing, ranking, recommendation, price_simulator,
│   │   │                 assistant_service
│   │   ├── ml/           model_registry, price_predictor, delay_predictor,
│   │   │                 personalizer, similarity
│   │   ├── tasks/        scheduler, update_prices, update_delays
│   │   └── data/         chatbot_qa.json
│   └── ml/
│       ├── features/     feature_engineering.py
│       ├── training/     common, train_price_model, train_delay_model,
│       │                 train_ranker
│       └── models/       Trained .joblib and .json metric files
└── frontend/             Static HTML/CSS/JS pages


QUICK START SETUP
-----------------
Prerequisites: Node.js 18+, Python 3.11+, PostgreSQL 14+ loaded with the
SQL schema files.

1. Configure FastAPI & Generate Data
   cd skyroute/recommender-py
   python3 -m venv venv
   source venv/bin/activate          (Windows: .\venv\Scripts\activate)
   pip install -r requirements.txt
   cp .env.example .env              (Fill DB password and INTERNAL_API_KEY)

   cd ..
   python -m data_gen.generate_all   (Populates flightdata schema)

2. Train ML Models
   cd recommender-py
   python -m ml.training.train_price_model
   python -m ml.training.train_delay_model
   python -m ml.training.train_ranker

3. Start FastAPI Service (Port 8000)
   uvicorn app.main:app --host 127.0.0.1 --port 8000

   Verify readiness:
   curl http://127.0.0.1:8000/health/ready

4. Configure & Start Express Backend (Port 3000)
   cd ../backend-node
   npm install
   cp .env.example .env
   (Generate 4 secrets for JWT_SECRET, TICKET_SIGNING_SECRET,
    PAYMENT_SIGNING_SECRET, and matching INTERNAL_API_KEY using:
    node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
   npm start

   Verify readiness:
   curl http://127.0.0.1:3000/api/health/ready


MAIN API ENDPOINTS (EXPRESS)
----------------------------
Auth & Users    : POST /api/auth/register, /login, /refresh, /logout, /reset-password
                  GET/PUT /api/users/me, /me/passengers
Search & AI     : GET  /api/flights/search, /:id, /:id/seats, /:id/price-trend,
                       /:id/delay-risk, /:id/advice
                  GET  /api/recommend/alternatives, /api/recommend/:kind
                  POST /api/assistant/ask
Bookings        : POST /api/bookings, GET /api/bookings, POST /api/bookings/:id/cancel
Payments        : GET  /api/payments/regions, /methods
                  POST /api/payments/create, /pay, GET /api/payments/:orderId/status
Tickets         : GET  /api/tickets/verify, /:bookingId, /:bookingId/pdf, /:bookingId/qr.png
                  POST /api/tickets/scan (gate_staff / admin)
Admin           : GET  /api/admin/stats, /users, /bookings, /payments, /flights, /audit-logs


IMPORTANT NOTES
---------------
- Single Worker Rule: Run both Express (ecosystem.config.js) and FastAPI
  (--workers 1) as single instances so background jobs do not duplicate work.
- Connecting Flights: One-stop itineraries return "bookable": false with
  "leg_flight_ids" because the booking API books one flight leg at a time.
- Production Security: In production mode, both services refuse to start with
  default DB passwords or secrets shorter than 32 characters.
================================================================================