-- Resident documents: the owner or manager asks for a paper, the resident uploads it in the portal.
--
-- There is deliberately no verification state. A resident's upload IS the completion of the request
-- (REQUESTED -> SUBMITTED), so there is no reviewer stamp and no rejection reason to store. Staff who
-- are unhappy with what arrived raise a fresh ad-hoc request; the resident may also re-upload against
-- a SUBMITTED row, which replaces file_id and leaves the status alone.
--
-- Uploaded files are ordinary file_attachments rows with entity_type = 'RESIDENT' and
-- category = doc_type, so they appear in the existing staff Documents tab and inherit RESIDENT_VIEW
-- through FileStorageService.requireViewPermission with no change there. A resident, however, can only
-- ever reach a file through one of their own request rows -- never the whole entity_type='RESIDENT'
-- bag, which also holds staff-authored papers.

-- ---------------------------------------------------------------------
-- The reusable checklist
-- ---------------------------------------------------------------------

-- hostel_id IS NULL means "every hostel of this owner"; a row with a hostel_id adds a requirement for
-- that hostel only. This is the same shape -- and the same read idiom -- as `announcements`, which
-- residents already read as `owner_id = :ownerId AND (hostel_id IS NULL OR hostel_id = :hostelId)`.
-- A strictly per-hostel table would make an owner with six hostels retype the same four rows six
-- times, which is the common case; a strictly per-owner one could not express "this hostel also needs
-- police verification". owner_settings is the wrong home: it is one row of scalars per owner, and a
-- checklist is a list.
--
-- Requirements are retired by clearing `active`, never deleted: document_requests.requirement_id
-- points at them and the audit trail has to stay resolvable.
CREATE TABLE document_requirements (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id      BIGINT       NOT NULL,
    hostel_id     BIGINT       NULL,
    -- Mirrors file_attachments.category so the uploaded file lands in the right bucket.
    doc_type      VARCHAR(40)  NOT NULL,
    -- What the resident actually reads: "Aadhaar card (front and back)". doc_type alone is too coarse.
    label         VARCHAR(100) NOT NULL,
    note          VARCHAR(500),
    active        BOOLEAN      NOT NULL DEFAULT TRUE,
    sort_order    INT          NOT NULL DEFAULT 0,
    created_by    BIGINT,
    created_at    DATETIME(6)  NOT NULL,
    updated_at    DATETIME(6)  NOT NULL,
    CONSTRAINT fk_docreqt_owner  FOREIGN KEY (owner_id)   REFERENCES owners (id),
    CONSTRAINT fk_docreqt_hostel FOREIGN KEY (hostel_id)  REFERENCES hostels (id),
    CONSTRAINT fk_docreqt_user   FOREIGN KEY (created_by) REFERENCES users (id)
) ENGINE = InnoDB;
CREATE INDEX idx_docreqt_owner ON document_requirements (owner_id, hostel_id, active);

-- ---------------------------------------------------------------------
-- One row per thing actually asked of one resident
-- ---------------------------------------------------------------------

-- requirement_id NOT NULL => materialised from the checklist (DocumentRequestService.sync)
-- requirement_id NULL     => a one-off ad-hoc ask by staff
CREATE TABLE document_requests (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id        BIGINT       NOT NULL,
    hostel_id       BIGINT       NOT NULL,
    resident_id     BIGINT       NOT NULL,
    requirement_id  BIGINT       NULL,
    doc_type        VARCHAR(40)  NOT NULL,
    label           VARCHAR(100) NOT NULL,
    note            VARCHAR(500),
    -- REQUESTED (waiting on the resident), SUBMITTED (done), CANCELLED (staff withdrew the ask)
    status          VARCHAR(20)  NOT NULL DEFAULT 'REQUESTED',
    -- The resident's upload. NULL until they submit; replaced in place on a re-upload.
    file_id         BIGINT       NULL,
    submitted_at    DATETIME(6),
    -- NULL for checklist rows: nobody pressed a button, the checklist did it.
    requested_by    BIGINT,
    cancelled_by    BIGINT,
    created_at      DATETIME(6)  NOT NULL,
    updated_at      DATETIME(6)  NOT NULL,
    -- One request per resident per checklist item, for the lifetime of the resident. This is what
    -- makes the lazy "materialise the checklist on read" insert idempotent AND stops a requirement
    -- that has already been satisfied from being asked for again. requirement_id is NULL for ad-hoc
    -- rows, and MySQL permits many NULLs in a unique index, so those are left free.
    CONSTRAINT uk_docreq_requirement UNIQUE (resident_id, requirement_id),
    -- At most one OPEN ad-hoc ask of the same kind, the generated-column trick uk_vacate_pending uses.
    -- Keyed on label as well as doc_type on purpose: "Aadhaar copy" and "Employment letter" are both
    -- doc_type = DOCUMENT and both are legitimate at the same time.
    open_adhoc_key  VARCHAR(160) GENERATED ALWAYS AS
        (CASE WHEN status = 'REQUESTED' AND requirement_id IS NULL
              THEN CONCAT(resident_id, ':', doc_type, ':', label) END) STORED,
    CONSTRAINT uk_docreq_open_adhoc UNIQUE (open_adhoc_key),
    CONSTRAINT fk_docreq_owner    FOREIGN KEY (owner_id)       REFERENCES owners (id),
    CONSTRAINT fk_docreq_hostel   FOREIGN KEY (hostel_id)      REFERENCES hostels (id),
    CONSTRAINT fk_docreq_resident FOREIGN KEY (resident_id)    REFERENCES residents (id),
    CONSTRAINT fk_docreq_reqt     FOREIGN KEY (requirement_id) REFERENCES document_requirements (id),
    CONSTRAINT fk_docreq_file     FOREIGN KEY (file_id)        REFERENCES file_attachments (id),
    CONSTRAINT fk_docreq_by       FOREIGN KEY (requested_by)   REFERENCES users (id),
    CONSTRAINT fk_docreq_cancel   FOREIGN KEY (cancelled_by)   REFERENCES users (id)
) ENGINE = InnoDB;
CREATE INDEX idx_docreq_resident      ON document_requests (resident_id, status);
CREATE INDEX idx_docreq_hostel_status ON document_requests (hostel_id, status);
