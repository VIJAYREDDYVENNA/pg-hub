# HostelHub mobile app: plan

Status: **approved** on 16 December 2026, with D1 to D5 as recommended.
Date: 16 December 2026. Based on `main` at `29644cb`.

## 1. Decisions to approve first

| # | Question | Recommendation | Why |
|---|---|---|---|
| D1 | How does Razorpay checkout run on the phone? | Razorpay web checkout inside a WebView | The native SDK (`react-native-razorpay`) does not run in Expo Go. A WebView runs in Expo Go and in real builds, on both platforms. UPI app hand-off needs extra handling and may need Razorpay support to enable it. Cards and netbanking do not. If UPI is not good enough, switch to the native SDK later (development build only). |
| D2 | "Runs in Expo Go" and push notifications | Screens run in Expo Go; push is tested in a development build | Expo Go does not support remote push on current SDKs (certainly on Android). |
| D3 | Push notifications for staff too? | Not in this version | The brief lists only resident events. Staff keep the in-app notification list. |
| D4 | What stays web-only? | Super admin, expenses, staff and managers, settings, hostel/room editing and the floor designer, reservations (bookings), WhatsApp bulk send, public pay link | Not in the brief. A super admin who signs in on the phone is told to use the web. |
| D5 | Language | Mobile in TypeScript. Shared package in JavaScript with `.d.ts` types | The web app is JavaScript; this avoids changing its build. |

## 2. Folder structure

```
HostelManagementSystem/
├── backend/
├── frontend/                  web app (unchanged apart from imports and config)
├── mobile/                    Expo app
│   ├── app/                   routes (Expo Router)
│   │   ├── (auth)/            sign-in, code sign-in, forgot password
│   │   ├── (resident)/        resident tabs
│   │   └── (staff)/           owner and staff tabs
│   ├── src/                   components, theme, hooks, platform adapters
│   ├── app.config.ts  eas.json  metro.config.js  package.json
└── packages/
    └── shared/
        ├── src/               api/  format.js  status.js  validation.js  constants.js  permissions.js
        ├── types/             api.d.ts (generated from the backend's OpenAPI document)
        └── package.json       no runtime dependencies
```

### How both apps import the shared package

The web app uses React 18 and Babel 8; a current Expo app uses React 19 and Babel 7. A Yarn workspace that hoists both into one `node_modules` is likely to break one of them, so **each app keeps its own `node_modules`**:

* The package is imported as `@hostelhub/shared` in both apps.
* Web: a webpack alias, the matching Jest `moduleNameMapper`, and Babel applied to the shared folder.
* Mobile: Metro `watchFolders` and `extraNodeModules`, plus a TypeScript path.
* The shared package has no dependencies of its own. Each app passes in its HTTP client and date library, so there is only ever one copy of each.

This wiring is the first thing to prove in the shared-package step.

## 3. What moves into the shared package

| Part | From the web app | Shared form | What stays in each app |
|---|---|---|---|
| API endpoints | `services/endpoints.js` | `createApi(http)` with the same groups and function names | |
| Session handling | `services/apiClient.js` | Refresh-once-on-401, session check, error messages | Token storage: web = cookie and memory; mobile = secure storage. File download and open |
| Types | (none today) | Generated `api.d.ts` | |
| Validation | rules repeated inside forms | Mobile number, email, money, PIN, password, date rules | Form components |
| Formatting | `utils/format.js` | Currency, numbers, dates, percent, WhatsApp and phone links | |
| Status labels | `utils/status.js`, `PAYMENT_METHODS` | Labels and a tone (success, warning, danger, neutral) | Icons and colours |
| Permissions | checks in routes and layouts | Permission names and `can(user, permission)` | Navigation guards |

The web app's existing files become thin wrappers that re-export from the package, so its pages do not change and its tests show whether behaviour changed.

## 4. Screens

### Sign-in (all roles)

| Mobile screen | Web page | API |
|---|---|---|
| Sign in (email or mobile number) | `/login` | `POST /api/auth/sign-in` |
| Sign in with WhatsApp code, choose profile | `/resident/code` | `/api/resident/auth/otp`, `verify`, `select` |
| Forgot password (request only; the emailed link opens the web) | `/forgot-password` | `POST /api/auth/forgot-password` |
| Session restore and expiry | | `refresh`, `session`, `logout` for staff and resident |

### Resident

