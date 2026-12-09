# Pharmacie Centrale — Plan 2: Achats (identité, tarifs, bon de demande, réception liée) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The central pharmacy shows the establishment's identity and logo colors, records supplier delivery delays and indicative prices, creates a *bon de demande* with a typed BC number, compares suppliers by price and delay before printing an A4 document without prices, and links each scanned reception to its bon so ordered / received / remaining quantities are known.

**Architecture:** Extends plan 1's Spring Boot + React app. New backend packages: `etablissement` (single-row identity + logo), `document` (A4 PDF building blocks: Arabic shaping, embedded font, header), `achat` (bons de demande, supplier suggestion, bon PDF). `fournisseur` gains a delay and indicative prices; `reception` gains an optional link to a bon. Frontend gets the logo palette, an Établissement settings screen, a supplier detail page with tarifs, the bons screens (list, editor, detail, supplier choice with PDF preview) and the bon panel in the reception screen. Creating a bon from the dashboard's "Bientôt en rupture" list (spec §6.1) comes with plan 5; the API here already accepts a bon with its lines.

**Tech Stack:** As plan 1 (Java 17, Spring Boot 4.2.0, PostgreSQL 18, Flyway, PDFBox 3.0.8, React 19 + Vite + TanStack Query + react-router 7 + i18next + Vitest). One new backend dependency: `com.ibm.icu:icu4j:77.1` (Arabic shaping and bidi). No new frontend dependency.

**Spec:** `docs/superpowers/specs/2026-12-09-achats-satellites-tableau-de-bord-design.md` (Arabic), sections 5, 6, 9, 10, 13, 14. Visual targets: `docs/superpowers/specs/2026-12-09-maquettes/maquette-bon-de-demande.png`. Plan 1 (`docs/superpowers/plans/2026-12-08-pharmacie-centrale-plan-1-socle-reception.md`) still describes the existing code. Executors read the spec; plans 3–5 (satellites, sorties, tableau de bord) are out of scope here.

## Global Constraints

- Every Global Constraint of plan 1 still holds (versions, Flyway-only schema, `ddl-auto=validate`, ProblemDetail `code` + `fr.json` `erreurs.<CODE>`, fixed test clock `2026-12-08T10:00 Africa/Algiers`, `StockService.enregistrer` is the only stock writer, i18n for every UI string, colors only in `theme.css`, CSS logical properties only, DZD/date formatting).
- New migrations are `V7__etablissement.sql`, `V8__tarifs_fournisseurs.sql`, `V9__bons_demande.sql`. Never edit V1–V6.
- Work on branch `plan-2-achats`. One commit (or more) per task, message `feat(<scope>): …` ending with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Roles (spec §10): établissement writes = `ADMIN`. Bons de demande writes (create, edit, choose supplier, validate, cancel, close) and tarifs/délai writes = `PHARMACIEN`. Reception (with or without a bon) = `PHARMACIEN`, `PREPARATEUR`. Reads = any authenticated user. `GET /api/etablissement` and `GET /api/etablissement/logo` are public (login screen).
- **No price is ever printed on the bon de demande** (spec §2 failure criterion): columns PU HT, Montant HT, TVA %, the totals frame and the amount-in-words line stay empty. Prices and totals appear on screen only.
- The BC number is typed by the user (e.g. `BC-046-2026`), normalized `strip()` + `toUpperCase(Locale.ROOT)`, required, unique. The app never generates it.
- The establishment's Arabic name must print correctly in PDFs: letters joined, right to left. Technique (spec §15, developer's call): ICU4J `ArabicShaping` + `Bidi`, font `Amiri-Bold.ttf` embedded as `PDType0Font` (SIL OFL 1.1). Any PDF text containing Arabic letters (U+0600–U+06FF) goes through this path; other text uses Helvetica as in plan 1.
- Palette from the logo (spec §5.3): primary `#0A6AA6`, sidebar `#0C3B5E`, logo blue `#0098DA` for decoration, focus and charts only (never text), logo red `#ED3237` nowhere in the UI (the logo image only). Danger stays the existing status red.
- Quantities compare in base units (`unite_base`). A bon line stores `mode` (BOITE default, or UNITE), `quantite` and `quantite_unites`.
- Exact French copy fixed by the spec: `Enregistrer`, `Choisir le fournisseur`, `Valider et imprimer`, `Le moins cher`, `Le plus rapide`, `estimation partielle`, `Prix inconnu`, `Délai inconnu`, `Choisir un autre fournisseur`, `Sans bon (achat urgent)`, `Commandé`, `Déjà reçu`, `Reçu maintenant`, `Reste`, `Hors bon`, `Clôturer le reste`, `Délai de livraison habituel (jours)`, `Tarifs indicatifs`, `Dernier prix réel`; statuses `Brouillon`, `Envoyé`, `Reçu partiellement`, `Reçu`, `Clôturé`, `Annulé`; suggestion columns `Fournisseur`, `Produits couverts`, `Total estimé`, `Délai moyen`, `Dernière livraison`. PDF copy in Task 7.
- Visual work (Tasks 8–12): follow the `frontend-design` skill within the existing design system; after each UI task, capture screenshots of the changed screens (Playwright + Edge against the dev runner) for the owner.

## Review Focus

1. **The same BC number typed differently** (`bc-046-2026 `, `BC-046-2026`) → treated as one number: the second bon is refused with `BON_NUMERO_EXISTE`. Test: Task 4 `numeroDejaUtiliseQuelleQueSoitLaCasse`.
2. **A supplier with partial price data looks cheapest** because its missing lines are not in its total → `Le moins cher` / `Le plus rapide` are awarded only among suppliers with the highest coverage, and any supplier with lines without price is flagged `partiel`. Test: Task 6 `moinsCherParmiCouvertureMax`.
3. **A reception linked to a stale bon** (other supplier, or a bon closed/cancelled/still a draft in another tab) → refused (`BON_AUTRE_FOURNISSEUR`, `BON_NON_RECEPTIONNABLE`), nothing persisted. Tests: Task 5 `bonAutreFournisseurRefuse`, `bonClotureRefuse`.
4. **Over-delivery or several receptions on one bon** → status `RECU`, `resteUnites` never negative, `recuUnites` is the true total. Test: Task 5 `surLivraisonResteZero`.
5. **Logo upload of the owner's original file** (5134×5120 PNG, several MB) or a non-image renamed `.png` → the image is accepted and stored downscaled (longest side 600 px); a non-image is refused with `LOGO_INVALIDE`. Tests: Task 1 `logoRedimensionne`, `logoInvalide`.

---

### Task 1: Établissement (identity, logo) — backend

**Files:**
- Create: `backend/src/main/resources/db/migration/V7__etablissement.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/etablissement/{Etablissement,EtablissementRepository,EtablissementService,EtablissementController,Identite}.java`
- Create: `backend/src/main/resources/etablissement/logo-defaut.png`
- Modify: `backend/src/main/java/com/clinique/pharmacie/config/SecurityConfig.java` (public GETs)
- Modify: `backend/src/main/java/com/clinique/pharmacie/web/ApiExceptionHandler.java` (`codePour`: 413 → `FICHIER_TROP_GRAND`)
- Modify: `backend/src/main/resources/application.yml` (`spring.servlet.multipart.max-file-size: 10MB`, `max-request-size: 10MB`)
- Test: `backend/src/test/java/com/clinique/pharmacie/etablissement/EtablissementIntegrationTest.java`, `backend/src/test/java/com/clinique/pharmacie/web/ApiExceptionHandlerTest.java` (add a case)

**Interfaces:**
- Produces:
  - `EtablissementService.lire(): EtablissementResponse`
  - `EtablissementService.identite(): Identite`, where `public record Identite(String nomFr, String nomAr, String nomCourt, String activite, String adresse, String telephones, String email, String registreCommerce, String nif, String nis, String article, String rib, byte[] logoPng)`. Tasks 2 and 7 print from it. `logoPng` is the uploaded logo, or the default one.
  - `GET /api/etablissement` (public) → `EtablissementResponse{nomFr, nomAr, nomCourt, activite, adresse, telephones, email, registreCommerce, nif, nis, article, rib, logoVersion}`
  - `PUT /api/etablissement` (ADMIN) `EtablissementRequest{same fields without logoVersion}` → `EtablissementResponse`. Validation: `nomFr` `@NotBlank @Size(max=200)`, `nomAr` `@NotBlank @Size(max=200)`, `nomCourt` `@NotBlank @Size(max=60)`, `email` `@Email @Size(max=120)` optional, others optional `@Size` per the column lengths. Blank optional fields are stored as null.
  - `GET /api/etablissement/logo` (public) → `image/png`, header `Cache-Control: no-cache`. The frontend busts the cache with `?v=<logoVersion>`.
  - `PUT /api/etablissement/logo` (ADMIN), multipart field `fichier` → `EtablissementResponse` with `logoVersion` + 1.
- Rules:
  - Single row, `id = 1`.
  - Logo upload:
    - Decode with `ImageIO.read`. `null` or an exception → 400 `LOGO_INVALIDE`.
    - Scale so the longest side is ≤ 600 px, keeping the aspect ratio and the alpha channel (`TYPE_INT_ARGB`, bicubic). Store it as PNG.
    - Smaller images are stored unchanged (re-encoded as PNG).
  - Map `byte[] logo` to `bytea` with a plain `byte[]` field. Do not use `@Lob`, which maps to `oid` on PostgreSQL.
  - The default logo is the classpath resource `etablissement/logo-defaut.png`.

