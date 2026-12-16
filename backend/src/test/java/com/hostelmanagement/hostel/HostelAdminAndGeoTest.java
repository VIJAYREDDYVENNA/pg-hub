package com.hostelmanagement.hostel;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.security.AuthUser;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * The platform super admin setting an owner up with hostels, and the map coordinates that come with them.
 * Runs against the real security chain, so the tenant-isolation rules are exercised rather than assumed.
 */
class HostelAdminAndGeoTest extends PaymentIntegrationTestBase {

    private AuthUser superAdmin() {
        // Matches how the real principal is built: no ownerId, no PERM_ authorities, just the role.
        return new AuthUser(t.owner().userId(), null, "sa@test.dev", "Super Admin", Set.of("SUPER_ADMIN"), Set.of());
    }

    private Map<String, Object> hostelBody(Object... extra) {
        Map<String, Object> m = new HashMap<>();
        m.put("name", "H-" + UUID.randomUUID().toString().substring(0, 6));
        m.put("hostelType", "BOYS");
        m.put("address", "8-2-293, Road No. 12, Banjara Hills");
        m.put("city", "Hyderabad");
        m.put("state", "Telangana");
        m.put("pinCode", "500034");
        for (int i = 0; i < extra.length; i += 2) {
            m.put((String) extra[i], extra[i + 1]);
        }
        return m;
    }

    // ------------------------------------------------------------- super admin

    @Test
    void superAdmin_createsAHostelForAnOwner_andTheOwnerSeesItAsTheirOwn() throws Exception {
        MvcResult created = send(post("/api/admin/owners/{id}/hostels", t.ownerId()), superAdmin(), hostelBody());
        assertEquals(201, created.getResponse().getStatus(), created.getResponse().getContentAsString());
        long hostelId = body(created).get("id").asLong();

        assertEquals(t.ownerId(),
                jdbc.queryForObject("SELECT owner_id FROM hostels WHERE id = ?", Long.class, hostelId));

        // The owner reaches it through their own endpoints, with no extra grant needed.
        JsonNode mine = body(getAs(t.owner(), "/api/hostels/{id}", hostelId));
        assertEquals(hostelId, mine.get("id").asLong());
    }

    @Test
    void superAdmin_editsAndRemovesAnOwnersHostel() throws Exception {
        long hostelId = body(send(post("/api/admin/owners/{id}/hostels", t.ownerId()), superAdmin(), hostelBody())).get("id").asLong();

        MvcResult updated = send(put("/api/admin/hostels/{id}", hostelId), superAdmin(),
                hostelBody("name", "Renamed By Platform", "city", "Pune"));
        assertEquals(200, updated.getResponse().getStatus(), updated.getResponse().getContentAsString());
        assertEquals("Renamed By Platform", body(updated).get("name").asText());

        assertEquals(204, send(delete("/api/admin/hostels/{id}", hostelId), superAdmin(), null).getResponse().getStatus());
        assertNotNull(jdbc.queryForObject("SELECT deleted_at FROM hostels WHERE id = ?", java.sql.Timestamp.class, hostelId));
    }

    @Test
    void theHostelIsLoggedAgainstTheOwner_soItShowsInTheirActivity() throws Exception {
        long hostelId = body(send(post("/api/admin/owners/{id}/hostels", t.ownerId()), superAdmin(), hostelBody())).get("id").asLong();

        Map<String, Object> log = jdbc.queryForMap(
                "SELECT owner_id, details FROM audit_logs WHERE entity_type = 'HOSTEL' AND entity_id = ? AND action = 'HOSTEL_CREATED'",
                hostelId);
        assertEquals(t.ownerId(), ((Number) log.get("owner_id")).longValue());
        assertTrue(String.valueOf(log.get("details")).contains("platform administrator"),
                "the owner should be able to see the hostel was created for them");
    }

    @Test
    void anOwnerCannotReachThePlatformHostelEndpoints() throws Exception {
        assertEquals(403, send(post("/api/admin/owners/{id}/hostels", t.ownerId()), t.owner(), hostelBody())
                .getResponse().getStatus());
        assertEquals(403, send(put("/api/admin/hostels/{id}", t.hostelId()), t.owner(), hostelBody())
                .getResponse().getStatus());
    }

    @Test
    void oneOwnersHostelIsNeverVisibleToAnother() throws Exception {
        Tenant other = newTenant();
        // "Not found" rather than "forbidden", so hostel ids of other owners cannot be probed.
        assertEquals(404, getAs(other.owner(), "/api/hostels/{id}", t.hostelId()).getResponse().getStatus());
    }

    // -------------------------------------------------------------- map pin

    @Test
    void coordinatesAreStoredAndReturned() throws Exception {
        MvcResult created = send(post("/api/hostels"), t.owner(),
                hostelBody("latitude", "17.4156000", "longitude", "78.4347000"));
        assertEquals(201, created.getResponse().getStatus(), created.getResponse().getContentAsString());

        JsonNode h = body(created);
        assertEquals(0, new java.math.BigDecimal("17.4156000").compareTo(h.get("latitude").decimalValue()));
        assertEquals(0, new java.math.BigDecimal("78.4347000").compareTo(h.get("longitude").decimalValue()));
    }

    @Test
    void aHostelCanBeSavedWithNoPinAtAll() throws Exception {
        MvcResult created = send(post("/api/hostels"), t.owner(), hostelBody());
        assertEquals(201, created.getResponse().getStatus());
        assertTrue(body(created).get("latitude").isNull());
        assertTrue(body(created).get("longitude").isNull());
    }

    @Test
    void coordinatesOutsideTheRealWorldAreRejected() throws Exception {
        assertEquals(400, send(post("/api/hostels"), t.owner(), hostelBody("latitude", "91.0", "longitude", "10.0"))
                .getResponse().getStatus());
        assertEquals(400, send(post("/api/hostels"), t.owner(), hostelBody("latitude", "10.0", "longitude", "-181.0"))
                .getResponse().getStatus());
    }

    @Test
    void clearingThePinIsAllowed() throws Exception {
        long id = body(send(post("/api/hostels"), t.owner(), hostelBody("latitude", "17.4", "longitude", "78.4"))).get("id").asLong();

        JsonNode after = body(send(put("/api/hostels/{id}", id), t.owner(), hostelBody()));
        assertTrue(after.get("latitude").isNull());
        assertNull(jdbc.queryForObject("SELECT latitude FROM hostels WHERE id = ?", java.math.BigDecimal.class, id));
    }

    // --------------------------------------------------------------- gallery

    @Test
    void aNewHostelStartsWithAnEmptyGallery() throws Exception {
        JsonNode h = body(send(post("/api/hostels"), t.owner(), hostelBody()));
        assertTrue(h.get("images").isArray());
        assertEquals(0, h.get("images").size());
        assertTrue(h.get("imageUrl").isNull());
    }

    @Test
    void existingSinglePhotosWereCarriedIntoTheGalleryByTheMigration() {
        // V13 backfills hostel_images from hostels.image_file_id, so the two must never disagree.
        Integer mismatched = jdbc.queryForObject("""
                SELECT COUNT(*) FROM hostels h
                WHERE h.image_file_id IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM hostel_images i WHERE i.hostel_id = h.id AND i.file_id = h.image_file_id)""",
                Integer.class);
        assertEquals(0, mismatched);
    }
}
