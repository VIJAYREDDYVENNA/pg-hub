package com.hostelmanagement.notification.push;

import com.hostelmanagement.common.ApiException;
import com.hostelmanagement.common.AppClock;
import com.hostelmanagement.common.PageResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.TaskExecutor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A resident's in-app inbox and the push messages that mirror it.
 *
 * <p>Neither depends on WhatsApp consent. A push is sent only after the surrounding transaction commits, on its own
 * thread, so it can neither delay nor undo the business action.
 */
@Slf4j
@Service
public class ResidentNotificationService {

    public record ResidentNotificationDto(Long id, String type, String title, String body, String link,
                                          boolean read, Instant createdAt) {
    }

    private static final int MAX_PAGE_SIZE = 100;
    private static final int PUSH_BODY_MAX = 180;
    private static final Pattern LONG_NUMBER = Pattern.compile("\\+?\\d[\\d \\-]{8,}\\d");
    private static final Pattern PAN = Pattern.compile("\\b[A-Z]{5}\\d{4}[A-Z]\\b");

    private final JdbcTemplate jdbc;
    private final PushProvider provider;
    private final TaskExecutor executor;
    private final AppClock clock;

    public ResidentNotificationService(JdbcTemplate jdbc, PushProvider provider,
                                       @Qualifier("pushExecutor") TaskExecutor executor, AppClock clock) {
        this.jdbc = jdbc;
        this.provider = provider;
        this.executor = executor;
        this.clock = clock;
    }

    /**
     * Adds to the inbox and pushes to the resident's phones. A repeated dedupeKey does nothing.
     *
     * @return true if this was new.
     */
    @Transactional
    public boolean notify(Long ownerId, Long residentId, String type, String title, String body, String link,
                          String dedupeKey) {
        int inserted = jdbc.update("""
                INSERT IGNORE INTO resident_notifications
                    (owner_id, resident_id, type, title, body, link, dedupe_key, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                ownerId, residentId, type, cut(title, 200), cut(body, 2000), link, dedupeKey, now());
        if (inserted == 0) {
            return false;
        }
        List<String> tokens = jdbc.queryForList("SELECT token FROM push_devices WHERE resident_id = ?",
                String.class, residentId);
        if (!tokens.isEmpty()) {
            afterCommit(new PushProvider.PushMessage(tokens, lockScreenSafe(title),
                    cut(lockScreenSafe(body), PUSH_BODY_MAX), link));
        }
        return true;
    }

    /** Removes phone and ID numbers, which must not appear on a locked screen. */
    static String lockScreenSafe(String text) {
        Matcher m = LONG_NUMBER.matcher(text);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            boolean identifying = m.group().chars().filter(Character::isDigit).count() >= 10;
            m.appendReplacement(out, Matcher.quoteReplacement(identifying ? "[number]" : m.group()));
        }
        m.appendTail(out);
        return PAN.matcher(out).replaceAll("[number]");
    }

    private void afterCommit(PushProvider.PushMessage message) {
        Runnable send = () -> executor.execute(() -> deliver(message));
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            send.run();
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                send.run();
            }
        });
    }

    private void deliver(PushProvider.PushMessage message) {
        try {
            for (String gone : provider.send(message)) {
                jdbc.update("DELETE FROM push_devices WHERE token = ?", gone);
            }
        } catch (RuntimeException e) {
            log.warn("Push delivery failed: {}", e.getClass().getSimpleName());
        }
    }

    // ------------------------------------------------------------------ devices

    /** A phone that signs in as somebody else moves to that resident. */
    @Transactional
    public void registerDevice(Long residentId, String token, String platform) {
        jdbc.update("""
                INSERT INTO push_devices (resident_id, token, platform, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE resident_id = VALUES(resident_id), platform = VALUES(platform),
                    updated_at = VALUES(updated_at)""",
                residentId, token, platform, now(), now());
    }

    @Transactional
    public void removeDevice(Long residentId, String token) {
        jdbc.update("DELETE FROM push_devices WHERE resident_id = ? AND token = ?", residentId, token);
    }

    @Transactional
    public void removeAllDevices(Long residentId) {
        jdbc.update("DELETE FROM push_devices WHERE resident_id = ?", residentId);
    }

    // ------------------------------------------------------------------ inbox

    public PageResponse<ResidentNotificationDto> list(Long residentId, int page, int size) {
        int pageSize = Math.min(Math.max(size, 1), MAX_PAGE_SIZE);
        int number = Math.max(page, 0);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM resident_notifications WHERE resident_id = ?",
                Long.class, residentId);
        List<ResidentNotificationDto> rows = jdbc.query("""
                SELECT id, type, title, body, link, read_at, created_at FROM resident_notifications
                WHERE resident_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?""",
                (rs, n) -> new ResidentNotificationDto(rs.getLong("id"), rs.getString("type"), rs.getString("title"),
                        rs.getString("body"), rs.getString("link"), rs.getTimestamp("read_at") != null,
                        rs.getTimestamp("created_at").toInstant()),
                residentId, pageSize, (long) number * pageSize);
        long count = total == null ? 0 : total;
        return new PageResponse<>(rows, number, pageSize, count, (int) Math.ceil(count / (double) pageSize));
    }

    public long unreadCount(Long residentId) {
        Long n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM resident_notifications WHERE resident_id = ? AND read_at IS NULL",
                Long.class, residentId);
        return n == null ? 0 : n;
    }

    @Transactional
    public void markRead(Long residentId, Long id) {
        Long mine = jdbc.queryForObject("SELECT COUNT(*) FROM resident_notifications WHERE id = ? AND resident_id = ?",
                Long.class, id, residentId);
        if (mine == null || mine == 0) {
            throw ApiException.notFound("Notification");
        }
        jdbc.update("UPDATE resident_notifications SET read_at = ? WHERE id = ? AND read_at IS NULL", now(), id);
    }

    @Transactional
    public void markAllRead(Long residentId) {
        jdbc.update("UPDATE resident_notifications SET read_at = ? WHERE resident_id = ? AND read_at IS NULL",
                now(), residentId);
    }

    /** @return rows deleted; call again while it equals batchSize. */
    @Transactional
    public int purgeBatch(Instant cutoff, int batchSize) {
        return jdbc.update("DELETE FROM resident_notifications WHERE created_at <= ? ORDER BY created_at LIMIT ?",
                Timestamp.from(cutoff), batchSize);
    }

    private Timestamp now() {
        return Timestamp.from(clock.now());
    }

    private static String cut(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 1) + "\u2026";
    }
}