- [ ] **Step 1: Migration and default logo**

`V7__etablissement.sql`: table `etablissement` with these columns:
- `id smallint primary key check (id = 1)`
- `nom_fr varchar(200) not null`, `nom_ar varchar(200) not null`, `nom_court varchar(60) not null`
- `activite varchar(200)`, `adresse varchar(300)`, `telephones varchar(200)`, `email varchar(120)`
- `registre_commerce varchar(60)`, `nif varchar(40)`, `nis varchar(40)`, `article varchar(40)`, `rib varchar(60)`
- `logo bytea`, `logo_version integer not null default 0`, `modifie_le timestamptz not null default now()`

Then insert the row with the spec §5.1 values:

| Column | Value |
|---|---|
| `nom_fr` | `Etablissement Hospitalier Rose des Sables` |
| `nom_ar` | `المؤسسة الاستشفائية وردة الرمال` |
| `nom_court` | `Rose des Sables` |
| `activite` | `Médico-Chirurgicale – Gynéco-Obstétrique` |
| `adresse` | `Cité El Wiam, Laghouat` |
| `telephones` | `020 774 329 / 020 773 777 / 020 773 060 – Mob. 0697 69 79 38` |
| `email` | `cliniquerosedessables@gmail.com` |
| `registre_commerce` | `19/B/0923824-00/03` |
| `nif` | `001903092382429` |
| `nis` | `001903019002750` |
| `article` | `03011261291` |
| `rib` | `00100301030000110903` |
| `logo` | `null` |

