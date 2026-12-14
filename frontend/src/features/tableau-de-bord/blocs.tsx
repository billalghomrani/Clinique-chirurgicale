import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import Badge from '../../components/Badge'
import DataTable from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import { formatDate, formatDateHeure, formatMontant, formatMontantCourt, formatNombre, formatPourcentage } from '../../format'
import StatutDemande from '../demandes/StatutDemande'
import type { StatutDemande as Statut } from '../demandes/api'
import { nombre, TON_ALERTE, TYPES_ALERTE, type NonServiDto, type PeremptionDto, type RuptureDto, type TableauDto } from './api'
import { BarreSegmentee, BarresHorizontales, Courbes, Jauge } from './graphiques'

/** Contexte commun à tous les blocs : données, rôle et filtre de pharmacie. */
export type ContexteBloc = {
  donnees: TableauDto
  satellite: boolean
  /** Une seule pharmacie affichée (filtre ou pharmacie satellite) : colonne « pharmacie » inutile. */
  unePharmacie: boolean
}


function Tuile({
  libelle,
  valeur,
  detail,
  ton,
  lien,
  children,
}: {
  libelle: string
  valeur: ReactNode
  detail?: ReactNode
  ton?: 'danger' | 'alerte' | 'succes'
  lien?: string
  children?: ReactNode
}) {
  const contenu = (
    <>
      <span className="tuile-libelle">{libelle}</span>
      <span className="tuile-valeur">{valeur}</span>
      {children}
      {detail && <span className="tuile-detail">{detail}</span>}
    </>
  )
  const classe = ton ? `tuile tuile-${ton}` : 'tuile'
  return (
    <li className={classe}>
      {lien ? (
        <Link to={lien} className="tuile-lien">
          {contenu}
        </Link>
      ) : (
        contenu
      )}
    </li>
  )
}

/** Variation de la consommation par rapport à la période précédente de même durée. */
function Variation({ actuel, precedent }: { actuel: number; precedent: number }) {
  const { t } = useTranslation()
  if (precedent <= 0) return <span className="tuile-detail">{t('tableau.indicateurs.pasDeComparaison')}</span>
  const ratio = (actuel - precedent) / precedent
  const signe = ratio > 0 ? '+' : ''
  return (
    <span className="tuile-detail">
      {t('tableau.indicateurs.variation', { variation: `${signe}${formatPourcentage(ratio)}` })}
    </span>
  )
}

