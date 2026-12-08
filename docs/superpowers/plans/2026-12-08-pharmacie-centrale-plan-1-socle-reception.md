# Pharmacie Centrale — Plan 1/3: Socle, catalogue, réception et étiquettes — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running web app (LAN, browser) where the central pharmacy logs in, configures services/blocs/categories/users, manages suppliers and products, receives goods by scanning (lot + expiry), prints barcode labels, and sees stock per product/lot with full movement history.

**Architecture:** Spring Boot REST API (package-by-feature) over PostgreSQL with Flyway; every quantity change is an immutable `mouvement` row applied atomically to a `stock` (lot × emplacement) table. React SPA (Vite) talks to `/api` with session-cookie auth; in dev Vite proxies `/api`, in production the SPA is bundled into the Spring Boot jar. Barcodes are decoded server-side (GS1, HIBC, internal label, plain code); labels are PDF (PDFBox + ZXing Code 128).

**Tech Stack:** Java 17, Spring Boot 4.2.0 (webmvc, data-jpa, validation, security, flyway), PostgreSQL 18, Apache PDFBox 3.0.8, ZXing core 3.5.4, io.zonky embedded-postgres 2.2.3 (tests + dev runner); React 19 + TypeScript (Vite), react-router, @tanstack/react-query, i18next/react-i18next, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-08-pharmacie-centrale-design.md` (Arabic). Executors read both.

**Roadmap (phase 1 split into three plans, each shippable):**
- **Plan 1 (this):** socle, auth/roles, paramètres, fournisseurs (fiche), produits, décodage codes-barres, cœur stock, réceptions, étiquettes, écrans stock/mouvements.
- **Plan 2 — Achats:** prix/délai par fournisseur×produit, bons de commande + suggestion du fournisseur + PDF, réception liée au BC (partielle), factures, retours fournisseur.
- **Plan 3 — Sorties & pilotage:** envois vers services/blocs + retours, inventaire, destruction + PV, alertes + tableau de bord, statistiques + exports Excel/PDF, import Excel initial, journal, sauvegarde quotidienne, packaging/déploiement serveur.
Plans 2 and 3 are written after Plan 1 is merged, against the real code.

## Global Constraints

- Java 17 (installed Temurin 17). Spring Boot **4.2.0**; starters `spring-boot-starter-webmvc`, `-data-jpa`, `-validation`, `-security`, `-flyway`; test starters `spring-boot-starter-webmvc-test`, `spring-boot-starter-security-test`. No explicit versions for BOM-managed artifacts. Jackson 3 (`tools.jackson.*`).
- PostgreSQL 18 in production. Schema only via Flyway (`backend/src/main/resources/db/migration`), `spring.jpa.hibernate.ddl-auto=validate`, `spring.jpa.open-in-view=false`. Never edit an applied migration.
- Tests and the dev runner use `io.zonky.test:embedded-postgres:2.2.3` with `io.zonky.test.postgres:embedded-postgres-binaries-bom:18.7.0` (test scope only). Docker is not installed: no Testcontainers.
- Backend root package `com.clinique.pharmacie`, package-by-feature. Controllers return DTO records, never entities. Services own transactions.
- All API under `/api`. Errors are `ProblemDetail` with property `code` (UPPER_SNAKE_CASE, French). The frontend translates `code` via `fr.json` key `erreurs.<CODE>`, fallback `erreurs.INCONNUE`.
- "Today" comes from an injected `java.time.Clock` in zone `Africa/Algiers`. Tests use a fixed clock at `2026-12-08T10:00` Africa/Algiers.
- Stock quantities are integers in the product's base unit (`unite_base`). Product prices (`prix_achat`, `prix_usage`) are **per base unit**, `numeric(12,2)`. Unit costs on lots and reception lines are `numeric(14,4)`, `RoundingMode.HALF_UP`.
- Every stock change goes through `StockService.enregistrer(...)`: one `mouvement` row plus the matching `stock` update in the same transaction. No other code writes `stock`. `mouvement` rows are never updated or deleted (DB trigger).
- No stock without a lot: every `stock` row references a `lot` (product + numéro + date de péremption). Lot numbers are normalized `trim().toUpperCase(Locale.ROOT)`. Product codes are normalized the same way.
- Internal label barcode = `"L"` + lot id left-padded to 8 digits (`L00000123`), symbology Code 128.
- Roles: `ADMIN`, `PHARMACIEN`, `PREPARATEUR`, `CONSULTATION`. Writes on services/unités/catégories/utilisateurs: ADMIN. Writes on fournisseurs: PHARMACIEN. Writes on produits, réceptions, étiquettes: PHARMACIEN, PREPARATEUR. Reads: any authenticated user.
- UI language French. Every user-facing string goes through react-i18next (`frontend/src/i18n/fr.json`). No literal UI strings in components.
- Colors are defined **only** in `frontend/src/theme/theme.css` as CSS custom properties (the owner edits this file to re-theme). No color literals anywhere else in `frontend/src` (enforced by test). Use CSS logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`…), never physical left/right (RTL-ready for Arabic later; enforced by test).
- Currency display: DZD via `Intl.NumberFormat('fr-DZ', { style: 'currency', currency: 'DZD' })`; dates `dd/mm/yyyy` via `Intl.DateTimeFormat('fr-FR')`.
- Visual work in Tasks 10–16: follow the `frontend-design` skill. The result must look professional and calm, suitable for a healthcare institution, not like a generic template.
- Git: repo at project root (initialized in Task 1). At least one commit per task, message `feat(<scope>): …` / `test(<scope>): …`, ending with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Commands below assume Git Bash at the project root `d:/billal/billal/Clinique chirurgicale`.

## Review Focus

1. **Scanner sends GS1 separators as Ctrl+] (HID keyboard mode)** → `ScanInput` must turn Ctrl+] into `\u001D` so variable-length AIs (lot) don't swallow the next field. Unrecognized codes must show the raw scanned text, so a wrongly configured scanner (e.g. QWERTY output on an AZERTY Windows layout) can be diagnosed. Tests: Task 12.
2. **Same lot number received again with a different expiry date** → reject with `LOT_PEREMPTION_INCOHERENTE`. Never create a second lot or overwrite the date. Test: Task 7.
3. **Expired product at reception** (`datePeremption` < today) → reject with `PRODUIT_PERIME`. Expiry equal to today is accepted. Tests: Task 8 (server), Task 15 (client validation).
4. **Reception with an invalid line in the middle** (e.g. line 3 of 3 references an inactive product) → nothing persisted: no reception, no lot, no movement, no stock. Test: Task 8.
5. **Product names with characters outside WinAnsi** (Arabic letters, `≤`) → label PDF still generates, unsupported characters printed as `?`. Test: Task 9.

---

### Task 1: Backend skeleton, database, test infrastructure, SPA serving

**Files:**
- Create: `.gitignore`, `README.md`
- Create: `backend/` (from start.spring.io), `backend/pom.xml` (modify generated)
- Create: `backend/src/main/java/com/clinique/pharmacie/PharmacieApplication.java` (generated)
- Create: `backend/src/main/java/com/clinique/pharmacie/config/ClockConfig.java`
- Create: `backend/src/main/java/com/clinique/pharmacie/config/SecurityConfig.java` (placeholder, replaced in Task 2)
- Create: `backend/src/main/java/com/clinique/pharmacie/web/SpaForwardController.java`
- Create: `backend/src/main/resources/application.yml`, `application-dev.yml`
- Create: `backend/src/main/resources/db/migration/V1__structure.sql`
- Create: `backend/src/test/java/com/clinique/pharmacie/support/EmbeddedPostgresTestConfig.java`
- Create: `backend/src/test/java/com/clinique/pharmacie/support/IntegrationTest.java`
- Create: `backend/src/test/java/com/clinique/pharmacie/support/TestPharmacieApplication.java`
- Create: `backend/src/test/java/com/clinique/pharmacie/support/DevDatabaseConfig.java`
- Create: `backend/src/test/resources/application-test.yml`
- Test: `backend/src/test/java/com/clinique/pharmacie/SocleIntegrationTest.java`

**Interfaces:**
- Produces: `@IntegrationTest` meta-annotation = `@SpringBootTest` + `@AutoConfigureMockMvc` + `@ActiveProfiles("test")` + `@Import(EmbeddedPostgresTestConfig.class)` + `@Transactional`. `EmbeddedPostgresTestConfig` provides the `DataSource` (one embedded PG per JVM, static) and a `@Primary Clock` fixed at `2026-12-08T10:00` Africa/Algiers.
- Produces: `Clock` bean (`ClockConfig`, zone `Africa/Algiers`). Tables `service_hospitalier`, `unite`, `emplacement` (seeded with one `CENTRAL` row "Pharmacie Centrale"), `categorie` (seeded).

- [ ] **Step 1: Init git and scaffold the backend**

```bash
git init
curl -s https://start.spring.io/starter.zip -d type=maven-project -d language=java -d bootVersion=4.2.0 -d javaVersion=17 -d groupId=com.clinique -d artifactId=pharmacie -d packageName=com.clinique.pharmacie -d name=pharmacie -d dependencies=web,data-jpa,validation,security,flyway,postgresql -o backend.zip
unzip -q backend.zip -d backend && rm backend.zip
```
Expected: `backend/mvnw`, `backend/pom.xml` exist. Check that the web starter is `spring-boot-starter-webmvc`; fix the pom if the generator picked another artifact. Then add to `pom.xml`: `<dependencyManagement>` import of `io.zonky.test.postgres:embedded-postgres-binaries-bom:18.7.0`; test deps `io.zonky.test:embedded-postgres:2.2.3`, `spring-boot-starter-security-test`. Also add a `maven-resources-plugin` execution `copy-frontend` (phase `process-resources`) copying `${project.basedir}/../frontend/dist` to `${project.build.outputDirectory}/static`. The copy must not fail when that folder is missing.

`.gitignore`: `backend/target/`, `backend/.data/`, `frontend/node_modules/`, `frontend/dist/`, `*.log`, `.idea/`.

- [ ] **Step 2: Write `V1__structure.sql`**

```sql
create table service_hospitalier (id bigserial primary key, nom varchar(100) not null, actif boolean not null default true);
create unique index ux_service_nom on service_hospitalier (lower(nom));
create table unite (id bigserial primary key, service_id bigint not null references service_hospitalier(id),
  nom varchar(100) not null, actif boolean not null default true);
create unique index ux_unite_nom on unite (service_id, lower(nom));
create table emplacement (id bigserial primary key,
  type varchar(20) not null check (type in ('CENTRAL','SATELLITE')),
  unite_id bigint unique references unite(id), nom varchar(220) not null, actif boolean not null default true,
  check ((type = 'CENTRAL') = (unite_id is null)));
create unique index ux_emplacement_central on emplacement (type) where type = 'CENTRAL';
insert into emplacement (type, nom) values ('CENTRAL', 'Pharmacie Centrale');
create table categorie (id bigserial primary key, nom varchar(100) not null, actif boolean not null default true);
create unique index ux_categorie_nom on categorie (lower(nom));
insert into categorie (nom) values ('Médicament'), ('Consommable'), ('Soluté'), ('Dispositif médical implantable');
```

