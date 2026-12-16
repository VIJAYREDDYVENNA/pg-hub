package com.hostelmanagement.resident.portal;

import com.hostelmanagement.common.PageResponse;
import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.document.DocumentRequestService;
import com.hostelmanagement.document.DocumentRequestService.DocumentRequestDto;
import com.hostelmanagement.hostel.Hostel;
import com.hostelmanagement.hostel.HostelRepository;
import com.hostelmanagement.owner.OwnerRepository;
import com.hostelmanagement.payments.PaymentQueries;
import com.hostelmanagement.payments.ReceiptPdfService;
import com.hostelmanagement.payments.dto.FinanceDtos.ReceiptDto;
import com.hostelmanagement.payments.online.OnlinePaymentDtos.AttemptDto;
import com.hostelmanagement.payments.online.OnlinePaymentDtos.ConfirmRequest;
import com.hostelmanagement.payments.online.OnlinePaymentDtos.CreateOrderRequest;
import com.hostelmanagement.payments.online.OnlinePaymentDtos.GatewayConfigDto;
import com.hostelmanagement.payments.online.OnlinePaymentDtos.OrderDto;
import com.hostelmanagement.payments.online.OnlinePaymentService;
import com.hostelmanagement.resident.portal.ResidentPortalService.AnnouncementDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.ComplaintDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.DashboardDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.InvoiceDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.PaymentDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.ProfileDto;
import com.hostelmanagement.resident.portal.ResidentPortalService.StayDto;
import com.hostelmanagement.resident.dto.ResidentDtos;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.vacate.VacateRequestService;
import com.hostelmanagement.vacate.VacateRequestService.VacateRequestDto;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Past;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * The resident portal API.
 *
 * <p>Access is {@code hasRole('RESIDENT')} through {@code SecurityConfig}; nothing here takes a resident
 * id from the caller. Writes additionally go through {@code CurrentResident.requireActive()} inside the
 * services, so a resident inside the post-checkout grace window can still read their records but cannot
 * create anything new.
 */
@Tag(name = "Resident portal")
@RestController
@RequestMapping("/api/resident")
@RequiredArgsConstructor
public class ResidentPortalController {

    private final ResidentPortalService service;
    private final ResidentAuthService residentAuth;
    private final VacateRequestService vacateRequests;
    private final OnlinePaymentService onlinePayments;
    private final PaymentQueries paymentQueries;
    private final ReceiptPdfService pdfService;
    private final HostelRepository hostelRepository;
    private final OwnerRepository ownerRepository;
    private final DocumentRequestService documents;
    private final FileStorageService fileStorage;

    /**
     * Exactly the fields a resident may change about themselves.
     *
     * <p>There is deliberately no {@code fullName}, {@code mobile}, {@code idDocumentType} or
     * {@code idDocumentNumber} here. That absence is the control, not a check further down: the mobile
     * is the portal login key, and the name and ID are what the uploaded documents are verified
     * against, so all four stay with the hostel.
     */
    public record ProfileRequest(@Email @Size(max = 150) String email,
                                 @Pattern(regexp = ResidentDtos.OPTIONAL_PHONE_REGEX,
                                         message = "Enter a valid mobile number") String alternateMobile,
                                 @Size(max = 500) String address,
                                 @Past LocalDate dateOfBirth,
                                 @Size(max = 20) String gender,
                                 @Size(max = 100) String occupation,
                                 @Size(max = 150) String emergencyContactName,
                                 @Pattern(regexp = ResidentDtos.OPTIONAL_PHONE_REGEX,
                                         message = "Enter a valid phone number") String emergencyContactPhone,
                                 @Size(max = 150) String guardianName,
                                 @Pattern(regexp = ResidentDtos.OPTIONAL_PHONE_REGEX,
                                         message = "Enter a valid phone number") String guardianPhone,
                                 @Size(max = 40) String guardianRelation) {
    }

    public record ComplaintRequest(@NotBlank @Size(max = 150) String title,
                                   @Size(max = 2000) String description,
                                   @Size(max = 40) String category,
                                   @Pattern(regexp = "LOW|MEDIUM|HIGH") String priority) {
    }

    public record VacateRequestBody(@NotNull LocalDate requestedCheckoutDate, @Size(max = 1000) String reason) {
    }

    // ------------------------------------------------------------------ me

