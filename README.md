# 📞 ET Dialer

Real internet calling, HD video calls, live caller ID, call recording and your own contacts address book —
all in one app. Node.js backend + installable PWA frontend. No ads, no tracking.

> **What this is (and isn't) — please read.**
> Calls run over the **internet (Wi-Fi / mobile data)** using WebRTC, between two ET Dialer accounts —
> exactly like WhatsApp or Telegram calls. It **does not use your SIM card** and it **cannot call normal
> phone numbers** (PSTN). Nobody can build that in a browser or without a telecom licence: real SIM calling
> needs the Android `TelecomManager` API plus a carrier connection. If you want PSTN calling, you plug in a
> provider such as Twilio / Exotel / Plivo (see "Adding real phone-number calling" below).

---

## ✨ What actually works

| Feature | Status | How |
|---|---|---|
| Real 1-to-1 audio calls | ✅ Working | WebRTC, peer-to-peer, encrypted (DTLS-SRTP) |
| HD video calls + camera flip | ✅ Working | WebRTC, front/rear camera switch mid-call |
| Live caller ID (name while ringing) | ✅ Working | Server pushes the caller's name to the receiver before answering |
| Contact profile with call / video / favorite / edit | ✅ Working | Saved per account on the server |
| Call recording (saved to your account, playable in app) | ✅ Working | MediaRecorder mixes both sides, uploaded to server |
| Recording notice to the other person | ✅ Optional | Settings → "notify the other side"; on-screen REC pill is always visible |
| Call history + missed / incoming / outgoing filters | ✅ Working | Stored per account |
| Google Contacts import | ✅ Working | Direct via People API (OAuth) **or** vCard / Google CSV import |
| Contacts export | ✅ Working | `.vcf` download → import into Google Contacts |
| Online / offline presence | ✅ Working | Socket.IO presence |
| Ringtone, vibration, mute, speaker, DTMF keypad | ✅ Working | Web Audio + WebRTC |
| Install on phone (PWA) | ✅ Working | Manifest + standalone display |
| Calls to normal SIM numbers | ❌ Not included | Needs Twilio/Exotel + licensing, see below |

---

## 🚀 Run it

```bash
npm install
npm start          # → http://localhost:3000
```

Open the URL, **create an account** (name + 10-digit number + password).
To test a call, open a second window in **incognito**, register a second number, add each other from
**Menu → ET users**, then call. Both windows must stay open.

Data lives in `./data/db.json` (users, contacts, call logs) and `./data/recordings/`.

### Environment

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `JWT_SECRET` | auto-generated into `data/secret.key` | Auth token signing |
| `DATA_DIR` | `./data` | Users, call logs, recordings |

---

## 📲 Install on a phone

1. Host the app on HTTPS (required for camera/mic). Locally use `ngrok http 3000` or deploy (below).
2. Open it in Chrome (Android) → **⋮ → Add to Home screen**, or Safari (iOS) → **Share → Add to Home Screen**.
3. Grant microphone / camera permission on first call.

---

## ☁️ Deploy

**Render (one click, free tier):** push the repo → New → Web Service → it picks up `render.yaml`.
**Docker:** `docker build -t et-dialer . && docker run -p 3000:3000 -v etdata:/data et-dialer`
**Any VPS:** `npm install --omit=dev && node server/index.js` behind nginx/Caddy with HTTPS.

> For calls to connect reliably on **mobile data**, run your own TURN server (coturn) and put its
> address in `public/app.js` → `ICE.iceServers`. The bundled public relay is fine for testing only.

---

## 📒 Google Contacts

**Instant route (no setup):**
`contacts.google.com` → Export → **vCard** or **Google CSV** → in the app: Contacts → Import → pick the file.

**One-tap sync (People API):**
1. `console.cloud.google.com` → new project → enable **People API**
2. Create an **OAuth Client ID** → type *Web application*
3. Add your app origin (e.g. `https://your-app.onrender.com`) to *Authorised JavaScript origins*
4. Settings → Contacts → paste the Client ID → **Connect Google account**

Export back to Google: Contacts → Export → `.vcf` → `contacts.google.com` → Import.

---

## 🔐 Privacy & recording

- Passwords are hashed with bcrypt; sessions are JWTs.
- Media is peer-to-peer and encrypted; the server only relays connection setup, never audio/video.
- Recordings are stored under your account and only downloadable by you (auth required).
- **Recording laws differ by country/state** — in India, one-party consent is generally accepted, but
  informing the other side is the safe and recommended default (Settings → notify the other side, on by default
  in the UI you can flip).

---

## 🧩 Project structure

```
server/index.js      Express + Socket.IO API, auth, contacts, calls, recordings, WebRTC signalling
public/index.html    App shell: auth, keypad, recents, contacts, recordings, settings, call screen
public/app.js        WebRTC calling, TURN/STUN config, recording, imports, UI logic
public/style.css     Design system (dark + light)
public/manifest.json PWA manifest
Dockerfile · render.yaml · Procfile   deployment
```

### API overview

```
POST /api/register | /api/login        create account / log in
GET  /api/me  PATCH /api/me            profile
GET  POST /api/contacts  PATCH/DELETE /api/contacts/:id
GET  /api/lookup?phone=                caller ID (contact → ET directory)
GET  /api/directory?q=                 other ET Dialer users
GET  POST /api/calls  DELETE /api/calls/:id
POST /api/recordings  GET /api/recordings/:id (audio)  DELETE /api/recordings/:id
Socket.IO: call:start / call:accept / call:reject / call:cancel /
           webrtc:signal / call:end / presence / call:recorded
```

---

## 📞 Adding real phone-number calling (optional, paid)

If you truly want to dial any mobile/landline, add a provider — you need a business number and KYC:

1. Create a Twilio / Exotel / Plivo account, buy a number, get credentials.
2. Add a backend route that returns a TwiML / XML bridge to a browser WebRTC client
   (Twilio Voice SDK, Exotel's browser SDK).
3. In `startOutgoingCall()`, if the number is **not** on ET Dialer, call that endpoint instead of
   `call:start` and join the provider's WebRTC room.

That is the only legitimate path to PSTN calling from an app — and it is what every "cheap calling app"
on the Play Store actually does under the hood.

---

Made for India 🇮🇳 · MIT-friendly, no third-party tracking
