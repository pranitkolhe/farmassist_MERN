# FarmAssist — Expo mobile app (Android first)

Same backend as the website (`Farm_Assist_MERN/backend`, port 5001). The website
in `../frontend` and the backend are untouched — this app only calls the same
51 API endpoints with the same JWT Bearer token.

## Run it (on your Mac)

1. Start the backend first:

   ```sh
   cd /Users/pranitkolhe/Desktop/Farm_Assist_MERN/backend
   npm start
   ```

   For disease / yield / fertilizer predictions, also start the three Flask ML
   services (ports 8000 / 5005 / 5002) as you do for the website. The phone never
   talks to them directly.

2. Find your Mac's LAN IP (same Wi-Fi as your phone):

   ```sh
   ipconfig getifaddr en0
   ```

3. Configure the app (first time only):

   ```sh
   cd /Users/pranitkolhe/Desktop/Farm_Assist_MERN/mobile
   cp .env.example .env
   ```

   Edit `.env` and replace the example IP with your Mac's LAN IP, e.g.
   `EXPO_PUBLIC_API_URL=http://192.168.1.10:5001/api`.
   Never use `localhost` / `127.0.0.1` — on the phone, localhost is the phone itself.
   If `.env` is missing, the app derives the backend URL from the Expo dev
   server's host IP instead (see `src/services/api.ts`).

4. Install and start (first time only `npm install`):

   ```sh
   cd /Users/pranitkolhe/Desktop/Farm_Assist_MERN/mobile
   npm install
   npx expo start
   ```

   If `npx expo doctor` reports a version mismatch for an Expo package, run
   `npx expo install <package>` for it — it pins the version matching Expo SDK 58.
   Then run `npm run typecheck`.

   This project uses **Expo SDK 58** (React Native 0.88.1, React 19.3.0) to match
   the Expo Go app on your phone. After changing `package.json`, reinstall cleanly:
   `rm -rf node_modules package-lock.json && npm install`.

5. Open it on Android: install **Expo Go** from the Play Store, connect the phone
   to the **same Wi-Fi** as the Mac, and scan the QR code from `npx expo start`.

## If Expo Go shows a network error

- Phone and Mac must be on the same Wi-Fi.
- Backend must be running on the Mac (step 1) and reachable at the LAN IP in `.env`.
- macOS may ask to allow incoming connections for Node — allow it.
- If the Mac's IP changed, update `.env` and restart Expo.

That is a Mac/phone network issue, not the app code — the app only calls
`EXPO_PUBLIC_API_URL` with the same endpoints as the website.

## Layout

- `app/` — Expo Router routing only: layouts plus one-line wrappers that re-export
  each screen from `src/pages/`. `(auth)/` login, signup (OTP), forgot/change/reset
  password. `(tabs)/` Home, My Crops, Market, Community, Profile.
- `src/pages/<Feature>/<File>.tsx` — all 19 screens, mirroring `../frontend/src/pages/`.
- `src/services/api.ts` — the only place that talks to the backend (axios, JWT).
- `src/utils/`, `src/theme/`, `src/components/` — SecureStore session, formatting
  helpers, green theme, shared UI.

No mock/fake data anywhere: every screen reads the real backend and shows
loading / error / empty states. Crop Reports download uses `expo-print` +
`expo-sharing` in the app (in-app PDF), not the website's `window.print()` flow.

`assets/` needs an `icon.png` (1024x1024) and `splash.png` added before a
standalone/EAS build; Expo Go runs fine without them.
