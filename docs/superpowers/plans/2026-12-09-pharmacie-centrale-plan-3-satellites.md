# Pharmacie Centrale — Plan 3: Pharmacies satellites (comptes, demandes, préparation, envoi, réception, écarts) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each satellite pharmacy gets its own account and screens. Its demande goes through a full cycle:
1. The satellite sends it.
2. The central pharmacy validates or refuses it.
3. The central pharmacy prepares it by scanning and confirms the dispatch. Goods go to `En transit`, with a printed `Bon de transfert`.
4. The satellite scans what arrived and confirms.
5. Any discrepancy stays visible until the pharmacist settles it.

**Architecture:** Extends plans 1–2.
- **Data:**
  - New role `SATELLITE`. The account is tied to one satellite `emplacement`.
  - A single `TRANSIT` emplacement.
  - New package `demande`: demande, its lines, and the dispatched lots.
  - Every quantity change goes through `StockService.enregistrer` with `document_type = 'DEMANDE'`.
- **Access:** satellite accounts reach only their own data:
  - a whitelist in `SecurityConfig`;
  - scoping in the demande services.
- **Frontend:**
  - A satellite shell: menu, landing page, counters.
  - Satellite screens: demande editor, reception by scan.
  - Central screens: validation, preparation by scan, écarts.
- **Not in this plan:** the dashboard's `Quantités non servies` (plan 5). This plan stores what it needs: demanded, granted and shipped quantities, with the reason.

