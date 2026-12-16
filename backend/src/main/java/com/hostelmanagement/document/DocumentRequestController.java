package com.hostelmanagement.document;

import com.hostelmanagement.document.DocumentRequestService.DocumentRequestDto;
import com.hostelmanagement.common.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * The staff side of document requests: what has been asked of whom, and what has arrived.
 *
 * <p>The resident side lives on {@code /api/resident/documents} instead, because
 * {@code SecurityConfig} closes everything outside {@code /api/resident/**} to a resident principal.
 */
@Tag(name = "Document requests")
@RestController
@RequestMapping("/api/document-requests")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('PERM_RESIDENT_VIEW')")
public class DocumentRequestController {

    private final DocumentRequestService service;

    public record RaiseRequest(@NotNull Long residentId,
                               @NotBlank @Size(max = 40) String docType,
                               @NotBlank @Size(max = 100) String label,
                               @Size(max = 500) String note) {
    }

    @Operation(summary = "Document requests across the hostels you can see")
    @GetMapping
    public List<DocumentRequestDto> list(@RequestParam(required = false) Long hostelId,
                                         @RequestParam(required = false) Long residentId,
                                         @RequestParam(required = false) String status) {
        return service.forStaff(hostelId, residentId, status);
    }

    @GetMapping(params = "page")
    public PageResponse<DocumentRequestDto> page(@RequestParam(required = false) Long hostelId,
                                                 @RequestParam(required = false) Long residentId,
                                                 @RequestParam(required = false) String status,
                                                 @RequestParam int page,
                                                 @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.forStaff(hostelId, residentId, status), page, size);
    }

    @GetMapping("/summary")
    public Map<String, Long> summary(@RequestParam(required = false) Long hostelId) {
        return Map.of("pending", service.pendingCount(hostelId));
    }

    @Operation(summary = "Ask one resident for one document")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_RESIDENT_MANAGE')")
    public DocumentRequestDto raise(@Valid @RequestBody RaiseRequest req) {
        return service.raise(req.residentId(), req.docType(), req.label(), req.note());
    }

    @Operation(summary = "Withdraw a request the resident has not answered yet")
    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAuthority('PERM_RESIDENT_MANAGE')")
    public DocumentRequestDto cancel(@PathVariable Long id) {
        return service.cancel(id);
    }
}
