package com.hostelmanagement.resident.portal;

import java.util.HashMap;
import java.util.ArrayList;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.document.DocumentRequestService;
import com.hostelmanagement.maintenance.MaintenanceRepository;
import com.hostelmanagement.maintenance.MaintenanceRequest;
import com.hostelmanagement.resident.Resident;
import com.hostelmanagement.resident.ResidentRepository;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.security.ResidentPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Everything the resident portal reads and writes.
 *
 * <p>Every query is scoped by the principal's own resident id. These endpoints never take a resident id
 * from the caller, so there is nothing to tamper with. They also never touch {@code HostelAccessService}
 * or any staff service that calls {@code CurrentUser} — those would throw for a resident principal, which
 * is the safety net, not the design.
 */
@Service
@RequiredArgsConstructor
public class ResidentPortalService {

    private final NamedParameterJdbcTemplate jdbc;
    private final MaintenanceRepository maintenance;
    private final ResidentRepository residents;
    private final FileStorageService files;
    private final DocumentRequestService documents;
    private final AuditService auditService;

    /** The values the staff resident form offers; a resident may not invent a new one. */
    private static final Set<String> GENDERS = Set.of("MALE", "FEMALE", "OTHER");

    public record StayDto(Long residentId, String fullName, String mobile, String photoUrl, String hostelName,
                          String buildingName, String floorName, String roomNumber, String bedLabel,
                          LocalDate admissionDate, LocalDate expectedCheckoutDate, BigDecimal monthlyRent,
                          String status, boolean readOnly) {
    }

    public record DashboardDto(StayDto stay, BigDecimal outstandingBalance, LocalDate nextDueDate,
                               int openInvoiceCount, int openComplaints, List<AnnouncementDto> announcements,
                               Map<String, Object> vacateRequest, long pendingDocumentCount) {
    }

    public record AnnouncementDto(Long id, String title, String body, Instant createdAt) {
    }

    /**
     * The resident's own record as they see it on "My stay".
     *
     * <p>The first block is editable by the resident; the second is read-only and kept by the hostel.
     * {@code fullName} and {@code mobile} in particular are shown but never writable: the mobile is the
     * portal login key, and the name is what the uploaded documents are checked against.
     */
    public record ProfileDto(String email, String alternateMobile, String address, LocalDate dateOfBirth,
                             String gender, String occupation, String emergencyContactName,
                             String emergencyContactPhone, String guardianName, String guardianPhone,
                             String guardianRelation,
                             String fullName, String mobile, String idDocumentType, String idDocumentNumber,
                             String hostelName, String status, String photoUrl, boolean readOnly) {
    }

    public record InvoiceDto(Long id, String invoiceNumber, String invoiceType, LocalDate periodStart,
                             LocalDate periodEnd, LocalDate issueDate, LocalDate dueDate, BigDecimal totalAmount,
                             BigDecimal amountPaid, BigDecimal balance, String status, List<LineDto> items) {
    }

    public record LineDto(String itemType, String description, BigDecimal amount) {
    }

    public record PaymentDto(Long id, String receiptNumber, BigDecimal amount, LocalDate paymentDate,
                             String method, String status) {
    }

    /** Deliberately without estimated/actual cost or the assigned staff member: internal to the hostel. */
    public record ComplaintDto(Long id, String title, String description, String category, String priority,
                               String status, String roomNumber, String bedLabel, String resolutionNotes,
                               Instant resolvedAt, Instant createdAt) {
    }

    // ------------------------------------------------------------------ stay and dashboard

    @Transactional(readOnly = true)
    public StayDto stay() {
        ResidentPrincipal me = CurrentResident.get();
        List<StayDto> rows = jdbc.query("""
                SELECT r.id, r.full_name, r.mobile, r.photo_file_id, r.status,
                       h.name AS hostel_name, bl.name AS building_name, f.name AS floor_name,
                       rm.room_number, b.bed_label,
                       a.admission_date, a.expected_checkout_date, a.monthly_rent
                  FROM residents r
                  JOIN hostels h ON h.id = r.hostel_id
                  LEFT JOIN admissions a ON a.resident_id = r.id AND a.status = 'ACTIVE'
                  LEFT JOIN bed_allocations al ON al.admission_id = a.id AND al.end_date IS NULL
                  LEFT JOIN beds b ON b.id = al.bed_id
                  LEFT JOIN rooms rm ON rm.id = b.room_id
                  LEFT JOIN floors f ON f.id = rm.floor_id
                  LEFT JOIN buildings bl ON bl.id = f.building_id
                 WHERE r.id = :residentId
                """, new MapSqlParameterSource("residentId", me.residentId()), (rs, n) -> new StayDto(
                rs.getLong("id"), rs.getString("full_name"), rs.getString("mobile"),
                rs.getObject("photo_file_id") == null ? null : "/api/resident/photo",
                rs.getString("hostel_name"), rs.getString("building_name"), rs.getString("floor_name"),
                rs.getString("room_number"), rs.getString("bed_label"),
                rs.getObject("admission_date", LocalDate.class),
                rs.getObject("expected_checkout_date", LocalDate.class),
                rs.getBigDecimal("monthly_rent"), rs.getString("status"), me.readOnly()));
        if (rows.isEmpty()) {
            throw ApiException.notFound("Resident");
        }
        return rows.get(0);
    }

