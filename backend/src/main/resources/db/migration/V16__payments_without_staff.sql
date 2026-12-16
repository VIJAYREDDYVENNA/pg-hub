-- A payment a resident makes through the gateway has no staff user. source says who started it.
ALTER TABLE payments MODIFY recorded_by BIGINT NULL;
ALTER TABLE payments ADD COLUMN source VARCHAR(20) NOT NULL DEFAULT 'STAFF'; -- STAFF, RESIDENT, PAYMENT_LINK

UPDATE payments p JOIN payment_attempts a ON a.payment_id = p.id
    SET p.source = 'PAYMENT_LINK' WHERE a.initiated_via = 'LINK';
