import {
  montantFcfa,
  phraseArretee,
  renderPieceAcquittee,
} from '../../common/pdf/piece-acquittee';
import type { Societe } from './mission-pdf-kit';
import type { SyntheseReglement } from './mission-paiements';

/** Ce dont la facture d'une mission a besoin : le client, le prix et les règlements. */
export interface MissionFactureData {
  /** Numéro de la facture, ex. MTM-FAC-VF-001/2026. */
  reference: string;
  dateFacture: Date;
  /** Référence du dossier, ex. MTM-VF-001/2026. */
  referenceDossier: string;
  company: Societe;
  client: {
    nom: string;
    dateNaissance: Date | null;
    lieuNaissance: string | null;
    telephone: string | null;
    email: string | null;
    /** « Milan, Italie » : la résidence, quand le client vit ailleurs. */
    residence?: string | null;
  };
  /** Nature de la prestation, ex. « Vérification foncière — Bambilor ». */
  objet: string;
  /** Description complète du dossier (situation, lot, superficie, titre d'origine), si on la connaît. */
  description?: string | null;
  /** Activité affichée sous les coordonnées, ex. « Vérification foncière ». */
  nature?: string | null;
  /** Date de remise du rapport promise au client. */
  dateRemiseRapport?: Date | null;
  /** Texte de la ligne de facturation. */
  designation: string;
  paiements: Array<{
    datePaiement: Date;
    montantEnvoye: number;
    frais: number;
    montantNet: number;
    mode: string;
    reference: string | null;
  }>;
  synthese: SyntheseReglement;
  responsable: string | null;
}

const MODES: Record<string, string> = {
  especes: 'Espèces',
  virement: 'Virement',
  mobile_money: 'Mobile money',
  cheque: 'Chèque',
  autre: 'Autre',
};

export const modeLibelle = (mode: string): string =>
  MODES[mode] ?? mode.replace(/_/g, ' ');

/** 02/10/2026 à 17:08, à l'heure de Dakar (UTC). */
export function formatDateHeure(date: Date): string {
  const jour = date.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Africa/Dakar',
  });
  const heure = date.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Dakar',
  });
  return `${jour} à ${heure}`;
}

/** « intégralement réglée — facture acquittée », « partiellement réglée »… */
export function statutFacture(synthese: SyntheseReglement): string {
  switch (synthese.statut) {
    case 'solde':
      return 'intégralement réglée — facture acquittée';
    case 'trop_percu':
      return 'intégralement réglée — facture acquittée (trop-perçu à restituer ou à imputer)';
    case 'partiel':
      return 'partiellement réglée';
    default:
      return 'non réglée';
  }
}

/**
 * Facture d'une mission, au modèle de la facture acquittée remise aux clients : prix convenu, montant reçu (les frais de
 * transfert distingués du prix), reste à payer, règlement et somme arrêtée en toutes lettres. Régénérée après chaque
 * règlement, elle garde son numéro et reflète la situation du jour : « FACTURE ACQUITTÉE » une fois soldée.
 */
export function renderMissionFacture(data: MissionFactureData): Buffer {
  const convenu = data.synthese.montantConvenu ?? 0;
  const acquittee =
    data.synthese.statut === 'solde' || data.synthese.statut === 'trop_percu';
  // Comme la synthèse : les frais de transfert ne diminuent pas ce que le client a réglé sur le prix.
  const recu = Math.min(convenu, data.synthese.totalEnvoye);
  const reste = data.synthese.solde ?? Math.max(0, convenu - recu);
  const dernier = [...data.paiements].sort(
    (a, b) => b.datePaiement.getTime() - a.datePaiement.getTime(),
  )[0];
  const modes = [...new Set(data.paiements.map((p) => p.mode))];
  const texteObjet = data.description?.trim() || data.objet;

  const mentions: Array<{ titre: string; texte: string }> = [];
  if (data.dateRemiseRapport) {
    mentions.push({
      titre: 'Délai de remise du rapport',
      texte: `Rapport détaillé, avec photographies et vidéos réalisées : au plus tard le ${data.dateRemiseRapport.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Dakar' })}, sous réserve des conditions d’accès au site et de disponibilité des informations auprès des services compétents. Toute vérification qui n’aura pas pu être menée à terme sera expressément signalée dans le rapport.`,
    });
  }
  if (data.synthese.totalFrais > 0) {
    mentions.push({
      titre: 'Frais de transfert',
      texte: `Les frais de transfert (${montantFcfa(data.synthese.totalFrais)} au total) sont distincts du prix de la prestation : le client a envoyé ${montantFcfa(data.synthese.totalEnvoye)} à ce jour.`,
    });
  }

  return renderPieceAcquittee({
    company: data.company,
    titreDocument: `Facture ${data.reference}`,
    activite: `Prestations immobilières – ${data.nature ?? 'Vérification foncière'}`,
    titre: acquittee ? 'FACTURE ACQUITTÉE' : 'FACTURE',
    numero: { libelle: 'N° de facture', valeur: data.reference },
    dateEmission: data.dateFacture,
    destinataire: {
      libelle: 'Facturé à',
      nom: data.client.nom,
      lignes: [
        data.client.residence ? `Résidence : ${data.client.residence}` : null,
      ].filter((ligne): ligne is string => Boolean(ligne)),
    },
    objet: {
      titre: 'Objet de la prestation',
      texte: /[.!?]$/.test(texteObjet) ? texteObjet : `${texteObjet}.`,
    },
    lignes: [
      { designation: data.designation, quantite: 1, prixUnitaire: convenu },
    ],
    totaux: { total: convenu, recu, reste },
    reglements: data.paiements.map((p) => ({
      date: p.datePaiement,
      mode: p.mode,
      montant: p.montantEnvoye,
      frais: p.frais,
      reference: p.reference,
    })),
    reglement: {
      mode:
        modes.length === 1
          ? modes[0]
          : modes.length > 1
            ? 'plusieurs modes (voir le détail des règlements)'
            : null,
      dateReception: dernier?.datePaiement ?? null,
      reference: data.paiements.length === 1 ? dernier?.reference : null,
      statut: statutFacture(data.synthese),
    },
    mentions,
    arretee: phraseArretee({
      piece: 'facture',
      montant: convenu,
      recu,
      mode: modes.length === 1 ? modes[0] : null,
    }),
    signatures: {
      client: 'Le Client',
      mtm: `Pour ${data.company.name.toUpperCase()}`,
      signataireMtm: data.responsable,
    },
    pied: `Facture ${data.reference} — dossier ${data.referenceDossier}`,
  });
}
