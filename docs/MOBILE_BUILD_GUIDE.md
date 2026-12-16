# Building and releasing the HostelHub mobile app

The app is in `mobile/` (Expo SDK 58). Builds run on Expo's servers (EAS), so no Mac is needed for iOS.
Run all commands from `mobile/`.

## 1. Run it on a phone with Expo Go (no accounts needed)

1. `yarn install`
2. Start the backend. The phone and the computer must be on the same Wi-Fi.
3. `yarn start` (backend on port 8080), or set `EXPO_PUBLIC_API_PORT` for another port.
4. Android: open Expo Go and scan the QR code. iPhone: scan it with the Camera app.

The computer's firewall must allow the Metro port (8081 by default) and the backend port.
Expo Go **cannot receive push notifications**. The in-app notification list still works.

## 2. What you need before building

| Item | Used for | Cost |
|---|---|---|
| Expo account | All builds and updates | Free tier is enough to start |
| A backend on an `https://` address | Every installed build | Your hosting |
| Apple Developer Program | iOS device builds, TestFlight, App Store | Yearly fee |
| Google Play Console | Play Store release | One-time fee |
| Firebase project | Android push | Free |

An installed build cannot reach a backend on plain `http://` and has no way to guess its address.
`EXPO_PUBLIC_API_URL` must be set for every build profile.

## 3. One-time setup

```bash
npm install -g eas-cli
eas login
eas init                  # creates the project and adds its id to app.json
eas update:configure      # adds the update URL
eas env:create --environment preview    --name EXPO_PUBLIC_API_URL --value https://YOUR-BACKEND --visibility plaintext
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://YOUR-BACKEND --visibility plaintext
eas env:create --environment development --name EXPO_PUBLIC_API_URL --value https://YOUR-BACKEND --visibility plaintext
```

Commit the changes `eas init` and `eas update:configure` make to `app.json`. They contain no secrets.

Check `ios.bundleIdentifier` and `android.package` in `app.json` (`com.hostelhub.app`). They cannot be changed
after the first store release.

## 4. Android

### Push setup (once)

1. In the Firebase console add an Android app with the package name above and download `google-services.json`.
2. `eas env:create --environment preview --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret`
   (repeat for `production` and `development`). Never commit the file.
3. In Firebase, create a service account key for Cloud Messaging and upload it with `eas credentials`
   (Android → push notifications).

### Test build (APK)

```bash
eas build --platform android --profile preview
```

Open the link it prints on the phone and install the APK.

### Play Store build (AAB)

```bash
eas build --platform android --profile production
```

For the first release, upload the `.aab` by hand in the Play Console (create the app, complete the data safety
and content forms, use the internal testing track first). Later releases: `eas submit --platform android`.

## 5. iOS

1. Join the Apple Developer Program.
2. Register test iPhones: `eas device:create`
3. Test build: `eas build --platform ios --profile preview`. EAS asks to sign in to Apple and creates the
   certificate, provisioning profile and push key; accept the push key.
4. Store build: `eas build --platform ios --profile production`
5. Upload to TestFlight: `eas submit --platform ios`. Then complete the listing in App Store Connect and submit
   for review. Give the reviewer a working test login.

## 6. Turning push on in the backend

Set `PUSH_MODE=EXPO` in the backend's environment. If "enhanced security for push notifications" is on in the Expo
account, also set `EXPO_ACCESS_TOKEN`. With `PUSH_MODE` unset, pushes are only simulated.

## 7. Updates without a new store build (EAS Update)

JavaScript and asset changes can be sent to installed apps:

```bash
eas update --channel preview    --environment preview    --message "What changed"
eas update --channel production --environment production --message "What changed"
```

A **new store build** is needed instead when a native dependency is added or upgraded, `app.json` native settings
change (permissions, icons, identifiers), or the Expo SDK is upgraded. Raise `version` in `app.json` whenever that
happens: updates are only delivered to builds with the same version.

## 8. Release checklist

- `yarn typecheck` and `yarn test` pass
- Backend deployed first, with its database migrations applied
- Sign-in, a test payment and a push notification checked on a real phone
- Payments: Razorpay live keys are set only in the backend's environment; UPI tried on a real phone with a UPI app
