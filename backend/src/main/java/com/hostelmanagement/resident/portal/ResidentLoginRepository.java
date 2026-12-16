package com.hostelmanagement.resident.portal;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ResidentLoginRepository extends JpaRepository<ResidentLogin, Long> {

    /**
     * Candidate logins for a sign-in. Deliberately not filtered by owner: the same number may belong to
     * residents of different owners (one person living in two PGs), and which of them is signing in is
     * only decided after the code has been verified.
     */
    List<ResidentLogin> findByMobileNormalizedAndAccessEnabledTrue(String mobileNormalized);

    List<ResidentLogin> findByMobileNormalized(String mobileNormalized);
}
