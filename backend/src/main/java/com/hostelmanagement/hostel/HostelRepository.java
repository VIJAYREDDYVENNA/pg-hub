package com.hostelmanagement.hostel;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface HostelRepository extends JpaRepository<Hostel, Long> {

    List<Hostel> findByIdInAndDeletedAtIsNullOrderByNameAsc(Collection<Long> ids);

    /** Every hostel of one owner, regardless of who may access it. Super-admin use only. */
    List<Hostel> findByOwnerIdAndDeletedAtIsNullOrderByNameAsc(Long ownerId);

    Optional<Hostel> findByIdAndDeletedAtIsNull(Long id);
}
