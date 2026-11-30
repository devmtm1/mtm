/**
 * Réduction d'une photo avant son envoi. Un téléphone récent produit des images de 6 à 15 Mo (au-delà de ce que le serveur
 * accepte) et de 4 000 pixels de large, inutiles pour un constat. On la ramène à `cote` pixels au plus, en JPEG : elle reste
 * nette à l'écran comme dans le PDF, pèse 10 fois moins et passe sur un réseau mobile.
 */

/** Dimensions après réduction : le grand côté ne dépasse pas `cote`, les proportions sont gardées, rien n'est agrandi. */
export function dimensionsReduites(largeur: number, hauteur: number, cote: number): { largeur: number; hauteur: number } {
  const grand = Math.max(largeur, hauteur);
  if (grand <= cote) return { largeur, hauteur };
  const facteur = cote / grand;
  return { largeur: Math.round(largeur * facteur), hauteur: Math.round(hauteur * facteur) };
}

/** Les images que l'on sait réduire ; le reste (HEIC, GIF, SVG…) est envoyé tel quel, ou refusé par le serveur. */
export function estReductible(type: string): boolean {
  return ['image/jpeg', 'image/png', 'image/webp'].includes(type);
}

/**
 * Renvoie la photo réduite, ou l'original si elle est déjà petite, si le navigateur ne sait pas la lire, ou si la réduction
 * ne l'allège pas : l'envoi d'une photo ne doit jamais échouer à cause de la réduction.
 */
export async function reduireImage(fichier: File, cote = 2000, qualite = 0.82): Promise<File> {
  if (!estReductible(fichier.type)) return fichier;
  try {
    const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
    const { largeur, hauteur } = dimensionsReduites(image.width, image.height, cote);
    // Déjà petite (dimensions et poids) : on ne la recompresse pas.
    if (largeur === image.width && hauteur === image.height && fichier.size <= 1_500_000) {
      image.close();
      return fichier;
    }
    const canvas = document.createElement('canvas');
    canvas.width = largeur;
    canvas.height = hauteur;
    const contexte = canvas.getContext('2d');
    if (!contexte) {
      image.close();
      return fichier;
    }
    contexte.drawImage(image, 0, 0, largeur, hauteur);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', qualite));
    if (!blob || blob.size >= fichier.size) return fichier;
    return new File([blob], fichier.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: fichier.lastModified });
  } catch {
    return fichier;
  }
}
