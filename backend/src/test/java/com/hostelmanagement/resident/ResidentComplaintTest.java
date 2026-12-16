package com.hostelmanagement.resident;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Complaints raised by residents, which until now could only be typed in by staff. */
class ResidentComplaintTest extends PaymentIntegrationTestBase {

    private long roomId;
    private long bedId;

    @BeforeEach
    void admitTheResident() {
        enablePortal(t.residentId(), "9833300011");
        roomId = room(t.hostelId(), floor(building(t.hostelId())), "301");
        bedId = bed(roomId, "A");
        admit(t.residentId(), t.hostelId(), bedId, null);
    }

    @Test
    @DisplayName("a resident's complaint lands in the hostel's maintenance queue against their own bed")
    void complaintReachesStaffWithTheRightLocation() throws Exception {
        var created = sendAsResident(post("/api/resident/complaints"), t.residentId(),
                Map.of("title", "Fan not working", "description", "Stopped last night",
                        "category", "Electrical", "priority", "HIGH"));
        assertEquals(201, created.getResponse().getStatus(), created.getResponse().getContentAsString());
        long id = body(created).get("id").asLong();

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT hostel_id, room_id, bed_id, reported_by, reported_by_resident_id, status, blocks_availability "
                        + "FROM maintenance_requests WHERE id = ?", id);
        assertEquals(t.hostelId(), ((Number) row.get("hostel_id")).longValue());
        assertEquals(roomId, ((Number) row.get("room_id")).longValue());
        assertEquals(bedId, ((Number) row.get("bed_id")).longValue());
        assertEquals(t.residentId(), ((Number) row.get("reported_by_resident_id")).longValue());
        assertNull(row.get("reported_by"), "a resident-raised row has no staff reporter");
        assertEquals("OPEN", row.get("status"));
        assertEquals(Boolean.FALSE, row.get("blocks_availability"),
                "a resident must not be able to take a bed out of service");

        // Staff see it, and can tell who raised it.
        JsonNode list = body(send(get("/api/maintenance?hostelId=" + t.hostelId()), t.owner(), null));
        JsonNode mine = list.get("content").get(0);
        assertEquals("Fan not working", mine.get("title").asText());
        assertTrue(mine.get("raisedByResident").asBoolean());
        assertFalse(mine.get("reportedByName").asText().isBlank(), "the resident's name should be shown");
    }

    @Test
    @DisplayName("the room and bed come from the stay, not from what the resident sends")
    void locationCannotBeForged() throws Exception {
        long otherRoom = room(t.hostel2Id(), floor(building(t.hostel2Id())), "999");
        Map<String, Object> forged = new HashMap<>();
        forged.put("title", "Trying another room");
        forged.put("priority", "MEDIUM");
        forged.put("hostelId", t.hostel2Id());
        forged.put("roomId", otherRoom);

        long id = body(sendAsResident(post("/api/resident/complaints"), t.residentId(), forged))
                .get("id").asLong();

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT hostel_id, room_id FROM maintenance_requests WHERE id = ?", id);
        assertEquals(t.hostelId(), ((Number) row.get("hostel_id")).longValue());
        assertEquals(roomId, ((Number) row.get("room_id")).longValue());
    }

    @Test
    @DisplayName("a resident cannot mark their own complaint URGENT")
    void priorityIsCapped() throws Exception {
        // URGENT is not in the accepted set, so validation refuses it outright.
        assertEquals(400, sendAsResident(post("/api/resident/complaints"), t.residentId(),
                Map.of("title", "Everything is broken", "priority", "URGENT")).getResponse().getStatus());
    }

    @Test
    @DisplayName("residents see their own complaints, without the hostel's cost or staffing details")
    void residentViewHidesInternalFields() throws Exception {
        long id = body(sendAsResident(post("/api/resident/complaints"), t.residentId(),
                Map.of("title", "Tap dripping", "priority", "LOW"))).get("id").asLong();
        jdbc.update("UPDATE maintenance_requests SET estimated_cost = 500, actual_cost = 450 WHERE id = ?", id);

        JsonNode mine = body(sendAsResident(get("/api/resident/complaints"), t.residentId(), null));
        assertEquals(1, mine.size());
        JsonNode c = mine.get(0);
        assertNull(c.get("estimatedCost"));
        assertNull(c.get("actualCost"));
        assertNull(c.get("assignedStaffId"));
        assertEquals("Tap dripping", c.get("title").asText());
    }

    @Test
    @DisplayName("a resident cannot see another resident's complaint")
    void complaintsAreNotSharedBetweenResidents() throws Exception {
        sendAsResident(post("/api/resident/complaints"), t.residentId(),
                Map.of("title", "Mine only", "priority", "LOW"));

        enablePortal(t.resident2Id(), "9833300022");
        JsonNode theirs = body(sendAsResident(get("/api/resident/complaints"), t.resident2Id(), null));
        assertEquals(0, theirs.size());
    }
}
