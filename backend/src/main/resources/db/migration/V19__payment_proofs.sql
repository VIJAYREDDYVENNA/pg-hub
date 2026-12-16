-- A resident paid outside the gateway and sent a screenshot. Nothing counts as paid until staff approve it.
CREATE TABLE payment_proofs (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id      BIGINT        NOT NULL,
    hostel_id     BIGINT        NOT NULL,
    resident_id   BIGINT        NOT NULL,
    invoice_id    BIGINT        NOT NULL,
    amount        DECIMAL(12,2) NOT NULL,
    method        VARCHAR(20)   NOT NULL, -- UPI, BANK_TRANSFER
    reference     VARCHAR(100),
    file_id       BIGINT        NOT NULL,
    status        VARCHAR(20)   NOT NULL DEFAULT 'PENDING', -- PENDING, APPROVED, REJECTED
    review_note   VARCHAR(500),
    reviewed_by   BIGINT,
    reviewed_at   DATETIME(6),
    payment_id    BIGINT,
    created_at    DATETIME(6)   NOT NULL,
    -- At most one screenshot waiting per bill
    pending_key   BIGINT GENERATED ALWAYS AS (CASE WHEN status = 'PENDING' THEN invoice_id END) STORED,
    CONSTRAINT uk_proof_pending UNIQUE (pending_key),
    CONSTRAINT fk_proof_resident FOREIGN KEY (resident_id) REFERENCES residents (id),
    CONSTRAINT fk_proof_invoice  FOREIGN KEY (invoice_id)  REFERENCES invoices (id),
    CONSTRAINT fk_proof_file     FOREIGN KEY (file_id)     REFERENCES file_attachments (id)
) ENGINE = InnoDB;
CREATE INDEX idx_proof_hostel_status ON payment_proofs (hostel_id, status);
CREATE INDEX idx_proof_resident ON payment_proofs (resident_id, created_at);
