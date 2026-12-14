import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import Icone from '../components/Icone'
import Modal from '../components/Modal'
import { menuVisible, type MenuItem } from './menu'

/** Sans accents ni majuscules : « recep » trouve « Réceptions ». */
function normaliser(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/**
 * « Aller à… » : ouvre n'importe quel écran en tapant quelques lettres de son nom (Ctrl + K ou ⌘ + K partout
 * dans l'application), sans chercher dans le menu.
 */
export default function RechercheRapide() {
  const { t } = useTranslation()
  const { aRole } = useAuth()
  const naviguer = useNavigate()
  const [ouvert, setOuvert] = useState(false)
  const [texte, setTexte] = useState('')
  const [actif, setActif] = useState(0)

  useEffect(() => {
    function raccourci(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOuvert(true)
      }
    }
    window.addEventListener('keydown', raccourci)
    return () => window.removeEventListener('keydown', raccourci)
  }, [])

  const entrees = useMemo(
    () =>
      menuVisible(aRole).flatMap((g) =>
        g.items.map((item) => ({ item, libelle: t(`menu.${item.cle}`), groupe: g.cle ? t(`menu.${g.cle}`) : null })),
      ),
    [aRole, t],
  )
  const cle = normaliser(texte.trim())
  const resultats = cle ? entrees.filter((e) => normaliser(`${e.libelle} ${e.groupe ?? ''}`).includes(cle)) : entrees
  const choisi = Math.min(actif, Math.max(resultats.length - 1, 0))

  function fermer() {
    setOuvert(false)
    setTexte('')
    setActif(0)
  }

  function aller(item: MenuItem) {
    fermer()
    void naviguer(item.chemin)
  }

  function touche(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActif((choisi + 1) % Math.max(resultats.length, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActif((choisi - 1 + resultats.length) % Math.max(resultats.length, 1))
    } else if (e.key === 'Enter' && resultats[choisi]) {
      e.preventDefault()
      aller(resultats[choisi].item)
    }
  }

  return (
    <>
      <button type="button" className="recherche-rapide-bouton" onClick={() => setOuvert(true)}>
        <Icone nom="recherche" className="recherche-rapide-icone" />
        <span>{t('navigation.allerA')}</span>
        <kbd aria-hidden="true">Ctrl K</kbd>
      </button>
      <Modal open={ouvert} titre={t('navigation.titre')} onClose={fermer}>
        <input
          type="search"
          className="recherche-rapide-champ"
          value={texte}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="recherche-rapide-liste"
          aria-activedescendant={resultats[choisi] ? `aller-${resultats[choisi].item.cle}` : undefined}
          aria-label={t('navigation.champ')}
          placeholder={t('navigation.aide')}
          onChange={(e) => {
            setTexte(e.target.value)
            setActif(0)
          }}
          onKeyDown={touche}
        />
        {resultats.length === 0 ? (
          <p className="sous-texte">{t('navigation.aucun')}</p>
        ) : (
          <ul id="recherche-rapide-liste" role="listbox" className="recherche-rapide-liste" aria-label={t('navigation.titre')}>
            {resultats.map((r, i) => (
              <li
                key={r.item.chemin}
                id={`aller-${r.item.cle}`}
                role="option"
                aria-selected={i === choisi}
                className="recherche-rapide-option"
                onMouseEnter={() => setActif(i)}
                onClick={() => aller(r.item)}
              >
                <Icone nom={r.item.icone} className="recherche-rapide-icone" />
                <span>{r.libelle}</span>
                {r.groupe && <span className="sous-texte">{r.groupe}</span>}
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </>
  )
}
