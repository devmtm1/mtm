import type { TypeProgramme } from '../../core/services/api/programmes-api.service';

/**
 * Deux sortes de groupes de terrains, qui partagent les mêmes outils (lots, catégories, ventes, versements) :
 * - le lotissement : les terrains d'un site mis en vente, visible et mis en avant sur le site public ;
 * - le programme : un groupe de personnes inscrites (chacune son terrain, qu'elle paie selon les modalités), interne.
 * Les mots changent selon le type, pas les écrans.
 */
export interface Vocabulaire {
  /** Pluriel, pour les titres de liste. */
  titre: string;
  singulier: string;
  nouveau: string;
  sousTitre: string;
  kpiGroupes: string;
  kpiLibres: string;
  kpiLibresDetail: string;
  kpiReserves: string;
  kpiReservesDetail: string;
  kpiVendus: string;
  kpiVendusDetail: string;
  colonneLots: string;
  colonneLibres: string;
  colonneReserves: string;
  colonneVendus: string;
  vide: string;
  /** Onglets de la fiche. */
  ongletLots: string;
  ongletClients: string;
  generer: string;
  eyebrow: string;
}

const LOTISSEMENT: Vocabulaire = {
  titre: 'Lotissements',
  singulier: 'lotissement',
  nouveau: 'Nouveau lotissement',
  sousTitre:
    'Les terrains d’un même site, mis en vente et visibles sur le site public. Un lotissement se saisit une seule fois : titre foncier, propriétaire, prix et conditions ; ses lots se créent ensuite d’un coup et se vendent séparément.',
  kpiGroupes: 'Lotissements actifs',
  kpiLibres: 'Lots disponibles',
  kpiLibresDetail: 'Publiés sur le site',
  kpiReserves: 'Lots réservés',
  kpiReservesDetail: 'Dossier de vente en cours',
  kpiVendus: 'Lots vendus',
  kpiVendusDetail: 'du stock',
  colonneLots: 'Lots',
  colonneLibres: 'Disponibles',
  colonneReserves: 'Réservés',
  colonneVendus: 'Vendus',
  vide: 'Créez le lotissement, puis générez ses lots d’un coup : numérotation, superficie et prix sont appliqués à tous.',
  ongletLots: 'Lots',
  ongletClients: 'Clients',
  generer: 'Générer des lots',
  eyebrow: 'Lotissement',
};

const PROGRAMME: Vocabulaire = {
  titre: 'Programmes',
  singulier: 'programme',
  nouveau: 'Nouveau programme',
  sousTitre:
    'Des groupes de personnes inscrites : chacune a son terrain dans le programme et le paie selon les modalités. Interne, jamais annoncé sur le site public.',
  kpiGroupes: 'Programmes actifs',
  kpiLibres: 'Places libres',
  kpiLibresDetail: 'Terrains sans inscrit',
  kpiReserves: 'Inscrits en cours',
  kpiReservesDetail: 'Terrain réservé, paiement en cours',
  kpiVendus: 'Terrains attribués',
  kpiVendusDetail: 'des places',
  colonneLots: 'Places',
  colonneLibres: 'Libres',
  colonneReserves: 'Réservées',
  colonneVendus: 'Attribuées',
  vide: 'Créez le programme, puis générez ses terrains d’un coup (par exemple 50) : chaque inscrit se rattache ensuite à son terrain par un dossier de vente, avec ses modalités de paiement.',
  ongletLots: 'Terrains',
  ongletClients: 'Inscrits',
  generer: 'Générer les terrains',
  eyebrow: 'Programme',
};

export function vocabulaire(type: TypeProgramme | null | undefined): Vocabulaire {
  return type === 'programme' ? PROGRAMME : LOTISSEMENT;
}