| Mobile screen | Web page | API (`/api/resident/...`) |
|---|---|---|
| Home | `/resident` | `me`, `dashboard`, `announcements` |
| Dues and invoices | `/resident/payments` | `invoices`, `invoices/{id}/attempts` |
| Pay (full or part) | same | `payment-config`, `invoices/{id}/orders`, `payments/confirm`, `payments/attempts/{id}/refresh` |
| Receipts (view, share PDF) | same | `payments`, `payments/{id}/receipt.pdf` |
| Complaints: list, detail, raise | `/resident/complaints` | `complaints`, `complaints/{id}` |
| Documents: requested, upload from camera or files, view | `/resident/documents` | `documents`, `documents/summary`, `documents/{id}/file` |
| Notices | `/resident/notices` | `announcements` |
| Stay details | `/resident/stay` | `me`, `dashboard` |
| Profile, photo, password | `/resident/stay` | `profile`, `photo`, `password` |
| Vacate notice: give, withdraw | `/resident/stay` | `vacate-requests`, `vacate-requests/{id}/withdraw` |
| Notification inbox (**new**) | none | `notifications` (to be built) |

A departed resident stays read-only, as on the web.

### Owner and staff

| Mobile screen | Web page | API (`/api/...`) | Permission |
|---|---|---|---|
| Dashboard, search, hostel switcher | `/` | `dashboard/*`, `search`, `hostels` | sign-in |
| Hostels, then buildings, floors, rooms, beds (view only) | `/hostels`, `/rooms` | `hostels`, `hostels/{id}/structure`, `building-view`, `rooms` | HOSTEL_VIEW |
| Residents: list and search | `/residents` | `residents` | RESIDENT_VIEW |
| Resident profile: details, stay, payments, messages, documents, app access | `/residents/:id` | `residents/{id}`, `portal-access`, `document-requests`, `whatsapp/messages` | RESIDENT_VIEW; actions need the matching permission |
| Add or edit resident (with consent) | `/residents/new`, `/:id/edit` | `residents` | RESIDENT_MANAGE |
| Admit to bed | Admit dialog | `rooms`, `admissions` | RESIDENT_MANAGE; advance needs PAYMENT_COLLECT |
| Invoices and payments lists | `/payments` | `invoices`, `payments`, `payments/summary` | PAYMENT_VIEW |
| Invoice detail: send reminder, collect online | `/invoices/:id` | `invoices/{id}`, `whatsapp/invoice-reminders/{id}`, `online-payments/*` | PAYMENT_VIEW; NOTIFICATION_SEND; PAYMENT_COLLECT |
| Collect payment | `/payments/collect` | `POST payments` (with an idempotency key) | PAYMENT_COLLECT |
| Payment detail and receipt | `/payments/:id` | `payments/{id}`, `receipt.pdf` | PAYMENT_VIEW |
| Enquiries: list, add, update, convert | `/enquiries` | `enquiries`, `convert` | ENQUIRY_MANAGE |
| Vacate requests: approve, reject | `/vacancies` | `vacate-requests` | RESIDENT_VIEW; RESIDENT_MANAGE |
| Maintenance: list, create, change status, photo | `/maintenance` | `maintenance` | MAINTENANCE_MANAGE |
| Notifications and announcements | `/notifications`, `/announcements` | `notifications`, `announcements` | sign-in; NOTIFICATION_SEND |
| Profile and change password | `/profile` | `auth/me`, `auth/change-password` | sign-in |

The same permissions apply because the server enforces them. The app also hides what the user cannot use.

Every screen has loading, empty and error states, an offline banner, and a return to sign-in when the session ends.

## 5. Backend changes

### 5.1 Token sign-in for mobile

* A mobile client sends `X-Client: mobile` when signing in. The refresh token comes back in the response body and no cookie is set.
* `refresh`, `session` and `logout` (staff and resident) also accept `{ "refreshToken": "..." }`.
* `refresh` returns a token in the body **only when one was sent in the body**, so a web page script can never turn the HttpOnly cookie into a readable token.
* Web behaviour does not change. The phone keeps the refresh token in secure storage and the access token in memory.
* The existing rotation and reuse detection apply. Changing the password ends other sessions, as now.

### 5.2 Push notifications and resident inbox

* New tables (Flyway `V17`, `V18`): `push_devices` and `resident_notifications`.
* `POST` and `DELETE /api/resident/devices`. Sign-out removes the device; a token the push service rejects is deleted.
* `GET /api/resident/notifications` (paged), `unread-count`, `{id}/read`, `read-all`.
* Delivery through the Expo Push Service, sent after the database commit and off the request thread, with a mock provider for tests.
* Events: rent reminder, payment confirmation (including online payments), admission, vacate approval (new event), announcement.
* Push and the inbox do **not** depend on WhatsApp consent. Automatic rent reminders still follow the owner's on/off setting.
* Lock-screen text carries no ID numbers or phone numbers.

