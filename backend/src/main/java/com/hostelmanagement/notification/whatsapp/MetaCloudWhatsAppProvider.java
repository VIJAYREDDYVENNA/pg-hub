package com.hostelmanagement.notification.whatsapp;

import com.hostelmanagement.config.AppProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * WhatsApp Business Cloud API (Meta Graph API). Business-initiated messages must use templates that have been
 * approved in WhatsApp Manager; when a template has a provider template name, the message is sent as a template
 * with body parameters in placeholder order, otherwise as a plain text message (only delivered inside the 24-hour
 * customer service window).
 *
 * <p>For accounts that have only general-purpose templates approved: {@code template-name} (body {{1}} title,
 * {{2}} text) replaces the per-message-type templates, and {@code otp-template-name} (Authentication category,
 * copy-code button) carries sign-in codes.
 */
@Slf4j
public class MetaCloudWhatsAppProvider implements WhatsAppProvider {

    private final AppProperties.WhatsApp cfg;
    private final RestClient client;

    public MetaCloudWhatsAppProvider(AppProperties.WhatsApp cfg) {
        this.cfg = cfg;
        // A slow or unreachable Meta must not hang a request or a database transaction
        var http = new SimpleClientHttpRequestFactory();
        http.setConnectTimeout(Duration.ofSeconds(5));
        http.setReadTimeout(Duration.ofSeconds(10));
        this.client = RestClient.builder().requestFactory(http).baseUrl("https://graph.facebook.com").build();
    }

    @Override
    public boolean isSimulated() {
        return false;
    }

    @Override
    public boolean isConfigured() {
        return notBlank(cfg.phoneNumberId()) && notBlank(cfg.accessToken());
    }

    @Override
    public SendResult send(OutboundMessage m) {
        if (!isConfigured()) {
            return SendResult.failed("WhatsApp Cloud API credentials are not configured", false);
        }
        Map<String, Object> payload = payload(m);
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> resp = client.post()
                    .uri("/{version}/{phoneId}/messages", cfg.apiVersion(), cfg.phoneNumberId())
                    .header("Authorization", "Bearer " + cfg.accessToken())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(Map.class);
            Object messages = resp == null ? null : resp.get("messages");
            if (messages instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> first) {
                return SendResult.ok(String.valueOf(first.get("id")));
            }
            return SendResult.failed("Unexpected response from WhatsApp API", true);
        } catch (HttpStatusCodeException e) {
            int code = e.getStatusCode().value();
            boolean transientFailure = code == 429 || code >= 500;
            log.warn("WhatsApp API error {}: {}", code, e.getResponseBodyAsString());
            return SendResult.failed("WhatsApp API error " + code, transientFailure);
        } catch (ResourceAccessException e) {
            return SendResult.failed("Could not reach WhatsApp API: " + e.getMessage(), true);
        }
    }

    /** Meta refuses a parameter with line breaks or runs of spaces, and a body over its length limit. */
    private static final int MAX_TITLE = 100;
    private static final int MAX_TEXT = 800;

    Map<String, Object> payload(OutboundMessage m) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("messaging_product", "whatsapp");
        payload.put("to", m.toPhone());
        boolean otp = WhatsAppService.OTP_TEMPLATE.equals(m.templateCode());
        if (otp && notBlank(cfg.otpTemplateName())) {
            // The code goes in twice: once in the body, once behind the copy-code button
            String code = m.templateParameters().get(0);
            putTemplate(payload, cfg.otpTemplateName(), cfg.templateLanguage(), List.of(
                    body(List.of(code)),
                    Map.of("type", "button", "sub_type", "url", "index", "0",
                            "parameters", List.of(text(code)))));
        } else if (!otp && notBlank(cfg.templateName())) {
            putTemplate(payload, cfg.templateName(), cfg.templateLanguage(),
                    List.of(body(List.of(clip(title(m.hostelName(), m.templateCode()), MAX_TITLE), clip(m.body(), MAX_TEXT)))));
        } else if (notBlank(m.providerTemplate())) {
            putTemplate(payload, m.providerTemplate(), m.languageCode() == null ? "en" : m.languageCode(),
                    m.templateParameters().isEmpty() ? List.of() : List.of(body(m.templateParameters())));
        } else {
            payload.put("type", "text");
            payload.put("text", Map.of("body", m.body()));
        }
        return payload;
    }

    private static void putTemplate(Map<String, Object> payload, String name, String language,
                                    List<Map<String, Object>> components) {
        Map<String, Object> template = new LinkedHashMap<>();
        template.put("name", name.trim());
        template.put("language", Map.of("code", language.trim()));
        if (!components.isEmpty()) {
            template.put("components", components);
        }
        payload.put("type", "template");
        payload.put("template", template);
    }

    private static Map<String, Object> body(List<String> values) {
        return Map.of("type", "body", "parameters", values.stream().map(MetaCloudWhatsAppProvider::text).toList());
    }

    private static Map<String, Object> text(String value) {
        return Map.of("type", "text", "text", value);
    }

    /** The hostel first, so the reader knows who is writing: "Green View PG - Rent reminder". */
    private static String title(String hostelName, String templateCode) {
        String kind = kind(templateCode);
        return notBlank(hostelName) ? hostelName.trim() + " - " + kind : kind;
    }

    /** RENT_REMINDER becomes "Rent reminder". */
    private static String kind(String templateCode) {
        if (templateCode == null || "CUSTOM".equals(templateCode)) {
            return "Message";
        }
        String words = templateCode.replace('_', ' ').toLowerCase(Locale.ROOT);
        return Character.toUpperCase(words.charAt(0)) + words.substring(1);
    }

    private static String clip(String s, int max) {
        String v = s == null ? "" : s.replaceAll("\\s+", " ").trim();
        if (v.isEmpty()) {
            return "-";
        }
        return v.length() <= max ? v : v.substring(0, max - 1).trim() + "…";
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
