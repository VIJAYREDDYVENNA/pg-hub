# Resident portal

Residents sign in to a mobile-first app of their own to see their stay and notices, pay rent, raise
complaints and give notice that they are leaving. Managers — the "supervisors" of this feature, already
scoped to one or many hostels through `user_hostel_access` — switch a resident's access on and review
their leaving requests.

## Before it works in production

OTP delivery rides the existing WhatsApp provider. In production that is `MetaCloudWhatsAppProvider`,
which needs a **Meta-approved Authentication-category template** under the code `RESIDENT_OTP`. That is
an account/approval task, not a code task: **until it exists, residents cannot sign in.** Two knock-on
points:

* A resident without WhatsApp cannot sign in at all. An SMS adapter behind the same `WhatsAppProvider`
  interface is the escape hatch; it is not built.
* OTP deliberately bypasses `residents.whatsapp_opt_in`. That flag is marketing consent; a login code
  the resident just asked for is transactional. `WhatsAppService.sendOtp` therefore does not go through
  `send(SendCommand)`, which would drop the message as `SKIPPED_NO_CONSENT` for most residents.

In development the provider is `MockWhatsAppProvider` and nothing is sent, so the OTP response carries
a `devCode` field. It appears only when `provider.isSimulated()` is true **and** the `prod` profile is
inactive.

## Testing it before then

There are two ways in while codes cannot be delivered. Both skip the *delivery of the code* only — a
manager or owner must still have granted the resident access, so the onboarding path you actually care
about is what gets tested.

1. **Read the code off the screen.** With a simulated provider the login page shows the `devCode`
   returned by `/api/resident/auth/otp`; type it in and sign in normally. This exercises the whole real
   flow.
2. **Developer sign-in.** `app.resident-portal.dev-login` (on in the `dev` profile, off everywhere
   else) adds a panel to the bottom of `/resident/code` listing residents who have access, and signs
   in as the one you pick with no code at all. Useful for jumping straight back in.

A third option once you are in at all: set a password from **My stay → Password**, after which the
resident signs in at `/login` with their mobile number like anyone else, no code involved.

Both are hard-gated:

* `GET /api/resident/auth/dev/residents` and `POST /api/resident/auth/dev/sign-in` answer **404** when
  the switch is off — reported as missing rather than forbidden, so nothing reveals they exist. The
  login page hides the panel when the list 404s, so a real deployment renders nothing.
* They refuse to work under the `prod` profile whatever the switch says, and `ProfileGuard` **stops the
  application from starting** if the switch is on under `prod`, so a misconfiguration is loud.
* The shortcut goes through the same `startSession`, so it cannot grant what the real path would
  refuse: withdrawn access, a suspended owner, an expired grace window and a missing plan feature are
  all still rejected. `ResidentDevLoginEnabledTest` pins that.

To turn the shortcut off locally, set `RESIDENT_DEV_LOGIN=false`.

## One sign-in for everybody

`/login` is the only sign-in page: owners, managers, the platform administrator and residents all use
it. `POST /api/auth/sign-in` takes `{identifier, password}` and decides from the identifier which kind
of account it is — staff have an e-mail address, residents a mobile number, and a mobile can never
contain an `@`, so the split needs nothing from the caller. The response carries `portal` (`staff` or
`resident`) and the browser redirects accordingly.

The two kinds of session stay entirely separate behind that one door: a staff sign-in issues a staff
token and the `hms_refresh` cookie, a resident sign-in a resident token and `hms_resident_refresh`.
`auth/RefreshCookies` holds both definitions so the shared endpoint and each portal's own endpoints
cannot drift on a cookie path. `/super-admin/login` and `/resident/login` are redirects to
`/login`.

Both paths fail with the same code and the same wording (`AuthService.invalidCredentials`, worded
without naming the kind of identifier), so the shared form cannot be used to find out which e-mail
addresses or mobile numbers exist. `SignInTest` pins that.

### Resident passwords

`resident_logins.password_hash` is nullable and optional. A resident sets one from **My stay →
Password** once they are in; until then the one-time code is their way in, and it stays available
afterwards. That matters because there is no password-reset email for residents — most have no e-mail
address on record — so the code is also how someone who forgets their password gets back in.

