package com.hostelmanagement.admin;

import com.hostelmanagement.hostel.HostelService;
import com.hostelmanagement.hostel.dto.HostelDtos.HostelRequest;
import com.hostelmanagement.hostel.dto.HostelDtos.HostelResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

/**
 * Lets the platform super admin set a new owner up with their hostels, rather than leaving the owner to do
 * it alone on first sign-in. The super admin has no ownerId of its own, so the owner is named explicitly in
 * the path on create and read from the hostel row afterwards.
 *
 * <p>Subscription limits still apply: an owner's plan caps how many hostels exist, whoever creates them. Raise
 * the plan limits first if a new hostel does not fit.
 */
@Tag(name = "Platform administration (super admin)")
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
@PreAuthorize("hasRole('SUPER_ADMIN')")
public class AdminHostelController {

    private final HostelService hostels;

    @Operation(summary = "Full hostel records of one owner, with location and photos")
    @GetMapping("/owners/{ownerId}/hostels")
    public List<HostelResponse> listForOwner(@PathVariable Long ownerId) {
        return hostels.adminListForOwner(ownerId);
    }

    @Operation(summary = "Create a hostel on behalf of an owner")
    @PostMapping("/owners/{ownerId}/hostels")
    @ResponseStatus(HttpStatus.CREATED)
    public HostelResponse create(@PathVariable Long ownerId, @Valid @RequestBody HostelRequest req) {
        return hostels.adminCreate(ownerId, req);
    }

    @GetMapping("/hostels/{id}")
    public HostelResponse get(@PathVariable Long id) {
        return hostels.adminGet(id);
    }

    @PutMapping("/hostels/{id}")
    public HostelResponse update(@PathVariable Long id, @Valid @RequestBody HostelRequest req) {
        return hostels.adminUpdate(id, req);
    }

    @DeleteMapping("/hostels/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        hostels.adminDelete(id);
    }

    @PostMapping(value = "/hostels/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public HostelResponse addImage(@PathVariable Long id, @RequestPart("file") MultipartFile file) {
        return hostels.adminAddImage(id, file);
    }

    @DeleteMapping("/hostels/{id}/images/{imageId}")
    public HostelResponse removeImage(@PathVariable Long id, @PathVariable Long imageId) {
        return hostels.adminRemoveImage(id, imageId);
    }
}
