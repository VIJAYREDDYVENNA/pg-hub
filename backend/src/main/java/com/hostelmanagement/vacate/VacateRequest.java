package com.hostelmanagement.vacate;

import com.hostelmanagement.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A resident's notice that they intend to leave.
 *
 * <p>Approving one writes {@code expected_checkout_date} and {@code checkout_confirmed} onto the admission,
 * which is the only input the vacancy forecast reads — so an approved notice shows up as an upcoming
 * vacancy without any new forecasting code. The actual checkout still runs through the existing
 * {@code AdmissionService.checkout}, which is what frees the bed and settles the deposit.
 *
 * <p>The database carries a generated {@code pending_admission_id} column with a unique index, so one
 * admission can never have two open requests. It is not mapped here.
 */
@Getter
@Setter
@Entity
@Table(name = "vacate_requests")
public class VacateRequest extends BaseEntity {

    public static final String PENDING = "PENDING";
    public static final String APPROVED = "APPROVED";
    public static final String REJECTED = "REJECTED";
    public static final String WITHDRAWN = "WITHDRAWN";
    /** The resident has actually checked out; the request is history. */
    public static final String COMPLETED = "COMPLETED";

    @Column(name = "owner_id", nullable = false)
    private Long ownerId;

    @Column(name = "hostel_id", nullable = false)
    private Long hostelId;

    @Column(name = "resident_id", nullable = false)
    private Long residentId;

    @Column(name = "admission_id", nullable = false)
    private Long admissionId;

    @Column(name = "requested_checkout_date", nullable = false)
    private LocalDate requestedCheckoutDate;

    @Column(name = "reason", length = 1000)
    private String reason;

    @Column(name = "status", nullable = false, length = 20)
    private String status = PENDING;

    /** Days between the request and the date asked for, recorded as it was at submission. */
    @Column(name = "notice_days_given", nullable = false)
    private int noticeDaysGiven;

    /** Shorter than the owner's notice period. Shown to the approver; never a reason to refuse. */
    @Column(name = "short_notice", nullable = false)
    private boolean shortNotice;

    @Column(name = "approved_checkout_date")
    private LocalDate approvedCheckoutDate;

    @Column(name = "reviewed_by")
    private Long reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "review_notes", length = 1000)
    private String reviewNotes;

    public boolean isOpen() {
        return PENDING.equals(status);
    }
}
