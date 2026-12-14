package com.clinique.pharmacie.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;

/**
 * Sécurité : session côté serveur (cookie), protection CSRF pour application monopage,
 * API réservée aux utilisateurs connectés, interface (fichiers statiques) publique.
 */
@Configuration(proxyBeanMethods = false)
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, SecurityContextRepository contextRepository)
            throws Exception {
        http.csrf(csrf -> csrf.spa())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/auth/login", "/api/auth/csrf").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/etablissement", "/api/etablissement/logo").permitAll()
                        // Pharmacies satellites : uniquement ces chemins (le filtrage par pharmacie est fait
                        // dans les services des demandes) ; tout le reste de l'API est réservé à la centrale.
                        .requestMatchers("/api/auth/**", "/api/demandes/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/codes/decoder").authenticated()
                        .requestMatchers("/api/sorties/**").authenticated()
                        .requestMatchers("/api/retours/**").authenticated()
                        .requestMatchers("/api/inventaires/**").authenticated()
                        .requestMatchers("/api/alertes", "/api/tableau-de-bord", "/api/tableau-de-bord/**").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/seuils").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/personnel", "/api/categories").authenticated()
                        .requestMatchers("/api/ma-pharmacie/**").hasRole("SATELLITE")
                        .requestMatchers("/api/**").hasAnyRole("ADMIN", "PHARMACIEN", "PREPARATEUR", "CONSULTATION")
                        .anyRequest().permitAll())
                .exceptionHandling(e -> e.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .securityContext(s -> s.securityContextRepository(contextRepository))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        return http.build();
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(UserDetailsService userDetailsService, PasswordEncoder encoder) {
        var provider = new DaoAuthenticationProvider(userDetailsService);
        provider.setPasswordEncoder(encoder);
        return new ProviderManager(provider);
    }
}
