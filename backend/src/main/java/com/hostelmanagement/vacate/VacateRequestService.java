package com.hostelmanagement.vacate;

import com.hostelmanagement.admission.Admission;
import com.hostelmanagement.admission.AdmissionRepository;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.common.events.DomainEvents;
import com.hostelmanagement.owner.OwnerSettingsService;
import com.hostelmanagement.resident.Resident;
import com.hostelmanagement.resident.ResidentRepository;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import com.hostelmanagement.security.ResidentPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Leaving requests: a resident gives notice, a manager or owner reviews it.
 *
 * <p>Approval is the only thing that touches the admission. It sets {@code expectedCheckoutDate} and
 * {@code checkoutConfirmed}, which is exactly what {@code VacancyForecastService} reads, so an approved
 * notice becomes an upcoming vacancy with no new forecasting code. Rejection deliberately changes nothing
 * on the admission — staff may have set an expected date themselves, and refusing a request must not
 * silently erase it.
 */
@Service
@RequiredArgsConstructor
public class VacateRequestService {

    private final VacateRequestRepository repository;
    private final AdmissionRepository admissions;
    private final ResidentRepository residents;
    private final OwnerSettingsService ownerSettings;
    private final HostelAccessService hostelAccess;
    private final AuditService auditService;
    private final NamedParameterJdbcTemplate jdbc;
    private final AppClock clock;
    private final ApplicationEventPublisher events;

    public record VacateRequestDto(Long id, Long residentId, String residentName, Long hostelId, String hostelName,
                                   String roomNumber, String bedLabel, LocalDate requestedCheckoutDate,
                                   LocalDate approvedCheckoutDate, String reason, String status,
                                   int noticeDaysGiven, boolean shortNotice, int noticePeriodDays,
                                   String reviewerName, String reviewNotes, java.time.Instant reviewedAt,
                                   java.time.Instant createdAt) {
    }

    // ------------------------------------------------------------------ resident side

    /** The resident's own requests, newest first. */
    @Transactional(readOnly = true)
    public List<VacateRequestDto> mine() {
        return list("v.resident_id = :residentId", new MapSqlParameterSource()
                .addValue("residentId", CurrentResident.get().residentId()));
    }

    @Transactional
    public VacateRequestDto submit(LocalDate requestedDate, String reason) {
        ResidentPrincipal me = CurrentResident.requireActive();
        Admission admission = admissions.findById(me.admissionId())
                .filter(a -> "ACTIVE".equals(a.getStatus()))
                .orElseThrow(() -> ApiException.conflict("You do not have an active stay to give notice on."));

        LocalDate today = clock.today();
        if (requestedDate == null || !requestedDate.isAfter(today)) {
            throw ApiException.badRequest("Choose a leaving date in the future.");
        }
        if (!requestedDate.isAfter(admission.getAdmissionDate())) {
            throw ApiException.badRequest("The leaving date must be after the date your stay started.");
        }

        int noticeDays = (int) ChronoUnit.DAYS.between(today, requestedDate);
        int required = ownerSettings.forOwner(me.ownerId()).getNoticePeriodDays();

        VacateRequest v = new VacateRequest();
        v.setOwnerId(me.ownerId());
        v.setHostelId(admission.getHostelId());
        v.setResidentId(me.residentId());
        v.setAdmissionId(admission.getId());
        v.setRequestedCheckoutDate(requestedDate);
        v.setReason(reason);
        v.setNoticeDaysGiven(noticeDays);
        // Short notice is information for the reviewer, not grounds to refuse the request.
        v.setShortNotice(noticeDays < required);
        try {
            repository.save(v);
            repository.flush();
        } catch (DataIntegrityViolationException e) {
            // uk_vacate_pending: one open request per admission.
            throw ApiException.conflict("You already have a leaving request waiting for a decision.");
        }
        auditService.log(me.ownerId(), null, "VACATE_REQUESTED", "VACATE_REQUEST", v.getId(),
                "resident=" + me.residentId() + ", date=" + requestedDate + ", noticeDays=" + noticeDays);
        return one(v.getId());
    }

    @Transactional
    public VacateRequestDto withdraw(Long id) {
        ResidentPrincipal me = CurrentResident.requireActive();
        VacateRequest v = repository.findById(id)
                .filter(x -> x.getResidentId().equals(me.residentId()))
                .orElseThrow(() -> ApiException.notFound("Leaving request"));
        if (!v.isOpen()) {
            throw ApiException.conflict("This request has already been decided and cannot be withdrawn.");
        }
        v.setStatus(VacateRequest.WITHDRAWN);
        repository.save(v);
        auditService.log(me.ownerId(), null, "VACATE_WITHDRAWN", "VACATE_REQUEST", v.getId(),
                "resident=" + me.residentId());
        return one(v.getId());
    }

    // ------------------------------------------------------------------ staff side

