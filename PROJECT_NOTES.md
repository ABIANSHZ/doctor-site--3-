# Project notes (decisions so far)

Status: Version 1.1 is built and tested (66 tests). Next version is NOT built yet. Waiting for the owner to finish discussing the backend.

## Agreed decisions

### Doctor
- Login = email + 6-digit PIN. No phone verification for now. No separate Login ID or password.
- Account creation (one time): email OTP, then set the PIN.
- Recovery codes: 8 one-time codes shown once at setup (stored hashed). Doctor can regenerate them in the dashboard.
- Forgot PIN: email OTP + one recovery code.
- No recovery code: email OTP, then a 24 hour wait. During the wait an alert email goes to the doctor with a "cancel this" link.
- Lost email access: the site owner runs reset-admin.js on the server (set new email + PIN), after checking the doctor's identity (registration number, phone call). Reset is logged.
- Wrong PIN 5 times = 30 minute lock (recommended, not yet confirmed by owner).

### Patient
- Easy. No OTP, no PIN, no account.
- Booking form has an email field. Phone number stays as a plain contact detail (recommended, not yet confirmed).
- Email is verified by a link: after booking, a confirmation mail with the private chat link is sent. Appointment becomes confirmed when the link is clicked. If not clicked in 15 minutes the slot is released.

### Doctor dashboard (owner wants more features and more detail)
Ideas to add (not built):
- Today overview cards: today, upcoming, completed, no-show, this week
- Flexible slots: different hours per weekday, more than one session per day (morning and evening), slot length 5/10/15/20 min, gap between slots, max appointments per day
- Leave days and blocked time ranges, holidays
- "Pause bookings" switch
- Booking rules: how many days ahead, minimum notice, one booking per email per day
- Appointment actions: mark completed / no-show, cancel with reason, reschedule
- Week/calendar view, search, export to CSV
- Patient history by email, private doctor notes per consultation
- Chat: unread badge, quick reply templates, close chat after consultation
- Security: change PIN, regenerate recovery codes, recent login history
- Patient page stays simple, no big new features

### Other
- Project will be given to the doctor via GitHub or AWS.
- .gitignore must exclude data.json and config.json. GitHub repo must be private.
- Passwords/PIN live in data.json (hashed), not in the source code.
- Before going live: real HTTPS, a way to stop strangers using the setup page, backups of data.json, privacy policy and consent text.
- Video call is a later phase. Chat is used for now.

## Still to discuss
- Backend topics the owner wants to talk about (storage, hosting, security, etc.)

## Test mode (added later)
- TEST_MODE=1 (or "testMode": true in config.json) switches login off. Home page shows "Doctor login" and "Patient login" buttons. Banner on every page. Off by default.
- For testing on free hosting (Render free tier: sleeps after 15 min, temporary disk, SMTP ports blocked). Fake data only.
- Design was redone (peacock teal + turmeric, arch motif). Patient data encryption postponed by the owner.
- Still pending from the earlier list: doctor login by email + PIN, patient email link confirmation, recovery codes, dashboard extras (slots per weekday, leave, cancel, notes, etc.).
