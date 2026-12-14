import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useAuth } from '../../auth/AuthContext'
import Badge from '../../components/Badge'
import Button from '../../components/Button'
import ConfirmDialog from '../../components/ConfirmDialog'
import Field from '../../components/Field'
import { useDebounce } from '../../components/formulaire'
import Modal from '../../components/Modal'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { formatDate, formatDateHeure, formatMontant, formatNombre } from '../../format'
import { CLES_DEMANDES } from '../demandes/api'
import { decoder } from '../receptions/api'
import {
  ajouterComptage,
  annulerInventaire,
  CLES_INVENTAIRES,
  compterLigne,
  nonComptesAZero,
  rechercherLots,
  renvoyerInventaire,
  soumettreInventaire,
  TON_STATUT,
  useInventaire,
  validerInventaire,
  type InventaireDto,
  type LigneInventaireDto,
  type LotTrouveDto,
} from './api'
import { aUnEcart, filtrerLignes, lireQuantite, lotLu, quantiteParLecture, type FiltreLignes, type ModeLecture } from './comptage'
import { Avancement } from './InventairesPage'
import '../sorties/sorties.css'
import './inventaires.css'

type Message = { ok: string } | { erreur: string } | null
const FILTRES: FiltreLignes[] = ['TOUS', 'A_COMPTER', 'ECARTS', 'SANS_RAISON']
/** Raisons d'écart les plus courantes, proposées dans la liste du champ (le texte reste libre). */
const RAISONS = ['casse', 'perime', 'erreurSortie', 'erreurReception', 'vol', 'rangement']

/**
 * Un inventaire : comptage au scanner ou à la main, raisons des écarts, puis soumission et validation. À la
 * validation seulement, chaque écart régularise le stock par un mouvement d'inventaire.
 */
export default function InventaireDetailPage() {
  const { t } = useTranslation()
  const message = useErrorMessage()
  const id = Number(useParams().id)
  const { aRole } = useAuth()
  const inventaire = useInventaire(id)

  if (inventaire.isPending) return <p role="status">{t('commun.chargement')}</p>
  if (inventaire.isError) return <p className="message-erreur">{message(inventaire.error)}</p>
  const inv = inventaire.data
  const satellite = aRole('SATELLITE')
  const valideur = aRole('ADMIN', 'PHARMACIEN')
  const compteur = satellite || (aRole('ADMIN', 'PHARMACIEN', 'PREPARATEUR') && inv.emplacementType === 'CENTRAL')
  return <Detail inv={inv} compteur={compteur} valideur={valideur} />
}

