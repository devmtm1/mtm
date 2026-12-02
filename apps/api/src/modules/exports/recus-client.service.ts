import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CompanyProfileService } from '../company/company-profile.service';
import {
  montantFcfa,
  phraseArretee,
  renderPieceAcquittee,
  type PieceAcquittee,
} from '../../common/pdf/piece-acquittee';
import type { Societe } from '../../common/pdf/societe';

export interface RecuPaiement {
  numero: string;
  date: Date;
  montant: number;
  mode: string;
  reference: string | null;
  /** Ce qui est réglé, en une phrase : « Loyer de novembre 2026 pour le logement… ». */
  objet: string;
  /** « Gestion locative », « Vente immobilière ». */
  activite: string;
  client: string;
  /** Ligne du tableau : ce qui est dû (le prix, le loyer). */
  designation: string;
  /** Montant dû au total, puis cumul reçu à la date de ce paiement (ce paiement compris). */
  total: number;
  cumul: number;
  libelleTotal: string;
  libelleClient: string;
}

/** Le reçu d'un paiement au gabarit des pièces MTM (celui de la facture acquittée). */
export function pieceRecu(
  recu: RecuPaiement,
  company: Societe,
): PieceAcquittee {
  const reste = Math.max(0, recu.total - recu.cumul);
  return {
    company,
    titreDocument: `Reçu ${recu.numero}`,
    activite: `Prestations immobilières – ${recu.activite}`,
    titre: 'REÇU DE PAIEMENT',
    numero: { libelle: 'N° de reçu', valeur: recu.numero },
    dateEmission: recu.date,
    destinataire: { libelle: 'Reçu de', nom: recu.client, lignes: [] },
    objet: { titre: 'Objet du paiement', texte: recu.objet },
    lignes: [
      { designation: recu.designation, quantite: 1, prixUnitaire: recu.total },
    ],
    totaux: {
      total: recu.total,
      recu: recu.cumul,
      reste,
      libelleTotal: recu.libelleTotal,
    },
    reglement: {
      mode: recu.mode,
      dateReception: recu.date,
      reference: recu.reference,
      statut:
        reste > 0
          ? `paiement de ${montantFcfa(recu.montant)} validé par MTM — reste à payer ${montantFcfa(reste)}`
          : `paiement de ${montantFcfa(recu.montant)} validé par MTM — montant dû intégralement réglé`,
    },
    arretee: phraseArretee({
      piece: 'recu',
      montant: recu.montant,
      recu: recu.montant,
      mode: recu.mode,
    }),
    signatures: {
      client: recu.libelleClient,
      mtm: `Pour ${company.name.toUpperCase()}`,
    },
    pied: `Reçu ${recu.numero} — paiement validé par MTM. Il ne remplace ni le contrat ni la quittance.`,
  };
}

/**
 * Reçus de paiement téléchargeables par le client, depuis son espace. Un reçu n'existe que pour un paiement VALIDÉ
 * par MTM, et seul le client concerné peut le télécharger : un autre compte reçoit « introuvable ».
 */