**Tech Stack:** As plans 1–2 (Java 17, Spring Boot 4.2.0, PostgreSQL 18, Flyway, PDFBox 3.0.8, ZXing, ICU4J; React 19 + Vite + TanStack Query + react-router 7 + i18next + Vitest). No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-09-achats-satellites-tableau-de-bord-design.md` (Arabic).
- Sections: §2 (failure criteria), §7.1–7.8, §10, §12 (plan 3), §13, §14.
- Plans 1 and 2 (`docs/superpowers/plans/`) still describe the existing code.
- Out of scope: §7.9 sorties, §7.10 personnel, the `Sorties` menu entry (plan 4), and the dashboard (plan 5).

## Global Constraints

- **Earlier constraints:** every Global Constraint of plans 1 and 2 still holds:
  - Flyway-only schema, `ddl-auto=validate`.
  - ProblemDetail `code` + `fr.json` `erreurs.<CODE>`.
  - Fixed test clock `2026-12-08T10:00 Africa/Algiers`.
  - `StockService.enregistrer` is the only stock writer.
  - i18n for every UI string; colors only in `theme.css`; CSS logical properties only.
  - Screenshots of changed screens are sent to the owner after each UI task.
- **Migrations:** the new ones are `V10__pharmacies_satellites.sql` and `V11__demandes.sql`. Never edit V1–V9.
- **Branch and commits:** work on branch `plan-3-satellites`. Each commit message is `feat(<scope>): …` and ends with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Roles (spec §10):**

  | Action | Roles |
  |---|---|
  | Create, edit, send or cancel its own demande; receive its own envoi; read `/api/ma-pharmacie/**` | `SATELLITE` |
  | Validate or refuse a demande; settle an écart | `PHARMACIEN` |
  | Prepare and confirm the dispatch | `PHARMACIEN`, `PREPARATEUR` |
  | Create satellite accounts | `ADMIN` |
  | Read demandes, écarts and envois in transit | `ADMIN`, `PHARMACIEN`, `PREPARATEUR`, `CONSULTATION` |

- **Satellite isolation (spec §2 failure criterion).**
  - A `SATELLITE` account may call only:
    - `/api/auth/**`;
    - the public `GET /api/etablissement`, `GET /api/etablissement/logo`;
    - `GET /api/codes/decoder`;
    - `/api/demandes/**`;
    - `/api/ma-pharmacie/**`.
  - Every other `/api/**` path → 403.
  - Inside `/api/demandes/**`, a demande of another pharmacy → 404 `DEMANDE_INTROUVABLE`, never 403, so its existence is not revealed.
  - Central accounts never see a satellite's `BROUILLON`.
- **Stock path.**
  - A single `TRANSIT` emplacement, named `En transit`.
  - The movements, each with `document_type = 'DEMANDE'` and `document_id = demande.id`:

    | Type | From | To | When |
    |---|---|---|---|
    | `ENVOI` (existing type) | central | transit | Confirming the dispatch |
    | `RECEPTION_ENVOI` | transit | satellite | Confirming the reception |
    | `RETOUR_TRANSIT` | transit | central | Écart settled as `Retour au stock central` |
    | `PERTE_TRANSIT` | transit | null | Écart settled as `Déclarer une perte` |

  - Nothing enters a satellite's stock before that satellite confirms the reception.
- **Quantities.**
  - All quantities are in base units (`unite_base`). A demande is written in units, and the screen also shows the box equivalent with `quantiteLisible`.
  - A scan adds one box (`unitesParBoite`), capped at what is still allowed: the remaining granted quantity at preparation, the remaining shipped quantity at reception, and the lot's stock.
  - Nothing is shipped beyond the granted quantity, and nothing is received beyond the shipped quantity.
- **Numbering:** `DEM-<year>-<5 digits>`, from sequence `demande_numero_seq`, where the year is the creation date's year (clock).
- **Locking:** every status change locks the demande row (`DemandeRepository.findVerrouilleById`, `PESSIMISTIC_WRITE`) before reading its status.
- **Exact French copy fixed by the spec:**
  - Menus and titles: `Ma pharmacie`, `Demandes`, `À réceptionner`, `Mouvements`, `Demandes des pharmacies`, `Écarts à traiter`, `Envois non réceptionnés`, `En transit`, `Bon de transfert`.
  - Labels: `Urgent`, `Quantité accordée`, `Accordé`, `Préparé`, `Envoyé`, `Reçu`.
  - Reasons: `Stock insuffisant`, `Rupture`, `Autre`, `Manquant`, `Endommagé`.
  - Buttons: `Refuser`, `Confirmer l'envoi`, `Confirmer la réception`, `Retour au stock central`, `Déclarer une perte`.
  - Message: `Ce lot ne fait pas partie de cet envoi`.
  - Role: `Pharmacie satellite`.
  - Statuses: `Brouillon`, `Envoyée`, `Validée`, `Expédiée`, `Reçue`, `Reçue avec écart`, `Clôturée`, `Refusée`, `Annulée`.
- **Visual work (Tasks 9–15):** follow the `frontend-design` skill within the existing design system.

## Review Focus

1. **The same dispatch confirmed twice** (double click, or two preparers on one demande) → the stock moves once, and the second call gets 409 `DEMANDE_STATUT_INVALIDE`. Tests:
   - Task 5 `expedierDeuxFois`;
   - Task 5 `ExpeditionConcurrenceTest.expeditionPendantUneAutre`.
2. **A satellite account typing another pharmacy's demande id or a central URL** → 404 for the demande, 403 for central endpoints, and nothing is revealed. Tests:
   - Task 1 `satelliteNAccedePasAuxEcransCentraux`;
   - Task 2 `maPharmacieNeMontreQueSonStock`;
   - Task 3 `demandeDUneAutrePharmacieIntrouvable`.
3. **A reception where lines are short or never scanned** → every missing unit stays in `En transit`, and the lot's total over central + transit + satellites is unchanged until the écart is settled. Tests:
   - Task 6 `conservationDesQuantites`;
   - Task 7 `deuxEcartsUnSeulTraite`.
4. **Stock that changes between the preparation scans and `Confirmer l'envoi`** (another dispatch used the lot, or the lot expired overnight) → the whole dispatch is refused, nothing moves, and the demande stays `VALIDEE`. Tests:
   - Task 5 `stockInsuffisantRienNEstEnregistre`;
   - Task 5 `lotPerime`.
5. **A preparation or reception draft left in the browser for a demande whose status changed meanwhile** (someone else shipped it, or it was refused) → the draft is discarded with a clear message and never replayed. Tests:
   - Task 13 `brouillonObsolete`;
   - Task 14 `brouillonReceptionObsolete`.

---

### Task 1: Satellite accounts, transit location, access isolation — backend

**Files:**
- Create: `backend/src/main/resources/db/migration/V10__pharmacies_satellites.sql`
- Modify:
  - `backend/src/main/java/com/clinique/pharmacie/utilisateur/{Role,AppUser,AppUserDetails,AppUserDetailsService,AppUserRepository,UtilisateurDtos,UtilisateurService}.java`
  - `backend/src/main/java/com/clinique/pharmacie/auth/{AuthController,CurrentUser}.java`
  - `backend/src/main/java/com/clinique/pharmacie/config/SecurityConfig.java`
  - `backend/src/main/java/com/clinique/pharmacie/structure/{EmplacementType,EmplacementRepository,StructureService}.java`
  - `backend/src/main/java/com/clinique/pharmacie/stock/MouvementType.java`
  - `backend/src/test/java/com/clinique/pharmacie/support/TestUsers.java`
- Test:
  - `backend/src/test/java/com/clinique/pharmacie/utilisateur/SatelliteAccesIntegrationTest.java` (new)
  - `backend/src/test/java/com/clinique/pharmacie/utilisateur/UtilisateurIntegrationTest.java` (add cases)

**Interfaces:**
- Produces:
  - **Enums:**
    - `Role.SATELLITE`.
    - `EmplacementType.TRANSIT`.
    - `MouvementType.RECEPTION_ENVOI`, `RETOUR_TRANSIT`, `PERTE_TRANSIT`.
  - **Transit location:** `EmplacementRepository.transit(): Emplacement`, a default method like `central()`.
  - **`AppUser`:** `@ManyToOne(fetch = LAZY) @JoinColumn(name = "emplacement_id") Emplacement emplacement`, with getter and setter.
  - **`AppUserDetails`:**
    - New accessors: `Long emplacementId()`, `String emplacementNom()`, `boolean estSatellite()`.
    - `AppUserDetailsService` loads the user with `AppUserRepository.findWithEmplacementByUsername(String)` (`@EntityGraph(attributePaths = "emplacement")`). There is no transaction at login, so a lazy proxy would fail.
  - **`CurrentUser.details(): AppUserDetails`**: the connected user (same lookup as `id()`).
  - **DTOs:**
    - `UtilisateurResponse` adds `Long emplacementId, String emplacementNom`.
    - `CreerUtilisateurRequest` and `ModifierUtilisateurRequest` add `Long emplacementId` (optional).
    - `AuthController.MeResponse` adds `Long emplacementId, String emplacementNom`.
  - **`TestUsers`:**
    - `satellite(long emplacementId): RequestPostProcessor`, for user `satellite-<emplacementId>`, created on first use with role `SATELLITE` and that emplacement.
    - `detailsSatellite(long emplacementId): AppUserDetails`.
  - **`StructureService.listerEmplacements()`:** orders `CENTRAL`, then `TRANSIT`, then satellites by name.
- Rules:
  - **Satellite role:**
    - Role `SATELLITE` requires `emplacementId`, else 400 `EMPLACEMENT_REQUIS`.
    - It must be an emplacement of type `SATELLITE`, else 400 `EMPLACEMENT_INVALIDE`. Unknown → 404 `EMPLACEMENT_INTROUVABLE`.
    - For any other role, `emplacementId` is ignored and stored null, also when a satellite account changes role.
  - **`SecurityConfig` matchers, in this order:**

    | Paths | Rule |
    |---|---|
    | `/api/auth/login`, `/api/auth/csrf`; `GET` établissement and logo | `permitAll` |
    | `/api/auth/**`, `GET /api/codes/decoder`, `/api/demandes/**` | `authenticated()` |
    | `/api/ma-pharmacie/**` | `hasRole("SATELLITE")` |
    | `/api/**` | `hasAnyRole("ADMIN", "PHARMACIEN", "PREPARATEUR", "CONSULTATION")` |

- [ ] **Step 1: Migration** (`V10__pharmacies_satellites.sql`)

  The `drop constraint` names are PostgreSQL's generated names:
  - `app_user_role_check`, `emplacement_type_check`, `mouvement_type_check`: column checks;
  - `emplacement_check`: the two-column table check of V1.

  If Flyway reports that one does not exist, read the real name with `select conname from pg_constraint where conrelid = '<table>'::regclass` and use it. Do not add `if exists`.

```sql
alter table app_user drop constraint app_user_role_check;
alter table app_user add constraint app_user_role_check
    check (role in ('ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION', 'SATELLITE'));
alter table app_user add column emplacement_id bigint references emplacement (id);
alter table app_user add constraint app_user_satellite_check check ((role = 'SATELLITE') = (emplacement_id is not null));

alter table emplacement drop constraint emplacement_type_check;
alter table emplacement add constraint emplacement_type_check check (type in ('CENTRAL', 'SATELLITE', 'TRANSIT'));
alter table emplacement drop constraint emplacement_check;
alter table emplacement add constraint emplacement_unite_check check ((type = 'SATELLITE') = (unite_id is not null));
create unique index ux_emplacement_transit on emplacement (type) where type = 'TRANSIT';
insert into emplacement (type, nom) values ('TRANSIT', 'En transit');

alter table mouvement drop constraint mouvement_type_check;
alter table mouvement add constraint mouvement_type_check check (type in ('STOCK_INITIAL', 'RECEPTION', 'ENVOI',
    'RETOUR_SERVICE', 'RETOUR_FOURNISSEUR', 'AJUSTEMENT_INVENTAIRE', 'DESTRUCTION', 'RECEPTION_ENVOI',
    'RETOUR_TRANSIT', 'PERTE_TRANSIT'));
```

- [ ] **Step 2: Failing tests**

  Setup: satellite `Chirurgie` / `Bloc 1`, whose `nom` is `Chirurgie – Bloc 1`.

  - **`UtilisateurIntegrationTest`:**
    - `creerCompteSatellite`: admin POST `{username "bloc1", nomComplet "Bloc 1", role "SATELLITE", motDePasse "bloc1-2026", emplacementId}` → 201, `$.emplacementNom == "Chirurgie – Bloc 1"`.
    - `satelliteSansPharmacie` → 400 `EMPLACEMENT_REQUIS`.
    - `pharmacieCentraleRefusee`: `emplacementId` = central → 400 `EMPLACEMENT_INVALIDE`.
    - `autreRoleSansPharmacie`: role `PREPARATEUR` with an `emplacementId` → 201, `$.emplacementId` null.
    - `changerDeRoleRetireLaPharmacie`: PUT the satellite account to `CONSULTATION` → `$.emplacementId` null.
  - **`SatelliteAccesIntegrationTest`:**
    - `meDonneLaPharmacie`: create `bloc1` through the service, then a real POST `/api/auth/login` (as in `AuthIntegrationTest`) → `$.role == "SATELLITE"`, `$.emplacementNom == "Chirurgie – Bloc 1"`.
    - `satelliteNAccedePasAuxEcransCentraux` (Review Focus 2): `@ParameterizedTest` over these paths, each GET as `users.satellite(sat)` → 403:
      - `/api/stock`, `/api/mouvements`, `/api/receptions`, `/api/bons-demande`;
      - `/api/fournisseurs`, `/api/produits`, `/api/utilisateurs`, `/api/services`, `/api/emplacements`.
    - `satelliteDecodeUnCode`: GET `/api/codes/decoder?valeur=L00000001` → 200.
    - `transitEtNouveauxMouvements`:
      - `emplacements.transit().getNom() == "En transit"`.
      - `StockService.enregistrer` accepts each movement in turn on one lot:
        1. `RECEPTION` (null → central, 10);
        2. `ENVOI` (central → transit, 10);
        3. `RECEPTION_ENVOI` (transit → sat, 4);
        4. `RETOUR_TRANSIT` (transit → central, 3);
        5. `PERTE_TRANSIT` (transit → null, 3).
      - Afterwards: central 3, transit 0, sat 4.

- [ ] **Step 3: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest='UtilisateurIntegrationTest,SatelliteAccesIntegrationTest'`

  Expected: compilation failure (no `Role.SATELLITE`).

- [ ] **Step 4: Implement** per Interfaces.

- [ ] **Step 5: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS. Existing tests stay green: `/api/emplacements` now lists `En transit` second.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(satellites): comptes de pharmacie satellite, emplacement En transit et accès limité"
```

---

### Task 2: Stock reads — `En transit` column, Ma pharmacie stock and movements — backend

**Files:**
- Modify: `backend/src/main/java/com/clinique/pharmacie/stock/{StockLectures,StockDtos,StockController}.java`
- Create: `backend/src/main/java/com/clinique/pharmacie/stock/MaPharmacieController.java`
- Test:
  - `backend/src/test/java/com/clinique/pharmacie/stock/StockControllerIntegrationTest.java` (add a case)
  - `backend/src/test/java/com/clinique/pharmacie/stock/MaPharmacieIntegrationTest.java` (new)

**Interfaces:**
- Consumes: `TestUsers.satellite`, `EmplacementRepository.transit()`, the new movement types (Task 1).
- Produces:
  - **`StockProduitResponse`:** adds `long quantiteTransit`, placed after `quantiteCentrale`. It is the sum over the `TRANSIT` emplacement. `quantiteTotale` already counts every emplacement.
  - **`StockDtos.LotEmplacementResponse`:** `(long produitId, String produitCode, String produitNom, String uniteBase, int unitesParBoite, long lotId, String numeroLot, LocalDate datePeremption, int quantite)`.
  - **`StockLectures`:**
    - `stockEmplacement(long emplacementId): List<LotEmplacementResponse>`: lots with `quantite > 0` at that emplacement, ordered `lower(produit.nom), date_peremption, lot.id`.
    - `mouvements(Long produitId, Long lotId, Long emplacementId, int page, int size)`. When `emplacementId` is set, it adds `(m.source_id = :e or m.destination_id = :e)`. `StockController` passes `null`.
  - **API, `SATELLITE` only**, scoped by `CurrentUser.details().emplacementId()`, never by a parameter:
    - `GET /api/ma-pharmacie/stock` → `List<LotEmplacementResponse>`.
    - `GET /api/ma-pharmacie/mouvements?page=&size=` → `PageResponse<MouvementResponse>`.

- [ ] **Step 1: Failing tests**

  Setup: product `Seringue 5 ml`, 100 units per box. Lot `L1` has 100 units in central. Use `StockService` directly.

  - `colonneEnTransit` (`StockControllerIntegrationTest`): after `ENVOI` of 30 from central to transit, GET `/api/stock?q=Seringue` → `quantiteCentrale 70`, `quantiteTransit 30`, `quantiteTotale 100`.
  - **`MaPharmacieIntegrationTest`**, with two satellites A (`Chirurgie`/`Bloc 1`) and B (`Gynécologie`/`Salle 2`):
    - `maPharmacieNeMontreQueSonStock` (Review Focus 2):
      - Setup: `ENVOI` 30 to transit, then `RECEPTION_ENVOI` 10 to A and 5 to B.
      - As A, GET `/api/ma-pharmacie/stock` → exactly one row, with `quantite 10` and `numeroLot "L1"`.
    - `mesMouvements`: as A, GET `/api/ma-pharmacie/mouvements` → `total == 1`, type `RECEPTION_ENVOI`, `destinationNom == "Chirurgie – Bloc 1"`.
    - `centralNAccedePasAMaPharmacie`: pharmacien GET `/api/ma-pharmacie/stock` → 403.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest='StockControllerIntegrationTest,MaPharmacieIntegrationTest'`

  Expected: failures (`quantiteTransit` absent, 404 on `/api/ma-pharmacie`).

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(stock): colonne En transit, stock et mouvements de ma pharmacie"
```

---

### Task 3: Demandes — data model and the satellite's side — backend

**Files:**
- Create:
  - `backend/src/main/resources/db/migration/V11__demandes.sql`
  - `backend/src/main/java/com/clinique/pharmacie/demande/{Demande,LigneDemande,LigneEnvoi,StatutDemande,MotifAccord,MotifReception,TraitementEcart,DemandeRepository,DemandeDtos,DemandeService,DemandeLectures,DemandeController}.java`
- Modify: `backend/src/test/java/com/clinique/pharmacie/support/Fixtures.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/DemandeIntegrationTest.java`

**Interfaces:**
- Consumes: `AppUserDetails.emplacementId()/estSatellite()`, `CurrentUser.details()`, `EmplacementRepository`, `ProduitRepository`, `AppUserRepository`, `Clock`, `JdbcClient`.
- Produces (all later tasks rely on these names):
  - **Enums:**
    - `StatutDemande { BROUILLON, ENVOYEE, VALIDEE, EXPEDIEE, RECUE, RECUE_ECART, CLOTUREE, REFUSEE, ANNULEE }`
    - `MotifAccord { STOCK_INSUFFISANT, RUPTURE, AUTRE }`
    - `MotifReception { MANQUANT, ENDOMMAGE, AUTRE }`
    - `TraitementEcart { RETOUR_CENTRAL, PERTE }`
  - **Entities:**
    - `Demande`: lines `@OneToMany(mappedBy, cascade ALL, orphanRemoval)` ordered by id, and `envois` as `@OneToMany` of `LigneEnvoi`.
    - `LigneDemande`.
    - `LigneEnvoi`: `@ManyToOne LigneDemande`, `@ManyToOne Lot`.
    - Timestamps are `Instant`. DTOs convert them to `OffsetDateTime` at `ClockConfig.ZONE`.
  - **`DemandeRepository`:**
    - `findVerrouilleById(long)`: `@Lock(PESSIMISTIC_WRITE)`.
    - `findDetailById(long)`: fetch joins on emplacement, creator, lines and their products.
  - **Requests (`DemandeDtos`):**
    - `DemandeRequest(boolean urgent, @Size(max=1000) String note, @NotNull @Size(max=500) List<@Valid @NotNull LigneDemandeRequest> lignes)`
    - `LigneDemandeRequest(@NotNull Long produitId, @NotNull @Min(1) Integer quantite)`
  - **Responses (`DemandeDtos`):**
    - `DemandeResponse(long id, String numero, long emplacementId, String emplacementNom, StatutDemande statut, boolean urgent, String note, String motifRefus, String creePar, OffsetDateTime creeLe, OffsetDateTime envoyeeLe, String valideePar, OffsetDateTime valideeLe, String expedieePar, OffsetDateTime expedieeLe, String recuePar, OffsetDateTime recueLe, OffsetDateTime clotureeLe, List<LigneDemandeResponse> lignes, List<LigneEnvoiResponse> envois)`
    - `LigneDemandeResponse(long id, long produitId, String produitCode, String produitNom, String formeDosage, String uniteBase, int unitesParBoite, int quantiteDemandee, Integer quantiteAccordee, MotifAccord motif, String motifTexte, int quantiteEnvoyee, long stockCentral)`
      - `quantiteEnvoyee` = sum of its `LigneEnvoi`.
      - `stockCentral` = the same number as `quantiteCentrale` on the stock screen.
    - `LigneEnvoiResponse(long id, long ligneDemandeId, long produitId, String produitNom, String uniteBase, int unitesParBoite, long lotId, String numeroLot, LocalDate datePeremption, String codeLot, int quantiteEnvoyee, Integer quantiteRecue, MotifReception motif, String motifTexte, TraitementEcart traitement, String traitementMotif, String traitePar, OffsetDateTime traiteLe)`
      - `codeLot = EtiquetteService.codeInterne(lotId)`.
    - `DemandeResumeResponse(long id, String numero, String emplacementNom, StatutDemande statut, boolean urgent, OffsetDateTime creeLe, OffsetDateTime envoyeeLe, OffsetDateTime expedieeLe, int nombreLignes)`
    - `ProduitDemandableResponse(long produitId, String code, String nom, String formeDosage, String uniteBase, int unitesParBoite, long quantiteCentrale)`
    - `CompteursResponse(long aTraiter, long aReceptionner, long ecarts)`
  - **`DemandeService`:**
    - Satellite operations, each `@Transactional`, with `AppUserDetails u`:
      - `creer(DemandeRequest, AppUserDetails): DemandeResponse`
      - `modifier(long id, DemandeRequest, AppUserDetails): DemandeResponse`
      - `envoyer(long id, AppUserDetails): DemandeResponse`
      - `annuler(long id, AppUserDetails): DemandeResponse`
    - Reads:
      - `detail(long id, AppUserDetails): DemandeResponse`
      - `lister(boolean aTraiter, List<StatutDemande> statuts, Long emplacementId, int page, int size, AppUserDetails): PageResponse<DemandeResumeResponse>`
    - `trouverVisible(long id, AppUserDetails): Demande` (package-private), the scope check shared with Tasks 4–8:
      - A satellite sees only demandes of its own emplacement.
      - A central account sees every status except `BROUILLON`.
      - Otherwise → 404 `DEMANDE_INTROUVABLE`.
  - **`DemandeLectures`:**
    - `produits(String q): List<ProduitDemandableResponse>`: active products, name or code contains `q` case-insensitively, at most 20, ordered by name. Blank `q` → empty list.
    - `compteurs(AppUserDetails): CompteursResponse`:
      - Central accounts: `aTraiter` = count of `ENVOYEE` + `VALIDEE`; `ecarts` = count of untreated écart lines (Task 7 fills these; the query is written now); `aReceptionner = 0`.
      - Satellite: `aReceptionner` = its `EXPEDIEE` demandes; the others are 0.
  - **API (`/api/demandes`):**

    | Method | Path | Body | Response | Roles |
    |---|---|---|---|---|
    | `POST` | `/` | `DemandeRequest` | 201 `DemandeResponse` | SATELLITE |
    | `PUT` | `/{id}` | `DemandeRequest` | `DemandeResponse` | SATELLITE |
    | `POST` | `/{id}/envoyer` | none | `DemandeResponse` | SATELLITE |
    | `POST` | `/{id}/annuler` | none | `DemandeResponse` | SATELLITE |
    | `GET` | `/{id}` | none | `DemandeResponse` | all |
    | `GET` | `/?aTraiter=&statut=…&emplacementId=&page=&size=` | none | `PageResponse<DemandeResumeResponse>` | all |
    | `GET` | `/produits?q=` | none | `List<ProduitDemandableResponse>` | all |
    | `GET` | `/compteurs` | none | `CompteursResponse` | all |

  - **List ordering:**
    - Satellite: its own demandes, filtered by `statut` when given, ordered `cree_le desc, id desc`. `emplacementId` and `aTraiter` are ignored.
    - Central with `aTraiter=true`: statuses `ENVOYEE`, `VALIDEE`, ordered `urgent desc, envoyee_le asc, id asc` (spec §7.3).
    - Central otherwise: every status except `BROUILLON`, ordered `envoyee_le desc, id desc`, filtered by `statut` and `emplacementId` when given.
  - **Fixtures helpers (Tasks 4–8):**
    - `demandeEnvoyee(long emplacementId, long produitId, int unites): long`: created and sent through `DemandeService` as `users.detailsSatellite(emplacementId)`.
    - `stockCentral(long lotId, int unites)`: a `RECEPTION` movement from null to central.
- Rules:
  - **Creation:**
    - `creer` requires a satellite account, else 403 through `@PreAuthorize("hasRole('SATELLITE')")`.
    - The emplacement is the account's.
    - If the emplacement is inactive → 409 `PHARMACIE_INACTIVE`.
  - **Lines:**
    - Unknown product → 404 `PRODUIT_INTROUVABLE`. Inactive product → 409 `PRODUIT_INACTIF`.
    - The same product twice is merged into one line by adding the quantities.
    - A line above 1,000,000 units → 400 `QUANTITE_INVALIDE`.
    - A draft may have zero lines.
  - **Changes:**
    - `modifier` requires `BROUILLON`, else 409 `DEMANDE_NON_MODIFIABLE`. It replaces all lines.
    - `envoyer` requires `BROUILLON` (else 409 `DEMANDE_NON_MODIFIABLE`) and at least one line (else 409 `DEMANDE_SANS_LIGNE`). An inactive line product → 409 `PRODUIT_INACTIF`. An inactive pharmacy → 409 `PHARMACIE_INACTIVE`.
    - On success: `ENVOYEE`, `envoyee_le = now(clock)`.
    - `annuler` is allowed from `BROUILLON` or `ENVOYEE`, else 409 `DEMANDE_NON_ANNULABLE`.
  - **Numbering:** `numero = "DEM-%d-%05d"`, from the year of `now(clock)` in `ClockConfig.ZONE` and `nextval('demande_numero_seq')`.

- [ ] **Step 1: Migration** (`V11__demandes.sql`)

```sql
create sequence demande_numero_seq;

create table demande (
    id             bigserial primary key,
    numero         varchar(20) not null unique,
    emplacement_id bigint not null references emplacement (id),
    urgent         boolean not null default false,
    note           varchar(1000),
    statut         varchar(20) not null check (statut in ('BROUILLON', 'ENVOYEE', 'VALIDEE', 'EXPEDIEE', 'RECUE',
                                                          'RECUE_ECART', 'CLOTUREE', 'REFUSEE', 'ANNULEE')),
    motif_refus    varchar(500),
    cree_par       bigint not null references app_user (id),
    cree_le        timestamptz not null,
    envoyee_le     timestamptz,
    validee_par    bigint references app_user (id),
    validee_le     timestamptz,
    expediee_par   bigint references app_user (id),
    expediee_le    timestamptz,
    recue_par      bigint references app_user (id),
    recue_le       timestamptz,
    cloturee_le    timestamptz
);
create index ix_demande_emplacement on demande (emplacement_id, cree_le desc);
create index ix_demande_statut on demande (statut);

create table ligne_demande (
    id                bigserial primary key,
    demande_id        bigint not null references demande (id) on delete cascade,
    produit_id        bigint not null references produit (id),
    quantite_demandee integer not null check (quantite_demandee > 0),
    quantite_accordee integer check (quantite_accordee >= 0 and quantite_accordee <= quantite_demandee),
    motif             varchar(20) check (motif in ('STOCK_INSUFFISANT', 'RUPTURE', 'AUTRE')),
    motif_texte       varchar(300),
    unique (demande_id, produit_id)
);

create table ligne_envoi (
    id                bigserial primary key,
    demande_id        bigint not null references demande (id),
    ligne_demande_id  bigint not null references ligne_demande (id),
    lot_id            bigint not null references lot (id),
    quantite_envoyee  integer not null check (quantite_envoyee > 0),
    quantite_recue    integer check (quantite_recue >= 0 and quantite_recue <= quantite_envoyee),
    motif             varchar(20) check (motif in ('MANQUANT', 'ENDOMMAGE', 'AUTRE')),
    motif_texte       varchar(300),
    traitement        varchar(20) check (traitement in ('RETOUR_CENTRAL', 'PERTE')),
    traitement_motif  varchar(300),
    traite_par        bigint references app_user (id),
    traite_le         timestamptz,
    unique (demande_id, lot_id)
);
create index ix_ligne_envoi_ecart on ligne_envoi (demande_id) where traitement is null;
```

- [ ] **Step 2: Failing tests** (`DemandeIntegrationTest`)

  Setup:
  - Product `Seringue 5 ml`, 100 units per box.
  - Satellites A = `Chirurgie`/`Bloc 1` and B = `Gynécologie`/`Salle 2`.
  - Lot `L1` with 300 units in central.

  Tests:
  - `creerBrouillon`: as A, POST `{urgent: true, lignes: [{produit, 250}]}` → 201 with:
    - `$.numero` matching `DEM-2026-\d{5}`;
    - `$.statut == "BROUILLON"`, `$.emplacementNom == "Chirurgie – Bloc 1"`;
    - line `quantiteDemandee 250`, `stockCentral 300`, `quantiteAccordee` null.
  - `memeProduitFusionne`: lines 100 + 50 of the same product → one line of 150.
  - `envoyerPuisModifierRefuse`: `envoyer` → `ENVOYEE`, `$.envoyeeLe` starts with `2026-12-08T10:00`. Then PUT → 409 `DEMANDE_NON_MODIFIABLE`.
  - `envoyerSansLigne` → 409 `DEMANDE_SANS_LIGNE`.
  - `annulerAvantValidation`: `ENVOYEE` → `annuler` → `ANNULEE`.
  - `demandeDUneAutrePharmacieIntrouvable` (Review Focus 2):
    - As B: GET, PUT and `annuler` on A's demande → 404 `DEMANDE_INTROUVABLE`.
    - B's list has `total == 0`.
  - `centralNeVoitPasLesBrouillons`: pharmacien list has `total == 0` while A has one draft. GET `/{id}` of the draft → 404.
  - `aTraiterUrgentesDAbord`:
    - Setup: three sent demandes, in order: normal, urgent, normal.
    - `?aTraiter=true` → the urgent one first, then the two others by ascending id.
  - `centralNePeutPasCreer`: pharmacien POST → 403.
  - `rechercheProduitAvecStockCentral`: GET `/produits?q=serin` → `[0].quantiteCentrale == 300`, `[0].unitesParBoite == 100`.
  - `compteurs`: with one `ENVOYEE` demande:
    - pharmacien `aTraiter == 1`;
    - A `aReceptionner == 0`.

- [ ] **Step 3: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest=DemandeIntegrationTest`

  Expected: compilation failure (no `demande` package).

- [ ] **Step 4: Implement** per Interfaces. `LigneEnvoi` is mapped now. Tasks 5–7 write it.

- [ ] **Step 5: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(demandes): demandes des pharmacies satellites — brouillon, envoi, annulation, liste et compteurs"
```

---

### Task 4: Validation and refusal by the pharmacist — backend

**Files:**
- Modify: `backend/src/main/java/com/clinique/pharmacie/demande/{DemandeService,DemandeDtos,DemandeController}.java`, `backend/src/test/java/com/clinique/pharmacie/support/Fixtures.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/DemandeValidationIntegrationTest.java`

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `ValiderRequest(@NotNull @Size(min=1, max=500) List<@Valid @NotNull AccordRequest> lignes)`
  - `AccordRequest(@NotNull Long ligneId, @NotNull @Min(0) Integer quantiteAccordee, MotifAccord motif, @Size(max=300) String motifTexte)`
  - `RefuserRequest(@NotBlank @Size(max=500) String motif)`
  - `DemandeService.valider(long id, ValiderRequest, AppUserDetails): DemandeResponse`, `refuser(long id, RefuserRequest, AppUserDetails): DemandeResponse`
  - API: `POST /api/demandes/{id}/valider` and `POST /api/demandes/{id}/refuser`, both `PHARMACIEN`.
  - Fixtures: `demandeValidee(long emplacementId, long produitId, int unites): long` (sent, then validated as requested).
- Rules:
  - **Validation (spec §7.3):**
    - The demande must be `ENVOYEE`, else 409 `DEMANDE_STATUT_INVALIDE`.
    - The request covers every line exactly once, else 400 `LIGNES_INCOMPLETES`.
    - `quantiteAccordee > quantiteDemandee` → 400 `QUANTITE_ACCORDEE_INVALIDE`.
    - Less than requested requires `motif`, and `AUTRE` also requires a non-blank `motifTexte`. Otherwise 400 `MOTIF_REQUIS`.
    - When equal, any motif sent is stored null.
    - Every line granted 0 → 409 `RIEN_ACCORDE` ("refuse the demande instead").
    - On success: `VALIDEE`, `validee_par`, `validee_le`.
  - **Refusal:**
    - Allowed from `ENVOYEE` or `VALIDEE`, else 409 `DEMANDE_STATUT_INVALIDE`.
    - Allowing `VALIDEE` is this plan's ruling: a validated demande that cannot be prepared at all must not stay open forever.
    - Stores `motif_refus`. Status `REFUSEE`.

- [ ] **Step 1: Failing tests**

  Setup: A sent 250 units; central has 300.

  - `validerTelQuel` → `VALIDEE`, `quantiteAccordee 250`, `valideePar == "Test pharmacien"`.
  - `accordeMoinsAvecMotif`: 200 with `STOCK_INSUFFISANT` → stored, with `quantiteDemandee` still 250.
  - `accordeMoinsSansMotif` → 400 `MOTIF_REQUIS`.
  - `autreSansTexte`: `AUTRE` with `"  "` → 400 `MOTIF_REQUIS`.
  - `accordeAuDela`: 300 → 400 `QUANTITE_ACCORDEE_INVALIDE`.
  - `rienAccorde`: 0 with `RUPTURE` → 409 `RIEN_ACCORDE`.
  - `lignesIncompletes`: a two-line demande, request with one line → 400 `LIGNES_INCOMPLETES`.
  - `validerDeuxFois` → 409 `DEMANDE_STATUT_INVALIDE`.
  - `refuserVisibleParLaPharmacie`: refuse with `"Produit non référencé"` → `REFUSEE`. A's GET shows `motifRefus`.
  - `refuserSansMotif`: `{motif: ""}` → 400 `VALIDATION`.
  - `preparateurNePeutPasValider` → 403.
  - `valideeResteATraiter`: after validation, the pharmacien's `compteurs.aTraiter == 1`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest=DemandeValidationIntegrationTest`

  Expected: 404/405 on `/valider`.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(demandes): validation avec quantité accordée et motif, refus motivé"
```

---

### Task 5: Dispatch (`Confirmer l'envoi`) — backend

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/demande/ExpeditionService.java`
- Modify: `backend/src/main/java/com/clinique/pharmacie/demande/{DemandeDtos,DemandeLectures,DemandeController}.java`, `backend/src/test/java/com/clinique/pharmacie/support/Fixtures.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/{ExpeditionIntegrationTest,ExpeditionConcurrenceTest}.java`

**Interfaces:**
- Consumes: Tasks 3–4, `StockService.enregistrer`, `EmplacementRepository.central()/transit()`, `LotRepository`.
- Produces:
  - **Requests:**
    - `ExpedierRequest(@NotNull @Size(min=1, max=500) List<@Valid @NotNull LigneExpeditionRequest> lignes)`
    - `LigneExpeditionRequest(@NotNull Long ligneDemandeId, @NotNull Long lotId, @NotNull @Min(1) Integer quantite)`
  - **Response:** `LotCentralResponse(long produitId, long lotId, String numeroLot, LocalDate datePeremption, int quantite)`.
  - **Methods:**
    - `ExpeditionService.expedier(long id, ExpedierRequest, AppUserDetails): DemandeResponse`.
    - `DemandeLectures.lotsCentraux(long demandeId): List<LotCentralResponse>`:
      - the central lots of the demande's products, with `quantite > 0` and not expired (`date_peremption >= today`);
      - ordered by product, then `date_peremption, lot.id` (FEFO).
  - **API:**
    - `POST /api/demandes/{id}/expedier` (`PHARMACIEN`, `PREPARATEUR`) → `DemandeResponse`.
    - `GET /api/demandes/{id}/lots-centraux` (`PHARMACIEN`, `PREPARATEUR`).
  - **Fixtures:** `demandeExpediee(long emplacementId, long produitId, long lotId, int unites): long`, which validates, then ships the whole quantity from `lotId`.
- Rules (spec §7.4–7.5):
  - **Order of work:**
    1. Lock the demande. It must be `VALIDEE`, else 409 `DEMANDE_STATUT_INVALIDE`.
    2. Run every check below.
    3. Only then write anything. So no movement is written for a refused request, in the test transaction as in production.
  - **Checks:**
    - `ligneDemandeId` not on this demande → 400 `LIGNE_INCONNUE`.
    - The lot belongs to another product → 400 `LOT_AUTRE_PRODUIT`.
    - The lot is expired (`date_peremption < today`) → 409 `LOT_PERIME`.
    - The same (line, lot) twice → 400 `LIGNES_EN_DOUBLE`.
    - The sum per line exceeds `quantite_accordee` → 409 `PREPARATION_DEPASSE_ACCORDE`.
    - A lot's quantity, summed over the request, exceeds its central stock → 409 `STOCK_INSUFFISANT`.
  - **Writes:**
    - Each line whose prepared sum is below `quantite_accordee` gets `quantite_accordee` = that sum (0 if the line is absent from the request). Its `motif` becomes `STOCK_INSUFFISANT` if it was null.
    - One `LigneEnvoi` per (line, lot).
    - One `ENVOI` movement per (line, lot), from central to transit.
  - **Result:** `EXPEDIEE`, with `expediee_par` and `expediee_le`.

- [ ] **Step 1: Failing tests**

  Setup: lot `L1` with 300 units, péremption 2027-03-31.

  **`ExpeditionIntegrationTest`:**
  - `expedierDeplaceVersTransit`:
    - Request: 250 units from `L1`.
    - Result: `EXPEDIEE`; stock `L1` central 50, transit 250; `envois[0].codeLot` matches `L\d{8}`.
    - Exactly one `ENVOI` movement, with `document_type = 'DEMANDE'`.
  - `deuxLotsPourUneLigne`: `L1` 100 + `L2` (2027-06-30) 150 → two envois.
  - `moinsQueLAccordeAjusteLAccord`: 200 prepared of 250 granted → `quantiteAccordee 200`, `motif STOCK_INSUFFISANT`, `quantiteDemandee 250`.
  - `depasseLAccordeRefuse`: 260 → 409 `PREPARATION_DEPASSE_ACCORDE`, `L1` central still 300.
  - `lotDUnAutreProduit` → 400 `LOT_AUTRE_PRODUIT`.
  - `lotPerime` (Review Focus 4): a lot with péremption 2026-12-01 and stock in central → 409 `LOT_PERIME`.
  - `stockInsuffisantRienNEstEnregistre` (Review Focus 4):
    - Setup: two lines; the second line's lot has 10 in central; the request asks 20 from it.
    - Result: 409 `STOCK_INSUFFISANT`.
    - Afterwards: still `VALIDEE`; the first lot's central stock is unchanged; `ligne_envoi` count 0; no `ENVOI` movement.
  - `expedierDeuxFois` (Review Focus 1): the second call → 409 `DEMANDE_STATUT_INVALIDE`, central `L1` is 50 (moved once).
  - `lotsCentrauxFefo`: an expired lot and two valid lots → only the two valid ones, earliest péremption first.
  - `satelliteNePeutPasExpedier` → 403.

  **`ExpeditionConcurrenceTest`** (Review Focus 1). Copy the pattern of `achat/BonDemandeConcurrenceTest`:
  - `@Transactional(propagation = NOT_SUPPORTED)`, `TransactionTemplate`, delete-based cleanup.
  - Set up by SQL only:
    - product, lot, a `stock` row inserted directly (no movement), satellite unit;
    - a `VALIDEE` demande with one line.
  - `expeditionPendantUneAutre`:
    1. Thread A locks the row (`select … for update`), sets `statut = 'EXPEDIEE'`, sleeps 500 ms, then commits.
    2. Thread B starts once A holds the lock and calls `expedier` → `BusinessException` with code `DEMANDE_STATUT_INVALIDE`.
    3. The `stock` row is unchanged, and the lot has zero `ENVOI` movements.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest='ExpeditionIntegrationTest,ExpeditionConcurrenceTest'`

  Expected: compilation failure (`ExpeditionService` missing).

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(demandes): confirmation de l'envoi vers En transit, accord ajusté au préparé"
```

---

### Task 6: Reception by the satellite — backend

**Files:**
- Modify: `backend/src/main/java/com/clinique/pharmacie/demande/{ExpeditionService,DemandeDtos,DemandeController}.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/ReceptionEnvoiIntegrationTest.java`

**Interfaces:**
- Consumes: Task 5.
- Produces:
  - `ReceptionEnvoiRequest(@NotNull @Size(min=1, max=500) List<@Valid @NotNull LigneReceptionEnvoiRequest> lignes)`
  - `LigneReceptionEnvoiRequest(@NotNull Long ligneEnvoiId, @NotNull @Min(0) Integer quantiteRecue, MotifReception motif, @Size(max=300) String motifTexte)`
  - `ExpeditionService.receptionner(long id, ReceptionEnvoiRequest, AppUserDetails): DemandeResponse`
  - API: `POST /api/demandes/{id}/receptionner` (`SATELLITE`, own demande, else 404).
- Rules (spec §7.6):
  - **Checks:**
    - Lock the demande. It must be `EXPEDIEE`, else 409 `DEMANDE_STATUT_INVALIDE`.
    - The request covers every `LigneEnvoi` exactly once, else 400 `LIGNES_INCOMPLETES`.
    - `quantiteRecue > quantiteEnvoyee` → 400 `QUANTITE_RECUE_TROP_GRANDE`.
    - Less than sent requires `motif`, and `AUTRE` also requires a non-blank `motifTexte`. Otherwise 400 `MOTIF_REQUIS`.
    - When equal, any motif is stored null.
  - **Writes:**
    - Store `quantite_recue` and the motif.
    - Write one `RECEPTION_ENVOI` movement from transit to the satellite for each line with `quantiteRecue > 0`.
  - **Result:**
    - `RECUE` if every line matches, else `RECUE_ECART`. Also set `recue_par` and `recue_le`.
    - The missing units stay in transit.

- [ ] **Step 1: Failing tests**

  Setup: `demandeExpediee(A, produit, L1, 250)`, with `L1` at 300 to start.

  - `rienNEntreAvantConfirmation` (spec §2): before reception, stock `L1` at A = 0 and transit = 250.
  - `receptionComplete` → `RECUE`; A 250; transit 0.
  - `receptionAvecEcart`: 240 with `MANQUANT` → `RECUE_ECART`; A 240; transit 10.
  - `conservationDesQuantites` (Review Focus 3): after `receptionAvecEcart`, central + transit + A for `L1` = 300.
  - `ecartSansMotif` → 400 `MOTIF_REQUIS`.
  - `plusQueLEnvoye`: 251 → 400 `QUANTITE_RECUE_TROP_GRANDE`.
  - `ligneManquanteDansLaRequete`: two envoi lines, request with one → 400 `LIGNES_INCOMPLETES`.
  - `autrePharmacieNePeutPasReceptionner`: B → 404 `DEMANDE_INTROUVABLE`.
  - `pharmacienNePeutPasReceptionner` → 403.
  - `compteurAReceptionner`: A's `aReceptionner` is 1 before reception, 0 after.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest=ReceptionEnvoiIntegrationTest`

  Expected: 404/405 on `/receptionner`.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(demandes): réception de l'envoi par la pharmacie satellite, écarts gardés En transit"
```

---

### Task 7: Écarts and envois not yet received — backend

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/demande/EcartController.java`
- Modify: `backend/src/main/java/com/clinique/pharmacie/demande/{ExpeditionService,DemandeLectures,DemandeDtos}.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/EcartIntegrationTest.java`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  - **Request:** `TraiterEcartRequest(@NotNull TraitementEcart traitement, @Size(max=300) String motif)`.
  - **Responses:**
    - `EcartResponse(long ligneEnvoiId, long demandeId, String demandeNumero, String emplacementNom, String produitNom, String uniteBase, int unitesParBoite, String numeroLot, LocalDate datePeremption, int quantiteEnvoyee, int quantiteRecue, int ecart, MotifReception motif, String motifTexte, OffsetDateTime recueLe)`
    - `EnvoiEnTransitResponse(long demandeId, String numero, String emplacementNom, OffsetDateTime expedieeLe, long joursDepuisEnvoi, int nombreLignes)`
  - **Methods:**
    - `ExpeditionService.traiterEcart(long ligneEnvoiId, TraiterEcartRequest, AppUserDetails): EcartTraiteResponse`, where `EcartTraiteResponse(long demandeId, StatutDemande statut)`.
    - `DemandeLectures.ecarts(): List<EcartResponse>`: untreated lines with `quantite_recue < quantite_envoyee`, ordered `recue_le, id`.
    - `DemandeLectures.envoisEnTransit(): List<EnvoiEnTransitResponse>`: `EXPEDIEE` demandes, oldest first. `joursDepuisEnvoi` is the number of days between the `expediee_le` date and today, both in `ClockConfig.ZONE`.
  - **API:** these paths are outside `/api/demandes`, so satellite accounts get 403 from `SecurityConfig`:
    - `GET /api/ecarts`;
    - `POST /api/ecarts/{ligneEnvoiId}/traiter` (`PHARMACIEN`);
    - `GET /api/envois-en-transit`.
- Rules (spec §7.7):
  - **Checks:**
    - Lock the line's demande.
    - Unknown line → 404 `ECART_INEXISTANT`. No écart on it (`quantite_recue` null or equal to sent) → 409 `ECART_INEXISTANT`. Already treated → 409 `ECART_DEJA_TRAITE`.
    - `PERTE` requires a non-blank `motif`, else 400 `MOTIF_REQUIS`.
  - **Movement**, for the écart (`envoyee − recue`):
    - `RETOUR_CENTRAL` → `RETOUR_TRANSIT`, from transit to central.
    - `PERTE` → `PERTE_TRANSIT`, from transit to null.
  - **Record:** store `traitement`, `traitement_motif`, `traite_par` and `traite_le`.
  - **Closing:** when the demande has no untreated écart left → `CLOTUREE` and `cloturee_le`.

- [ ] **Step 1: Failing tests**

  Setup: the Task 6 reception with écart, 240 of 250 with `MANQUANT`, and central at 50.

  - `listeDesEcarts`: GET `/api/ecarts` → one row with `ecart 10`, `motif MANQUANT`, `emplacementNom "Chirurgie – Bloc 1"`.
  - `retourAuStockCentral` → central 60, transit 0, demande `CLOTUREE`, list empty.
  - `declarerUnePerte`: `motif "Ampoules cassées"` →
    - transit 0, central 50;
    - one `PERTE_TRANSIT` movement of 10 with destination null;
    - `CLOTUREE`.
  - `perteSansMotif` → 400 `MOTIF_REQUIS`.
  - `deuxEcartsUnSeulTraite` (Review Focus 3): two lots, each short →
    - after one is treated, the status is still `RECUE_ECART` and the list has 1 row;
    - after the second, `CLOTUREE`.
  - `dejaTraite` → 409 `ECART_DEJA_TRAITE`.
  - `envoisNonReceptionnes`: an `EXPEDIEE` demande whose `expediee_le` is set by SQL to `2026-12-05T09:00+01` → `joursDepuisEnvoi == 3`.
  - `compteurEcarts`: the pharmacien's `compteurs.ecarts == 1` before treatment, 0 after.
  - `preparateurNePeutPasTraiter` → 403. `satelliteNeVoitPasLesEcarts`: GET `/api/ecarts` → 403.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest=EcartIntegrationTest`

  Expected: 404 on `/api/ecarts`.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(demandes): traitement des écarts (retour au stock central, perte) et envois non réceptionnés"
```

---

### Task 8: `Bon de transfert` PDF — backend

**Files:**
- Create:
  - `backend/src/main/java/com/clinique/pharmacie/document/CodeBarres.java`
  - `backend/src/main/java/com/clinique/pharmacie/demande/BonTransfertPdf.java`
- Modify:
  - `backend/src/main/java/com/clinique/pharmacie/etiquette/EtiquetteService.java` (use `CodeBarres`)
  - `backend/src/main/java/com/clinique/pharmacie/demande/DemandeController.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/demande/{BonTransfertPdfTest,BonTransfertIntegrationTest}.java`

**Interfaces:**
- Consumes:
  - `EnteteDocument`, `PolicesPdf`, `PdfText`, `EtablissementService.identite()` (plan 2);
  - `DemandeResponse` (Task 3).
- Produces:
  - `CodeBarres.dessiner(PDPageContentStream cs, String code, float x, float y, float largeur, float hauteur)`: Code 128, moved out of `EtiquetteService.barres` unchanged. The label tests stay green.
  - `BonTransfertPdf.generer(Identite identite, DemandeResponse demande): byte[]`.
  - `GET /api/demandes/{id}/bon-transfert` → `application/pdf`, `Content-Disposition: inline; filename="bon-transfert-<numero>.pdf"`.
    - Available when the status is `EXPEDIEE`, `RECUE`, `RECUE_ECART` or `CLOTUREE`, else 409 `BON_TRANSFERT_INDISPONIBLE`.
    - Scope as `trouverVisible`.
- Layout (spec §7.5): A4, margins as `BonDemandePdf`.
  - **Header:** `EnteteDocument`.
  - **Title block:**
    - Title `Bon de transfert`.
    - `Demande : DEM-…`, `Pharmacie : <emplacementNom>`, `Expédiée le : dd/MM/yyyy HH:mm`, `Préparée par : <expedieePar>`.
    - `URGENT` if urgent.
  - **Table:**
    - Columns: `Produit` (name, with the form and dosage on a smaller line), `Lot`, `Péremption`, `Quantité`, `Code`.
    - `Quantité` shows units, for example `250 pièces`, and the box equivalent on a smaller line, for example `2 boîtes + 50`.
    - `Code` shows a Code 128 of `codeLot`, about 40 × 12 mm, with the text under it.
    - One row per `LigneEnvoi`. The header row repeats on each page.
  - **Footer:**
    - Two signature frames, `Expédié par` and `Reçu par`, each with `Nom, date et signature`.
    - The page footer `Page n / N`.

- [ ] **Step 1: Failing tests**

  **`BonTransfertPdfTest`** (unit, with a hand-built `DemandeResponse`):
  - `contientLesInformations`: the text extracted with `PDFTextStripper` contains:
    - `Bon de transfert`, `DEM-2026-00042`, `Chirurgie – Bloc 1`;
    - `LOT-A`, `L00000042`;
    - `Expédié par`, `Reçu par`.
  - `codeBarresLisible`:
    - Render page 1 at 300 dpi with `PDFRenderer`.
    - Decode with ZXing `GenericMultipleBarcodeReader(new MultiFormatReader())` → it finds `L00000042`.
  - `plusieursPages`: 40 envoi lines → at least 2 pages; `Péremption` appears at least twice; the last page has `Reçu par`.

  **`BonTransfertIntegrationTest`:**
  - `avantExpedition` → 409 `BON_TRANSFERT_INDISPONIBLE`.
  - `satelliteTelechargeSonBon` → 200 `application/pdf`.
  - `autrePharmacie` → 404.

- [ ] **Step 2: Run → FAIL**

  Run: `cd backend && ./mvnw -q test -Dtest='BonTransfertPdfTest,BonTransfertIntegrationTest,EtiquetteServiceTest'`

  Expected: compilation failure (`BonTransfertPdf` missing).

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS and look at it**

  Run: `cd backend && ./mvnw -q test`

  Expected: BUILD SUCCESS.

  Then write a sample PDF from the unit test's data to the scratchpad. Render it to PNG and look at it: no text overflow, a barcode on every row, signatures at the bottom.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(demandes): bon de transfert A4 avec code de lot scannable par ligne"
```

---

### Task 9: Satellite accounts and shell — frontend

**Files:**
- Create:
  - `frontend/src/auth/RequireRole.tsx` (+ `RequireRole.test.tsx`)
  - `frontend/src/features/demandes/api.ts`
- Modify:
  - `frontend/src/auth/AuthContext.tsx`
  - `frontend/src/App.tsx`
  - `frontend/src/layout/{menu.ts,Sidebar.tsx,Sidebar.test.tsx,AppLayout.tsx,layout.css}`
  - `frontend/src/components/Icone.tsx`
  - `frontend/src/features/parametres/{api.ts,UtilisateursPage.tsx}` (+ `UtilisateursPage.test.tsx`)
  - `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 1 (`emplacementId`, `emplacementNom` on `/api/auth/me` and users), Task 3 (`GET /api/demandes/compteurs`).
- Produces:
  - **Auth types:**
    - `Role` adds `'SATELLITE'`.
    - `Me` adds `emplacementId: number | null; emplacementNom: string | null`.
    - `ROLES_CENTRAUX: Role[] = ['ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'CONSULTATION']`, exported from `AuthContext.tsx`.
  - **Guards and routes:**
    - `RequireRole({ roles: Role[], redirection: string })`: renders `<Outlet />` when `aRole(...roles)`, else `<Navigate to={redirection} replace />`.
    - In `App.tsx`, the existing central routes go under `RequireRole roles={ROLES_CENTRAUX} redirection="/ma-pharmacie"`.
    - The satellite routes (Tasks 10, 11, 14) go under `RequireRole roles={['SATELLITE']} redirection="/"`.
    - The index route sends `SATELLITE` to `/ma-pharmacie` and everyone else to `/stock`.
  - **Counters:**
    - `features/demandes/api.ts`: `CompteursDto = { aTraiter: number; aReceptionner: number; ecarts: number }`.
    - `useCompteurs()`: query key `['demandes', 'compteurs']`, `refetchInterval: 60_000`, enabled only when `me` is set.
    - Every later demande mutation invalidates `['demandes']`, which covers the counters.
  - **Menu (`menu.ts`):**
    - `MenuItem` adds `compteur?: keyof CompteursDto`.
    - The first group gets `roles: ROLES_CENTRAUX` and two new items:
      - `{ cle: 'demandesPharmacies', chemin: '/demandes-pharmacies', icone: 'demande', compteur: 'aTraiter' }`;
      - `{ cle: 'ecarts', chemin: '/ecarts', icone: 'ecart', compteur: 'ecarts' }`.
    - A new satellite group `{ roles: ['SATELLITE'], items }`, with items:
      - `maPharmacie` → `/ma-pharmacie`;
      - `demandes` → `/demandes`;
      - `aReceptionner` → `/a-receptionner`, `compteur: 'aReceptionner'`;
      - `mesMouvements` → `/ma-pharmacie/mouvements`.
    - The `Paramètres` group is unchanged.
    - Icons: add `demande`, `ecart`, `pharmacie` and `transfert` to `IconeNom`, drawn like the existing ones. The satellite items use `pharmacie`, `demande`, `transfert` and `mouvement`.
  - **Sidebar:** for an item with a `compteur` whose value is > 0, a badge `<span className="sidebar-badge">n</span>`, with an accessible label `menu.compteurAria` (`{{n}} en attente`).
  - **Topbar:** for a satellite, `me.emplacementNom` is shown in place of the role.
  - **Users screen:**
    - The role list adds `SATELLITE`, labeled `Pharmacie satellite`.
    - When `SATELLITE` is chosen, a required `Pharmacie` select shows the active `SATELLITE` emplacements from `useEmplacements()`. The request sends `emplacementId`, or `null` for other roles.
    - The list adds a `Pharmacie` column.
    - `roleAide.SATELLITE`: `Voit et gère uniquement la pharmacie choisie : son stock, ses demandes et ses réceptions.`
  - **fr.json:** `roles.SATELLITE`, `menu.*` for the six new items, `menu.compteurAria`, and the errors `EMPLACEMENT_REQUIS`, `EMPLACEMENT_INVALIDE`, `EMPLACEMENT_INTROUVABLE`.

- [ ] **Step 1: Failing tests**

  **`Sidebar.test.tsx`:**
  - `menuSatellite`: `me.role = 'SATELLITE'` →
    - the links `Ma pharmacie`, `Demandes`, `À réceptionner`, `Mouvements` are shown;
    - `Stock`, `Réceptions` and `Paramètres` are absent.
  - `badgeAReceptionner`: `/api/demandes/compteurs` returns `{aTraiter: 0, aReceptionner: 2, ecarts: 0}` → `2` next to `À réceptionner`.
  - `badgesCentraux`: as pharmacien with `{aTraiter: 3, ecarts: 1}` → `3` next to `Demandes des pharmacies` and `1` next to `Écarts`. No badge when the value is 0.

  **`RequireRole.test.tsx`:**
  - `satelliteRenvoyeVersSaPharmacie`: a satellite at `/stock` lands on `/ma-pharmacie`.
  - `accueilSelonLeRole`: `/` → `/ma-pharmacie` for a satellite, `/stock` for a préparateur.

  **`UtilisateursPage.test.tsx`:**
  - `creerCompteSatellite`:
    1. Choose `Pharmacie satellite`; the `Pharmacie` select appears.
    2. Choose `Chirurgie – Bloc 1` and submit.
    3. The POST body has `emplacementId: 5`, `role: 'SATELLITE'`.
  - `pasDePharmaciePourLesAutresRoles`: role `Préparateur` → no `Pharmacie` select, and the body has `emplacementId: null`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green; lint and build OK.

- [ ] **Step 5: Browser check and demo account**

  Run the dev app: `./mvnw -q spring-boot:test-run` and `npm run dev`.
  1. As admin, create service `Chirurgie` with unit `Bloc 1`, if absent.
  2. Create the satellite account `bloc1`, password `bloc1-2026`, on that pharmacy.
  3. Log in as `bloc1`: the satellite menu shows, and the topbar shows `Chirurgie – Bloc 1`.
  4. Capture the users screen with the pharmacy select, and the satellite sidebar. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): comptes de pharmacie satellite, menu par rôle et compteurs"
```

---

### Task 10: Ma pharmacie, its movements, and the `En transit` column — frontend

**Files:**
- Create: `frontend/src/features/ma-pharmacie/{api.ts,MaPharmaciePage.tsx,MaPharmaciePage.test.tsx,MesMouvementsPage.tsx,ma-pharmacie.css}`
- Modify:
  - `frontend/src/features/stock/{api.ts,StockPage.tsx,StockPage.test.tsx,TableMouvements.tsx}`
  - `frontend/src/App.tsx`
  - `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 2 API; `quantiteLisible` (`features/achats/quantites.ts`); `etatPeremption` (`features/stock/peremption.ts`); `TableMouvements`.
- Produces:
  - **Types and hooks:**
    - `LotEmplacementDto`, mirroring `LotEmplacementResponse`.
    - `useMonStock()`: key `['ma-pharmacie', 'stock']`.
    - `useMesMouvements(page)`: key `['ma-pharmacie', 'mouvements', page]`.
  - **`StockProduitDto.quantiteTransit`:** shown as column `En transit` between `Pharmacie centrale` and `Total`.
  - **`MaPharmaciePage` (`/ma-pharmacie`):**
    - Title `Ma pharmacie`, with `me.emplacementNom` under it.
    - A search field filters by product name, code or lot number.
    - One block per product: code, name and total (`quantiteLisible`). Its lots are below, with columns `Lot`, `Péremption` (with the existing expiry badge: `Périmé`, `Bientôt périmé`) and `Quantité`.
    - Empty state: `Aucun produit en stock. Les produits arrivent ici quand vous confirmez la réception d'un envoi.`
  - **`MesMouvementsPage` (`/ma-pharmacie/mouvements`):** `TableMouvements` fed by `useMesMouvements`.
  - **Movement labels (`fr.json`):**

    | Type | Label |
    |---|---|
    | `ENVOI` (new label) | `Expédition vers une pharmacie` |
    | `RECEPTION_ENVOI` | `Réception par la pharmacie` |
    | `RETOUR_TRANSIT` | `Retour au stock central` |
    | `PERTE_TRANSIT` | `Perte en transit` |

- [ ] **Step 1: Failing tests**
  - `MaPharmaciePage.test.tsx`:
    - `lotsGroupesParProduit`: three lots over two products → two product blocks, with the lots under their product.
    - `lotPerimeSignale`: a lot with péremption `2026-12-01` (system date mocked at `2026-12-08`) shows `Périmé`.
    - `recherche`: typing `L2` leaves only the block holding lot `L2`.
    - `vide`: an empty list shows the empty-state text.
  - `StockPage.test.tsx`: `colonneEnTransit`: `quantiteTransit: 30` → the `En transit` cell shows `30`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.** Capture `Ma pharmacie` for `bloc1` (empty for now) and the stock screen with `En transit`. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): ma pharmacie, ses mouvements et colonne En transit"
```

---

### Task 11: The satellite's demandes: list, editor, detail — frontend

**Files:**
- Create: `frontend/src/features/demandes/{StatutDemande.tsx,MesDemandesPage.tsx,DemandeEditeur.tsx,DemandeEditeur.test.tsx,DemandeSatellitePage.tsx,DemandeSatellitePage.test.tsx,ChoixProduitDemande.tsx,ResumeDemande.tsx,demandes.css}`
- Modify: `frontend/src/features/demandes/api.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Tasks 3, 4 and 8 APIs; `quantiteLisible`; `ouvrirPdf` (`api/pdf.ts`).
- Produces (`features/demandes/api.ts`):
  - **Types**, field for field as in Tasks 3–7:
    - `StatutDemande`, `MotifAccord`, `MotifReception`, `TraitementEcart`;
    - `LigneDemandeDto`, `LigneEnvoiDto`, `DemandeDto`, `DemandeResumeDto`, `ProduitDemandableDto`;
    - `DemandeReq = { urgent: boolean; note: string | null; lignes: { produitId: number; quantite: number }[] }`.
  - **Hooks:**
    - `useDemandes(p: { aTraiter?: boolean; statuts?: StatutDemande[]; emplacementId?: number; page?: number })`: key `['demandes', 'liste', p]`. `statuts` is sent as repeated `statut=` parameters.
    - `useDemande(id)`: key `['demandes', id]`.
    - `useProduitsDemandables(q)`: key `['demandes', 'produits', q]`, enabled when `q.trim().length >= 2`.
  - **Calls:** `creerDemande`, `modifierDemande`, `envoyerDemande`, `annulerDemande`, `ouvrirBonTransfert(demande)`, the last via `ouvrirPdf`.
  - **Shared components:**
    - `StatutDemande({ statut })`: a badge with the spec's status labels.
    - `ResumeDemande({ demande })`: the header and history (`Créée`, `Envoyée`, `Validée`, `Expédiée`, `Reçue`, `Clôturée`), each with its name and date when set. Task 12 reuses it.
- Screens:
  - **`MesDemandesPage` (`/demandes`):**
    - A `Nouvelle demande` button.
    - Columns `Numéro`, `Créée le`, `Statut`, `Lignes`, with an `Urgent` badge.
    - Paginated. A row opens `/demandes/:id`.
  - **`DemandeEditeur` (`/demandes/nouvelle`, and `/demandes/:id` while `BROUILLON`):**
    - Fields: an `Urgent` checkbox and `Note`.
    - `ChoixProduitDemande`: a search on `/api/demandes/produits`. Each suggestion shows `Stock central : <quantiteLisible>`.
    - Line columns: `Produit`, `Quantité` (units, a number input), `Équivalent` (`quantiteLisible`), `Stock central`, remove.
    - Choosing a product already listed focuses its quantity instead of adding a line.
    - Buttons:
      - `Enregistrer` (POST or PUT).
      - `Envoyer à la pharmacie centrale`: save, then `envoyer`, then go to `/demandes/:id`.
      - On a saved draft only: `Annuler la demande`, with a confirmation.
  - **`DemandeSatellitePage` (`/demandes/:id`):**
    - `BROUILLON` → the editor.
    - Any other status → a read-only detail:
      - `ResumeDemande`.
      - A `REFUSEE` banner showing `motifRefus`.
      - Lines: `Produit`, `Demandé`, `Accordé` (with the motif label under it when lower), `Envoyé`, `Reçu`.
      - Buttons: `Annuler la demande` when `ENVOYEE`; `Réceptionner` (to `/a-receptionner/:id`) when `EXPEDIEE`; `Bon de transfert` once shipped.
- **fr.json:**
  - `demandes.*` labels and the statuses;
  - the motifs: `Stock insuffisant`, `Rupture`, `Autre`, `Manquant`, `Endommagé`;
  - the errors `DEMANDE_INTROUVABLE`, `DEMANDE_NON_MODIFIABLE`, `DEMANDE_NON_ANNULABLE`, `DEMANDE_SANS_LIGNE`, `PHARMACIE_INACTIVE`, `QUANTITE_INVALIDE` (if missing).

- [ ] **Step 1: Failing tests**

  **`DemandeEditeur.test.tsx`:**
  - `ajouteAvecEquivalentEnBoites`: search `seri`, choose `Seringue 5 ml` (100 per box), type `250` → the line shows `2 boîtes + 50 pièces` and `Stock central`.
  - `memeProduitNeFaitPasDeuxLignes`: choosing the same product twice → one line.
  - `envoyer`: `Envoyer à la pharmacie centrale` →
    - POST `/api/demandes` with `{urgent: true, note: null, lignes: [{produitId: 3, quantite: 250}]}`;
    - then POST `/api/demandes/7/envoyer`;
    - then navigation to `/demandes/7`.

  **`DemandeSatellitePage.test.tsx`:**
  - `refuseeAfficheLeMotif`: a `REFUSEE` demande shows `motifRefus`.
  - `accordeMoinsAvecMotif`: granted 200 of 250 with `STOCK_INSUFFISANT` → `Stock insuffisant` is shown under the line.
  - `expedieeProposeLaReception`: an `EXPEDIEE` demande shows a `Réceptionner` link to `/a-receptionner/7`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.**
  1. As `bloc1`, create an urgent demande with two products and send it.
  2. Capture the editor and the detail. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): demandes de la pharmacie satellite — saisie, envoi, suivi"
```

---

### Task 12: Demandes des pharmacies: list, validation, refusal — frontend

**Files:**
- Create: `frontend/src/features/demandes/{DemandesPharmaciesPage.tsx,DemandesPharmaciesPage.test.tsx,DemandeCentralePage.tsx,DemandeCentralePage.test.tsx,FormulaireValidation.tsx}`
- Modify: `frontend/src/features/demandes/api.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Tasks 3–4 and 8 APIs; `ResumeDemande`, `StatutDemande` (Task 11); `useEmplacements`.
- Produces:
  - `validerDemande(id, { lignes: { ligneId: number; quantiteAccordee: number; motif: MotifAccord | null; motifTexte: string | null }[] })`.
  - `refuserDemande(id, motif: string)`.
- Screens:
  - **`DemandesPharmaciesPage` (`/demandes-pharmacies`):**
    - Two tabs: `À traiter` (default, `aTraiter=true`) and `Toutes`. `Toutes` has a `Pharmacie` filter listing the satellites.
    - Columns `Numéro`, `Pharmacie`, `Envoyée le`, `Statut`, `Lignes`, with an `Urgent` badge.
    - A row opens `/demandes-pharmacies/:id`.
  - **`DemandeCentralePage` (`/demandes-pharmacies/:id`):** shows `ResumeDemande`, then depends on the status:
    - **`ENVOYEE`, for a pharmacien:** `FormulaireValidation`.
      - Columns: `Produit`, `Demandé`, `Stock central`, `Quantité accordée` (number input, default = demandé, from 0 to demandé).
      - When the granted quantity is lower, a `Motif` select appears (`Stock insuffisant`, `Rupture`, `Autre`), plus a text field for `Autre`.
      - Above demandé, the field shows an error.
      - `Valider la demande` stays disabled while a line is invalid.
      - `Refuser` opens a modal with a required `Motif du refus`.
    - **`VALIDEE`:**
      - Granted quantities are read-only.
      - `Préparer` (`PHARMACIEN`, `PREPARATEUR`) goes to `/demandes-pharmacies/:id/preparation`.
      - `Refuser` (`PHARMACIEN`).
    - **`EXPEDIEE` and later:**
      - An envois table with `Produit`, `Lot`, `Péremption`, `Envoyé`, `Reçu`, `Écart`.
      - A `Bon de transfert` button.
    - `ADMIN` and `CONSULTATION` see everything read-only.
  - **Errors:** `DEMANDE_STATUT_INVALIDE`, `LIGNES_INCOMPLETES`, `QUANTITE_ACCORDEE_INVALIDE`, `MOTIF_REQUIS`, `RIEN_ACCORDE` get fr.json messages. On `DEMANDE_STATUT_INVALIDE`, refetch the demande.

- [ ] **Step 1: Failing tests**

  **`DemandesPharmaciesPage.test.tsx`:**
  - `aTraiterParDefaut`: GET was called with `aTraiter=true`, and the urgent row shows `Urgent`.

  **`DemandeCentralePage.test.tsx`:**
  - `validerAvecMoins`:
    1. Change 250 to 200; the `Motif` select appears.
    2. Choose `Stock insuffisant`, then `Valider la demande`.
    3. The POST `/api/demandes/7/valider` body is `{lignes: [{ligneId: 11, quantiteAccordee: 200, motif: 'STOCK_INSUFFISANT', motifTexte: null}]}`.
  - `motifObligatoire`: 200 with no motif chosen → `Valider la demande` is disabled.
  - `auDelaDuDemande`: typing 300 shows an error, and the button is disabled.
  - `refuser`:
    1. `Refuser` opens a modal; confirm stays disabled while the motif is empty.
    2. Type a motif and confirm → POST `/refuser` `{motif: 'Produit non référencé'}`.
  - `consultationLectureSeule`: as `CONSULTATION`, there is no `Valider la demande` and no `Refuser`.
  - `valideeProposeDePreparer`: a `VALIDEE` demande as préparateur shows a `Préparer` link to `/demandes-pharmacies/7/preparation`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.**
  1. As pharmacien, open the Task 11 demande from the list (urgent first) and grant less on one line with a motif.
  2. Capture the list and the validation form. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): demandes des pharmacies — validation avec quantité accordée, refus"
```

---

### Task 13: Preparation by scan, `Confirmer l'envoi`, `Bon de transfert` — frontend

**Files:**
- Create: `frontend/src/features/demandes/{preparation.ts,preparation.test.ts,brouillon.ts,PreparationPage.tsx,PreparationPage.test.tsx}`
- Modify: `frontend/src/features/demandes/api.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes:
  - Task 5 API: `expedier`, `lots-centraux`.
  - Task 8 PDF.
  - `decoder` (`features/receptions/api.ts`), `ScanInput`, `ConfirmDialog`, `Modal`.
- Produces:
  - **API helpers:**
    - `useLotsCentraux(demandeId)`: key `['demandes', demandeId, 'lots-centraux']`.
    - `expedierDemande(id, { lignes: { ligneDemandeId: number; lotId: number; quantite: number }[] })`.
  - **`brouillon.ts`**: generic, keyed:
    - `lireBrouillon<T>(cle: string): T | null`;
    - `enregistrerBrouillon<T>(cle: string, valeur: T, vide: boolean)` (removes the key when `vide`);
    - `effacerBrouillon(cle: string)`.
    - Errors are swallowed as in `features/receptions/brouillon.ts`.
  - **`preparation.ts`**, pure functions:
    - Types:
      - `LotCentral = { lotId: number; numeroLot: string; datePeremption: string; quantite: number }`
      - `LotPrepare = { lotId: number; numeroLot: string; datePeremption: string; quantite: number }`
      - `Preparation = Record<number, LotPrepare[]>` (key: `ligneDemandeId`)
      - `LignePreparable = { id: number; produitId: number; accordee: number; unitesParBoite: number }`
      - `ErreurScan = 'HORS_DEMANDE' | 'ACCORDE_ATTEINT' | 'LOT_INDISPONIBLE' | 'LOT_EPUISE'`
    - `prepare(p: Preparation, ligneId: number): number`.
    - `lotFefo(lots: LotCentral[], p: Preparation): LotCentral | null`: the first lot in FEFO order with stock left after what is already prepared from it.
    - `ajouterScan(p: Preparation, lignes: LignePreparable[], produitId: number, lotId: number | null, lotsCentraux: LotCentral[]): { ok: true; preparation: Preparation; ligneId: number; ajoute: number; horsFefo: boolean } | { ok: false; erreur: ErreurScan }`:
      1. No line for `produitId`, or a line with `accordee === 0` → `HORS_DEMANDE`.
      2. `lotId === null` → use `lotFefo` over that product's lots. A given `lotId` absent from `lotsCentraux` → `LOT_INDISPONIBLE`.
      3. `ajoute = min(unitesParBoite, accordee − prepare, lot stock − already prepared from it)`.
      4. If the granted quantity is already reached → `ACCORDE_ATTEINT`. Otherwise, if the lot is used up → `LOT_EPUISE`.
      5. `horsFefo` = an earlier-expiring lot of that product still has stock left.
- **`PreparationPage` (`/demandes-pharmacies/:id/preparation`):**
  - Draft key `pharma.preparation.v1.<me.id>.<demandeId>`.
  - **Not `VALIDEE`:** show `Cette demande n'est plus à préparer.`, a link to the detail, and erase the draft (Review Focus 5).
  - **Layout:**
    - A `ScanInput` that keeps focus.
    - One row per line with granted > 0: `Produit`, `Accordé`, `Préparé`, and a status (complete or partial).
    - Under it, its prepared lots: a `Lot` select (switch to another available lot of the product, merging if already present), `Péremption`, an editable `Quantité` (from 1 to the cap of `ajouterScan`), and remove.
  - **A scan:** `decoder(valeur)`, then `ajouterScan`.
    - `lotId` passed to `ajouterScan` is `null` only when the code carries no lot number. A code with a lot number but `lotId === null` (a lot unknown to the app) is `LOT_INDISPONIBLE` without calling `ajouterScan`, so FEFO never replaces a lot the preparer actually holds.
    - An error shows its fr.json message.
    - `horsFefo` shows the non-blocking warning `Ce lot n'est pas le plus proche de la péremption (FEFO).`
  - **`Confirmer l'envoi`:**
    - Disabled while nothing is prepared.
    - If any line is short, a `ConfirmDialog` lists `<produit> : accordé X, préparé Y` and says `Le reste ne sera pas envoyé.`
    - On confirm, POST, then:
      - erase the draft and invalidate `['demandes']` and `['stock']`;
      - open a modal `Envoi confirmé`, with `Imprimer le bon de transfert` (`ouvrirBonTransfert`) and `Fermer` (to the detail).
  - **Server errors:**
    - `STOCK_INSUFFISANT`, `LOT_PERIME`, `PREPARATION_DEPASSE_ACCORDE` → their messages, and refetch the lots.
    - `DEMANDE_STATUT_INVALIDE` → refetch the demande, which shows the "no longer to prepare" state.

- [ ] **Step 1: Failing tests**

  Setup: a line with `accordee 250` and `unitesParBoite 100`.

  **`preparation.test.ts`:**
  - `scanAjouteUneBoite` → `ajoute 100`.
  - `dernierScanPlafonneAuReste`: at 200 prepared → `ajoute 50`.
  - `accordeAtteint`: at 250 → `ACCORDE_ATTEINT`.
  - `plafonneAuStockDuLot`: the lot has 30 → `ajoute 30`; the next scan of that lot → `LOT_EPUISE`.
  - `sansLotPrendLeFefo`: lots L1 (2027-03) and L2 (2027-06) with L1 used up by what is prepared → L2.
  - `horsFefo`: scanning L2 while L1 has stock → `ok`, `horsFefo true`.
  - `horsDemande`: a product absent from the lines → `HORS_DEMANDE`.

  **`PreparationPage.test.tsx`:**
  - `confirmerAvecReste`:
    1. Scan twice: 200 prepared.
    2. `Confirmer l'envoi` → the dialog shows `Le reste ne sera pas envoyé.`; confirm.
    3. The POST `/api/demandes/7/expedier` body is `{lignes: [{ligneDemandeId: 11, lotId: 42, quantite: 200}]}`.
    4. The `Imprimer le bon de transfert` button appears.
  - `brouillonRepris`: a stored draft is restored on load.
  - `lotInconnuIndisponible`: a GS1 code whose decoding has `numeroLot: 'X9'` and `lotId: null` → the `LOT_INDISPONIBLE` message, and nothing is added.
  - `brouillonObsolete` (Review Focus 5): an `EXPEDIEE` demande with a stored draft → the text `Cette demande n'est plus à préparer.`, and the localStorage key is removed.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.**
  1. As préparateur, prepare the Task 12 demande by scanning:
     - a GS1 code;
     - an internal label `L…`;
     - a code without a lot, so FEFO picks the lot.
  2. Confirm with a shortfall, and print the bon de transfert.
  3. Capture the preparation screen and the PDF's first page. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): préparation par scan avec FEFO, confirmation de l'envoi et bon de transfert"
```

---

### Task 14: Reception by scan in the satellite — frontend

**Files:**
- Create: `frontend/src/features/demandes/{receptionEnvoi.ts,receptionEnvoi.test.ts,AReceptionnerPage.tsx,ReceptionEnvoiPage.tsx,ReceptionEnvoiPage.test.tsx,EcartsReceptionModal.tsx}`
- Modify: `frontend/src/features/demandes/api.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 6 API; `brouillon.ts` (Task 13); `decoder`, `Decodage`; `ScanInput`.
- Produces:
  - **API helper:** `receptionnerDemande(id, { lignes: { ligneEnvoiId: number; quantiteRecue: number; motif: MotifReception | null; motifTexte: string | null }[] })`.
  - **`receptionEnvoi.ts`**, pure functions:
    - Types:
      - `Recu = Record<number, number>` (key: `ligneEnvoiId`)
      - `ErreurReception = 'LOT_HORS_ENVOI' | 'PRODUIT_HORS_ENVOI' | 'ENVOYE_ATTEINT' | 'CODE_INCONNU'`
    - `appliquerScan(lignes: LigneEnvoiDto[], recu: Recu, d: Decodage): { ok: true; recu: Recu; ligneEnvoiId: number; ajoute: number } | { ok: false; erreur: ErreurReception }`. Matching, in order:
      1. `d.lotId` set → the line with that `lotId`, else `LOT_HORS_ENVOI`.
      2. `d.produit` and `d.numeroLot` set → the line with that product and that lot number (compared upper-case, trimmed), else `LOT_HORS_ENVOI`.
      3. `d.produit` only → that product's lines with something left, earliest péremption first. If the product is absent → `PRODUIT_HORS_ENVOI`. If nothing is left → `ENVOYE_ATTEINT`.
      4. No product → `CODE_INCONNU`.
      5. `ajoute = min(unitesParBoite, quantiteEnvoyee − recu)`. If 0 → `ENVOYE_ATTEINT`.
    - `ecarts(lignes: LigneEnvoiDto[], recu: Recu): { ligne: LigneEnvoiDto; recu: number; ecart: number }[]`: the lines where `recu < quantiteEnvoyee`.
- Screens:
  - **`AReceptionnerPage` (`/a-receptionner`):**
    - Uses `useDemandes({ statuts: ['EXPEDIEE'] })`.
    - Columns `Numéro`, `Expédiée le`, `Lignes`. A row opens `/a-receptionner/:id`.
    - Empty state: `Aucun envoi en attente.`
  - **`ReceptionEnvoiPage` (`/a-receptionner/:id`):**
    - Draft key `pharma.reception-envoi.v1.<me.id>.<demandeId>`.
    - **Not `EXPEDIEE`:** show `Cet envoi a déjà été réceptionné.`, a link to `/demandes/:id`, and erase the draft (Review Focus 5).
    - **Layout:**
      - A `ScanInput` that keeps focus.
      - Columns `Produit`, `Lot`, `Péremption`, `Envoyé`, `Reçu`. `Reçu` is a number input from 0 to `Envoyé`.
    - **After a scan:** the scanned line's `Reçu` input is highlighted and selected, so the user can type the counted number for loose units (spec §7.6). The next scan returns focus to the scan field.
    - **Messages:**

      | Error | Message |
      |---|---|
      | `LOT_HORS_ENVOI` | `Ce lot ne fait pas partie de cet envoi` |
      | `PRODUIT_HORS_ENVOI` | `Ce produit ne fait pas partie de cet envoi` |
      | `ENVOYE_ATTEINT` | `La quantité envoyée est déjà atteinte pour ce lot` |
      | `CODE_INCONNU` | the existing unknown-code message |

    - **`Confirmer la réception`:**
      - No écart → `ConfirmDialog` `Tout est conforme. Confirmer la réception ?`
      - Écarts → `EcartsReceptionModal`:
        - lists each écart (`Produit`, `Lot`, `Envoyé`, `Reçu`, `Écart`);
        - a `Motif` select per line (`Manquant`, `Endommagé`, `Autre`), with a text field for `Autre`;
        - the confirm button stays disabled until every line has a valid motif.
      - Then POST with every line. On success:
        - toast `Réception confirmée` or `Réception confirmée avec écart`;
        - erase the draft, invalidate `['demandes']` and `['ma-pharmacie']`;
        - go to `/demandes/:id`.

- [ ] **Step 1: Failing tests**

  **`receptionEnvoi.test.ts`:**
  - `scanEtiquetteInterne`: `lotId 42` → that line, `ajoute 100` (box of 100, 250 sent).
  - `lotHorsEnvoi`: a GS1 with lot `X9` absent from the envoi → `LOT_HORS_ENVOI`.
  - `codeSansLotPrendLePlusProche`: two lots of the product → the earlier péremption with something left.
  - `uniteLibrePlafonnee`: 5 sent, box of 10 → `ajoute 5`; the next scan → `ENVOYE_ATTEINT`.
  - `ecartsCalcules`: received 240 of 250 → one écart of 10.

  **`ReceptionEnvoiPage.test.tsx`:**
  - `receptionSansEcart`:
    1. Scan until 250, then confirm.
    2. The POST `/api/demandes/7/receptionner` body is `{lignes: [{ligneEnvoiId: 21, quantiteRecue: 250, motif: null, motifTexte: null}]}`.
  - `ecartDemandeUnMotif`:
    1. Type 240, then `Confirmer la réception`; the écarts modal shows `10`.
    2. Confirm is disabled until `Manquant` is chosen.
    3. The POST has `motif: 'MANQUANT'`.
  - `lotHorsEnvoiAffiche`: scanning an unknown lot shows `Ce lot ne fait pas partie de cet envoi`.
  - `brouillonReceptionObsolete` (Review Focus 5): a `RECUE` demande with a stored draft → `Cet envoi a déjà été réceptionné.`, and the key is removed.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.**
  1. As `bloc1`, receive the Task 13 envoi:
     - scan one box;
     - scan the bon de transfert's line code, then type a count one less than sent;
     - give `Manquant`.
  2. `Ma pharmacie` now shows the lot.
  3. Capture the reception screen, the écart modal and `Ma pharmacie`. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): réception de l'envoi par scan dans la pharmacie satellite, avec écarts motivés"
```

---

### Task 15: Écarts à traiter and Envois non réceptionnés — frontend

**Files:**
- Create: `frontend/src/features/demandes/{EcartsPage.tsx,EcartsPage.test.tsx}`
- Modify: `frontend/src/features/demandes/api.ts`, `frontend/src/App.tsx`, `frontend/src/i18n/fr.json`

**Interfaces:**
- Consumes: Task 7 API.
- Produces:
  - Types `EcartDto` and `EnvoiEnTransitDto`, mirroring Task 7.
  - `useEcarts()`: key `['demandes', 'ecarts']`.
  - `useEnvoisEnTransit()`: key `['demandes', 'en-transit']`.
  - `traiterEcart(ligneEnvoiId, { traitement: TraitementEcart; motif: string | null })`.
- **Screen `EcartsPage` (`/ecarts`):**
  - **Section `Écarts à traiter`:**
    - Columns:
      - `Demande` (a link to `/demandes-pharmacies/:id`);
      - `Pharmacie`, `Produit`, `Lot`, `Envoyé`, `Reçu`, `Écart`;
      - `Motif` (the satellite's motif, and its text);
      - `Reçue le`.
    - For a pharmacien, two buttons per row:
      - `Retour au stock central`, through a `ConfirmDialog`: `Les <écart> reviennent dans le stock central.`
      - `Déclarer une perte`, through a modal with a required `Motif de la perte`.
    - On success: toast, then invalidate `['demandes']` and `['stock']`.
    - Empty state: `Aucun écart à traiter.`
  - **Section `Envois non réceptionnés`:**
    - Columns `Demande`, `Pharmacie`, `Expédiée le`, `Depuis` (`n jour(s)`).
    - Empty state: `Aucun envoi en transit.`
  - **Errors:** `ECART_INEXISTANT`, `ECART_DEJA_TRAITE`, `MOTIF_REQUIS` get fr.json messages. On `ECART_DEJA_TRAITE`, refetch.

- [ ] **Step 1: Failing tests** (`EcartsPage.test.tsx`)
  - `retourAuStock`: confirm → POST `/api/ecarts/31/traiter` with `{traitement: 'RETOUR_CENTRAL', motif: null}`.
  - `perteDemandeUnMotif`: the modal's confirm stays disabled while empty. With `Ampoules cassées` → body `{traitement: 'PERTE', motif: 'Ampoules cassées'}`.
  - `consultationSansBoutons`: as `CONSULTATION`, neither button is shown.
  - `envoisNonReceptionnes`: `joursDepuisEnvoi: 3` → `3 jours`.

- [ ] **Step 2: Run → FAIL**

  Run: `cd frontend && npm test`

  Expected: the new tests fail.

- [ ] **Step 3: Implement** per Interfaces.

- [ ] **Step 4: Run → PASS**

  Run: `cd frontend && npm test && npm run lint && npm run build`

  Expected: green.

- [ ] **Step 5: Browser check.**
  1. As pharmacien, settle the Task 14 écart as `Déclarer une perte`. The demande becomes `Clôturée`, and the `Écarts` badge disappears.
  2. Capture the screen before and after. Send them to the owner.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): écarts à traiter et envois non réceptionnés"
```

---

### Task 16: User guide update (Arabic PDF)

**Files:**
- Modify: `docs/guide-utilisation-ar/guide.html`, `docs/guide-utilisation-ar/imgc/*.png`
- Regenerate: `docs/guide-utilisation-ar.pdf` (with `docs/guide-utilisation-ar/rendre_guide.py`)

Spec §11.3: the guide is updated after each plan.

- [ ] **Step 1: Update the existing chapters**
  - **Roles table:** add `Pharmacie satellite`.
  - **Menu chapter:** add `Demandes des pharmacies` and `Écarts`, with the counters.
  - **Stock chapter:** explain the `En transit` column.
  - **Settings, users:** explain creating a satellite account with its pharmacy.

- [ ] **Step 2: Add the new chapters,** in Arabic, in the guide's existing style. Screenshots are cropped like the existing ones and captured after `Chargement…` disappears.
  1. **The satellite pharmacy:** logging in, `Ma pharmacie`, `Mouvements`.
  2. **Writing and sending a demande:** `Urgent`, units and box equivalent, central stock.
  3. **Central, validating or refusing:** `Quantité accordée` and its reasons.
  4. **Central, preparing by scan:**
     - FEFO and its warning;
     - `Confirmer l'envoi` and "the rest will not be sent";
     - printing the `Bon de transfert`.
  5. **Satellite, receiving by scan:**
     - scanning the bon de transfert's line code for loose units;
     - `Confirmer la réception` and its reasons.
  6. **Central, écarts:** `Retour au stock central`, `Déclarer une perte`, `Envois non réceptionnés`.
  7. **The cycle:** a one-page diagram of the statuses (spec §7.2), with what each one means.

- [ ] **Step 3: Render and check.**
  1. Delete `docs/guide-utilisation-ar/apercus/` if present, then run `python docs/guide-utilisation-ar/rendre_guide.py`.
  2. Render every page to PNG and look at each one. Check:
     - no heading is separated from its figure;
     - the table of contents page numbers are correct;
     - the footer reads `صفحة n من N`.
  3. Delete `apercus/` again.

- [ ] **Step 4: Commit**

```bash
git add docs/guide-utilisation-ar docs/guide-utilisation-ar.pdf && git commit -m "docs: guide d'utilisation — pharmacies satellites, préparation, réception et écarts"
```

Then send the PDF to the owner.
