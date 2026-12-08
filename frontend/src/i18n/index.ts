import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import fr from './fr.json'

/** Langues à écriture de droite à gauche (l'arabe sera ajouté plus tard avec un fichier ar.json). */
const RTL = new Set(['ar'])

function appliquerDirection(langue: string) {
  document.documentElement.lang = langue
  document.documentElement.dir = RTL.has(langue.split('-')[0]) ? 'rtl' : 'ltr'
}

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
})

appliquerDirection(i18n.language)
i18n.on('languageChanged', appliquerDirection)

export default i18n
