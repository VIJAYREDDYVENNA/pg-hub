package com.hostelmanagement.document;

import com.hostelmanagement.document.DocumentRequirementService.RequirementDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * The owner's required-documents checklist. Staff only; a resident never reaches this, and
 * {@code SecurityConfig}'s {@code anyRequest()} rule closes it to them automatically.
 */
@Tag(name = "Document requirements")
@RestController
@RequestMapping("/api/document-requirements")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('PERM_RESIDENT_VIEW')")
public class DocumentRequirementController {

    private final DocumentRequirementService service;

    /** {@code hostelId} null means "every hostel of this owner"; it is not a missing value. */
    public record RequirementRequest(Long hostelId,
                                     @NotBlank @Size(max = 40) String docType,
                                     @NotBlank @Size(max = 100) String label,
                                     @Size(max = 500) String note,
                                     Integer sortOrder) {
    }

    @Operation(summary = "The checklist, optionally as it applies to one hostel")
    @GetMapping
    public List<RequirementDto> list(@RequestParam(required = false) Long hostelId) {
        return service.list(hostelId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_SETTINGS_MANAGE')")
    public RequirementDto create(@Valid @RequestBody RequirementRequest req) {
        return service.create(req.hostelId(), req.docType(), req.label(), req.note(), req.sortOrder());
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_SETTINGS_MANAGE')")
    public RequirementDto update(@PathVariable Long id, @Valid @RequestBody RequirementRequest req) {
        return service.update(id, req.hostelId(), req.docType(), req.label(), req.note(), req.sortOrder());
    }

    @Operation(summary = "Stop asking new residents for this document")
    @PostMapping("/{id}/retire")
    @PreAuthorize("hasAuthority('PERM_SETTINGS_MANAGE')")
    public RequirementDto retire(@PathVariable Long id) {
        return service.setActive(id, false);
    }

    @PostMapping("/{id}/restore")
    @PreAuthorize("hasAuthority('PERM_SETTINGS_MANAGE')")
    public RequirementDto restore(@PathVariable Long id) {
        return service.setActive(id, true);
    }
}
