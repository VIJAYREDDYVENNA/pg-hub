package com.hostelmanagement.notification.push;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Sends through the Expo Push Service, which forwards to Apple and Google. */
public class ExpoPushProvider implements PushProvider {

    /** The most messages Expo accepts in one request. */
    private static final int BATCH = 100;

    private final RestClient http;

    public ExpoPushProvider(String baseUrl, String accessToken) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(10));
        RestClient.Builder builder = RestClient.builder().requestFactory(factory).baseUrl(baseUrl);
        if (accessToken != null && !accessToken.isBlank()) {
            builder.defaultHeader(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken);
        }
        this.http = builder.build();
    }

    @Override
    public List<String> send(PushMessage message) {
        List<String> gone = new ArrayList<>();
        for (int from = 0; from < message.tokens().size(); from += BATCH) {
            List<String> tokens = message.tokens().subList(from, Math.min(from + BATCH, message.tokens().size()));
            List<Map<String, Object>> payload = tokens.stream().map(token -> Map.<String, Object>of(
                    "to", token, "title", message.title(), "body", message.body(), "sound", "default",
                    "data", Map.of("link", message.link() == null ? "" : message.link()))).toList();
            JsonNode response = http.post().uri("/push/send").contentType(MediaType.APPLICATION_JSON)
                    .body(payload).retrieve().body(JsonNode.class);
            JsonNode tickets = response == null ? null : response.path("data");
            for (int i = 0; tickets != null && i < tickets.size() && i < tokens.size(); i++) {
                if ("DeviceNotRegistered".equals(tickets.get(i).path("details").path("error").asText())) {
                    gone.add(tokens.get(i));
                }
            }
        }
        return gone;
    }
}
