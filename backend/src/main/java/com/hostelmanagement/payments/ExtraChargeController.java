package com.hostelmanagement.payments;

import com.hostelmanagement.payments.ExtraChargeService.ExtraChargeDto;
import com.hostelmanagement.payments.ExtraChargeService.ExtraChargeRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@Tag(name = "Extra charges")
@RestController
@RequestMapping("/api/extra-charges")
@RequiredArgsConstructor
@PreAuthorize("hasAuthority('PERM_PAYMENT_VIEW')")
public class ExtraChargeController {

    private final ExtraChargeService service;

    @GetMapping
    public List<ExtraChargeDto> list(@RequestParam(required = false) Long hostelId) {
        return service.list(hostelId);
    }

    @Operation(summary = "Add an amount to every tenant of the chosen hostels, once or monthly")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PERM_PAYMENT_ADJUST')")
    public ExtraChargeDto create(@Valid @RequestBody ExtraChargeRequest req) {
        return service.create(req);
    }

    @Operation(summary = "Stop an extra charge and take it off unpaid bills")
    @DeleteMapping("/{id}")
    @PreAuthorize("hasAuthority('PERM_PAYMENT_ADJUST')")
    public ExtraChargeDto remove(@PathVariable Long id) {
        return service.remove(id);
    }
}
