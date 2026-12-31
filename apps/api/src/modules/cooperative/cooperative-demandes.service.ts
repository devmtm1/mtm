import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CooperativeRequest } from '@prisma/client';
import { InternalNotificationService } from '../../common/mail/internal-notification.service';
import { MailService } from '../../common/mail/mail.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  LIBELLES_DOCUMENT,
  LIBELLES_STATUT_DEMANDE,
  montantFcfa,
} from './cooperative-libelles';
import type {
  CreateCooperativeRequestDto,
  QueryCooperativeRequestsDto,
  UpdateCooperativeRequestDto,
} from './dto/cooperative.dto';

/**
 * Clé du bloc de contenu qui désigne l'adresse e-mail professionnelle prévenue de chaque demande (Contenus du site ›
 * Coopérative d'habitat). Vide, la notification suit le circuit habituel des demandes du site (CONTACT_NOTIFY_EMAIL,
 * puis l'e-mail de contact du site).
 */
export const CLE_EMAIL_NOTIFICATION = 'cooperative.notification.email';

const JOUR_MS = 24 * 60 * 60 * 1000;

type DemandeAvecTerrain = CooperativeRequest & {
  offer: { id: string; nom: string; slug: string } | null;
};

/**
 * Demandes de partenariat des coopératives (cahier des charges, § 4.8 et 4.9) : enregistrées pour l'équipe
 * commerciale, signalées par e-mail et dans la cloche, avec un accusé de réception au demandeur. Un e-mail qui ne
 * part pas n'annule jamais la demande : elle est déjà enregistrée.
 */