- [ ] **Step 3: Write the failing test `SocleIntegrationTest`**

```java
@IntegrationTest
class SocleIntegrationTest {
  @Autowired JdbcClient jdbc; @Autowired MockMvc mvc; @Autowired Clock clock;
  @Test void migrationsCreeEmplacementCentralUnique() {
    assertThat(jdbc.sql("select count(*) from emplacement where type='CENTRAL'").query(Long.class).single()).isEqualTo(1L);
  }
  @Test void horlogeDeTestFixe() { assertThat(LocalDate.now(clock)).isEqualTo(LocalDate.of(2026, 12, 8)); }
  @Test void routeSpaRenvoieIndex() throws Exception {
    mvc.perform(get("/produits/12")).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
  }
  @Test void apiInconnueRenvoie404() throws Exception {
    mvc.perform(get("/api/inexistant").with(user("u"))).andExpect(status().isNotFound());
  }
}
```

- [ ] **Step 4: Run it to make sure it fails**

Run: `cd backend && ./mvnw -q test -Dtest=SocleIntegrationTest`
Expected: compilation FAIL (`IntegrationTest` missing).

- [ ] **Step 5: Implement**

- `application.yml`: `spring.jpa.open-in-view: false`, `ddl-auto: validate`. Datasource from env `PHARMA_DB_URL`, `PHARMA_DB_USER`, `PHARMA_DB_PASSWORD`. `server.servlet.session.timeout: 10h`.
- `application-test.yml`: `app.admin.initial-password: admin-test`.
- `application-dev.yml`: `app.admin.initial-password: admin`.
- `ClockConfig`: `@Bean Clock clock()` → `Clock.system(ZoneId.of("Africa/Algiers"))`.
- `SpaForwardController`: forwards GET of non-`/api` paths without a file extension (up to 3 segments) to `/index.html`. Must not match `/api/**`.
- `SecurityFilterChain` placeholder: permit non-`/api` paths, require authentication on `/api/**`. Task 2 replaces it.
- `EmbeddedPostgresTestConfig`: static `EmbeddedPostgres.start()` once per JVM, `@Bean DataSource` = `pg.getPostgresDatabase()`, `@Bean @Primary Clock` fixed.
- `DevDatabaseConfig` (test sources): `EmbeddedPostgres.builder().setDataDirectory(Path.of(".data/pg")).setCleanDataDirectory(false).setPort(54329).start()` → `DataSource`.
- `TestPharmacieApplication.main`: `SpringApplication.from(PharmacieApplication::main).with(DevDatabaseConfig.class).withAdditionalProfiles("dev").run(args)`.
- Add a placeholder `src/main/resources/static/index.html` only in test resources (`backend/src/test/resources/static/index.html`) so the forward test resolves.

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd backend && ./mvnw -q test`
Expected: PASS. If embedded PostgreSQL fails to start on this Windows machine, stop and report the error. Do not swap in H2.

- [ ] **Step 7: README + commit**

`README.md` (French): prerequisites (JDK 17, Node 22) and dev commands: `cd backend && ./mvnw spring-boot:test-run` (API on :8080, embedded DB in `backend/.data/pg`, login `admin`/`admin`), `cd frontend && npm run dev` (UI on :5173).

```bash
git add -A && git commit -m "feat(socle): squelette Spring Boot, base PostgreSQL et infrastructure de test"
```

---

### Task 2: Error handling, authentication, users

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/common/{BusinessException,NotFoundException,PageResponse}.java`
- Create: `backend/src/main/java/com/clinique/pharmacie/web/ApiExceptionHandler.java`
- Create: `backend/src/main/java/com/clinique/pharmacie/config/{SecurityConfig,MethodSecurityConfig}.java` (replace Task 1 placeholder)
- Create: `backend/src/main/java/com/clinique/pharmacie/auth/{AuthController,LoginRequest,MeResponse,CurrentUser}.java`
- Create: `backend/src/main/java/com/clinique/pharmacie/utilisateur/{AppUser,Role,AppUserRepository,AppUserDetailsService,UtilisateurService,UtilisateurController,InitialAdminCreator}.java` + DTO records
- Create: `backend/src/main/resources/db/migration/V2__utilisateurs.sql`
- Create: `backend/src/test/java/com/clinique/pharmacie/support/TestUsers.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/auth/AuthIntegrationTest.java`, `.../utilisateur/UtilisateurIntegrationTest.java`, `.../web/ApiExceptionHandlerTest.java`

**Interfaces:**
- Produces: `BusinessException(HttpStatus status, String code, String message)`. `NotFoundException(String code, String message)` (status 404). Handler output: `ProblemDetail{status, title, detail, code}`. Validation errors: status 400, `code=VALIDATION`, property `champs: Map<String,String>`. `DataIntegrityViolationException` → 409 `CONFLIT`. `AccessDeniedException` → 403 `ACCES_REFUSE`. Anything else → 500 `ERREUR_INTERNE` (generic detail, logged).
- Produces: `record PageResponse<T>(List<T> content, long total, int page, int size)` with `static <T> PageResponse<T> of(Page<T>)`. Page size from user input capped at 100.
- Produces: `CurrentUser.id()` (static helper or injectable `CurrentUser` bean) returning the logged-in `AppUser` id. Used by every write service.
- Produces: `TestUsers` helper: `RequestPostProcessor admin()`, `pharmacien()`, `preparateur()`, `consultation()`. Each persists (if absent) a real `app_user` row and returns `user(AppUserDetails)` so services can read the id.
- API: `GET /api/auth/csrf` → 204 (forces the `XSRF-TOKEN` cookie). `POST /api/auth/login {username,password}` → 200 `MeResponse{id, username, nomComplet, role}`, 401 `IDENTIFIANTS_INVALIDES`. `POST /api/auth/logout` → 204. `GET /api/auth/me` → 200 `MeResponse` | 401.
- API (ADMIN): `GET /api/utilisateurs` → `List<UtilisateurResponse{id, username, nomComplet, role, actif}>`. `POST /api/utilisateurs {username, nomComplet, role, motDePasse}` → 201. `PUT /api/utilisateurs/{id} {nomComplet, role, actif}` → 200. `PUT /api/utilisateurs/{id}/mot-de-passe {motDePasse}` → 204.

- [ ] **Step 1: Write `V2__utilisateurs.sql`**

```sql
create table app_user (id bigserial primary key, username varchar(50) not null unique, nom_complet varchar(120) not null,
  password_hash varchar(100) not null,
  role varchar(20) not null check (role in ('ADMIN','PHARMACIEN','PREPARATEUR','CONSULTATION')),
  actif boolean not null default true, cree_le timestamptz not null default now());
```

- [ ] **Step 2: Write the failing tests**

`AuthIntegrationTest`:
- `loginOkRenvoieMe`: an `admin` row exists (created by `InitialAdminCreator` with password `admin-test`). `POST /api/auth/login` with `.with(csrf())` → 200, `$.username == "admin"`, `$.role == "ADMIN"`. The same session then gets 200 on `GET /api/auth/me`.
- `loginMauvaisMotDePasse` → 401, `$.code == "IDENTIFIANTS_INVALIDES"`.
- `utilisateurInactifNePeutPasSeConnecter` → 401 `IDENTIFIANTS_INVALIDES`.
- `apiSansSessionRenvoie401` → `GET /api/auth/me` → 401.
- `postSansCsrfRefuse` → `POST /api/auth/logout` with an authenticated user and no csrf → 403.
- `csrfEndpointPoseCookie` → `GET /api/auth/csrf` → 204 and cookie `XSRF-TOKEN` present.

`UtilisateurIntegrationTest`:
- `adminCreeUtilisateur` → 201, `$.role == "PREPARATEUR"`, password stored as bcrypt (`password_hash` starts with `{bcrypt}`).
- `nomUtilisateurEnDouble` → 409 `$.code == "NOM_UTILISATEUR_EXISTE"`.
- `nomUtilisateurInvalide` (`"Ab C"`) → 400 `VALIDATION`, `$.champs.username` present. Rules: `^[a-z0-9._-]{3,50}$`, `motDePasse` min 8, `nomComplet` not blank, ≤120.
- `nonAdminRefuse` → `preparateur()` on `POST /api/utilisateurs` → 403 `ACCES_REFUSE`.
- `adminNePeutPasSeDesactiverNiSeRetrograder` → `PUT` on own id with `actif=false` or `role=PHARMACIEN` → 409 `AUTO_MODIFICATION_INTERDITE`.

`ApiExceptionHandlerTest` (MockMvc on a test-only controller in the test sources): `BusinessException(409,"X_CODE","msg")` → 409, `$.code=="X_CODE"`, `$.detail=="msg"`. A `RuntimeException("SQL secret")` → 500 `ERREUR_INTERNE`, and the body does not contain `"SQL secret"`.

- [ ] **Step 3: Run to verify failure**

Run: `cd backend && ./mvnw -q test -Dtest='AuthIntegrationTest,UtilisateurIntegrationTest,ApiExceptionHandlerTest'`
Expected: FAIL (classes missing).

- [ ] **Step 4: Implement**

- `SecurityConfig`: `csrf(c -> c.spa())`. `/api/auth/login` and `/api/auth/csrf` are `permitAll`. Other `/api/**` require `authenticated`. Everything else `permitAll`. `exceptionHandling` → `HttpStatusEntryPoint(UNAUTHORIZED)` for `/api/**`. No form login, no HTTP basic. Password encoder: `PasswordEncoderFactories.createDelegatingPasswordEncoder()`.
- `AuthController.login`: authenticate via `AuthenticationManager`, then save the context explicitly with `HttpSessionSecurityContextRepository`. Rotate the session id.
- `MethodSecurityConfig`: `@EnableMethodSecurity`. Controllers use `@PreAuthorize("hasRole('ADMIN')")` etc. Authorities are `ROLE_<role>`.
- `AppUserDetailsService`: loads active users only, so inactive users get 401 `IDENTIFIANTS_INVALIDES`.
- `InitialAdminCreator` (`ApplicationRunner`): if `app_user` is empty, create `admin` / `Administrateur` / ADMIN with `app.admin.initial-password`. If the table is empty and the property is missing, fail startup with a clear message.

- [ ] **Step 5: Run to verify pass**