### 5.3 Pagination

Already paged: residents, admissions, invoices, payments, rooms, enquiries, maintenance, announcements, notifications, messages.

To add: resident invoices, payments, complaints, documents, announcements and vacate requests; staff vacate requests, document requests and hostels.

The web app expects plain lists from these, so paging applies **only when `page` is sent**. Without it the response is unchanged.

## 6. Parity rule

A new `CLAUDE.md` at the repository root will say:

* Every feature change, bug fix or new field is applied to the web app and the mobile app in the same task.
* Endpoints, types, validation, formatting and labels go in `packages/shared`.
* Web, mobile, shared and backend tests are run before the task is done.
* The web-only areas (D4) are listed there, so the rule is not read as covering them.

## 7. Testing

* Backend: tests for token sign-in (including "a cookie never yields a body token"), device registration, inbox isolation between residents, and paged and unpaged responses.
* Shared: unit tests for validation, formatting and session handling.
* Web: the existing suite must pass after the move, plus a production build.
* Mobile: Jest with React Native Testing Library for sign-in, permission-based navigation, payment states and offline handling.
* Manual: Android emulator, a real phone in Expo Go, and a development build for push.

## 8. Build order and estimate

The estimates are my own working time. They are rough, and exclude waiting for accounts, installs, cloud builds and store review.

| Order | Part | Estimate |
|---|---|---|
| 1 | Backend: token sign-in | 30 min |
| 2 | Backend: pagination | 20 min |
| 3 | Backend: devices, inbox, push events | 60 min |
| 4 | Shared package, web switched over, web tests | 45 min |
| 5 | Mobile scaffold, theme, sign-in, session | 45 min |
| 6 | Resident screens | 90 min |
| 7 | Razorpay checkout on mobile | 40 min |
| 8 | Owner and staff screens | 2 h |
| 9 | Emulator and phone checks, fixes | 60 min |
| 10 | EAS configuration, `CLAUDE.md`, build guide, status list | 30 min |
| | **Total** | **about 7 to 9 hours** |

Each part is committed separately on `main`. Nothing is pushed.

## 9. What I need from you

**Before the app can run here**

1. **Android Studio with an emulator.** There is no Android SDK on this machine. It needs several GB; drive C: has 44 GB free. Install it, or tell me to.
2. **A test phone** with Expo Go, on the same Wi-Fi as this computer, and permission to let port 8080 through the Windows firewall. The current Expo SDK is 58; I will match whatever version your phone's Expo Go supports.

**Before builds and release**

3. A free **Expo account** for EAS Build and EAS Update.
4. **Apple Developer Program** (99 USD a year). Needed for any iPhone build outside Expo Go; iOS cannot be built or simulated on Windows without EAS.
5. **Google Play Console** (25 USD once). New personal accounts must also run a closed test with testers before going public.
6. **Push credentials:** a Firebase project with an FCM service-account key (Android) and an APNs key (iOS, from the Apple account).
7. **A hosted backend with HTTPS.** None exists yet. A released app cannot talk to your computer.
8. **Razorpay:** confirm UPI intent is enabled for in-app WebViews; live keys and account activation before real money.
9. **Store listing:** app name, icon, screenshots, privacy policy address (the app handles ID documents), data safety answers, and a demo login for the reviewers.

## 10. Risks

| Risk | Effect | Handling |
|---|---|---|
| UPI apps do not open from the WebView | UPI limited to QR or unavailable | Test early (step 7); fall back to the native SDK |
| Expo Go in the stores lags the newest SDK | Project will not open on the phone | Choose the SDK after checking your phone |
| Currency formatting differs on the device | Amounts shown differently from web | Check on Android in step 5 |
| Resident without a staff-enabled login | Cannot use the app | Same as web; no self-signup |

## Sources for the Expo and Razorpay points

* [Expo SDK 58](https://expo.dev/changelog/sdk-58)
* [Expo push notifications FAQ](https://docs.expo.dev/push-notifications/faq/)
* [Razorpay UPI Intent](https://razorpay.com/docs/payments/payment-methods/upi/upi-intent)
* [Razorpay WebView integration](https://next.razorpay.com/docs/payments/payment-gateway/web-integration/standard/webview/) (says UPI intent is not supported, which conflicts with the page above)
