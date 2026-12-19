import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "frontend")
def i(n, c=""): return f'<svg class="i {c}" aria-hidden="true"><use href="/assets/icons/sprite.svg#{n}"/></svg>'
CORE = ["config", "utils", "api", "auth", "guard", "state"]
TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | SkyRoute</title>
<meta name="description" content="{desc}">
<link rel="icon" href="/assets/icons/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/base.css">
<link rel="stylesheet" href="/css/layout.css">
<link rel="stylesheet" href="/css/components.css">
<link rel="stylesheet" href="/css/pages.css">
<link rel="stylesheet" href="/css/responsive.css">
</head>
<body data-page="{page}" data-nav="{nav}"{req}>
<div id="nav"></div>
<main id="main">
{body}
</main>
<div id="footer"></div>
{scripts}
</body>
</html>
"""
def page(path, title, desc, pg, nav, body, extra=(), require=None, chat=True):
    scripts = [f"/js/{s}.js" for s in CORE] + [f"/js/{s}.js" for s in extra] + (["/js/chat-widget.js"] if chat else []) + ["/js/navbar.js"]
    html = TEMPLATE.format(title=title, desc=desc, page=pg, nav=nav, req=f' data-require="{require}"' if require else "", body=body.strip("\n"),
                           scripts="\n".join(f'<script src="{s}"></script>' for s in scripts))
    full = os.path.join(ROOT, path); os.makedirs(os.path.dirname(full), exist_ok=True); open(full, "w").write(html)

def search_form(cls="search-card", style=""):
    return f'''<form id="search-form" class="card {cls}"{style} novalidate aria-label="Search flights">
  <div class="search-grid">
    <div class="field"><label for="origin">From</label><select class="select" id="origin" name="origin"></select></div>
    <button class="swap-btn" type="button" aria-label="Swap airports">{i("swap")}</button>
    <div class="field"><label for="destination">To</label><select class="select" id="destination" name="destination"></select></div>
    <div class="field"><label for="date">Departure</label><input class="input" type="date" id="date" name="date"></div>
    <div class="field"><label for="passengers">Travellers</label><select class="select" id="passengers" name="passengers"></select></div>
    <button class="btn btn-accent btn-lg" type="submit">{i("search")} Search</button>
  </div>
</form>'''

# ---------------------------------------------------------------- public pages
page("index.html", "Book flights", "Compare flight fares, price trends and delay risk, then book with UPI or card.", "home", "home", f'''
<section class="hero">
  <div class="container">
    <h1>Find the right flight at the right price</h1>
    <p>Compare fares, see price trends and delay risk, and book in minutes.</p>
    <div class="hero-pills"><span>Buy-now or wait advice</span><span>Delay risk on every flight</span><span>UPI, cards and net banking</span></div>
  </div>
</section>
<div class="container" id="search">
  {search_form()}
</div>
<section class="section"><div class="container"><h2>Popular routes</h2><p>Cheapest fares for next week.</p><div class="grid grid-4" id="popular">{"".join('<div class="skeleton" style="height:132px"></div>' for _ in range(4))}</div></div></section>
<section class="section"><div class="container"><h2>Why SkyRoute</h2><p>Smarter than a plain fare list.</p>
  <div class="grid grid-4">
    <div class="card feature"><div class="ico">{i("star")}</div><h3>Best, cheapest or fastest</h3><p class="muted">One click re-ranks every option by what matters to you, including connections.</p></div>
    <div class="card feature"><div class="ico">{i("trending-up")}</div><h3>Buy now or wait</h3><p class="muted">A fare forecast tells you if the price is likely to rise or drop.</p></div>
    <div class="card feature"><div class="ico">{i("shield")}</div><h3>Delay risk</h3><p class="muted">See the chance of a late departure before you book, with the reasons.</p></div>
    <div class="card feature"><div class="ico">{i("wallet")}</div><h3>Pay your way</h3><p class="muted">UPI, cards, net banking and wallets, shown for your country.</p></div>
  </div></div></section>
<section class="section"><div class="container"><div class="row between"><h2>Offers for you</h2><a href="/offers.html">All offers {i("arrow-right")}</a></div><p>Apply a code on the review page.</p><div class="offer-strip" id="offers-strip"></div></div></section>
<section class="section"><div class="container"><h2>How it works</h2>
  <div class="grid grid-3"><div class="card feature"><div class="ico">{i("search")}</div><h3>1. Search</h3><p class="muted">Pick your cities and date.</p></div>
  <div class="card feature"><div class="ico">{i("seat")}</div><h3>2. Choose seats</h3><p class="muted">Enter passengers and pick seats on the map.</p></div>
  <div class="card feature"><div class="ico">{i("ticket")}</div><h3>3. Pay and fly</h3><p class="muted">Pay in seconds and get your QR e-ticket and PDF.</p></div></div></div></section>
''', ["search"])

page("search-results.html", "Flight results", "Compare flights by price, duration, stops and delay risk.", "search-results", "flights", f'''
<div class="container page">
  <div id="heading" class="page-head"></div>
  {search_form("search-card", ' style="margin-top:0"')}
  <div class="results-layout mt-3">
    <aside class="card filters filters-card"><div id="filters"></div></aside>
    <section>
      <div class="sortbar"><div class="segment" id="sortbar" role="group" aria-label="Sort flights"></div>
        <div class="row"><span class="muted small" id="count"></span><button class="btn btn-outline btn-sm" id="filters-toggle" type="button">{i("filter")} Filters</button></div></div>
      <div class="card summary-bar" id="summary"></div>
      <div id="results" aria-live="polite"></div>
      <div id="alternatives"></div>
    </section>
  </div>
</div>''', ["search", "results"])

page("flight-details.html", "Flight details", "Fare history, price forecast and delay risk for this flight.", "flight-details", "flights", f'''
<div class="container page">
  <div id="stepper"></div>
  <a id="back-link" class="btn btn-ghost btn-sm mb-2" href="/index.html">{i("arrow-left")} Back to results</a>
  <div class="split">
    <div class="stack-lg">
      <div class="card" id="flight-head"><div class="skeleton sk-card"></div></div>
      <div class="card" id="trend"><div class="skeleton sk-card"></div></div>
      <div class="card" id="delay"></div>
    </div>
    <aside class="stack sticky"><div class="card" id="book-card"></div><div id="advice"></div></aside>
  </div>
</div>''', ["charts", "flight-details"])

page("offers.html", "Offers", "Discount codes you can apply when you book.", "offers", "offers", '''
<div class="container page">
  <div class="page-head"><h1>Offers and discount codes</h1><p>Copy a code, then apply it on the review page before you pay. Each code can be used once per account.</p></div>
  <div class="grid grid-3" id="offers-list"><div class="skeleton sk-card"></div><div class="skeleton sk-card"></div><div class="skeleton sk-card"></div></div>
</div>''', ["search"])

page("assistant.html", "AI assistant", "Ask about booking, payments, tickets or look up fares.", "assistant", "assistant", f'''
<div class="container page">
  <div class="page-head"><h1>SkyRoute assistant</h1><p>Ask a question in plain words. I can also look up live fares.</p></div>
  <div class="split">
    <div id="assistant-root"></div>
    <aside class="card card-pad"><h3>Things you can ask</h3><div class="stack small">
      <div>{i("search")} "Cheapest flight from Mumbai to Bengaluru"</div><div>{i("bolt")} "Fastest flight from Delhi to Goa"</div><div>{i("ticket")} "How do I download my ticket?"</div>
      <div>{i("wallet")} "Which payment methods do you accept?"</div><div>{i("refresh")} "How do I cancel and get a refund?"</div></div>
      <p class="muted small mt-2">This assistant answers from a built-in question bank and live fare data. It is not a person and it does not use any outside AI service.</p></aside>
  </div>
</div>''')

# ---------------------------------------------------------------- account pages
page("login.html", "Log in", "Log in to your SkyRoute account.", "login", "", f'''
<div class="auth-wrap">
  <div class="auth-art"><h2>Welcome back</h2><p>Manage your trips, download tickets and book faster with saved passengers.</p></div>
  <div class="auth-form"><div class="auth-box">
    <h1>Log in</h1><p class="muted">New here? <a href="/register.html">Create an account</a></p>
    <div id="form-alert" class="mb-2"></div>
    <form id="login-form" class="stack" novalidate>
      <div class="field"><label for="email">Email</label><div class="input-icon">{i("mail")}<input class="input" id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com"></div></div>
      <div class="field"><label for="password">Password</label><div class="input-icon">{i("lock")}<input class="input" id="password" name="password" type="password" autocomplete="current-password" placeholder="Your password"><button class="icon-btn toggle" id="toggle-pw" type="button" aria-label="Show password" aria-pressed="false">{i("eye")}</button></div></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Log in</button>
      <div class="center small"><a href="/forgot-password.html">Forgot your password?</a></div>
    </form>
  </div></div>
</div>''', chat=False)

page("register.html", "Create account", "Create your SkyRoute account.", "register", "", f'''
<div class="auth-wrap">
  <div class="auth-art"><h2>Fly smarter</h2><p>One account for bookings, e-tickets with QR codes, saved passengers and offers.</p></div>
  <div class="auth-form"><div class="auth-box">
    <h1>Create your account</h1><p class="muted">Already have one? <a href="/login.html">Log in</a></p>
    <div id="form-alert" class="mb-2"></div>
    <form id="register-form" class="stack" novalidate>
      <div class="field"><label for="full_name">Full name</label><input class="input" id="full_name" name="full_name" autocomplete="name"></div>
      <div class="field"><label for="email">Email</label><input class="input" id="email" name="email" type="email" autocomplete="email"></div>
      <div class="form-grid"><div class="field"><label for="phone">Phone (optional)</label><input class="input" id="phone" name="phone" inputmode="tel" autocomplete="tel" placeholder="9876543210"></div>
        <div class="field"><label for="country">Country</label><select class="select" id="country" name="country"></select></div></div>
      <div class="field"><label for="password">Password</label><div class="input-icon"><input class="input" style="padding-left:13px" id="password" name="password" type="password" autocomplete="new-password"><button class="icon-btn toggle" id="toggle-pw" type="button" aria-label="Show password" aria-pressed="false">{i("eye")}</button></div>
        <div class="meter" id="pw-meter"><i></i></div><div class="hint" id="pw-label"></div><div class="hint">At least 8 characters with a letter and a number.</div></div>
      <div class="field"><label for="confirm">Confirm password</label><input class="input" id="confirm" name="confirm" type="password" autocomplete="new-password"></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Create account</button>
    </form>
  </div></div>
</div>''', chat=False)

page("forgot-password.html", "Reset password", "Reset your SkyRoute password with a one-time code.", "forgot-password", "", f'''
<div class="auth-wrap">
  <div class="auth-art"><h2>Locked out?</h2><p>An administrator can give you a one-time reset code. Paste it here and choose a new password.</p></div>
  <div class="auth-form"><div class="auth-box">
    <h1>Reset your password</h1>
    <div class="alert alert-info mb-2">{i("info")}<div>This demo does not send emails. Ask an administrator for a one-time reset code or link, then enter it below.</div></div>
    <div id="form-alert" class="mb-2"></div>
    <form id="reset-form" class="stack" novalidate>
      <div class="field"><label for="token">Reset code</label><input class="input mono" id="token" name="token" autocomplete="off" placeholder="64-character code"></div>
      <div class="field"><label for="new_password">New password</label><input class="input" id="new_password" name="new_password" type="password" autocomplete="new-password"><div class="meter" id="pw-meter"><i></i></div><div class="hint" id="pw-label"></div></div>
      <div class="field"><label for="confirm">Confirm new password</label><input class="input" id="confirm" name="confirm" type="password" autocomplete="new-password"></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit">Set new password</button>
      <div class="center small"><a href="/login.html">Back to log in</a></div>
    </form>
  </div></div>
</div>''', chat=False)

page("profile.html", "My profile", "Your details, saved passengers, password and login activity.", "profile", "", '''
<div class="container page" style="max-width:960px">
  <div id="who" class="mb-3"></div>
  <div class="tabs" id="tabs" role="tablist"></div>
  <div id="view"></div>
</div>''', ["profile"], require="login")

page("my-bookings.html", "My bookings", "Your upcoming, pending, past and cancelled trips.", "my-bookings", "bookings", '''
<div class="container page" style="max-width:960px">
  <div class="page-head"><h1>My bookings</h1><p>Download tickets, pay for held seats or cancel a trip.</p></div>
  <div class="tabs" id="tabs" role="tablist"></div>
  <div id="list" aria-live="polite"></div>
</div>''', ["countdown", "ticket", "bookings"], require="login")

# ---------------------------------------------------------------- booking flow
page("passenger-details.html", "Passenger details", "Enter the names and ages of everyone travelling.", "passenger-details", "flights", f'''
<div class="container page">
  <div id="stepper"></div>
  <div class="split">
    <div><h1>Passenger details</h1><p class="muted">Names must match the ID each person will carry.</p>
      <div id="pax-forms"></div><div id="group-alert" class="mb-2"></div>
      <div class="row between"><button class="btn btn-outline" type="button" data-back>{i("arrow-left")} Back</button><button class="btn btn-primary btn-lg" id="continue" type="button">Continue to seats {i("arrow-right")}</button></div></div>
    <aside class="sticky"><div class="card" id="flight-mini"></div><div class="card card-pad mt-2"><h3>Fare estimate</h3><div id="estimate"></div></div></aside>
  </div>
</div>''', ["passenger"], require="login")

page("seat-selection.html", "Choose seats", "Pick your seats on the aircraft map.", "seat-selection", "flights", f'''
<div class="container page">
  <div id="stepper"></div>
  <div class="split">
    <div><div class="row between mb-2"><h1 style="margin:0">Choose your seats</h1><span id="flight-note"></span></div>
      <div class="card card-pad" id="map"><div class="skeleton sk-card"></div></div></div>
    <aside class="sticky card card-pad"><h3>Your seats</h3><div id="assign"></div>
      <button class="btn btn-primary btn-lg btn-block mt-2" id="continue" type="button">Continue to review</button>
      <button class="btn btn-ghost btn-block mt-1" id="auto" type="button">Skip: assign seats for me</button>
      <button class="btn btn-outline btn-block mt-1" type="button" data-back>{i("arrow-left")} Back</button></aside>
  </div>
</div>''', ["seatmap"], require="login")

page("review-booking.html", "Review booking", "Check your trip and fare, apply an offer and continue to payment.", "review-booking", "flights", f'''
<div class="container page">
  <div id="stepper"></div>
  <div class="split">
    <div><h1>Review your booking</h1>
      <div class="card" id="flight-mini"></div>
      <h3 class="mt-3">Passengers</h3><div id="pax-table"></div>
      <div class="card card-pad mt-2"><h3>{i("tag")} Offer code</h3>
        <div class="row"><input class="input" id="offer-code" style="flex:1" placeholder="Enter a code" aria-label="Offer code"><button class="btn btn-outline" id="apply-offer" type="button">Apply</button></div>
        <div class="row mt-1" id="offer-chips"></div><div id="offer-msg" class="mt-1"></div></div>
      <button class="btn btn-outline mt-2" type="button" data-back>{i("arrow-left")} Back</button></div>
    <aside class="sticky card card-pad"><h3>Fare summary</h3><div id="fare"></div><div id="confirm-alert" class="mt-1"></div>
      <button class="btn btn-accent btn-lg btn-block mt-2" id="confirm" type="button">Confirm and pay {i("arrow-right")}</button>
      <p class="muted xs mt-1">{i("clock")} Your seats are held for 10 minutes once you continue.</p></aside>
  </div>
</div>''', ["passenger"], require="login")

page("payment.html", "Payment", "Pay securely with UPI, card, net banking or wallet.", "payment", "flights", f'''
<div class="container page">
  <div id="stepper"></div>
  <div class="row between mb-2"><h1 style="margin:0">Payment</h1><span class="timer" id="timer"></span></div>
  <div class="pay-layout">
    <div class="card card-pad"><h3>Choose how to pay</h3><p class="muted small" id="region-note"></p>
      <div class="methods" id="methods" role="tablist" aria-label="Payment methods"></div>
      <div id="panel"></div><div id="pay-alert" class="mt-2" aria-live="polite"></div>
      <button class="btn btn-accent btn-lg btn-block mt-2" id="pay-btn" type="button">Pay</button>
      <p class="small muted mt-1">{i("lock")} Demo checkout. Nothing is charged and card details are never stored.</p></div>
    <aside class="card card-pad sticky" id="order"><div class="skeleton sk-card"></div></aside>
  </div>
</div>''', ["countdown", "payment/upi-form", "payment/card-form", "payment/netbanking-form", "payment/wallet-form", "payment/payment"], require="login")

page("payment-processing.html", "Confirming payment", "Confirming your payment.", "payment-processing", "flights", '''
<div class="container page narrow"><div class="card card-pad center" style="padding:48px 20px"><div class="spinner"></div><h2 class="mt-2">Confirming your payment</h2><p class="muted" id="step-note" aria-live="polite">Verifying your payment…</p><p class="muted small">Please do not close this page.</p></div></div>''',
     ["payment/payment"], require="login", chat=False)

page("payment-status.html", "Payment status", "The result of your payment.", "payment-status", "flights", '''
<div class="container page narrow"><div id="status"><div class="skeleton sk-card"></div></div></div>''', ["ticket", "payment/payment"], require="login")

page("ticket.html", "E-ticket", "Your e-ticket with QR code.", "ticket", "bookings", '''
<div class="container page" style="max-width:960px"><div id="ticket"><div class="skeleton sk-card" style="height:300px"></div></div></div>''', ["ticket"], require="login")

page("404.html", "Page not found", "This page does not exist.", "404", "", f'''
<div class="container page center" style="padding-top:70px"><img src="/assets/images/empty.svg" alt="" width="260"><h1>This page does not exist</h1><p class="muted">The link may be broken or the page may have moved.</p>
<div class="row" style="justify-content:center"><a class="btn btn-primary" href="/index.html">{i("plane", "rot90")} Search flights</a><a class="btn btn-outline" href="/my-bookings.html">My bookings</a></div></div>''', chat=False)

# ---------------------------------------------------------------- admin and staff
for fname, pg, label in [("dashboard", "admin-dashboard", "Admin dashboard"), ("users", "admin-users", "Manage users"), ("flights", "admin-flights", "Manage flights"),
                         ("bookings", "admin-bookings", "Manage bookings"), ("payments", "admin-payments", "Payments"), ("audit-logs", "admin-audit", "Audit log")]:
    page(f"admin/{fname}.html", label, f"SkyRoute administration: {label.lower()}.", pg, "", "", ["charts", "admin"], require="admin", chat=False)

page("staff/scan-ticket.html", "Scan tickets", "Verify and check in e-tickets at the gate.", "scan-ticket", "", f'''
<div class="container page" style="max-width:900px">
  <div class="page-head"><h1>Scan tickets</h1><p>Paste the ticket code or use the camera. "Verify" only checks the ticket. "Check in" also marks it as used.</p></div>
  <div class="split">
    <div class="card card-pad stack">
      <div class="field"><label for="token">Ticket code (from the QR)</label><textarea class="textarea input mono" id="token" rows="4" placeholder="Paste the code here" autocomplete="off"></textarea></div>
      <div class="row"><button class="btn btn-primary" id="checkin" type="button">{i("check-circle")} Check in</button><button class="btn btn-outline" id="verify" type="button">{i("shield")} Verify only</button>
        <button class="btn btn-outline" id="camera" type="button">{i("scan")} Camera</button><button class="btn btn-ghost" id="clear" type="button">Clear</button></div>
      <div id="video-box" class="hide"><video id="video" class="scan-video" playsinline muted></video></div>
      <div id="result" aria-live="polite"></div></div>
    <aside class="card card-pad"><h3>This session</h3><div id="history"><p class="muted small">Scans will appear here.</p></div></aside>
  </div>
</div>''', ["scanner"], require="staff", chat=False)
print("pages written")