Default logo: copy `C:/Users/cnas/AppData/Local/Temp/claude/s/280643584700/scratchpad/maquettes/logo.png` (a 480 px crop of the owner's logo) to `backend/src/main/resources/etablissement/logo-defaut.png`. If the scratchpad was cleared, downscale the original instead: `C:/Users/cnas/.claude/uploads/a1354f76-66d4-4a29-b13e-51857e1ae4d5/09ce4dad-image.png`, to 480 px wide.

- [ ] **Step 2: Failing tests** (`EtablissementIntegrationTest`)
- `lectureSansConnexion`: GET `/api/etablissement` with no user → 200, `$.nomCourt == "Rose des Sables"`, `$.nif == "001903092382429"`, `$.logoVersion == 0`.
- `logoParDefautSansConnexion`: GET `/api/etablissement/logo` with no user → 200, content type `image/png`, the first 8 bytes are the PNG signature.
- `adminModifie`: PUT as admin with `adresse` changed → 200 with the new `adresse`. Then GET returns it.
- `pharmacienNePeutPasModifier`: PUT as pharmacien → 403.
- `nomArabeObligatoire`: PUT with `nomAr: " "` → 400 `VALIDATION`.
- `logoRedimensionne` (Review Focus 5): multipart PUT as admin of a generated 2000×1000 ARGB PNG → 200, `logoVersion == 1`. GET logo → decodes to 600×300.
- `logoInvalide` (Review Focus 5): multipart PUT of bytes `"pas une image"` named `logo.png` → 400 `LOGO_INVALIDE`.
- `ApiExceptionHandlerTest`: a handler that throws `new MaxUploadSizeExceededException(10)` → 413 with `code == "FICHIER_TROP_GRAND"`. Follow the file's existing pattern.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='EtablissementIntegrationTest,ApiExceptionHandlerTest'`
Expected: compilation failure or failing assertions (no `etablissement` package yet).

- [ ] **Step 4: Implement** per Interfaces. In `SecurityConfig`, add `.requestMatchers(HttpMethod.GET, "/api/etablissement", "/api/etablissement/logo").permitAll()` before `/api/**`.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS, all tests green.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(etablissement): identité de l'établissement, logo et accès public en lecture"
```

---

### Task 2: A4 document building blocks: Arabic text, embedded font, header

**Files:**
- Modify: `backend/pom.xml` (add `com.ibm.icu:icu4j:77.1`)
- Create: `backend/src/main/resources/fonts/Amiri-Bold.ttf` (copy of `C:/Windows/Fonts/Amiri-Bold.ttf`) and `backend/src/main/resources/fonts/OFL-Amiri.txt` (SIL Open Font License 1.1 text with the line `Copyright 2010-2022 The Amiri Project Authors (https://github.com/aliftype/amiri)`)
- Create: `backend/src/main/java/com/clinique/pharmacie/document/{TexteArabe,PolicesPdf,EnteteDocument}.java`
- Move: `etiquette/PdfText.java` → `document/PdfText.java`, made `public`, with public static methods. Update `EtiquetteService` imports and move `PdfTextTest` to the `document` test package.
- Test: `backend/src/test/java/com/clinique/pharmacie/document/{TexteArabeTest,EnteteDocumentTest}.java`

**Interfaces:**
- Consumes: `Identite` (Task 1).
- Produces:
  - `TexteArabe.contientArabe(String s): boolean`: true if any code point is in U+0600–U+06FF.
  - `TexteArabe.visuel(String logique): String`: text in drawing order, left to right, for `showText`.
    - `null` or blank input → `""`.
    - Implementation: `new ArabicShaping(ArabicShaping.LETTERS_SHAPE | ArabicShaping.TEXT_DIRECTION_LOGICAL | ArabicShaping.LENGTH_GROW_SHRINK).shape(s)`, then `new Bidi(shaped, Bidi.RTL)` and `writeReordered(Bidi.DO_MIRRORING)` (ICU classes).
  - `PolicesPdf.arabe(PDDocument doc): PDFont`: Amiri-Bold loaded with `PDType0Font.load(doc, stream, true)`, cached per document by the caller.
  - `PolicesPdf.normale()` / `PolicesPdf.grasse()`: Helvetica and Helvetica-Bold (Standard 14).
  - `PolicesPdf.ecrire(PDPageContentStream cs, PDDocument doc, String texte, float taille, boolean gras, float x, float y)`:
    - If `contientArabe(texte)`: draws `visuel(texte)` in the Arabic font.
    - Otherwise: draws `PdfText.sanitize(texte, font)` in Helvetica or Helvetica-Bold.
    - `largeur(...)` is the companion that measures the same way, for right alignment.
  - `EnteteDocument.MARGE = 36f`.
  - `EnteteDocument.dessiner(PDDocument doc, PDPageContentStream cs, PDRectangle page, Identite id): float`. It draws the header and returns the y just below the blue rule. Layout, as in the mockup:
    - Logo at the top left, height 64 pt.
    - `nomFr`, bold 13 pt, to the right of the logo, and `activite`, 9 pt, under it.
    - `nomAr`, 14 pt, right-aligned on the right margin.
    - A 1.5 pt rule in logo blue `#0098DA` across the content width.

- [ ] **Step 1: Failing tests**
- `TexteArabeTest.lettresLieesEtInversees`: `visuel("بب")` equals `"\uFE90\uFE91"` (final beh, then initial beh, in drawing order).
- `TexteArabeTest.nomEntierMisEnForme`: `visuel("المؤسسة الاستشفائية وردة الرمال")` contains no code point in U+0621–U+064A, since every letter becomes a presentation form.
- `TexteArabeTest.texteMixte`: `visuel("Bloc 1 جراحة")` contains `"Bloc 1"` unchanged, and its first character is a presentation form (U+FE70–U+FEFF).
- `TexteArabeTest.videOuNul`: `visuel(null)` and `visuel("  ")` both return `""`.
- `TexteArabeTest.policeSaitEcrireLeNom`: `PolicesPdf.arabe(new PDDocument()).encode(visuel(<nom arabe seeded in V7>))` does not throw. If it throws for Amiri-Bold, switch the font file to `C:/Windows/Fonts/DejaVuSans-Bold.ttf` (license: Bitstream Vera/DejaVu, redistributable), rename the license file, and record a ledger ruling.
- `EnteteDocumentTest.enteteContientNomsEtLogo`: one A4 page drawn with an `Identite` fixture (the V7 values plus a small generated PNG) → `PDFTextStripper` text contains `Etablissement Hospitalier Rose des Sables` and `Médico-Chirurgicale`. The page resources hold one image XObject, and one font whose name contains `Amiri`.

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='TexteArabeTest,EnteteDocumentTest,PdfTextTest'`
Expected: compilation failure (`document` package missing).

- [ ] **Step 3: Implement** per Interfaces (dependency, font files, classes, move of `PdfText`).

- [ ] **Step 4: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS (label tests still green after the move).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(document): texte arabe lié et de droite à gauche, police embarquée et en-tête A4"
```

---

### Task 3: Supplier delivery delay and indicative prices — backend

**Files:**
- Create: `backend/src/main/resources/db/migration/V8__tarifs_fournisseurs.sql`
- Modify: `fournisseur/{Fournisseur,FournisseurService}.java` (delay field)
- Create: `fournisseur/{TarifIndicatif,TarifIndicatifRepository,TarifService,TarifController,HistoriquePrix}.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/fournisseur/{FournisseurIntegrationTest (add cases),TarifIntegrationTest}.java`

**Interfaces:**
- Consumes: plan 1 receptions (`reception`, `ligne_reception`), `ProduitRepository`, `Clock`.
- Produces:
  - `FournisseurRequest` and `FournisseurResponse` gain a last component, `Integer delaiHabituelJours` (`@Min(0) @Max(365)`, nullable).
  - `GET /api/fournisseurs/{id}` → `FournisseurResponse` (404 `FOURNISSEUR_INTROUVABLE`). Task 9's detail page uses it.
  - `HistoriquePrix.derniersPrixUnitaires(Collection<Long> produitIds): Map<FournisseurProduit, DernierPrix>`:
    - Records: `public record FournisseurProduit(long fournisseurId, long produitId)` and `public record DernierPrix(BigDecimal prixUnitaire, LocalDate date)`.
    - Scope: across all suppliers. For each pair, the latest reception line, ordered by `r.date_reception desc, r.id desc, l.id desc`.
    - `prixUnitaire` is per base unit (`ligne_reception.prix_achat_unitaire`).
    - Task 6 reuses it.
  - `GET /api/fournisseurs/{id}/tarifs` → `List<TarifResponse{produitId, produitCode, produitNom, unitesParBoite, prixBoite, modifieLe, dernierPrixReelBoite, dernierPrixReelDate}>`:
    - Sorted by `produitNom`.
    - `dernierPrixReelBoite = prixUnitaire × unitesParBoite`, scale 2, HALF_UP. It and `dernierPrixReelDate` are null when there is no reception.
  - `PUT /api/fournisseurs/{id}/tarifs/{produitId}` (PHARMACIEN) `{prixBoite}` (`@NotNull @DecimalMin("0") @Digits(integer=10, fraction=2)`) → `TarifResponse`. It is an upsert, and `modifieLe` comes from the `Clock`.
  - `DELETE /api/fournisseurs/{id}/tarifs/{produitId}` (PHARMACIEN) → 204, also when the tarif does not exist.
- Rules: an unknown supplier → 404 `FOURNISSEUR_INTROUVABLE`. An unknown product → 404 `PRODUIT_INTROUVABLE`.

- [ ] **Step 1: Migration**

```sql
alter table fournisseur add column delai_habituel_jours integer check (delai_habituel_jours between 0 and 365);
create table tarif_indicatif (
    id             bigserial primary key,
    fournisseur_id bigint not null references fournisseur (id),
    produit_id     bigint not null references produit (id),
    prix_boite     numeric(14, 2) not null check (prix_boite >= 0),
    modifie_le     timestamptz not null,
    unique (fournisseur_id, produit_id)
);
```

- [ ] **Step 2: Failing tests**
- `FournisseurIntegrationTest.delaiHabituelEnregistre`: create with `"delaiHabituelJours":5` → `$.delaiHabituelJours == 5`. Create with `400` → 400 `VALIDATION`.
- `FournisseurIntegrationTest.detailFournisseur`: GET `/api/fournisseurs/{id}` → 200 with `$.nom`. Unknown id → 404 `FOURNISSEUR_INTROUVABLE`.
- `TarifIntegrationTest.ajouterPuisModifierTarif`: PUT `1200.00`, then PUT `1150` → GET has 1 row with `prixBoite == 1150.0` and `modifieLe` on 2026-12-08.
- `TarifIntegrationTest.dernierPrixReel`:
  - Setup: a product with `unitesParBoite=10`, and two receptions from this supplier through `ReceptionService.creer`:
    - 2026-11-01: BOITE at `100.00`.
    - 2026-12-01: BOITE at `130.00`.
  - Expected: `dernierPrixReelBoite == 130.0`, `dernierPrixReelDate == "2026-12-01"`.
- `TarifIntegrationTest.supprimerTarif`: DELETE → 204, then GET → empty list.
- `TarifIntegrationTest.preparateurNePeutPasModifier`: PUT as préparateur → 403.
- `TarifIntegrationTest.produitInconnu`: PUT on product 999999 → 404 `PRODUIT_INTROUVABLE`.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='FournisseurIntegrationTest,TarifIntegrationTest'`
Expected: failures (unknown field, 404 on the tarif routes).

- [ ] **Step 4: Implement** per Interfaces. Update `Fixtures.fournisseur(...)` for the new `FournisseurRequest` arity.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(fournisseurs): délai de livraison habituel, tarifs indicatifs et dernier prix réel"
```

---

### Task 4: Bons de demande — backend (drafts, statuses, list, detail)

**Files:**
- Create: `backend/src/main/resources/db/migration/V9__bons_demande.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/achat/{BonDemande,LigneBonDemande,StatutBon,BonDemandeRepository,BonDemandeService,BonDemandeController,BonDemandeDtos}.java`
- Modify: `backend/src/test/java/com/clinique/pharmacie/support/Fixtures.java` (helpers below)
- Test: `backend/src/test/java/com/clinique/pharmacie/achat/BonDemandeIntegrationTest.java`

**Interfaces:**
- Consumes: `FournisseurRepository`, `ProduitRepository`, `AppUserRepository`, `reception.ModeQuantite`, `Clock`, `JdbcClient`.
- Produces:
  - `public enum StatutBon { BROUILLON, ENVOYE, RECU_PARTIEL, RECU, CLOTURE, ANNULE }`
  - DTOs (`BonDemandeDtos`):
    - `BonRequest(@NotBlank @Size(max=40) String numero, @NotNull LocalDate dateBon, Long fournisseurId, @Size(max=2000) String note, @NotNull @Size(max=500) List<@Valid @NotNull LigneBonRequest> lignes)`
    - `LigneBonRequest(@NotNull Long produitId, @NotNull ModeQuantite mode, @NotNull @Min(1) Integer quantite)`
    - `ChoixFournisseurRequest(@NotNull Long fournisseurId)`
    - `BonResponse(long id, String numero, LocalDate dateBon, LocalDate dateEnvoi, StatutBon statut, Long fournisseurId, String fournisseurNom, String note, String creePar, List<LigneBonResponse> lignes, List<ReceptionLieeResponse> receptions)`
    - `LigneBonResponse(long id, long produitId, String produitCode, String produitNom, String formeDosage, String uniteBase, int unitesParBoite, ModeQuantite mode, int quantite, int quantiteUnites, int recuUnites, int resteUnites)`
    - `ReceptionLieeResponse(long id, String numero, LocalDate dateReception)`
    - `BonResumeResponse(long id, String numero, LocalDate dateBon, LocalDate dateEnvoi, StatutBon statut, String fournisseurNom, int nombreLignes)`
  - `BonDemandeService` methods, each `@Transactional`:
    - `creer(BonRequest, long utilisateurId): BonResponse`
    - `modifier(long id, BonRequest): BonResponse`
    - `choisirFournisseur(long id, long fournisseurId): BonResponse`
    - `envoyer(long id): BonResponse`
    - `annuler(long id): BonResponse`
    - `cloturer(long id): BonResponse`
    - `detail(long id): BonResponse`
    - `lister(List<StatutBon> statuts, Long fournisseurId, String q, int page, int size): PageResponse<BonResumeResponse>`
    - `recuParProduit(long bonId): Map<Long, Integer>`: the sum of `ligne_reception.quantite_unites` per product, over receptions whose `bon_demande_id = bonId`.
  - `BonDemandeRepository.findVerrouilleById(long id)`: `@Lock(PESSIMISTIC_WRITE)` + `@Query`. Task 5 uses it.
  - API (`/api/bons-demande`):

    | Method | Path | Body | Response |
    |---|---|---|---|
    | `POST` | `/` | `BonRequest` | 201 `BonResponse` |
    | `PUT` | `/{id}` | `BonRequest` | `BonResponse` |
    | `PUT` | `/{id}/fournisseur` | `ChoixFournisseurRequest` | `BonResponse` |
    | `POST` | `/{id}/envoyer` | none | `BonResponse` |
    | `POST` | `/{id}/annuler` | none | `BonResponse` |
    | `POST` | `/{id}/cloturer` | none | `BonResponse` |
    | `GET` | `/{id}` | none | `BonResponse` |
    | `GET` | `/?statut=…&statut=…&fournisseurId=&q=&page=&size=` | none | `PageResponse<BonResumeResponse>` |

    - The list is ordered `date_bon desc, id desc`, and `q` matches `numero`, case-insensitive.
    - All writes require PHARMACIEN.
  - Fixtures helpers for Tasks 5–7:
    - `bon(String numero, Long fournisseurId, long produitId, int boites): long` creates a draft with one BOITE line.
    - `bonEnvoye(String numero, long fournisseurId, LocalDate dateEnvoi, long produitId, int boites): long` creates, chooses the supplier, sends, then sets `date_envoi` by SQL.
- Rules:
  - `numero` is normalized `strip().toUpperCase(Locale.ROOT)`. If another bon has it → 409 `BON_NUMERO_EXISTE` (on PUT, excluding itself).
  - `dateBon` after today → 400 `DATE_BON_FUTURE`.
  - `fournisseurId`, when given: unknown → 404 `FOURNISSEUR_INTROUVABLE`; inactive → 409 `FOURNISSEUR_INACTIF`.
  - Lines:
    - An unknown product → 404 `PRODUIT_INTROUVABLE`. An inactive product → 409 `PRODUIT_INACTIF`.
    - The same product twice → 400 `LIGNES_EN_DOUBLE` (the UI merges, the server refuses).
    - `quantite_unites` = BOITE ? `quantite × unitesParBoite` : `quantite`. Over 1,000,000 → 400 `QUANTITE_INVALIDE`.
    - A draft may have zero lines.
  - `modifier` and `choisirFournisseur` require `BROUILLON`, else 409 `BON_NON_MODIFIABLE`. `modifier` replaces all lines.
  - `envoyer`:
    - The bon must be `BROUILLON`, else 409 `BON_NON_MODIFIABLE`.
    - No lines → 409 `BON_SANS_LIGNE`. No supplier → 409 `BON_SANS_FOURNISSEUR`.
    - Supplier inactive → 409 `FOURNISSEUR_INACTIF`. Any line product inactive → 409 `PRODUIT_INACTIF`.
    - On success: `statut = ENVOYE` and `date_envoi` = today.
  - `annuler`: allowed from `BROUILLON`, or from `ENVOYE` with no linked reception. Otherwise 409 `BON_NON_ANNULABLE`.
  - `cloturer`: only from `RECU_PARTIEL`. Otherwise 409 `BON_NON_CLOTURABLE`.
  - An unknown bon → 404 `BON_INTROUVABLE`.
  - `recuUnites` comes from `recuParProduit`. `resteUnites = max(0, quantiteUnites − recuUnites)`.

- [ ] **Step 1: Migration** (`V9__bons_demande.sql`)

```sql
create table bon_demande (
    id             bigserial primary key,
    numero         varchar(40) not null unique,
    date_bon       date not null,
    fournisseur_id bigint references fournisseur (id),
    note           varchar(2000),
    statut         varchar(20) not null check (statut in ('BROUILLON', 'ENVOYE', 'RECU_PARTIEL', 'RECU', 'CLOTURE', 'ANNULE')),
    date_envoi     date,
    cree_par       bigint not null references app_user (id),
    cree_le        timestamptz not null default now()
);
create index ix_bon_demande_date on bon_demande (date_bon desc, id desc);
create index ix_bon_demande_fournisseur on bon_demande (fournisseur_id, statut);
create table ligne_bon_demande (
    id              bigserial primary key,
    bon_demande_id  bigint not null references bon_demande (id) on delete cascade,
    produit_id      bigint not null references produit (id),
    mode            varchar(10) not null check (mode in ('BOITE', 'UNITE')),
    quantite        integer not null check (quantite > 0),
    quantite_unites integer not null check (quantite_unites > 0),
    unique (bon_demande_id, produit_id)
);
alter table reception add column bon_demande_id bigint references bon_demande (id);
create index ix_reception_bon on reception (bon_demande_id);
```

- [ ] **Step 2: Failing tests** (`BonDemandeIntegrationTest`; product `Compresse` with `unitesParBoite=20`; supplier `MediPlus`)
- `creerBrouillon`: POST `numero " bc-046-2026 "`, `dateBon 2026-12-08`, line BOITE×10 → 201:
  - `$.numero == "BC-046-2026"`, `$.statut == "BROUILLON"`, `$.fournisseurId` null.
  - Line: `quantiteUnites == 200`, `recuUnites == 0`, `resteUnites == 200`.
- `numeroDejaUtiliseQuelleQueSoitLaCasse` (Review Focus 1): after `BC-046-2026`, POST `bc-046-2026` → 409 `BON_NUMERO_EXISTE`.
- `dateFutureRefusee`: `dateBon 2026-12-09` → 400 `DATE_BON_FUTURE`.
- `memeProduitDeuxFois`: two lines with the same product → 400 `LIGNES_EN_DOUBLE`.
- `modifierRemplaceLesLignes`: PUT with one other product → GET has exactly that line.
- `envoyerSansFournisseur` → 409 `BON_SANS_FOURNISSEUR`. `envoyerSansLigne` (supplier chosen, 0 lines) → 409 `BON_SANS_LIGNE`.
- `choisirFournisseurPuisEnvoyer`:
  - PUT `/fournisseur` → `fournisseurNom == "MediPlus"`.
  - POST `/envoyer` → `statut == "ENVOYE"`, `dateEnvoi == "2026-12-08"`.
  - Then PUT `/{id}` → 409 `BON_NON_MODIFIABLE`.
- `envoyerAvecFournisseurInactif`: supplier deactivated after being chosen → 409 `FOURNISSEUR_INACTIF`.
- `annulerUnBonEnvoye`: ENVOYE with no reception → `statut == "ANNULE"`.
- `cloturerRefuseHorsReceptionPartielle`: ENVOYE → 409 `BON_NON_CLOTURABLE`.
- `listeFiltree`:
  - Setup: one ENVOYE bon for MediPlus, one BROUILLON bon.
  - `?statut=ENVOYE&statut=RECU_PARTIEL&fournisseurId=<MediPlus>` → `total == 1`.
  - `?q=046` → the matching bon.
- `preparateurNePeutPasCreer` → 403. `preparateurVoitLesBons`: GET list → 200.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=BonDemandeIntegrationTest`
Expected: compilation failure (`achat` package missing).

- [ ] **Step 4: Implement** per Interfaces. `Reception` is not changed in this task; the column exists for Task 5.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(achats): bons de demande avec numéro saisi, statuts et liste"
```

---

### Task 5: Reception linked to a bon — backend

**Files:**
- Modify: `reception/{Reception,ReceptionDtos,ReceptionService}.java`
- Modify: `achat/BonDemandeService.java` (`recalculerStatut`)
- Modify: `support/Fixtures.java` (`receptionSurBon`)
- Test: `backend/src/test/java/com/clinique/pharmacie/achat/ReceptionBonIntegrationTest.java`

**Interfaces:**
- Consumes: `BonDemandeRepository.findVerrouilleById`, `BonDemandeService.recuParProduit` (Task 4).
- Produces:
  - `CreerReceptionRequest` gains a last component, `Long bonDemandeId` (nullable).
  - `ReceptionResponse` gains `Long bonDemandeId, String bonDemandeNumero`, after `numeroBl`.
  - `LigneReceptionResponse` gains a last component, `boolean horsBon`: true when the reception has a bon and the product is not among its lines.
  - `ReceptionResumeResponse` gains a last component, `String bonDemandeNumero`.
  - `BonDemandeService.recalculerStatut(long bonId)`:
    - Every bon line with `recuUnites ≥ quantiteUnites` → `RECU`.
    - Otherwise, at least one bon line with `recuUnites > 0` → `RECU_PARTIEL`.
    - Otherwise → `ENVOYE` (only products outside the bon arrived).
    - Products outside the bon never count.
  - Fixtures: `receptionSurBon(long bonId, long fournisseurId, long produitId, LocalDate date, int boites, String prixBoite): long` (GS1_AVEC_LOT, lot `"L-" + date`, expiry 2028-01-31).
- Rules, all in the reception transaction:
  - An unknown bon → 404 `BON_INTROUVABLE`.
  - The bon's supplier differs from the reception's → 409 `BON_AUTRE_FOURNISSEUR`.
  - The bon's status is not `ENVOYE` or `RECU_PARTIEL` → 409 `BON_NON_RECEPTIONNABLE`.
  - The bon row is locked (`findVerrouilleById`) before the checks, so two receptions on one bon serialize.
  - After the lines are saved and flushed → `recalculerStatut`.
  - Over-delivery is accepted.
  - A reception without a bon behaves exactly as in plan 1.

- [ ] **Step 1: Failing tests** (`ReceptionBonIntegrationTest`; product `unitesParBoite=10`; bon `BC-001-2026` ENVOYE for MediPlus, line BOITE×10 = 100 units)
- `receptionPartielle`: 4 boxes linked → reception `$.bonDemandeNumero == "BC-001-2026"`. Bon detail:
  - `statut == "RECU_PARTIEL"`, line `recuUnites == 40`, `resteUnites == 60`.
  - `receptions[0].numero` matches `^REC-2026-\d{5}$`.
- `receptionComplete`: 4 boxes, then 6 boxes → `statut == "RECU"`, `resteUnites == 0`.
- `surLivraisonResteZero` (Review Focus 4): 12 boxes → `statut == "RECU"`, `recuUnites == 120`, `resteUnites == 0`.
- `produitHorsBon`: a reception with the bon product (4 boxes) plus another product:
  - 201. The other line has `horsBon == true`, the bon product line `horsBon == false`.
  - Bon `statut == "RECU_PARTIEL"`.
- `bonAutreFournisseurRefuse` (Review Focus 3): reception from `Sanofi` linked to MediPlus's bon → 409 `BON_AUTRE_FOURNISSEUR`. Counts of `reception`, `lot`, `mouvement` unchanged.
- `bonClotureRefuse` (Review Focus 3): partial reception, `cloturer` → `CLOTURE`. A new reception on it → 409 `BON_NON_RECEPTIONNABLE`.
- `bonBrouillonRefuse` → 409 `BON_NON_RECEPTIONNABLE`.
- `annulerRefuseApresReception`: a linked reception that holds only a product outside the bon → the bon stays `ENVOYE` → `annuler` → 409 `BON_NON_ANNULABLE`.
- `cloturerLeReste`: `RECU_PARTIEL` → POST `/cloturer` → `statut == "CLOTURE"`, `resteUnites` still 60.
- `sansBonInchange`: a plan 1 style reception without `bonDemandeId` → 201, `$.bonDemandeId` null, lines `horsBon == false`.
- `listeAfficheLeBon`: GET `/api/receptions` → the linked reception has `bonDemandeNumero == "BC-001-2026"`.

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=ReceptionBonIntegrationTest`
Expected: failures (unknown property `bonDemandeId`).

- [ ] **Step 3: Implement** per Interfaces. Pass `null` for the new component wherever a `CreerReceptionRequest` is constructed in tests (`ReceptionIntegrationTest`, `TarifIntegrationTest`, `Fixtures`). JSON bodies need no change.

- [ ] **Step 4: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(receptions): réception rattachée au bon de demande, statut reçu partiellement ou reçu"
```

---

### Task 6: Supplier suggestion — backend

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/achat/{SuggestionService,SuggestionDtos}.java`
- Modify: `achat/BonDemandeController.java` (route)
- Test: `backend/src/test/java/com/clinique/pharmacie/achat/SuggestionIntegrationTest.java`

**Interfaces:**
- Consumes:
  - `HistoriquePrix.derniersPrixUnitaires` and the `tarif_indicatif` table (Task 3).
  - `BonDemandeService.detail` (Task 4).
  - Linked receptions (Task 5).
- Produces:
  - `GET /api/bons-demande/{id}/suggestion` → `SuggestionResponse(int nombreLignes, List<FournisseurSuggere> fournisseurs)`, with:
    - `FournisseurSuggere(long fournisseurId, String nom, int lignesCouvertes, int lignesSansPrix, BigDecimal totalEstime, BigDecimal delaiJours, SourceDelai sourceDelai, LocalDate derniereLivraison, boolean moinsCher, boolean plusRapide, boolean partiel, List<PrixLigne> lignes)`
    - `PrixLigne(long ligneId, long produitId, BigDecimal prixUnitaire, SourcePrix source, BigDecimal montant)`
    - `enum SourcePrix { RECEPTION, TARIF, INCONNU }` and `enum SourceDelai { HISTORIQUE, HABITUEL, INCONNU }`
  - `SuggestionService.suggerer(long bonId): SuggestionResponse`.
- Rules (spec §6.3):
  - **Candidates:** active suppliers with a known price (reception or tarif) for at least one line of the bon.
  - **Price of a line**, at a supplier, in the line's mode:
    1. The last reception unit price: × `unitesParBoite` if BOITE, as is if UNITE. Scale 2, HALF_UP. Source `RECEPTION`.
    2. Else the tarif: `prixBoite` if BOITE, `prixBoite / unitesParBoite` if UNITE. Scale 2, HALF_UP. Source `TARIF`.
    3. Else `prixUnitaire = null`, `montant = null`, source `INCONNU`.
    - `montant = prixUnitaire × quantite`.
  - `lignesCouvertes` is the number of lines with a price. `lignesSansPrix = nombreLignes − lignesCouvertes`. `partiel = lignesSansPrix > 0`. `totalEstime` is the sum of the known `montant` (scale 2).
  - **Délai:**
    - Over the supplier's last 5 bons that have at least one linked reception, by first reception date desc, then bon id desc: the average of `max(0, first reception date − date_envoi)` in days, rounded to 1 decimal HALF_UP → `HISTORIQUE`.
    - Else `delai_habituel_jours` → `HABITUEL`.
    - Else `null` → `INCONNU`.
  - `derniereLivraison` is the latest `date_reception` of any reception from this supplier, or null.
  - **Badges:** let `max` be the highest `lignesCouvertes`.
    - `moinsCher`: true for every supplier with `lignesCouvertes == max` and the lowest `totalEstime` among them.
    - `plusRapide`: true for every supplier with `lignesCouvertes == max` and the lowest known `delaiJours` among them. False for all if none is known.
  - **Order:** `lignesCouvertes` desc, `totalEstime` asc, `nom` asc.
  - Available in every status (read-only).

- [ ] **Step 1: Failing tests** (`SuggestionIntegrationTest`; product P1 `unitesParBoite=10`, product P2 `unitesParBoite=5`)
- `prixDeDerniereReceptionEnBoite`:
  - Setup: A received P1 BOITE at `120.00`. The bon has line P1 BOITE×5.
  - A's line: `prixUnitaire == 120.00`, `montant == 600.00`, `source == "RECEPTION"`.
- `tarifSiAucuneReception`:
  - Setup: B has a P1 tarif of `110.00`. The bon has line P1 UNITE×5.
  - B's line: `prixUnitaire == 11.00`, `montant == 55.00`, `source == "TARIF"`.
- `receptionPrioritaireSurTarif`: A has a reception at `120.00` and a tarif at `100.00` → `120.00`, `RECEPTION`.
- `moinsCherParmiCouvertureMax` (Review Focus 2):
  - Setup: the bon has P1 BOITE×5 and P2 BOITE×2. A prices both, total `1000.00`. B prices only P1, total `300.00`.
  - A is first with `moinsCher == true`.
  - B: `moinsCher == false`, `partiel == true`, `lignesSansPrix == 1`, and its P2 line `source == "INCONNU"` with a null `montant`.
- `delaiMoyenSurLesCinqDerniersBons`:
  - Setup: 6 received bons from A, created with `bonEnvoye` + `receptionSurBon`, with delays of 10, 2, 2, 2, 2, 2 days (the 10-day one oldest).
  - Expected: `delaiJours == 2.0`, `sourceDelai == "HISTORIQUE"`.
- `delaiHabituelSansHistorique`: C has `delaiHabituelJours=7` and a tarif → `delaiJours == 7.0`, `sourceDelai == "HABITUEL"`.
- `delaiInconnu`: D has a tarif only → `delaiJours` null, `INCONNU`, `plusRapide == false`.
- `plusRapideParmiCouvertureMax`: two full-coverage suppliers with delays 2 and 5 → only the first has `plusRapide`.
- `fournisseursExclus`: an inactive supplier with prices, and an active one with no price for any line → neither is in the list.

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=SuggestionIntegrationTest`
Expected: 404 on the route / compilation failure.

- [ ] **Step 3: Implement** per Interfaces (SQL via `JdbcClient` for the delay and the last delivery).

- [ ] **Step 4: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(achats): comparaison des fournisseurs par prix et délai pour un bon de demande"
```

---

### Task 7: Bon de demande PDF — backend

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/achat/BonDemandePdf.java`
- Modify: `achat/BonDemandeController.java` (route)
- Test: `backend/src/test/java/com/clinique/pharmacie/achat/{BonDemandePdfTest,BonDemandePdfIntegrationTest}.java`

**Interfaces:**
- Consumes: `EtablissementService.identite()` (Task 1), `EnteteDocument`, `PolicesPdf`, `TexteArabe`, `PdfText` (Task 2), `BonDemandeService.detail` (Task 4).
- Produces:
  - `BonDemandePdf.generer(BonResponse bon, Identite identite, boolean apercu): byte[]`
  - `BonDemandePdf.quantite(int quantite, ModeQuantite mode, String uniteBase): String`
    - BOITE: `"1 boîte"`, `"n boîtes"`.
    - UNITE: `n + " " + uniteBase`, plus `"s"` when `n > 1`, unless `uniteBase` ends in s, x or z, or is at most 2 characters long.
  - `GET /api/bons-demande/{id}/pdf` → `application/pdf`, `Content-Disposition: inline; filename="<numero>.pdf"`.
    - `BROUILLON` without a supplier → 409 `BON_SANS_FOURNISSEUR`.
    - `ANNULE` → 409 `BON_ANNULE`.
    - `BROUILLON` with a supplier → `apercu = true`.
- Layout (spec §6.6; match `maquette-bon-de-demande.png`):
  - A4 portrait, margin `EnteteDocument.MARGE`. The header comes from `EnteteDocument.dessiner` on every page.
  - **Under the header, left column:**
    - `R.C : …`, `NIF : …`, `NIS : …`, `Art : …`, `RIB : …`.
    - Then `Numéro : <numero>` and `Date : <dateBon dd/MM/yyyy>`, both in bold.
  - **Under the header, right column:**
    - A framed box with the title `Bon de Demande` (bold 16).
    - Under it, a framed box `Fournisseur :` followed by the supplier name (Arabic-capable via `PolicesPdf.ecrire`).
  - **Table** with columns `Code | Désignations | QTS | PU HT | Montant HT | TVA %`:
    - Code stays empty.
    - Désignation is the product name, with `formeDosage` on a smaller line under it when present.
    - QTS is `quantite(...)`.
    - PU HT, Montant HT and TVA % stay empty.
    - At least 8 rows (empty rows fill the rest).
    - When the table does not fit, it continues on a new page with the table header repeated.
  - **After the table, on the last page:**
    - The totals frame with empty value cells: `Total HT 19 %`, `Total HT 9 %`, `Total HT`, `Total TVA`, `Total TTC`.
    - The line `Arrêté le présent bon à la somme de :` followed by an empty rule.
    - The signature label `Direction Commerciale`.
  - **Footer** on each page, as in the mockup: a thin rule, then the centered sentence `N'hésitez pas à nous contacter si vous souhaitez des renseignements complémentaires concernant cette commande.` and `Page n / N`.
  - When `apercu`: a light-gray diagonal `APERÇU – NON VALIDÉ` drawn behind the content on every page.

- [ ] **Step 1: Failing tests**
- `BonDemandePdfTest.quantites`:

  | Call | Result |
  |---|---|
  | `quantite(1, BOITE, "pièce")` | `"1 boîte"` |
  | `quantite(10, BOITE, "pièce")` | `"10 boîtes"` |
  | `quantite(5, UNITE, "pièce")` | `"5 pièces"` |
  | `quantite(1, UNITE, "comprimé")` | `"1 comprimé"` |
  | `quantite(2, UNITE, "ml")` | `"2 ml"` |

- `BonDemandePdfIntegrationTest.contenuDuBon`:
  - Setup: ENVOYE bon `BC-046-2026` for `MediPlus`, product `Compresse stérile`, `formeDosage "10x10 cm"`, BOITE×10.
  - Response: 200 `application/pdf`, filename `BC-046-2026.pdf`.
  - `PDFTextStripper` text contains:
    - Header and parties: `Bon de Demande`, `Numéro : BC-046-2026`, `Date : 08/12/2026`, `Fournisseur :`, `MediPlus`.
    - Line: `Compresse stérile`, `10x10 cm`, `10 boîtes`.
    - Legal: `NIF : 001903092382429`.
    - Table: `Désignations`, `PU HT`, `Total TTC`.
    - Closing: `Arrêté le présent bon à la somme de :`, `Direction Commerciale`.
- `BonDemandePdfIntegrationTest.aucunPrixImprime` (spec failure criterion):
  - Setup: the product has `prixAchat 1234.56`, MediPlus has a tarif of `999.99`, and an earlier MediPlus reception at `1111.11` per box.
  - The text contains none of `1234`, `1 234`, `999`, `1111`, `1 111`, `DA`, `DZD`.
- `BonDemandePdfIntegrationTest.enTeteRepeteSurChaquePage`: 40 lines → at least 2 pages. Each page's text, stripped page by page, contains `Désignations` and `Rose des Sables`.
- `BonDemandePdfIntegrationTest.apercuSurBrouillon`: a draft with a supplier → 200 and the text contains `APERÇU`. The same bon after `envoyer` → it does not.
- `BonDemandePdfIntegrationTest.refus`: a draft without a supplier → 409 `BON_SANS_FOURNISSEUR`. A cancelled bon → 409 `BON_ANNULE`.
- `BonDemandePdfIntegrationTest.fournisseurAuNomArabe`: supplier `مؤسسة الشفاء` → 200. The PDF loads, and page 1's fonts include one whose name contains `Amiri`.

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='BonDemandePdfTest,BonDemandePdfIntegrationTest'`
Expected: compilation failure / 404.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Render and look.** Save the PDF of `contenuDuBon` to the scratchpad. Render page 1 to PNG (pypdfium2) and compare it with `maquette-bon-de-demande.png`. Check that:
  - The Arabic name reads correctly: joined letters, right to left.
  - Nothing overlaps.
  - There are 8 rows.
  - No price appears anywhere.
  Fix the layout until it matches.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`
Expected: BUILD SUCCESS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(achats): impression du bon de demande au modèle de l'établissement, sans prix"
```

---

### Task 8: Logo palette, Établissement screen, logo in sidebar and login — frontend

**Files:**
- Modify: `frontend/src/theme/theme.css`
- Create: `frontend/src/theme/contraste.test.ts`
- Create: `frontend/src/features/etablissement/api.ts`
- Create: `frontend/src/features/parametres/EtablissementPage.tsx` (+ `EtablissementPage.test.tsx`)
- Modify:
  - `frontend/src/layout/{Sidebar.tsx,Sidebar.test.tsx,layout.css,menu.ts}`
  - `frontend/src/auth/{LoginPage.tsx,auth.css}`
  - `frontend/src/components/Icone.tsx` (add a `etablissement` trace)
  - `frontend/src/App.tsx`
  - `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 1 API.
- Produces:
  - `EtablissementDto` (mirrors `EtablissementResponse`).
  - `useEtablissement()`: key `['etablissement']`, `staleTime: Infinity`.
  - `modifierEtablissement(req)`.
  - `envoyerLogo(fichier: File)`: PUT with a `FormData` field `fichier`. Do not set `Content-Type`.
  - `urlLogo(version: number): string` = `/api/etablissement/logo?v=${version}`.
- `theme.css`: update the header comment ("couleurs du logo de l'établissement"), keep every variable name, and set:

  | Variable | Value |
  |---|---|
  | `--color-primary` | `#0A6AA6` |
  | `--color-primary-hover` | `#08598C` |
  | `--color-primary-soft` | `#E4F1FA` |
  | `--color-bg` | `#F2F6F9` |
  | `--color-surface-muted` | `#E9F0F5` |
  | `--color-border` | `#D0DCE5` |
  | `--color-text` | `#14283B` |
  | `--color-text-muted` | `#51667A` |
  | `--color-sidebar-bg` | `#0C3B5E` |
  | `--color-sidebar-text` | `#CADDED` |
  | `--color-sidebar-active-bg` | `#155A8A` |
  | `--color-focus-ring` | `#0098DA` |
  | `--color-overlay` | `rgba(12, 40, 64, 0.45)` |
  | `--color-shadow` | `rgba(12, 40, 64, 0.18)` |

  Add `--color-brand: #0098DA`, with the comment "bleu du logo : décoration et graphiques, jamais pour du texte". Status colors (success, warning, danger, info) are unchanged.
- Screens:
  - **Établissement** (`/parametres/etablissement`, ADMIN; menu item `etablissement` "Établissement", first in Paramètres):
    - Form with every field, grouped "Identité" / "Coordonnées" / "Informations légales". The `nomAr` input has `dir="rtl"` and `lang="ar"`.
    - "Logo" block: a preview `<img>` and a file input `accept="image/png,image/jpeg"`. Upload starts on selection, then a toast.
    - `Enregistrer` button for the form.
  - **Sidebar header:**
    - The logo image (`alt=""`) on a white rounded tile (`--color-surface`).
    - `t('app.nom')` = "Pharmacie Centrale".
    - `nomCourt` from the API, falling back to `t('app.clinique')` while loading.
    - Remove `Marque` from `Icone.tsx` once nothing uses it.
  - **Login:** logo above the title, with `nomFr` under it.

- [ ] **Step 1: Failing tests**
- `contraste.test.ts`: parse the `--color-*` hex values from `theme.css` and compute WCAG contrast.
  - Pairs required ≥ 4.5:
    - Text: `text/surface`, `text/bg`, `text-muted/surface`, `text-muted/surface-muted`.
    - Primary: `on-primary/primary`, `on-primary/primary-hover`, `primary/surface`, `primary/primary-soft`.
    - Sidebar: `sidebar-text/sidebar-bg`, `sidebar-active-text/sidebar-active-bg`.
    - Status: `success/success-soft`, `warning/warning-soft`, `danger/danger-soft`, `info/info-soft`.
  - Pairs required ≥ 3: `focus-ring/surface`, `focus-ring/sidebar-bg`.
- `EtablissementPage.test.tsx`:
  - `enregistreLesInformations`: change "Adresse", then click `Enregistrer` → PUT `/api/etablissement` with the new `adresse` and the other fields unchanged.
  - `envoieLeLogo`: select a `File` → PUT `/api/etablissement/logo` whose body is a `FormData` with `fichier`.
- `Sidebar.test.tsx.afficheLeLogoEtLeNomCourt`: GET `/api/etablissement` mocked with `logoVersion: 3` → text `Rose des Sables` and an `img` whose `src` contains `/api/etablissement/logo?v=3`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`
Expected: `EtablissementPage` and `Sidebar` tests fail (page and hook missing). `contraste.test.ts` is a guard: it may already pass on the old palette, and it must still pass after the change.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: all tests pass (including `styleGuard`), build OK.

- [ ] **Step 5: Screenshots.** With the dev runner and `npm run dev`, capture the login, the stock screen (sidebar) and the Établissement screen. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): couleurs du logo, écran Établissement, logo dans le menu et à la connexion"
```

---

### Task 9: Supplier delay and tarifs — frontend

**Files:**
- Move: `frontend/src/features/receptions/ChoixProduit.tsx` → `frontend/src/features/produits/ChoixProduit.tsx` (update imports)
- Modify: `frontend/src/features/fournisseurs/{api.ts,FournisseurForm.tsx,FournisseursPage.tsx,FournisseursPage.test.tsx}`
- Create: `frontend/src/features/fournisseurs/{FournisseurDetailPage.tsx,FournisseurDetailPage.test.tsx,TarifModal.tsx,fournisseurs.css}`
- Modify: `frontend/src/App.tsx` (route `fournisseurs/:id`), `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 3 API.
- Produces:
  - `FournisseurDto.delaiHabituelJours: number | null` (and in `FournisseurReq`).
  - `TarifDto` (mirrors `TarifResponse`).
  - `useTarifs(fournisseurId)`: key `['fournisseurs', id, 'tarifs']`.
  - `enregistrerTarif(fournisseurId, produitId, prixBoite: number)` and `supprimerTarif(fournisseurId, produitId)`.
  - `useFournisseur(id)`: `GET /api/fournisseurs/{id}`, key `['fournisseurs', id]`.
- Screens:
  - **Supplier form:** a new number field `Délai de livraison habituel (jours)`, optional, 0–365.
  - **Supplier list:** rows open `/fournisseurs/:id`.
  - **Supplier detail:**
    - The fiche, with a "Modifier" button that opens the existing modal.
    - Section `Tarifs indicatifs`: a table with columns Produit, Prix indicatif (boîte), `Dernier prix réel` (amount + date, or "—"), Modifié le, and actions.
    - "Ajouter un tarif": a modal with `ChoixProduit` and a price field.
    - Edit a row in the same modal, with the product fixed. Delete through `ConfirmDialog`.
    - Write controls only for PHARMACIEN.

- [ ] **Step 1: Failing tests**
- `FournisseursPage.test.tsx.envoieLeDelaiHabituel`: fill the delay with `5` → the POST body has `delaiHabituelJours: 5`.
- `FournisseurDetailPage.test.tsx`:
  - `ajouteUnTarif`: choose product 1, type `1200`, save → PUT `/api/fournisseurs/4/tarifs/1` with body `{prixBoite: 1200}`, then the tarifs are refetched.
  - `afficheLeDernierPrixReel`: a tarif row with `dernierPrixReelBoite: 130`, `dernierPrixReelDate: '2026-12-01'` → shows `formatMontant(130)` and `01/12/2026`.
  - `preparateurSansBoutons`: role PREPARATEUR → no "Ajouter un tarif" button.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`
Expected: new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: green, build OK.

- [ ] **Step 5: Screenshots** of the supplier detail page with two tarifs. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): délai habituel et tarifs indicatifs dans la fiche fournisseur"
```

---

### Task 10: Bons de demande screens: list, editor, detail — frontend

**Files:**
- Create: `frontend/src/api/pdf.ts`. It contains `ouvrirPdf`, extracted from `imprimerEtiquettes`, which now calls it.
- Create: `frontend/src/features/achats/{api.ts,lignesBon.ts,lignesBon.test.ts,quantites.ts,quantites.test.ts,BonsPage.tsx,BonPage.tsx,BonEditeur.tsx,BonEditeur.test.tsx,BonDetail.tsx,BonDetail.test.tsx,StatutBon.tsx,achats.css}`
- Modify:
  - `frontend/src/App.tsx`: routes `achats`, `achats/nouveau`, `achats/:id`.
  - `frontend/src/layout/menu.ts`: item `achats` "Bons de demande", icon `achat`, second after Stock.
  - `frontend/src/components/Icone.tsx`: trace `achat`.
  - `frontend/src/i18n/fr.json`.

**Interfaces:**
- Consumes: Task 4 API; `decoder` (receptions api); `ChoixProduit`; `ScanInput`; `ConfirmDialog`; `DataTable`; `Pagination`.
- Produces:
  - `ouvrirPdf(charger: () => Promise<Blob>, nomFichier: string): Promise<void>`. Same behavior as `imprimerEtiquettes`: the tab opens before the network call, with a download fallback.
  - Types: `StatutBon`, `BonDto`, `LigneBonDto`, `BonResumeDto`, `BonReq` (mirror Task 4).
  - Hooks:
    - `useBons({ statuts?, fournisseurId?, q?, page?, size? })`: key `['bons', 'liste', params]`. Sends `statut` repeated.
    - `useBon(id)`: key `['bons', 'detail', id]`.
  - Actions: `creerBon`, `modifierBon`, `choisirFournisseurBon(id, fournisseurId)`, `envoyerBon`, `annulerBon`, `cloturerBon`, `ouvrirPdfBon(id, numero)`.
  - `lignesBon.ts`:
    - `type LigneBonSaisie = { produit: ProduitResume & { formeDosage?: string | null }; mode: ModeQuantite; quantite: number }`
    - `lignesBonReducer(etat, action)`, with actions `ajouter{produit}`, `modifier{produitId, champs}`, `retirer{produitId}`.
    - `ajouter` on a product already present → `quantite + 1` on that line, and the line becomes `active`. A new product → `{mode: 'BOITE', quantite: 1}`.
  - `quantites.ts`: `quantiteLisible(t, unites: number, unitesParBoite: number, uniteBase: string): string`.
    - With 0 boxes: unit text only.
    - Otherwise: `"3 boîtes"`, `"1 boîte"`, `"2 boîtes + 5 pièces"`.
    - Units are pluralized with the same rule as `BonDemandePdf.quantite`.
    - Box words come from i18n plural keys `quantite.boite_one` / `quantite.boite_other`.
  - `StatutBon` badge tones: BROUILLON neutre, ENVOYE info, RECU_PARTIEL alerte, RECU succes, CLOTURE neutre, ANNULE danger.
- Screens:
  - **`/achats` list:**
    - Statut filter, and search on the number.
    - Columns: Numéro, Date, Fournisseur ("—" if none), Statut, Lignes, Envoyé le. Rows open `/achats/:id`.
    - "Nouveau bon de demande" button (PHARMACIEN).
  - **`/achats/nouveau`:** an empty `BonEditeur`.
  - **`/achats/:id`:** `BonPage` loads the bon and renders `BonEditeur` when `BROUILLON` and PHARMACIEN, else `BonDetail`.
  - **`BonEditeur`:**
    - Fields: Numéro (required, placeholder `BC-046-2026`), Date (default today, `max` today), Note.
    - Lines section:
      - `ScanInput`. A decoded product is added; a decoded code with no product shows `erreurs.PRODUIT_INCONNU_BON` ("Produit inconnu : créez-le d'abord dans Produits").
      - "Ajouter un produit" opens `ChoixProduit` in a modal.
      - Table columns: Produit (+ formeDosage), Quantité (number ≥ 1), Unité (select `Boîte` / `uniteBase`), Équivalent (`quantiteLisible`), retirer.
    - Buttons:
      - `Enregistrer`: POST on new, PUT on existing; then toast, and `navigate('/achats/:id', {replace: true})`.
      - `Choisir le fournisseur`: save, then navigate to `/achats/:id/fournisseur`.
      - "Annuler le bon" (existing draft), with confirmation.
    - Server field errors and codes are shown via `useErrorMessage`.
  - **`BonDetail`:**
    - Number, status badge, supplier, `Date`, `Envoyé le`, note.
    - Lines table: Produit, `Commandé`, `Reçu`, `Reste`, using `quantiteLisible` on the units.
    - "Réceptions liées" with links to `/receptions/:id`.
    - Actions (PHARMACIEN):
      - "Réimprimer" when not ANNULE.
      - "Annuler" when ENVOYE and no reception.
      - `Clôturer le reste` when RECU_PARTIEL.
      - All with confirmation.
- fr.json: every new label, plus `erreurs.<CODE>` for `BON_NUMERO_EXISTE`, `DATE_BON_FUTURE`, `BON_NON_MODIFIABLE`, `BON_SANS_LIGNE`, `BON_SANS_FOURNISSEUR`, `BON_NON_ANNULABLE`, `BON_NON_CLOTURABLE`, `BON_INTROUVABLE`, `BON_ANNULE`, `PRODUIT_INCONNU_BON`.

- [ ] **Step 1: Failing tests**
- `lignesBon.test.ts`:
  - `ajouterDeuxFoisLeMemeProduitFusionne` → one line, `quantite 2`, `active` = that product.
  - `nouvelleLigneEnBoite` → `mode 'BOITE'`, `quantite 1`.
- `quantites.test.ts` (with the real i18n instance):
  - `(250, 100, 'pièce')` → `"2 boîtes + 50 pièces"`.
  - `(100, 100, 'pièce')` → `"1 boîte"`.
  - `(5, 100, 'ml')` → `"5 ml"`.
- `BonEditeur.test.tsx`:
  - `enregistreLeBrouillon`: type `BC-046-2026`, add product 1 twice via `ChoixProduit`, click `Enregistrer` → POST `/api/bons-demande` with `numero 'BC-046-2026'` and `lignes [{produitId: 1, mode: 'BOITE', quantite: 2}]`.
  - `numeroDejaUtilise`: POST → 409 `BON_NUMERO_EXISTE` → the `fr.json` message is visible.
- `BonDetail.test.tsx`:
  - `cloturerLeReste`: bon `RECU_PARTIEL` as PHARMACIEN → click `Clôturer le reste`, confirm → POST `/api/bons-demande/9/cloturer`.
  - `preparateurNeVoitPasLesActions`: same bon as PREPARATEUR → no `Clôturer le reste` button.
  - `affichageDesRestes`: line `quantiteUnites 100, recuUnites 40, resteUnites 60, unitesParBoite 10` → shows `10 boîtes`, `4 boîtes`, `6 boîtes`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`
Expected: new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: green, build OK.

- [ ] **Step 5: Screenshots** of the list, the editor with 3 lines, and a detail page. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): bons de demande — liste, saisie par recherche ou scan, détail et clôture"
```

---

### Task 11: Supplier choice, preview, Valider et imprimer — frontend

**Files:**
- Create: `frontend/src/features/achats/{ChoixFournisseurPage.tsx,ChoixFournisseurPage.test.tsx,TableSuggestion.tsx}`
- Modify:
  - `frontend/src/features/achats/{api.ts,achats.css}`: `useSuggestion(id)`, key `['bons', 'suggestion', id]`, plus types mirroring Task 6.
  - `frontend/src/App.tsx`: route `achats/:id/fournisseur`.
  - `frontend/src/i18n/fr.json`.

**Interfaces:**
- Consumes: Task 6 API; `choisirFournisseurBon`, `envoyerBon`, `ouvrirPdf`, `useBon` (Task 10); `useFournisseurs`; `apiBlob`.
- Screen (`/achats/:id/fournisseur`, PHARMACIEN; a bon that is not BROUILLON redirects to `/achats/:id`):
  - **Title:** `Choisir le fournisseur`, with the bon number and the number of lines.
  - **Table:** columns `Fournisseur`, `Produits couverts`, `Total estimé`, `Délai moyen`, `Dernière livraison`.
    - **Fournisseur:** a button with the name, plus badges `Le moins cher` (succes) and `Le plus rapide` (info).
    - **Produits couverts:** `"8 / 10"`.
    - **Total estimé:** `formatMontant`. When `partiel`, a second line in alerte tone: `estimation partielle — N ligne(s) sans prix`.
    - **Délai moyen:** HISTORIQUE `"4 j"`; HABITUEL `"7 j (habituel)"`; INCONNU `Délai inconnu`.
    - **Dernière livraison:** a date, or "—".
    - A toggle button (`aria-expanded`) opens a sub-row with each line's price: product, price, source ("dernière réception" / "tarif indicatif"), amount, or `Prix inconnu`.
  - **Empty suggestion:** an `EmptyState` explaining that no supplier has a known price yet.
  - **`Choisir un autre fournisseur`:** a select of all active suppliers + "Choisir".
  - **Choosing a supplier** (name button or the select):
    1. `choisirFournisseurBon`.
    2. An "Aperçu" panel: an `<iframe title="Aperçu du bon de demande">` on an object URL of `apiBlob('/api/bons-demande/:id/pdf')`, revoked on unmount.
    3. An alert when the chosen supplier has `lignesSansPrix > 0` or is not in the suggestion: "Ce fournisseur n'a pas de prix connu pour N produit(s) du bon." It warns only; it does not block.
    4. Buttons:
       - `Valider et imprimer`: `ouvrirPdf(async () => { await envoyerBon(id); return apiBlob(pdf) }, numero + '.pdf')`, then invalidate `['bons']` and navigate to `/achats/:id`.
       - "Changer de fournisseur": back to the table.
  - Prices and totals appear on this screen only.

- [ ] **Step 1: Failing tests** (`ChoixFournisseurPage.test.tsx`; stub `window.open` → `{ location: { href: '' }, close: vi.fn() }`, `URL.createObjectURL` → `'blob:x'`, `URL.revokeObjectURL` → no-op)
- `afficheBadgesEtEstimationPartielle`:
  - Mock suggestion: A (`moinsCher`, `plusRapide`, 2/2, `delaiJours 3`, HISTORIQUE) and B (`partiel`, `lignesSansPrix 1`, HABITUEL 7).
  - A's row contains `Le moins cher`, `Le plus rapide`, `3 j`.
  - B's row contains `estimation partielle` and `7 j (habituel)`.
- `detailDesPrix`: clicking A's toggle → `aria-expanded="true"` and a product name appears. A line with source INCONNU shows `Prix inconnu`.
- `validerEtImprimer`:
  1. Click `MediPlus` → PUT `/api/bons-demande/9/fournisseur` with body `{fournisseurId: 4}`.
  2. The iframe is present.
  3. Click `Valider et imprimer` → POST `/api/bons-demande/9/envoyer`, then GET `/api/bons-demande/9/pdf`.
- `alerteFournisseurSansPrix`: choose, through `Choisir un autre fournisseur`, a supplier absent from the suggestion → the alert text is visible and `Valider et imprimer` is enabled.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`
Expected: new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: green, build OK.

