# 📱 ET Dialer — Calling + Messaging

A complete, beautiful phone dialer app (works right in the browser, installable as a PWA on Android/iOS).
Built to be **better than Google Dialer** — calling, messaging, spam protection and more in one place.

![ET Dialer](icon-512.png)

## ✨ Features

| Feature | Google Dialer | ET Dialer |
|---|---|---|
| Smart keypad (T9 / number search) | ✅ | ✅ **live contact suggestions while typing** |
| Speed dial & favorites | ✅ | ✅ |
| Call history with filters | ✅ | ✅ (Missed / Incoming / Outgoing + clear) |
| Spam shield | ✅ | ✅ (spam badge + block list) |
| In-call controls | ✅ | ✅ (mute, speaker, hold, keypad, record, add call) |
| Call recording | ⚠️ region locked | ✅ (consent-based, saved list) |
| Messaging built-in | ❌ separate app | ✅ **full chat UI with emoji + typing + auto-reply** |
| Video call button | ❌ | ✅ |
| Dark / Light theme | ✅ | ✅ + font size control |
| Ads & tracking | ❌ | ❌ **zero ads, fully offline** |
| Works without install | ❌ | ✅ **just open the URL** |

## 🚀 Run it

```bash
# any static server works
python3 -m http.server 8080
# then open http://localhost:8080
```

Or deploy the folder to GitHub Pages / Netlify / Vercel — it's pure HTML/CSS/JS, no build step.

## 📲 Install on phone

1. Open the app URL in Chrome (Android) or Safari (iOS)
2. Menu → **"Add to Home Screen"**
3. It opens full-screen like a native dialer, works **offline** (service worker cache)

## 🗂 Project structure

```
index.html      – app shell / screens
style.css       – Material You dark+light theme, phone frame
app.js          – all logic: dialer, calls, recents, contacts, chats, settings
manifest.json   – PWA manifest
sw.js           – offline service worker
icon-*.png      – app icons
```

## 🧪 Try this

1. **Dialer** → type `98765` → contact suggestion appears → tap 📞
2. **Recents** → filter *Missed*, tap 🗑️ to delete, Clear to wipe
3. **Contacts** → ⭐ favorite, open a contact → Call / Message / Block
4. **Messages** → open a chat, type, send → auto-reply with typing indicator
5. **Call screen** → mute / speaker / hold / record → End → recording appears in Settings → Recordings
6. **Settings** → toggle Dark mode, Spam Shield, DND, font size

## 📝 Notes

- Demo data is stored in `localStorage` (contacts, chats, history, settings survive reloads).
- Real cellular calling/SMS needs native Android APIs (`TelecomManager`, `SmsManager`) — this app is the full UI/UX + working local logic, ready to be wrapped in a WebView/Capacitor shell if you want a real APK.
- No data leaves the device.

Made with ❤️ for India 🇮🇳