@Injectable()
export class RecusClientService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly company: CompanyProfileService,
  ) {}

  async recuVente(userId: string, paiementId: string): Promise<Buffer> {
    const prospectId = await this.rattachement(userId, 'clientProspectId');
    const paiement = await this.prisma.paiement.findFirst({
      where: {
        id: paiementId,
        statut: 'valide',
        dossierVente: { prospectId },
      },
      select: {
        id: true,
        montant: true,
        datePaiement: true,
        mode: true,
        reference: true,
        dossierVenteId: true,
        dossierVente: {
          select: {
            referenceInterne: true,
            prixVente: true,
            terrain: { select: { nom: true, commune: true } },
            prospect: { select: { nom: true, prenom: true } },
          },
        },
      },
    });
    if (!paiement) throw new NotFoundException('Reçu introuvable');
    const cumul = await this.prisma.paiement.aggregate({
      where: {
        dossierVenteId: paiement.dossierVenteId,
        statut: 'valide',
        datePaiement: { lte: paiement.datePaiement },
      },
      _sum: { montant: true },
    });
    const montant = Number(paiement.montant);
    const paye = Number(cumul._sum.montant ?? montant);
    const prix = paiement.dossierVente.prixVente
      ? Number(paiement.dossierVente.prixVente)
      : paye;
    const client =
      [
        paiement.dossierVente.prospect?.prenom,
        paiement.dossierVente.prospect?.nom,
      ]
        .filter(Boolean)
        .join(' ') || 'Client';
    const terrain = paiement.dossierVente.terrain;
    const bien = terrain
      ? `terrain « ${terrain.nom} »${terrain.commune ? ` à ${terrain.commune}` : ''}`
      : 'bien du dossier de vente';
    const dossier = paiement.dossierVente.referenceInterne;
    return this.rendre({
      numero: paiement.reference ?? paiement.id.slice(0, 8).toUpperCase(),
      date: paiement.datePaiement,
      montant,
      mode: paiement.mode,
      reference: paiement.reference,
      activite: 'Vente immobilière',
      client,
      libelleClient: 'Le Client',
      objet: `Versement sur le prix du ${bien}${dossier ? `, dossier de vente ${dossier}` : ''}.`,
      designation: `Prix de vente du ${bien}`,
      total: prix,
      cumul: paye,
      libelleTotal: 'PRIX DE VENTE',
    });
  }

  async recuLoyer(userId: string, paiementId: string): Promise<Buffer> {
    const locataireId = await this.rattachement(userId, 'clientLocataireId');
    const paiement = await this.prisma.paiementLoyer.findFirst({
      where: {
        id: paiementId,
        statut: 'valide',
        bailLocatif: { locataireId },
      },
      select: {
        id: true,
        montant: true,
        datePaiement: true,
        modePaiement: true,
        reference: true,
        echeance: {
          select: { id: true, periode: true, montantPrevu: true },
        },
        bailLocatif: {
          select: {
            referenceInterne: true,
            bienLocatif: { select: { adresse: true, commune: true } },
            locataire: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!paiement) throw new NotFoundException('Reçu introuvable');
    const bail = paiement.bailLocatif;
    const montant = Number(paiement.montant);
    const locataire =
      [bail.locataire?.firstName, bail.locataire?.lastName]
        .filter(Boolean)
        .join(' ') || 'Locataire';
    const periode = paiement.echeance?.periode
      ? paiement.echeance.periode.toLocaleDateString('fr-FR', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : null;
    // Ce qui a été reçu sur l'échéance jusqu'à ce paiement : le reste à payer du reçu est celui de ce jour-là.
    let total = montant;
    let cumul = montant;
    if (paiement.echeance) {
      total = Number(paiement.echeance.montantPrevu);
      const recus = await this.prisma.paiementLoyer.aggregate({
        where: {
          echeanceId: paiement.echeance.id,
          statut: 'valide',
          datePaiement: { lte: paiement.datePaiement },
        },
        _sum: { montant: true },
      });
      cumul = Number(recus._sum.montant ?? montant);
    }
    const logement = [bail.bienLocatif.adresse, bail.bienLocatif.commune]
      .filter(Boolean)
      .join(', ');
    return this.rendre({
      numero: paiement.reference ?? paiement.id.slice(0, 8).toUpperCase(),
      date: paiement.datePaiement,
      montant,
      mode: paiement.modePaiement,
      reference: paiement.reference,
      activite: 'Gestion locative',
      client: locataire,
      libelleClient: 'Le Locataire',
      objet: `${periode ? `Loyer de ${periode}` : 'Règlement de loyer'}${logement ? ` — logement : ${logement}` : ''}${bail.referenceInterne ? `, bail ${bail.referenceInterne}` : ''}.`,
      designation: periode ? `Loyer de ${periode}` : 'Loyer',
      total,
      cumul,
      libelleTotal: 'LOYER DÛ',
    });
  }

  private async rendre(recu: RecuPaiement): Promise<Buffer> {
    return renderPieceAcquittee(
      pieceRecu(recu, await this.company.getSociete()),
    );
  }

  /** L'identifiant client rattaché au compte, ou un refus net : un compte du personnel n'a pas de reçu à lui. */
  private async rattachement(
    userId: string,
    champ: 'clientProspectId' | 'clientLocataireId',
  ): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { [champ]: true },
    });
    const id = (user as Record<string, string | null> | null)?.[champ];
    if (!id)
      throw new ForbiddenException(
        'Ce compte n’est pas rattaché à ce type d’espace',
      );
    return id;
  }
}