- [ ] **Step 5: End-to-end check in the browser.** With the dev runner:
  1. Create 2 suppliers with tarifs and a bon of 3 lines.
  2. Choose a supplier and validate.
  3. Check that the printed PDF opens and has no price, the bon is `Envoyé`, and the list shows it.
  4. Capture screenshots of the choice table, the preview and the opened PDF page, and send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): choix du fournisseur par prix et délai, aperçu et impression du bon"
```

---

### Task 12: Reception linked to the bon — frontend

**Files:**
- Create: `frontend/src/features/receptions/{comparaisonBon.ts,comparaisonBon.test.ts,PanneauBon.tsx}`
- Modify:
  - `frontend/src/features/receptions/{api.ts,brouillon.ts,NouvelleReceptionPage.tsx,NouvelleReceptionPage.test.tsx,ReceptionDetailPage.tsx,ReceptionsPage.tsx,receptions.css}`
  - `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 5 API; `useBons`, `useBon`, `quantiteLisible` (Task 10).
- Produces:
  - `CreerReceptionReq.bonDemandeId: number | null`.
  - `ReceptionDto.bonDemandeId`, `bonDemandeNumero`; `LigneReceptionDto.horsBon`; `ReceptionResumeDto.bonDemandeNumero`.
  - `EnteteReception.bonDemandeId: string` (`''` = without a bon). `lireBrouillon` fills `''` for drafts saved before this change.
  - `comparerAuBon(bon: LigneBonDto[], lignes: LigneBrouillon[]): { lignes: LigneComparee[]; horsBon: Set<number> }`, with:
    - `LigneComparee = { produitId, produitNom, uniteBase, unitesParBoite, commande, dejaRecu, maintenant, reste, depasse }`.
    - `maintenant` = the sum of the units of the reception lines for that product (BOITE × `unitesParBoite`).
    - `reste = max(0, commande − dejaRecu − maintenant)`; `depasse = dejaRecu + maintenant > commande`.
    - `horsBon` = the product ids of the reception lines absent from the bon.