export function BlocIndicateurs({ donnees, satellite, unePharmacie }: ContexteBloc) {
  const { t } = useTranslation()
  const i = donnees.indicateurs
  const montant = (m: number | string) => formatMontantCourt(nombre(m))
  const centralTout = !satellite && !unePharmacie
  return (
    <>
      <ul className="tuiles">
        <Tuile
          libelle={t('tableau.indicateurs.valeurStock')}
          valeur={montant(i.valeurStock)}
          detail={t('tableau.indicateurs.produitsEnStock', { count: i.produitsEnStock })}
          lien={satellite ? '/ma-pharmacie' : '/stock'}
        />
        <Tuile libelle={t('tableau.indicateurs.consommation')} valeur={montant(i.valeurSortie)}>
          <Variation actuel={nombre(i.valeurSortie)} precedent={nombre(i.valeurSortiePrecedente)} />
          <span className="tuile-detail">{t('tableau.indicateurs.sorties', { count: i.sorties, quantite: formatNombre(i.quantiteSortie) })}</span>
        </Tuile>
        <Tuile
          libelle={t('tableau.indicateurs.ruptures')}
          valeur={formatNombre(i.ruptures)}
          detail={t('tableau.indicateurs.sousSeuil', { count: i.stocksFaibles })}
          ton={i.ruptures > 0 ? 'danger' : i.stocksFaibles > 0 ? 'alerte' : 'succes'}
          lien="/alertes?type=RUPTURE"
        />
        <Tuile
          libelle={t('tableau.indicateurs.peremptionProche')}
          valeur={formatNombre(i.lotsPeremptionProche)}
          detail={t('tableau.indicateurs.lotsValeur', { valeur: montant(i.valeurPeremptionProche) })}
          ton={i.lotsPeremptionProche > 0 ? 'alerte' : undefined}
          lien="/alertes?type=PEREMPTION_PROCHE"
        />
        <Tuile
          libelle={t('tableau.indicateurs.perimes')}
          valeur={formatNombre(i.lotsPerimes)}
          detail={t('tableau.indicateurs.perimesValeur', { valeur: montant(i.valeurPerimee), bloque: montant(i.valeurBloquee) })}
          ton={i.lotsPerimes > 0 ? 'danger' : undefined}
          lien="/alertes?type=PERIME"
        />
        <Tuile
          libelle={satellite ? t('tableau.indicateurs.mesDemandes') : t('tableau.indicateurs.demandes')}
          valeur={formatNombre(i.demandesEnAttente + i.demandesAPreparer)}
          detail={t('tableau.indicateurs.demandesDetail', { attente: i.demandesEnAttente, preparer: i.demandesAPreparer, transit: i.transfertsEnCours })}
          lien={satellite ? '/demandes' : '/demandes-pharmacies'}
        />
        <Tuile
          libelle={t('tableau.indicateurs.tauxService')}
          valeur={i.tauxService == null ? '—' : formatPourcentage(i.tauxService)}
          detail={
            i.tauxService == null
              ? t('tableau.indicateurs.tauxServiceVide')
              : t('tableau.indicateurs.tauxServiceDetail', { accorde: formatNombre(i.quantiteAccordee), demande: formatNombre(i.quantiteDemandee) })
          }
          ton={i.tauxService != null && i.tauxService < 0.9 ? 'alerte' : undefined}
        >
          {i.tauxService != null && <Jauge ratio={i.tauxService} libelle={formatPourcentage(i.tauxService)} />}
        </Tuile>
        <Tuile
          libelle={satellite ? t('tableau.indicateurs.recuCentrale') : t('tableau.indicateurs.flux')}
          valeur={montant(satellite ? i.valeurEnvois : i.valeurReceptions)}
          detail={satellite ? undefined : t('tableau.indicateurs.envoye', { valeur: montant(i.valeurEnvois) })}
        />
      </ul>
      {centralTout && (
        <div className="repartition">
          <h3>{t('tableau.indicateurs.repartition')}</h3>
          <BarreSegmentee
            titre={t('tableau.indicateurs.repartition')}
            segments={[
              { cle: 'centrale', libelle: t('tableau.indicateurs.centrale'), valeur: nombre(i.valeurCentrale), texte: formatMontant(i.valeurCentrale) },
              { cle: 'satellites', libelle: t('tableau.indicateurs.satellites'), valeur: nombre(i.valeurSatellites), texte: formatMontant(i.valeurSatellites) },
              { cle: 'transit', libelle: t('tableau.indicateurs.transit'), valeur: nombre(i.valeurTransit), texte: formatMontant(i.valeurTransit) },
            ]}
          />
          {nombre(i.valeurQuarantaine) > 0 && (
            <p className="sous-texte">{t('tableau.indicateurs.quarantaine', { valeur: formatMontant(i.valeurQuarantaine) })}</p>
          )}
        </div>
      )}
    </>
  )
}

