import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: {
    // En développement, l'API Spring Boot tourne sur le port 8080 (API_CIBLE pour en viser une autre).
    proxy: { '/api': process.env.API_CIBLE ?? 'http://localhost:8080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    // Toute la suite sous jsdom charge le poste : les tests qui saisissent au clavier dépassent les 5 s par défaut.
    testTimeout: 15_000,
  },
})