- Screen changes (`NouvelleReceptionPage`):
  - **Bon de demande field:**
    - Placed after Fournisseur: a select "Bon de demande", default `Sans bon (achat urgent)`.
    - Options: the supplier's bons from `useBons({ fournisseurId, statuts: ['ENVOYE', 'RECU_PARTIEL'], size: 50 })`, labeled `BC-046-2026 — 08/12/2026`.
    - Disabled until a supplier is chosen. Changing the supplier resets it to `''`.
  - **Bon panel:** when a bon is selected, `PanneauBon` shows a table with columns `Produit`, `Commandé`, `Déjà reçu`, `Reçu maintenant`, `Reste`. Values use `quantiteLisible`, and `maintenant` updates with each scan. A row with `depasse` shows an alert badge "Au-delà du reste", a warning only.
  - **Hors bon:** reception lines whose product is in `horsBon` show the badge `Hors bon`.
  - **On submit:** send `bonDemandeId`. On success, also invalidate `['bons']`.
  - **Errors:** `BON_AUTRE_FOURNISSEUR`, `BON_NON_RECEPTIONNABLE`, `BON_INTROUVABLE` get fr.json messages. On `BON_NON_RECEPTIONNABLE`, reset the select to `''` and refetch the bons.
- `ReceptionDetailPage`: "Bon de demande : BC-…" linking to `/achats/:id`, and a `Hors bon` badge on the lines. `ReceptionsPage`: a "Bon" column.

