package com.hostelmanagement.document;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface DocumentRequestRepository extends JpaRepository<DocumentRequest, Long> {

    List<DocumentRequest> findByResidentIdOrderByIdDesc(Long residentId);

    long countByResidentIdAndStatus(Long residentId, String status);

    @Modifying
    @Query("update DocumentRequest d set d.hostelId = :hostelId where d.residentId = :residentId")
    void moveToHostel(@Param("residentId") Long residentId, @Param("hostelId") Long hostelId);
}
