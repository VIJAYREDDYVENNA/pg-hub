package com.hostelmanagement.notification.whatsapp;

import com.hostelmanagement.config.AppProperties;
import com.hostelmanagement.notification.whatsapp.WhatsAppProvider.OutboundMessage;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class MetaCloudPayloadTest {

    private static MetaCloudWhatsAppProvider provider(String template, String otpTemplate) {
        return new MetaCloudWhatsAppProvider(new AppProperties.WhatsApp("META", "v27.0", "1", "t", null, null, "91",
                3, template, otpTemplate, "en"));
    }

    private static Map<?, ?> template(Map<String, Object> payload) {
        return (Map<?, ?>) payload.get("template");
    }

    @Test
    void generalTemplateCarriesTitleAndOneLineText() {
        var t = template(provider("general", "otp").payload(new OutboundMessage("919999999999",
                "Line one\nLine   two", "rent_reminder", "en", List.of("x"), "RENT_REMINDER")));

        assertThat(t.get("name")).isEqualTo("general");
        assertThat(t.get("components").toString()).contains("Rent reminder", "Line one Line two");
    }

    @Test
    void theHeadingNamesTheHostel() {
        var t = template(provider("general", "otp").payload(new OutboundMessage("919999999999",
                "body", "rent_reminder", "en", List.of("x"), "RENT_REMINDER", "Green View PG")));

        assertThat(t.get("components").toString()).contains("Green View PG - Rent reminder");
    }

    @Test
    void signInCodeGoesInTheBodyAndTheCopyButton() {
        var t = template(provider("general", "otp").payload(new OutboundMessage("919999999999",
                "123456 is your code", null, "en", List.of("123456"), WhatsAppService.OTP_TEMPLATE)));

        assertThat(t.get("name")).isEqualTo("otp");
        List<?> components = (List<?>) t.get("components");
        assertThat(components).hasSize(2);
        assertThat(components.get(0).toString()).contains("123456");
        assertThat(components.get(1).toString()).contains("123456");
    }

    @Test
    void withoutGeneralTemplatesThePerTypeTemplateIsUsed() {
        var t = template(provider("", "").payload(new OutboundMessage("919999999999", "body",
                "rent_reminder", "en", List.of("Asha"), "RENT_REMINDER")));

        assertThat(t.get("name")).isEqualTo("rent_reminder");
    }
}
