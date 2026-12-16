package com.hostelmanagement.payments;

import com.hostelmanagement.admission.AdmissionRepository;
import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.Money;
import com.hostelmanagement.common.audit.AuditService;
import com.hostelmanagement.notification.push.ResidentNotificationService;
import com.hostelmanagement.security.AuthUser;
import com.hostelmanagement.security.CurrentUser;
import com.hostelmanagement.security.HostelAccessService;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Extra charges the owner adds to every tenant of chosen hostels. */
@Service
@RequiredArgsConstructor
public class ExtraChargeService {

    public record ExtraChargeRequest(@NotBlank @Size(max = 100) String title,
                                     @NotNull @DecimalMin("1.00") @DecimalMax("1000000") BigDecimal amount,
                                     @NotEmpty List<@NotNull Long> hostelIds,
                                     @NotNull @Pattern(regexp = "ONE_TIME|MONTHLY") String frequency,
                                     /* Any day in the month; null means this month. */
                                     LocalDate startMonth,
                                     /* Monthly only; null runs until it is removed. */
                                     LocalDate endMonth) {
    }

    public record ExtraChargeDto(Long id, String title, BigDecimal amount, String frequency, LocalDate startMonth,
                                 LocalDate endMonth, String status, List<Long> hostelIds, List<String> hostelNames,
                                 int tenantsBilled, BigDecimal totalBilled) {
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final InvoiceService invoices;
    private final AdmissionRepository admissions;
    private final HostelAccessService hostelAccess;
    private final ResidentNotificationService residentNotifications;
    private final AuditService audit;
    private final AppClock clock;

    @Transactional(readOnly = true)
    public List<ExtraChargeDto> list(Long hostelId) {
        AuthUser user = CurrentUser.get();
        List<Long> scope = hostelAccess.scope(hostelId);
        if (scope.isEmpty()) {
            return List.of();
        }
        List<Long> ids = jdbc.queryForList("""
                        SELECT c.id FROM extra_charges c WHERE c.owner_id = :owner
                          AND EXISTS (SELECT 1 FROM extra_charge_hostels h WHERE h.charge_id = c.id AND h.hostel_id IN (:ids))
                        ORDER BY c.status, c.id DESC""",
                new MapSqlParameterSource("owner", user.ownerId()).addValue("ids", scope), Long.class);
        return ids.stream().map(this::dto).toList();
    }

    @Transactional
    public ExtraChargeDto create(ExtraChargeRequest req) {
        AuthUser user = CurrentUser.get();
        Set<Long> hostels = new LinkedHashSet<>(req.hostelIds());
        hostels.forEach(hostelAccess::checkHostel);
        LocalDate thisMonth = clock.today().withDayOfMonth(1);
        LocalDate start = req.startMonth() == null ? thisMonth : req.startMonth().withDayOfMonth(1);
        if (start.isBefore(thisMonth)) {
            throw ApiException.badRequest("Start from this month or a later one");
        }
        boolean monthly = "MONTHLY".equals(req.frequency());
        LocalDate end = monthly && req.endMonth() != null ? req.endMonth().withDayOfMonth(1) : null;
        if (end != null && end.isBefore(start)) {
            throw ApiException.badRequest("The last month cannot be before the first");
        }
        String title = req.title().trim();
        BigDecimal amount = Money.of(req.amount());

        var key = new GeneratedKeyHolder();
        jdbc.update("""
                        INSERT INTO extra_charges (owner_id, title, amount, frequency, start_month, end_month, status,
                            created_by, created_at)
                        VALUES (:owner, :title, :amount, :frequency, :start, :end, 'ACTIVE', :user, :now)""",
                new MapSqlParameterSource("owner", user.ownerId()).addValue("title", title).addValue("amount", amount)
                        .addValue("frequency", req.frequency()).addValue("start", Date.valueOf(start))
                        .addValue("end", end == null ? null : Date.valueOf(end)).addValue("user", user.userId())
                        .addValue("now", Timestamp.from(clock.now())), key, new String[]{"id"});
        long id = key.getKey().longValue();
        hostels.forEach(h -> jdbc.update("INSERT INTO extra_charge_hostels (charge_id, hostel_id) VALUES (:id, :h)",
                new MapSqlParameterSource("id", id).addValue("h", h)));

        // A charge starting later joins the rent bills of that month as they are made
        if (start.equals(thisMonth)) {
            for (var a : admissions.findByStatusAndHostelIdIn("ACTIVE", new ArrayList<>(hostels))) {
                if (invoices.billExtraCharge(a, user.ownerId(), user.userId(), id, title, amount, thisMonth)) {
                    residentNotifications.notify(user.ownerId(), a.getResidentId(), "NEW_CHARGE", title,
                            "Rs. " + amount.toPlainString() + " has been added to your bill: " + title + ".",
                            "/bills", "res-charge-" + id + "-" + a.getResidentId());
                }
            }
        }
        audit.log("EXTRA_CHARGE_CREATED", "EXTRA_CHARGE", id, title + " " + amount);
        return dto(id);
    }

    /** Stops the charge and takes it off bills nothing has been paid on. */
    @Transactional
    public ExtraChargeDto remove(Long id) {
        AuthUser user = CurrentUser.get();
        var p = new MapSqlParameterSource("id", id).addValue("owner", user.ownerId());
        String status = jdbc.queryForList(
                        "SELECT status FROM extra_charges WHERE id = :id AND owner_id = :owner FOR UPDATE", p, String.class)
                .stream().findFirst().orElseThrow(() -> ApiException.notFound("Extra charge"));
        jdbc.queryForList("SELECT hostel_id FROM extra_charge_hostels WHERE charge_id = :id", p, Long.class)
                .forEach(hostelAccess::checkHostel);
        if (!"ACTIVE".equals(status)) {
            throw ApiException.conflict("This charge has already been removed");
        }
        jdbc.update("UPDATE extra_charges SET status = 'REMOVED', removed_at = :now WHERE id = :id",
                p.addValue("now", Timestamp.from(clock.now())));
        int changed = invoices.removeExtraCharge(jdbc.queryForList(
                "SELECT DISTINCT invoice_id FROM invoice_items WHERE extra_charge_id = :id", p, Long.class), id);
        audit.log("EXTRA_CHARGE_REMOVED", "EXTRA_CHARGE", id, changed + " bill(s) changed");
        return dto(id);
    }

    private ExtraChargeDto dto(Long id) {
        var p = new MapSqlParameterSource("id", id);
        List<Long> hostelIds = new ArrayList<>();
        List<String> names = new ArrayList<>();
        jdbc.query("""
                SELECT h.id, h.name FROM extra_charge_hostels c JOIN hostels h ON h.id = c.hostel_id
                 WHERE c.charge_id = :id ORDER BY h.name""", p, rs -> {
            hostelIds.add(rs.getLong("id"));
            names.add(rs.getString("name"));
        });
        var billed = jdbc.queryForMap("""
                SELECT COUNT(DISTINCT i.resident_id) tenants, COALESCE(SUM(it.amount), 0) total
                  FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
                 WHERE it.extra_charge_id = :id AND i.status <> 'CANCELLED'""", p);
        return jdbc.queryForObject("SELECT * FROM extra_charges WHERE id = :id", p, (rs, n) -> new ExtraChargeDto(
                id, rs.getString("title"), rs.getBigDecimal("amount"), rs.getString("frequency"),
                rs.getObject("start_month", LocalDate.class), rs.getObject("end_month", LocalDate.class),
                rs.getString("status"), hostelIds, names, ((Number) billed.get("tenants")).intValue(),
                Money.of((BigDecimal) billed.get("total"))));
    }
}
