package com.hostelmanagement.hostel;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface HostelImageRepository extends JpaRepository<HostelImage, Long> {

    List<HostelImage> findByHostelIdOrderBySortOrderAscIdAsc(Long hostelId);

    List<HostelImage> findByHostelIdInOrderBySortOrderAscIdAsc(Collection<Long> hostelIds);

    Optional<HostelImage> findByIdAndHostelId(Long id, Long hostelId);

    long countByHostelId(Long hostelId);
}
