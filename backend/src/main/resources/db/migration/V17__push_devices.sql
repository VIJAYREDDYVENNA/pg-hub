-- Phones a resident has allowed to receive push notifications. A token belongs to one resident at a time.
CREATE TABLE push_devices (
    id           BIGINT AUTO_INCREMENT PRIMARY KEY,
    resident_id  BIGINT       NOT NULL,
    token        VARCHAR(255) NOT NULL,
    platform     VARCHAR(10)  NOT NULL, -- ANDROID, IOS
    created_at   DATETIME(6)  NOT NULL,
    updated_at   DATETIME(6)  NOT NULL,
    CONSTRAINT uk_push_token UNIQUE (token),
    CONSTRAINT fk_push_resident FOREIGN KEY (resident_id) REFERENCES residents (id) ON DELETE CASCADE
) ENGINE = InnoDB;
CREATE INDEX idx_push_resident ON push_devices (resident_id);
