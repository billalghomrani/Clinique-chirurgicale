# Pharmacie Centrale — Clinique chirurgicale

Application web de gestion de la pharmacie centrale (stock, réceptions, étiquettes) utilisée sur le réseau interne de la clinique.

- Conception : `docs/superpowers/specs/2026-12-08-pharmacie-centrale-design.md`
- Plan de réalisation : `docs/superpowers/plans/`

- Guide d'utilisation en arabe : `docs/guide-utilisation-ar/guide.html` (PDF : `docs/guide-utilisation-ar.pdf`, à régénérer avec `python docs/guide-utilisation-ar/rendre_guide.py`, qui demande Edge et Playwright)

## Fonctions

| Domaine | Ce que fait l'application |
|---|---|
| Achats | Bons de demande aux fournisseurs, comparaison des tarifs, choix du fournisseur, suivi du reçu et du reste à recevoir |
| Réceptions | Saisie au scanner (DataMatrix GS1 ou code-barres), lots et péremptions, étiquettes pour les boîtes sans lot |
| Stock central | Stock par lot, mouvements tracés, blocage d'un lot, mise en quarantaine |
| Pharmacies des blocs | Demandes à la centrale, validation, préparation au scanner (FEFO), transfert, réception et écarts |
| Sorties | Remise au médecin, à l'infirmier(e), à la sage-femme ou au patient, retours du service, totaux par personne |
| Retours | Retours des pharmacies vers la centrale ; décision par lot : accepter, quarantaine, détruire, refuser |
| Inventaires | Inventaire complet ou par catégorie, comptage à l'aveugle ou au scanner, validation et régularisation par la centrale |
| Tableau de bord | Chiffres clés, courbes, consommation, ruptures, péremptions, non servi ; blocs à ajouter, retirer et réordonner, disposition enregistrée par utilisateur |
| Alertes et seuils | Ruptures, sous le seuil, péremptions, transferts non réceptionnés, écarts d'inventaire, lots bloqués ; seuils minimum et maximum par pharmacie, quantité suggérée |
| Traçabilité | Journal d'audit (avant / après) des demandes, validations, achats, réceptions, fiches et comptes, en lecture seule |
| Interface | Menu repliable, accès rapide à un écran avec Ctrl K, cloche des alertes |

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

Pour essayer l'interface construite (sans serveur de développement), lancer `npm run build` dans `frontend`, puis `./mvnw spring-boot:test-run` dans `backend` : l'application complète est servie sur http://localhost:8080.

## Mise en production

### Prérequis

- Un serveur du réseau de la clinique (Windows ou Linux) avec Java 17.
- PostgreSQL 18, avec une base `pharmacie` et un compte qui en est propriétaire :

  ```sql
  CREATE USER pharmacie WITH PASSWORD 'mot-de-passe-solide';
  CREATE DATABASE pharmacie OWNER pharmacie ENCODING 'UTF8';
  ```

  Les tables sont créées et mises à jour automatiquement au démarrage de l'application.

- Les variables d'environnement suivantes :

  | Variable | Rôle | Valeur par défaut |
  |---|---|---|
  | `PHARMA_DB_URL` | Adresse de la base | `jdbc:postgresql://localhost:5432/pharmacie` |
  | `PHARMA_DB_USER` | Compte PostgreSQL | `pharmacie` |
  | `PHARMA_DB_PASSWORD` | Mot de passe de ce compte | aucune |
  | `APP_ADMIN_INITIAL_PASSWORD` | Mot de passe du compte `admin`, créé au premier démarrage seulement (base vide) | aucune |

  `APP_ADMIN_INITIAL_PASSWORD` n'est lue que si la base ne contient encore aucun utilisateur ; sans elle, le premier démarrage s'arrête avec un message explicite. Une fois connecté, créer les comptes nominatifs dans **Paramètres → Utilisateurs**, puis retirer la variable.

### Construire

L'interface doit être construite **avant** le serveur : le paquet Java embarque le contenu de `frontend/dist`.

```bash
cd frontend
npm ci
npm run build

cd ../backend
./mvnw package
```

Sous Windows, utiliser `mvnw.cmd` à la place de `./mvnw`. Le résultat est un seul fichier : `backend/target/pharmacie-0.0.1-SNAPSHOT.jar`.

### Lancer

Exemple sous Windows (PowerShell) :

```powershell
$env:PHARMA_DB_URL = "jdbc:postgresql://localhost:5432/pharmacie"
$env:PHARMA_DB_USER = "pharmacie"
$env:PHARMA_DB_PASSWORD = "mot-de-passe-solide"
$env:APP_ADMIN_INITIAL_PASSWORD = "mot-de-passe-admin"   # premier démarrage seulement
java -jar pharmacie-0.0.1-SNAPSHOT.jar
```

L'application écoute sur le port 8080 : les postes de la clinique l'ouvrent à l'adresse `http://<nom-du-serveur>:8080` (autoriser ce port dans le pare-feu du serveur). Pour un autre port : `java -jar pharmacie-0.0.1-SNAPSHOT.jar --server.port=80`.

## Lecteur de codes-barres

- **Type de lecteur** : un lecteur 2D (imageur) est nécessaire pour lire les codes GS1 DataMatrix imprimés sur les boîtes de médicaments. Un lecteur laser ne lit que les codes linéaires (EAN-13, Code 128, HIBC).
- **Mode clavier** : configurer le lecteur en émulation clavier USB, avec la touche Entrée envoyée après chaque code.
- **Disposition du clavier** : régler le lecteur sur la même disposition que Windows (AZERTY français sur les postes de la clinique). Sinon, les caractères arrivent déformés (par exemple `&é"` au lieu de `123`) et le code est refusé.
- **Séparateur GS1** : régler le lecteur pour qu'il transmette le séparateur de groupe (GS, FNC1) sous la forme **Ctrl+]**. L'application le reconnaît ; sans lui, un numéro de lot suivi d'autres informations peut être mal découpé.
- **Vérification** : dans **Réceptions → Nouvelle réception**, scanner une boîte portant un DataMatrix : le numéro de lot et la date de péremption doivent se remplir seuls. Un code affiché comme illisible indique en général une disposition de clavier ou un séparateur GS mal réglés.

Les étiquettes s'impriment sur imprimante thermique (50 × 30 mm) ou sur planche A4 de 24 étiquettes (3 × 8) ; ces dimensions se règlent dans `backend/src/main/resources/application.yml` (`app.etiquettes`).

## Tests

```bash
cd backend && ./mvnw test
cd frontend && npm test
```

## Changer les couleurs

Toutes les couleurs de l'interface sont dans un seul fichier : `frontend/src/theme/theme.css`.