Run: `cd backend && ./mvnw -q test`
Expected: PASS (all tests, including Task 1).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(auth): connexion par session, rôles, gestion des utilisateurs et erreurs ProblemDetail"
```

---

### Task 3: Services, unités, emplacements, catégories

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/structure/{ServiceHospitalier,Unite,Emplacement,EmplacementType,ServiceHospitalierRepository,UniteRepository,EmplacementRepository,StructureService,StructureController}.java` + DTO records
- Create: `backend/src/main/java/com/clinique/pharmacie/categorie/{Categorie,CategorieRepository,CategorieService,CategorieController}.java` + DTOs
- Test: `backend/src/test/java/com/clinique/pharmacie/structure/StructureIntegrationTest.java`, `.../categorie/CategorieIntegrationTest.java`

**Interfaces:**
- Produces: `EmplacementRepository.central(): Emplacement` (the single CENTRAL row). Used by Task 7/8.
- API: `GET /api/services` → `List<ServiceResponse{id, nom, actif, unites: List<UniteResponse{id, nom, actif, emplacementId}>}>` sorted by nom. `POST /api/services {nom}` → 201 (409 `SERVICE_EXISTE`). `PUT /api/services/{id} {nom, actif}`. `POST /api/services/{id}/unites {nom}` → 201 `UniteResponse` (409 `UNITE_EXISTE`). `PUT /api/unites/{id} {nom, actif}`. `GET /api/emplacements` → `List<EmplacementResponse{id, type, nom, actif}>`, CENTRAL first, then by nom.
- API: `GET /api/categories` → `List<CategorieResponse{id, nom, actif}>`. `POST {nom}` → 201 (409 `CATEGORIE_EXISTE`). `PUT /api/categories/{id} {nom, actif}`.
- Writes ADMIN only. Reads any authenticated user. Name uniqueness is case-insensitive (pre-check gives the specific code; the DB index is the backstop).

- [ ] **Step 1: Write the failing tests**

- `creerUniteCreeEmplacementSatellite`: create service `Chirurgie`, unit `Bloc 1` → `GET /api/emplacements` contains `{type:"SATELLITE", nom:"Chirurgie – Bloc 1"}` (en dash U+2013 with spaces), and `UniteResponse.emplacementId` points to it.
- `renommerUniteRenommeEmplacement`: rename `Bloc 1` → `Bloc A` → emplacement nom `Chirurgie – Bloc A`. Renaming the service also renames all its satellite emplacements.
- `desactiverUniteDesactiveEmplacement`: `actif=false` on the unit → emplacement `actif=false`.
- `serviceEnDouble`: `chirurgie` after `Chirurgie` → 409 `SERVICE_EXISTE`. Same for units within a service → `UNITE_EXISTE` (same name in another service is allowed).
- `nomVide` → 400 `VALIDATION`.
- `preparateurNePeutPasCreerService` → 403.
- `categoriesInitiales`: `GET /api/categories` returns the 4 seeded names. Duplicate → 409 `CATEGORIE_EXISTE`.

- [ ] **Step 2: Run to verify failure**

Run: `cd backend && ./mvnw -q test -Dtest='StructureIntegrationTest,CategorieIntegrationTest'`
Expected: FAIL.

- [ ] **Step 3: Implement** entities, repositories, services and controllers per the Interfaces block. Satellite emplacement nom = `service.nom + " – " + unite.nom`. Deactivation only, no deletes.

- [ ] **Step 4: Run to verify pass**

Run: `cd backend && ./mvnw -q test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(parametres): services, unités (blocs) avec emplacements satellites et catégories"
```

---

### Task 4: Fournisseurs (fiche)

**Files:**
- Create: `backend/src/main/resources/db/migration/V3__fournisseurs.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/fournisseur/{Fournisseur,FournisseurRepository,FournisseurService,FournisseurController}.java` + DTOs
- Test: `backend/src/test/java/com/clinique/pharmacie/fournisseur/FournisseurIntegrationTest.java`

**Interfaces:**
- Produces: `FournisseurRepository` and entity `Fournisseur{id, nom, telephone, adresse, registreCommerce, notes, actif}`. Used by Task 8.
- API: `GET /api/fournisseurs?q=&actif=` → `List<FournisseurResponse{id, nom, telephone, adresse, registreCommerce, notes, actif}>`, sorted by nom, `q` matches nom case-insensitively. `POST /api/fournisseurs` → 201 (409 `FOURNISSEUR_EXISTE`). `PUT /api/fournisseurs/{id}`. Writes: PHARMACIEN.

- [ ] **Step 1: Migration**

```sql
create table fournisseur (id bigserial primary key, nom varchar(200) not null, telephone varchar(50), adresse varchar(300),
  registre_commerce varchar(60), notes text, actif boolean not null default true);
create unique index ux_fournisseur_nom on fournisseur (lower(nom));
```

- [ ] **Step 2: Failing tests**

- `pharmacienCreeFournisseur` → 201, fields echoed.
- `rechercheParNom`: `q=med` finds `MediPlus`.
- `fournisseurEnDouble` → 409 `FOURNISSEUR_EXISTE`.
- `preparateurNePeutPasCreer` → 403. `consultation()` can `GET` → 200.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=FournisseurIntegrationTest`

- [ ] **Step 4: Implement** per Interfaces.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(fournisseurs): fiche fournisseur"
```

---

### Task 5: Barcode decoding (pure)

**Files:**
- Create: `backend/src/main/java/com/clinique/pharmacie/code/{BarcodeDecoder,DecodedBarcode,BarcodeType,CodeFabricantType,Gs1Parser,HibcParser,Gtin}.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/code/BarcodeDecoderTest.java`

**Interfaces:**
- Produces: `enum BarcodeType { INTERNE, GS1, HIBC, HIBC_SECONDAIRE, SIMPLE, INVALIDE }`, `enum CodeFabricantType { GTIN, HIBC, AUTRE }`.
- Produces: `record DecodedBarcode(BarcodeType type, String cleProduit, CodeFabricantType typeCle, String numeroLot, LocalDate datePeremption, String numeroSerie, Long lotIdInterne, boolean complet, String valeurBrute)`.
- Produces: `BarcodeDecoder.decode(String raw): DecodedBarcode` (static, no Spring, no DB). `Gtin.normaliser(String digits): Optional<String>` returns a GTIN-14 when the input is 8/12/13/14 digits with a valid mod-10 check digit.

Decoding order and rules:
1. Trim spaces and CR/LF (keep `\u001D`). Strip a leading AIM symbology identifier `]` + 2 chars. `]C1`, `]d2`, `]e0`, `]Q3`, `]J1` mean GS1.
2. `^L\d{8}$` → `INTERNE`, `lotIdInterne = Long.parseLong(digits)`.
3. GS1 when flagged by the identifier, or when the text starts with `(01)`, or when it starts with `01` + 14 digits with a valid GTIN and total length > 16. AIs handled:
   - Fixed length: `00`(18), `01`(14), `02`(14), `11`/`12`/`13`/`15`/`16`/`17`(6).
   - Variable length up to `\u001D` or the end: `10`(≤20), `21`(≤20), `22`(≤20), `30`(≤8), `37`(≤8), `240`/`241`/`250`(≤30).
   - Parenthesized form `(AI)value` is also accepted.
   - Unknown AI → stop, `complet=false`.
   - `cleProduit` = GTIN-14 from AI 01, `typeCle=GTIN`. Lot from 10, serial from 21, expiry from 17.
   - Expiry `YYMMDD` → year `2000+YY`. `DD=00` → last day of the month.
   - Invalid GTIN check digit → `INVALIDE`.
4. HIBC when the text starts with `+`. The check character is the last char: mod 43 over the Code 39 values `0-9A-Z-. $/+%` of all preceding chars. Mismatch → `INVALIDE`.
   - **Primary** (`+` + 4-char LIC whose first char is a letter): `cleProduit = LIC + PCN + UoM` (the text between `+` and the check char, or before `/` in concatenated form), `typeCle=HIBC`.
   - **Concatenated secondary** after `/`:
     - `$$` then `0|1` → MMYY + lot (expiry = last day of month)
     - `$$2` MMDDYY + lot
     - `$$3` YYMMDD + lot
     - `$$4` YYMMDDHH + lot
     - `$$5` YYJJJ + lot
     - `$$6` YYJJJHH + lot
     - `$$7` lot only
     - `$$8`, `$$9`, `$$+` → `complet=false`, no lot
     - `$+` serial only
     - `$` lot only
     - 5 digits YYJJJ + lot
     - The lot stops at the next `/`.
   - **Standalone secondary** (`+` followed by `$` or a digit): same secondary rules. The last 2 chars are the link and check chars. `type=HIBC_SECONDAIRE`, no `cleProduit`.
5. Otherwise `SIMPLE`. If `Gtin.normaliser` succeeds → `cleProduit` = GTIN-14, `typeCle=GTIN`. Else `cleProduit` = raw text, `typeCle=AUTRE`. If the text is all digits with length 8/12/13/14 and the check digit is wrong → `INVALIDE`.

- [ ] **Step 1: Write the failing tests (exact values)**

