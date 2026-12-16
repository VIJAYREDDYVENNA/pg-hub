# HostelHub: current state analysis

Date: 16 December 2026. Branch: `main` (HEAD `9347005`) **plus uncommitted WhatsApp changes** (see [1.5](#15-uncommitted-changes)).

**How this was produced.** By reading the code. Nothing was run for this report, and the database was not queried. Items marked **(checked)** were re-read a second time against the source; other findings come from a single reading pass.

**Path prefixes**

| Prefix | Meaning |
|---|---|
| `J/` | `backend/src/main/java/com/hostelmanagement/` |
| `M/` | `backend/src/main/resources/db/migration/` |
| `FE/` | `frontend/src/` |

## Summary: the most important findings

1. **A resident's online payment appears to be impossible to record** **(checked)**. No staff user is passed into `payments.recorded_by`, which is `NOT NULL`. The gateway would take the money and the database write would fail. Not reproduced at runtime. See [4.3](#43-resident-online-payment-defect).
2. **The web app has no screen to admit a resident into a bed** **(checked)**. The API exists; nothing in the UI calls it. See [3](#3-tenant-lifecycle).
3. **There is no pro-rata and no exit settlement.** Checkout does not look at dues or the deposit.
4. **One payment gateway account and one WhatsApp number serve all owners.** Money from every owner would settle to the same account.
5. **Residents have no notification inbox and no push**, and there is no mobile app.
6. **Stolen-refresh-token detection does not take effect** **(checked)**. The revocation is rolled back. See [10.2](#102-security).
7. Data isolation between owners looks sound: no cross-owner access was found in the endpoints traced. It relies on manual checks in each service, with no database or framework safety net.

**The word "tenant".** In this code it always means the SaaS customer (an owner account), never a hostel resident. Residents are consistently "resident". The two meanings are not mixed up. Your brief uses "tenant" for residents, the opposite convention, so this report says **owner** and **resident**.

- SaaS sense: `J/owner/Owner.java:10`, `J/admin/AdminService.java:404`, `J/hostel/HostelService.java:51,128,180`, `J/security/HostelAccessService.java:16`, `J/subscription/SubscriptionService.java:366`, `J/notification/NotificationRetentionService.java:15`, `M/V1__init_schema.sql:9`, `M/V11__resident_portal.sql:21`, `docs/RESIDENT_PORTAL.md:84-86`.
- Tests: `record Tenant(...)` means an owner with staff, hostels and residents (`backend/src/test/java/com/hostelmanagement/support/PaymentIntegrationTestBase.java:62`).
- UI: never shown to users. Only a `tenant: true` flag in an unrouted page (`FE/pages/superadmin/SuperAdminLoginPage.js:11-12`).

---

## 1. Project overview

### 1.1 Structure

| Path | Contents |
|---|---|
| `backend/` | Spring Boot 3.5 REST API, Java 21 target, MySQL, Flyway V1–V14 |
| `frontend/` | React 18 single-page app, Webpack 5 |
| `scripts/` | `start-all.bat`, `start-backend.bat`, `start-frontend.bat`, `stop-all.bat` |
| `docs/` | Email, payments, payment methods, resident portal, migration notes, an older product audit |
| `database/schema`, `database/seed` | Empty. The schema lives in Flyway |
| `backups/` | A full database dump. Git-ignored |
| `data/uploads/` | Two PNG files that **are** tracked by git |

There is no README, Dockerfile, compose file, CI configuration or Maven wrapper. The root `yarn.lock` is empty and appears stray.

Backend packages: `admin`, `admission`, `auth`, `bed`, `booking`, `building`, `common`, `config`, `dashboard`, `document`, `enquiry`, `expenses`, `floor`, `hostel`, `mail`, `maintenance`, `notification`, `occupancy`, `owner`, `paymentmethods`, `payments`, `resident`, `room`, `security`, `staff`, `subscription`, `vacate`.

### 1.2 Running locally

Prerequisites: JDK 21 or later, Maven, MySQL 8 on port 3306, Node (about 22.18 or later, inferred from installed Babel packages; `package.json` declares none) and Yarn classic.

1. Copy `backend/.env.example` to `backend/.env` and fill in the required keys.
2. Run `scripts\start-all.bat`, or `mvn spring-boot:run` in `backend/` and `yarn install && yarn start` in `frontend/`.
3. Backend: port 8080 (Swagger at `/swagger-ui.html`, not in prod). Frontend: port 3000, proxying `/api` to `BACKEND_URL`.

- A `dev` or `prod` profile is required (`J/config/ProfileGuard.java:32-44`).
- `dev` creates the database, seeds demo data when there are no owners, has a default super-admin password and enables resident dev login (`backend/src/main/resources/application-dev.yml:10-17`).
- `yarn build` writes `frontend/build`. No production hosting configuration exists.
- `mvn test` needs MySQL and drops and recreates the `TEST_DB_NAME` schema.

### 1.3 Configuration keys (names only)

**Required:** `DB_USERNAME`, `DB_PASSWORD`, `JWT_SECRET`, `SPRING_PROFILES_ACTIVE`.

| Area | Optional keys |
|---|---|
| Database, server | `DB_HOST`, `DB_PORT`, `DB_NAME`, `TEST_DB_NAME`, `SERVER_PORT`, `APP_TIME_ZONE`, `UPLOAD_DIR`, `FORWARD_HEADERS_STRATEGY`, `DEV_SEED_ENABLED` |
| Security, URLs | `JWT_ACCESS_MINUTES`, `JWT_REFRESH_DAYS`, `REFRESH_COOKIE_SECURE`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`, `DATA_ENCRYPTION_KEY`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` |
| WhatsApp | `WHATSAPP_MODE`, `WHATSAPP_API_VERSION`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_DEFAULT_COUNTRY_CODE`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_OTP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` |
| Payments | `PAYMENT_PROVIDER`, `PAYMENT_MIN_PARTIAL_AMOUNT`, `PAYMENT_LINK_EXPIRY_DAYS`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Mail | `MAIL_MODE`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM`, `MAIL_FROM_NAME`, `MAIL_TLS`, `MAIL_AUTH` |
| Reminders | `RENT_REMINDERS_ENABLED`, `RENT_REMINDERS_CRON` |
| Frontend | `REACT_APP_GOOGLE_MAPS_KEY` |

Read by code but **missing from `.env.example`**: `SCHEDULING_ENABLED`, `LOGIN_RATE_LIMIT`, `MAIL_TIMEOUT_MS`, `NOTIFICATION_RETENTION_DAYS`, `NOTIFICATION_CLEANUP_CRON`, `RESIDENT_DEV_LOGIN`, `BACKEND_URL`.

### 1.4 Local configuration state

The local `backend/.env` uses the `dev` profile with WhatsApp in `MOCK` mode. It has no mail, payment gateway, super-admin or data-encryption keys.

### 1.5 Uncommitted changes

Made earlier on 16 December, before this analysis, to connect an existing WhatsApp account:

- `backend/.env.example`, `backend/src/main/resources/application.yml`, `J/config/AppProperties.java`
- `J/notification/whatsapp/{MetaCloudWhatsAppProvider,WhatsAppProvider,WhatsAppService}.java`
- New test `backend/src/test/java/com/hostelmanagement/notification/whatsapp/MetaCloudPayloadTest.java`

They move the Graph API default to v27.0, add optional generic and sign-in-code templates, and stop retrying sign-in codes. The full backend suite (311 tests) passed after the change. No real WhatsApp message has been sent.

---

## 2. Data model

### 2.1 Tables

**Accounts and access**

| Table (definition) | Purpose and notes | Scoped by |
|---|---|---|
| `owners` (`M/V1:11`) | SaaS customer. Unique email. ACTIVE / SUSPENDED / INACTIVE | root |
| `owner_settings` (`M/V1:22`, `V9:7`, `V11:161`) | Grace days, late fee, reminder days, auto reminders, notice period | owner |
| `users` (`M/V1:33`, `V4:2`) | Owner, staff and super-admin logins. Email unique across all owners. Lockout columns | owner (null for super admin) |
| `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permissions` (`M/V1:52-93`) | Role-based access. No resident role | global |
| `user_hostel_access` (`M/V1:151`) | Which hostels a staff user can see | hostel |
| `refresh_tokens`, `password_reset_tokens` (`M/V1:94,105`) | Hashed tokens | user |
| `number_sequences` (`M/V1:117`) | Invoice and receipt numbering | owner |
| `platform_settings` (`M/V4:16`) | Key and value | global |

**Property**

| Table | Purpose and notes | Scoped by |
|---|---|---|
| `hostels` (`M/V1:129`, `V13:6`) | BOYS / GIRLS / CO_LIVING / OTHER, location, soft delete | owner |
| `hostel_images` (`M/V13:13`) | Gallery | hostel |
| `buildings` (`M/V1:159`) | Soft delete | hostel |
| `floors` (`M/V1:173`, `V3:3`) | Level number and plan layout | via building |
| `rooms` (`M/V1:187`, `V3:8`) | Rent per bed, security deposit. AVAILABLE / MAINTENANCE / INACTIVE. Number uniqueness checked in code only | hostel |
| `beds` (`M/V1:207`) | Label, status, rent override. Occupancy is derived from allocations. Label uniqueness checked in code only | via room |

**Residents and stays**

| Table | Purpose and notes | Scoped by |
|---|---|---|
| `residents` (`M/V1:248`) | Profile, ID document fields in plain text, guardian, WhatsApp opt-in. REGISTERED / ACTIVE / CHECKED_OUT / INACTIVE. Mobile not unique | owner, hostel |
| `admissions` (`M/V1:282`) | **The stay.** Admission and expected checkout dates, monthly rent, deposit, billing cycle. ACTIVE / CHECKED_OUT. One active per resident | hostel |
| `bed_allocations` (`M/V1:311`) | Bed history per stay. One open row per bed and per stay | via admission, bed |
| `enquiries` (`M/V1:336`) | NEW / CONTACTED / FOLLOW_UP / BOOKED / CONVERTED / LOST | owner |
| `bookings` (`M/V1:363`) | Bed reservation. `advance_amount` is informational only. RESERVED / CONVERTED / CANCELLED / EXPIRED | hostel |
| `vacate_requests` (`M/V11:101`) | Notice. PENDING / APPROVED / REJECTED / WITHDRAWN / COMPLETED. No link to settlement or refund | owner, hostel |
| `resident_logins`, `resident_otp_codes`, `resident_refresh_tokens` (`M/V11:23-100`, `V12`) | Resident portal sign-in | owner / resident |
| `document_requirements`, `document_requests` (`M/V14:28,54`) | Document checklist | owner |

**Money**

| Table | Purpose and notes | Scoped by |
|---|---|---|
| `invoices` (`M/V1:395`) | RENT / DEPOSIT / OTHER. PENDING / PARTIALLY_PAID / PAID / OVERDUE / WAIVED / CANCELLED. Unique (stay, type, period start) | owner, hostel |
| `invoice_items` (`M/V1:429`) | RENT / DEPOSIT / CHARGE / LATE_FEE / DISCOUNT | invoice |
| `payments` (`M/V1:439`, `V8`) | Receipt number, idempotency key, unallocated amount (resident credit). RECEIVED / REVERSED. `recorded_by` NOT NULL | owner, hostel |
| `payment_allocations` (`M/V1:470`) | Payment to invoice | payment |
| `deposits` (`M/V1:480`) | One per stay: required, received, refunded, adjusted | hostel only |
| `refunds` (`M/V1:500`) | DEPOSIT or ADVANCE. Ledger record only | owner, hostel |
| `expenses` (`M/V1:522`) | Categories, optional maintenance link | hostel only |
| `payment_method_settings` (`M/V10:6`) | Cash / UPI / bank / online; bank account encrypted | owner, hostel |
| `payment_attempts`, `payment_links`, `payment_webhook_events` (`M/V5:5,46,69`) | Gateway flow | owner / provider |

**Operations, messaging and SaaS**

| Table | Purpose and notes | Scoped by |
|---|---|---|
| `staff` (`M/V1:544`) | Staff records | owner |
| `maintenance_requests`, `maintenance_assignments` (`M/V1:564,596`) | Complaints and status history | hostel |
| `file_attachments` (`M/V1:223`) | Polymorphic uploads | owner |
| `notification_templates` (`M/V1:613`, seed `V2:55-83`) | WhatsApp templates; `owner_id` null is the system default | owner |
| `notifications`, `notification_preferences` (`M/V1:630,649`) | In-app, **staff users only** | owner / user |
| `whatsapp_messages` (`M/V1:657`) | Message log with status and retry | owner |
| `rent_reminders` (`M/V9:10`) | One row per invoice and reminder stage | owner |
| `announcements` (`M/V1:688`) | Notices to residents | owner |
| `audit_logs` (`M/V1:705`) | Audit trail | owner (nullable) |
| `subscription_plans`, `plan_entitlements`, `owner_subscriptions`, `subscription_events`, `subscription_payments` (`M/V7`) | SaaS plans; payments recorded by hand | global / owner |

**Not in the model:** exit settlement, resident notifications, push device tokens, rent-change history, rental agreement, late-fee rules, payment proofs.

### 2.2 Isolation in the schema

There is no uniform owner column. Buildings, floors, rooms, beds, stays, allocations, bookings, deposits, expenses and maintenance reach the owner only through parent joins. No composite foreign keys tie owner, hostel and resident together, so the database does not stop cross-owner mismatches.

### 2.3 Relationships

```mermaid
erDiagram
  OWNERS ||--o| OWNER_SETTINGS : has
  OWNERS ||--o| OWNER_SUBSCRIPTIONS : has
  SUBSCRIPTION_PLANS ||--o{ OWNER_SUBSCRIPTIONS : defines
  OWNERS ||--o{ USERS : employs
  OWNERS ||--o{ HOSTELS : owns
  USERS }o--o{ HOSTELS : can_access
  HOSTELS ||--o{ BUILDINGS : has
  BUILDINGS ||--o{ FLOORS : has
  FLOORS ||--o{ ROOMS : has
  ROOMS ||--o{ BEDS : has
  HOSTELS ||--o{ RESIDENTS : houses
  RESIDENTS ||--o| RESIDENT_LOGINS : signs_in
  RESIDENTS ||--o{ ADMISSIONS : stays
  ADMISSIONS ||--o{ BED_ALLOCATIONS : occupies
  BEDS ||--o{ BED_ALLOCATIONS : allocated
  ENQUIRIES ||--o{ BOOKINGS : becomes
  BEDS ||--o{ BOOKINGS : reserved
  BOOKINGS ||--o{ ADMISSIONS : converts
  ADMISSIONS ||--o{ INVOICES : billed
  INVOICES ||--|{ INVOICE_ITEMS : contains
  RESIDENTS ||--o{ PAYMENTS : pays
  PAYMENTS ||--o{ PAYMENT_ALLOCATIONS : splits
  INVOICES ||--o{ PAYMENT_ALLOCATIONS : settled_by
  INVOICES ||--o{ PAYMENT_ATTEMPTS : checkout
  PAYMENT_ATTEMPTS |o--o| PAYMENTS : produces
  INVOICES ||--o{ PAYMENT_LINKS : shared_as
  ADMISSIONS ||--o| DEPOSITS : secures
  DEPOSITS ||--o{ REFUNDS : refunded
  ADMISSIONS ||--o{ VACATE_REQUESTS : notice
  HOSTELS ||--o{ EXPENSES : incurs
  HOSTELS ||--o{ MAINTENANCE_REQUESTS : has
  USERS ||--o{ NOTIFICATIONS : receives
  RESIDENTS ||--o{ WHATSAPP_MESSAGES : messaged
  INVOICES ||--o{ RENT_REMINDERS : reminded
  RESIDENTS ||--o{ DOCUMENT_REQUESTS : asked
```

### 2.4 Model mismatches

- `J/payments/online/PaymentAttempt.java:74` still declares `initiated_by` non-null; `M/V11:152` made it nullable.
- Never written by app code: `owner_settings.currency_code`, `subscription_plans.billing_interval`. Admission status `CANCELLED` is mentioned in `Admission.java:50` but never set.
- A cross-hostel transfer changes the hostel on the stay and resident but not on existing invoices or the deposit.
- The unique invoice key also covers cancelled invoices, so a cancelled period cannot be regenerated.
- Several tables are accessed only through SQL with no entity (for example `number_sequences`, `rent_reminders`, `payment_method_settings`). No wholly unused table was found.

---

## 3. Tenant lifecycle

| Step | Status | Summary |
|---|---|---|
| Onboarding | **Partial** | API complete; **no admission screen** |
| Bed allocation | **Done** (backend) | Locked and constrained; UI only for bookings and transfers |
| Monthly stay | **Partial** | Automatic rent; no pro-rata or recurring extras |
| Room transfer | **Partial** | Works; no rent recalculation |
| Notice and vacate | **Partial** | Request and approval; checkout manual |
| Deposit collection | **Done** | Payment before move-in not enforced |
| Deposit settlement and refund | **Partial** | Separate manual actions; no settlement |

### 3.1 Onboarding

- Resident record: `J/resident/ResidentService.java:163`, starting as `REGISTERED`. From an enquiry: `J/enquiry/EnquiryService.java:124-133`, with no duplicate-mobile check.
- Booking: `J/booking/BookingService.java:98-150`. The advance amount never becomes a payment or credit.
- Admit: `J/admission/AdmissionService.java:67-142`. In one transaction it locks the bed, creates the stay and allocation, activates the resident, converts the booking, raises deposit and rent invoices, and optionally records an advance. Future admission dates are refused (`:70`).
- **UI gap (checked):** `admissionApi.admit` (`FE/services/endpoints.js:95`) is never called. The UI still says "Admit them now" (`FE/pages/residents/ResidentFormPage.js:120`) and "Admit them from their resident profile" (`FE/pages/EnquiriesPage.js:234`), but no such action exists. `FE/components/residents/StayTab.js` only handles existing stays.
- Not required to admit: documents, ID, age, agreement or app access.
- No lower limit on a backdated date. An `INACTIVE` resident is silently reactivated. A booking conversion does not check the guest matches the resident.

### 3.2 Bed allocation

- Pessimistic lock and checks: `AdmissionService.java:253`, `J/bed/BedRepository.java:20-23`.
- Database constraints prevent two active occupants per bed or two active stays per resident (`M/V1:301-381`).
- Gaps: no date-overlap check against closed allocations; inactive hostel or building not checked; room or bed delete and resize do not lock against a concurrent admission.
- Bookings: an occupied bed can be booked if the occupant's expected checkout is earlier (`BookingService.java:117-121`), and later extending that date does not recheck. Bookings without `holdUntil` never expire (`:167-171`). Cancelling does not revert the enquiry status.

### 3.3 Monthly stay

See [section 4](#4-billing-and-payments). A rent change (`AdmissionService.java:223-240`) affects only invoices not yet generated, with no effective date or history. Deposit and billing cycle cannot be changed after admission. When the expected checkout date passes, only flags and a staff notification follow (`J/notification/ReminderScheduler.java:61-75`), and billing continues.

### 3.4 Room transfer

`AdmissionService.java:178-219` closes the old allocation and opens a new one, keeping history. Past or today only. Rent changes only if a new amount is typed (`:214-215`); the new room's rent is not applied. No pro-rata, adjustment, deposit top-up or notification.

### 3.5 Notice and vacate

- Resident submits (`J/vacate/VacateRequestService.java:66-103`). Short notice is flagged but not enforced or charged.
- Staff approve or reject (`:137-175`). The agreed date may be in the past. An approved request cannot be cancelled. Staff cannot raise one for a resident.
- No notification to either side.
- Checkout is manual (`AdmissionService.java:146-175`). It ends the allocation, then closes requests and sets app-access expiry after commit (`J/resident/portal/ResidentCheckoutListener.java:32-48`; errors only logged).
- Checkout cancels only wholly unpaid rent for periods starting after the checkout date (`J/payments/InvoiceService.java:238-249`). The current period is billed in full, paid future periods are not credited, and dues, late fees and credit remain.

### 3.6 Deposit

- Collection: deposit invoice and ledger row at admission (`InvoiceService.java:72-99`), with partial payment supported.
- Adjust against dues (`J/payments/PaymentService.java:324-340`) and refund (`:269-320`) are separate manual actions, allowed even during an active stay. A refund records the fact; no money moves.
- Deductions require raising a manual invoice first. No itemised deduction, net-payable figure, deadline or settlement statement.
- Waiving or cancelling a deposit invoice leaves the ledger `PENDING`.

### 3.7 After exit

- Read-only access for `portalGraceDays` (default 90), then refused (`J/security/ResidentPrincipalLoader.java:80,92`).
- **A departed resident cannot pay outstanding dues in the app** (`J/resident/portal/ResidentPortalController.java:246-247`).
- **Re-admission does not clear the old expiry date** (set at `ResidentCheckoutListener.java:42`, cleared only at `ResidentPortalAccessService.java:76`), so a returning resident later loses access.
- If the after-checkout listener fails, read-only access never expires.

---

## 4. Billing and payments

### 4.1 Rent and dues

| Topic | Behaviour |
|---|---|
| Generation | Automatic at admission (`AdmissionService.java:128-129`), nightly at 01:15 (`J/payments/BillingScheduler.java:32`), or `POST /api/invoices/generate-rent` |
| Billing date | **Each resident's admission anniversary**, in advance. Due date is start plus grace days (default 5) (`InvoiceService.java:101-137`) |
| Amount | `monthlyRent` × months in cycle |
| Missed periods | Backfilled while the stay is active |
| Pro-rata | **None**, at move-in, transfer or move-out |
| Recurring extras | None (electricity, food and so on) |
| Manual charges | `InvoiceService.java:158-175`; discount, late fee, charge, waive and cancel `:194-226` |
| Overdue | Balance above zero and due date passed (`InvoiceService.java:316-332`) |
| Late fee | One flat amount per owner, rent only, once (`BillingScheduler.java:51-57`) |

**Late fee bug (checked):** the nightly query selects only `PENDING` and `PARTIALLY_PAID` (`J/payments/InvoiceRepository.java:37-38`), while other paths set `OVERDUE` directly. Backdated invoices, or ones partly paid after the due date but before the job, never get a fee.

### 4.2 Payments, receipts, gateway

- Manual payments: cash, UPI, bank, card, other (`PaymentService.java:132-201`). Oldest-due-first or explicit allocation; surplus becomes credit.
- Idempotency: optional key on manual payments (`M/V8`, `PaymentService.java:101-121`); attempt locking and webhook de-duplication online (`J/payments/online/PaymentAttemptProcessor.java:56-102`).
- Reversal restores balances (`PaymentService.java:213-266`). No gateway refunds: reversing an online payment does not return money.
- Receipts: numbered per owner and year, A5 PDF (`J/payments/ReceiptPdfService.java:28-96`). Owner name not printed; receipts are not sent automatically.
- Gateway: mock (default, refused in prod) or Razorpay. Real Razorpay calls are documented as untested. **One platform-wide merchant account** (`application.yml`, `app.payment`).
- Pay links: staff-created, 7 days (`J/payments/online/PaymentLinkService.java:53-75`). Not included in reminders.
- Reconciliation: gateway attempts only, every 5 minutes; attempts older than 48 hours are dropped from it. No bank or UPI statement matching.
- **Manual payment proof: missing.** Residents cannot submit a screenshot or reference number for approval.

### 4.3 Resident online payment defect

**(checked, not reproduced)**

1. `J/payments/online/OnlinePaymentService.java:93-96` creates a resident's order with `initiatedBy = null`.
2. `PaymentAttemptProcessor.java` passes `attempt.getInitiatedBy()` as the user when recording the payment.
3. `PaymentService.java:149` sets `recordedBy` to that value.
4. `payments.recorded_by` is `NOT NULL` (`M/V1:453`, `J/payments/Payment.java:63`). No later migration relaxes it.

Expected effect: the gateway captures the money, the transaction rolls back, and reconciliation keeps failing. `J/payments/PaymentQueries.java:65` also inner-joins on `recorded_by`. No test covers a successful resident payment.

### 4.4 Expenses

Create and edit, fixed categories, optional maintenance link (`J/expenses/`). No delete, recurring entries or attachments. A maintenance request can create a second expense when moved from resolved to closed, and records payment as `CASH` (`J/maintenance/MaintenanceService.java:233-250`).

---

## 5. Automation and scheduling

`J/config/SchedulingConfig.java:7-9`; `SCHEDULING_ENABLED=false` stops all jobs. Cron times use `APP_TIME_ZONE` (default Asia/Kolkata). No scheduler pool size is set, so jobs share one thread.

| Job | When | Does | Safety with several instances |
|---|---|---|---|
| `J/payments/BillingScheduler.java:32` | 01:15 | Rent, late fees, overdue status | No lock. **One transaction for all owners**, so one failure rolls back everything. Ignores owner or subscription status |
| `J/booking/BookingService.java:167` | 00:30 | Expires reservations | No lock; repeatable |
| `J/notification/ReminderScheduler.java:33` | 08:00 | In-app alerts to staff | No lock; de-duplicated |
| `J/notification/RentReminderService.java:72` | 09:00 (configurable) | WhatsApp rent reminders | Database lock and unique stage row |
| `J/notification/NotificationRetentionService.java:55` | 03:30 (configurable) | Deletes notifications over 30 days old | Database lock |
| `J/notification/whatsapp/WhatsAppService.java` (`retryFailed`) | every 120 s | Retries failed sends, up to 3 attempts | **No lock: two instances can send twice** |
| `J/payments/online/PaymentReconciliationScheduler.java:33` | every 5 min | Expires and polls payment attempts | No lock; apply is repeatable |

- Events (`J/common/events/DomainEvents.java`): admission, checkout, payment, maintenance, enquiry. Handled after commit, **synchronously**, with no queue, outbox or retry.
- The only asynchronous work is email, on an in-memory queue of 200 that drops the oldest.
- There is no message broker.

---

## 6. Notifications

| Channel | State |
|---|---|
| Email | SMTP, log or disabled (`J/mail/`). Used only for staff password reset |
| SMS | None |
| Push | None. No device tokens; `frontend/public/service-worker.js` only caches the app shell |
| In-app (staff) | Done (`J/notification/NotificationService.java:48-71`), with preferences |
| In-app (residents) | **None.** Residents see only announcements |
| WhatsApp | Mock (default) or Meta Cloud API, one platform-wide sender |

**In-app types:** payment due, overdue and received, upcoming checkout, new admission, checkout, maintenance, new enquiry, enquiry follow-up, announcement. There is no permission filter, so staff without payment permission still see amounts. No notification for vacate requests, document uploads or resident-raised complaints. `NotificationChannel` is an unused interface.

**WhatsApp templates** (`M/V2:55-83`): `RENT_REMINDER`, `OVERDUE_NOTICE`, `PAYMENT_CONFIRMATION`, `ADMISSION_CONFIRMATION`, `CHECKOUT_REMINDER`, `MAINTENANCE_UPDATE`, `ANNOUNCEMENT`, `ENQUIRY_FOLLOW_UP`, `CUSTOM`. `RESIDENT_OTP` is used but not seeded. `CHECKOUT_REMINDER` and `MAINTENANCE_UPDATE` have no automatic trigger.

| Message to resident | Trigger |
|---|---|
| Admission confirmation | Staff tick the option |
| Payment confirmation | Staff tick it on manual collection. **Never for online payments** |
| Rent reminder or overdue | Daily job if the owner opted in (off by default); manual; bulk |
| Announcement, custom | Staff action |
| Sign-in code | Resident sign-in; ignores marketing opt-in by design |

- **Reminder stages** (`J/notification/RentReminderPolicy.java:21-43`): before due (default 2 days), on the due day, then four overdue notices every 3 days. Only active, opted-in residents.
- **Consent:** opt-in flag with timestamp. No handling of incoming STOP replies.
- **Tracking:** queued, sent, delivered, read, failed or skipped, updated by a signed Meta webhook (`J/notification/whatsapp/WhatsAppController.java:159-181`).
- **Weaknesses:**
  - No HTTP timeouts on calls to Meta (`MetaCloudWhatsAppProvider.java:33`), made inside database transactions.
  - Bulk reminders and announcements are one transaction with no de-duplication: one error loses the records of messages already sent, and a double click sends twice.
  - A retry does not recheck whether the invoice has since been paid.
  - A send error inside an event listener may also lose the staff in-app notification (inferred).
  - With no sign-in-code template configured, live codes go as free text, which Meta delivers only within 24 hours of the resident's last message.
  - The mock provider logs the phone number and message body, including sign-in codes (`MockWhatsAppProvider.java:30`).
  - If grace days are fewer than the "before due" days, that first reminder can never fire.

---

## 7. Multi-tenancy and SaaS readiness

### 7.1 Authentication

| Item | Behaviour |
|---|---|
| Identities | Staff (`users`: super admin, owner, manager, warden, staff) and residents (`resident_logins`) are separate |
| Access token | JWT, 30 minutes (`J/security/JwtService.java:63-98`) |
| Refresh token | Rotating, hashed, HttpOnly cookie; staff 7 days, residents 30 (`J/auth/RefreshCookies.java:24-57`) |
| Sign-in | One endpoint; an `@` means staff (`J/auth/SignInController.java:61-78`) |
| Staff password | BCrypt; 5 failures lock for 15 minutes; emailed reset link valid 30 minutes |
| Resident | WhatsApp code (6 digits, 10 minutes), then optional password. No self-service password reset |
| Rate limits | In memory, single instance (`J/security/LoginRateLimiter.java`) |
| Onboarding owners | Only the super admin creates them (`J/admin/AdminService.java:182-210`). **No owner self-signup** |

### 7.2 Permissions and plans

- 16 permissions (`J/security/Permissions.java:8-28`), enforced with `@PreAuthorize`; owners hold all. `FINANCE_REPORTS` is never checked.
- The super admin has no owner, but can reset an owner's password (`AdminService.java:256-269`) and so reach their data.
- Plans, trial, grace and restricted states exist; SaaS fees are recorded by hand. Limits on hostels, beds and users are enforced (`J/subscription/SubscriptionLimitService.java:37-83`).
- Feature gating: online payments and resident portal are enforced. **WhatsApp is enforced only for automatic reminders**; expense tracking is never enforced; expired or cancelled owners keep features (`J/subscription/SubscriptionService.java:533-540`).

### 7.3 Data isolation

There is no global filter. Each service scopes by hand through `J/security/HostelAccessService.java:28-96` and owner-id comparisons. **No cross-owner or cross-resident access was found** in the id-taking endpoints traced. Narrower authorization gaps are in [10.2](#102-security).

**Verdict:** logically multi-owner today. Missing for SaaS: self-signup, subscription billing, per-owner payment and WhatsApp accounts, a systematic isolation safety net, and support for more than one server instance.

---

## 8. API layer

"Login" means any signed-in non-resident. Permission names omit the `PERM_` prefix.

| Module | Endpoints | Auth |
|---|---|---|
| Auth `/api/auth` | POST sign-in, login, refresh, logout, forgot-password, reset-password | Public |
| | POST change-password; GET, PUT me | Login |
| Resident auth `/api/resident/auth` | POST otp, verify, select, refresh, logout; dev-only GET dev/residents, POST dev/sign-in | Public |
| Resident app `/api/resident` | GET me, dashboard, password, profile, photo, documents, documents/summary, documents/{id}/file, announcements, invoices, invoices/{id}/attempts, payments, payments/{id}/receipt.pdf, payment-config, complaints, complaints/{id}, vacate-requests | Resident |
| | PUT password, profile; POST photo, documents/{id}/file, invoices/{id}/orders, complaints, vacate-requests, vacate-requests/{id}/withdraw | Resident with active stay |
| | POST payments/confirm, payments/attempts/{id}/refresh | Resident |
| Users `/api/users` | GET, GET roles, GET permissions, POST, PUT {id}, POST {id}/reset-password | STAFF_MANAGE (reset: owner) |
| Staff `/api/staff` | GET; POST, PUT {id} | STAFF_MANAGE (read also MAINTENANCE_MANAGE) |
| Super admin `/api/admin` | dashboard, owners (+ status, reset-password), owners/{id}/hostels, hostels/{id} (+ images), activity, settings, plans (+ features, status), owners/{id}/subscription (+ payments) | SUPER_ADMIN |
| Subscription | GET `/api/subscription` | Owner-side login |
| Owner settings `/api/owners/settings` | GET; PUT | Login; SETTINGS_MANAGE |
| Hostels `/api/hostels` | GET, GET {id}, {id}/structure, {id}/building-view; POST, PUT {id}, DELETE {id}, image endpoints | HOSTEL_VIEW; HOSTEL_MANAGE |
| Buildings `/api/buildings` | GET, GET {id}; POST, PUT, DELETE | HOSTEL_VIEW; HOSTEL_MANAGE |
| Floors `/api/floors` | GET; POST, PUT {id}, PUT {id}/layout, PUT order, DELETE {id} | HOSTEL_VIEW; ROOM_MANAGE |
| Rooms `/api/rooms` | GET, GET {id}; POST, POST bulk, PUT {id}, DELETE {id} | HOSTEL_VIEW; ROOM_MANAGE |
| Beds `/api/beds` | POST, PUT {id}, DELETE {id} | ROOM_MANAGE |
| Residents `/api/residents` | GET, GET {id}, GET {id}/portal-access | RESIDENT_VIEW |
| | POST, PUT {id}, PUT {id}/whatsapp-consent, POST {id}/deactivate, {id}/photo, {id}/documents; PUT {id}/portal-access | RESIDENT_MANAGE; RESIDENT_PORTAL_MANAGE |
| Stays `/api/admissions` | GET, GET {id}; POST, PUT {id}, POST {id}/checkout, {id}/transfer | RESIDENT_VIEW; RESIDENT_MANAGE |
| Vacate `/api/vacate-requests` | GET; POST {id}/approve, {id}/reject | RESIDENT_VIEW; RESIDENT_MANAGE |
| Documents `/api/document-requests`, `/api/document-requirements` | list, summary, create, cancel, edit, retire, restore | RESIDENT_VIEW; RESIDENT_MANAGE; SETTINGS_MANAGE |
| Bookings `/api/bookings` | GET, GET {id}, POST, POST {id}/cancel | ENQUIRY_MANAGE |
| Enquiries `/api/enquiries` | GET, GET {id}, POST, PUT {id}; POST {id}/convert | ENQUIRY_MANAGE; RESIDENT_MANAGE |
| Invoices `/api/invoices` | GET, GET {id}; POST, POST generate-rent; POST {id}/adjustments, waive, cancel | PAYMENT_VIEW; PAYMENT_COLLECT; PAYMENT_ADJUST |
| Payments `/api/payments` | GET, summary, {id}, {id}/receipt, {id}/receipt.pdf, refunds | PAYMENT_VIEW |
| | POST; POST {id}/reverse, refunds, deposit-adjustments | PAYMENT_COLLECT; PAYMENT_ADJUST |
| Online `/api/online-payments` | GET config, invoices/{id}/attempts; POST invoices/{id}/orders, invoices/{id}/links, confirm, attempts/{id}/refresh, mock/attempts/{id}/settle | PAYMENT_VIEW; PAYMENT_COLLECT |
| Payment settings `/api/payment-settings` | GET, PUT, DELETE, POST qr, DELETE qr; GET instructions | SETTINGS_MANAGE; PAYMENT_VIEW |
| Expenses `/api/expenses` | GET, GET by-category, POST, PUT {id} | EXPENSE_MANAGE |
| Pay link `/api/public/pay/{token}` | GET, GET qr, POST orders, confirm, attempts/{id}/refresh | Token in URL |
| Gateway webhook | POST `/api/payments/webhook/{provider}` | Signature |
| Maintenance `/api/maintenance` | GET, GET {id}, POST, PUT {id}, POST {id}/status, {id}/images | MAINTENANCE_MANAGE |
| Announcements `/api/announcements` | GET; POST | Login; NOTIFICATION_SEND |
| Notifications `/api/notifications` | list, unread-count, preferences, read, read-all | Login |
| WhatsApp `/api/whatsapp` | GET status, templates; GET messages; POST send, invoice-reminders/{id}, bulk-reminders; PUT templates/{code}; webhook | Login; NOTIFICATION_SEND or RESIDENT_VIEW; NOTIFICATION_SEND; SETTINGS_MANAGE; signature |
| Other | GET `/api/dashboard/{summary,vacancies,activity}`, `/api/search`; `/api/audit-logs`; `/api/files/{id}`; `/actuator/health`, `/actuator/info` | HOSTEL_VIEW; owner; login with checks; public |

### 8.1 Is it ready for a mobile app?

| Aspect | Assessment |
|---|---|
| Error format | **Good and consistent**: `{timestamp,status,code,message,fieldErrors?,path}` (`J/common/ApiError.java`) |
| Response envelope | Inconsistent: raw objects, arrays, page objects and ad-hoc maps |
| Pagination | Partial. Missing for hostels, buildings, floors, users, staff, vacate and document requests, refunds and all resident lists. Rooms are paged in memory |
| Token auth | **Main blocker.** Bearer access tokens work, but refresh and logout read only cookies; no body returns a refresh token |
| Versioning | None |
| Files | Authenticated relative URLs; no signed URLs or thumbnails |
| Push registration | None |
| Idempotency | Manual payment collection only |
| Documentation | OpenAPI outside prod |

---

## 9. Frontend

### 9.1 Screens (`FE/App.js`, guards in `FE/routes/ProtectedRoute.js`)

**Public:** `/login`, `/pay/:token`, `/resident/code`, `/forgot-password`, `/reset-password`.

**Super admin** (`App.js:67-84`): dashboard, owners (list, create, edit, detail with subscription), plans, hostels, reports (CSV), activity, settings, profile.

**Owner and staff** (same screens, filtered by permission; no separate manager portal):

| Route | Purpose |
|---|---|
| `/` | Dashboard and search |
| `/hostels`, `/hostels/:id` | Buildings, floors, rooms, beds, floor designer |
| `/rooms` | Building view, occupants, vacate a bed, collect |
| `/residents`, `/residents/new`, `/:id`, `/:id/edit` | Residents: stay, payments, messages, documents, app access |
| `/enquiries` | Enquiries and reservations |
| `/vacancies` | Forecast; approve or reject notice |
| `/payments`, `/payments/collect`, `/payments/:id`, `/invoices/:id` | Invoices, payments, refunds, receipts, pay links, reminders |
| `/expenses`, `/maintenance` | Expenses; complaints |
| `/managers` (owner only), `/staff` | People |
| `/notifications`, `/announcements`, `/settings`, `/profile` | Messaging and settings |

**Resident** (`App.js:86-95`): home, payments (pay full or part, receipts), complaints, documents, notices, stay (profile, photo, password, give or withdraw notice).

### 9.2 Gaps and issues

- **No UI for:** admitting a resident, deactivating a resident, the owner's audit log, editing WhatsApp templates (yet Settings tells users to do it), a global message log, editing a document requirement.
- Checkout dialog takes only date and notes; no dues or deposit step.
- **Resident session on cold load (checked in code, not run):** `FE/services/apiClient.js:17-19` picks the resident refresh endpoint only for URLs starting `/resident`. A resident opening `/` or `/login`, including the installed web app (`start_url` is `/`), is likely sent to sign in again.
- `apiClient.js:66` treats every `/auth/*` call as sign-in, so `/auth/me` does not auto-refresh on 401.
- `/rooms`, `/vacancies`, `/announcements`, `/settings`, `/notifications` have no route-level permission guard (the API still checks).
- Dead code: `FE/pages/superadmin/SuperAdminLoginPage.js`, `FE/components/dashboard/ActivityPanels.js`, `VacancyPanel.js`, `FE/hooks/useMediaQuery.js`, and several unused API wrappers.
- Good: access token held in memory only, refresh token in an HttpOnly cookie, no raw HTML injection found.

### 9.3 Mobile app

**There is no mobile app code.** The web app is responsive with a minimal PWA (manifest with an SVG icon only, offline shell service worker registered in production). No push or install prompt.

---

## 10. Quality and risks

### 10.1 Blockers for automation

| # | Blocker |
|---|---|
| 1 | Resident online payment defect (4.3) |
| 2 | No admission screen |
| 3 | No pro-rata |
| 4 | No exit settlement |
| 5 | Billing is one transaction for all owners, with no lock |
| 6 | Events have no queue, outbox or retry |
| 7 | One payment account and WhatsApp number for all owners |
| 8 | No resident notification store or push |
| 9 | Late fee skips some overdue invoices |

### 10.2 Security

| Issue | Where |
|---|---|
| **Refresh-token reuse revocation is rolled back** (checked): the exception thrown after revoking undoes it. Resident auth has the same pattern | `J/auth/AuthService.java:86-98`, `J/resident/portal/ResidentAuthService.java:159-171` |
| A payment can be recorded with only RESIDENT_MANAGE (checked) | `AdmissionService.java:131-135` |
| Balances and deposits visible without PAYMENT_VIEW, including to the default staff role | `ResidentService.java:118-159` |
| Resident password sign-in has no lockout; formatting variants of a number bypass the per-number limit | `ResidentAuthService.java:106-124`, `SignInController.java:64-66` |
| Anyone knowing a resident's number can lock them out with wrong codes | `ResidentOtpAttempts.java:36-41,67-73` |
| Account lock message reveals which staff emails exist | `AuthService.java:57-73` |
| Pay links keep working for suspended owners | `PaymentLinkService.java:78-99` |
| A manager with SETTINGS_MANAGE can change payment details owner-wide, including for hostels they cannot access | `PaymentMethodService.java:228-236` |
| After a transfer, old-hostel staff can still fetch the resident's ID documents and new managers cannot | `J/common/files/FileStorageService.java:147-149` |
| ID numbers stored unencrypted | `J/resident/Resident.java:60` |
| Dev profile lets anyone who can reach the server list residents across owners and sign in as them | `ResidentDevLoginService.java:42-75` |
| Default and demo passwords in source | `application-dev.yml:12`, `J/config/DevDataSeeder.java:491`, `FE/pages/auth/LoginPage.js:37-39`, `SuperAdminLoginPage.js:10-12` |
| Unencrypted database dump with personal data in the working folder (not in git) | `backups/` |
| Uploaded files tracked in git; `.gitignore` covers `backend/data/` but not root `data/` | `data/uploads/` |
| No prod guard against WhatsApp mock mode or localhost URLs; behind a proxy all users share one rate-limit bucket by default | `application.yml`, `application-prod.yml:18` |

### 10.3 Validation and hardcoding

- Backdated admissions unbounded; resident mobile, room number and bed label not unique in the database.
- "Vacating soon" uses a fixed 30 days (`ResidentService.java:73`) instead of the owner's setting (default 7).
- Fixed job times, reminder interval (3) and maximum (4), INR and "Rs.", country code 91, "HostelHub" branding.
- No TODO or FIXME comments were found.

### 10.4 Tests

- 311 backend tests pass (run on 16 December for the WhatsApp change). Frontend: about 190 test cases, **not run**.
- No test was found for: nightly billing, rent period generation, late fees, transfer, admission validation and concurrency, checkout invoice cancellation, booking expiry and conversion, WhatsApp retry and bulk send, maintenance expense, re-admission, or a successful resident payment.
- No end-to-end tests, lint configuration or CI.

### 10.5 Stale documentation

- `docs/PRODUCT_FEATURE_AUDIT.md` is out of date in its earlier sections (no subscriptions, no resident portal, no automated reminders, migrations V1–V5, not a git repository). Do not rely on it.
- `docs/RESIDENT_PORTAL.md` mostly matches, but cites a `portal: 'tenant'` login option that no longer exists.

---

## 11. Gap summary

| Feature | Status | Where | Notes |
|---|---|---|---|
| Owner accounts | Partial | `J/admin/AdminService.java:182` | Super admin creates; no self-signup |
| Hostels, buildings, floors, rooms, beds | Done | `J/hostel`, `building`, `floor`, `room`, `bed` | |
| Roles and permissions | Done | `J/security` | Gaps in 10.2 |
| Data isolation | Done, manual | `J/security/HostelAccessService.java` | No safety net |
| SaaS plans and limits | Partial | `J/subscription` | Inconsistent gating; manual fees |
| Add resident | Done | `J/resident`, `FE/pages/residents` | |
| Admit and allocate bed | Partial | `AdmissionService.java:67` | **No UI** |
| Automatic rent cycle | Done | `BillingScheduler.java:32` | Anniversary billing; single transaction |
| Pro-rata | Missing | | |
| Recurring extra charges | Missing | | Manual charges only |
| Dues tracking and partial payment | Done | `PaymentService.java` | |
| Late fees | Partial | `BillingScheduler.java:51` | Flat, once; skip bug |
| Receipts | Partial | `ReceiptPdfService.java` | Not auto-sent |
| Online payment (staff and pay link) | Partial | `J/payments/online` | Razorpay untested; one account |
| Online payment (resident) | Partial, broken | 4.3 | Likely fails to record |
| Payment proof and approval | Missing | | |
| Reconciliation | Partial | `PaymentReconciliationScheduler.java` | Gateway only |
| Room transfer | Partial | `AdmissionService.java:178` | No rent recalculation |
| Notice to vacate | Partial | `J/vacate` | No notifications |
| Checkout | Partial | `AdmissionService.java:146` | Manual; ignores dues |
| Deposit collection | Done | `InvoiceService.java:72` | |
| Exit settlement and refund | Partial | `PaymentService.java:269-340` | Manual, no statement |
| WhatsApp reminders | Partial | `RentReminderService.java` | Built; not live (mock mode); templates and token needed |
| WhatsApp event messages | Partial | `NotificationEventListener.java` | Opt-in per action; none for online payments |
| Web in-app reminders: staff | Done | `ReminderScheduler.java` | |
| Web in-app reminders: residents | Missing | | |
| Push notifications | Missing | | |
| Resident web portal | Partial | `J/resident/portal`, `FE/pages/resident` | Payment defect, session issue |
| Resident mobile app | Missing | | |
| Owner mobile app | Missing | | |
| Mobile-ready API | Partial | 8.1 | Cookie-only refresh |
| Email or SMS to residents | Missing | | |
| Reliable background processing | Partial | section 5 | No queue or outbox |
| Expenses | Done | `J/expenses` | |
| Maintenance complaints | Done | `J/maintenance` | Duplicate-expense issue |
| Production deployment | Missing | | No container, CI or hosting setup |

---

## Open questions

1. Does the resident payment failure reproduce, and does the live database match the migrations?
2. Was the admission screen never built, or lost? It is absent from all commits.
3. Is billing on the admission anniversary (not the calendar month) intended?
4. Should a full period be charged at move-out and on transfer?
5. Should departed residents be able to pay outstanding dues?
6. Should open invoices and the deposit follow a cross-hostel transfer?
7. Should each owner have their own payment and WhatsApp accounts?
8. Should WhatsApp and expense entitlements block manual use, and should a lapsed subscription remove features?
9. Is owner-wide SETTINGS_MANAGE for a delegated manager intended?
10. Is the super admin's ability to reset owner passwords intended?
11. Will more than one server instance be run?
12. Are the required Meta templates approved in your account?
13. Are the two tracked files in `data/uploads/` meant to be in git?
14. Should deposit invoices receive rent reminders?