    /**
     * Deliberately not {@code readOnly}: the pending-document count materialises the owner's checklist
     * on first read (see {@code DocumentRequestService.sync}), and a read-only transaction marks the
     * connection read-only, so that insert would fail.
     */
    @Transactional
    public DashboardDto dashboard() {
        ResidentPrincipal me = CurrentResident.get();
        var params = new MapSqlParameterSource("residentId", me.residentId());

        BigDecimal outstanding = jdbc.queryForObject("""
                SELECT COALESCE(SUM(i.total_amount - i.amount_paid), 0) FROM invoices i
                 WHERE i.resident_id = :residentId AND i.status IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
                """, params, BigDecimal.class);
        Integer openInvoices = jdbc.queryForObject("""
                SELECT COUNT(*) FROM invoices i
                 WHERE i.resident_id = :residentId AND i.status IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
                """, params, Integer.class);
        LocalDate nextDue = jdbc.query("""
                SELECT MIN(i.due_date) AS d FROM invoices i
                 WHERE i.resident_id = :residentId AND i.status IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
                """, params, rs -> rs.next() ? rs.getObject("d", LocalDate.class) : null);
        Integer openComplaints = jdbc.queryForObject("""
                SELECT COUNT(*) FROM maintenance_requests m
                 WHERE m.reported_by_resident_id = :residentId AND m.status NOT IN ('RESOLVED', 'CLOSED')
                """, params, Integer.class);

        return new DashboardDto(stay(), outstanding == null ? BigDecimal.ZERO : outstanding, nextDue,
                openInvoices == null ? 0 : openInvoices, openComplaints == null ? 0 : openComplaints,
                announcements(3), null, documents.myPendingCount());
    }

    // ------------------------------------------------------------------ profile

    /** The resident's own record, loaded by their own id from the principal. */
    @Transactional(readOnly = true)
    public ProfileDto profile() {
        ResidentPrincipal me = CurrentResident.get();
        return toProfile(mine(me), me);
    }

    /**
     * The resident corrects their own contact details.
     *
     * <p>Which fields a resident may change is decided by the shape of {@code ProfileRequest}, not by a
     * conditional in here: it simply has no field for {@code fullName}, {@code mobile},
     * {@code idDocumentType}, {@code idDocumentNumber}, {@code hostelId}, {@code status},
     * {@code whatsappOptIn} or {@code notes}, so none of them can be reached. The mobile matters most -
     * it is the portal login key, and changing it is what {@code ResidentPortalAccessService
     * .onMobileChanged} revokes live sessions for, so it stays a staff action.
     */
    @Transactional
    public ProfileDto updateProfile(String email, String alternateMobile, String address, LocalDate dateOfBirth,
                                    String gender, String occupation, String emergencyContactName,
                                    String emergencyContactPhone, String guardianName, String guardianPhone,
                                    String guardianRelation) {
        ResidentPrincipal me = CurrentResident.requireActive();
        Resident r = mine(me);

        r.setEmail(blank(email));
        r.setAlternateMobile(blank(alternateMobile));
        r.setAddress(blank(address));
        r.setDateOfBirth(dateOfBirth);
        String g = blank(gender);
        r.setGender(g == null || GENDERS.contains(g) ? g : r.getGender());
        r.setOccupation(blank(occupation));
        r.setEmergencyContactName(blank(emergencyContactName));
        r.setEmergencyContactPhone(blank(emergencyContactPhone));
        r.setGuardianName(blank(guardianName));
        r.setGuardianPhone(blank(guardianPhone));
        r.setGuardianRelation(blank(guardianRelation));
        residents.save(r);

        auditService.log(me.ownerId(), null, "RESIDENT_PROFILE_SELF_UPDATED", "RESIDENT", me.residentId(),
                "updated by the resident in the portal");
        return toProfile(r, me);
    }

    /** The resident sets their own photo. Images only, so a PDF is refused. */
    @Transactional
    public ProfileDto uploadPhoto(MultipartFile file) {
        ResidentPrincipal me = CurrentResident.requireActive();
        Resident r = mine(me);
        FileAttachment f = files.storeForResident(file, "RESIDENT", me.residentId(), me.hostelId(),
                "PHOTO", true, me.ownerId());
        r.setPhotoFileId(f.getId());
        residents.save(r);
        auditService.log(me.ownerId(), null, "RESIDENT_PHOTO_SELF_UPDATED", "RESIDENT", me.residentId(),
                "photo set by the resident in the portal");
        return toProfile(r, me);
    }