```java
class BarcodeDecoderTest {
  @Test void interne() { var d = BarcodeDecoder.decode("L00000123");
    assertThat(d.type()).isEqualTo(INTERNE); assertThat(d.lotIdInterne()).isEqualTo(123L); }
  @Test void gs1DataMatrixAvecIdentifiant() { var d = BarcodeDecoder.decode("]d2010345312000001117271231" + "10ABC123");
    assertThat(d.type()).isEqualTo(GS1); assertThat(d.cleProduit()).isEqualTo("03453120000011");
    assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027,12,31)); assertThat(d.numeroLot()).isEqualTo("ABC123"); assertThat(d.complet()).isTrue(); }
  @Test void gs1SansIdentifiantAvecSeparateur() { var d = BarcodeDecoder.decode("0103453120000011" + "10ABC123\u001D" + "17271231" + "21SN9");
    assertThat(d.numeroLot()).isEqualTo("ABC123"); assertThat(d.numeroSerie()).isEqualTo("SN9"); assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027,12,31)); }
  @Test void gs1EntreParentheses_jour00() { var d = BarcodeDecoder.decode("(01)03453120000011(17)270600(10)L-77");
    assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027,6,30)); assertThat(d.numeroLot()).isEqualTo("L-77"); }
  @Test void gs1GtinInvalide() { assertThat(BarcodeDecoder.decode("]C1010345312000001210X").type()).isEqualTo(INVALIDE); }
  @Test void gs1AiInconnu() { var d = BarcodeDecoder.decode("0103453120000011" + "9112345");
    assertThat(d.type()).isEqualTo(GS1); assertThat(d.cleProduit()).isEqualTo("03453120000011"); assertThat(d.complet()).isFalse(); }
  @Test void hibcPrimaire() { var d = BarcodeDecoder.decode("+A123BJC5D6E71G");
    assertThat(d.type()).isEqualTo(HIBC); assertThat(d.cleProduit()).isEqualTo("A123BJC5D6E71"); assertThat(d.numeroLot()).isNull(); }
  @Test void hibcConcateneYYMMDD() { var d = BarcodeDecoder.decode("+A123BJC5D6E71/$$3271231LOT2024AU");
    assertThat(d.cleProduit()).isEqualTo("A123BJC5D6E71"); assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027,12,31)); assertThat(d.numeroLot()).isEqualTo("LOT2024A"); }
  @Test void hibcConcateneMMYY() { var d = BarcodeDecoder.decode("+A123BJC5D6E71/$$0628ABC1C");
    assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2028,6,30)); assertThat(d.numeroLot()).isEqualTo("ABC1"); }
  @Test void hibcConcateneJulien() { var d = BarcodeDecoder.decode("+A123BJC5D6E71/27032XYZ99");
    assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027,2,1)); assertThat(d.numeroLot()).isEqualTo("XYZ9"); }
  @Test void hibcLotSeul() { var d = BarcodeDecoder.decode("+A123BJC5D6E71/$LOT557");
    assertThat(d.numeroLot()).isEqualTo("LOT55"); assertThat(d.datePeremption()).isNull(); }
  @Test void hibcSecondaireSeul() { var d = BarcodeDecoder.decode("+$$3271231LOT2024AGV");
    assertThat(d.type()).isEqualTo(HIBC_SECONDAIRE); assertThat(d.cleProduit()).isNull(); assertThat(d.numeroLot()).isEqualTo("LOT2024A"); }
  @Test void hibcMauvaisCaractereControle() { assertThat(BarcodeDecoder.decode("+A123BJC5D6E71H").type()).isEqualTo(INVALIDE); }
  @Test void ean13Normalise() { var d = BarcodeDecoder.decode("4006381333931");
    assertThat(d.type()).isEqualTo(SIMPLE); assertThat(d.cleProduit()).isEqualTo("04006381333931"); assertThat(d.typeCle()).isEqualTo(GTIN); }
  @Test void ean13Invalide() { assertThat(BarcodeDecoder.decode("4006381333932").type()).isEqualTo(INVALIDE); }
  @Test void codeAlphanumeriqueSimple() { var d = BarcodeDecoder.decode("REF-99/X");
    assertThat(d.type()).isEqualTo(SIMPLE); assertThat(d.typeCle()).isEqualTo(AUTRE); assertThat(d.cleProduit()).isEqualTo("REF-99/X"); }
}
```

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=BarcodeDecoderTest`

- [ ] **Step 3: Implement** `Gtin`, `Gs1Parser`, `HibcParser` and `BarcodeDecoder` per the rules above. Package-private parsers; `BarcodeDecoder` is the only public entry point.

- [ ] **Step 4: Run → PASS**

Run: `cd backend && ./mvnw -q test -Dtest=BarcodeDecoderTest`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(codes): décodage GS1, HIBC, étiquette interne et codes simples"
```

---

### Task 6: Produits and codes fabricant

**Files:**
- Create: `backend/src/main/resources/db/migration/V4__produits.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/produit/{Produit,CodeFabricant,ProduitRepository,CodeFabricantRepository,ProduitService,ProduitController}.java` + DTOs
- Test: `backend/src/test/java/com/clinique/pharmacie/produit/ProduitIntegrationTest.java`

**Interfaces:**
- Consumes: `BarcodeDecoder.decode` (Task 5), `Categorie` (Task 3), `PageResponse` (Task 2).
- Produces: `ProduitRepository`, entity `Produit`. `CodeFabricantRepository.findByCode(String): Optional<CodeFabricant>`. `ProduitResume(id, code, nom, uniteBase, unitesParBoite, prixAchat)`, reused by Tasks 7/8 and the frontend.
- API:
  - `GET /api/produits?q=&categorieId=&actif=&page=0&size=20` → `PageResponse<ProduitResponse>`. `q` matches code, nom (case-insensitive contains) or an exact normalized manufacturer code. Sorted by nom, then id.
  - `GET /api/produits/{id}` → `ProduitResponse{id, code, nom, categorieId, categorieNom, formeDosage, uniteBase, unitesParBoite, seuilMin, prixAchat, prixUsage, actif, codesFabricant: List<CodeFabricantResponse{id, code, type}>}`.
  - `GET /api/produits/code-suivant` → `{code}` = `"P"` + 5-digit (max numeric suffix among codes matching `^P\d{5}$`) + 1. First is `P00001`.
  - `POST /api/produits ProduitRequest{code, nom, categorieId, formeDosage?, uniteBase, unitesParBoite, seuilMin, prixAchat, prixUsage, codesFabricant?: List<String>}` → 201.
  - `PUT /api/produits/{id}` (same fields except `codesFabricant`, plus `actif`).
  - `POST /api/produits/{id}/codes-fabricant {code}` → 201 `CodeFabricantResponse`.
  - `DELETE /api/produits/{id}/codes-fabricant/{codeId}` → 204.
- Manufacturer code normalization (`ProduitService.normaliserCodeFabricant(String raw): CodeFabricant` key + type): decode with `BarcodeDecoder`:
  - GS1/HIBC → its `cleProduit`/`typeCle`
  - SIMPLE → `cleProduit`/`typeCle`
  - INTERNE → 400 `CODE_INTERNE_NON_AUTORISE`
  - INVALIDE or HIBC_SECONDAIRE → 400 `CODE_FABRICANT_INVALIDE`
- Errors: 409 `PRODUIT_CODE_EXISTE`, 409 `CODE_FABRICANT_EXISTE` (code already linked to any product), 404 `CATEGORIE_INTROUVABLE`. Validation: code `^[A-Z0-9._-]{1,40}$` after normalization, nom not blank ≤200, uniteBase not blank ≤30, unitesParBoite ≥1, seuilMin ≥0, prices ≥0 with 2 decimals max.

- [ ] **Step 1: Migration**

```sql
create table produit (id bigserial primary key, code varchar(40) not null unique, nom varchar(200) not null,
  categorie_id bigint not null references categorie(id), forme_dosage varchar(100), unite_base varchar(30) not null,
  unites_par_boite integer not null check (unites_par_boite >= 1), seuil_min integer not null default 0 check (seuil_min >= 0),
  prix_achat numeric(12,2) not null check (prix_achat >= 0), prix_usage numeric(12,2) not null check (prix_usage >= 0),
  actif boolean not null default true, cree_le timestamptz not null default now(), modifie_le timestamptz not null default now());
create index ix_produit_nom on produit (lower(nom));
create table code_fabricant (id bigserial primary key, produit_id bigint not null references produit(id),
  code varchar(80) not null unique, type varchar(10) not null check (type in ('GTIN','HIBC','AUTRE')));
create index ix_code_fabricant_produit on code_fabricant (produit_id);
```

- [ ] **Step 2: Failing tests**

- `creerProduitAvecCodeFabricantEan13`: `code=" p00001 "`, `codesFabricant=["4006381333931"]` → 201, `$.code=="P00001"`, `$.codesFabricant[0].code=="04006381333931"`, `type=="GTIN"`.
- `codeSuivant`: no product yet → `P00001`. After `P00001` and `P00007` exist (plus `X1`) → `P00008`.
- `codeEnDouble` → 409 `PRODUIT_CODE_EXISTE`.
- `codeFabricantDejaLie` (same EAN on a 2nd product) → 409 `CODE_FABRICANT_EXISTE`.
- `ajouterCodeFabricantDepuisScanGs1`: `POST …/codes-fabricant {"code":"]d2010345312000001117271231" + "10ABC123"}` → stored `03453120000011` type GTIN.
- `ajouterCodeHibc`: `"+A123BJC5D6E71/$$3271231LOT2024AU"` → stored `A123BJC5D6E71` type HIBC.
- `codeInterneRefuse`: `"L00000001"` → 400 `CODE_INTERNE_NON_AUTORISE`.
- `rechercheParCodeFabricant`: `q=4006381333931` finds the product. `q=para` finds "Paracétamol 1 g".
- `validation`: `unitesParBoite=0` → 400 `VALIDATION` with `champs.unitesParBoite`.
- `preparateurPeutCreer` → 201. `consultationNePeutPas` → 403.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=ProduitIntegrationTest`

- [ ] **Step 4: Implement** per Interfaces.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(produits): fiche produit, codes fabricant normalisés et suggestion de code"
```

---

### Task 7: Stock core (lots, mouvements, stock) and decode endpoint

**Files:**
- Create: `backend/src/main/resources/db/migration/V5__stock.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/stock/{Lot,LotRepository,LotService,Mouvement,MouvementType,MouvementRepository,MouvementCommand,StockRepository,StockService,StockController}.java` + DTOs
- Create: `backend/src/main/java/com/clinique/pharmacie/code/{CodeController,DecodageResponse,CodeResolver}.java`
- Test: `backend/src/test/java/com/clinique/pharmacie/stock/StockServiceIntegrationTest.java`, `.../stock/LotServiceIntegrationTest.java`, `.../stock/StockControllerIntegrationTest.java`, `.../code/CodeControllerIntegrationTest.java`

**Interfaces:**
- Consumes: `EmplacementRepository.central()` (Task 3), `Produit` (Task 6), `BarcodeDecoder` (Task 5), `CurrentUser` (Task 2).
- Produces:
  - `enum MouvementType { STOCK_INITIAL, RECEPTION, ENVOI, RETOUR_SERVICE, RETOUR_FOURNISSEUR, AJUSTEMENT_INVENTAIRE, DESTRUCTION }`
  - `record MouvementCommand(MouvementType type, long lotId, int quantite, Long sourceId, Long destinationId, String documentType, Long documentId)`
  - `StockService.enregistrer(MouvementCommand cmd, long utilisateurId): Mouvement` (`@Transactional`). quantite ≤ 0 → 400 `QUANTITE_INVALIDE`. Source stock too low → 409 `STOCK_INSUFFISANT`, nothing written.
  - `StockRepository` (JdbcClient):
    - `int decrementer(long lotId, long emplacementId, int q)`: `update … set quantite = quantite - q where … and quantite >= q`. Returns rows updated.
    - `void incrementer(long lotId, long emplacementId, int q)`: `insert … on conflict (lot_id, emplacement_id) do update set quantite = stock.quantite + excluded.quantite`.
    - `int quantiteTotaleLot(long lotId)`.
  - `LotService.trouverOuCreer(Produit p, String numero, LocalDate peremption, BigDecimal prixUnitaire, int quantiteRecue): Lot`.
    - Normalizes `numero`.
    - An existing lot with a different expiry → 409 `LOT_PEREMPTION_INCOHERENTE`.
    - For an existing lot, the price becomes the weighted average `(ancienPrix × stockTotalLot + prix × quantiteRecue) / (stockTotalLot + quantiteRecue)`, scale 4, HALF_UP. Use `prix` when `stockTotalLot == 0`.
