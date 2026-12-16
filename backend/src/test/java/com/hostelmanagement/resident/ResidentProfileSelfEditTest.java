package com.hostelmanagement.resident;

import com.hostelmanagement.support.PaymentIntegrationTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/** A resident correcting their own contact details, which until now only staff could do. */
class ResidentProfileSelfEditTest extends PaymentIntegrationTestBase {

    /** A 1x1 PNG; FileStorageService sniffs magic bytes and ignores the declared type. */
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A,
            0, 0, 0, 0x0D, 'I', 'H', 'D', 'R'};
    private static final byte[] PDF = "%PDF-1.4\n%%EOF\n".getBytes();

    @BeforeEach
    void admitTheResident() {
        enablePortal(t.residentId(), "9833300031");
        admit(t.residentId(), t.hostelId(), bed(room(t.hostelId(), floor(building(t.hostelId())), "501"), "A"), null);
    }

    private Map<String, Object> validProfile() {
        Map<String, Object> body = new HashMap<>();
        body.put("email", "asha@example.com");
        body.put("alternateMobile", "9876500011");
        body.put("address", "12 Main Road, Hyderabad");
        body.put("gender", "FEMALE");
        body.put("occupation", "Software engineer");
        body.put("emergencyContactName", "Ravi Rao");
        body.put("emergencyContactPhone", "9876500022");
        body.put("guardianName", "Lakshmi Rao");
        body.put("guardianPhone", "9876500033");
        body.put("guardianRelation", "Mother");
        return body;
    }

    @Test
    @DisplayName("a resident saves their own contact details and reads them straight back")
    void residentUpdatesTheirOwnDetails() throws Exception {
        var res = sendAsResident(put("/api/resident/profile"), t.residentId(), validProfile());
        assertEquals(200, res.getResponse().getStatus(), res.getResponse().getContentAsString());
        assertEquals("asha@example.com", body(res).get("email").asText());
        assertEquals("Mother", body(res).get("guardianRelation").asText());

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT email, address, guardian_name, occupation FROM residents WHERE id = ?", t.residentId());
        assertEquals("asha@example.com", row.get("email"));
        assertEquals("12 Main Road, Hyderabad", row.get("address"));
        assertEquals("Lakshmi Rao", row.get("guardian_name"));

        var read = sendAsResident(get("/api/resident/profile"), t.residentId(), null);
        assertEquals("Software engineer", body(read).get("occupation").asText());
    }

    @Test
    @DisplayName("the name, mobile and ID number a resident sends are ignored")
    void identityFieldsAreNotWritable() throws Exception {
        Map<String, Object> before = jdbc.queryForMap(
                "SELECT full_name, mobile, id_document_type, id_document_number FROM residents WHERE id = ?",
                t.residentId());

        Map<String, Object> body = validProfile();
        body.put("fullName", "Someone Else");
        body.put("mobile", "9999900000");
        body.put("idDocumentType", "PASSPORT");
        body.put("idDocumentNumber", "Z1234567");
        body.put("status", "INACTIVE");
        body.put("hostelId", t.hostel2Id());
        body.put("whatsappOptIn", true);

        var res = sendAsResident(put("/api/resident/profile"), t.residentId(), body);
        assertEquals(200, res.getResponse().getStatus(), res.getResponse().getContentAsString());

        Map<String, Object> after = jdbc.queryForMap("""
                SELECT full_name, mobile, id_document_type, id_document_number, status, hostel_id, whatsapp_opt_in
                  FROM residents WHERE id = ?""", t.residentId());
        assertEquals(before.get("full_name"), after.get("full_name"));
        assertEquals(before.get("mobile"), after.get("mobile"), "the mobile is the portal login key");
        assertEquals(before.get("id_document_type"), after.get("id_document_type"));
        assertEquals(before.get("id_document_number"), after.get("id_document_number"));
        assertEquals("ACTIVE", after.get("status"));
        assertEquals(((Number) t.hostelId()).longValue(), ((Number) after.get("hostel_id")).longValue());
        assertEquals(Boolean.FALSE, after.get("whatsapp_opt_in"));
    }

    @Test
    @DisplayName("an emptied field clears the column rather than storing an empty string")
    void blankingAFieldClearsIt() throws Exception {
        sendAsResident(put("/api/resident/profile"), t.residentId(), validProfile());

        Map<String, Object> body = validProfile();
        body.put("email", "");
        body.put("guardianName", "   ");
        sendAsResident(put("/api/resident/profile"), t.residentId(), body);

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT email, guardian_name FROM residents WHERE id = ?", t.residentId());
        assertNull(row.get("email"));
        assertNull(row.get("guardian_name"));
    }

    @Test
    @DisplayName("a made-up gender is refused rather than stored")
    void genderIsConstrainedToTheKnownValues() throws Exception {
        Map<String, Object> body = validProfile();
        body.put("gender", "ROBOT");
        sendAsResident(put("/api/resident/profile"), t.residentId(), body);

        assertNull(jdbc.queryForObject("SELECT gender FROM residents WHERE id = ?", String.class, t.residentId()),
                "an unknown value leaves the column as it was");
    }

    @Test
    @DisplayName("bad input comes back as field errors, not a 500")
    void validationIsReported() throws Exception {
        Map<String, Object> body = validProfile();
        body.put("email", "not-an-email");
        body.put("guardianPhone", "12");

        var res = sendAsResident(put("/api/resident/profile"), t.residentId(), body);
        assertEquals(400, res.getResponse().getStatus());
        assertTrue(res.getResponse().getContentAsString().contains("fieldErrors"),
                res.getResponse().getContentAsString());
    }

    @Test
    @DisplayName("a resident whose stay has ended can still read their details but not change them")
    void graceWindowIsReadOnly() throws Exception {
        jdbc.update("UPDATE admissions SET status = 'CHECKED_OUT' WHERE resident_id = ?", t.residentId());

        assertEquals(200, sendAsResident(get("/api/resident/profile"), t.residentId(), null)
                .getResponse().getStatus());
        assertEquals(403, sendAsResident(put("/api/resident/profile"), t.residentId(), validProfile())
                .getResponse().getStatus());
    }

    @Test
    @DisplayName("a resident sets their own photo, and it is served back from the portal")
    void photoUploadAndServe() throws Exception {
        var up = mvc.perform(multipart("/api/resident/photo")
                .file(new MockMultipartFile("file", "me.png", "image/png", PNG))
                .with(asResident(t.residentId()))).andReturn();
        assertEquals(200, up.getResponse().getStatus(), up.getResponse().getContentAsString());
        assertEquals("/api/resident/photo", body(up).get("photoUrl").asText());

        Long fileId = jdbc.queryForObject("SELECT photo_file_id FROM residents WHERE id = ?",
                Long.class, t.residentId());
        assertNotNull(fileId);
        // A resident is not a row in `users`, so uploaded_by is deliberately null.
        assertNull(jdbc.queryForMap("SELECT uploaded_by FROM file_attachments WHERE id = ?", fileId)
                .get("uploaded_by"));

        // The URL that ResidentPortalService.stay() has always returned now actually resolves.
        var served = sendAsResident(get("/api/resident/photo"), t.residentId(), null);
        assertEquals(200, served.getResponse().getStatus());
        assertEquals("image/png", served.getResponse().getContentType());
        assertEquals("nosniff", served.getResponse().getHeader("X-Content-Type-Options"));
    }

    @Test
    @DisplayName("a PDF is refused as a photo")
    void photoMustBeAnImage() throws Exception {
        var res = mvc.perform(multipart("/api/resident/photo")
                .file(new MockMultipartFile("file", "scan.pdf", "application/pdf", PDF))
                .with(asResident(t.residentId()))).andReturn();
        assertEquals(400, res.getResponse().getStatus());
    }

    @Test
    @DisplayName("a resident with no photo gets a clean 404, not a broken image")
    void missingPhotoIsNotFound() throws Exception {
        assertEquals(404, sendAsResident(get("/api/resident/photo"), t.residentId(), null)
                .getResponse().getStatus());
    }
}
