-- Hostels gain a map pin and a small photo gallery.
--
-- latitude/longitude are nullable: every hostel that already exists was created without a pin, and an
-- owner who does not care about the map should never be forced to drop one. DECIMAL(10,7) holds the full
-- range of both (-90..90 and -180..180) at ~1cm precision, which is far finer than a dragged map marker.
ALTER TABLE hostels
    ADD COLUMN latitude  DECIMAL(10, 7) NULL AFTER pin_code,
    ADD COLUMN longitude DECIMAL(10, 7) NULL AFTER latitude;

-- Up to three photos per hostel. The bytes still live in file_attachments like every other upload; this
-- table only records which of them belong to a hostel and in what order. hostels.image_file_id is kept and
-- always points at the first photo, so every existing query, card and report that reads it keeps working.
CREATE TABLE hostel_images (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    hostel_id  BIGINT      NOT NULL,
    file_id    BIGINT      NOT NULL,
    sort_order INT         NOT NULL DEFAULT 0,
    created_at DATETIME(6) NOT NULL,
    updated_at DATETIME(6) NOT NULL,
    CONSTRAINT uk_hostel_images_file UNIQUE (file_id),
    CONSTRAINT fk_hostel_images_hostel FOREIGN KEY (hostel_id) REFERENCES hostels (id),
    CONSTRAINT fk_hostel_images_file FOREIGN KEY (file_id) REFERENCES file_attachments (id)
) ENGINE = InnoDB;
CREATE INDEX idx_hostel_images_hostel ON hostel_images (hostel_id, sort_order);

-- Carry the single photo each hostel may already have into the gallery as its first image.
INSERT INTO hostel_images (hostel_id, file_id, sort_order, created_at, updated_at)
SELECT h.id, h.image_file_id, 0, NOW(6), NOW(6)
FROM hostels h
WHERE h.image_file_id IS NOT NULL;
