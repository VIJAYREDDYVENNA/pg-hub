package com.hostelmanagement.document;

import com.hostelmanagement.security.Permissions;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * The required-documents checklist, and who may change it.
 *
 * <p>Editing is {@code SETTINGS_MANAGE}, but an owner-wide line (no hostel) is owner-only: a manager
 * granted one hostel must not be able to impose a requirement across the whole account.
 */
class DocumentRequirementTest extends PaymentIntegrationTestBase {

    private Map<String, Object> req(Long hostelId, String label) {
        Map<String, Object> body = new HashMap<>();
        body.put("hostelId", hostelId);
        body.put("docType", "ID_PROOF");
        body.put("label", label);
        return body;
    }

    @Test
    @DisplayName("an owner sets a requirement for every hostel of the account")
    void ownerSetsAnAccountWideRequirement() throws Exception {
        var res = send(post("/api/document-requirements"), t.owner(), req(null, "Aadhaar card"));
        assertEquals(201, res.getResponse().getStatus(), res.getResponse().getContentAsString());
        assertTrue(body(res).get("hostelId").isNull());
        assertTrue(body(res).get("active").asBoolean());
    }

    @Test
    @DisplayName("a manager with SETTINGS_MANAGE may set one for their own hostel, but not for all of them")
    void managerIsConfinedToTheirHostels() throws Exception {
        var manager = makeUser(t, "MANAGER",
                Set.of(Permissions.RESIDENT_VIEW, Permissions.SETTINGS_MANAGE), t.hostelId());

        assertEquals(201, send(post("/api/document-requirements"), manager,
                req(t.hostelId(), "Police verification")).getResponse().getStatus());

        var allHostels = send(post("/api/document-requirements"), manager, req(null, "Aadhaar card"));
        assertEquals(403, allHostels.getResponse().getStatus(), "only the owner may set an account-wide line");

        var otherHostel = send(post("/api/document-requirements"), manager,
                req(t.hostel2Id(), "Aadhaar card"));
        assertEquals(404, otherHostel.getResponse().getStatus(), "no grant on hostel 2");
    }

    @Test
    @DisplayName("SETTINGS_MANAGE is required to change the checklist, RESIDENT_VIEW only to read it")
    void readingAndWritingNeedDifferentPermissions() throws Exception {
        send(post("/api/document-requirements"), t.owner(), req(null, "Aadhaar card"));

        // The shared manager fixture has RESIDENT_VIEW but no SETTINGS_MANAGE.
        assertEquals(200, send(get("/api/document-requirements"), t.manager(), null)
                .getResponse().getStatus());
        assertEquals(403, send(post("/api/document-requirements"), t.manager(), req(null, "Something"))
                .getResponse().getStatus());
    }

    @Test
    @DisplayName("a requirement is retired and restored rather than deleted")
    void retireAndRestore() throws Exception {
        long id = body(send(post("/api/document-requirements"), t.owner(), req(null, "Aadhaar card")))
                .get("id").asLong();

        assertEquals(false, body(send(post("/api/document-requirements/{id}/retire", id), t.owner(), null))
                .get("active").asBoolean());
        assertEquals(true, body(send(post("/api/document-requirements/{id}/restore", id), t.owner(), null))
                .get("active").asBoolean());

        // Still there, because document_requests rows point back at it.
        assertEquals(1, (long) jdbc.queryForObject(
                "SELECT COUNT(*) FROM document_requirements WHERE id = ?", Long.class, id));
    }

    @Test
    @DisplayName("filtering by hostel keeps the account-wide lines, which is what 'all hostels' means")
    void listForOneHostelIncludesAccountWideLines() throws Exception {
        send(post("/api/document-requirements"), t.owner(), req(null, "Aadhaar card"));
        send(post("/api/document-requirements"), t.owner(), req(t.hostel2Id(), "Police verification"));

        var forHostel1 = send(get("/api/document-requirements").param("hostelId", String.valueOf(t.hostelId())),
                t.owner(), null);
        assertEquals(1, body(forHostel1).size());
        assertEquals("Aadhaar card", body(forHostel1).get(0).get("label").asText());

        var all = send(get("/api/document-requirements"), t.owner(), null);
        assertEquals(2, body(all).size());
    }

    @Test
    @DisplayName("one owner cannot see or change another owner's checklist")
    void checklistsAreNotSharedBetweenOwners() throws Exception {
        long id = body(send(post("/api/document-requirements"), t.owner(), req(null, "Aadhaar card")))
                .get("id").asLong();

        var other = newTenant();
        assertEquals(0, body(send(get("/api/document-requirements"), other.owner(), null)).size());
        assertEquals(404, send(post("/api/document-requirements/{id}/retire", id), other.owner(), null)
                .getResponse().getStatus());
    }
}
