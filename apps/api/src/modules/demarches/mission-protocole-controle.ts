/**
 * Avant de générer le protocole, on dit ce qui manque dans la mission : un contrat imprimé avec des « — » ou « À fixer » à la
 * place du prix, de la pièce d'identité ou de la date de visite n'est pas signable. Rien n'est bloquant (un brouillon reste
 * possible) : la personne qui génère est prévenue, et choisit.
 */

export interface ElementManquant {
  /** Rubrique du protocole concernée : « Client », « Bien », « Organisation », « Honoraires ». */
  rubrique: 'Client' | 'Bien' | 'Organisation' | 'Honoraires';
  libelle: string;
}

export interface MissionAControler {
  localisation: string | null;
  commune: string | null;
  referenceFoncier: string | null;
  vendeurDeclare: string | null;
  dateVisitePrevue: Date | null;
  contactSite: string | null;
  montantDevis: number | null;
  nombrePaiements: number;
  responsable: boolean;
  client: {
    dateNaissance: Date | null;
    lieuNaissance: string | null;
    nationalite: string | null;
    adresse: string | null;
    telephone: string | null;
    pieceNumero: string | null;
    pieceExpireLe: Date | null;
  };
}

const vide = (valeur: string | null | undefined): boolean =>
  !valeur || valeur.trim().length === 0;

export function controleProtocole(
  mission: MissionAControler,
  maintenant: Date = new Date(),
): ElementManquant[] {
  const manques: ElementManquant[] = [];
  const ajouter = (rubrique: ElementManquant['rubrique'], libelle: string) =>
    manques.push({ rubrique, libelle });
  const c = mission.client;

  if (vide(c.pieceNumero))
    ajouter('Client', 'Pièce d’identité (type et numéro)');
  else if (c.pieceExpireLe && c.pieceExpireLe.getTime() < maintenant.getTime())
    ajouter('Client', 'Pièce d’identité expirée : en demander une valide');
  if (!c.dateNaissance || vide(c.lieuNaissance))
    ajouter('Client', 'Date et lieu de naissance');
  if (vide(c.nationalite)) ajouter('Client', 'Nationalité');
  if (vide(c.adresse)) ajouter('Client', 'Adresse');
  if (vide(c.telephone)) ajouter('Client', 'Téléphone');

  if (vide(mission.commune) && vide(mission.localisation))
    ajouter('Bien', 'Commune ou localisation du bien');
  if (vide(mission.referenceFoncier)) ajouter('Bien', 'Référence foncière');
  if (vide(mission.vendeurDeclare))
    ajouter('Bien', 'Vendeur ou détenteur déclaré');

  if (!mission.dateVisitePrevue)
    ajouter('Organisation', 'Date de visite prévue');
  if (!mission.responsable) ajouter('Organisation', 'Intervenant MTM désigné');
  if (vide(mission.contactSite))
    ajouter('Organisation', 'Personne à contacter sur le site');

  if (mission.montantDevis === null || mission.montantDevis <= 0)
    ajouter('Honoraires', 'Montant convenu de la prestation');
  else if (mission.nombrePaiements === 0)
    ajouter(
      'Honoraires',
      'Aucun paiement enregistré : la mission ne démarre qu’après règlement',
    );
  return manques;
}
