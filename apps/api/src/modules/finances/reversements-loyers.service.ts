import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { honorairesGestion } from '../comptabilite/comptabilisation.regles';
import { deposerEvenement } from '../comptabilite/evenements.depot';
import { NATURE_FRAIS_PROPRIETAIRE } from '../comptabilite/comptabilisation.regles';
import {
  AutoriserReversementDto,
  CreateReversementLoyerDto,
  PayerDto,
  QueryReversementsDto,
} from './dto/tresorerie.dto';
import { nombre } from './finances.calculs';
import { FluxFinanciersService } from './flux.service';
import type { FinanceUser } from './operations.service';
import { PeriodesFinancieresService } from './periodes.service';
import { PiecesService } from './pieces.service';
import { numeroOperation, peutAutoriser } from './tresorerie.calculs';

const PERSONNE = {
  select: { id: true, firstName: true, lastName: true },
} as const;

const INCLUDE = {
  proprietaire: PERSONNE,
  createdBy: PERSONNE,
  autorisePar: PERSONNE,
  payePar: PERSONNE,
} as const;

type ReversementComplet = Prisma.ReversementLoyerGetPayload<{
  include: typeof INCLUDE;
}>;

/** Ce qui revient à un propriétaire sur ses loyers et séjours, en francs. */
export interface SituationLoyers {
  proprietaireId: string;
  proprietaire: string;
  matricule: string;
  biens: number;
  /** Loyers validés et règlements de séjours. */
  encaisse: number;
  /** Honoraires de gestion retenus, TVA comprise. */
  honoraires: number;
  /** Frais que MTM a avancés pour lui (opérations validées), à lui faire rembourser sur ce reversement. */
  frais: number;
  /** Encaissé moins les honoraires et les frais avancés. */
  du: number;
  reverse: number;
  /** Demandés ou autorisés, pas encore payés. */
  enCours: number;
  /** Ce qui peut encore être demandé. */
  disponible: number;
}

const nomComplet = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim();

const francs = (centimes: number) => centimes / 100;
const centimes = (v: unknown) => Math.round(nombre(v) * 100);

/**
 * Reversements des loyers aux propriétaires (étape 8 de la comptabilité) : MTM encaisse les loyers et les séjours des
 * biens qu'on lui confie, retient ses honoraires de gestion au taux du bien (et leur TVA, celle de la règle comptable
 * « Honoraires de gestion »), puis reverse le reste. Même cycle que les ventes : demandé, autorisé par une autre
 * personne dans son pouvoir, payé avec sa preuve. Le paiement dépose un événement comptable, dans la même transaction :
 * la pièce débite le propriétaire et crédite la caisse ou la banque.
 */