Setting a password does not revoke other sessions, unlike a staff password reset: it is a resident
choosing a faster sign-in, not a response to a compromise.

## Naming

"Tenant" in this codebase means the PG-owner account (the SaaS tenant: `owners`, and
`AuthContext.login(..., portal: 'tenant')`). The people staying in a hostel are **residents**. The
portal is the resident portal throughout.

## Why residents are not rows in `users`

`users.password_hash` is NOT NULL and `users.email` is UNIQUE; residents have no password and often no
email. More importantly, keeping them out of `users` means a resident can never surface in staff
listings, hostel grants, `UserManagementService`, or the Managers screens.

The safety net falls out of existing code: `CurrentUser.getOrNull()` tests
`auth.getPrincipal() instanceof AuthUser`, and `ResidentPrincipal` is an unrelated record type. So any
staff service a resident request reaches by mistake — including `HostelAccessService`, the isolation
chokepoint — throws 401 rather than acting on the wrong user.

## The boundary

```
/api/resident/auth/**   permitAll        (sign-in)
/api/resident/**        hasRole(RESIDENT)
anyRequest()            authenticated AND NOT ROLE_RESIDENT
```

The last rule is the load-bearing one. Several staff endpoints (`/api/auth/me`, `/api/notifications`,
`/api/files/{id}`) are gated by authentication alone, so relying on each controller to carry a
`@PreAuthorize` would not hold. Note that it is hand-written rather than `.authenticated()`, because an
anonymous token reports `isAuthenticated() == true` — `ResidentPortalSecurityTest` pins both halves.

Resident access tokens carry `typ: "RESIDENT"` and the resident id as the subject. `JwtService.parse`
fails closed on an unrecognised `typ`; an absent one means a staff token, for tokens issued before this
change.

## Sessions

`resident_refresh_tokens` is a separate table from `refresh_tokens`, so the staff table keeps its
foreign key to `users` and the password-change-revokes-all-sessions path is untouched. The rotation and
family-revocation algorithm is the same, mirrored in `ResidentAuthService.refresh`. The cookie is
`hms_resident_refresh`, scoped to `/api/resident/auth`.

`ResidentPrincipalLoader` re-reads the whole picture on every request, which is what makes revocation
nearly free: disabling access, suspending the owner, dropping the `RESIDENT_PORTAL` plan feature,
soft-deleting the hostel or checking the resident out all take effect within one access-token lifetime.
Only three events revoke refresh tokens outright — access withdrawn, mobile changed, OTP lockout.

## One-time codes

| Parameter | Value |
|---|---|
| Code | 6 digits, `SecureRandom`, zero-padded |
| Stored as | `HMAC-SHA256(pepper, challengeId + ":" + code)` |
| Life | 10 minutes, single use |
| Verify attempts | 5, then that code is spent (the account is not locked) |
| Wrong passwords | 5 from one address for one number locks that pair for 15 minutes |
| Resend | no sooner than 60s; at most 5 per number per hour (counted in the database) |
| Per-IP | 10 requests/minute via `LoginRateLimiter` |

A plain SHA-256 would be useless here: six digits is a keyspace of a million, recovered from a database
dump instantly. The pepper is `app.security.resident-otp-pepper`, falling back to the JWT secret.

**Enumeration resistance.** A number nobody uses still gets a real challenge row — a *decoy*, with
`resident_id` NULL and a code nobody receives. The response shape, the stored state and the eventual
failure are identical to a real number's, and every failure (wrong code, expired, unknown challenge,
decoy, attempts exhausted) returns the same message.

**Failed attempts are recorded in their own transaction** (`ResidentOtpAttempts`, `REQUIRES_NEW`).
Every rejection leaves by throwing, which unwinds the caller's transaction; without a separate commit
the attempt counter rolls back with it and the cap never applies, leaving a six-digit code open to
brute force within its lifetime. Marking the OTP service `noRollbackFor` is *not* enough — it joins the
caller's transaction, so the caller's rollback rules win.