- [ ] **Step 1: Failing tests**
- `comparaisonBon.test.ts`:
  - `resteEtDepassement`: commande 100, dejaRecu 40, reception 7 boxes of 10 → `maintenant 70`, `reste 0`, `depasse true`.
  - `horsBon`: a reception line with a product absent from the bon → its id is in `horsBon`.
- `NouvelleReceptionPage.test.tsx`:
  - `lieLaReceptionAuBon`:
    1. Choose supplier 4 → GET `/api/bons-demande` was called with `fournisseurId=4` and `statut=ENVOYE&statut=RECU_PARTIEL`.
    2. Select `BC-046-2026` → the panel shows `Commandé`.
    3. Scan the GS1 of Compresse → `Reçu maintenant` shows `1 boîte`.
    4. Fill the price and save → the POST body has `bonDemandeId: 9`.
  - `changerDeFournisseurRetireLeBon`: select a bon, then change the supplier → the select value is `''` and the panel is gone.
  - `produitHorsBon`: scan a product not in the bon → its line shows `Hors bon`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`
Expected: new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: green, build OK.

- [ ] **Step 5: End-to-end check in the browser.**
  1. Receive part of the bon sent in Task 11 → its status becomes `Reçu partiellement`, and the detail shows the reste.
  2. Receive the rest → `Reçu`.
  3. Capture screenshots of the reception screen with the panel and of the bon detail. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): réception rattachée au bon de demande avec commandé, reçu et reste"
```

