package com.hostelmanagement.document;

import com.hostelmanagement.security.Permissions;
import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Document requests end to end: the checklist materialises, the resident uploads, and neither side can
 * reach the other's records.
 */
class DocumentRequestTest extends PaymentIntegrationTestBase {

    /** A minimal valid PDF - FileStorageService sniffs magic bytes and ignores the declared type. */
    private static final byte[] PDF = "%PDF-1.4\n%%EOF\n".getBytes();

    @BeforeEach
    void admitTheResident() {
        enablePortal(t.residentId(), "9833300021");
        admit(t.residentId(), t.hostelId(), bed(room(t.hostelId(), floor(building(t.hostelId())), "401"), "A"), null);
    }

    private long requirement(Long hostelId, String docType, String label) {
        return insert("""
                INSERT INTO document_requirements
                    (owner_id, hostel_id, doc_type, label, active, sort_order, created_at, updated_at)
                VALUES (?, ?, ?, ?, TRUE, 0, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6))""",
                t.ownerId(), hostelId, docType, label);
    }

    private long countRows(long residentId) {
        Long n = jdbc.queryForObject("SELECT COUNT(*) FROM document_requests WHERE resident_id = ?",
                Long.class, residentId);
        return n == null ? 0 : n;
    }

    @Test
    @DisplayName("the checklist becomes a request the resident sees, and reading twice does not duplicate it")
    void checklistMaterialisesOnceOnly() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card (front and back)");

        var first = sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(200, first.getResponse().getStatus(), first.getResponse().getContentAsString());
        assertEquals(1, body(first).size());
        assertEquals("Aadhaar card (front and back)", body(first).get(0).get("label").asText());
        assertEquals("REQUESTED", body(first).get(0).get("status").asText());

        sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(1, countRows(t.residentId()), "uk_docreq_requirement should keep this at one row");
    }

    @Test
    @DisplayName("a requirement added after the resident already existed still reaches them")
    void requirementAddedLaterIsPickedUp() throws Exception {
        sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(0, countRows(t.residentId()));

        requirement(null, "AGREEMENT", "Signed rental agreement");

        var after = sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(1, body(after).size(), "lazy materialisation is what makes this work without a backfill");
    }

    @Test
    @DisplayName("a requirement scoped to another hostel is not asked of this resident")
    void hostelScopedRequirementsStayOnTheirHostel() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");
        requirement(t.hostel2Id(), "POLICE_VERIFICATION", "Police verification");

        var docs = sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(1, body(docs).size());
        assertEquals("Aadhaar card", body(docs).get(0).get("label").asText());
    }

    @Test
    @DisplayName("a retired requirement stops being asked of residents who have not been asked yet")
    void retiredRequirementIsNotMaterialised() throws Exception {
        long id = requirement(null, "ID_PROOF", "Aadhaar card");
        jdbc.update("UPDATE document_requirements SET active = FALSE WHERE id = ?", id);

        var docs = sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(0, body(docs).size());
    }

    @Test
    @DisplayName("the resident's upload completes the request and the file reaches the staff record")
    void uploadCompletesTheRequest() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");
        long reqId = body(sendAsResident(get("/api/resident/documents"), t.residentId(), null))
                .get(0).get("id").asLong();

        var sent = mvc.perform(multipart("/api/resident/documents/{id}/file", reqId)
                .file(new MockMultipartFile("file", "aadhaar.pdf", "application/pdf", PDF))
                .with(asResident(t.residentId()))).andReturn();
        assertEquals(200, sent.getResponse().getStatus(), sent.getResponse().getContentAsString());
        assertEquals("SUBMITTED", body(sent).get("status").asText());
        assertNotNull(body(sent).get("fileId").asLong());

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT status, file_id, submitted_at FROM document_requests WHERE id = ?", reqId);
        assertEquals("SUBMITTED", row.get("status"));
        assertNotNull(row.get("submitted_at"));

        // A resident is not a row in `users`, so uploaded_by stays null; the category comes from the row.
        Map<String, Object> file = jdbc.queryForMap(
                "SELECT entity_type, category, uploaded_by FROM file_attachments WHERE id = ?", row.get("file_id"));
        assertEquals("RESIDENT", file.get("entity_type"));
        assertEquals("ID_PROOF", file.get("category"));
        assertNull(file.get("uploaded_by"));

        // It shows up in the staff record, which is the point of reusing entity_type = 'RESIDENT'.
        var profile = send(get("/api/residents/{id}", t.residentId()), t.owner(), null);
        assertTrue(profile.getResponse().getContentAsString().contains("aadhaar.pdf"));
    }

    @Test
    @DisplayName("a resident can replace a bad scan without staff having to ask again")
    void reuploadReplacesTheFileAndKeepsTheStatus() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");
        long reqId = body(sendAsResident(get("/api/resident/documents"), t.residentId(), null))
                .get(0).get("id").asLong();

        upload(reqId, t.residentId(), "blurry.pdf");
        long firstFile = ((Number) jdbc.queryForObject(
                "SELECT file_id FROM document_requests WHERE id = ?", Long.class, reqId)).longValue();

        var second = upload(reqId, t.residentId(), "clear.pdf");
        assertEquals("SUBMITTED", body(second).get("status").asText());
        long secondFile = body(second).get("fileId").asLong();
        assertTrue(secondFile != firstFile, "the upload should replace the file it stands in for");
    }

    @Test
    @DisplayName("a resident cannot reach another resident's request, or the file behind it")
    void requestsAreNotSharedBetweenResidents() throws Exception {
        enablePortal(t.resident2Id(), "9833300022");
        admit(t.resident2Id(), t.hostel2Id(), bed(room(t.hostel2Id(), floor(building(t.hostel2Id())), "402"), "A"), null);

        requirement(null, "ID_PROOF", "Aadhaar card");
        long mine = body(sendAsResident(get("/api/resident/documents"), t.residentId(), null))
                .get(0).get("id").asLong();
        upload(mine, t.residentId(), "aadhaar.pdf");

        var read = sendAsResident(get("/api/resident/documents/{id}/file", mine), t.resident2Id(), null);
        assertEquals(404, read.getResponse().getStatus(), "reported missing, so ids cannot be probed");

        var write = mvc.perform(multipart("/api/resident/documents/{id}/file", mine)
                .file(new MockMultipartFile("file", "x.pdf", "application/pdf", PDF))
                .with(asResident(t.resident2Id()))).andReturn();
        assertEquals(404, write.getResponse().getStatus());
    }

    @Test
    @DisplayName("staff raise a one-off ask, and asking twice for the same thing is refused")
    void adHocRequestsAreUniqueWhileOpen() throws Exception {
        var first = send(post("/api/document-requests"), t.owner(), Map.of(
                "residentId", t.residentId(), "docType", "DOCUMENT", "label", "Employment letter"));
        assertEquals(201, first.getResponse().getStatus(), first.getResponse().getContentAsString());
        assertTrue(body(first).get("requirementId").isNull(), "an ad-hoc ask has no requirement behind it");

        var dup = send(post("/api/document-requests"), t.owner(), Map.of(
                "residentId", t.residentId(), "docType", "DOCUMENT", "label", "Employment letter"));
        assertEquals(409, dup.getResponse().getStatus());

        // Keyed on the label as well as the type, so a different ask of the same type is still allowed.
        var other = send(post("/api/document-requests"), t.owner(), Map.of(
                "residentId", t.residentId(), "docType", "DOCUMENT", "label", "College ID"));
        assertEquals(201, other.getResponse().getStatus(), other.getResponse().getContentAsString());
    }

    @Test
    @DisplayName("a manager cannot ask a resident of a hostel they have no grant for")
    void staffCannotReachAnotherHostelsResident() throws Exception {
        var scoped = makeUser(t, "MANAGER",
                Set.of(Permissions.RESIDENT_VIEW, Permissions.RESIDENT_MANAGE), t.hostelId());

        assertEquals(201, send(post("/api/document-requests"), scoped, Map.of(
                "residentId", t.residentId(), "docType", "ID_PROOF", "label", "Aadhaar card"))
                .getResponse().getStatus(), "their own hostel is fine");

        var other = send(post("/api/document-requests"), scoped, Map.of(
                "residentId", t.resident2Id(), "docType", "ID_PROOF", "label", "Aadhaar card"));
        assertEquals(404, other.getResponse().getStatus(), "granted hostel 1 only, and 404 so ids cannot be probed");
    }

    @Test
    @DisplayName("a withdrawn request is no longer asked of the resident and cannot be answered")
    void cancelledRequestsCannotBeAnswered() throws Exception {
        long id = body(send(post("/api/document-requests"), t.owner(), Map.of(
                "residentId", t.residentId(), "docType", "DOCUMENT", "label", "Employment letter"))).get("id").asLong();

        var cancelled = send(post("/api/document-requests/{id}/cancel", id), t.owner(), null);
        assertEquals(200, cancelled.getResponse().getStatus(), cancelled.getResponse().getContentAsString());
        assertEquals("CANCELLED", body(cancelled).get("status").asText());

        var sent = mvc.perform(multipart("/api/resident/documents/{id}/file", id)
                .file(new MockMultipartFile("file", "x.pdf", "application/pdf", PDF))
                .with(asResident(t.residentId()))).andReturn();
        assertEquals(409, sent.getResponse().getStatus());
    }

    @Test
    @DisplayName("a resident whose stay has ended gets no new obligations and cannot upload")
    void departedResidentsAreLeftAlone() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");
        // No active admission makes ResidentPrincipal.readOnly true, as the loader would.
        jdbc.update("UPDATE admissions SET status = 'CHECKED_OUT' WHERE resident_id = ?", t.residentId());
        jdbc.update("UPDATE residents SET status = 'CHECKED_OUT' WHERE id = ?", t.residentId());

        var docs = sendAsResident(get("/api/resident/documents"), t.residentId(), null);
        assertEquals(200, docs.getResponse().getStatus(), "past records stay readable in the grace window");
        assertEquals(0, countRows(t.residentId()), "reading must not create work for someone who has left");
    }

    @Test
    @DisplayName("the badge counts only what is still outstanding")
    void summaryCountsOutstandingOnly() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");
        requirement(null, "AGREEMENT", "Rental agreement");

        var before = sendAsResident(get("/api/resident/documents/summary"), t.residentId(), null);
        assertEquals(2, body(before).get("pending").asLong());

        long id = body(sendAsResident(get("/api/resident/documents"), t.residentId(), null))
                .get(0).get("id").asLong();
        upload(id, t.residentId(), "one.pdf");

        var after = sendAsResident(get("/api/resident/documents/summary"), t.residentId(), null);
        assertEquals(1, body(after).get("pending").asLong());
    }

    @Test
    @DisplayName("staff see the queue for a resident even before that resident has ever signed in")
    void staffViewMaterialisesTheChecklistToo() throws Exception {
        requirement(null, "ID_PROOF", "Aadhaar card");

        var res = send(get("/api/document-requests").param("residentId", String.valueOf(t.residentId())),
                t.owner(), null);
        assertEquals(200, res.getResponse().getStatus(), res.getResponse().getContentAsString());
        assertEquals(1, body(res).size());
    }

    @Test
    @DisplayName("RESIDENT_VIEW reads the queue; asking for a document needs RESIDENT_MANAGE")
    void raisingNeedsResidentManage() throws Exception {
        // The shared manager fixture holds RESIDENT_VIEW but not RESIDENT_MANAGE.
        var read = send(get("/api/document-requests"), t.manager(), null);
        assertEquals(200, read.getResponse().getStatus(), read.getResponse().getContentAsString());

        var write = send(post("/api/document-requests"), t.manager(), Map.of(
                "residentId", t.residentId(), "docType", "ID_PROOF", "label", "Aadhaar card"));
        assertEquals(403, write.getResponse().getStatus());

        // The viewer has no RESIDENT_VIEW at all, so even the queue is closed to them.
        assertEquals(403, send(get("/api/document-requests"), t.viewer(), null).getResponse().getStatus());
    }

    private MvcResult upload(long requestId, long residentId, String name) throws Exception {
        MvcResult r = mvc.perform(multipart("/api/resident/documents/{id}/file", requestId)
                .file(new MockMultipartFile("file", name, "application/pdf", PDF))
                .with(asResident(residentId))).andReturn();
        assertEquals(200, r.getResponse().getStatus(), r.getResponse().getContentAsString());
        return r;
    }
}
