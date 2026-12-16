package com.hostelmanagement.document;

import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.resident.Resident;
import com.hostelmanagement.resident.ResidentRepository;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import com.hostelmanagement.security.Permissions;
import com.hostelmanagement.security.ResidentPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;

/**
 * Document requests: staff ask for a paper, the resident uploads it in the portal.
 *
 * <p>Like {@code VacateRequestService}, one class serves both principals, and the split is strict. The
 * resident methods touch {@link CurrentResident}, the two repositories, {@code ResidentRepository},
 * {@link FileStorageService#storeForResident} and {@code jdbc} - never {@link HostelAccessService},
 * {@code ResidentService} or {@code FileStorageService.store/list/getAccessible}, every one of which
 * calls {@code CurrentUser} and would throw 401 for a resident. That throw is the safety net, not the
 * design.
 *
 * <p>There is no verification step, by decision: a resident's upload moves the row to
 * {@link DocumentRequest#SUBMITTED} and completes the ask. A resident may re-upload against a submitted
 * row to replace a bad scan; staff who want something different raise a fresh request.
 */
@Service
@RequiredArgsConstructor
public class DocumentRequestService {

    private final DocumentRequestRepository repository;
    private final ResidentRepository residents;
    private final FileStorageService files;
    private final HostelAccessService hostelAccess;
    private final AuditService auditService;
    private final NamedParameterJdbcTemplate jdbc;

    public record DocumentRequestDto(Long id, Long residentId, String residentName, Long hostelId,
                                     String hostelName, Long requirementId, String docType, String label,
                                     String note, String status, Long fileId, String fileName,
                                     String contentType, Long sizeBytes, Instant submittedAt,
                                     String requestedByName, Instant createdAt) {
    }

    // ------------------------------------------------------------------ resident side

    /** The signed-in resident's own requests. Never takes a resident id from the caller. */
    @Transactional
    public List<DocumentRequestDto> mine() {
        ResidentPrincipal me = CurrentResident.get();
        sync(me.residentId(), me.ownerId(), me.hostelId(), me.readOnly());
        return list("d.resident_id = :residentId",
                new MapSqlParameterSource("residentId", me.residentId()));
    }

    /** How many papers the resident still owes, for the portal badge. */
    @Transactional
    public long myPendingCount() {
        ResidentPrincipal me = CurrentResident.get();
        sync(me.residentId(), me.ownerId(), me.hostelId(), me.readOnly());
        return repository.countByResidentIdAndStatus(me.residentId(), DocumentRequest.REQUESTED);
    }

    /**
     * The resident uploads against one of their own requests.
     *
     * <p>The row is filtered by the principal's resident id before anything is stored, and the stored
     * category comes from the row rather than from the request, so a resident can neither reach another
     * resident's request nor choose how their own file is filed.
     */
    @Transactional
    public DocumentRequestDto submit(Long requestId, MultipartFile file) {
        ResidentPrincipal me = CurrentResident.requireActive();
        DocumentRequest d = ownRequest(requestId, me);
        if (DocumentRequest.CANCELLED.equals(d.getStatus())) {
            throw ApiException.conflict("The hostel has withdrawn this request, so it no longer needs sending.");
        }
        FileAttachment f = files.storeForResident(file, "RESIDENT", me.residentId(), me.hostelId(),
                d.getDocType(), false, me.ownerId());
        d.setFileId(f.getId());
        d.setStatus(DocumentRequest.SUBMITTED);
        d.setSubmittedAt(Instant.now());
        // Flushed, not just saved: `one()` reads the row back with raw JDBC, which does not trigger a
        // Hibernate flush, so without this the caller would be handed the pre-upload state.
        repository.saveAndFlush(d);

        // The 4-argument overload reads CurrentUser, which is absent here, so the owner is passed in.
        auditService.log(me.ownerId(), null, "DOC_SUBMITTED", "DOCUMENT_REQUEST", d.getId(),
                d.getLabel() + ": " + f.getOriginalName());
        return one(d.getId());
    }

    /**
     * The file behind one of the resident's own requests.
     *
     * <p>Authorise, then load - the same order as {@code PublicPayController.qr}. The caller passes a
     * <em>request</em> id, never a file id, so there is nothing to probe: a request belonging to someone
     * else reports 404 rather than 403.
     */
    @Transactional(readOnly = true)
    public FileAttachment myFile(Long requestId) {
        ResidentPrincipal me = CurrentResident.get();
        DocumentRequest d = ownRequest(requestId, me);
        if (d.getFileId() == null) {
            throw ApiException.notFound("File");
        }
        return files.get(d.getFileId());
    }

