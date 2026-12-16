package com.hostelmanagement.payments.online;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.util.stream.Collectors;

/**
 * Where checkout inside the mobile app's WebView lands.
 *
 * <p>Razorpay's JavaScript callback does not work in a WebView; it posts the result to a URL instead.
 * This page hands those fields back to the app and does nothing else. Nothing is recorded here: the app
 * sends the fields to the ordinary confirm endpoint, which verifies the signature.
 */
@Tag(name = "Online payments")
@RestController
@RequestMapping("/api/public/app-return")
public class AppPaymentReturnController {

    private static final Map<String, String> FIELDS = Map.of(
            "razorpay_order_id", "razorpay_order_id",
            "razorpay_payment_id", "razorpay_payment_id",
            "razorpay_signature", "razorpay_signature",
            "error[code]", "error_code",
            "error[description]", "error_description");

    @Operation(summary = "Hand a checkout result back to the mobile app")
    @PostMapping(value = "/razorpay", consumes = MediaType.APPLICATION_FORM_URLENCODED_VALUE,
            produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> razorpay(@RequestParam Map<String, String> form) {
        String json = FIELDS.entrySet().stream()
                .filter(f -> form.get(f.getKey()) != null)
                .map(f -> "\"" + f.getValue() + "\":\"" + safe(form.get(f.getKey())) + "\"")
                .collect(Collectors.joining(",", "{", "}"));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'")
                .body("<!DOCTYPE html><meta name=\"viewport\" content=\"width=device-width\">"
                        + "<p style=\"font-family:sans-serif;padding:24px\">Returning to HostelHub...</p>"
                        + "<script>window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify("
                        + "{type:'return',fields:" + json + "}))</script>");
    }

    /** Drops everything that could end a string or a tag; identifiers and signatures contain none of it. */
    private static String safe(String value) {
        String cleaned = value.replaceAll("[^A-Za-z0-9 _.,:()-]", "");
        return cleaned.length() > 200 ? cleaned.substring(0, 200) : cleaned;
    }
}
