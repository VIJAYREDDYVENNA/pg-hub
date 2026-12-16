-- Resident portal: residents sign in with their mobile number and a one-time code, see their stay,
-- pay invoices, raise complaints and submit leaving requests.
--
-- Residents are deliberately NOT rows in `users`: they have no password and often no email, and
-- keeping them out of that table means a resident can never appear in staff listings, hostel grants
-- or role/permission checks. Their principal is a separate Java type, so every staff service that
-- calls CurrentUser.get() (which tests `instanceof AuthUser`) fails closed for them.

-- ---------------------------------------------------------------------
-- Portal access
-- ---------------------------------------------------------------------

-- A row exists only once a manager or owner has granted access.
--
-- mobile_normalized is the login key, produced by the same normaliser WhatsApp uses, and is
-- re-synced whenever staff edit the resident's mobile (editing it also revokes live sessions, so
-- the old number cannot keep the account).
--
-- enabled_mobile makes "one enabled login per number per owner" a database guarantee. It is scoped
-- by owner on purpose: a cross-owner constraint would let one owner block another's resident and
-- would turn the error into a cross-tenant enumeration oracle. Two residents of *different* owners
-- sharing a phone is legitimate and is resolved by a chooser after the code is verified.
CREATE TABLE resident_logins (
    resident_id           BIGINT      NOT NULL PRIMARY KEY,
    owner_id              BIGINT      NOT NULL,
    mobile_normalized     VARCHAR(20) NOT NULL,
    access_enabled        BOOLEAN     NOT NULL DEFAULT TRUE,
    -- Set to checkout date + owner_settings.portal_grace_days by the checkout listener.
    access_expires_on     DATE,
    enabled_by            BIGINT,
    enabled_at            DATETIME(6) NOT NULL,
    disabled_by           BIGINT,
    disabled_at           DATETIME(6),
    last_login_at         DATETIME(6),
    failed_attempts       INT         NOT NULL DEFAULT 0,
    locked_until          DATETIME(6),
    created_at            DATETIME(6) NOT NULL,
    updated_at            DATETIME(6) NOT NULL,
    enabled_mobile        VARCHAR(45) GENERATED ALWAYS AS
        (CASE WHEN access_enabled THEN CONCAT(owner_id, ':', mobile_normalized) END) STORED,
    CONSTRAINT uk_rlogin_enabled_mobile UNIQUE (enabled_mobile),
    CONSTRAINT fk_rlogin_resident FOREIGN KEY (resident_id) REFERENCES residents (id),
    CONSTRAINT fk_rlogin_owner FOREIGN KEY (owner_id) REFERENCES owners (id),
    CONSTRAINT fk_rlogin_enabled_by FOREIGN KEY (enabled_by) REFERENCES users (id),
    CONSTRAINT fk_rlogin_disabled_by FOREIGN KEY (disabled_by) REFERENCES users (id)
) ENGINE = InnoDB;
CREATE INDEX idx_rlogin_mobile ON resident_logins (mobile_normalized);

-- One row per sign-in challenge.
--
-- code_hash is HMAC-SHA256(pepper, challenge_id + ':' + code), NOT a bare digest: a 6-digit code
-- has a 10^6 keyspace, so a plain SHA-256 of it is reversible from a database dump in milliseconds.
-- Binding the HMAC to challenge_id also stops a code harvested for one challenge being replayed
-- into another.
--
-- resident_id IS NULL marks a decoy row, written when the mobile belongs to nobody. Decoys exist so
-- that an unknown number is indistinguishable from a known one: same response shape, same stored
-- state, same failure on verify.
CREATE TABLE resident_otp_codes (
    id                BIGINT AUTO_INCREMENT PRIMARY KEY,
    challenge_id      VARCHAR(36)  NOT NULL,
    resident_id       BIGINT,
    mobile_normalized VARCHAR(20)  NOT NULL,
    code_hash         VARCHAR(64)  NOT NULL,
    purpose           VARCHAR(20)  NOT NULL DEFAULT 'LOGIN',
    attempts          INT          NOT NULL DEFAULT 0,
    expires_at        DATETIME(6)  NOT NULL,
    consumed_at       DATETIME(6),
    -- Set when the correct code was supplied. selection_hash holds the SHA-256 of the single-use token
    -- issued only at that moment, used when one number matches residents of several owner accounts. The
    -- challenge id cannot serve that purpose: whoever asked for the code already knows it.
    verified_at       DATETIME(6),
    selection_hash    VARCHAR(64),
    created_ip        VARCHAR(45),
    created_at        DATETIME(6)  NOT NULL,
    CONSTRAINT uk_rotp_challenge UNIQUE (challenge_id),
    CONSTRAINT fk_rotp_resident FOREIGN KEY (resident_id) REFERENCES residents (id)
) ENGINE = InnoDB;
CREATE INDEX idx_rotp_mobile_created ON resident_otp_codes (mobile_normalized, created_at);

