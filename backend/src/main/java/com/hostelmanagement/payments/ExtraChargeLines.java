package com.hostelmanagement.payments;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.LocalDate;
import java.util.List;

/** Which extra charges belong on a bill: everyone billed for a month pays that month's charges, once. */
@Component
@RequiredArgsConstructor
class ExtraChargeLines {

    private final NamedParameterJdbcTemplate jdbc;

    private record Due(long id, String title, BigDecimal amount) {
    }

    /** Adds the charges for every month the rent bill covers. */
    void addTo(Invoice inv, int cycleMonths) {
        LocalDate first = inv.getPeriodStart().withDayOfMonth(1);
        for (int m = 0; m < cycleMonths; m++) {
            LocalDate month = first.plusMonths(m);
            List<Due> due = jdbc.query("""
                            SELECT c.id, c.title, c.amount FROM extra_charges c
                              JOIN extra_charge_hostels h ON h.charge_id = c.id AND h.hostel_id = :hostel
                             WHERE c.owner_id = :owner AND c.status = 'ACTIVE' AND c.start_month <= :month
                               AND ((c.frequency = 'ONE_TIME' AND c.start_month = :month)
                                 OR (c.frequency = 'MONTHLY' AND (c.end_month IS NULL OR c.end_month >= :month)))
                             ORDER BY c.id""",
                    new MapSqlParameterSource("hostel", inv.getHostelId()).addValue("owner", inv.getOwnerId())
                            .addValue("month", Date.valueOf(month)),
                    (rs, n) -> new Due(rs.getLong("id"), rs.getString("title"), rs.getBigDecimal("amount")));
            for (Due d : due) {
                if (!billed(d.id(), inv.getResidentId(), month)) {
                    inv.addExtraCharge(d.id(), month, d.title(), d.amount());
                }
            }
        }
    }

    boolean billed(long chargeId, long residentId, LocalDate month) {
        Integer n = jdbc.queryForObject("""
                SELECT COUNT(*) FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
                 WHERE it.extra_charge_id = :charge AND it.charge_month = :month AND i.resident_id = :resident
                   AND i.status <> 'CANCELLED'""",
                new MapSqlParameterSource("charge", chargeId).addValue("resident", residentId)
                        .addValue("month", Date.valueOf(month)), Integer.class);
        return n != null && n > 0;
    }
}
