package com.hostelmanagement.notification.push;

import lombok.extern.slf4j.Slf4j;

import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** Records messages instead of sending them. Used unless app.push.mode=EXPO, and by the tests. */
@Slf4j
public class MockPushProvider implements PushProvider {

    private static final int KEEP = 200;

    private final List<PushMessage> sent = new CopyOnWriteArrayList<>();
    private final Set<String> rejected = ConcurrentHashMap.newKeySet();

    @Override
    public List<String> send(PushMessage message) {
        sent.add(message);
        if (sent.size() > KEEP) {
            sent.remove(0);
        }
        // Counts only: tokens and message text stay out of the log
        log.info("Simulated push to {} device(s)", message.tokens().size());
        return message.tokens().stream().filter(rejected::contains).toList();
    }

    public List<PushMessage> sent() {
        return List.copyOf(sent);
    }

    /** Makes later sends report this token as gone. */
    public void reject(String token) {
        rejected.add(token);
    }
}
