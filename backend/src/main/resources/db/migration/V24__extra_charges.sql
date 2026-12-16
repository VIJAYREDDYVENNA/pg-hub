-- An extra amount the owner adds to every tenant of the chosen hostels, once or every month.
CREATE TABLE extra_charges (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id    BIGINT         NOT NULL,
    title       VARCHAR(100)   NOT NULL,
    amount      DECIMAL(12, 2) NOT NULL,
    frequency   VARCHAR(10)    NOT NULL,
    start_month DATE           NOT NULL,
    end_month   DATE           NULL,
    status      VARCHAR(10)    NOT NULL,
    created_by  BIGINT         NULL,
    created_at  TIMESTAMP(6)   NOT NULL,
    removed_at  TIMESTAMP(6)   NULL,
    KEY ix_extra_charges_owner (owner_id, status)
);

CREATE TABLE extra_charge_hostels (
    charge_id BIGINT NOT NULL,
    hostel_id BIGINT NOT NULL,
    PRIMARY KEY (charge_id, hostel_id)
);

ALTER TABLE invoice_items
    ADD COLUMN extra_charge_id BIGINT NULL,
    ADD COLUMN charge_month DATE NULL,
    ADD KEY ix_invoice_items_extra (extra_charge_id);