- API:
  - `GET /api/stock?q=&categorieId=&sousSeuil=&page=&size=` → `PageResponse<StockProduitResponse{produitId, code, nom, uniteBase, quantiteCentrale, quantiteTotale, valeurCentrale, prochainePeremption, seuilMin, sousSeuil}>`. Includes active products with 0 stock. `valeurCentrale = Σ(quantite × lot.prix_achat_unitaire)` at CENTRAL, scale 2. `prochainePeremption` = min expiry among lots with quantite > 0 anywhere. `sousSeuil = quantiteCentrale < seuilMin`. Sorted by nom.
  - `GET /api/stock/produits/{produitId}` → `List<StockLotResponse{lotId, numeroLot, datePeremption, emplacementId, emplacementNom, emplacementType, quantite, prixAchatUnitaire}>`, quantite > 0 only, sorted by expiry asc, then CENTRAL first, then emplacement nom.
  - `GET /api/mouvements?produitId=&lotId=&page=&size=` → `PageResponse<MouvementResponse{id, date, type, produitId, produitCode, produitNom, lotId, numeroLot, quantite, sourceNom, destinationNom, utilisateur, documentType, documentId}>`, sorted date desc, id desc.
  - `GET /api/codes/decoder?valeur=` → `DecodageResponse{type, valeurBrute, cleProduit, produit: ProduitResume|null, numeroLot, datePeremption, numeroSerie, lotId, complet}`.
    - INTERNE resolves the lot and its product (unknown id → `type=INVALIDE`).
    - GS1/HIBC/SIMPLE resolve the product through `code_fabricant`, and `lotId` if `(produit, numeroLot)` exists.

- [ ] **Step 1: Migration**

```sql
create table lot (id bigserial primary key, produit_id bigint not null references produit(id), numero varchar(40) not null,
  date_peremption date not null, prix_achat_unitaire numeric(14,4) not null check (prix_achat_unitaire >= 0),
  cree_le timestamptz not null default now(), unique (produit_id, numero));
create table mouvement (id bigserial primary key,
  type varchar(30) not null check (type in ('STOCK_INITIAL','RECEPTION','ENVOI','RETOUR_SERVICE','RETOUR_FOURNISSEUR','AJUSTEMENT_INVENTAIRE','DESTRUCTION')),
  lot_id bigint not null references lot(id), quantite integer not null check (quantite > 0),
  source_id bigint references emplacement(id), destination_id bigint references emplacement(id),
  document_type varchar(30), document_id bigint, utilisateur_id bigint not null references app_user(id),
  date_mouvement timestamptz not null default now(),
  check (source_id is not null or destination_id is not null), check (source_id is distinct from destination_id));
create index ix_mouvement_lot on mouvement (lot_id);
create index ix_mouvement_date on mouvement (date_mouvement desc, id desc);
create table stock (lot_id bigint not null references lot(id), emplacement_id bigint not null references emplacement(id),
  quantite integer not null check (quantite >= 0), primary key (lot_id, emplacement_id));
create function interdire_modif_mouvement() returns trigger language plpgsql as $$
begin raise exception 'mouvement immuable'; end $$;
create trigger tr_mouvement_immuable before update or delete on mouvement for each row execute function interdire_modif_mouvement();
```

- [ ] **Step 2: Failing tests**

`StockServiceIntegrationTest`:
- `entreeAugmenteStock`: RECEPTION 10 → central → stock 10, one mouvement row.
- `transfertDeplaceStock`: then ENVOI 4 central → satellite → central 6, satellite 4.
- `sortieSuperieureAuStockRefusee`: ENVOI 7 from central (6 available) → `BusinessException` 409 `STOCK_INSUFFISANT`. Stock still 6 and the mouvement count is unchanged.
- `quantiteNulleRefusee` → 400 `QUANTITE_INVALIDE`.
- `invariantStockEgaleSommeMouvements`: after a mixed sequence, for every (lot, emplacement): `stock.quantite == Σ in − Σ out` (computed in SQL from `mouvement`).
- `mouvementImmuable`: `update mouvement set quantite = 1` via JdbcClient → throws.

`LotServiceIntegrationTest`:
- `creeLotNormalise`: `" ab-12 "` → numero `AB-12`.
- `memeLotMemeDateReutilise`: same `(produit, "AB-12", 2027-12-31)` returns the same id.
- `memeLotAutreDateRefuse` → 409 `LOT_PEREMPTION_INCOHERENTE`.
- `prixMoyenPondere`: lot at 10.0000 with 100 in stock, receive 50 at 13.0000 → 11.0000.

`StockControllerIntegrationTest`:
- `stockListeInclutProduitSansStock`: quantite 0, `sousSeuil` true when `seuilMin=5`.
- `valeurEtProchainePeremption`: two lots (2027-01-31 ×10 @ 2.5000, 2026-12-31 ×4 @ 3.0000) → `valeurCentrale == 37.00`, `prochainePeremption == "2026-12-31"`.
- `detailParLotTrieFefo`: lots come back ordered by expiry.
- `mouvementsPagines`: sorted newest first, `size=500` capped to 100.

`CodeControllerIntegrationTest`:
- `decodeInterneResoutLot`: a lot with id N → `valeur=L` + 8-digit N → `produit.id`, `lotId == N`, `numeroLot`.
- `decodeGs1ProduitConnuLotInconnu` → `produit` set, `lotId` null, `numeroLot == "ABC123"`.
- `decodeCodeInconnu` → `type == "SIMPLE"`, `produit` null.
- `decodeInterneInexistant` → `type == "INVALIDE"`.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='StockServiceIntegrationTest,LotServiceIntegrationTest,StockControllerIntegrationTest,CodeControllerIntegrationTest'`

- [ ] **Step 4: Implement** per Interfaces. `enregistrer`: if `sourceId != null`, call `decrementer` first and throw `STOCK_INSUFFISANT` when it returns 0. If `destinationId != null`, call `incrementer`. Then insert the mouvement. All in one transaction.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(stock): lots, mouvements immuables, stock par emplacement et décodage via API"
```

---

### Task 8: Réceptions

**Files:**
- Create: `backend/src/main/resources/db/migration/V6__receptions.sql`
- Create: `backend/src/main/java/com/clinique/pharmacie/reception/{Reception,LigneReception,CodeSource,ModeQuantite,ReceptionRepository,ReceptionService,ReceptionController}.java` + DTOs
- Test: `backend/src/test/java/com/clinique/pharmacie/reception/ReceptionIntegrationTest.java`

**Interfaces:**
- Consumes: `LotService.trouverOuCreer`, `StockService.enregistrer`, `EmplacementRepository.central()`, `FournisseurRepository`, `ProduitRepository`, `Clock`.
- Produces:
  - `enum CodeSource { GS1_AVEC_LOT, HIBC_AVEC_LOT, ETIQUETTE_INTERNE, CODE_FIXE, SANS_CODE }`
  - `enum ModeQuantite { BOITE, UNITE }`
  - `ReceptionService.creer(CreerReceptionRequest req, long utilisateurId): ReceptionResponse`
- API:
  - `POST /api/receptions CreerReceptionRequest{fournisseurId, numeroBl?, dateReception, lignes: List<LigneRequest{produitId, numeroLot, datePeremption, mode, quantite, prixUnitaire, codeSource}>}` → 201 `ReceptionResponse`.
  - `GET /api/receptions?fournisseurId=&page=&size=` → `PageResponse<ReceptionResumeResponse{id, numero, dateReception, fournisseurNom, numeroBl, nombreLignes, valeurTotale}>`, newest first.
  - `GET /api/receptions/{id}` → `ReceptionResponse{id, numero, dateReception, fournisseurId, fournisseurNom, numeroBl, utilisateur, lignes: List<LigneReceptionResponse{id, produitId, produitCode, produitNom, lotId, numeroLot, datePeremption, quantiteUnites, nombreBoites, prixAchatUnitaire, codeSource, etiquettesRequises}>}`.
- Rules (one transaction; any error rolls back everything):
  - Fournisseur must exist (404 `FOURNISSEUR_INTROUVABLE`) and be active (409 `FOURNISSEUR_INACTIF`).
  - Validation: 1–500 lines, `quantite` ≥1. `prixUnitaire` ≥0 with at most 4 decimals.
  - `dateReception` > today → 400 `DATE_RECEPTION_FUTURE`.
  - Product inactive → 409 `PRODUIT_INACTIF`. `datePeremption` < today → 409 `PRODUIT_PERIME`.
  - Two lines with the same produit + normalized lot → 400 `LIGNES_EN_DOUBLE`.
  - `quantiteUnites = BOITE ? quantite × unitesParBoite : quantite`. Over 1,000,000 → 400 `QUANTITE_INVALIDE`.
  - `prixAchatUnitaire = BOITE ? prixUnitaire / unitesParBoite : prixUnitaire`, scale 4, HALF_UP.
  - `etiquettesRequises = codeSource ∈ {CODE_FIXE, SANS_CODE}`. `nombreBoites = ceil(quantiteUnites / unitesParBoite)`.
  - `numero = "REC-" + year(dateReception) + "-" + %05d(nextval('reception_numero_seq'))`.
  - Each line: one mouvement `RECEPTION` → CENTRAL, `documentType="RECEPTION"`, `documentId=reception.id`.
  - Writes: PHARMACIEN, PREPARATEUR.

- [ ] **Step 1: Migration**

```sql
create sequence reception_numero_seq;
create table reception (id bigserial primary key, numero varchar(20) not null unique,
  fournisseur_id bigint not null references fournisseur(id), numero_bl varchar(60), date_reception date not null,
  utilisateur_id bigint not null references app_user(id), cree_le timestamptz not null default now());
create table ligne_reception (id bigserial primary key, reception_id bigint not null references reception(id),
  produit_id bigint not null references produit(id), lot_id bigint not null references lot(id),
  quantite_unites integer not null check (quantite_unites > 0), prix_achat_unitaire numeric(14,4) not null check (prix_achat_unitaire >= 0),
  code_source varchar(20) not null check (code_source in ('GS1_AVEC_LOT','HIBC_AVEC_LOT','ETIQUETTE_INTERNE','CODE_FIXE','SANS_CODE')),
  etiquettes_requises boolean not null);
create index ix_ligne_reception_reception on ligne_reception (reception_id);
```

- [ ] **Step 2: Failing tests**

