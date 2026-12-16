package com.hostelmanagement.hostel;

import com.hostelmanagement.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

/**
 * One photo of a hostel. The bytes live in file_attachments like every other upload; this row only records
 * that the file belongs to a hostel and where it sits in the gallery.
 */
@Getter
@Setter
@Entity
@Table(name = "hostel_images")
public class HostelImage extends BaseEntity {

    @Column(name = "hostel_id", nullable = false)
    private Long hostelId;

    @Column(name = "file_id", nullable = false)
    private Long fileId;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
}
