package com.hostelmanagement.document;

import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import com.hostelmanagement.security.Permissions;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * The owner's reusable "every resident must give us these" checklist. Staff only - there is no resident
 * endpoint anywhere near this class; a resident sees the checklist only through the request rows it
 * materialises.
 *
 * <p>Editing the checklist is {@code SETTINGS_MANAGE}, because it is per-owner configuration and lives
 * on the Settings page. A manager can hold that permission, so two extra rules apply: a hostel-scoped
 * requirement needs access to that hostel, and an <em>owner-wide</em> requirement
 * ({@code hostelId == null}) is owner-only. Without the second rule a manager granted one hostel could
 * impose a requirement on every hostel of the owner.
 */
@Service
@RequiredArgsConstructor
public class DocumentRequirementService {

    private final DocumentRequirementRepository repository;
    private final HostelAccessService hostelAccess;
    private final AuditService auditService;

    public record RequirementDto(Long id, Long hostelId, String docType, String label, String note,
                                 boolean active, int sortOrder) {
        static RequirementDto from(DocumentRequirement q) {
            return new RequirementDto(q.getId(), q.getHostelId(), q.getDocType(), q.getLabel(), q.getNote(),
                    q.isActive(), q.getSortOrder());
        }
    }

    /**
     * The checklist as it applies to one hostel, or the whole list when {@code hostelId} is null.
     *
     * <p>Rows with no hostel are always included: that is what "every hostel of this owner" means, and
     * it is the same read as {@code ResidentPortalService.announcements}.
     */
    @Transactional(readOnly = true)
    public List<RequirementDto> list(Long hostelId) {
        Long ownerId = CurrentUser.get().ownerId();
        if (hostelId != null) {
            hostelAccess.checkHostel(hostelId);
        }
        return repository.findByOwnerIdOrderBySortOrderAscIdAsc(ownerId).stream()
                .filter(q -> hostelId == null || q.getHostelId() == null || q.getHostelId().equals(hostelId))
                .filter(q -> q.getHostelId() == null || hostelAccess.canAccess(q.getHostelId()))
                .map(RequirementDto::from)
                .toList();
    }

    @Transactional
    public RequirementDto create(Long hostelId, String docType, String label, String note, Integer sortOrder) {
        CurrentUser.require(Permissions.SETTINGS_MANAGE);
        checkScope(hostelId);
        DocumentRequirement q = new DocumentRequirement();
        q.setOwnerId(CurrentUser.get().ownerId());
        q.setHostelId(hostelId);
        q.setDocType(normalizeType(docType));
        q.setLabel(label.trim());
        q.setNote(blank(note));
        q.setSortOrder(sortOrder == null ? 0 : sortOrder);
        q.setCreatedBy(CurrentUser.get().userId());
        q.setActive(true);
        repository.save(q);
        auditService.log("DOC_REQUIREMENT_CREATED", "DOCUMENT_REQUIREMENT", q.getId(), q.getLabel());
        return RequirementDto.from(q);
    }

    @Transactional
    public RequirementDto update(Long id, Long hostelId, String docType, String label, String note,
                                 Integer sortOrder) {
        CurrentUser.require(Permissions.SETTINGS_MANAGE);
        DocumentRequirement q = owned(id);
        // Both the row as it stands and the row as it will be have to be in reach, so a manager cannot
        // move a requirement they can edit onto a hostel they cannot.
        checkScope(q.getHostelId());
        checkScope(hostelId);
        q.setHostelId(hostelId);
        q.setDocType(normalizeType(docType));
        q.setLabel(label.trim());
        q.setNote(blank(note));
        if (sortOrder != null) {
            q.setSortOrder(sortOrder);
        }
        repository.save(q);
        auditService.log("DOC_REQUIREMENT_UPDATED", "DOCUMENT_REQUIREMENT", q.getId(), q.getLabel());
        return RequirementDto.from(q);
    }

    /**
     * Retires or restores a requirement. Never a delete: {@code document_requests.requirement_id} points
     * at it and the audit trail has to stay resolvable. A retired requirement stops being materialised
     * for residents who have not been asked yet, and leaves existing requests alone.
     */
    @Transactional
    public RequirementDto setActive(Long id, boolean active) {
        CurrentUser.require(Permissions.SETTINGS_MANAGE);
        DocumentRequirement q = owned(id);
        checkScope(q.getHostelId());
        q.setActive(active);
        repository.save(q);
        auditService.log(active ? "DOC_REQUIREMENT_RESTORED" : "DOC_REQUIREMENT_RETIRED",
                "DOCUMENT_REQUIREMENT", q.getId(), q.getLabel());
        return RequirementDto.from(q);
    }

    private DocumentRequirement owned(Long id) {
        return repository.findById(id)
                .filter(q -> q.getOwnerId().equals(CurrentUser.get().ownerId()))
                .orElseThrow(() -> ApiException.notFound("Document requirement"));
    }

    /** Owner-wide rows are owner-only; a hostel row needs access to that hostel. */
    private void checkScope(Long hostelId) {
        if (hostelId == null) {
            if (!CurrentUser.get().isOwner()) {
                throw ApiException.forbidden("Only the account owner can set a requirement for every hostel. "
                        + "Choose a hostel instead.");
            }
            return;
        }
        hostelAccess.checkEntity(hostelId, "Hostel");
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
