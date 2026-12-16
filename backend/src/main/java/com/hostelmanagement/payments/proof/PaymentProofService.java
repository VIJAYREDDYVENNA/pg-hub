package com.hostelmanagement.payments.proof;

import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.Money;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.common.files.FileAttachment;
import com.hostelmanagement.common.files.FileStorageService;
import com.hostelmanagement.notification.NotificationService;
import com.hostelmanagement.notification.NotificationTypes;
import com.hostelmanagement.notification.push.ResidentNotificationService;
import com.hostelmanagement.payments.Invoice;
import com.hostelmanagement.payments.InvoiceRepository;
import com.hostelmanagement.payments.Payment;
import com.hostelmanagement.payments.PaymentService;
import com.hostelmanagement.payments.PaymentService.AllocationRequest;
import com.hostelmanagement.payments.PaymentService.PaymentCommand;
import com.hostelmanagement.paymentmethods.PaymentMethodDtos.ManualPaymentInfo;
import com.hostelmanagement.paymentmethods.PaymentMethodService;
import com.hostelmanagement.security.AuthUser;
import com.hostelmanagement.security.CurrentResident;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import com.hostelmanagement.security.ResidentPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

/**
 * Screenshots of payments made straight to the hostel (UPI or bank transfer).
 *
 * <p>A screenshot proves nothing by itself, so it never changes a bill. Only an approval by someone allowed to
 * collect payments records money, through the same path as a payment typed in at the desk.
 */
@Service
@RequiredArgsConstructor
public class PaymentProofService {