    private DocumentRequest ownRequest(Long requestId, ResidentPrincipal me) {
        return repository.findById(requestId)
                .filter(d -> d.getResidentId().equals(me.residentId()))
                .orElseThrow(() -> ApiException.notFound("Document request"));
    }

    // ------------------------------------------------------------------ staff side

    /** The queue for staff, scoped to the hostels this user may see. */
    @Transactional
    public List<DocumentRequestDto> forStaff(Long hostelId, Long residentId, String status) {
        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("hostelIds", hostelAccess.scope(hostelId));
        StringBuilder where = new StringBuilder("d.hostel_id IN (:hostelIds)");
        if (residentId != null) {
            // Materialise the checklist up front so the queue is complete before the resident has ever
            // signed in; otherwise staff would see nothing until the resident first opened the portal.
            Resident r = ownedResident(residentId);
            sync(r.getId(), r.getOwnerId(), r.getHostelId(), isGone(r));
            where.append(" AND d.resident_id = :residentId");
            params.addValue("residentId", residentId);
        }
        if (status != null && !status.isBlank()) {
            where.append(" AND d.status = :status");
            params.addValue("status", status.toUpperCase());
        }
        return list(where.toString(), params);
    }

    /** A one-off ask for a single resident, on top of whatever the checklist already requires. */
    @Transactional
    public DocumentRequestDto raise(Long residentId, String docType, String label, String note) {
        CurrentUser.require(Permissions.RESIDENT_MANAGE);
        Resident r = ownedResident(residentId);

        DocumentRequest d = new DocumentRequest();
        d.setOwnerId(r.getOwnerId());
        d.setHostelId(r.getHostelId());
        d.setResidentId(r.getId());
        d.setRequirementId(null);
        d.setDocType(normalizeType(docType));
        d.setLabel(label.trim());
        d.setNote(blank(note));
        d.setStatus(DocumentRequest.REQUESTED);
        d.setRequestedBy(CurrentUser.get().userId());
        try {
            repository.saveAndFlush(d);
        } catch (DataIntegrityViolationException e) {
            // uk_docreq_open_adhoc: the same type and label is already outstanding for this resident.
            throw ApiException.conflict("You have already asked this resident for that document.");
        }
        auditService.log("DOC_REQUESTED", "DOCUMENT_REQUEST", d.getId(),
                "asked " + r.getFullName() + " for " + d.getLabel());
        return one(d.getId());
    }

    /** Withdraws an outstanding ask. A document already sent is left alone. */
    @Transactional
    public DocumentRequestDto cancel(Long id) {
        CurrentUser.require(Permissions.RESIDENT_MANAGE);
        DocumentRequest d = repository.findById(id)
                .filter(x -> x.getOwnerId().equals(CurrentUser.get().ownerId()))
                .orElseThrow(() -> ApiException.notFound("Document request"));
        hostelAccess.checkEntity(d.getHostelId(), "Document request");
        if (!d.isOpen()) {
            throw ApiException.conflict("Only an outstanding request can be withdrawn.");
        }
        d.setStatus(DocumentRequest.CANCELLED);
        d.setCancelledBy(CurrentUser.get().userId());
        repository.saveAndFlush(d);
        auditService.log("DOC_REQUEST_CANCELLED", "DOCUMENT_REQUEST", d.getId(), d.getLabel());
        return one(d.getId());
    }

    /** Outstanding asks across the hostels a staff user can see, for a staff badge. */
    @Transactional(readOnly = true)
    public long pendingCount(Long hostelId) {
        Long n = jdbc.queryForObject("""
                SELECT COUNT(*) FROM document_requests d
                 WHERE d.status = 'REQUESTED' AND d.hostel_id IN (:hostelIds)
                """, new MapSqlParameterSource("hostelIds", hostelAccess.scope(hostelId)), Long.class);
        return n == null ? 0 : n;
    }

    /** The staff scoping idiom, mirroring {@code ResidentService.getEntity}. */
    private Resident ownedResident(Long residentId) {
        Resident r = residents.findById(residentId)
                .filter(x -> x.getOwnerId().equals(CurrentUser.get().ownerId()))
                .orElseThrow(() -> ApiException.notFound("Resident"));
        hostelAccess.checkEntity(r.getHostelId(), "Resident");
        return r;
    }