-- Resident sessions live in their own table rather than widening `refresh_tokens` to a polymorphic
-- subject. That would have meant dropping fk_refresh_tokens_user and rewriting the staff
-- password-change-revokes-all-sessions path -- the auth code least worth regressing -- to save
-- around thirty lines. The rotation algorithm itself is shared in Java (RefreshTokenRotation).
CREATE TABLE resident_refresh_tokens (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    resident_id BIGINT      NOT NULL,
    token_hash  VARCHAR(64) NOT NULL,
    expires_at  DATETIME(6) NOT NULL,
    revoked_at  DATETIME(6),
    created_at  DATETIME(6) NOT NULL,
    CONSTRAINT uk_rrt_hash UNIQUE (token_hash),
    CONSTRAINT fk_rrt_resident FOREIGN KEY (resident_id) REFERENCES residents (id)
) ENGINE = InnoDB;
CREATE INDEX idx_rrt_resident ON resident_refresh_tokens (resident_id, revoked_at);

-- ---------------------------------------------------------------------
-- Leaving (vacate) requests
-- ---------------------------------------------------------------------

CREATE TABLE vacate_requests (
    id                      BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id                BIGINT       NOT NULL,
    hostel_id               BIGINT       NOT NULL,
    resident_id             BIGINT       NOT NULL,
    admission_id            BIGINT       NOT NULL,
    requested_checkout_date DATE         NOT NULL,
    reason                  VARCHAR(1000),
    -- PENDING, APPROVED, REJECTED, WITHDRAWN, COMPLETED (the resident actually checked out)
    status                  VARCHAR(20)  NOT NULL DEFAULT 'PENDING',
    notice_days_given       INT          NOT NULL,
    short_notice            BOOLEAN      NOT NULL DEFAULT FALSE,
    approved_checkout_date  DATE,
    reviewed_by             BIGINT,
    reviewed_at             DATETIME(6),
    review_notes            VARCHAR(1000),
    created_at              DATETIME(6)  NOT NULL,
    updated_at              DATETIME(6)  NOT NULL,
    -- Database-level guarantee of at most one open request per admission, the same generated-column
    -- trick bed_allocations uses for uk_alloc_active_bed.
    pending_admission_id    BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN admission_id END) STORED,
    CONSTRAINT uk_vacate_pending UNIQUE (pending_admission_id),
    CONSTRAINT fk_vacate_owner FOREIGN KEY (owner_id) REFERENCES owners (id),
    CONSTRAINT fk_vacate_hostel FOREIGN KEY (hostel_id) REFERENCES hostels (id),
    CONSTRAINT fk_vacate_resident FOREIGN KEY (resident_id) REFERENCES residents (id),
    CONSTRAINT fk_vacate_admission FOREIGN KEY (admission_id) REFERENCES admissions (id),
    CONSTRAINT fk_vacate_reviewer FOREIGN KEY (reviewed_by) REFERENCES users (id)
) ENGINE = InnoDB;
CREATE INDEX idx_vacate_hostel_status ON vacate_requests (hostel_id, status);
CREATE INDEX idx_vacate_resident ON vacate_requests (resident_id, created_at);

-- ---------------------------------------------------------------------
-- Resident-raised complaints
-- ---------------------------------------------------------------------

-- reported_by is already nullable; it keeps meaning "a staff user raised this". Exactly one of the
-- two reporter columns is ever set.
ALTER TABLE maintenance_requests
    ADD COLUMN reported_by_resident_id BIGINT NULL AFTER reported_by,
    ADD CONSTRAINT fk_maint_reported_resident
        FOREIGN KEY (reported_by_resident_id) REFERENCES residents (id),
    ADD CONSTRAINT ck_maint_reporter
        CHECK (reported_by IS NULL OR reported_by_resident_id IS NULL);
CREATE INDEX idx_maint_reported_resident ON maintenance_requests (reported_by_resident_id, status);

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------

-- A resident-initiated checkout has no staff user behind it; payment_attempts.resident_id already
-- records who paid.
ALTER TABLE payment_attempts MODIFY initiated_by BIGINT NULL;

-- ---------------------------------------------------------------------
-- Settings, permission and plan feature
-- ---------------------------------------------------------------------

-- notice_period_days is guidance for leaving requests, alongside the existing vacancy_warning_days:
-- short notice is flagged to the approver, never refused. portal_grace_days is how long a
-- checked-out resident keeps read-only access to their invoices and receipts.
ALTER TABLE owner_settings
    ADD COLUMN notice_period_days INT NOT NULL DEFAULT 30,
    ADD COLUMN portal_grace_days  INT NOT NULL DEFAULT 90;

INSERT INTO permissions (code, name, category) VALUES
 ('RESIDENT_PORTAL_MANAGE', 'Grant residents app access', 'Residents');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p ON p.code = 'RESIDENT_PORTAL_MANAGE'
 WHERE r.code = 'MANAGER';

-- Enabled on every existing plan so no current owner loses a feature.
INSERT INTO plan_entitlements (plan_id, feature_code, enabled)
SELECT id, 'RESIDENT_PORTAL', TRUE FROM subscription_plans;