    @Operation(summary = "The signed-in resident's stay")
    @GetMapping("/me")
    public StayDto me() {
        return service.stay();
    }

    @GetMapping("/dashboard")
    public DashboardDto dashboard() {
        return service.dashboard();
    }

    public record SetPasswordRequest(String currentPassword,
                                     @NotBlank @Pattern(regexp = com.hostelmanagement.auth.dto.AuthDtos.PASSWORD_REGEX,
                                             message = com.hostelmanagement.auth.dto.AuthDtos.PASSWORD_MESSAGE)
                                     String newPassword) {
    }

    @Operation(summary = "Whether I have set a password, so the app offers to set or to change it")
    @GetMapping("/password")
    public java.util.Map<String, Boolean> passwordState() {
        return java.util.Map.of("set", residentAuth.hasPassword());
    }

    @Operation(summary = "Set or change my password, so I can sign in without waiting for a code")
    @PutMapping("/password")
    public void setPassword(@Valid @RequestBody SetPasswordRequest req) {
        CurrentResident.requireActive();
        residentAuth.setPassword(req.currentPassword(), req.newPassword());
    }

    // ------------------------------------------------------------------ profile and photo

    @Operation(summary = "The signed-in resident's own details")
    @GetMapping("/profile")
    public ProfileDto profile() {
        return service.profile();
    }

    @Operation(summary = "Correct my own contact details")
    @PutMapping("/profile")
    public ProfileDto updateProfile(@Valid @RequestBody ProfileRequest req) {
        return service.updateProfile(req.email(), req.alternateMobile(), req.address(), req.dateOfBirth(),
                req.gender(), req.occupation(), req.emergencyContactName(), req.emergencyContactPhone(),
                req.guardianName(), req.guardianPhone(), req.guardianRelation());
    }

    @PostMapping(value = "/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ProfileDto uploadPhoto(@RequestPart("file") MultipartFile file) {
        return service.uploadPhoto(file);
    }

    /**
     * The resident's own photo. Needed here because {@code /api/files/{id}} is a staff endpoint and the
     * boundary in {@code SecurityConfig} closes it to residents. Not gated on
     * {@code requireActive}: someone who has checked out may still see their own picture.
     */
    @GetMapping("/photo")
    public ResponseEntity<Resource> photo() {
        return fileResponse(service.myPhoto());
    }

    // ------------------------------------------------------------------ documents

    @Operation(summary = "Documents the hostel has asked me for, and what I have sent")
    @GetMapping("/documents")
    public List<DocumentRequestDto> documents() {
        return documents.mine();
    }

