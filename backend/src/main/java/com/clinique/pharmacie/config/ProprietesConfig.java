package com.clinique.pharmacie.config;

import com.clinique.pharmacie.etiquette.EtiquettesProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(EtiquettesProperties.class)
class ProprietesConfig {
}
