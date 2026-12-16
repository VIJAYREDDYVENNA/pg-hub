package com.hostelmanagement.common;

import org.springframework.data.domain.Page;

import java.util.List;
import java.util.function.Function;

public record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages) {

    static final int MAX_SIZE = 200;

    /**
     * One page of a list that is already in memory. Used where the unpaged response is what the web app
     * expects, so paging is offered alongside it rather than replacing it.
     */
    public static <T> PageResponse<T> slice(List<T> all, int page, int size) {
        int pageSize = Math.min(Math.max(size, 1), MAX_SIZE);
        int number = Math.max(page, 0);
        int from = (int) Math.min((long) number * pageSize, all.size());
        int to = Math.min(from + pageSize, all.size());
        return new PageResponse<>(List.copyOf(all.subList(from, to)), number, pageSize, all.size(),
                (int) Math.ceil(all.size() / (double) pageSize));
    }

    public static <E, T> PageResponse<T> of(Page<E> page, Function<E, T> mapper) {
        return new PageResponse<>(page.getContent().stream().map(mapper).toList(),
                page.getNumber(), page.getSize(), page.getTotalElements(), page.getTotalPages());
    }
}
