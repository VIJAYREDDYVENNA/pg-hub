package com.hostelmanagement.document;

import com.hostelmanagement.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/**
 * One paper actually asked of one resident.
 *
 * <p>{@code requirementId} set means the row was materialised from the owner's checklist; null means a
 * manager asked for this one thing once. There is deliberately no verification state: the resident's
 * upload moves the row straight to {@link #SUBMITTED} and that is the end of it.
 *
 * <p>The table also carries two invariants that are not mapped here, because they are database-level
 * guarantees rather than fields: {@code uk_docreq_requirement} on
 * {@code (resident_id, requirement_id)} makes checklist materialisation idempotent, and a generated
 * column {@code open_adhoc_key} behind {@code uk_docreq_open_adhoc} allows at most one *open* ad-hoc
 * ask of the same type and label per resident. The same trick as {@code uk_vacate_pending}.
 */
@Getter
@Setter
@Entity
@Table(name = "document_requests")
public class DocumentRequest extends BaseEntity {

    public static final String REQUESTED = "REQUESTED";
    public static final String SUBMITTED = "SUBMITTED";
    public static final String CANCELLED = "CANCELLED";

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Column(name = "hostel_id", nullable = false)
    private Long hostelId;

    @Column(name = "resident_id", nullable = false)
    private Long residentId;

    /** Null for an ad-hoc ask; otherwise the checklist line this came from. */
    @Column(name = "requirement_id")
    private Long requirementId;

    @Column(name = "doc_type", nullable = false, length = 40)
    private String docType;

    @Column(nullable = false, length = 100)
    private String label;

    @Column(length = 500)
    private String note;

    @Column(nullable = false, length = 20)
    private String status = REQUESTED;

    /** The resident's upload; replaced in place when they send a better copy. */
    @Column(name = "file_id")
    private Long fileId;

    @Column(name = "submitted_at")
    private Instant submittedAt;

    /** Null for checklist rows: nobody pressed a button, the checklist did it. */
    @Column(name = "requested_by")
    private Long requestedBy;

    @Column(name = "cancelled_by")
    private Long cancelledBy;

    /** Still waiting on the resident. */
    public boolean isOpen() {
        return REQUESTED.equals(status);
    }
}
