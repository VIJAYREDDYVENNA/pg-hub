package com.hostelmanagement.vacate;

import com.hostelmanagement.vacate.VacateRequestService.VacateRequestDto;
import com.hostelmanagement.common.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Staff view of leaving requests. Approving one is a resident-lifecycle action, so it reuses
 * {@code RESIDENT_MANAGE} rather than adding another permission; the service also checks it, because
 * the hostel scope and the permission have to be enforced together.
 */
@Tag(name = "Leaving requests")
@RestController
@RequestMapping("/api/vacate-requests")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('PERM_RESIDENT_VIEW')")
public class VacateRequestController {

    private final VacateRequestService service;

    public record ReviewRequest(LocalDate checkoutDate, @Size(max = 1000) String notes) {
    }

    @Operation(summary = "Leaving requests for the hostels you can see")
    @GetMapping
    public List<VacateRequestDto> list(@RequestParam(required = false) Long hostelId,
                                       @RequestParam(required = false) String status) {
        return service.forStaff(hostelId, status);
    }

    @GetMapping(params = "page")
    public PageResponse<VacateRequestDto> page(@RequestParam(required = false) Long hostelId,
                                               @RequestParam(required = false) String status,
                                               @RequestParam int page,
                                               @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.forStaff(hostelId, status), page, size);
    }

    @Operation(summary = "Approve a request and set the expected checkout date on the admission")
    @PostMapping("/{id}/approve")
    @PreAuthorize("hasAuthority('PERM_RESIDENT_MANAGE')")
    public VacateRequestDto approve(@PathVariable Long id, @Valid @RequestBody ReviewRequest req) {
        return service.approve(id, req.checkoutDate(), req.notes());
    }

    @Operation(summary = "Reject a request; the admission is left unchanged")
    @PostMapping("/{id}/reject")
    @PreAuthorize("hasAuthority('PERM_RESIDENT_MANAGE')")
    public VacateRequestDto reject(@PathVariable Long id, @Valid @RequestBody ReviewRequest req) {
        return service.reject(id, req.notes());
    }
}
