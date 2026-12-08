package com.clinique.pharmacie.common;

import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/** Page de résultats au format stable de l'API. */
public record PageResponse<T>(List<T> content, long total, int page, int size) {

    public static final int TAILLE_MAX = 100;

    public static <T> PageResponse<T> of(Page<T> page) {
        return new PageResponse<>(page.getContent(), page.getTotalElements(), page.getNumber(), page.getSize());
    }

    /** Pagination demandée par le client, taille bornée à {@value #TAILLE_MAX}. */
    public static Pageable pageable(int page, int size, Sort sort) {
        return PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), TAILLE_MAX), sort);
    }
}
