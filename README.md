# Pharmacie Centrale — Clinique chirurgicale

Application web de gestion de la pharmacie centrale (stock, réceptions, étiquettes) utilisée sur le réseau interne de la clinique.

- Conception : `docs/superpowers/specs/2026-12-08-pharmacie-centrale-design.md`
- Plan de réalisation : `docs/superpowers/plans/`

## Prérequis (développement)

- JDK 17
- Node.js 22

PostgreSQL n'a pas besoin d'être installé en développement : une base embarquée est lancée automatiquement.

## Lancer en développement

1. API (port 8080), base embarquée conservée dans `backend/.data/pg` :

   ```bash
   cd backend
   ./mvnw spring-boot:test-run
   ```

   Connexion initiale : `admin` / `admin`. Arrêter avec Ctrl+C (arrête aussi la base).

2. Interface (port 5173) :

   ```bash
   cd frontend
   npm run dev
   ```

   Ouvrir http://localhost:5173

## Tests

```bash
cd backend && ./mvnw test
cd frontend && npm test
```

## Changer les couleurs

Toutes les couleurs de l'interface sont dans un seul fichier : `frontend/src/theme/theme.css`.