    // ------------------------------------------------------------------ checklist materialisation

    /**
     * Turns the owner's checklist into request rows for one resident, idempotently.
     *
     * <p>This runs on read rather than from an {@code AdmissionCreated} listener on purpose. A listener
     * fires on admission, not on resident creation, and would handle none of the three cases that
     * actually matter: residents who already existed when the checklist was written, a requirement added
     * to the checklist next month, and a resident transferred to a hostel that asks for one more paper.
     * Each of those would need its own backfill. One {@code NOT EXISTS} insert on an indexed key covers
     * all three and leaves no second code path to keep in step.
     *
     * <p>Skipped for a resident who has left: reading the portal during the post-checkout grace window
     * must not create fresh obligations for someone who is already gone.
     */
    void sync(Long residentId, Long ownerId, Long hostelId, boolean readOnly) {
        if (readOnly) {
            return;
        }
        try {
            jdbc.update("""
                    INSERT INTO document_requests
                        (owner_id, hostel_id, resident_id, requirement_id, doc_type, label, note,
                         status, created_at, updated_at)
                    SELECT q.owner_id, :hostelId, :residentId, q.id, q.doc_type, q.label, q.note,
                           'REQUESTED', NOW(6), NOW(6)
                      FROM document_requirements q
                     WHERE q.owner_id = :ownerId
                       AND q.active = TRUE
                       AND (q.hostel_id IS NULL OR q.hostel_id = :hostelId)
                       AND NOT EXISTS (SELECT 1 FROM document_requests d
                                        WHERE d.resident_id = :residentId AND d.requirement_id = q.id)
                    """, new MapSqlParameterSource("residentId", residentId)
                    .addValue("ownerId", ownerId)
                    .addValue("hostelId", hostelId));
        } catch (DataIntegrityViolationException ignored) {
            // uk_docreq_requirement serialises two concurrent readers. Losing that race means the rows
            // the other request inserted are already there, which is exactly the wanted end state.
        }
    }

    /** True once a resident is no longer staying, so the checklist should stop following them. */
    private static boolean isGone(Resident r) {
        return "CHECKED_OUT".equals(r.getStatus()) || "INACTIVE".equals(r.getStatus());
    }

    // ------------------------------------------------------------------ shared read

    private DocumentRequestDto one(Long id) {
        return list("d.id = :id", new MapSqlParameterSource("id", id)).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound("Document request"));
    }

    private List<DocumentRequestDto> list(String where, MapSqlParameterSource params) {
        String sql = """
                SELECT d.id, d.resident_id, r.full_name AS resident_name, d.hostel_id, h.name AS hostel_name,
                       d.requirement_id, d.doc_type, d.label, d.note, d.status, d.file_id,
                       f.original_name, f.content_type, f.size_bytes, d.submitted_at,
                       u.full_name AS requested_by_name, d.created_at
                  FROM document_requests d
                  JOIN residents r ON r.id = d.resident_id
                  JOIN hostels   h ON h.id = d.hostel_id
                  LEFT JOIN file_attachments f ON f.id = d.file_id
                  LEFT JOIN users u ON u.id = d.requested_by
                 WHERE %s
                 ORDER BY d.status = 'REQUESTED' DESC, d.id DESC
                """.formatted(where);
        return jdbc.query(sql, params, (rs, n) -> new DocumentRequestDto(
                rs.getLong("id"), rs.getLong("resident_id"), rs.getString("resident_name"),
                rs.getLong("hostel_id"), rs.getString("hostel_name"),
                rs.getObject("requirement_id") == null ? null : rs.getLong("requirement_id"),
                rs.getString("doc_type"), rs.getString("label"), rs.getString("note"),
                rs.getString("status"),
                rs.getObject("file_id") == null ? null : rs.getLong("file_id"),
                rs.getString("original_name"), rs.getString("content_type"),
                rs.getObject("size_bytes") == null ? null : rs.getLong("size_bytes"),
                rs.getTimestamp("submitted_at") == null ? null : rs.getTimestamp("submitted_at").toInstant(),
                rs.getString("requested_by_name"),
                rs.getTimestamp("created_at").toInstant()));
    }

    private static String normalizeType(String docType) {
        String t = blank(docType);
        if (t == null) {
            return "DOCUMENT";
        }
        t = t.toUpperCase();
        return t.length() > 40 ? t.substring(0, 40) : t;
    }

    private static String blank(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
