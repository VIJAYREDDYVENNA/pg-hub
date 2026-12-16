package com.hostelmanagement.payments;

import com.hostelmanagement.admission.Admission;
import com.hostelmanagement.admission.AdmissionRepository;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.scheduling.LockedJob;
import com.hostelmanagement.common.Money;
import com.hostelmanagement.owner.OwnerSettingsService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;

/** Nightly billing: generate rent for started periods, mark overdue invoices and apply configured late fees. */
@Slf4j
@Component
@RequiredArgsConstructor
public class BillingScheduler {

    private final AdmissionRepository admissionRepository;
    private final JdbcTemplate jdbc;
    private final PlatformTransactionManager transactions;
    private final InvoiceRepository invoiceRepository;
    private final InvoiceService invoiceService;
    private final OwnerSettingsService settingsService;
    private final AppClock clock;
    private final LockedJob lockedJob;

    @Scheduled(cron = "0 15 1 * * *", zone = "${app.time-zone:Asia/Kolkata}")
    public void nightly() {
        lockedJob.run("billing", this::runBilling);
    }

    /**
     * Bills one owner at a time, each in a transaction of its own, so a failure for one owner cannot roll back the
     * others. Suspended owners are not billed.
     */
    public void runBilling() {
        LocalDate today = clock.today();
        var tx = new TransactionTemplate(transactions);
        int[] totals = {0, 0};
        for (Long ownerId : jdbc.queryForList("SELECT id FROM owners WHERE status = 'ACTIVE' ORDER BY id", Long.class)) {
            try {
                int[] done = tx.execute(status -> billOwner(ownerId, today));
                totals[0] += done[0];
                totals[1] += done[1];
            } catch (RuntimeException e) {
                log.error("Nightly billing failed for owner {}; other owners are not affected", ownerId, e);
            }
        }
        log.info("Nightly billing: {} rent invoice(s) created, {} invoice(s) marked overdue", totals[0], totals[1]);
    }

    /** @return rent invoices created and invoices marked overdue. */
    private int[] billOwner(Long ownerId, LocalDate today) {
        int created = 0;
        Set<Long> hostels = new HashSet<>(
                jdbc.queryForList("SELECT id FROM hostels WHERE owner_id = ?", Long.class, ownerId));
        for (Admission a : admissionRepository.findByStatus("ACTIVE")) {
            if (hostels.contains(a.getHostelId())) {
                created += invoiceService.generateRentInvoices(a, ownerId, today, null).size();
            }
        }
        var settings = settingsService.forOwner(ownerId);
        int overdue = 0;
        for (Invoice inv : invoiceRepository.findNewlyOverdue(today)) {
            if (!ownerId.equals(inv.getOwnerId())) {
                continue;
            }
            boolean hasLateFee = inv.getItems().stream().anyMatch(i -> "LATE_FEE".equals(i.getItemType()));
            if (Money.isPositive(settings.getLateFeeAmount()) && !hasLateFee && "RENT".equals(inv.getInvoiceType())) {
                inv.addItem("LATE_FEE", "Late payment fee", Money.of(settings.getLateFeeAmount()));
                InvoiceService.recalculate(inv);
            }
            InvoiceService.refreshStatus(inv, today);
            overdue++;
        }
        return new int[]{created, overdue};
    }
}
