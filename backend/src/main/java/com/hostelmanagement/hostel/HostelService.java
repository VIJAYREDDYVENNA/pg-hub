package com.hostelmanagement.hostel;

import com.hostelmanagement.auth.User;
import com.hostelmanagement.auth.UserHostelAccess;
import com.hostelmanagement.auth.UserHostelAccessRepository;
import com.hostelmanagement.auth.UserRepository;
import com.hostelmanagement.building.BuildingRepository;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.hostel.dto.HostelDtos.HostelImageDto;
import com.hostelmanagement.hostel.dto.HostelDtos.HostelRequest;
import com.hostelmanagement.hostel.dto.HostelDtos.HostelResponse;
import com.hostelmanagement.hostel.dto.HostelDtos.OccupancyStats;
import com.hostelmanagement.occupancy.OccupancyQueries;
import com.hostelmanagement.security.AuthUser;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class HostelService {

    /** A hostel's gallery is deliberately small: a few representative photos, not an album. */
    public static final int MAX_IMAGES = 3;

    private final HostelRepository hostelRepository;
    private final HostelImageRepository imageRepository;
    private final BuildingRepository buildingRepository;
    private final UserRepository userRepository;
    private final UserHostelAccessRepository accessRepository;
    private final HostelAccessService hostelAccess;
    private final com.hostelmanagement.subscription.SubscriptionLimitService limits;
    private final OccupancyQueries occupancyQueries;
    private final FileStorageService fileStorage;
    private final AuditService auditService;

    /**
     * Who a hostel write runs as. Normally a signed-in staff user inside their own tenant; when {@code user}
     * is null the platform super admin is acting on behalf of {@code ownerId}, which is the only way an
     * ownerId ever reaches this service from outside a JWT.
     */
    private record Actor(Long ownerId, AuthUser user) {
        static Actor current() {
            AuthUser u = CurrentUser.get();
            return new Actor(u.ownerId(), u);
        }

        static Actor admin(Long ownerId) {
            return new Actor(ownerId, null);
        }

        boolean isAdmin() {
            return user == null;
        }

        /** The super admin administers owner accounts outright, so it may always name a hostel manager. */
        boolean canManageStaff() {
            return isAdmin() || user.has("STAFF_MANAGE");
        }
    }

    // ----------------------------------------------------------------- reads

    @Transactional(readOnly = true)
    public List<HostelResponse> list() {
        var ids = hostelAccess.accessibleHostelIds();
        if (ids.isEmpty()) {
            return List.of();
        }
        return describe(hostelRepository.findByIdInAndDeletedAtIsNullOrderByNameAsc(ids));
    }

    @Transactional(readOnly = true)
    public HostelResponse get(Long id) {
        return describe(List.of(getEntity(id))).get(0);
    }

    public Hostel getEntity(Long id) {
        hostelAccess.checkHostel(id);
        return hostelRepository.findByIdAndDeletedAtIsNull(id).orElseThrow(() -> ApiException.notFound("Hostel"));
    }

    // -------------------------------------------------------- owner / staff

    @Transactional
    public HostelResponse create(HostelRequest req) {
        return doCreate(Actor.current(), req);
    }

    @Transactional
    public HostelResponse update(Long id, HostelRequest req) {
        return doUpdate(Actor.current(), getEntity(id), req);
    }

    @Transactional
    public void delete(Long id) {
        doDelete(getEntity(id));
    }

    @Transactional
    public HostelResponse addImage(Long id, MultipartFile file) {
        Hostel h = getEntity(id);
        return doAddImage(h, file, h.getOwnerId());
    }

    @Transactional
    public HostelResponse removeImage(Long id, Long imageId) {
        return doRemoveImage(getEntity(id), imageId);
    }

    // -------------------------------------------------- platform super admin

    /**
     * Super-admin reads and writes are scoped by the hostel row itself rather than by
     * {@link HostelAccessService}, which only understands a user inside a tenant.
     */
    @Transactional(readOnly = true)
    public HostelResponse adminGet(Long id) {
        return describe(List.of(adminEntity(id))).get(0);
    }

    @Transactional(readOnly = true)
    public List<HostelResponse> adminListForOwner(Long ownerId) {
        return describe(hostelRepository.findByOwnerIdAndDeletedAtIsNullOrderByNameAsc(ownerId));
    }

    @Transactional
    public HostelResponse adminCreate(Long ownerId, HostelRequest req) {
        return doCreate(Actor.admin(ownerId), req);
    }

    @Transactional
    public HostelResponse adminUpdate(Long id, HostelRequest req) {
        Hostel h = adminEntity(id);
        return doUpdate(Actor.admin(h.getOwnerId()), h, req);
    }

    @Transactional
    public void adminDelete(Long id) {
        doDelete(adminEntity(id));
    }

    @Transactional
    public HostelResponse adminAddImage(Long id, MultipartFile file) {
        Hostel h = adminEntity(id);
        return doAddImage(h, file, h.getOwnerId());
    }

    @Transactional
    public HostelResponse adminRemoveImage(Long id, Long imageId) {
        return doRemoveImage(adminEntity(id), imageId);
    }

    private Hostel adminEntity(Long id) {
        return hostelRepository.findByIdAndDeletedAtIsNull(id).orElseThrow(() -> ApiException.notFound("Hostel"));
    }

    // --------------------------------------------------------- shared writes

    private HostelResponse doCreate(Actor actor, HostelRequest req) {
        limits.assertCanAddHostel(actor.ownerId());
        Hostel h = new Hostel();
        h.setOwnerId(actor.ownerId());
        apply(h, req, actor);
        hostelRepository.save(h);
        // The creating user needs explicit access unless they are the owner (who sees every hostel of theirs)
        // or the super admin (who is not part of the tenant at all).
        if (!actor.isAdmin() && !actor.user().isOwner()) {
            accessRepository.save(new UserHostelAccess(actor.user().userId(), h.getId()));
        }
        if (h.getManagerUserId() != null) {
            grantAccess(h.getManagerUserId(), h.getId());
        }
        hostelAccess.evict();
        audit(actor, "HOSTEL_CREATED", h);
        return describe(List.of(h)).get(0);
    }

    private HostelResponse doUpdate(Actor actor, Hostel h, HostelRequest req) {
        apply(h, req, actor);
        if (h.getManagerUserId() != null) {
            grantAccess(h.getManagerUserId(), h.getId());
        }
        audit(actor, "HOSTEL_UPDATED", h);
        return describe(List.of(h)).get(0);
    }

    private void doDelete(Hostel h) {
        if (occupancyQueries.activeAdmissionsInHostel(h.getId()) > 0) {
            throw ApiException.conflict("This hostel still has active residents. Check them out before removing it.");
        }
        h.setDeletedAt(Instant.now());
        h.setStatus("INACTIVE");
        auditService.log(h.getOwnerId(), currentUserId(), "HOSTEL_DELETED", "HOSTEL", h.getId(), h.getName());
    }

    private HostelResponse doAddImage(Hostel h, MultipartFile file, Long ownerId) {
        List<HostelImage> images = imageRepository.findByHostelIdOrderBySortOrderAscIdAsc(h.getId());
        if (images.size() >= MAX_IMAGES) {
            throw ApiException.badRequest("A hostel can have at most " + MAX_IMAGES
                    + " photos. Remove one before adding another.");
        }
        FileAttachment f = fileStorage.store(file, "HOSTEL", h.getId(), h.getId(), "IMAGE", true, ownerId);
        HostelImage img = new HostelImage();
        img.setHostelId(h.getId());
        img.setFileId(f.getId());
        img.setSortOrder(images.isEmpty() ? 0 : images.get(images.size() - 1).getSortOrder() + 1);
        imageRepository.saveAndFlush(img);
        syncPrimaryImage(h);
        return describe(List.of(h)).get(0);
    }

    private HostelResponse doRemoveImage(Hostel h, Long imageId) {
        HostelImage img = imageRepository.findByIdAndHostelId(imageId, h.getId())
                .orElseThrow(() -> ApiException.notFound("Photo"));
        Long fileId = img.getFileId();
        imageRepository.delete(img);
        imageRepository.flush();
        // hostels.image_file_id references file_attachments, so the pointer has to move off this file and be
        // flushed before the attachment row itself can go.
        syncPrimaryImage(h);
        hostelRepository.saveAndFlush(h);
        fileStorage.remove(fileId);
        return describe(List.of(h)).get(0);
    }

    /** Keeps the legacy single-image column pointing at the first photo of the gallery. */
    private void syncPrimaryImage(Hostel h) {
        List<HostelImage> images = imageRepository.findByHostelIdOrderBySortOrderAscIdAsc(h.getId());
        h.setImageFileId(images.isEmpty() ? null : images.get(0).getFileId());
    }

    private void apply(Hostel h, HostelRequest req, Actor actor) {
        h.setName(req.name().trim());
        h.setHostelType(req.hostelType());
        h.setAddress(req.address().trim());
        h.setCity(req.city().trim());
        h.setState(req.state().trim());
        h.setPinCode(req.pinCode().trim());
        h.setLatitude(req.latitude());
        h.setLongitude(req.longitude());
        h.setContactNumber(blankToNull(req.contactNumber()));
        h.setEmail(blankToNull(req.email()));
        h.setStatus(req.status() == null ? "ACTIVE" : req.status());
        // Naming a hostel manager grants that user access to the hostel, so it needs the user-management permission
        if (!Objects.equals(req.managerUserId(), h.getManagerUserId()) && !actor.canManageStaff()) {
            throw ApiException.forbidden("You do not have permission to change the hostel manager");
        }
        if (req.managerUserId() != null) {
            User manager = userRepository.findByIdAndOwnerId(req.managerUserId(), actor.ownerId())
                    .orElseThrow(() -> ApiException.badRequest("Selected manager does not exist"));
            h.setManagerUserId(manager.getId());
        } else {
            h.setManagerUserId(null);
        }
    }

    private void audit(Actor actor, String action, Hostel h) {
        // Logged against the owner, not the actor, so it shows in that owner's activity feed either way.
        String details = actor.isAdmin() ? h.getName() + " (by the platform administrator)" : h.getName();
        auditService.log(actor.ownerId(), currentUserId(), action, "HOSTEL", h.getId(), details);
    }

    private static Long currentUserId() {
        AuthUser u = CurrentUser.getOrNull();
        return u == null ? null : u.userId();
    }

    private void grantAccess(Long userId, Long hostelId) {
        var key = new UserHostelAccess.Key(userId, hostelId);
        if (!accessRepository.existsById(key)) {
            accessRepository.save(new UserHostelAccess(userId, hostelId));
        }
    }

    // ------------------------------------------------------------- responses

    /** Builds responses for a batch of hostels with one query per supporting table. */
    private List<HostelResponse> describe(List<Hostel> hostels) {
        if (hostels.isEmpty()) {
            return List.of();
        }
        List<Long> ids = hostels.stream().map(Hostel::getId).toList();
        Map<Long, OccupancyStats> stats = occupancyQueries.statsByHostel(ids);
        Map<Long, Long> buildingCounts = occupancyQueries.buildingCounts(ids);
        Map<Long, String> managerNames = managerNames(hostels);
        Map<Long, List<HostelImageDto>> images = imagesByHostel(ids);
        return hostels.stream().map(h -> new HostelResponse(
                h.getId(), h.getName(), h.getHostelType(), h.getAddress(), h.getCity(), h.getState(),
                h.getPinCode(), h.getLatitude(), h.getLongitude(), h.getContactNumber(), h.getEmail(),
                h.getManagerUserId(), managerNames.get(h.getManagerUserId()),
                h.getImageFileId() == null ? null : "/api/files/" + h.getImageFileId(),
                images.getOrDefault(h.getId(), List.of()),
                h.getStatus(), buildingCounts.getOrDefault(h.getId(), 0L),
                stats.getOrDefault(h.getId(), OccupancyStats.empty()))).toList();
    }

    private Map<Long, List<HostelImageDto>> imagesByHostel(List<Long> hostelIds) {
        Map<Long, List<HostelImageDto>> map = new HashMap<>();
        for (HostelImage img : imageRepository.findByHostelIdInOrderBySortOrderAscIdAsc(hostelIds)) {
            map.computeIfAbsent(img.getHostelId(), k -> new ArrayList<>())
                    .add(new HostelImageDto(img.getId(), img.getFileId(), "/api/files/" + img.getFileId()));
        }
        return map;
    }

    private Map<Long, String> managerNames(List<Hostel> hostels) {
        var ids = hostels.stream().map(Hostel::getManagerUserId).filter(Objects::nonNull).distinct().toList();
        // HashMap (not Map.of) so lookups with a null manager id return null instead of throwing
        Map<Long, String> map = new HashMap<>();
        if (ids.isEmpty()) {
            return map;
        }
        userRepository.findAllById(ids).forEach(u -> map.put(u.getId(), u.getFullName()));
        return map;
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
