package com.hostelmanagement.resident.portal;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface ResidentOtpCodeRepository extends JpaRepository<ResidentOtpCode, Long> {

    Optional<ResidentOtpCode> findByChallengeId(String challengeId);

    /** Most recent challenge for a number, used to enforce the resend interval. */
    Optional<ResidentOtpCode> findFirstByMobileNormalizedOrderByCreatedAtDesc(String mobileNormalized);

    /** Challenges issued to a number in a window, used to enforce the hourly cap. */
    int countByMobileNormalizedAndCreatedAtAfter(String mobileNormalized, Instant since);

    /** Invalidates any outstanding challenge when a new one is issued or a sign-in succeeds. */
    @Modifying
    @Query("""
            UPDATE ResidentOtpCode c SET c.consumedAt = :now
             WHERE c.mobileNormalized = :mobile AND c.consumedAt IS NULL""")
    int consumeOutstanding(@Param("mobile") String mobileNormalized, @Param("now") Instant now);

    @Modifying
    @Query("DELETE FROM ResidentOtpCode c WHERE c.createdAt < :before")
    int deleteOlderThan(@Param("before") Instant before);
}
