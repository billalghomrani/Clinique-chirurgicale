/**
 * Ouvre un PDF dans un nouvel onglet, d'où il s'imprime. L'onglet est ouvert avant l'appel réseau,
 * tant que le clic de l'utilisateur l'autorise ; si le navigateur le bloque, le PDF est téléchargé.
 */
export async function ouvrirPdf(charger: () => Promise<Blob>, nomFichier: string): Promise<void> {
  const onglet = window.open('', '_blank')
  try {
    const pdf = await charger()
    const url = URL.createObjectURL(pdf)
    if (onglet) {
      onglet.location.href = url
    } else {
      const lien = document.createElement('a')
      lien.href = url
      lien.download = nomFichier
      lien.click()
    }
    // L'onglet a chargé le PDF ; l'adresse temporaire peut être libérée plus tard.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    onglet?.close()
    throw e
  }
}