    /**
     * The resident's own photo, for {@code GET /api/resident/photo}.
     *
     * <p>Residents need their own endpoint because {@code SecurityConfig} closes {@code /api/files/{id}}
     * to them. Authorise first, then load - the same order as {@code PublicPayController.qr}.
     */
    @Transactional(readOnly = true)
    public FileAttachment myPhoto() {
        Resident r = mine(CurrentResident.get());
        if (r.getPhotoFileId() == null) {
            throw ApiException.notFound("Photo");
        }
        return files.get(r.getPhotoFileId());
    }

    /**
     * Loads the signed-in resident's own row.
     *
     * <p>Deliberately not {@code ResidentService.getEntity}: that calls {@code CurrentUser.get()} and
     * would throw 401 for a resident principal. The owner check is belt and braces - the id comes from
     * the principal, so it cannot point at anyone else in the first place.
     */
    private Resident mine(ResidentPrincipal me) {
        Resident r = residents.findById(me.residentId())
                .filter(x -> x.getOwnerId().equals(me.ownerId()))
                .orElseThrow(() -> ApiException.notFound("Resident"));
        return r;
    }

    private ProfileDto toProfile(Resident r, ResidentPrincipal me) {
        String hostelName = jdbc.query("SELECT name FROM hostels WHERE id = :id",
                new MapSqlParameterSource("id", r.getHostelId()),
                rs -> rs.next() ? rs.getString("name") : null);
        return new ProfileDto(r.getEmail(), r.getAlternateMobile(), r.getAddress(), r.getDateOfBirth(),
                r.getGender(), r.getOccupation(), r.getEmergencyContactName(), r.getEmergencyContactPhone(),
                r.getGuardianName(), r.getGuardianPhone(), r.getGuardianRelation(),
                r.getFullName(), r.getMobile(), r.getIdDocumentType(), r.getIdDocumentNumber(),
                hostelName, r.getStatus(), r.getPhotoFileId() == null ? null : "/api/resident/photo",
                me.readOnly());
    }

