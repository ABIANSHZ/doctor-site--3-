# Online Doctor Consultation Website (Version 1.1)

Doctor profile, slot booking, private chat, and a secure doctor login with email + phone verification.

## How to run on your computer

1. Install Node.js (the LTS version) from https://nodejs.org
2. Unzip this folder.
3. Open a terminal (Command Prompt on Windows) inside the folder and run:

   node server.js

4. Open in your browser:
   - Patient page: http://localhost:3000/
   - Doctor area:  http://localhost:3000/login.html

## First time: create the doctor account (one time only)

1. Open http://localhost:3000/setup.html
2. Enter the doctor's email and mobile number, press "Send OTP".
3. Enter the email OTP and the phone OTP.
4. Choose a Login ID, a password and a 6-digit security PIN.

After this the setup page is locked forever. Do this yourself first, before showing the site to anyone.

## About the OTP (important)

- Phone OTP: DEMO mode for now. The code is printed in the black terminal window where "node server.js" is running. Real SMS (for example AWS SNS) will be connected later. Before this goes on the internet, real SMS must be added.
- Email OTP: also printed in the terminal until you add the clinic Gmail details. To send real emails:
  1. Use a Gmail account and turn on 2-Step Verification in Google account security.
  2. Create an "App password" (Google account > Security > App passwords).
  3. Copy config.example.json to config.json and put the Gmail address and the 16-letter app password.
  4. Restart the server. The terminal will say "Email OTP mode: REAL".
  Never share config.json with anyone.

## Forgot Login ID or password

Open Login > "Forgot Login ID or password?". Choose email or phone, enter the OTP and your 6-digit PIN. You will see your Login ID and can set a new password (and a new PIN if you want). All logged-in sessions are logged out after a reset.

## Security built in

- Password and PIN are stored hashed, never as plain text.
- Wrong login 5 times: that device is blocked for 15 minutes.
- Wrong recovery OTP/PIN 5 times: recovery is locked for 30 minutes.
- OTP is valid for 10 minutes and can be requested only a few times per hour.
- Only the logged-in doctor can see the appointment list, edit the profile, or send messages as the doctor. Patients only get their own private chat link.
- Login stays for 12 hours, then asks again.

## Not included yet

- Real SMS OTP, video call, reminders, payments, prescriptions
- HTTPS (needed when you put the site on the internet. When you use HTTPS, set "https": true in config.json)

## Files

- server.js : the backend
- public/index.html : patient page
- public/setup.html, login.html, forgot.html : doctor account pages
- public/doctor.html : doctor dashboard
- public/chat.html : chat screen
- data.json : saved data (created automatically; delete to start fresh)

## TEST MODE (no login, for testing only)

For a quick test on a hosted link, you can switch the login off completely.

- Turn it on: set the environment variable TEST_MODE=1 (on your computer: `TEST_MODE=1 node server.js`; on Windows PowerShell: `$env:TEST_MODE=1; node server.js`). Or put `"testMode": true` in config.json.
- The home page then shows two buttons: "Doctor login" opens the doctor dashboard directly, "Patient login" opens the patient page.
- Login, setup and forgot-password pages and their APIs are switched off. A yellow "TEST MODE" bar shows on every page.
- It is OFF by default. When test mode is off, the site works exactly as before (login, OTP, PIN).

WARNING: in test mode anyone who has the link can open the doctor dashboard and see all appointments. Use fake data only, share the link only with your testers, and turn the site off when the test is over. Never use test mode for real patients.

## Free hosting for the test: Render

Render's free web service runs a Node.js server like this one. Limits (from Render's own free-tier page): it goes to sleep after 15 minutes without visitors and takes about a minute to wake up; the disk is temporary, so data.json (appointments, chats, profile edits) is erased whenever it restarts or sleeps; outbound email ports (465, 587) are blocked, so Gmail OTP will not work there; and Render says free services are not for production.

Steps:
1. Create a free account on github.com. Make a new PRIVATE repository.
2. Upload the project files to it (the whole folder content: server.js, package.json, package-lock.json, public folder, README.md, config.example.json, .gitignore). Do NOT upload node_modules, data.json or config.json.
3. Create a free account on render.com (sign up with GitHub) and allow it to read your repository.
4. New > Web Service > choose your repository.
5. Settings: Language = Node, Build Command = `npm install`, Start Command = `node server.js`, Instance Type = Free.
6. Add an environment variable: name TEST_MODE, value 1.
7. Create Web Service. After a few minutes you get a link like https://your-name.onrender.com. Open it on two devices.

Menu names on Render can change slightly; follow the same idea.

When you want to stop testing: delete the Render service (or remove TEST_MODE).