**Shared numbers.** One enabled login per number *per owner* is a database guarantee
(`resident_logins.enabled_mobile`, a generated column with a unique index), so a manager gets a clear
409 naming the clash. It is scoped by owner on purpose: a cross-owner constraint would let one owner
block another's resident and would turn the error into a cross-tenant enumeration oracle. A number used
at two different PGs is legitimate, so after the code is verified the caller gets a list to choose from,
plus a single-use `selectionToken` valid for two minutes. The token is required because the challenge id
is known to whoever asked for the code.

## Payments

`createOrderForResident` loads the invoice directly and matches it against the principal, rather than
using `invoiceService.getAccessible` — that resolves scope through `HostelAccessService`, which would
throw for a resident. Everything after that is the existing pipeline: the same private `createOrder`
with `initiated_via = 'RESIDENT'`, the same `confirm`/`refresh`, and `PaymentAttemptProcessor` →
`PaymentService.record()` as the single place balances change. `payment_attempts.initiated_by` is now
nullable, because a resident-initiated attempt has no staff user behind it.

Receipts are served from `/api/resident/payments/{id}/receipt.pdf`: `/api/files/{id}` and
`/api/payments/**` are staff endpoints and the boundary closes both to residents.

The frontend reuses `PayPanel` verbatim — `residentPortalApi.forInvoice(id)` returns the same
`{createOrder, confirm, refresh}` shape as `onlinePaymentApi.forInvoice` and `publicPayApi.forLink`.

## Complaints

Resident-raised rows go into `maintenance_requests` with `reported_by_resident_id` set and
`reported_by` null; a CHECK constraint keeps exactly one of them populated. Hostel, room and bed are
derived server-side from the resident's open bed allocation, never taken from the request body;
`blocks_availability` is forced false and priority is capped below URGENT. The resident-facing DTO omits
cost and staffing fields. Staff see the reporter's name on the Maintenance page.

## Leaving requests

A resident gives notice; a manager or owner approves or rejects it.

* **Approval** locks the admission, re-checks it is still ACTIVE, then writes `expected_checkout_date`
  and `checkout_confirmed` — which is the only input `VacancyForecastService` reads, so the bed appears
  on the existing Vacancies page with no new forecasting code. The actual checkout still runs through
  `AdmissionService.checkout`, which frees the bed and settles the deposit.
* **Rejection** deliberately changes nothing on the admission: staff may have set an expected date
  themselves, and refusing a request must not erase it.
* `owner_settings.notice_period_days` (default 30) only produces a `shortNotice` flag for the reviewer.
  Short notice is never refused — that is the owner's call, case by case.
* One open request per admission is enforced by a generated column with a unique index.
* Checking a resident out moves any open request to `COMPLETED`, so approved requests do not pile up on
  the staff list for ever.

## After checkout

A `ResidentCheckedOut` listener sets `resident_logins.access_expires_on` to the checkout date plus
`owner_settings.portal_grace_days` (default 90). During the grace window the session is read-only: past
invoices, payments and receipts still load, while complaints, payments and notices return 403 through
`CurrentResident.requireActive()`. `AdmissionService` itself is not modified — the listener hangs off the
existing event so the checkout path stays free of portal concerns.

## Permissions and plan

One new permission, `RESIDENT_PORTAL_MANAGE`, granted to `MANAGER` by the migration and to owners via
`Permissions.ALL`. Approving a leaving request reuses `RESIDENT_MANAGE`. The portal is gated by the new
`RESIDENT_PORTAL` plan feature, enabled on every existing plan so no current owner loses anything.

## Where things are

| Piece | Where |
|---|---|
| Migrations | `db/migration/V11__resident_portal.sql`, `V12__resident_password.sql` |
| Principal and boundary | `security/{ResidentPrincipal,ResidentPrincipalLoader,CurrentResident,SecurityConfig,JwtService,JwtAuthFilter}.java` |
| Shared sign-in | `auth/{SignInController,RefreshCookies}.java`, `pages/auth/LoginPage.js` |
| Resident sign-in | `resident/portal/{ResidentOtpService,ResidentOtpAttempts,ResidentAuthService,ResidentAuthController}.java` |
| Developer sign-in | `resident/portal/ResidentDevLoginService.java`, `config/ProfileGuard.java`, `application-dev.yml` |
| Portal API | `resident/portal/{ResidentPortalService,ResidentPortalController}.java` |
| Access management | `resident/portal/ResidentPortalAccessService.java`, `resident/ResidentController` |
| Leaving requests | `vacate/*` |
| Frontend | `pages/resident/*`, `layouts/ResidentLayout.js`, `components/vacancies/LeavingRequestsPanel.js`, `components/residents/PortalAccessCard.js` |
| Tests | `resident/{ResidentPortalSecurityTest,ResidentAuthTest,ResidentComplaintTest,VacateRequestTest,ResidentDevLoginTest,ResidentDevLoginEnabledTest}.java`, `auth/SignInTest.java` |

