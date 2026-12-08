package com.duckutils.common.dto.response;

import java.util.List;

import org.springframework.data.domain.Page;

import lombok.Data;

@Data
public class PageResponseDto<T> {
    private List<T> content;
    private int currentPage;
    private int totalPages;
    private int numberOfItems;
    private long totalItems;
    private int pageSize;

    public PageResponseDto(
            List<T> content,
            int currentPage,
            int totalPages,
            int numberOfItems,
            long totalItems,
            int pageSize
    ) {
        this.content = content;
        this.currentPage = currentPage;
        this.totalPages = totalPages;
        this.numberOfItems = numberOfItems;
        this.totalItems = totalItems;
        this.pageSize = pageSize;
    }

    public static <T> PageResponseDto<T> from(Page<T> page) {
        return new PageResponseDto<>(
                page.getContent(),
                page.getNumber(),
                page.getTotalPages(),
                page.getNumberOfElements(),
                page.getTotalElements(),
                page.getSize());
    }
}