    @GetMapping(value = "/documents", params = "page")
    public PageResponse<DocumentRequestDto> documentsPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(documents.mine(), page, size);
    }

    @Operation(summary = "How many documents I still owe, for the portal badge")
    @GetMapping("/documents/summary")
    public Map<String, Long> documentSummary() {
        return Map.of("pending", documents.myPendingCount());
    }

    @PostMapping(value = "/documents/{id}/file", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public DocumentRequestDto submitDocument(@PathVariable Long id, @RequestPart("file") MultipartFile file) {
        return documents.submit(id, file);
    }

    /** {@code id} is a request id, never a file id, so there is nothing for a resident to probe. */
    @GetMapping("/documents/{id}/file")
    public ResponseEntity<Resource> documentFile(@PathVariable Long id) {
        return fileResponse(documents.myFile(id));
    }

    /** The same headers {@code FileController} serves staff downloads with. */
    private ResponseEntity<Resource> fileResponse(FileAttachment f) {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(f.getContentType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename(f.getOriginalName()).build().toString())
                .header("X-Content-Type-Options", "nosniff")
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=300")
                .body(fileStorage.load(f));
    }

    @GetMapping("/announcements")
    public List<AnnouncementDto> announcements(@RequestParam(defaultValue = "50") int limit) {
        return service.announcements(Math.min(Math.max(limit, 1), 100));
    }

    @GetMapping(value = "/announcements", params = "page")
    public PageResponse<AnnouncementDto> announcementsPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.announcements(500), page, size);
    }

    // ------------------------------------------------------------------ money

    @GetMapping("/invoices")
    public List<InvoiceDto> invoices() {
        return service.invoices();
    }

    @GetMapping(value = "/invoices", params = "page")
    public PageResponse<InvoiceDto> invoicesPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.invoices(), page, size);
    }

    @GetMapping("/payments")
    public List<PaymentDto> payments() {
        return service.payments();
    }

    @GetMapping(value = "/payments", params = "page")
    public PageResponse<PaymentDto> paymentsPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.payments(), page, size);
    }

    @Operation(summary = "How this owner accepts payment, and whether online is switched on")
    @GetMapping("/payment-config")
    public GatewayConfigDto paymentConfig() {
        return onlinePayments.config();
    }

    @Operation(summary = "Start paying one of my invoices")
    @PostMapping("/invoices/{id}/orders")
    @ResponseStatus(HttpStatus.CREATED)
    public OrderDto createOrder(@PathVariable Long id, @Valid @RequestBody CreateOrderRequest req) {
        CurrentResident.requireActive();
        return onlinePayments.createOrderForResident(id, req.amount());
    }

    @GetMapping("/invoices/{id}/attempts")
    public List<AttemptDto> attempts(@PathVariable Long id) {
        return onlinePayments.attemptsForResidentInvoice(id);
    }

    @PostMapping("/payments/confirm")
    public AttemptDto confirm(@Valid @RequestBody ConfirmRequest req) {
        return onlinePayments.confirm(onlinePayments.attemptForResidentByOrder(req.providerOrderId()), req.fields());
    }

    @PostMapping("/payments/attempts/{attemptId}/refresh")
    public AttemptDto refresh(@PathVariable Long attemptId) {
        return onlinePayments.refresh(onlinePayments.attemptForResident(attemptId));
    }

    /**
     * Receipts have to be served here: {@code /api/files/{id}} and {@code /api/payments/**} are staff
     * endpoints, and the boundary in {@code SecurityConfig} closes both to residents.
     */
    @GetMapping(value = "/payments/{id}/receipt.pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> receipt(@PathVariable Long id) {
        service.requireOwnPayment(id);
        var payment = paymentQueries.payment(id);
        Hostel h = hostelRepository.findById(payment.hostelId()).orElseThrow();
        String address = h.getAddress() + ", " + h.getCity() + ", " + h.getState() + " - " + h.getPinCode();
        String contact = h.getContactNumber() == null ? null : "Phone: " + h.getContactNumber();
        String owner = ownerRepository.findById(CurrentResident.get().ownerId())
                .map(o -> o.getName()).orElse(null);
        ReceiptDto r = new ReceiptDto(payment, address, contact, owner);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
                        .filename("receipt-" + payment.receiptNumber() + ".pdf").build().toString())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdfService.render(r));
    }

    // ------------------------------------------------------------------ complaints

    @GetMapping("/complaints")
    public List<ComplaintDto> complaints() {
        return service.complaints();
    }

    @GetMapping(value = "/complaints", params = "page")
    public PageResponse<ComplaintDto> complaintsPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(service.complaints(), page, size);
    }

    @GetMapping("/complaints/{id}")
    public ComplaintDto complaint(@PathVariable Long id) {
        return service.complaint(id);
    }

    @PostMapping("/complaints")
    @ResponseStatus(HttpStatus.CREATED)
    public ComplaintDto raiseComplaint(@Valid @RequestBody ComplaintRequest req) {
        return service.raiseComplaint(req.title(), req.description(), req.category(), req.priority());
    }

    // ------------------------------------------------------------------ leaving

    @GetMapping("/vacate-requests")
    public List<VacateRequestDto> vacateRequests() {
        return vacateRequests.mine();
    }

    @GetMapping(value = "/vacate-requests", params = "page")
    public PageResponse<VacateRequestDto> vacateRequestsPage(@RequestParam int page, @RequestParam(defaultValue = "20") int size) {
        return PageResponse.slice(vacateRequests.mine(), page, size);
    }

    @Operation(summary = "Give notice that I intend to leave")
    @PostMapping("/vacate-requests")
    @ResponseStatus(HttpStatus.CREATED)
    public VacateRequestDto giveNotice(@Valid @RequestBody VacateRequestBody req) {
        return vacateRequests.submit(req.requestedCheckoutDate(), req.reason());
    }

    @PostMapping("/vacate-requests/{id}/withdraw")
    public VacateRequestDto withdraw(@PathVariable Long id) {
        return vacateRequests.withdraw(id);
    }
}
