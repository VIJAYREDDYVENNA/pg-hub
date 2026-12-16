package com.hostelmanagement.document;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface DocumentRequestRepository extends JpaRepository<DocumentRequest, Long> {

    List<DocumentRequest> findByResidentIdOrderByIdDesc(Long residentId);

    long countByResidentIdAndStatus(Long residentId, String status);
}