## Profile and documents

Two things a resident could not do before: correct their own details, and hand over a document.

### What a resident may change about themselves

`GET`/`PUT /api/resident/profile`. Editable: `email`, `alternateMobile`, `address`, `dateOfBirth`,
`gender`, `occupation`, `emergencyContactName`/`Phone`, `guardianName`/`Phone`/`Relation`, and the
photo. Read-only, and shown with a line telling the resident to ask the hostel: `fullName`, `mobile`,
`idDocumentType`, `idDocumentNumber`.

The control is the **shape of `ProfileRequest`**, not a check inside the service — it simply has no
field for any of those four, nor for `hostelId`, `status`, `whatsappOptIn` or `notes`. `mobile` is the
one that matters most: it is the portal login key, and changing it is what
`ResidentPortalAccessService.onMobileChanged` revokes live sessions for, so it stays a staff action.
`ResidentProfileSelfEditTest.identityFieldsAreNotWritable` pins this by sending all of them and
asserting the columns do not move.

`updateProfile` loads the row through `ResidentRepository` rather than `ResidentService.getEntity`,
because that calls `CurrentUser.get()` and would throw 401 for a resident principal.

`GET /api/resident/photo` now exists. `ResidentPortalService.stay()` had been returning that URL since
the portal shipped, but nothing served it, so residents never saw their own photo.

### Requesting documents

A manager asks; the resident uploads; that is the end of it. **There is no verification state** — the
upload *is* the completion of the request, so there is no reviewer, no rejection reason and no second
queue to work through. Staff who get an unreadable scan either let the resident replace it (a
re-upload against a `SUBMITTED` row swaps `file_id` and leaves the status alone) or raise a fresh
ad-hoc request.

Two tables, in `V14__resident_documents.sql`:

| Table | Holds |
|---|---|
| `document_requirements` | The reusable checklist. `hostel_id IS NULL` means every hostel of the owner — the same convention, and the same read idiom, as `announcements`. Retired via `active`, never deleted. |
| `document_requests` | One row per thing asked of one resident. `requirement_id` set = from the checklist; null = a one-off ask. |

Both invariants live in the database, not the service:

* `uk_docreq_requirement` on `(resident_id, requirement_id)` makes checklist materialisation
  idempotent and stops an already-satisfied requirement being asked for again. MySQL allows many
  NULLs in a unique index, so ad-hoc rows are untouched by it.
* `uk_docreq_open_adhoc`, over a generated `open_adhoc_key` of `resident_id:doc_type:label`, allows at
  most one *open* ad-hoc ask of the same kind — the `uk_vacate_pending` trick. Keyed on the label as
  well as the type on purpose: "Aadhaar copy" and "Employment letter" are both `doc_type = DOCUMENT`
  and both are legitimate at once.

### The checklist is materialised lazily

`DocumentRequestService.sync` runs one `INSERT ... SELECT ... WHERE NOT EXISTS` on read, from `mine()`,
`myPendingCount()` and the staff list when it is filtered to one resident.

Not an `AdmissionCreated` listener, which was the obvious alternative: that fires on admission rather
than on resident creation, and handles none of the three cases that actually matter — residents who
already existed when the checklist was written, a requirement added next month, and a resident moved
to a hostel that asks for one more paper. Each would have needed its own backfill. One insert on an
indexed key covers all three.

Two consequences worth knowing. `created_at` means "first time anyone looked", not "when staff asked",
so there is no basis for "requested 10 days ago" reporting without a schema change. And `sync` is
skipped for a `readOnly` resident: reading the portal in the post-checkout grace window must not create
fresh obligations for someone who has already left.

