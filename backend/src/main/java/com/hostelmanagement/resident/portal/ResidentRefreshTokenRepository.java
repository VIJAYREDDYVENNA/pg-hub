package com.hostelmanagement.resident.portal;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface ResidentRefreshTokenRepository extends JpaRepository<ResidentRefreshToken, Long> {

    Optional<ResidentRefreshToken> findByTokenHash(String tokenHash);

    @Modifying
    @Query("""
            UPDATE ResidentRefreshToken t SET t.revokedAt = :now
             WHERE t.residentId = :residentId AND t.revokedAt IS NULL""")
    int revokeAllForResident(@Param("residentId") Long residentId, @Param("now") Instant now);

    @Modifying
    @Query("UPDATE ResidentRefreshToken t SET t.expiresAt = :now WHERE t.revokedAt IS NULL AND t.expiresAt > :now")
    int expireAll(@Param("now") Instant now);
}
