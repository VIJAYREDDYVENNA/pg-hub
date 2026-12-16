package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** The development sign-in with the switch on — what a developer actually gets in the dev profile. */
@TestPropertySource(properties = "app.resident-portal.dev-login=true")
class ResidentDevLoginEnabledTest extends PaymentIntegrationTestBase {

    private JsonNode devResidents() throws Exception {
        var result = mvc.perform(get("/api/resident/auth/dev/residents").with(freshIp())).andReturn();
        assertEquals(200, result.getResponse().getStatus());
        return body(result);
    }

    /**
     * The listing is deliberately not scoped to an owner — there is no signed-in account to scope it by —
     * so tests look for their own resident rather than counting rows, since the schema is shared.
     */
    private JsonNode listed(long residentId) throws Exception {
        for (JsonNode r : devResidents()) {
            if (r.get("residentId").asLong() == residentId) {
                return r;
            }
        }
        return null;
    }

    @Test
    @DisplayName("only residents a supervisor has granted access to can be signed in as")
    void theListFollowsTheAccessGrant() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "401"), "A");
        admit(t.residentId(), t.hostelId(), bedId, null);

        // This resident has not been granted access, so they cannot be picked: the supervisor's step is
        // still part of the flow, it is only the code that this skips.
        assertNull(listed(t.residentId()));

        enablePortal(t.residentId(), "9855500011");
        JsonNode mine = listed(t.residentId());
        assertNotNull(mine, "once access is granted they become selectable");
        assertEquals("401", mine.get("roomNumber").asText());
        assertFalse(mine.get("readOnly").asBoolean());
    }

    @Test
    @DisplayName("signing in that way gives a working resident session")
    void signInWorksAndTheSessionIsUsable() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "402"), "A");
        admit(t.residentId(), t.hostelId(), bedId, null);
        enablePortal(t.residentId(), "9855500022");

        var signIn = mvc.perform(post("/api/resident/auth/dev/sign-in").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("residentId", t.residentId())))).andReturn();
        assertEquals(200, signIn.getResponse().getStatus(), signIn.getResponse().getContentAsString());

        JsonNode session = body(signIn);
        assertNotNull(session.get("accessToken").asText());
        assertEquals("RESIDENT", session.get("resident").get("roles").get(0).asText());
        assertTrue(signIn.getResponse().getHeader("Set-Cookie").contains("hms_resident_refresh"),
                "the refresh cookie should be set exactly as a real sign-in would");
        assertTrue(signIn.getResponse().getHeader("Set-Cookie").contains("/api/resident/auth"),
                "and scoped to the resident sign-in path");
    }

    @Test
    @DisplayName("it cannot sign in as a resident whose access was withdrawn")
    void withdrawnAccessIsStillRefused() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "403"), "A");
        admit(t.residentId(), t.hostelId(), bedId, null);
        enablePortal(t.residentId(), "9855500033");
        jdbc.update("UPDATE resident_logins SET access_enabled = FALSE WHERE resident_id = ?", t.residentId());

        var result = mvc.perform(post("/api/resident/auth/dev/sign-in").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("residentId", t.residentId())))).andReturn();
        assertEquals(401, result.getResponse().getStatus(),
                "the shortcut must not be able to grant what the real path would refuse");
    }

    @Test
    @DisplayName("it cannot sign in as a resident of a suspended owner account")
    void suspendedOwnerIsStillRefused() throws Exception {
        long bedId = bed(room(t.hostelId(), floor(building(t.hostelId())), "404"), "A");
        admit(t.residentId(), t.hostelId(), bedId, null);
        enablePortal(t.residentId(), "9855500044");
        jdbc.update("UPDATE owners SET status = 'SUSPENDED' WHERE id = ?", t.ownerId());

        var result = mvc.perform(post("/api/resident/auth/dev/sign-in").with(freshIp())
                .contentType("application/json")
                .content(json.writeValueAsString(Map.of("residentId", t.residentId())))).andReturn();
        assertEquals(401, result.getResponse().getStatus());
        assertNull(listed(t.residentId()), "nor should they be listed");
    }
}