    /** Requests across the hostels the signed-in staff member can see. */
    @Transactional(readOnly = true)
    public List<VacateRequestDto> forStaff(Long hostelId, String status) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("hostelIds", hostelAccess.scope(hostelId));
        String where = "v.hostel_id IN (:hostelIds)";
        if (status != null && !status.isBlank()) {
            where += " AND v.status = :status";
            params.addValue("status", status);
        }
        return list(where, params);
    }

    @Transactional
    public VacateRequestDto approve(Long id, LocalDate checkoutDate, String notes) {
        VacateRequest v = openForStaff(id);
        LocalDate agreed = checkoutDate == null ? v.getRequestedCheckoutDate() : checkoutDate;

        // Lock the admission before reading its status: a concurrent checkout must not be overwritten.
        Admission admission = admissions.lockById(v.getAdmissionId())
                .orElseThrow(() -> ApiException.notFound("Admission"));
        if (!"ACTIVE".equals(admission.getStatus())) {
            v.setStatus(VacateRequest.COMPLETED);
            repository.save(v);
            throw ApiException.conflict("This resident has already checked out, so the request was closed.");
        }
        if (!agreed.isAfter(admission.getAdmissionDate())) {
            throw ApiException.badRequest("The leaving date must be after the date the stay started.");
        }

        admission.setExpectedCheckoutDate(agreed);
        // Confirmed, so the vacancy forecast counts it as a certain checkout rather than an estimate.
        admission.setCheckoutConfirmed(true);
        admissions.save(admission);

        v.setStatus(VacateRequest.APPROVED);
        v.setApprovedCheckoutDate(agreed);
        stamp(v, notes);
        auditService.log("VACATE_APPROVED", "VACATE_REQUEST", v.getId(),
                "resident=" + v.getResidentId() + ", checkout=" + agreed);
        events.publishEvent(new DomainEvents.VacateApproved(v.getOwnerId(), v.getResidentId(), v.getId(), agreed));
        return one(v.getId());
    }

    @Transactional
    public VacateRequestDto reject(Long id, String notes) {
        VacateRequest v = openForStaff(id);
        v.setStatus(VacateRequest.REJECTED);
        stamp(v, notes);
        // The admission is deliberately untouched: staff may have set an expected date independently.
        auditService.log("VACATE_REJECTED", "VACATE_REQUEST", v.getId(), "resident=" + v.getResidentId());
        return one(v.getId());
    }

    /** Closes any open request once the resident has actually left. Called from the checkout flow. */
    @Transactional
    public void closeOnCheckout(Long admissionId) {
        for (VacateRequest v : repository.findOpenForAdmission(admissionId)) {
            v.setStatus(VacateRequest.COMPLETED);
            repository.save(v);
        }
    }

    public long pendingCount(Long hostelId) {
        Long n = jdbc.queryForObject("""
                SELECT COUNT(*) FROM vacate_requests v
                 WHERE v.status = 'PENDING' AND v.hostel_id IN (:hostelIds)""",
                new MapSqlParameterSource("hostelIds", hostelAccess.scope(hostelId)), Long.class);
        return n == null ? 0 : n;
    }

    // ------------------------------------------------------------------ helpers

    private VacateRequest openForStaff(Long id) {
        CurrentUser.require(com.hostelmanagement.security.Permissions.RESIDENT_MANAGE);
        VacateRequest v = repository.findById(id).orElseThrow(() -> ApiException.notFound("Leaving request"));
        hostelAccess.checkEntity(v.getHostelId(), "Leaving request");
        if (!v.isOpen()) {
            throw ApiException.conflict("This request has already been decided.");
        }
        return v;
    }

    private void stamp(VacateRequest v, String notes) {
        v.setReviewedBy(CurrentUser.get().userId());
        v.setReviewedAt(clock.now());
        v.setReviewNotes(notes);
        repository.save(v);
    }

    private VacateRequestDto one(Long id) {
        List<VacateRequestDto> rows = list("v.id = :id", new MapSqlParameterSource("id", id));
        if (rows.isEmpty()) {
            throw ApiException.notFound("Leaving request");
        }
        return rows.get(0);
    }

    /**
     * One query for every listing. The bed is resolved through the admission's open allocation so the
     * reviewer can see which bed is being freed.
     */
    private List<VacateRequestDto> list(String where, MapSqlParameterSource params) {
        String sql = """
                SELECT v.id, v.resident_id, r.full_name AS resident_name, v.hostel_id, h.name AS hostel_name,
                       rm.room_number, b.bed_label, v.requested_checkout_date, v.approved_checkout_date,
                       v.reason, v.status, v.notice_days_given, v.short_notice, s.notice_period_days,
                       u.full_name AS reviewer_name, v.review_notes, v.reviewed_at, v.created_at
                  FROM vacate_requests v
                  JOIN residents r ON r.id = v.resident_id
                  JOIN hostels   h ON h.id = v.hostel_id
                  LEFT JOIN owner_settings s ON s.owner_id = v.owner_id
                  LEFT JOIN users u ON u.id = v.reviewed_by
                  LEFT JOIN bed_allocations al ON al.admission_id = v.admission_id AND al.end_date IS NULL
                  LEFT JOIN beds b ON b.id = al.bed_id
                  LEFT JOIN rooms rm ON rm.id = b.room_id
                 WHERE %s
                 ORDER BY v.status = 'PENDING' DESC, v.requested_checkout_date, v.id DESC
                """.formatted(where);
        return jdbc.query(sql, params, (rs, n) -> new VacateRequestDto(
                rs.getLong("id"), rs.getLong("resident_id"), rs.getString("resident_name"),
                rs.getLong("hostel_id"), rs.getString("hostel_name"), rs.getString("room_number"),
                rs.getString("bed_label"),
                rs.getObject("requested_checkout_date", LocalDate.class),
                rs.getObject("approved_checkout_date", LocalDate.class),
                rs.getString("reason"), rs.getString("status"), rs.getInt("notice_days_given"),
                rs.getBoolean("short_notice"), rs.getInt("notice_period_days"),
                rs.getString("reviewer_name"), rs.getString("review_notes"),
                rs.getTimestamp("reviewed_at") == null ? null : rs.getTimestamp("reviewed_at").toInstant(),
                rs.getTimestamp("created_at").toInstant()));
    }

    /** Resident name for notifications, without exposing the repository to callers. */
    Resident resident(Long residentId) {
        return residents.findById(residentId).orElseThrow(() -> ApiException.notFound("Resident"));
    }
}
