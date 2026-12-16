package com.hostelmanagement.payments.proof;

import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.paymentmethods.PaymentMethodDtos.ManualPaymentInfo;
import com.hostelmanagement.payments.proof.PaymentProofService.ProofDto;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.util.List;

/** Screenshot payments: residents send them under /api/resident, staff check them under /api/payment-proofs. */
@Tag(name = "Payment screenshots")
@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class PaymentProofController {

    public record RejectRequest(String note) {
    }

    private final PaymentProofService service;
    private final FileStorageService files;

    @GetMapping("/resident/invoices/{id}/payment-info")
    public ManualPaymentInfo whereToPay(@PathVariable Long id) {
        return service.whereToPay(id);
    }

    @GetMapping("/resident/invoices/{id}/qr")
    public ResponseEntity<Resource> qr(@PathVariable Long id) {
        return image(service.qr(id));
    }

    @GetMapping("/resident/payment-proofs")
    public List<ProofDto> mine() {
        return service.mine();
    }

    @PostMapping(value = "/resident/invoices/{id}/proofs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ProofDto submit(@PathVariable Long id, @RequestParam BigDecimal amount, @RequestParam String method,
                           @RequestParam(required = false) String reference,
                           @RequestPart("file") MultipartFile file) {
        return service.submit(id, amount, method, reference, file);
    }

    @GetMapping("/payment-proofs")
    @PreAuthorize("hasAuthority('PERM_PAYMENT_VIEW')")
    public List<ProofDto> forStaff(@RequestParam(required = false) String status) {
        return service.forStaff(status);
    }

    @GetMapping("/payment-proofs/{id}/file")
    @PreAuthorize("hasAuthority('PERM_PAYMENT_VIEW')")
    public ResponseEntity<Resource> screenshot(@PathVariable Long id) {
        return image(service.screenshot(id));
    }

    @PostMapping("/payment-proofs/{id}/approve")
    @PreAuthorize("hasAuthority('PERM_PAYMENT_COLLECT')")
    public ProofDto approve(@PathVariable Long id) {
        return service.approve(id);
    }

    @PostMapping("/payment-proofs/{id}/reject")
    @PreAuthorize("hasAuthority('PERM_PAYMENT_COLLECT')")
    public ProofDto reject(@PathVariable Long id, @RequestBody RejectRequest req) {
        return service.reject(id, req.note());
    }

    private ResponseEntity<Resource> image(FileAttachment f) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(f.getContentType()))
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=300")
                .body(files.load(f));
    }
}