    public record ProofDto(Long id, Long invoiceId, String invoiceNumber, Long residentId, String residentName,
                           String hostelName, BigDecimal amount, String method, String reference, String status,
                           String reviewNote, Instant createdAt, Instant reviewedAt, Long paymentId) {
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final InvoiceRepository invoices;
    private final FileStorageService files;
    private final PaymentService payments;
    private final PaymentMethodService paymentMethods;
    private final NotificationService notifications;
    private final ResidentNotificationService residentNotifications;
    private final HostelAccessService hostelAccess;
    private final AuditService audit;
    private final AppClock clock;

    // ------------------------------------------------------------------ resident

    @Transactional(readOnly = true)
    public ManualPaymentInfo whereToPay(Long invoiceId) {
        Invoice invoice = ownInvoice(invoiceId, CurrentResident.get());
        return paymentMethods.manualInfo(invoice.getOwnerId(), invoice.getHostelId());
    }

    @Transactional(readOnly = true)
    public FileAttachment qr(Long invoiceId) {
        Invoice invoice = ownInvoice(invoiceId, CurrentResident.get());
        return paymentMethods.qrFile(invoice.getOwnerId(), invoice.getHostelId())
                .orElseThrow(() -> ApiException.notFound("QR code"));
    }

    @Transactional(readOnly = true)
    public List<ProofDto> mine() {
        return list("p.resident_id = :residentId",
                new MapSqlParameterSource("residentId", CurrentResident.get().residentId()));
    }

    @Transactional
    public ProofDto submit(Long invoiceId, BigDecimal amount, String method, String reference, MultipartFile file) {
        ResidentPrincipal me = CurrentResident.requireActive();
        Invoice invoice = ownInvoice(invoiceId, me);
        BigDecimal value = Money.of(amount);
        requirePayable(invoice, value);
        if (!"UPI".equals(method) && !"BANK_TRANSFER".equals(method)) {
            throw ApiException.badRequest("Say whether you paid by UPI or bank transfer");
        }
        if (reference != null && reference.length() > 100) {
            throw ApiException.badRequest("The reference is too long");
        }
        FileAttachment stored = files.storeForResident(file, "PAYMENT_PROOF", invoiceId, invoice.getHostelId(),
                "SCREENSHOT", true, invoice.getOwnerId());
        try {
            jdbc.update("""
                    INSERT INTO payment_proofs (owner_id, hostel_id, resident_id, invoice_id, amount, method, reference,
                        file_id, created_at)
                    VALUES (:owner, :hostel, :resident, :invoice, :amount, :method, :reference, :file, :now)""",
                    new MapSqlParameterSource("owner", invoice.getOwnerId()).addValue("hostel", invoice.getHostelId())
                            .addValue("resident", me.residentId()).addValue("invoice", invoiceId)
                            .addValue("amount", value).addValue("method", method)
                            .addValue("reference", reference == null || reference.isBlank() ? null : reference.trim())
                            .addValue("file", stored.getId()).addValue("now", Timestamp.from(clock.now())));
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("A screenshot for this bill is already waiting to be checked.");
        }
        Long id = jdbc.queryForObject("SELECT id FROM payment_proofs WHERE pending_key = :invoice",
                new MapSqlParameterSource("invoice", invoiceId), Long.class);
        audit.log(invoice.getOwnerId(), null, "PAYMENT_PROOF_SENT", "PAYMENT_PROOF", id,
                "resident=" + me.residentId() + ", invoice=" + invoiceId + ", amount=" + value);
        notifications.notifyHostel(invoice.getOwnerId(), invoice.getHostelId(), NotificationTypes.PAYMENT_RECEIVED,
                "Payment to verify", me.fullName() + " sent a screenshot for Rs. " + value.toPlainString() + " ("
                        + invoice.getInvoiceNumber() + ")", "/payments?tab=verify", "proof-" + id);
        return one(id);
    }

    // ------------------------------------------------------------------ staff

    @Transactional(readOnly = true)
    public List<ProofDto> forStaff(String status) {
        List<Long> hostels = hostelAccess.scope((Long) null);
        if (hostels.isEmpty()) {
            return List.of();
        }
        MapSqlParameterSource params = new MapSqlParameterSource("hostels", hostels);
        String where = "p.hostel_id IN (:hostels)";
        if (status != null && !status.isBlank()) {
            where += " AND p.status = :status";
            params.addValue("status", status);
        }
        return list(where, params);
    }

    @Transactional(readOnly = true)
    public FileAttachment screenshot(Long id) {
        Row row = accessible(id);
        return files.get(row.fileId());
    }

    @Transactional
    public ProofDto approve(Long id) {
        AuthUser user = CurrentUser.get();
        Row row = lockPending(id);
        Invoice invoice = invoices.findById(row.invoiceId()).orElseThrow(() -> ApiException.notFound("Invoice"));
        requirePayable(invoice, row.amount());
        Payment payment = payments.record(new PaymentCommand(user.ownerId(), user.userId(), row.residentId(),
                invoice.getHostelId(), invoice.getAdmissionId(), row.amount(), clock.today(), row.method(),
                row.reference(), "Verified from the resident's screenshot",
                List.of(new AllocationRequest(row.invoiceId(), row.amount())), false, "proof-" + id));
        decide(id, "APPROVED", null, user.userId(), payment.getId());
        // The payment itself tells the resident; only the staff action is logged here
        audit.log("PAYMENT_PROOF_APPROVED", "PAYMENT_PROOF", id, payment.getReceiptNumber());
        return one(id);
    }

    @Transactional
    public ProofDto reject(Long id, String note) {
        if (note == null || note.isBlank()) {
            throw ApiException.badRequest("Tell the resident why it was not accepted");
        }
        String reason = note.trim().length() > 500 ? note.trim().substring(0, 500) : note.trim();
        AuthUser user = CurrentUser.get();
        Row row = lockPending(id);
        decide(id, "REJECTED", reason, user.userId(), null);
        audit.log("PAYMENT_PROOF_REJECTED", "PAYMENT_PROOF", id, "invoice=" + row.invoiceId());
        residentNotifications.notify(user.ownerId(), row.residentId(), "PAYMENT_REJECTED", "Payment not accepted",
                "Your screenshot for Rs. " + row.amount().toPlainString() + " was not accepted: " + reason,
                "/bills", "res-proof-" + id);
        return one(id);
    }

    // ------------------------------------------------------------------ helpers

    private record Row(long ownerId, long hostelId, long residentId, long invoiceId, BigDecimal amount, String method,
                       String reference, long fileId, String status) {
    }

    private Row row(Long id, boolean lock) {
        return jdbc.query("SELECT * FROM payment_proofs WHERE id = :id" + (lock ? " FOR UPDATE" : ""),
                        new MapSqlParameterSource("id", id),
                        (rs, n) -> new Row(rs.getLong("owner_id"), rs.getLong("hostel_id"), rs.getLong("resident_id"),
                                rs.getLong("invoice_id"), rs.getBigDecimal("amount"), rs.getString("method"),
                                rs.getString("reference"), rs.getLong("file_id"), rs.getString("status")))
                .stream().findFirst().orElseThrow(() -> ApiException.notFound("Payment screenshot"));
    }

    private Row accessible(Long id) {
        Row row = row(id, false);
        if (row.ownerId() != CurrentUser.get().ownerId()) {
            throw ApiException.notFound("Payment screenshot");
        }
        hostelAccess.checkEntity(row.hostelId(), "Payment screenshot");
        return row;
    }

    private Row lockPending(Long id) {
        accessible(id);
        Row row = row(id, true);
        if (!"PENDING".equals(row.status())) {
            throw ApiException.conflict("This screenshot has already been checked.");
        }
        return row;
    }

    private void decide(Long id, String status, String note, Long userId, Long paymentId) {
        jdbc.update("""
                UPDATE payment_proofs SET status = :status, review_note = :note, reviewed_by = :user,
                    reviewed_at = :now, payment_id = :payment WHERE id = :id""",
                new MapSqlParameterSource("id", id).addValue("status", status).addValue("note", note)
                        .addValue("user", userId).addValue("now", Timestamp.from(clock.now()))
                        .addValue("payment", paymentId));
    }

    private Invoice ownInvoice(Long invoiceId, ResidentPrincipal me) {
        return invoices.findById(invoiceId).filter(i -> i.getResidentId().equals(me.residentId()))
                .orElseThrow(() -> ApiException.notFound("Invoice"));
    }

    private void requirePayable(Invoice invoice, BigDecimal amount) {
        if (!List.of("PENDING", "PARTIALLY_PAID", "OVERDUE").contains(invoice.getStatus())) {
            throw ApiException.conflict("This bill has nothing left to pay.");
        }
        if (!Money.isPositive(amount) || amount.compareTo(invoice.balance()) > 0) {
            throw ApiException.badRequest("Enter an amount up to the balance of Rs. " + invoice.balance().toPlainString());
        }
    }

    private ProofDto one(Long id) {
        return list("p.id = :id", new MapSqlParameterSource("id", id)).get(0);
    }

    private List<ProofDto> list(String where, MapSqlParameterSource params) {
        return jdbc.query("""
                SELECT p.*, i.invoice_number, r.full_name, h.name AS hostel_name
                FROM payment_proofs p
                JOIN invoices i ON i.id = p.invoice_id
                JOIN residents r ON r.id = p.resident_id
                JOIN hostels h ON h.id = p.hostel_id
                WHERE %s
                ORDER BY p.status = 'PENDING' DESC, p.id DESC
                LIMIT 200""".formatted(where), params,
                (rs, n) -> new ProofDto(rs.getLong("id"), rs.getLong("invoice_id"), rs.getString("invoice_number"),
                        rs.getLong("resident_id"), rs.getString("full_name"), rs.getString("hostel_name"),
                        rs.getBigDecimal("amount"), rs.getString("method"), rs.getString("reference"),
                        rs.getString("status"), rs.getString("review_note"), rs.getTimestamp("created_at").toInstant(),
                        rs.getTimestamp("reviewed_at") == null ? null : rs.getTimestamp("reviewed_at").toInstant(),
                        rs.getObject("payment_id", Long.class)));
    }
}