- `receptionCompleteMetAJourStock`: product `unitesParBoite=100`, line BOITE ×3 at `1200.00`, lot `ab1`, expiry 2027-06-30, CODE_FIXE. Expect:
  - 201, `$.numero` matches `^REC-2026-\d{5}$`
  - line `quantiteUnites=300`, `prixAchatUnitaire=12.0000`, `nombreBoites=3`, `etiquettesRequises=true`, `numeroLot="AB1"`
  - central stock for the lot = 300
  - one mouvement `RECEPTION` with `document_id` = reception id
- `ligneGs1SansEtiquette`: codeSource GS1_AVEC_LOT → `etiquettesRequises=false`.
- `nombreBoitesArrondiSuperieur`: UNITE ×250, unitesParBoite 100 → `nombreBoites=3`.
- `peremptionAujourdhuiAcceptee`: expiry 2026-12-08 → 201.
- `produitPerimeRefuse`: expiry 2026-12-07 → 409 `PRODUIT_PERIME`.
- `toutOuRien` (Review Focus 4): 3 lines, the 3rd product inactive → 409 `PRODUIT_INACTIF`. Tables `reception`, `ligne_reception`, `lot`, `mouvement`, `stock` all unchanged (counts before = after).
- `lignesEnDouble`: same product, lots `ab1` and `AB1 ` → 400 `LIGNES_EN_DOUBLE`.
- `dateReceptionFuture`: 2026-12-09 → 400 `DATE_RECEPTION_FUTURE`.
- `memeLotDeuxReceptionsPrixMoyen`: two receptions of the same lot (100 @ 10, then 50 @ 13 UNITE) → lot price 11.0000, stock 150.
- `consultationNePeutPasReceptionner` → 403.
- `listeEtDetail`: GET list contains the reception with `valeurTotale=3600.00`. GET detail returns its lines.

- [ ] **Step 3: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest=ReceptionIntegrationTest`

- [ ] **Step 4: Implement** per Interfaces.

- [ ] **Step 5: Run → PASS**

Run: `cd backend && ./mvnw -q test`

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(receptions): réception multi-lignes par lot avec mise à jour du stock"
```

---

### Task 9: Étiquettes PDF

**Files:**
- Modify: `backend/pom.xml`: add `org.apache.pdfbox:pdfbox:3.0.8`, `com.google.zxing:core:3.5.4`; test scope `com.google.zxing:javase:3.5.4`
- Create: `backend/src/main/java/com/clinique/pharmacie/etiquette/{EtiquetteService,EtiquetteFormat,EtiquetteItem,EtiquettesProperties,EtiquetteController,PdfText}.java`
- Modify: `backend/src/main/resources/application.yml` (defaults under `app.etiquettes`)
- Test: `backend/src/test/java/com/clinique/pharmacie/etiquette/EtiquetteServiceTest.java` (integration), `.../etiquette/PdfTextTest.java`

**Interfaces:**
- Consumes: `LotRepository` (Task 7).
- Produces:
  - `enum EtiquetteFormat { THERMIQUE, A4 }`
  - `record EtiquetteItem(long lotId, int nombre)`
  - `EtiquetteService.genererPdf(List<EtiquetteItem> items, EtiquetteFormat format): byte[]`
  - `PdfText.sanitize(String s, PDFont font): String` replaces glyphs the font can't encode with `?`
  - `EtiquetteService.codeInterne(long lotId): String` → `"L%08d"`
- Config `app.etiquettes`: `thermique.largeur-mm: 50`, `thermique.hauteur-mm: 30`, `a4.colonnes: 3`, `a4.lignes: 8` (70 × 37.125 mm cells, no page margin).
- API: `POST /api/etiquettes/pdf {format, items:[{lotId, nombre}]}` → `200 application/pdf`, `Content-Disposition: inline; filename="etiquettes.pdf"`. Errors:
  - total `nombre` < 1 or > 2000, or any `nombre` < 1 → 400 `NOMBRE_ETIQUETTES_INVALIDE`
  - unknown lot → 404 `LOT_INTROUVABLE`
  - writes: PHARMACIEN, PREPARATEUR
- Label content, top to bottom:
  - product nom (Helvetica-Bold, max 2 lines, ellipsis `…` if longer)
  - `Code : P00001`
  - `Lot : AB1   Pér. : 30/06/2027`
  - Code 128 of the internal code (ZXing `Code128Writer` BitMatrix drawn as vector rectangles, with a quiet zone of ≥10 modules each side)
  - the internal code as text under the bars
  - Fonts: PDFBox Standard 14 Helvetica.

- [ ] **Step 1: Failing tests**

- `thermiqueUneEtiquetteParPage`: items `[{lotA, 3}, {lotB, 2}]` THERMIQUE → 5 pages, page size 50×30 mm (141.73×85.04 pt ±0.1).
- `a4VingtQuatreParPage`: 25 labels A4 → 2 pages, A4 size.
- `contenuTexte`: `PDFTextStripper` text contains the product nom, `Lot : AB1`, `30/06/2027` and `EtiquetteService.codeInterne(lotA)`.
- `codeBarreRelisible`: render page 1 at 300 dpi gray (`PDFRenderer.renderImageWithDPI(0, 300, ImageType.GRAY)`), decode with ZXing `MultiFormatReader` + `HybridBinarizer` → text == `EtiquetteService.codeInterne(lotA)`, format CODE_128.
- `nomHorsWinAnsi` (Review Focus 5): product nom `"Compresse ≤ 10 cm شاش"` → PDF generated, no exception, text contains `Compresse ? 10 cm`.
- `tropDEtiquettes`: 2001 → 400 `NOMBRE_ETIQUETTES_INVALIDE` via the controller.
- `PdfTextTest.sanitize`: `"é à ç µ"` unchanged, `"≤"` → `"?"`.

- [ ] **Step 2: Run → FAIL**

Run: `cd backend && ./mvnw -q test -Dtest='EtiquetteServiceTest,PdfTextTest'`

- [ ] **Step 3: Implement** per Interfaces. Load the lots in one query. No DB transaction while writing the PDF bytes.

- [ ] **Step 4: Run → PASS**

Run: `cd backend && ./mvnw -q test`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(etiquettes): génération PDF des étiquettes Code 128 (thermique et A4)"
```

---

### Task 10: Frontend skeleton, theme, i18n, API client

**Files:**
- Create: `frontend/` via `npm create vite@latest frontend -- --template react-ts`
- Modify: `frontend/vite.config.ts` (proxy `/api` → `http://localhost:8080`; Vitest `environment: 'jsdom'`, `setupFiles: ['src/test/setup.ts']`)
- Create: `frontend/src/theme/theme.css` (colors only), `frontend/src/theme/base.css` (spacing, radius, typography tokens, reset, base element styles, using color variables only)
- Create: `frontend/src/i18n/index.ts`, `frontend/src/i18n/fr.json`
- Create: `frontend/src/api/client.ts`, `frontend/src/api/queryClient.ts`, `frontend/src/format.ts`, `frontend/src/config.ts`
- Create: `frontend/src/test/setup.ts`, `frontend/src/test/styleGuard.test.ts`, `frontend/src/api/client.test.ts`, `frontend/src/format.test.ts`
- Modify: `frontend/src/main.tsx`, `frontend/src/App.tsx` (providers only; routes come in Task 11). Delete the Vite demo assets/CSS.

**Interfaces:**
- Produces: `class ApiError extends Error { status: number; code: string; detail?: string; champs?: Record<string,string> }`.
- Produces: `apiFetch<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T>`:
  - same-origin credentials, `Accept: application/json`
  - for non-GET methods, reads cookie `XSRF-TOKEN` and sends header `X-XSRF-TOKEN`; `json` is serialized
  - 204 → `undefined`
  - non-2xx → `ApiError` from the ProblemDetail body, or `code='INCONNUE'`
  - on 401 dispatches `window` event `'pharma:non-authentifie'`