function Detail({ inv, compteur, valideur }: { inv: InventaireDto; compteur: boolean; valideur: boolean }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const [filtre, setFiltre] = useState<FiltreLignes>('TOUS')
  const [recherche, setRecherche] = useState('')
  const [confirmation, setConfirmation] = useState<'zero' | 'soumettre' | 'valider' | null>(null)
  const [motif, setMotif] = useState<'renvoi' | 'annulation' | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const enCours = inv.statut === 'EN_COURS'
  const soumis = inv.statut === 'SOUMIS'
  const ouvert = enCours || soumis
  const peutCompter = enCours && compteur
  const peutMotiver = (enCours && compteur) || (soumis && valideur)
  const peutValider = ouvert && valideur
  const peutAnnuler = (enCours && compteur) || (ouvert && valideur)
  const termine = inv.statut === 'VALIDE'
  const r = inv.resume
  const aCompter = r.lignes - r.comptees
  const sansRaison = inv.lignes.filter((l) => aUnEcart(l) && !l.motifEcart).length
  const lignes = filtrerLignes(inv.lignes, filtre, recherche)

  const rafraichir = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: CLES_INVENTAIRES.tout }),
      client.invalidateQueries({ queryKey: CLES_DEMANDES.compteurs }),
    ])

  const executer = async (operation: () => Promise<InventaireDto>, succes: string) => {
    setEnvoi(true)
    setErreur(null)
    try {
      const maj = await operation()
      client.setQueryData(CLES_INVENTAIRES.detail(inv.id), maj)
      await rafraichir()
      toast.succes(succes)
      setConfirmation(null)
      setMotif(null)
    } catch (e) {
      setErreur(message(e))
      setConfirmation(null)
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/inventaires">{t('inventaires.titre')}</Link>
          </p>
          <h1 className="demande-titre">
            <span className="code">{inv.numero}</span>
            <Badge ton={TON_STATUT[inv.statut]}>{t(`inventaires.statuts.${inv.statut}`)}</Badge>
            {inv.aveugle && <Badge ton="info">{t('inventaires.aveugle')}</Badge>}
          </h1>
          <p>
            {inv.emplacement} · {inv.categorie ?? t('inventaires.toutLeStock')}
          </p>
        </div>
        <div className="page-actions">
          <Button onClick={() => window.print()}>{t('inventaires.detail.imprimer')}</Button>
          {peutAnnuler && (
            <Button variant="ghost" onClick={() => setMotif('annulation')}>
              {t('inventaires.detail.annuler')}
            </Button>
          )}
        </div>
      </div>

      {enCours && inv.motifRenvoi && (
        <p className="bandeau bandeau-alerte" role="status">
          <strong>{t('inventaires.detail.renvoye')}</strong> {inv.motifRenvoi}
        </p>
      )}
      {inv.statut === 'ANNULE' && (
        <p className="bandeau" role="status">
          <strong>{t('inventaires.detail.annule', { nom: inv.annulePar, date: formatDateHeure(inv.annuleLe ?? '') })}</strong>{' '}
          {inv.motifAnnulation}
        </p>
      )}

      <section className="panneau">
        <div className="cartes-inventaire">
          <div className="carte-inventaire">
            <span className="carte-inventaire-titre">{t('inventaires.avancement')}</span>
            <Avancement comptees={r.comptees} lignes={r.lignes} />
          </div>
          {r.ecarts == null ? (
            <div className="carte-inventaire">
              <span className="carte-inventaire-titre">{t('inventaires.ecarts')}</span>
              <span className="muet">{t('inventaires.detail.masqueAide')}</span>
            </div>
          ) : (
            <>
              <div className="carte-inventaire">
                <span className="carte-inventaire-titre">{t('inventaires.detail.manquants')}</span>
                <strong className="carte-inventaire-valeur ecart-negatif">{r.manquants}</strong>
                <span className="muet">{formatMontant(-(r.valeurManquants ?? 0))}</span>
              </div>
              <div className="carte-inventaire">
                <span className="carte-inventaire-titre">{t('inventaires.detail.excedents')}</span>
                <strong className="carte-inventaire-valeur ecart-positif">{r.excedents}</strong>
                <span className="muet">{formatMontant(r.valeurExcedents ?? 0)}</span>
              </div>
            </>
          )}
        </div>
        <dl className="fiche">
          <div>
            <dt>{t('inventaires.ouvertLe')}</dt>
            <dd>
              {formatDateHeure(inv.creeLe)}, {inv.creePar}
            </dd>
          </div>
          {inv.soumisLe && (
            <div>
              <dt>{t('inventaires.detail.soumisLe')}</dt>
              <dd>
                {formatDateHeure(inv.soumisLe)}, {inv.soumisPar}
              </dd>
            </div>
          )}
          {inv.valideLe && (
            <div>
              <dt>{t('inventaires.detail.valideLe')}</dt>
              <dd>
                {formatDateHeure(inv.valideLe)}, {inv.validePar}
              </dd>
            </div>
          )}
          {inv.note && (
            <div className="fiche-large">
              <dt>{t('inventaires.note')}</dt>
              <dd>{inv.note}</dd>
            </div>
          )}
        </dl>
        {soumis && !valideur && <p className="sous-texte">{t('inventaires.detail.attenteValidation')}</p>}
        {enCours && !compteur && <p className="sous-texte">{t('inventaires.detail.comptageAilleurs')}</p>}
        {termine && <p className="sous-texte">{t('inventaires.detail.regularise')}</p>}
      </section>

      {peutCompter && <Lecteur inv={inv} />}

      <section className="panneau" aria-labelledby="inventaire-lignes">
        <div className="demande-produits-entete">
          <h2 id="inventaire-lignes">{t('inventaires.detail.lignes')}</h2>
          <span className="muet">{t('inventaires.detail.lots', { count: r.lignes })}</span>
        </div>
        <div className="barre-filtres">
          <div className="segments" role="group" aria-label={t('inventaires.detail.filtrer')}>
            {FILTRES.filter((f) => r.ecarts != null || (f !== 'ECARTS' && f !== 'SANS_RAISON')).map((f) => (
              <button key={f} type="button" className={filtre === f ? 'segment actif' : 'segment'} aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
                {t(`inventaires.filtres.${f}`)}
                {f === 'A_COMPTER' && aCompter > 0 && ` (${aCompter})`}
                {f === 'ECARTS' && r.ecarts ? ` (${r.ecarts})` : ''}
                {f === 'SANS_RAISON' && sansRaison > 0 && ` (${sansRaison})`}
              </button>
            ))}
          </div>
          <Field label={t('inventaires.detail.rechercher')} className="filtre-recherche">
            <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder={t('inventaires.detail.recherchePlaceholder')} />
          </Field>
        </div>
        {lignes.length === 0 ? (
          <p className="table-vide muet">{inv.lignes.length === 0 ? t('inventaires.detail.aucunLot') : t('inventaires.detail.aucuneLigne')}</p>
        ) : (
          <div className="table-conteneur">
            <table className="table table-inventaire">
              <caption className="visually-hidden">{t('inventaires.detail.lignes')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('inventaires.produit')}</th>
                  <th scope="col">{t('inventaires.lot')}</th>
                  {!inv.quantitesMasquees && (
                    <th scope="col" className="fin">
                      {t('inventaires.attendu')}
                    </th>
                  )}
                  <th scope="col" className="fin">
                    {t('inventaires.compte')}
                  </th>
                  {!inv.quantitesMasquees && (
                    <th scope="col" className="fin">
                      {t('inventaires.ecart')}
                    </th>
                  )}
                  <th scope="col">{t('inventaires.raison')}</th>
                  {termine && (
                    <th scope="col" className="fin">
                      {t('inventaires.avantApres')}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => (
                  <LigneComptage key={l.id} inv={inv} ligne={l} peutCompter={peutCompter} peutMotiver={peutMotiver} termine={termine} />
                ))}
              </tbody>
            </table>
            <datalist id="raisons-ecart">
              {RAISONS.map((m) => (
                <option key={m} value={t(`inventaires.raisons.${m}`)} />
              ))}
            </datalist>
          </div>
        )}
      </section>

      {erreur && (
        <p className="message-erreur" role="alert">
          {erreur}
        </p>
      )}

      {(peutCompter || peutValider) && (
        <section className="panneau actions-inventaire">
          {peutCompter && aCompter > 0 && (
            <Button onClick={() => setConfirmation('zero')}>{t('inventaires.detail.zero', { count: aCompter })}</Button>
          )}
          {soumis && peutValider && (
            <Button onClick={() => setMotif('renvoi')}>{t('inventaires.detail.renvoyer')}</Button>
          )}
          {peutCompter && !valideur && (
            <Button variant="primary" onClick={() => setConfirmation('soumettre')}>
              {t('inventaires.detail.soumettre')}
            </Button>
          )}
          {peutValider && (
            <Button variant="primary" onClick={() => setConfirmation('valider')}>
              {t('inventaires.detail.valider')}
            </Button>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmation === 'zero'}
        titre={t('inventaires.detail.zeroTitre')}
        message={t('inventaires.detail.zeroMessage', { count: aCompter })}
        libelleConfirmer={t('inventaires.detail.zeroConfirmer')}
        enCours={envoi}
        onConfirmer={() => executer(() => nonComptesAZero(inv.id), t('inventaires.detail.zeroFait', { count: aCompter }))}
        onAnnuler={() => setConfirmation(null)}
      />
      <ConfirmDialog
        open={confirmation === 'soumettre'}
        titre={t('inventaires.detail.soumettreTitre', { numero: inv.numero })}
        message={t('inventaires.detail.soumettreMessage')}
        libelleConfirmer={t('inventaires.detail.soumettre')}
        enCours={envoi}
        onConfirmer={() => executer(() => soumettreInventaire(inv.id), t('inventaires.detail.soumis', { numero: inv.numero }))}
        onAnnuler={() => setConfirmation(null)}
      />
      <ConfirmDialog
        open={confirmation === 'valider'}
        titre={t('inventaires.detail.validerTitre', { numero: inv.numero })}
        message={
          <ul className="liste-simple">
            <li>{t('inventaires.detail.validerLots', { count: r.lignes })}</li>
            {r.ecarts != null && <li>{t('inventaires.detail.validerEcarts', { count: r.ecarts })}</li>}
            {r.manquants ? <li>{t('inventaires.detail.validerManquants', { count: r.manquants, valeur: formatMontant(r.valeurManquants ?? 0) })}</li> : null}
            {r.excedents ? <li>{t('inventaires.detail.validerExcedents', { count: r.excedents, valeur: formatMontant(r.valeurExcedents ?? 0) })}</li> : null}
            <li>{t('inventaires.detail.validerIrreversible')}</li>
          </ul>
        }
        libelleConfirmer={t('inventaires.detail.validerConfirmer')}
        enCours={envoi}
        onConfirmer={() => executer(() => validerInventaire(inv.id), t('inventaires.detail.valide', { numero: inv.numero }))}
        onAnnuler={() => setConfirmation(null)}
      />
      {motif && (
        <MotifModal
          type={motif}
          envoi={envoi}
          erreur={erreur}
          onClose={() => setMotif(null)}
          onValider={(texte) =>
            executer(
              () => (motif === 'renvoi' ? renvoyerInventaire(inv.id, texte) : annulerInventaire(inv.id, texte)),
              t(motif === 'renvoi' ? 'inventaires.detail.renvoyeFait' : 'inventaires.detail.annuleFait', { numero: inv.numero }),
            )
          }
        />
      )}
    </>
  )
}

/** Scanner et recherche : chaque lecture ajoute une unité, ou une boîte, au comptage du lot. */
function Lecteur({ inv }: { inv: InventaireDto }) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const message = useErrorMessage()
  const [mode, setMode] = useState<ModeLecture>('UNITE')
  const [retour, setRetour] = useState<Message>(null)

  const compter = async (lotId: number, quantite: number) => {
    const ligne = await ajouterComptage(inv.id, lotId, quantite)
    await client.invalidateQueries({ queryKey: CLES_INVENTAIRES.tout })
    return ligne
  }

  const lire = async (valeur: string) => {
    try {
      const r = lotLu(inv.lignes, await decoder(valeur))
      if (!r.ok) {
        setRetour({ erreur: t(`inventaires.lecture.${r.erreur}`, { nom: r.nom ?? '', lot: r.lot ?? '' }) })
        return
      }
      const quantite = quantiteParLecture(mode, r.unitesParBoite)
      const ligne = await compter(r.lotId, quantite)
      setRetour({
        ok: t('inventaires.lecture.compte', {
          quantite: formatNombre(quantite),
          nom: ligne.produitNom,
          lot: ligne.lotNumero,
          total: formatNombre(ligne.quantiteComptee ?? 0),
        }),
      })
    } catch (e) {
      setRetour({ erreur: message(e) })
    }
  }

  return (
    <section className="panneau" aria-labelledby="inventaire-lecture">
      <h2 id="inventaire-lecture" className="panneau-titre">
        {t('inventaires.lecture.titre')}
      </h2>
      <div className="sortie-ajout">
        <div>
          <div className="segments" role="radiogroup" aria-label={t('inventaires.lecture.mode')}>
            {(['UNITE', 'BOITE'] as ModeLecture[]).map((m) => (
              <label key={m} className={mode === m ? 'segment actif' : 'segment'}>
                <input type="radio" name="mode-lecture" value={m} checked={mode === m} onChange={() => setMode(m)} />
                {t(`inventaires.lecture.modes.${m}`)}
              </label>
            ))}
          </div>
          <ScanInput onScan={lire} />
          <p className="sous-texte">{t('inventaires.lecture.aide')}</p>
          {retour && (
            <p className={'ok' in retour ? 'scan-retour succes' : 'scan-retour erreur'} role={'ok' in retour ? 'status' : 'alert'}>
              {'ok' in retour ? retour.ok : retour.erreur}
            </p>
          )}
        </div>
        <AjoutLot
          inv={inv}
          onAjout={async (lot, quantite) => {
            try {
              const ligne = await compter(lot.lotId, quantite)
              setRetour({
                ok: t('inventaires.lecture.compte', {
                  quantite: formatNombre(quantite),
                  nom: ligne.produitNom,
                  lot: ligne.lotNumero,
                  total: formatNombre(ligne.quantiteComptee ?? 0),
                }),
              })
            } catch (e) {
              setRetour({ erreur: message(e) })
            }
          }}
        />
      </div>
    </section>
  )
}

/** Recherche d'un lot à compter, y compris un lot trouvé en rayon qui n'était pas dans le stock enregistré. */
function AjoutLot({ inv, onAjout }: { inv: InventaireDto; onAjout: (l: LotTrouveDto, quantite: number) => Promise<void> }) {
  const { t } = useTranslation()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim(), 250)
  const trouves = useQuery({
    queryKey: [...CLES_INVENTAIRES.detail(inv.id), 'lots', q],
    queryFn: () => rechercherLots(inv.id, q),
    enabled: q.length >= 2,
  })
  const [quantites, setQuantites] = useState<Record<number, string>>({})

  const affiches = trouves.data ?? []

  return (
    <div className="choix-demande">
      <Field label={t('inventaires.lecture.chercher')}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setRecherche('')}
          placeholder={t('inventaires.lecture.recherchePlaceholder')}
          autoComplete="off"
        />
      </Field>
      {q.length >= 2 && recherche.trim() !== '' && (
        <div className="choix-demande-resultats">
          {affiches.length === 0 ? (
            <p className="muet">{t('inventaires.lecture.aucunLot')}</p>
          ) : (
            <ul className="choix-demande-liste">
              {affiches.map((l) => {
                const texte = quantites[l.lotId] ?? '1'
                const lu = lireQuantite(texte)
                const quantite = lu.valide && lu.valeur && lu.valeur > 0 ? lu.valeur : null
                return (
                  <li key={l.lotId}>
                    <div className="cellule-produit">
                      <strong>{l.produitNom}</strong>
                      <span>
                        <span className="code">{l.lotNumero}</span> · {formatDate(l.datePeremption)}
                        {l.dansInventaire && <> · {t('inventaires.lecture.dejaListe')}</>}
                      </span>
                    </div>
                    <input
                      className="champ-quantite"
                      inputMode="numeric"
                      value={texte}
                      onChange={(e) => setQuantites((x) => ({ ...x, [l.lotId]: e.target.value }))}
                      aria-label={t('inventaires.lecture.quantiteA', { nom: l.produitNom, lot: l.lotNumero })}
                    />
                    <Button
                      taille="petite"
                      disabled={quantite == null}
                      onClick={async () => {
                        if (quantite == null) return
                        await onAjout(l, quantite)
                        setRecherche('')
                      }}
                    >
                      {t('inventaires.lecture.ajouter')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Une ligne : la quantité comptée et la raison de l'écart s'enregistrent en quittant le champ. */
function LigneComptage({
  inv,
  ligne: l,
  peutCompter,
  peutMotiver,
  termine,
}: {
  inv: InventaireDto
  ligne: LigneInventaireDto
  peutCompter: boolean
  peutMotiver: boolean
  termine: boolean
}) {
  const { t } = useTranslation()
  const client = useQueryClient()
  const message = useErrorMessage()
  const [quantite, setQuantite] = useState<string | null>(null)
  const [motif, setMotif] = useState<string | null>(null)
  const [etat, setEtat] = useState<'enregistrement' | 'enregistre' | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const texteQuantite = quantite ?? (l.quantiteComptee == null ? '' : String(l.quantiteComptee))
  const texteMotif = motif ?? l.motifEcart ?? ''
  const lu = lireQuantite(texteQuantite)
  const libelle = `${l.produitNom} ${l.lotNumero}`
  const raisonRequise = aUnEcart(l) && !l.motifEcart

  const enregistrer = async () => {
    if (quantite === null && motif === null) return
    if (!lu.valide) {
      setErreur(t('inventaires.detail.quantiteInvalide'))
      return
    }
    const nouvelle = lu.valeur
    const nouveauMotif = texteMotif.trim() || null
    if (nouvelle === l.quantiteComptee && nouveauMotif === (l.motifEcart ?? null)) {
      setQuantite(null)
      setMotif(null)
      return
    }
    setEtat('enregistrement')
    setErreur(null)
    try {
      const maj = await compterLigne(inv.id, l.id, { quantiteComptee: nouvelle, motifEcart: nouveauMotif })
      client.setQueryData<InventaireDto>(CLES_INVENTAIRES.detail(inv.id), (x) =>
        x ? { ...x, lignes: x.lignes.map((y) => (y.id === maj.id ? maj : y)) } : x,
      )
      await client.invalidateQueries({ queryKey: CLES_INVENTAIRES.tout })
      setQuantite(null)
      setMotif(null)
      setEtat('enregistre')
    } catch (e) {
      setErreur(message(e))
      setEtat(null)
    }
  }

  const surEntree = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.currentTarget.blur()
    }
  }

  return (
    <tr className={l.quantiteComptee == null ? 'ligne-a-compter' : undefined}>
      <td>
        <div className="cellule-produit">
          <strong>{l.produitNom}</strong>
          <span>
            <span className="code">{l.produitCode}</span>
            {l.formeDosage ? `, ${l.formeDosage}` : ''}
          </span>
        </div>
      </td>
      <td>
        <div className="cellule-produit">
          <span className="code">{l.lotNumero}</span>
          <span>
            {formatDate(l.datePeremption)} {l.perime && <Badge ton="danger">{t('inventaires.perime')}</Badge>}
            {l.bloque && <Badge ton="danger">{t('inventaires.bloque')}</Badge>}
          </span>
        </div>
      </td>
      {!inv.quantitesMasquees && (
        <td className="fin code">
          {formatNombre(l.quantiteTheorique ?? 0)}
          {inv.statut === 'EN_COURS' && l.stockActuel != null && l.stockActuel !== l.quantiteTheorique && (
            <span className="sous-texte alerte">{t('inventaires.detail.stockBouge', { quantite: formatNombre(l.stockActuel) })}</span>
          )}
        </td>
      )}
      <td className="fin">
        {peutCompter ? (
          <>
            <input
              className="champ-quantite"
              inputMode="numeric"
              value={texteQuantite}
              onChange={(e) => {
                setQuantite(e.target.value)
                setEtat(null)
              }}
              onBlur={enregistrer}
              onKeyDown={surEntree}
              placeholder="—"
              aria-label={t('inventaires.detail.quantiteComptee', { produit: libelle })}
              aria-invalid={!lu.valide || undefined}
            />
            <span className="sous-texte">{l.uniteBase}</span>
          </>
        ) : l.quantiteComptee == null ? (
          <span className="muet">{t('inventaires.detail.nonCompte')}</span>
        ) : (
          <span className="code">{formatNombre(l.quantiteComptee)}</span>
        )}
      </td>
      {!inv.quantitesMasquees && (
        <td className="fin">
          {l.ecart == null ? (
            <span className="muet">—</span>
          ) : l.ecart === 0 ? (
            <span className="muet">0</span>
          ) : (
            <div className="cellule-produit fin">
              <strong className={l.ecart < 0 ? 'ecart-negatif' : 'ecart-positif'}>
                {l.ecart > 0 ? '+' : ''}
                {formatNombre(l.ecart)}
              </strong>
              {l.valeurEcart != null && <span>{formatMontant(l.valeurEcart)}</span>}
            </div>
          )}
        </td>
      )}
      <td>
        {peutMotiver ? (
          <input
            value={texteMotif}
            maxLength={300}
            onChange={(e) => {
              setMotif(e.target.value)
              setEtat(null)
            }}
            onBlur={enregistrer}
            onKeyDown={surEntree}
            list="raisons-ecart"
            placeholder={aUnEcart(l) ? t('inventaires.detail.raisonPlaceholder') : ''}
            aria-label={t('inventaires.detail.raisonDe', { produit: libelle })}
            aria-invalid={raisonRequise || undefined}
          />
        ) : (
          <span>{l.motifEcart ?? ''}</span>
        )}
        {raisonRequise && peutMotiver && <span className="sous-texte alerte">{t('inventaires.detail.raisonRequise')}</span>}
        {etat === 'enregistrement' && <span className="sous-texte">{t('inventaires.detail.enregistrement')}</span>}
        {etat === 'enregistre' && (
          <span className="sous-texte succes" role="status">
            {t('commun.enregistre')}
          </span>
        )}
        {erreur && (
          <span className="sous-texte erreur" role="alert">
            {erreur}
          </span>
        )}
      </td>
      {termine && (
        <td className="fin code nowrap">
          {l.quantiteAvant != null ? `${formatNombre(l.quantiteAvant)} → ${formatNombre(l.quantiteApres ?? 0)}` : '—'}
        </td>
      )}
    </tr>
  )
}

function MotifModal({
  type,
  envoi,
  erreur,
  onClose,
  onValider,
}: {
  type: 'renvoi' | 'annulation'
  envoi: boolean
  erreur: string | null
  onClose: () => void
  onValider: (motif: string) => void
}) {
  const { t } = useTranslation()
  const [motif, setMotif] = useState('')
  const [tente, setTente] = useState(false)
  return (
    <Modal
      open
      titre={t(`inventaires.${type}.titre`)}
      onClose={onClose}
      pied={
        <>
          <Button onClick={onClose}>{t('commun.annuler')}</Button>
          <Button
            variant={type === 'annulation' ? 'danger' : 'primary'}
            disabled={envoi}
            onClick={() => {
              setTente(true)
              if (motif.trim()) onValider(motif.trim())
            }}
          >
            {t(`inventaires.${type}.bouton`)}
          </Button>
        </>
      }
    >
      <p className="sous-texte">{t(`inventaires.${type}.aide`)}</p>
      <Field label={t('inventaires.raison')} requis error={tente && !motif.trim() ? t('inventaires.raisonRequise') : null}>
        <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} />
      </Field>
      {erreur && (
        <p className="message-erreur" role="alert">
          {erreur}
        </p>
      )}
    </Modal>
  )
}