@Injectable()
export class CooperativeDemandesService {
  private readonly logger = new Logger(CooperativeDemandesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly notificationsEquipe: InternalNotificationService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Un robot (champ piège rempli) reçoit la même réponse qu'un visiteur, sans que rien ne soit enregistré. */
  async creer(
    dto: CreateCooperativeRequestDto,
  ): Promise<{ enregistre: boolean; demande?: DemandeAvecTerrain }> {
    if (dto.siteWeb?.trim()) return { enregistre: false };

    let offerId: string | null = null;
    if (dto.offerId) {
      const offre = await this.prisma.cooperativeOffer.findFirst({
        where: { id: dto.offerId, isActive: true },
        select: { id: true },
      });
      if (!offre) throw new NotFoundException('Terrain introuvable');
      offerId = offre.id;
    }

    const demande = await this.prisma.cooperativeRequest.create({
      data: {
        nomCooperative: dto.nomCooperative.trim(),
        nomRepresentant: dto.nomRepresentant.trim(),
        fonction: dto.fonction.trim(),
        telephone: dto.telephone.trim(),
        email: dto.email.trim().toLowerCase(),
        region: texte(dto.region),
        nombreMembres: dto.nombreMembres ?? null,
        nombreParcelles: dto.nombreParcelles ?? null,
        superficieSouhaitee: texte(dto.superficieSouhaitee),
        budgetParMembre: dto.budgetParMembre ?? null,
        typeTitre: dto.typeTitre ?? null,
        delai: texte(dto.delai),
        informations: texte(dto.informations),
        consentementLe: new Date(),
        offerId,
      },
      include: { offer: { select: { id: true, nom: true, slug: true } } },
    });

    void this.prevenirEquipe(demande);
    void this.accuserReception(demande);
    void this.notifications.alerter('contact:modifier', {
      type: 'demande_cooperative',
      titre: `Demande de coopérative : ${demande.nomCooperative}`,
      message: `${demande.nomRepresentant} · ${demande.telephone}${
        demande.offer ? ` · ${demande.offer.nom}` : ''
      }`,
      lien: '/content/cooperatives/demandes',
      entityType: 'CooperativeRequest',
      entityId: demande.id,
      dedupeKey: `demande-cooperative:${demande.id}`,
    });

    return { enregistre: true, demande };
  }

  async lister(query: QueryCooperativeRequestsDto) {
    return this.prisma.cooperativeRequest.findMany({
      where: {
        ...(query.statut ? { statut: query.statut } : {}),
        ...(query.offerId ? { offerId: query.offerId } : {}),
      },
      include: { offer: { select: { id: true, nom: true, slug: true } } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    });
  }

  async modifier(id: string, dto: UpdateCooperativeRequestDto) {
    const avant = await this.prisma.cooperativeRequest.findUnique({
      where: { id },
    });
    if (!avant) throw new NotFoundException('Demande introuvable');
    const demande = await this.prisma.cooperativeRequest.update({
      where: { id },
      data: {
        statut: dto.statut,
        noteInterne:
          dto.noteInterne === undefined ? undefined : texte(dto.noteInterne),
      },
      include: { offer: { select: { id: true, nom: true, slug: true } } },
    });
    return { demande, ancienStatut: avant.statut };
  }

  /**
   * Export des demandes pour un tableur : point-virgule et marque d'ordre des octets, pour qu'Excel en français
   * l'ouvre directement avec les accents et une colonne par champ.
   */
  async exporterCsv(query: QueryCooperativeRequestsDto): Promise<string> {
    const demandes = await this.lister(query);
    const entetes = [
      'Reçue le',
      'Statut',
      'Coopérative',
      'Représentant',
      'Fonction',
      'Téléphone',
      'E-mail',
      'Région souhaitée',
      'Membres',
      'Parcelles recherchées',
      'Superficie par parcelle',
      'Budget par membre (FCFA)',
      'Titre souhaité',
      'Délai',
      'Terrain demandé',
      'Informations',
      'Note interne',
    ];
    const lignes = demandes.map((d) => [
      d.createdAt.toISOString().slice(0, 16).replace('T', ' '),
      LIBELLES_STATUT_DEMANDE[d.statut] ?? d.statut,
      d.nomCooperative,
      d.nomRepresentant,
      d.fonction,
      d.telephone,
      d.email,
      d.region ?? '',
      d.nombreMembres?.toString() ?? '',
      d.nombreParcelles?.toString() ?? '',
      d.superficieSouhaitee ?? '',
      d.budgetParMembre === null ? '' : Number(d.budgetParMembre).toString(),
      d.typeTitre ? (LIBELLES_DOCUMENT[d.typeTitre] ?? d.typeTitre) : '',
      d.delai ?? '',
      d.offer?.nom ?? '',
      d.informations ?? '',
      d.noteInterne ?? '',
    ]);
    const bom = String.fromCharCode(0xfeff);
    return (
      bom +
      [entetes, ...lignes]
        .map((ligne) => ligne.map(celluleCsv).join(';'))
        .join('\r\n')
    );
  }

  async enregistrerClic(offerId: string | undefined): Promise<void> {
    let lien: string | null = null;
    if (offerId) {
      const offre = await this.prisma.cooperativeOffer.findUnique({
        where: { id: offerId },
        select: { id: true },
      });
      lien = offre?.id ?? null;
    }
    await this.prisma.cooperativeClic.create({ data: { offerId: lien } });
  }

  /** Les chiffres de la page : demandes reçues et clics WhatsApp, sur 30 jours et depuis le début. */
  async synthese() {
    const depuis = new Date(Date.now() - 30 * JOUR_MS);
    const [nouvelles, demandes30, demandesTotal, clics30, clicsTotal] =
      await this.prisma.$transaction([
        this.prisma.cooperativeRequest.count({ where: { statut: 'nouvelle' } }),
        this.prisma.cooperativeRequest.count({
          where: { createdAt: { gte: depuis } },
        }),
        this.prisma.cooperativeRequest.count(),
        this.prisma.cooperativeClic.count({
          where: { createdAt: { gte: depuis } },
        }),
        this.prisma.cooperativeClic.count(),
      ]);
    return {
      demandesNouvelles: nouvelles,
      demandes30Jours: demandes30,
      demandesTotal,
      clicsWhatsapp30Jours: clics30,
      clicsWhatsappTotal: clicsTotal,
    };
  }

  // --- E-mails -----------------------------------------------------------

  private resume(d: DemandeAvecTerrain): string[] {
    return [
      `Coopérative : ${d.nomCooperative}`,
      `Représentant : ${d.nomRepresentant} (${d.fonction})`,
      `Téléphone : ${d.telephone}`,
      `E-mail : ${d.email}`,
      d.offer ? `Terrain demandé : ${d.offer.nom}` : '',
      d.region ? `Région ou localité souhaitée : ${d.region}` : '',
      d.nombreMembres ? `Nombre de membres : ${d.nombreMembres}` : '',
      d.nombreParcelles ? `Parcelles recherchées : ${d.nombreParcelles}` : '',
      d.superficieSouhaitee
        ? `Superficie par parcelle : ${d.superficieSouhaitee}`
        : '',
      d.budgetParMembre !== null
        ? `Budget par membre : ${montantFcfa(Number(d.budgetParMembre))}`
        : '',
      d.typeTitre
        ? `Titre souhaité : ${LIBELLES_DOCUMENT[d.typeTitre] ?? d.typeTitre}`
        : '',
      d.delai ? `Délai souhaité : ${d.delai}` : '',
      d.informations
        ? `\nInformations complémentaires :\n${d.informations}`
        : '',
    ].filter(Boolean);
  }

  private async prevenirEquipe(d: DemandeAvecTerrain): Promise<void> {
    const sujet = `Demande de partenariat — ${d.nomCooperative}`;
    const lignes = [
      ...this.resume(d),
      '',
      'À traiter dans le back-office : Site web › Coopératives › Demandes.',
    ];
    try {
      const designee = await this.adresseDesignee();
      if (designee) {
        await this.mail.send({
          to: designee,
          subject: `[MTM] ${sujet}`,
          text: lignes.join('\n'),
        });
      } else {
        await this.notificationsEquipe.notify(sujet, lignes);
      }
    } catch (error) {
      this.logger.error(
        `Notification de la demande coopérative ${d.id} non envoyée`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async accuserReception(d: DemandeAvecTerrain): Promise<void> {
    try {
      await this.mail.send({
        to: d.email,
        subject: 'MTM Immobilier — nous avons bien reçu votre demande',
        text: [
          `Bonjour ${d.nomRepresentant},`,
          '',
          `Nous avons bien reçu la demande de partenariat de ${d.nomCooperative}. Un conseiller de MTM Immobilier`,
          'étudie vos besoins et vous recontacte rapidement pour vous proposer des sites adaptés à vos membres.',
          '',
          'Récapitulatif de votre demande :',
          ...this.resume(d).map((ligne) => `  ${ligne}`),
          '',
          'Les prix et disponibilités communiqués sur le site sont indicatifs et confirmés lors de notre échange.',
          '',
          'Cordialement,',
          'L’équipe MTM Immobilier SUARL',
        ].join('\n'),
      });
    } catch (error) {
      this.logger.warn(
        `Accusé de réception non envoyé pour la demande coopérative ${d.id} : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async adresseDesignee(): Promise<string | null> {
    const bloc = await this.prisma.contentBlock.findUnique({
      where: { key: CLE_EMAIL_NOTIFICATION },
      select: { content: true, isActive: true },
    });
    const email = bloc?.isActive ? bloc.content.trim() : '';
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
  }
}

function texte(valeur: string | null | undefined): string | null {
  const propre = valeur?.trim();
  return propre ? propre : null;
}

/**
 * Une cellule entre guillemets si besoin. Un texte qui commencerait comme une formule (« =… », « @… ») est neutralisé
 * pour le tableur ; un numéro de téléphone (« +221 77… ») reste tel quel.
 */
export function celluleCsv(valeur: string): string {
  const sure = /^(=|@|[+-](?![\d\s]))/.test(valeur) ? `'${valeur}` : valeur;
  return /[";\r\n]/.test(sure) ? `"${sure.replace(/"/g, '""')}"` : sure;
}
