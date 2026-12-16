package com.hostelmanagement.room;

import com.fasterxml.jackson.databind.JsonNode;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** Adding a whole floor's rooms in one call, which is how the room dialog now works. */
class BulkRoomCreationTest extends PaymentIntegrationTestBase {

    private long floorId() {
        return floor(building(t.hostelId()));
    }

    private Map<String, Object> spec(String number, int beds) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("roomNumber", number);
        m.put("roomType", beds == 1 ? "Single" : beds + " Sharing");
        m.put("totalBeds", beds);
        m.put("monthlyRentPerBed", 5000);
        m.put("securityDeposit", 1000);
        m.put("status", "AVAILABLE");
        return m;
    }

    private MvcResult bulk(long floorId, List<Map<String, Object>> rooms) throws Exception {
        return send(post("/api/rooms/bulk"), t.owner(), Map.of("floorId", floorId, "rooms", rooms));
    }

    private int roomCount(long floorId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM rooms WHERE floor_id = ? AND deleted_at IS NULL",
                Integer.class, floorId);
    }

    @Test
    void awholeFloorIsCreatedInOneCall_eachRoomWithItsBeds() throws Exception {
        long floorId = floorId();
        MvcResult result = bulk(floorId, List.of(spec("101", 2), spec("102", 3), spec("103", 4)));
        assertEquals(201, result.getResponse().getStatus(), result.getResponse().getContentAsString());

        JsonNode rooms = body(result);
        assertEquals(3, rooms.size());
        assertEquals(3, roomCount(floorId));

        int beds = jdbc.queryForObject("""
                SELECT COUNT(*) FROM beds b JOIN rooms r ON r.id = b.room_id
                WHERE r.floor_id = ? AND b.deleted_at IS NULL""", Integer.class, floorId);
        assertEquals(9, beds, "2 + 3 + 4 beds");

        // Beds keep the A, B, C labelling the single-room path uses.
        List<String> labels = jdbc.queryForList("""
                SELECT b.bed_label FROM beds b JOIN rooms r ON r.id = b.room_id
                WHERE r.floor_id = ? AND r.room_number = '102' ORDER BY b.bed_label""", String.class, floorId);
        assertEquals(List.of("A", "B", "C"), labels);
    }

    @Test
    void roomsAreOrderedAsTheyWereListed() throws Exception {
        long floorId = floorId();
        bulk(floorId, List.of(spec("201", 1), spec("202", 1), spec("203", 1)));

        List<String> order = jdbc.queryForList(
                "SELECT room_number FROM rooms WHERE floor_id = ? AND deleted_at IS NULL ORDER BY sort_order",
                String.class, floorId);
        assertEquals(List.of("201", "202", "203"), order);
    }

    @Test
    void aDuplicateInsideTheBatchIsRejectedBeforeAnythingIsCreated() throws Exception {
        long floorId = floorId();
        MvcResult result = bulk(floorId, List.of(spec("101", 2), spec("102", 2), spec("101", 2)));

        assertEquals(400, result.getResponse().getStatus());
        assertTrue(result.getResponse().getContentAsString().contains("101"));
        assertEquals(0, roomCount(floorId), "nothing should be left behind");
    }

    @Test
    void clashingWithARoomAlreadyOnTheFloor_leavesTheFloorUntouched() throws Exception {
        long floorId = floorId();
        bulk(floorId, List.of(spec("101", 2)));
        assertEquals(1, roomCount(floorId));

        MvcResult result = bulk(floorId, List.of(spec("102", 2), spec("101", 2)));
        assertEquals(409, result.getResponse().getStatus());
        // 102 came first and would have been created had the batch not been atomic.
        assertEquals(1, roomCount(floorId));
    }

    @Test
    void exceedingTheBedLimitCreatesNoRoomsAtAll() throws Exception {
        long floorId = floorId();
        // The tenant is on ENTERPRISE; squeeze the per-hostel bed allowance so the batch cannot fit.
        jdbc.update("UPDATE owner_subscriptions SET custom_max_beds_per_hostel = 5 WHERE owner_id = ?", t.ownerId());

        MvcResult result = bulk(floorId, List.of(spec("101", 3), spec("102", 3)));
        assertEquals(403, result.getResponse().getStatus(), result.getResponse().getContentAsString());
        assertEquals(0, roomCount(floorId), "the limit is checked for the whole batch up front");
    }

    @Test
    void anEmptyBatchIsRejected() throws Exception {
        assertEquals(400, bulk(floorId(), List.of()).getResponse().getStatus());
    }

    @Test
    void aBatchLargerThanTheMaximumIsRejected() throws Exception {
        long floorId = floorId();
        List<Map<String, Object>> rooms = new ArrayList<>();
        for (int i = 0; i < RoomService.MAX_ROOMS_PER_BATCH + 1; i++) {
            rooms.add(spec("R" + i, 1));
        }
        assertEquals(400, bulk(floorId, rooms).getResponse().getStatus());
        assertEquals(0, roomCount(floorId));
    }

    @Test
    void aUserWithoutRoomManagePermissionCannotAddRooms() throws Exception {
        long floorId = floorId();
        // The viewer holds HOSTEL_VIEW and PAYMENT_VIEW only.
        assertEquals(403, send(post("/api/rooms/bulk"), t.viewer(),
                Map.of("floorId", floorId, "rooms", List.of(spec("101", 2)))).getResponse().getStatus());
        assertEquals(0, roomCount(floorId));
    }

    @Test
    void roomsCannotBeAddedToAnotherOwnersFloor() throws Exception {
        Tenant other = newTenant();
        long theirFloor = floor(building(other.hostelId()));

        MvcResult result = bulk(theirFloor, List.of(spec("101", 2)));
        assertEquals(404, result.getResponse().getStatus(), "another owner's floor must read as not found");
        assertEquals(0, roomCount(theirFloor));
    }
}
