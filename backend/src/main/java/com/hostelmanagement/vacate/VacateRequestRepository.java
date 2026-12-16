package com.hostelmanagement.vacate;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface VacateRequestRepository extends JpaRepository<VacateRequest, Long> {

    Optional<VacateRequest> findByAdmissionIdAndStatus(Long admissionId, String status);

    List<VacateRequest> findByResidentIdOrderByIdDesc(Long residentId);

    /** Open requests for an admission, used to close them when the resident actually checks out. */
    @Query("SELECT v FROM VacateRequest v WHERE v.admissionId = :admissionId AND v.status IN ('PENDING', 'APPROVED')")
    List<VacateRequest> findOpenForAdmission(@Param("admissionId") Long admissionId);
}
