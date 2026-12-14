import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import Field from '../../components/Field'
import { texteOuNull, useDebounce } from '../../components/formulaire'
import ScanInput from '../../components/ScanInput'
import { useToast } from '../../components/Toast'
import { useErrorMessage } from '../../components/useErrorMessage'
import { aujourdhuiIso, formatDate } from '../../format'
import { quantiteLisible, uniteAuPluriel } from '../achats/quantites'
import { CLES_MA_PHARMACIE, useMonStock, type LotEmplacementDto } from '../ma-pharmacie/api'
import { decoder } from '../receptions/api'
import {
  CLES_SORTIES,
  creerSortie,
  TYPES_DEMANDEUR,
  usePersonnel,
  useServicesSortie,
  type CategoriePersonnel,
  type DemandeurType,
} from './api'
import {
  aRemettre,
  demandeeValide,
  disponible,
  erreurRemise,
  inutilisable,
  nouvelleLigne,
  repartir,
  scanner,
  type LigneSortieSaisie,
} from './repartition'
import '../demandes/demandes.css'
import './sorties.css'

type Retour = { ok: string } | { erreur: string } | null

/** Saisie d'une sortie par la pharmacie satellite : à qui, pour quel patient, quels produits (scan ou recherche). */
export default function SortieEditeur() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const toast = useToast()
  const message = useErrorMessage()
  const navigate = useNavigate()
  const stock = useMonStock()
  const services = useServicesSortie()
  const aujourdhui = aujourdhuiIso()

  const [type, setType] = useState<DemandeurType>('MEDECIN')
  const [personnelId, setPersonnelId] = useState<number | null>(null)
  const [patient, setPatient] = useState('')
  const [dossier, setDossier] = useState('')
  const [serviceId, setServiceId] = useState<number | null>(null)
  const [motif, setMotif] = useState('')
  const [note, setNote] = useState('')
  const [lignes, setLignes] = useState<LigneSortieSaisie[]>([])
  const [retour, setRetour] = useState<Retour>(null)
  const [tente, setTente] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)
  const courant = useRef(lignes)
  useEffect(() => {
    courant.current = lignes
  }, [lignes])

  const personnel = usePersonnel(type === 'PATIENT' ? { actifsSeulement: true } : { categorie: type as CategoriePersonnel, actifsSeulement: true })
  const lots = stock.data ?? []

  const patientRequis = type === 'PATIENT' && patient.trim() === ''
  const motifRequis = patient.trim() === '' && motif.trim() === ''
  const personneRequise = type !== 'PATIENT' && personnelId === null
  const detail = lignes.map((l) => {
    const dispo = disponible(lots, l.produitId, aujourdhui)
    return { ligne: l, dispo, remise: aRemettre(l, dispo), erreur: erreurRemise(l, dispo), valide: demandeeValide(l) }
  })
  const unites = detail.reduce((s, d) => s + (d.erreur ? 0 : d.remise), 0)
  const lignesOk = detail.every((d) => d.valide && d.erreur === null)
  const bloque = envoi || !lignesOk || unites === 0 || patientRequis || motifRequis || personneRequise

  function changerType(nouveau: DemandeurType) {
    setType(nouveau)
    setPersonnelId(null)
  }

  async function lire(valeur: string) {
    setRetour(null)
    try {
      const d = await decoder(valeur)
      const r = scanner(courant.current, lots, d, aujourdhui)
      if (!r.ok) {
        setRetour({ erreur: t(`sorties.editeur.scan.${r.erreur}`, { nom: r.nom ?? '', lot: r.numeroLot ?? '' }) })
        return
      }
      courant.current = r.lignes
      setLignes(r.lignes)
      setRetour({
        ok: r.numeroLot
          ? t('sorties.editeur.ajouteLot', { produit: r.nom, lot: r.numeroLot })
          : t('sorties.editeur.ajoute', { produit: r.nom }),
      })
    } catch (e) {
      setRetour({ erreur: message(e) })
    }
  }

  function ajouter(lot: LotEmplacementDto) {
    if (!lignes.some((l) => l.produitId === lot.produitId)) setLignes([...lignes, { ...nouvelleLigne(lot), demandee: 1 }])
  }

  const modifier = (produitId: number, maj: Partial<LigneSortieSaisie>) =>
    setLignes(lignes.map((l) => (l.produitId === produitId ? { ...l, ...maj } : l)))

  async function valider() {
    setTente(true)
    if (bloque) return
    setEnvoi(true)
    setErreur(null)
    try {
      const creee = await creerSortie({
        demandeurType: type,
        personnelId: type === 'PATIENT' ? null : personnelId,
        patientNom: texteOuNull(patient),
        numeroDossier: texteOuNull(dossier),
        serviceId,
        motif: texteOuNull(motif),
        note: texteOuNull(note),
        lignes: lignes.map((l) => ({
          produitId: l.produitId,
          quantiteDemandee: l.demandee,
          lots: repartir(l, lots, aujourdhui).map((x) => ({ lotId: x.lotId, quantite: x.quantite })),
        })),
      })
      client.setQueryData(CLES_SORTIES.detail(creee.id), creee)
      await Promise.all([
        client.invalidateQueries({ queryKey: CLES_SORTIES.tout }),
        client.invalidateQueries({ queryKey: CLES_MA_PHARMACIE.tout }),
      ])
      toast.succes(t('sorties.editeur.creee', { numero: creee.numero }))
      navigate(`/sorties/${creee.id}`)
    } catch (e) {
      setErreur(e)
      setEnvoi(false)
      await client.invalidateQueries({ queryKey: CLES_MA_PHARMACIE.stock })
    }
  }

  return (
    <>
      <div className="page-entete">
        <div>
          <p className="fil">
            <Link to="/sorties">{t('sorties.titre')}</Link>
          </p>
          <h1>{t('sorties.editeur.titre')}</h1>
        </div>
      </div>

      <section className="panneau" aria-labelledby="sortie-demandeur">
        <h2 id="sortie-demandeur" className="panneau-titre">
          {t('sorties.editeur.demandeur')}
        </h2>
        <div className="segments" role="radiogroup" aria-label={t('sorties.editeur.categorie')}>
          {TYPES_DEMANDEUR.map((x) => (
            <label key={x} className={x === type ? 'segment actif' : 'segment'}>
              <input type="radio" name="type-demandeur" value={x} checked={x === type} onChange={() => changerType(x)} />
              {t(`sorties.type.${x}`)}
            </label>
          ))}
        </div>
        <div className="sortie-champs">
          {type !== 'PATIENT' && (
            <Field
              label={t('sorties.editeur.personne')}
              requis
              error={tente && personneRequise ? t('erreurs.PERSONNEL_REQUIS') : null}
              hint={personnel.data?.length === 0 ? t('sorties.editeur.aucunePersonne') : undefined}
            >
              <select value={personnelId ?? ''} onChange={(e) => setPersonnelId(e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t('sorties.editeur.personneChoisir')}</option>
                {personnel.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nomComplet}
                    {p.serviceNom ? ` — ${p.serviceNom}` : ''}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field
            label={t('sorties.editeur.patientNom')}
            requis={type === 'PATIENT'}
            hint={type === 'PATIENT' ? undefined : t('sorties.editeur.patientAide')}
            error={tente && patientRequis ? t('sorties.editeur.patientRequis') : null}
          >
            <input value={patient} onChange={(e) => setPatient(e.target.value)} maxLength={170} autoComplete="off" />
          </Field>
          <Field label={t('sorties.editeur.dossier')}>
            <input value={dossier} onChange={(e) => setDossier(e.target.value)} maxLength={40} autoComplete="off" />
          </Field>
          <Field label={t('sorties.editeur.service')}>
            <select value={serviceId ?? ''} onChange={(e) => setServiceId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{t('sorties.editeur.serviceDefaut')}</option>
              {services.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nom}
                  </option>
                ))}
            </select>
          </Field>
          <Field
            label={t('sorties.editeur.motif')}
            hint={t('sorties.editeur.motifAide')}
            requis={patient.trim() === ''}
            error={tente && motifRequis ? t('sorties.editeur.motifRequis') : null}
          >
            <input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={300} />
          </Field>
          <Field label={t('sorties.editeur.note')} className="sortie-note">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </Field>
        </div>
      </section>

      <section className="panneau" aria-labelledby="sortie-produits">
        <div className="demande-produits-entete">
          <h2 id="sortie-produits">{t('sorties.editeur.produits')}</h2>
          {lignes.length > 0 && (
            <span className="muet">{t('sorties.editeur.resume', { count: lignes.length, unites })}</span>
          )}
        </div>
        <div className="sortie-ajout">
          <div>
            <ScanInput onScan={lire} disabled={!stock.data} />
            <p className="sous-texte">{t('sorties.editeur.scanAide')}</p>
            {retour && (
              <p className={'ok' in retour ? 'scan-retour succes' : 'scan-retour erreur'} role={'ok' in retour ? 'status' : 'alert'}>
                {'ok' in retour ? retour.ok : retour.erreur}
              </p>
            )}
          </div>
          <ChoixProduitStock lots={lots} aujourdhui={aujourdhui} onChoisir={ajouter} />
        </div>
        {stock.isError && <p className="message-erreur">{message(stock.error)}</p>}

        {lignes.length === 0 ? (
          <div className="table-vide">
            <EmptyState titre={t('sorties.editeur.vide')} texte={t('sorties.editeur.videTexte')} />
          </div>
        ) : (
          <div className="table-conteneur">
            <table className="table table-demande table-sortie">
              <caption className="visually-hidden">{t('sorties.editeur.produits')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('sorties.editeur.produit')}</th>
                  <th scope="col">{t('sorties.editeur.demandee')}</th>
                  <th scope="col">{t('sorties.editeur.remise')}</th>
                  <th scope="col">{t('sorties.editeur.lots')}</th>
                  <th scope="col">{t('sorties.editeur.disponible')}</th>
                  <th scope="col">
                    <span className="visually-hidden">{t('commun.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {detail.map(({ ligne: l, dispo, remise, erreur: err, valide }) => {
                  const repartis = valide && !err ? repartir(l, lots, aujourdhui) : []
                  const hors = inutilisable(lots, l.produitId, aujourdhui)
                  const manque = valide ? l.demandee - remise : 0
                  return (
                    <tr key={l.produitId}>
                      <td>
                        <div className="cellule-produit">
                          <strong>{l.nom}</strong>
                          <span>
                            <span className="code">{l.code}</span>
                            {l.formeDosage ? `, ${l.formeDosage}` : ''}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="demande-quantite">
                          <input
                            className="champ-quantite"
                            value={Number.isNaN(l.demandee) ? '' : String(l.demandee)}
                            onChange={(e) =>
                              modifier(l.produitId, { demandee: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })
                            }
                            inputMode="numeric"
                            aria-label={`${t('sorties.editeur.demandee')}, ${l.nom}`}
                            aria-invalid={!valide || undefined}
                          />
                          <span className="muet">{uniteAuPluriel(l.uniteBase, valide ? l.demandee : 2)}</span>
                        </span>
                        {!valide && <span className="sous-texte erreur">{t('sorties.editeur.quantiteRequise')}</span>}
                      </td>
                      <td>
                        <input
                          className="champ-quantite"
                          value={valide ? (Number.isNaN(remise) ? '' : String(remise)) : ''}
                          disabled={!valide}
                          onChange={(e) =>
                            modifier(l.produitId, { remise: /^\d+$/.test(e.target.value) ? Number(e.target.value) : Number.NaN })
                          }
                          inputMode="numeric"
                          aria-label={`${t('sorties.editeur.remise')}, ${l.nom}`}
                          aria-invalid={err !== null || undefined}
                        />
                        {err === 'INVALIDE' && <span className="sous-texte erreur">{t('sorties.editeur.quantiteRequise')}</span>}
                        {err === 'DEPASSE_DEMANDE' && <span className="sous-texte erreur">{t('sorties.editeur.depasseDemande')}</span>}
                        {err === 'DEPASSE_STOCK' && <span className="sous-texte erreur">{t('sorties.editeur.depasseStock')}</span>}
                        {!err && manque > 0 && (
                          <span className="sous-texte alerte">{t('sorties.editeur.manque', { quantite: manque })}</span>
                        )}
                      </td>
                      <td>
                        <ul className="lots-remis">
                          {repartis.map((x) => (
                            <li key={x.lotId}>
                              <span className="code">{x.numeroLot}</span> · {formatDate(x.datePeremption)} · <strong>{x.quantite}</strong>
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td>
                        {quantiteLisible(t, dispo, l.unitesParBoite, l.uniteBase)}
                        {hors.perime > 0 && (
                          <span className="sous-texte erreur">{t('sorties.editeur.inutilisablePerime', { quantite: hors.perime })}</span>
                        )}
                        {hors.bloque > 0 && (
                          <span className="sous-texte alerte">{t('sorties.editeur.inutilisableBloque', { quantite: hors.bloque })}</span>
                        )}
                      </td>
                      <td className="fin">
                        <Button
                          taille="petite"
                          variant="ghost"
                          onClick={() => setLignes(lignes.filter((x) => x.produitId !== l.produitId))}
                          aria-label={t('sorties.editeur.retirerLigne', { nom: l.nom })}
                        >
                          {t('sorties.editeur.retirer')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {erreur !== null && (
        <p className="message-erreur" role="alert">
          {message(erreur)}
        </p>
      )}

      <div className="demande-actions">
        <div className="demande-actions-fin">
          <Button
            variant="primary"
            onClick={valider}
            disabled={envoi || (tente && bloque)}
            title={unites === 0 ? t('sorties.editeur.sansProduit') : undefined}
          >
            {t('sorties.editeur.valider')}
          </Button>
        </div>
      </div>
      {tente && unites === 0 && <p className="message-erreur">{t('sorties.editeur.sansProduit')}</p>}
    </>
  )
}

/** Recherche dans le stock de la pharmacie (sans appel réseau : le stock est déjà chargé). */
function ChoixProduitStock({
  lots,
  aujourdhui,
  onChoisir,
}: {
  lots: LotEmplacementDto[]
  aujourdhui: string
  onChoisir: (l: LotEmplacementDto) => void
}) {
  const { t } = useTranslation()
  const [recherche, setRecherche] = useState('')
  const q = useDebounce(recherche.trim().toLowerCase(), 150)
  const produits = useMemo(() => {
    if (q.length < 2) return []
    const vus = new Map<number, LotEmplacementDto>()
    lots.forEach((l) => {
      if (!vus.has(l.produitId) && (l.produitNom.toLowerCase().includes(q) || l.produitCode.toLowerCase().includes(q)))
        vus.set(l.produitId, l)
    })
    return [...vus.values()].slice(0, 12)
  }, [lots, q])

  return (
    <div className="choix-demande">
      <Field label={t('sorties.editeur.ajouterProduit')}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setRecherche('')}
          placeholder={t('sorties.editeur.recherchePlaceholder')}
          autoComplete="off"
        />
      </Field>
      {q.length >= 2 && recherche.trim() !== '' && (
        <div className="choix-demande-resultats">
          {produits.length === 0 ? (
            <p className="muet">{t('sorties.editeur.aucunProduit')}</p>
          ) : (
            <ul className="choix-demande-liste">
              {produits.map((p) => {
                const dispo = disponible(lots, p.produitId, aujourdhui)
                return (
                  <li key={p.produitId}>
                    <div className="cellule-produit">
                      <strong>{p.produitNom}</strong>
                      <span>
                        <span className="code">{p.produitCode}</span>
                        {p.formeDosage ? `, ${p.formeDosage}` : ''}
                      </span>
                    </div>
                    <span className={dispo > 0 ? 'choix-demande-stock' : 'choix-demande-stock rupture'}>
                      {dispo > 0
                        ? t('sorties.editeur.dispo', { quantite: quantiteLisible(t, dispo, p.unitesParBoite, p.uniteBase) })
                        : t('sorties.editeur.rupture')}
                    </span>
                    <Button
                      taille="petite"
                      disabled={dispo === 0}
                      onClick={() => {
                        setRecherche('')
                        onChoisir(p)
                      }}
                      aria-label={`${t('sorties.editeur.ajouter')} ${p.produitNom}`}
                    >
                      {t('sorties.editeur.ajouter')}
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
