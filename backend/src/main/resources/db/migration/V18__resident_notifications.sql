-- The resident's in-app inbox. dedupe_key makes each event appear at most once.
CREATE TABLE resident_notifications (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id     BIGINT        NOT NULL,
    resident_id  BIGINT        NOT NULL,
    type         VARCHAR(40)   NOT NULL,
    title        VARCHAR(200)  NOT NULL,
    body         VARCHAR(2000) NOT NULL,
    link         VARCHAR(255),
    dedupe_key   VARCHAR(120)  NOT NULL,
    read_at      DATETIME(6),
    created_at   DATETIME(6)   NOT NULL,
    CONSTRAINT uk_resnotif_dedupe UNIQUE (dedupe_key),
    CONSTRAINT fk_resnotif_resident FOREIGN KEY (resident_id) REFERENCES residents (id) ON DELETE CASCADE
) ENGINE = InnoDB;
CREATE INDEX idx_resnotif_resident ON resident_notifications (resident_id, created_at);
CREATE INDEX idx_resnotif_created ON resident_notifications (created_at);