    /** An emptied field clears the column rather than storing "". */
    private static String blank(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    // ------------------------------------------------------------------ announcements

    /** Notices for the resident's owner, either hostel-wide or addressed to every hostel. */
    @Transactional(readOnly = true)
    public List<AnnouncementDto> announcements(int limit) {
        ResidentPrincipal me = CurrentResident.get();
        return jdbc.query("""
                SELECT a.id, a.title, a.body, a.created_at FROM announcements a
                 WHERE a.owner_id = :ownerId AND (a.hostel_id IS NULL OR a.hostel_id = :hostelId)
                 ORDER BY a.created_at DESC
                 LIMIT :limit
                """, new MapSqlParameterSource("ownerId", me.ownerId())
                        .addValue("hostelId", me.hostelId())
                        .addValue("limit", limit),
                (rs, n) -> new AnnouncementDto(rs.getLong("id"), rs.getString("title"), rs.getString("body"),
                        rs.getTimestamp("created_at").toInstant()));
    }

    // ------------------------------------------------------------------ money

    @Transactional(readOnly = true)
    public List<InvoiceDto> invoices() {
        Map<Long, List<LineDto>> lines = new HashMap<>();
        jdbc.query("""
                SELECT it.invoice_id, it.item_type, it.description, it.amount
                  FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
                 WHERE i.resident_id = :residentId ORDER BY it.id
                """, new MapSqlParameterSource("residentId", CurrentResident.get().residentId()), rs -> {
            lines.computeIfAbsent(rs.getLong("invoice_id"), k -> new ArrayList<>()).add(new LineDto(
                    rs.getString("item_type"), rs.getString("description"), rs.getBigDecimal("amount")));
        });
        return jdbc.query("""
                SELECT i.id, i.invoice_number, i.invoice_type, i.period_start, i.period_end, i.issue_date,
                       i.due_date, i.total_amount, i.amount_paid, i.status
                  FROM invoices i
                 WHERE i.resident_id = :residentId
                 ORDER BY i.issue_date DESC, i.id DESC
                """, new MapSqlParameterSource("residentId", CurrentResident.get().residentId()),
                (rs, n) -> {
                    BigDecimal total = rs.getBigDecimal("total_amount");
                    BigDecimal paid = rs.getBigDecimal("amount_paid");
                    return new InvoiceDto(rs.getLong("id"), rs.getString("invoice_number"),
                            rs.getString("invoice_type"), rs.getObject("period_start", LocalDate.class),
                            rs.getObject("period_end", LocalDate.class),
                            rs.getObject("issue_date", LocalDate.class),
                            rs.getObject("due_date", LocalDate.class), total, paid,
                            total.subtract(paid), rs.getString("status"),
                            lines.getOrDefault(rs.getLong("id"), List.of()));
                });
    }

    @Transactional(readOnly = true)
    public List<PaymentDto> payments() {
        return jdbc.query("""
                SELECT p.id, p.receipt_number, p.amount, p.payment_date, p.method, p.status
                  FROM payments p
                 WHERE p.resident_id = :residentId
                 ORDER BY p.payment_date DESC, p.id DESC
                """, new MapSqlParameterSource("residentId", CurrentResident.get().residentId()),
                (rs, n) -> new PaymentDto(rs.getLong("id"), rs.getString("receipt_number"),
                        rs.getBigDecimal("amount"), rs.getObject("payment_date", LocalDate.class),
                        rs.getString("method"), rs.getString("status")));
    }

    /** Confirms a payment belongs to the signed-in resident before a receipt is rendered for them. */
    @Transactional(readOnly = true)
    public void requireOwnPayment(Long paymentId) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM payments WHERE id = :id AND resident_id = :residentId",
                new MapSqlParameterSource("id", paymentId)
                        .addValue("residentId", CurrentResident.get().residentId()), Integer.class);
        if (n == null || n == 0) {
            throw ApiException.notFound("Receipt");
        }
    }

    // ------------------------------------------------------------------ complaints

    @Transactional(readOnly = true)
    public List<ComplaintDto> complaints() {
        return jdbc.query("""
                SELECT m.id, m.title, m.description, m.category, m.priority, m.status,
                       rm.room_number, b.bed_label, m.resolution_notes, m.resolved_at, m.created_at
                  FROM maintenance_requests m
                  LEFT JOIN rooms rm ON rm.id = m.room_id
                  LEFT JOIN beds b ON b.id = m.bed_id
                 WHERE m.reported_by_resident_id = :residentId
                 ORDER BY m.created_at DESC
                """, new MapSqlParameterSource("residentId", CurrentResident.get().residentId()),
                (rs, n) -> new ComplaintDto(rs.getLong("id"), rs.getString("title"), rs.getString("description"),
                        rs.getString("category"), rs.getString("priority"), rs.getString("status"),
                        rs.getString("room_number"), rs.getString("bed_label"),
                        rs.getString("resolution_notes"),
                        rs.getTimestamp("resolved_at") == null ? null : rs.getTimestamp("resolved_at").toInstant(),
                        rs.getTimestamp("created_at").toInstant()));
    }

    /**
     * Raises a complaint.
     *
     * <p>The hostel, room and bed come from the resident's own allocation, never from the request body, so
     * a resident cannot file against someone else's room. The entity is written directly rather than
     * through {@code MaintenanceService.create}, which resolves a staff user and a hostel grant.
     */
    @Transactional
    public ComplaintDto raiseComplaint(String title, String description, String category, String priority) {
        ResidentPrincipal me = CurrentResident.requireActive();
        Map<String, Object> where = location(me);

        MaintenanceRequest m = new MaintenanceRequest();
        m.setHostelId(me.hostelId());
        m.setRoomId((Long) where.get("roomId"));
        m.setBedId((Long) where.get("bedId"));
        m.setTitle(title);
        m.setDescription(description);
        m.setCategory(category);
        // A resident cannot declare their own complaint urgent, nor take a bed out of service.
        m.setPriority("HIGH".equals(priority) ? "HIGH" : "LOW".equals(priority) ? "LOW" : "MEDIUM");
        m.setStatus("OPEN");
        m.setBlocksAvailability(false);
        m.setReportedByResidentId(me.residentId());
        maintenance.save(m);

        // The 4-argument overload reads CurrentUser, which is absent here, so the owner is passed in.
        auditService.log(me.ownerId(), null, "MAINTENANCE_CREATED", "MAINTENANCE", m.getId(),
                "raised by resident " + me.residentId() + ": " + title);
        return complaint(m.getId());
    }

    @Transactional(readOnly = true)
    public ComplaintDto complaint(Long id) {
        return complaints().stream().filter(c -> c.id().equals(id)).findFirst()
                .orElseThrow(() -> ApiException.notFound("Complaint"));
    }

    private Map<String, Object> location(ResidentPrincipal me) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT b.id AS bedId, rm.id AS roomId
                  FROM bed_allocations al
                  JOIN beds b ON b.id = al.bed_id
                  JOIN rooms rm ON rm.id = b.room_id
                 WHERE al.admission_id = :admissionId AND al.end_date IS NULL
                """, new MapSqlParameterSource("admissionId", me.admissionId()));
        return rows.isEmpty() ? Map.of() : rows.get(0);
    }
}