Because it writes, `ResidentPortalService.dashboard()` is **not** `@Transactional(readOnly = true)` — a
read-only transaction marks the connection read-only and the insert would fail.

### Uploads

`FileStorageService.store(...)` could not be reused: both overloads resolve `uploaded_by` through
`CurrentUser.get()`. The body is now `storeInternal(..., ownerId, uploadedBy)`, with
`storeForResident(...)` passing `uploadedBy = null` — a resident is not a row in `users`, the column is
nullable, and the actor is recorded in the audit log instead. It is a named method rather than an
eighth trailing `Long` beside the existing `ownerId` overload, which would have been a mis-call waiting
to happen.

Files are stored as ordinary `file_attachments` rows with `entity_type = 'RESIDENT'` and
`category = doc_type`, so they appear in the staff Documents tab and inherit `RESIDENT_VIEW` through
`requireViewPermission` with no change there. The `category` is taken from the request row, never from
the upload, so a resident cannot choose how their own file is filed.

**The authorisation rule for resident file access, in full: a resident can only reach a file through
one of their own request rows.** They never get the whole `entity_type='RESIDENT'` bag, which also
holds staff-authored papers. `GET /api/resident/documents/{id}/file` takes a *request* id, not a file
id, filters it by the principal's resident id and only then calls `files.get`/`files.load` — authorise,
then load, as `PublicPayController.qr` does. Someone else's id reports 404, not 403, so ids cannot be
probed. `/api/files/{id}` remains closed to residents by `SecurityConfig`.

A `saveAndFlush` in `submit` and `cancel` is load-bearing: the DTO is read back with raw JDBC, which
does not trigger a Hibernate flush, so a plain `save` returned the pre-upload state.

### Permissions

No new permission. Reading is `RESIDENT_VIEW`, asking and withdrawing is `RESIDENT_MANAGE`, and editing
the checklist is `SETTINGS_MANAGE` — plus an owner-only rule for an owner-wide (`hostel_id IS NULL`)
requirement, since a manager can hold `SETTINGS_MANAGE` and must not be able to impose a requirement
across hostels they were never granted. The portal stays behind the existing `RESIDENT_PORTAL` plan
feature.

### Notifying the resident

In-app only: a count on the Documents nav item, a banner on the home page from
`DashboardDto.pendingDocumentCount`, and a hint on the Documents action tile. No WhatsApp message and
no staff notification, so `DomainEvents`, `NotificationTypes` and `NotificationEventListener` are
untouched.

### Where things are

| Piece | Where |
|---|---|
| Migration | `db/migration/V14__resident_documents.sql` |
| Backend | `document/{DocumentRequirement,DocumentRequest,DocumentRequirementService,DocumentRequestService,DocumentRequirementController,DocumentRequestController}.java` |
| Resident API | `resident/portal/{ResidentPortalController,ResidentPortalService}.java` |
| Resident upload path | `common/files/FileStorageService.storeForResident` |
| Resident frontend | `pages/resident/ResidentDocumentsPage.js`, `pages/resident/ResidentStayPage.js`, `layouts/ResidentLayout.js`, `utils/imageDownscale.js` |
| Staff frontend | `components/residents/DocumentRequestsPanel.js` (inside `DocumentsTab`), `components/settings/DocumentChecklistCard.js` |
| Tests | `document/{DocumentRequestTest,DocumentRequirementTest}.java`, `resident/ResidentProfileSelfEditTest.java`, `resident/ResidentPortalSecurityTest.java`, `pages/resident/residentPortal.test.js` |

### A known rough edge

`FileStorageService.MAX_BYTES` is 5 MB and a phone photo of an Aadhaar card is routinely 4-8 MB, so
`utils/imageDownscale.js` shrinks images client-side (longest edge 1600px, JPEG q0.8) before upload.
PDFs and files already under 4 MB go up untouched, and any failure falls back to the original so the
server stays the thing that decides what is acceptable. It is a mitigation, not a fix: a resident on a
browser without canvas, or with a PDF over 5 MB, still hits a flat error.
