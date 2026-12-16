# HostelHub

## Layout

| Folder | What it is | Tests |
|---|---|---|
| `backend/` | Spring Boot 3.5, Java, MySQL, Flyway | `mvn test` (needs MySQL; uses the `*_test` schema) |
| `frontend/` | React 18 web app, Webpack | `yarn test`, `yarn build` |
| `mobile/` | Expo (React Native) app for Android and iOS | `yarn test`, `yarn typecheck` |
| `packages/shared/` | Endpoints, types, validation, formatting, labels | `node --test` |

## Parity rule

- Every feature change, bug fix or new field is applied to **both** the web app and the mobile app in the same task.
- Endpoints, types, validation, formatting and labels go in `packages/shared`, not in either app.
- Before a task is done, run the web, mobile, shared and backend tests, and the web production build.
- After changing the API, regenerate the types with the backend running:
  `npx openapi-typescript@7 http://localhost:8080/v3/api-docs -o packages/shared/types/api.d.ts`

### Web only (the parity rule does not cover these)

The mobile app shows "use the web app" for:

- Platform administration (super admin)
- Expenses
- Staff and managers
- Settings (including payment methods, WhatsApp templates, document checklist, audit log)
- Creating and editing hostels, buildings, floors, rooms and beds, and the floor designer
- Reservations (bookings)
- WhatsApp bulk send
- The public payment link page
- Invoice adjustments, waivers and cancellations; refunds, reversals and deposit adjustments
- Checkout and bed transfer

## Rules

- Never put secrets in code, logs or commits. Read them from `.env` or app config.
- Tests run with WhatsApp, push and payments in mock mode.
- Flyway migrations are append-only.