@Injectable()
export class ReversementsLoyersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periodes: PeriodesFinancieresService,
    private readonly pieces: PiecesService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly flux: FluxFinanciersService,
  ) {}

  // ------------------------------------------------------------------ situation

  async situations(proprietaireId?: string): Promise<{
    proprietaires: SituationLoyers[];
    totaux: Omit<
      SituationLoyers,
      'proprietaireId' | 'proprietaire' | 'matricule' | 'biens'
    >;
    tauxTva: number;
  }> {
    const [tauxDefaut, tauxTva, proprietaires, fraisAvances] = await Promise.all([
      this.flux.tauxGestionDefaut(),
      this.tauxTva(),
      this.prisma.proprietaire.findMany({
        where: {
          ...(proprietaireId ? { id: proprietaireId } : {}),
          biensLocatifs: { some: {} },
        },
        select: {
          id: true,
          matricule: true,
          firstName: true,
          lastName: true,
          biensLocatifs: {
            select: {
              tauxGestion: true,
              baux: {
                select: {
                  paiements: {
                    where: { statut: 'valide' },
                    select: { montant: true },
                  },
                },
              },
              sejours: {
                select: { paiements: { select: { montant: true } } },
              },
            },
          },
          reversementsLoyers: { select: { montant: true, statut: true } },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
      this.prisma.operationFinanciere.groupBy({
        by: ['entityId', 'sens'],
        where: {
          nature: NATURE_FRAIS_PROPRIETAIRE,
          statut: 'validee',
          entityType: 'proprietaire',
          ...(proprietaireId ? { entityId: proprietaireId } : {}),
        },
        _sum: { montant: true },
      }),
    ]);
    // Frais avancés par MTM, moins ce que le propriétaire a déjà remboursé.
    const fraisDe = new Map<string, number>();
    for (const f of fraisAvances) {
      if (!f.entityId) continue;
      const signe = f.sens === 'depense' ? 1 : -1;
      fraisDe.set(
        f.entityId,
        (fraisDe.get(f.entityId) ?? 0) + signe * centimes(f._sum.montant),
      );
    }

    const liste: SituationLoyers[] = proprietaires.map((p) => {
      let encaisse = 0;
      let honoraires = 0;
      for (const bien of p.biensLocatifs) {
        const taux =
          bien.tauxGestion === null ? tauxDefaut : nombre(bien.tauxGestion);
        const montants = [
          ...bien.baux.flatMap((b) => b.paiements),
          ...bien.sejours.flatMap((s) => s.paiements),
        ].map((x) => centimes(x.montant));
        for (const m of montants) {
          encaisse += m;
          // Arrondi par encaissement, comme chaque pièce comptable : la somme retombe exactement sur les comptes.
          if (taux > 0) honoraires += honorairesGestion(m, taux, tauxTva).ttc;
        }
      }
      const somme = (statuts: string[]) =>
        p.reversementsLoyers
          .filter((r) => statuts.includes(r.statut))
          .reduce((t, r) => t + centimes(r.montant), 0);
      const reverse = somme(['paye']);
      const enCours = somme(['en_attente', 'autorise']);
      const frais = fraisDe.get(p.id) ?? 0;
      const du = encaisse - honoraires - frais;
      return {
        proprietaireId: p.id,
        proprietaire: nomComplet(p),
        matricule: p.matricule,
        biens: p.biensLocatifs.length,
        encaisse: francs(encaisse),
        honoraires: francs(honoraires),
        frais: francs(frais),
        du: francs(du),
        reverse: francs(reverse),
        enCours: francs(enCours),
        disponible: francs(Math.max(0, du - reverse - enCours)),
      };
    });
    const totaux = liste.reduce(
      (t, s) => ({
        encaisse: t.encaisse + s.encaisse,
        honoraires: t.honoraires + s.honoraires,
        frais: t.frais + s.frais,
        du: t.du + s.du,
        reverse: t.reverse + s.reverse,
        enCours: t.enCours + s.enCours,
        disponible: t.disponible + s.disponible,
      }),
      {
        encaisse: 0,
        honoraires: 0,
        frais: 0,
        du: 0,
        reverse: 0,
        enCours: 0,
        disponible: 0,
      },
    );
    return { proprietaires: liste, totaux, tauxTva };
  }

  /** Le taux de la TVA sur les honoraires : celui de la taxe de la règle comptable, sinon pas de TVA. */
  private async tauxTva(): Promise<number> {
    const regle = await this.prisma.regleComptabilisation.findUnique({
      where: { code: 'honoraires_gestion' },
      select: { taxe: { select: { taux: true, statut: true } } },
    });
    return regle?.taxe?.statut === 'actif' ? nombre(regle.taxe.taux) : 0;
  }

  /** Ce qui peut être demandé pour un propriétaire, sans compter un reversement donné (qu'on autorise ou paie). */
  private async disponible(proprietaireId: string, sauf?: ReversementComplet) {
    const { proprietaires } = await this.situations(proprietaireId);
    const s = proprietaires[0];
    if (!s)
      throw new BadRequestException(
        'Ce propriétaire n’a aucun bien en gestion locative.',
      );
    const propre =
      sauf && ['en_attente', 'autorise'].includes(sauf.statut)
        ? nombre(sauf.montant)
        : 0;
    return { situation: s, disponible: s.disponible + propre };
  }

  // ------------------------------------------------------------------ reversements

  async lister(query: QueryReversementsDto) {
    const where: Prisma.ReversementLoyerWhereInput = {
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.proprietaireId ? { proprietaireId: query.proprietaireId } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.reversementLoyer.count({ where }),
      this.prisma.reversementLoyer.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return {
      items: items.map((r) => this.presenter(r)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async creer(dto: CreateReversementLoyerDto, user: FinanceUser) {
    const { situation, disponible } = await this.disponible(dto.proprietaireId);
    if (dto.montant > disponible) {
      throw new BadRequestException(
        `Ce reversement dépasse ce qui revient au propriétaire (disponible : ${disponible.toLocaleString('fr-FR')} FCFA).`,
      );
    }
    const reversement = await this.prisma.reversementLoyer.create({
      data: {
        proprietaireId: dto.proprietaireId,
        montant: dto.montant,
        motif: dto.motif.trim(),
        createdById: user.id,
      },
      include: INCLUDE,
    });
    await this.notifications.alerter(
      'finances:autoriser',
      {
        type: 'reversement_a_autoriser',
        titre: 'Reversement de loyers à autoriser',
        message: `${dto.montant.toLocaleString('fr-FR')} FCFA à ${situation.proprietaire}`,
        lien: '/finances/reversements?onglet=loyers',
        entityType: 'ReversementLoyer',
        entityId: reversement.id,
        dedupeKey: `reversement-loyer-a-autoriser:${reversement.id}`,
      },
      user.id,
    );
    return this.presenter(reversement);
  }

  async autoriser(id: string, dto: AutoriserReversementDto, user: FinanceUser) {
    const reversement = await this.charger(id);
    if (reversement.statut !== 'en_attente') {
      throw new ConflictException('Ce reversement n’est plus en attente');
    }
    if (reversement.createdById === user.id) {
      throw new ForbiddenException(
        'On n’autorise pas sa propre demande : une autre personne doit le faire',
      );
    }
    const delegations = await this.settings.getRawValue('finances.delegations');
    if (
      !peutAutoriser(
        user.permissions,
        delegations,
        user.id,
        nombre(reversement.montant),
      )
    ) {
      throw new ForbiddenException(
        'Votre pouvoir ne couvre pas ce montant : seule la Direction (ou un délégué habilité) autorise',
      );
    }
    await this.verifierPlafond(reversement);
    const autorise = await this.prisma.reversementLoyer.update({
      where: { id },
      data: {
        statut: 'autorise',
        autoriseParId: user.id,
        autoriseLe: new Date(),
        motifAutorisation: dto.motif?.trim() || null,
      },
      include: INCLUDE,
    });
    await this.notifications.alerter(
      'finances:payer',
      {
        type: 'reversement_autorise',
        titre: 'Reversement de loyers autorisé : à payer',
        message: `${nombre(reversement.montant).toLocaleString('fr-FR')} FCFA — ${nomComplet(reversement.proprietaire)}`,
        lien: '/finances/reversements?onglet=loyers',
        entityType: 'ReversementLoyer',
        entityId: id,
        dedupeKey: `reversement-loyer-autorise:${id}`,
      },
      user.id,
    );
    return this.presenter(autorise);
  }

  async rejeter(id: string, motif: string) {
    const reversement = await this.charger(id);
    if (!['en_attente', 'autorise'].includes(reversement.statut)) {
      throw new ConflictException('Ce reversement n’est plus en cours');
    }
    const rejete = await this.prisma.reversementLoyer.update({
      where: { id },
      data: { statut: 'rejete', motifRejet: motif.trim() },
      include: INCLUDE,
    });
    await this.notifications.notifier([reversement.createdById], {
      type: 'reversement_rejete',
      niveau: 'alerte',
      titre: 'Reversement de loyers rejeté',
      message: motif.trim(),
      lien: '/finances/reversements?onglet=loyers',
      entityType: 'ReversementLoyer',
      entityId: id,
    });
    return this.presenter(rejete);
  }

  /** Paiement effectif : autorisé, preuve jointe, mois ouvert, plafond respecté. La pièce comptable suivra. */
  async payer(id: string, dto: PayerDto, user: FinanceUser) {
    const reversement = await this.charger(id);
    if (reversement.statut !== 'autorise') {
      throw new ConflictException('Seul un reversement autorisé se paie');
    }
    if (!reversement.justificatifKey) {
      throw new BadRequestException(
        'Joignez la preuve du paiement (reçu de virement, capture vérifiée, bordereau) avant de l’enregistrer comme payé',
      );
    }
    const date = new Date(`${dto.datePaiement.slice(0, 10)}T00:00:00.000Z`);
    if (date.getTime() > Date.now() + 24 * 3600 * 1000) {
      throw new BadRequestException(
        'La date du paiement ne peut pas être dans le futur',
      );
    }
    await this.periodes.assertOuverte(date);
    await this.verifierPlafond(reversement);
    const paye = await this.prisma.$transaction(async (tx) => {
      const maj = await tx.reversementLoyer.update({
        where: { id },
        data: {
          statut: 'paye',
          modePaiement: dto.modePaiement.trim(),
          reference: dto.reference.trim(),
          datePaiement: date,
          payeParId: user.id,
        },
        include: INCLUDE,
      });
      await deposerEvenement(tx, {
        source: 'reversement_loyer',
        sourceId: id,
        type: 'paiement',
        date,
        libelle: `Reversement de loyers — ${nomComplet(maj.proprietaire)}`,
        montant: maj.montant,
      });
      return maj;
    });
    await this.notifications.notifier([reversement.createdById], {
      type: 'reversement_paye',
      titre: 'Reversement de loyers payé',
      message: `${nombre(reversement.montant).toLocaleString('fr-FR')} FCFA — ${nomComplet(reversement.proprietaire)}`,
      lien: '/finances/reversements?onglet=loyers',
      entityType: 'ReversementLoyer',
      entityId: id,
    });
    return this.presenter(paye);
  }

  async joindreJustificatif(id: string, file: Express.Multer.File | undefined) {
    const reversement = await this.charger(id);
    if (!['en_attente', 'autorise'].includes(reversement.statut)) {
      throw new ConflictException(
        'La pièce d’un reversement payé ou rejeté ne se remplace plus',
      );
    }
    const piece = await this.pieces.deposer(file, 'reversements');
    const misAJour = await this.prisma.reversementLoyer.update({
      where: { id },
      data: { justificatifKey: piece.key, justificatifType: piece.type },
      include: INCLUDE,
    });
    await this.pieces.retirer(
      reversement.justificatifKey,
      reversement.justificatifType,
    );
    return this.presenter(misAJour);
  }

  // ------------------------------------------------------------------

  private async verifierPlafond(reversement: ReversementComplet) {
    const { disponible } = await this.disponible(
      reversement.proprietaireId,
      reversement,
    );
    if (nombre(reversement.montant) > disponible) {
      throw new ConflictException(
        `Ce reversement dépasse maintenant ce qui revient au propriétaire (${disponible.toLocaleString('fr-FR')} FCFA) : un encaissement a changé depuis la demande`,
      );
    }
  }

  private async charger(id: string): Promise<ReversementComplet> {
    const reversement = await this.prisma.reversementLoyer.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (!reversement) throw new NotFoundException('Reversement introuvable');
    return reversement;
  }

  presenter(reversement: ReversementComplet) {
    const { justificatifKey, justificatifType, ...reste } = reversement;
    return {
      ...reste,
      numero: numeroOperation(
        'RL',
        reversement.createdAt,
        reversement.numeroSeq,
      ),
      montant: nombre(reversement.montant),
      justificatifUrl: this.pieces.url(justificatifKey, justificatifType),
    };
  }
}
