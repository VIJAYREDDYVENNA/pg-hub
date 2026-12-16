package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/** Paging applies only when asked for: the web app still receives plain lists. */
class PaginationTest extends PaymentIntegrationTestBase {

    private JsonNode fetch(String path) throws Exception {
        return json.readTree(sendAsResident(get(path), t.residentId(), null).getResponse().getContentAsString());
    }

    @Test
    @DisplayName("resident lists stay arrays without page, and become pages with it")
    void pagedOnlyWhenAsked() throws Exception {
        long bed = bed(room(t.hostelId(), floor(building(t.hostelId())), "621"), "A");
        admit(t.residentId(), t.hostelId(), bed, null);
        enablePortal(t.residentId(), "9866600099");

        for (String path : new String[]{"/api/resident/invoices", "/api/resident/payments",
                "/api/resident/complaints", "/api/resident/documents", "/api/resident/announcements",
                "/api/resident/vacate-requests"}) {
            assertTrue(fetch(path).isArray(), path);
            JsonNode page = fetch(path + "?page=0&size=1");
            assertTrue(page.path("content").isArray(), path);
            assertEquals(1, page.path("size").asInt(), path);
            assertTrue(fetch(path + "?page=99").path("content").isEmpty(), path);
        }
    }
}
