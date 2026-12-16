package com.hostelmanagement.document;

import com.hostelmanagement.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/**
 * One line of an owner's reusable "documents every resident must give us" checklist.
 *
 * <p>{@code hostelId} is null for a requirement that applies to every hostel of the owner, which is
 * the same convention {@code announcements} uses. Requirements are retired by clearing {@code active}
 * rather than deleted, because {@link DocumentRequest#getRequirementId()} points back at them.
 */
@Getter
@Setter
@Entity
@Table(name = "document_requirements")
public class DocumentRequirement extends BaseEntity {

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    /** Null means "every hostel of this owner". */
    @Column(name = "hostel_id")
    private Long hostelId;

    /** Mirrors {@code file_attachments.category}, so an upload lands in the right bucket. */
    @Column(name = "doc_type", nullable = false, length = 40)
    private String docType;

    /** What the resident reads, e.g. "Aadhaar card (front and back)". */
    @Column(nullable = false, length = 100)
    private String label;

    @Column(length = 500)
    private String note;

    @Column(nullable = false)
    private boolean active = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    @Column(name = "created_by")
    private Long createdBy;
}
