package com.hostelmanagement.notification.push;

import java.util.List;

/** Delivers one message to several phones. */
public interface PushProvider {

    record PushMessage(List<String> tokens, String title, String body, String link) {
    }

    /** @return the tokens the push service says no longer exist, so they can be forgotten. */
    List<String> send(PushMessage message);
}