- Produces: `apiBlob(path, init) : Promise<Blob>` (same error handling), `ensureCsrf(): Promise<void>` (`GET /api/auth/csrf`), `PageResponse<T>` TS type.
- Produces: `formatMontant(n: number|string): string` (DZD, fr-DZ), `formatDate(iso: string): string` (`dd/mm/yyyy`), `joursAvant(iso: string, today?: Date): number`.
- Produces: `config.ts`: `ALERTE_PEREMPTION_JOURS = 90`.
- **CSS variables in `theme.css`** (names fixed, each preceded by a one-line French comment saying where it's used; values chosen with the frontend-design skill, WCAG AA for text pairs):
  - `--color-primary`, `--color-primary-hover`, `--color-primary-soft`, `--color-on-primary`
  - `--color-bg`, `--color-surface`, `--color-surface-muted`, `--color-border`
  - `--color-text`, `--color-text-muted`
  - `--color-success`, `--color-success-soft`, `--color-warning`, `--color-warning-soft`, `--color-danger`, `--color-danger-soft`, `--color-info`, `--color-info-soft`
  - `--color-sidebar-bg`, `--color-sidebar-text`, `--color-sidebar-active-bg`, `--color-sidebar-active-text`
  - `--color-focus-ring`
- `fr.json` has `erreurs.<CODE>` for every backend code defined in Tasks 2–9, plus `erreurs.INCONNUE`, `erreurs.VALIDATION`, `erreurs.RESEAU`.

- [ ] **Step 1: Scaffold and install**

```bash
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install && npm install react-router @tanstack/react-query i18next react-i18next && npm install -D vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom
```
Add scripts `"test": "vitest run"`.

- [ ] **Step 2: Write failing tests**

`styleGuard.test.ts` (reads files with `node:fs` from `src/`, excluding `src/theme/theme.css` and `*.test.ts(x)`):
- `aucune couleur hors theme.css`: no match for `/#[0-9a-fA-F]{3,8}\b/`, `/\b(rgb|rgba|hsl|hsla|oklch)\(/` in any `.css/.ts/.tsx`.
- `propriétés logiques uniquement`: no match in `.css/.tsx` for `/\b(margin|padding|border)-(left|right)\b/`, `/(^|[\s;{])(left|right)\s*:/m`, `/text-align:\s*(left|right)/`, `/float:\s*(left|right)/`.
- `theme.css définit toutes les variables`: each variable listed above appears as `--name:` in `theme.css`.

`client.test.ts` (mock `fetch`):
- 409 body `{code:'PRODUIT_CODE_EXISTE', detail:'x'}` → rejects with `ApiError` `status 409`, `code 'PRODUIT_CODE_EXISTE'`.
- POST with `document.cookie = 'XSRF-TOKEN=abc'` → request header `X-XSRF-TOKEN: abc`, body JSON.
- 204 → resolves `undefined`.
- 401 → dispatches `pharma:non-authentifie`.

`format.test.ts`:
- `formatDate('2027-06-30') === '30/06/2027'`
- `formatMontant(1200)` contains `1` `200,00` and `DA`
- `joursAvant('2026-12-31', new Date('2026-12-08')) === 23`

- [ ] **Step 3: Run → FAIL**

Run: `cd frontend && npm test`
Expected: FAIL (modules missing).

- [ ] **Step 4: Implement** per Interfaces. Visual identity per the frontend-design skill. `index.html` gets `lang="fr" dir="ltr"`; `i18n/index.ts` sets `document.documentElement.dir` from the active language (`ar` → `rtl`).

- [ ] **Step 5: Run → PASS**

Run: `cd frontend && npm test && npm run build`
Expected: tests PASS, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): squelette React, thème centralisé, i18n français et client API"
```

---

### Task 11: Authentication and application layout

**Files:**
- Create: `frontend/src/auth/{AuthContext.tsx,LoginPage.tsx,RequireAuth.tsx}`
- Create: `frontend/src/layout/{AppLayout.tsx,Sidebar.tsx,menu.ts,layout.css}`
- Create: `frontend/src/pages/PageEnConstruction.tsx` (placeholder for routes of later tasks)
- Modify: `frontend/src/App.tsx` (routes)
- Test: `frontend/src/auth/LoginPage.test.tsx`, `frontend/src/layout/Sidebar.test.tsx`, `frontend/src/auth/RequireAuth.test.tsx`

**Interfaces:**
- Consumes: `apiFetch`, `ensureCsrf`, `ApiError` (Task 10).
- Produces: `type Role = 'ADMIN'|'PHARMACIEN'|'PREPARATEUR'|'CONSULTATION'`, `type Me = {id:number, username:string, nomComplet:string, role:Role}`.
- Produces: `useAuth(): { me: Me|null; chargement: boolean; connecter(u: string, p: string): Promise<void>; deconnecter(): Promise<void>; aRole(...r: Role[]): boolean }`.
- Produces: `menu.ts` → `MenuItem{ cle: string; chemin: string; roles?: Role[] }[]` grouped as:
  - Stock `/stock`
  - Réceptions `/receptions`
  - Produits `/produits`
  - Fournisseurs `/fournisseurs`
  - Mouvements `/mouvements`
  - group Paramètres (ADMIN): Services et blocs `/parametres/services`, Catégories `/parametres/categories`, Utilisateurs `/parametres/utilisateurs`
- Routes:
  - `/connexion`, and `/` → `/stock`
  - `/stock`, `/stock/produits/:id`, `/mouvements`
  - `/receptions`, `/receptions/nouvelle`, `/receptions/:id`
  - `/produits`, `/produits/nouveau`, `/produits/:id`
  - `/fournisseurs`
  - `/parametres/services`, `/parametres/categories`, `/parametres/utilisateurs`
  - Unbuilt routes render `PageEnConstruction`.

- [ ] **Step 1: Failing tests**

- `LoginPage`: the server answers 401 `IDENTIFIANTS_INVALIDES` → the translated message from `fr.json` is shown. On 200 → navigates to `/stock`.
- `Sidebar`: with role `PREPARATEUR` the "Paramètres" group is absent. With `ADMIN` it is present.
- `RequireAuth`: `/api/auth/me` 401 → redirects to `/connexion`. The `pharma:non-authentifie` event also redirects.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement.** The layout has a fixed sidebar (clinic name "Pharmacie Centrale", menu with active state), a top bar with the user's name and role, and a logout button. Calm, professional, dense enough for daily work, per the frontend-design skill.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`

- [ ] **Step 5: Manual check.** Start the backend (`cd backend && ./mvnw spring-boot:test-run`) and the frontend (`cd frontend && npm run dev`). Log in as `admin`/`admin` at http://localhost:5173. Expected: layout visible, logout works.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): connexion, routes protégées et mise en page avec menu par rôle"
```

---

### Task 12: Shared UI components and ScanInput

**Files:**
- Create: `frontend/src/components/{Button.tsx,Field.tsx,Modal.tsx,ConfirmDialog.tsx,DataTable.tsx,Pagination.tsx,Badge.tsx,EmptyState.tsx,Toast.tsx,ScanInput.tsx,useErrorMessage.ts,components.css}`
- Test: `frontend/src/components/ScanInput.test.tsx`, `frontend/src/components/useErrorMessage.test.ts`, `frontend/src/components/DataTable.test.tsx`

**Interfaces:**
- Produces:
  - `<Button variant="primary|secondary|danger|ghost" />`
  - `<Field label error hint>{input}</Field>`
  - `<Modal open titre onClose>`
  - `<ConfirmDialog />`
  - `<DataTable<T> colonnes={{cle, titre, rendu?:(row:T)=>ReactNode, alignement?:'start'|'end'}[]} lignes={T[]} vide={ReactNode} onLigne?={(row:T)=>void} />`
  - `<Pagination page total size onPage />`
  - `<Badge ton="neutre|succes|alerte|danger|info" />`
  - `useToast(): { succes(msg), erreur(msg) }` with `<ToastProvider>`
  - `useErrorMessage(): (e: unknown) => string`: an `ApiError` maps to `t('erreurs.'+code)`, falling back to `detail`, then `erreurs.INCONNUE`. A `TypeError` (network) → `erreurs.RESEAU`.
  - `<ScanInput onScan={(valeur: string) => void} placeholder? garderFocus?: boolean disabled? />`:
    - on Enter, calls `onScan` with the value (CR/LF stripped, `\u001D` kept, outer spaces trimmed) and clears the field; empty input is ignored
    - Ctrl+] (`e.ctrlKey && (e.key === ']' || e.code === 'BracketRight')`) inserts `\u001D` and prevents the default
    - with `garderFocus`, refocuses after each scan and after a blur caused by clicking non-input elements

- [ ] **Step 1: Failing tests**

- `ScanInput`:
  - typing `ABC{Enter}` → `onScan('ABC')` and the field is empty
  - `{Control>}]{/Control}` between `0103453120000011` + `10ABC` and `17271231` + Enter → `onScan` receives the string containing `\u001D` at that position (Review Focus 1)
  - Enter on an empty field → no call
- `useErrorMessage`:
  - `new ApiError(409,'PRODUIT_CODE_EXISTE')` → the fr.json text
  - unknown code with detail `'x'` → `'x'`
  - a `TypeError` → the `erreurs.RESEAU` text
- `DataTable`: no rows → renders `vide`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement** per Interfaces, styled only with theme variables and logical properties.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(frontend): composants partagés et champ de scan"
```

---

### Task 13: Paramètres and Fournisseurs screens

**Files:**
- Create: `frontend/src/features/parametres/{api.ts,ServicesPage.tsx,CategoriesPage.tsx,UtilisateursPage.tsx}`
- Create: `frontend/src/features/fournisseurs/{api.ts,FournisseursPage.tsx,FournisseurForm.tsx}`
- Modify: `frontend/src/App.tsx` (wire routes)
- Test: `frontend/src/features/parametres/ServicesPage.test.tsx`, `frontend/src/features/fournisseurs/FournisseursPage.test.tsx`

**Interfaces:**
- Consumes: the API endpoints of Tasks 2, 3, 4 (exact shapes there), plus the components from Task 12.
- Produces: TS types `ServiceDto`, `UniteDto`, `EmplacementDto`, `CategorieDto`, `UtilisateurDto`, `FournisseurDto` mirroring the backend records. Hooks `useServices()`, `useEmplacements()`, `useCategories()`, `useFournisseurs(q?)` (react-query, keys `['services']`, `['emplacements']`, `['categories']`, `['fournisseurs', q]`), reused by later tasks.
- Screens:
  - **Services:** list of services with their units (blocs), add a service, add a unit to a service, rename, activate or deactivate.
  - **Catégories:** list, add, rename, activate or deactivate.
  - **Utilisateurs:** list, create (with role select), edit, reset password.
  - **Fournisseurs:** searchable list and a create/edit form in a modal.
  - Errors use `useErrorMessage`. Forms show `champs` errors per field.

- [ ] **Step 1: Failing tests**

- `ServicesPage`: clicking "Ajouter un bloc" on service id 3 with nom `Bloc 1` → `POST /api/services/3/unites` body `{nom:'Bloc 1'}`, then the list is refetched.
- `FournisseursPage`: a 409 `FOURNISSEUR_EXISTE` on save → the translated message is shown in the modal.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(frontend): écrans paramètres (services, blocs, catégories, utilisateurs) et fournisseurs"
```

---

### Task 14: Produits screens

**Files:**
- Create: `frontend/src/features/produits/{api.ts,ProduitsPage.tsx,ProduitForm.tsx,ProduitDetailPage.tsx}`
- Test: `frontend/src/features/produits/ProduitForm.test.tsx`

**Interfaces:**
- Consumes: Task 6 endpoints, `useCategories` (Task 13), `ScanInput` (Task 12).
- Produces:
  - TS types `ProduitDto`, `ProduitResume`, `CodeFabricantDto`
  - `useProduits(params)`, `useProduit(id)`, `creerProduit(req): Promise<ProduitDto>`
  - `<ProduitForm initial? codeFabricantInitial?: string onEnregistre(p: ProduitDto) />`, embeddable in a modal (Task 15 reuses it for inline creation)
- Screens:
  - **List:** search with 300 ms debounce, category filter, pagination.
  - **Create/edit form:** code with a "Proposer" button (`GET /api/produits/code-suivant`), nom, catégorie, forme/dosage, unité de base, unités par boîte, seuil minimum, prix d'achat (par unité de base), prix d'usage/vente.
  - **Detail page:** fiche, manufacturer codes (add by scanning with `ScanInput`, remove), and a link to the stock detail.

- [ ] **Step 1: Failing tests**

- "Proposer" fills the code field with `P00008` from a mocked `code-suivant`.
- Submitting with an empty nom shows the required-field error and sends no request.
- With `codeFabricantInitial="4006381333931"` → the POST body contains `codesFabricant:['4006381333931']`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(frontend): liste, fiche et formulaire produit avec codes fabricant"
```

---

### Task 15: Réception screen (scan-driven) and label printing dialog

**Files:**
- Create: `frontend/src/features/receptions/{api.ts,lignesReception.ts,NouvelleReceptionPage.tsx,LierCodeModal.tsx,EtiquettesDialog.tsx}`
- Create: `frontend/src/features/etiquettes/api.ts`
- Test: `frontend/src/features/receptions/lignesReception.test.ts`, `frontend/src/features/receptions/NouvelleReceptionPage.test.tsx`