---

### Task 13: User guide update (Arabic PDF)

**Files:**
- Modify: `docs/guide-utilisation-ar/guide.html`, `docs/guide-utilisation-ar/imgc/*.png`
- Regenerate: `docs/guide-utilisation-ar.pdf` (with `docs/guide-utilisation-ar/rendre_guide.py`)

Spec §11.3: the guide is updated after each plan.

- [ ] **Step 1: Update the existing chapters.** Replace the sidebar, login and stock screenshots with the new palette and logo. Add the delay field to the supplier chapter.

- [ ] **Step 2: Add the new chapters, in Arabic, in the guide's existing style:**
  - Établissement information and the logo (admin).
  - Tarifs indicatifs.
  - Bon de demande: create, scan or search, `Enregistrer`.
  - Choosing the supplier: reading the badges and `estimation partielle`, preview, `Valider et imprimer`.
  - Reception linked to a bon: the panel, `Hors bon`, `Clôturer le reste`.
  - Screenshots are cropped like the existing ones, captured after "Chargement…" disappears.

- [ ] **Step 3: Render and check.** Run `python docs/guide-utilisation-ar/rendre_guide.py`. Render every page to PNG and look at each one. Check:
  - No heading is separated from its figure.
  - The table of contents page numbers are correct.
  - The footer reads `صفحة n من N`.

- [ ] **Step 4: Commit**

```bash
git add docs/guide-utilisation-ar docs/guide-utilisation-ar.pdf && git commit -m "docs: guide d'utilisation — achats, choix du fournisseur et réception liée"
```

Then send the PDF to the owner.
