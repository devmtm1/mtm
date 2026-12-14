/**
 * Texte alternatif d'une photo. Le titre d'un média est souvent le nom du fichier envoyé (« IMG_2024.jpg »,
 * « photo_villa_3 ») : il ne décrit rien pour un lecteur d'écran ni pour les moteurs de recherche. Dans ce cas, on
 * reprend le nom du bien.
 */
export function texteAlternatif(titre: string | null | undefined, secours: string): string {
  const texte = titre?.trim();
  if (!texte) return secours;
  const nomDeFichier =
    /\.(jpe?g|png|webp|gif|heic|avif|mp4|mov)$/i.test(texte) ||
    /^(img|dsc|pxl|whatsapp|photo|image|screenshot|capture)[\s_-]?\w*$/i.test(texte) ||
    (!/\s/.test(texte) && /[_\d]/.test(texte));
  return nomDeFichier ? secours : texte;
}