**Interfaces:**
- Consumes: `GET /api/codes/decoder` and `POST /api/receptions` (Tasks 7/8), `POST /api/etiquettes/pdf` (Task 9), `ProduitForm` (Task 14), `useFournisseurs` (Task 13), `ScanInput` (Task 12).
- Produces:
  - `type Decodage` (mirror of `DecodageResponse`)
  - `type CodeSource = 'GS1_AVEC_LOT'|'HIBC_AVEC_LOT'|'ETIQUETTE_INTERNE'|'CODE_FIXE'|'SANS_CODE'`
  - `type LigneBrouillon = { cle: string; produit: ProduitResume; numeroLot: string; datePeremption: string; mode: 'BOITE'|'UNITE'; quantite: number; prixUnitaire: string; codeSource: CodeSource }`
  - `type EtatLignes = { lignes: LigneBrouillon[]; active: string|null; aResoudre: Decodage|null; avertissement: 'CODE_INVALIDE'|'SECONDAIRE_SANS_LIGNE'|null }`
  - `lignesReducer(etat: EtatLignes, action: {type:'scan', decodage: Decodage} | {type:'ajouterProduit', produit: ProduitResume} | {type:'modifier', cle: string, champs: Partial<LigneBrouillon>} | {type:'supprimer', cle: string} | {type:'resolu'}): EtatLignes`
  - `validerLignes(lignes: LigneBrouillon[], aujourdhui: string): Record<string, string[]>`, mapping line `cle` → i18n error keys
  - `imprimerEtiquettes(format: 'THERMIQUE'|'A4', items: {lotId:number, nombre:number}[]): Promise<void>`: POST, then open the blob in a new tab
- Reducer rules:
  - **Product and lot known** (INTERNE, or GS1/HIBC with `numeroLot`): a line with the same produit.id and the same normalized lot gets `quantite += 1` and becomes active. Otherwise a new line: mode `BOITE`, quantite 1, lot and expiry from the decode, `prixUnitaire = prixAchat × unitesParBoite` (2 decimals, string), codeSource `GS1_AVEC_LOT` / `HIBC_AVEC_LOT` / `ETIQUETTE_INTERNE`.
  - **Product known, no lot** (SIMPLE, or GS1/HIBC without lot): increment an existing line of that product with an empty lot. Otherwise a new line with empty lot and expiry, codeSource `CODE_FIXE`.
  - **HIBC_SECONDAIRE:** if the active line's `numeroLot` is empty, fill lot and expiry and set codeSource `HIBC_AVEC_LOT`. Else `avertissement='SECONDAIRE_SANS_LIGNE'`.
  - **Product unknown** (GS1/HIBC/SIMPLE with `produit==null`): `aResoudre = decodage`.
  - **INVALIDE:** `avertissement='CODE_INVALIDE'`.
  - **`ajouterProduit`:** new line with codeSource `SANS_CODE`.
  - **`resolu`:** clears `aResoudre`.
  - Each new action clears the previous `avertissement`.
- `validerLignes` returns these error keys:
  - `numeroLot` empty → `reception.erreurs.lotRequis`
  - `datePeremption` empty → `reception.erreurs.peremptionRequise`
  - expiry earlier than today → `erreurs.PRODUIT_PERIME`
  - `quantite` not an integer ≥1 → `reception.erreurs.quantite`
  - `prixUnitaire` not a number ≥0 → `reception.erreurs.prix`
  - same produit + lot (case-insensitive, trimmed) on two lines → `erreurs.LIGNES_EN_DOUBLE` on both
- Page layout:
  - **Header:** fournisseur select, N° BL, date (default today).
  - **Scan field:** a large `ScanInput` with `garderFocus` at the top.
  - **Lines table:** product, lot, expiry, BOÎTE/UNITÉ toggle, quantity, unit price, source badge, delete.
  - **Actions:** an "Ajouter sans code" button (product search).
  - **Unknown code:** `LierCodeModal` offers "Lier à un produit existant" (search, then `POST /api/produits/{id}/codes-fabricant`, then re-scan the same raw value) or "Créer un produit" (`ProduitForm` with `codeFabricantInitial`, then re-scan).
  - **Unrecognized code:** the warning shows the raw value (Review Focus 1).
  - **Validate:** runs `validerLignes`, then POST, then opens `EtiquettesDialog`.
- `EtiquettesDialog`:
  - lists lines with `etiquettesRequises`, each with an editable count (default `nombreBoites`)
  - lets the user add lines that don't require labels
  - format radio THERMIQUE/A4, persisted in `localStorage['pharma.etiquettes.format']`
  - "Imprimer" calls `imprimerEtiquettes`

- [ ] **Step 1: Failing tests**

`lignesReducer` (with a `ProduitResume` `{id:1, code:'P00001', nom:'Compresse', uniteBase:'pièce', unitesParBoite:100, prixAchat:12}`):
- GS1 decode with lot `ABC123` twice → 1 line, quantite 2, prixUnitaire `'1200.00'`, codeSource `GS1_AVEC_LOT`.
- The same GS1 with lot `abc123 ` → still 1 line (normalized match).
- A SIMPLE decode, then HIBC_SECONDAIRE with lot `LOT2024A` / `2027-12-31` → line lot filled, codeSource `HIBC_AVEC_LOT`.
- HIBC_SECONDAIRE with no active line without a lot → `avertissement 'SECONDAIRE_SANS_LIGNE'`.
- A SIMPLE decode with `produit:null` → `aResoudre` set, no line added.
- INVALIDE → `avertissement 'CODE_INVALIDE'`.

`validerLignes` (today `2026-12-08`):
- expiry `2026-12-07` → contains `erreurs.PRODUIT_PERIME`
- `2026-12-08` → no error (Review Focus 3)
- two lines `AB1`/`ab1 ` same product → both get `erreurs.LIGNES_EN_DOUBLE`

`NouvelleReceptionPage`: scan a mocked GS1 decode, choose a fournisseur, click "Valider". The POST body has `lignes[0]` = `{produitId:1, numeroLot:'ABC123', datePeremption:'2027-12-31', mode:'BOITE', quantite:1, prixUnitaire:1200, codeSource:'GS1_AVEC_LOT'}` (draft strings converted to numbers on submit), then `EtiquettesDialog` is visible.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement.** The scan → line flow must stay fast: no full-page refetch per scan, only one `decoder` call per scan.

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`

- [ ] **Step 5: Manual check** (backend + frontend running). Create a product, then receive 3 boxes with lot `AB1` by typing its EAN `4006381333931` into the scan field + Enter. Fill lot and expiry, validate, print A4 labels. Expected: PDF opens with 3 labels showing the product name, `Lot : AB1` and a barcode.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(frontend): réception par scan avec création de produit à la volée et impression d'étiquettes"
```

---

### Task 16: Stock, mouvements and réceptions history screens

**Files:**
- Create: `frontend/src/features/stock/{api.ts,StockPage.tsx,StockProduitPage.tsx,MouvementsPage.tsx}`
- Create: `frontend/src/features/receptions/{ReceptionsPage.tsx,ReceptionDetailPage.tsx}`
- Modify: `frontend/src/App.tsx` (wire all remaining routes; no `PageEnConstruction` left for Plan 1 routes)
- Test: `frontend/src/features/stock/StockPage.test.tsx`

**Interfaces:**
- Consumes: Task 7 and 8 endpoints, `EtiquettesDialog`/`imprimerEtiquettes` (Task 15), `ALERTE_PEREMPTION_JOURS` (Task 10).
- Produces: `etatPeremption(iso: string|null, aujourdhui: Date): 'ok'|'proche'|'perime'|null` (`perime` if before today, `proche` if ≤ `ALERTE_PEREMPTION_JOURS` days).
- Screens:
  - **Stock (home):**
    - search and category filter, plus a "Sous le seuil" toggle
    - columns: code, nom, quantité centrale, quantité totale, valeur, prochaine péremption, seuil
    - badges: under threshold → `alerte`; expiry `proche` → `alerte`; `perime` → `danger`
    - a row opens the product stock detail
  - **Stock produit:** lots table (lot, péremption + badge, emplacement, quantité, coût unitaire), a "Réimprimer étiquettes" action per lot (`EtiquettesDialog` prefilled with that lot), and the product's last movements.
  - **Mouvements:** paginated table (date, type, produit, lot, quantité, de → vers, utilisateur, document link to the reception).
  - **Réceptions:** paginated list, plus a detail page with its lines and "Imprimer les étiquettes" (prefilled with lines that require labels).

- [ ] **Step 1: Failing tests**

- `etatPeremption('2026-12-07', new Date('2026-12-08')) === 'perime'`, `('2027-03-01', …) === 'proche'`, `('2027-06-30', …) === 'ok'`.
- `StockPage`: a row with `sousSeuil:true` shows the "Sous le seuil" badge. Toggling the filter calls `/api/stock?sousSeuil=true`.

- [ ] **Step 2: Run → FAIL**

Run: `cd frontend && npm test`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run → PASS**

Run: `cd frontend && npm test && npm run build`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(frontend): écrans stock, détail par lot, mouvements et historique des réceptions"
```

---

### Task 17: End-to-end verification and packaged run

**Files:**
- Modify: `README.md` (packaged run and production prerequisites)

- [ ] **Step 1: Full test suites**

Run: `cd backend && ./mvnw -q verify` then `cd ../frontend && npm test && npm run build`
Expected: all PASS, `frontend/dist` exists.

- [ ] **Step 2: Packaged jar serves the SPA**

Run: `cd backend && ./mvnw -q package -DskipTests && unzip -l target/pharmacie-0.0.1-SNAPSHOT.jar | grep static/index.html`
Expected: `BOOT-INF/classes/static/index.html` listed.

- [ ] **Step 3: Manual end-to-end check** with `./mvnw spring-boot:test-run`, browsing the built SPA at http://localhost:8080:
  1. Log in as admin.
  2. Create service `Chirurgie` with bloc `Bloc 1`, and a `PREPARATEUR` user.
  3. Log in as the préparateur.
  4. Create a fournisseur. Paramètres is not visible for this role.
  5. Receive 2 products: one by EAN with lot typed by hand, one with no code.
  6. Print the labels (A4).
  7. Type a label's `L…` code into the réception scan field: it resolves to the same lot.
  8. Stock shows the quantities, the product detail shows the lots, and Mouvements shows 2 RECEPTION rows.

- [ ] **Step 4: README.** Document in French:
  - production prerequisites: PostgreSQL 18, a database `pharmacie`, env vars `PHARMA_DB_URL/USER/PASSWORD`, `APP_ADMIN_INITIAL_PASSWORD` for the first start
  - the build command order (frontend build, then `mvnw package`) and `java -jar`
  - scanner advice: 2D imager scanner needed for GS1 DataMatrix, keyboard layout set to match Windows (AZERTY), GS sent as Ctrl+]

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "docs: instructions d'exécution, de production et de configuration du lecteur"
```