export function BlocAlertes({ donnees, satellite }: ContexteBloc) {
  const { t } = useTranslation()
  const types = TYPES_ALERTE.filter((ty) => !(satellite && (ty === 'NOUVELLE_DEMANDE' || ty === 'STOCK_BLOQUE')))
  const total = types.reduce((s, ty) => s + (donnees.alertes[ty] ?? 0), 0)
  if (total === 0) return <EmptyState titre={t('tableau.alertes.aucune')} texte={t('tableau.alertes.aucuneTexte')} />
  return (
    <ul className="alertes-resume">
      {types.map((ty) => {
        const n = donnees.alertes[ty] ?? 0
        return (
          <li key={ty} className={n > 0 ? `alerte-carte alerte-carte-${TON_ALERTE[ty]}` : 'alerte-carte alerte-carte-vide'}>
            <Link to={`/alertes?type=${ty}`}>
              <span className="alerte-carte-nombre">{formatNombre(n)}</span>
              <span>{t(`alertes.types.${ty}`)}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

export function BlocValeurPharmacies({ donnees }: ContexteBloc) {
  const { t } = useTranslation()
  const lignes = donnees.valeurParPharmacie
  if (lignes.length === 0) return <EmptyState titre={t('tableau.vide')} />
  return (
    <BarresHorizontales
      titre={t('tableau.blocs.VALEUR_PHARMACIES')}
      barres={[...lignes]
        .sort((a, b) => nombre(b.disponible) - nombre(a.disponible))
        .map((p) => ({
          cle: p.emplacementId,
          libelle: p.type === 'CENTRAL' ? `${p.nom} (${t('tableau.centrale')})` : p.nom,
          valeur: nombre(p.disponible),
          texte: formatMontantCourt(nombre(p.disponible)),
          detail: [
            p.ruptures > 0 ? t('tableau.valeur.ruptures', { count: p.ruptures }) : null,
            p.faibles > 0 ? t('tableau.valeur.faibles', { count: p.faibles }) : null,
            nombre(p.perimee) > 0 ? t('tableau.valeur.perime', { valeur: formatMontantCourt(nombre(p.perimee)) }) : null,
            nombre(p.bloquee) > 0 ? t('tableau.valeur.bloque', { valeur: formatMontantCourt(nombre(p.bloquee)) }) : null,
          ]
            .filter(Boolean)
            .join(' · ') || t('tableau.valeur.lots', { count: p.lots }),
        }))}
    />
  )
}

export function BlocEvolution({ donnees, satellite, unePharmacie }: ContexteBloc) {
  const { t } = useTranslation()
  const points = donnees.evolution
  if (points.length === 0) return <EmptyState titre={t('tableau.vide')} />
  const sansReceptions = satellite || (unePharmacie && donnees.valeurParPharmacie.every((p) => p.type !== 'CENTRAL'))
  const series = [
    { cle: 'sorties', libelle: t('tableau.evolution.sorties'), valeurs: points.map((p) => nombre(p.sorties)) },
    ...(sansReceptions ? [] : [{ cle: 'receptions', libelle: t('tableau.evolution.receptions'), valeurs: points.map((p) => nombre(p.receptions)) }]),
    {
      cle: 'envois',
      libelle: sansReceptions ? t('tableau.evolution.recuCentrale') : t('tableau.evolution.envois'),
      valeurs: points.map((p) => nombre(p.envois)),
    },
  ]
  return (
    <>
      <p className="sous-texte">{t(`tableau.evolution.granularites.${donnees.granularite}`)}</p>
      <Courbes
        titre={t('tableau.blocs.EVOLUTION')}
        dates={points.map((p) => p.date)}
        series={series}
        formater={formatMontant}
        formaterCourt={formatMontantCourt}
      />
    </>
  )
}

export function BlocConsommation({ donnees }: ContexteBloc) {
  const { t } = useTranslation()
  const lignes = donnees.consommationParPharmacie
  if (lignes.every((c) => nombre(c.valeur) === 0)) return <EmptyState titre={t('tableau.consommation.vide')} />
  return (
    <BarresHorizontales
      titre={t('tableau.blocs.CONSOMMATION_PHARMACIES')}
      barres={[...lignes]
        .sort((a, b) => nombre(b.valeur) - nombre(a.valeur))
        .map((c) => ({
          cle: c.emplacementId,
          libelle: c.nom,
          valeur: nombre(c.valeur),
          texte: formatMontantCourt(nombre(c.valeur)),
          detail: t('tableau.consommation.detail', { count: c.sorties, quantite: formatNombre(c.quantite) }),
        }))}
    />
  )
}

export function BlocTopProduits({ donnees, satellite }: ContexteBloc) {
  const { t } = useTranslation()
  const lignes = donnees.topProduits
  if (lignes.length === 0) return <EmptyState titre={t('tableau.top.vide')} />
  return (
    <BarresHorizontales
      titre={t('tableau.blocs.TOP_PRODUITS')}
      barres={lignes.slice(0, 10).map((p) => ({
        cle: p.produitId,
        libelle: p.nom,
        lien: satellite ? undefined : `/stock/produits/${p.produitId}`,
        valeur: nombre(p.valeur),
        texte: formatMontantCourt(nombre(p.valeur)),
        detail: `${p.code} · ${formatNombre(p.quantite)} ${p.uniteBase}`,
      }))}
    />
  )
}

export function BlocRuptures({ donnees, unePharmacie }: ContexteBloc) {
  const { t } = useTranslation()
  return (
    <>
      <DataTable<RuptureDto>
        legende={t('tableau.blocs.RUPTURES')}
        lignes={donnees.ruptures}
        cleLigne={(r) => `${r.emplacementId}-${r.produitId}`}
        vide={<EmptyState titre={t('tableau.ruptures.vide')} />}
        colonnes={[
          {
            cle: 'produit',
            titre: t('tableau.produit'),
            rendu: (r) => (
              <div className="cellule-produit">
                <strong>{r.produitNom}</strong>
                <span className="code">{r.produitCode}</span>
              </div>
            ),
          },
          ...(unePharmacie ? [] : [{ cle: 'pharmacie', titre: t('tableau.pharmacie'), rendu: (r: RuptureDto) => r.emplacement }]),
          {
            cle: 'etat',
            titre: t('tableau.ruptures.disponible'),
            rendu: (r) => (
              <span>
                <Badge ton={r.disponible <= 0 ? 'danger' : 'alerte'}>
                  {r.disponible <= 0 ? t('tableau.ruptures.rupture') : t('tableau.ruptures.faible')}
                </Badge>{' '}
                {t('tableau.ruptures.surSeuil', { disponible: formatNombre(r.disponible), seuil: formatNombre(r.seuilMin) })}
              </span>
            ),
          },
          { cle: 'conso', titre: t('tableau.ruptures.conso'), alignement: 'end', rendu: (r) => formatNombre(r.consommation30j) },
          {
            cle: 'suggestion',
            titre: t('tableau.ruptures.suggestion'),
            alignement: 'end',
            rendu: (r) => <strong>{`${formatNombre(r.quantiteSuggeree)} ${r.uniteBase}`}</strong>,
          },
        ]}
      />
      {donnees.ruptures.length > 0 && (
        <p className="bloc-pied">
          <Link to="/alertes?type=RUPTURE">{t('tableau.voirAlertes')}</Link>
        </p>
      )}
    </>
  )
}

export function BlocPeremptions({ donnees, unePharmacie }: ContexteBloc) {
  const { t } = useTranslation()
  return (
    <DataTable<PeremptionDto>
      legende={t('tableau.blocs.PEREMPTIONS')}
      lignes={donnees.peremptions}
      cleLigne={(p) => `${p.emplacementId}-${p.lotId}`}
      vide={<EmptyState titre={t('tableau.peremptions.vide')} />}
      colonnes={[
        {
          cle: 'produit',
          titre: t('tableau.produit'),
          rendu: (p) => (
            <div className="cellule-produit">
              <strong>{p.produitNom}</strong>
              <span>
                {t('tableau.peremptions.lot')} <span className="code">{p.lotNumero}</span>
              </span>
            </div>
          ),
        },
        ...(unePharmacie ? [] : [{ cle: 'pharmacie', titre: t('tableau.pharmacie'), rendu: (p: PeremptionDto) => p.emplacement }]),
        {
          cle: 'date',
          titre: t('tableau.peremptions.date'),
          rendu: (p) => (
            <span>
              {formatDate(p.datePeremption)}{' '}
              <Badge ton={p.jours < 0 ? 'danger' : p.jours <= 30 ? 'alerte' : 'neutre'}>
                {p.jours < 0 ? t('tableau.peremptions.perime') : t('tableau.peremptions.jours', { count: p.jours })}
              </Badge>
            </span>
          ),
        },
        { cle: 'quantite', titre: t('tableau.quantite'), alignement: 'end', rendu: (p) => `${formatNombre(p.quantite)} ${p.uniteBase}` },
        { cle: 'valeur', titre: t('tableau.valeur.titre'), alignement: 'end', rendu: (p) => formatMontant(p.valeur) },
      ]}
    />
  )
}

export function BlocNonServis({ donnees }: ContexteBloc) {
  const { t } = useTranslation()
  return (
    <DataTable<NonServiDto>
      legende={t('tableau.blocs.NON_SERVIS')}
      lignes={donnees.nonServis}
      cleLigne={(n) => n.produitId}
      vide={<EmptyState titre={t('tableau.nonServis.vide')} />}
      colonnes={[
        {
          cle: 'produit',
          titre: t('tableau.produit'),
          rendu: (n) => (
            <div className="cellule-produit">
              <strong>{n.produitNom}</strong>
              <span>{t('tableau.nonServis.demandes', { count: n.demandes })}</span>
            </div>
          ),
        },
        { cle: 'demande', titre: t('tableau.nonServis.demande'), alignement: 'end', rendu: (n) => formatNombre(n.quantiteDemandee) },
        { cle: 'accorde', titre: t('tableau.nonServis.accorde'), alignement: 'end', rendu: (n) => formatNombre(n.quantiteAccordee) },
        {
          cle: 'manque',
          titre: t('tableau.nonServis.nonServi'),
          alignement: 'end',
          rendu: (n) => <strong>{`${formatNombre(n.quantiteNonServie)} ${n.uniteBase}`}</strong>,
        },
        {
          cle: 'motif',
          titre: t('tableau.nonServis.motif'),
          rendu: (n) => (n.motifPrincipal ? t(`tableau.nonServis.motifs.${n.motifPrincipal}`) : '—'),
        },
      ]}
    />
  )
}

export function BlocDemandes({ donnees, satellite }: ContexteBloc) {
  const { t } = useTranslation()
  const lignes = donnees.demandes
  return (
    <DataTable
      legende={t('tableau.blocs.DEMANDES')}
      lignes={lignes}
      cleLigne={(d) => d.id}
      vide={<EmptyState titre={t('tableau.demandes.vide')} />}
      colonnes={[
        {
          cle: 'numero',
          titre: t('demandes.numero'),
          rendu: (d) => (
            <Link to={satellite ? `/demandes/${d.id}` : `/demandes-pharmacies/${d.id}`} className="code">
              {d.numero}
            </Link>
          ),
        },
        ...(satellite ? [] : [{ cle: 'pharmacie', titre: t('tableau.pharmacie'), rendu: (d: (typeof lignes)[number]) => d.emplacement }]),
        {
          cle: 'statut',
          titre: t('demandes.statut'),
          rendu: (d) => (
            <span>
              <StatutDemande statut={d.statut as Statut} /> {d.urgent && <Badge ton="danger">{t('demandes.urgent')}</Badge>}
            </span>
          ),
        },
        { cle: 'date', titre: t('tableau.demandes.date'), rendu: (d) => formatDateHeure(d.date) },
        { cle: 'lignes', titre: t('demandes.lignes'), alignement: 'end', rendu: (d) => formatNombre(d.lignes) },
      ]}
    />
  )
}
