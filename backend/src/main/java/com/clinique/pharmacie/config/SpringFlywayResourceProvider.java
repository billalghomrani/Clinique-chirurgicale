package com.clinique.pharmacie.config;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.charset.Charset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;

import org.flywaydb.core.api.Location;
import org.flywaydb.core.api.ResourceProvider;
import org.flywaydb.core.api.resource.LoadableResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/** Fournit à Flyway les scripts des emplacements « classpath: » trouvés par Spring. */
final class SpringFlywayResourceProvider implements ResourceProvider {

    private final List<LoadableResource> ressources = new ArrayList<>();

    SpringFlywayResourceProvider(ClassLoader classLoader, Location[] locations, Charset encoding) {
        var resolver = new PathMatchingResourcePatternResolver(classLoader);
        for (Location location : locations) {
            if (!location.isClassPath()) {
                continue;
            }
            String racine = location.getRootPath();
            try {
                for (Resource r : resolver.getResources("classpath*:" + racine + "/**/*")) {
                    if (r.isReadable() && r.getFilename() != null) {
                        ressources.add(new Script(r, racine, cheminRelatif(r, racine), encoding));
                    }
                }
            } catch (IOException e) {
                throw new UncheckedIOException("Lecture des migrations impossible : " + racine, e);
            }
        }
    }

    private static String cheminRelatif(Resource r, String racine) throws IOException {
        String url = r.getURL().toString();
        int debut = url.lastIndexOf("/" + racine + "/");
        return debut < 0 ? r.getFilename() : url.substring(debut + racine.length() + 2);
    }

    @Override
    public LoadableResource getResource(String name) {
        return ressources.stream().filter(r -> r.getRelativePath().equals(name)).findFirst().orElse(null);
    }

    @Override
    public Collection<LoadableResource> getResources(String prefix, String[] suffixes) {
        return ressources.stream()
                .filter(r -> r.getFilename().startsWith(prefix))
                .filter(r -> Arrays.stream(suffixes).anyMatch(s -> r.getFilename().endsWith(s)))
                .toList();
    }

    private static final class Script extends LoadableResource {
        private final Resource ressource;
        private final String racine;
        private final String relatif;
        private final Charset encodage;

        Script(Resource ressource, String racine, String relatif, Charset encodage) {
            this.ressource = ressource;
            this.racine = racine;
            this.relatif = relatif;
            this.encodage = encodage;
        }

        @Override
        public Reader read() {
            try {
                return new BufferedReader(new InputStreamReader(ressource.getInputStream(), encodage));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        @Override
        public String getAbsolutePath() {
            return racine + "/" + relatif;
        }

        @Override
        public String getAbsolutePathOnDisk() {
            try {
                return ressource.getURL().toString();
            } catch (IOException e) {
                return getAbsolutePath();
            }
        }

        @Override
        public String getFilename() {
            return ressource.getFilename();
        }

        @Override
        public String getRelativePath() {
            return relatif;
        }
    }
}
