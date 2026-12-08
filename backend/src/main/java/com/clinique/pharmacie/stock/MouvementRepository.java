package com.clinique.pharmacie.stock;

import org.springframework.data.jpa.repository.JpaRepository;

interface MouvementRepository extends JpaRepository<Mouvement, Long> {
}
