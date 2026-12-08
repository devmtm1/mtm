import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { deposerVersion } from '../comptabilite/evenements.depot';
import { CompanyProfileService } from '../company/company-profile.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { validateUploadedAsset } from '../../common/storage/asset-validation';
import { parseJpeg, type PdfJpeg } from '../../common/pdf/pdf-document';
import {
  DemarchesAccessService,
  type DemarchesUser,
} from './demarches-access.service';
import { DemarchesOptionsService } from './demarches-options.service';
import { CreateDocumentMissionDto } from './dto/etape-mission.dto';
import {
  renderMissionReport,
  type MissionReportData,
} from './mission-report-renderer';
import { renderMissionFacture } from './mission-facture-renderer';
import {
  actualiserEnteteProtocole,
  blocsProtocole,
  renderMissionProtocol,
  renderMissionProtocolDocx,
  validerBlocsProtocole,
  type MissionProtocolData,
} from './mission-protocol-renderer';
import { controleProtocole } from './mission-protocole-controle';
import { MissionReferencesService } from './mission-references.service';
import { syntheseReglement } from './mission-paiements';
import { libellePieceIdentite } from './identite-client';

/** Au-delà, l'annexe photo alourdirait le rapport sans rien ajouter au constat. */
const MAX_PHOTOS_RAPPORT = 12;

const nombre = (valeur: unknown): number | null =>
  valeur === null || valeur === undefined ? null : Number(valeur);

const nomComplet = (
  personne: { firstName: string | null; lastName: string | null } | null,
): string | null =>
  personne
    ? [personne.firstName, personne.lastName].filter(Boolean).join(' ') || null
    : null;

const LIBELLES_TYPE: Record<string, string> = {
  verification_fonciere: 'Vérification foncière',
  verification_physique: 'Vérification physique',
  verification_administrative: 'Vérification administrative',
  accompagnement_achat: 'Accompagnement à l’achat',
};

const libelleType = (type: string): string =>
  LIBELLES_TYPE[type] ?? type.replace(/_/g, ' ');

/**
 * « Vérification physique et administrative d'un dossier foncier situé à Malika, concernant la parcelle identifiée dans les
 * pièces communiquées comme lot GBL/12, d'une superficie de 150 m², rattachée au TF n° 14140/DP. » Seuls les éléments
 * renseignés sur la mission entrent dans la phrase ; sans eux, la facture reprend l'objet court.
 */
export function descriptionDossier(mission: {
  typeVerification: string;
  localisation: string | null;
  commune: string | null;
  quartier?: string | null;
  lot?: string | null;
  parcelle?: string | null;
  superficieAnnoncee?: unknown;
  referenceFoncier?: string | null;
}): string | null {
  // « Yeumbeul Nord – Malika – Tivaouane Peulh » contient déjà le quartier et la commune : on ne les répète pas.
  const morceaux = [mission.quartier, mission.localisation, mission.commune]
    .map((valeur) => valeur?.trim())
    .filter((valeur): valeur is string => Boolean(valeur));
  const lieu = morceaux
    .filter(
      (valeur, index) =>
        morceaux.indexOf(valeur) === index &&
        !morceaux.some(
          (autre) =>
            autre !== valeur &&
            autre.toLowerCase().includes(valeur.toLowerCase()),
        ),
    )
    .join(', ');
  const parcelle = mission.lot?.trim()
    ? `lot ${mission.lot.trim()}`
    : mission.parcelle?.trim()
      ? `parcelle ${mission.parcelle.trim()}`
      : null;
  const superficie =
    mission.superficieAnnoncee === null ||
    mission.superficieAnnoncee === undefined
      ? null
      : Number(mission.superficieAnnoncee);
  const foncier = mission.referenceFoncier?.trim() || null;
  if (!lieu && !parcelle && !superficie && !foncier) return null;

  const verification = mission.typeVerification.startsWith('verification');
  let phrase =
    mission.typeVerification === 'verification_fonciere'
      ? 'Vérification physique et administrative d’un dossier foncier'
      : verification
        ? `${libelleType(mission.typeVerification)} d’un dossier foncier`
        : libelleType(mission.typeVerification);
  if (lieu) phrase += ` situé à ${lieu}`;
  if (parcelle)
    phrase += `, concernant la parcelle identifiée dans les pièces communiquées comme ${parcelle}`;
  if (superficie && superficie > 0) {
    phrase += `, d’une superficie de ${superficie.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} m²`;
  }
  if (foncier) {
    phrase += /^(tf|titre|bail|d[ée]lib|nicad)/i.test(foncier)
      ? `, rattachée au ${foncier}`
      : `, référence foncière ${foncier}`;
  }
  return `${phrase}.`;
}

const documentInclude = {
  createdBy: { select: { id: true, firstName: true, lastName: true } },
};

/**
 * Pièces d'une mission : documents fournis par le client, photos de la
 * visite, et le rapport final généré par MTM.
 *
 * Une pièce n'est visible du client que si elle est explicitement publiée —
 * même règle que la GED des ventes. Le rapport, lui, est publié d'office :
 * c'est le livrable de la mission.
 */
@Injectable()
export class DemarchesDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinary: CloudinaryService,
    private readonly access: DemarchesAccessService,
    private readonly options: DemarchesOptionsService,
    private readonly references: MissionReferencesService,
    private readonly company: CompanyProfileService,
  ) {}

  async findAll(missionId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    const documents = await this.prisma.documentMission.findMany({
      where: { missionId },
      include: documentInclude,
      orderBy: { createdAt: 'desc' },
    });
    return documents.map(({ storageKey, ...document }) => ({
      ...document,
      secureUrl: this.cloudinary.url(storageKey, document.resourceType, false),
    }));
  }

  async addDocument(
    missionId: string,
    dto: CreateDocumentMissionDto,
    file: Express.Multer.File,
    user: DemarchesUser,
    isPublic = false,
  ) {
    await this.access.ensureAccessible(missionId, user);
    await this.options.assertTypeDocument(dto.type);
    if (dto.etapeId) {
      const constat = await this.prisma.etapeMission.findFirst({
        where: { id: dto.etapeId, missionId },
        select: { id: true },
      });
      if (!constat) {
        throw new BadRequestException(
          'Ce constat n’appartient pas à cette mission',
        );
      }
    }
    // Une photo ou une vidéo de visite est un média ; le reste, un document.
    validateUploadedAsset(
      file,
      dto.type === 'photo_visite' ? 'media' : 'document',
    );
    const uploaded = await this.cloudinary.upload(
      file,
      `demarches/${missionId}`,
      false,
    );
    return this.prisma.documentMission.create({
      data: {
        missionId,
        etapeId: dto.etapeId ?? null,
        type: dto.type,
        title: dto.title,
        isPublic,
        storageKey: uploaded.publicId,
        resourceType: uploaded.resourceType,
        createdById: user.id,
      },
      include: documentInclude,
    });
  }

  /**
   * Génère le rapport de vérification (étape 5) et l'archive. Le rapport est
   * la seule pièce publiée d'office : c'est ce que le client a commandé.
   */
  async generateReport(
    missionId: string,
    user: DemarchesUser,
    avecPhotos = true,
  ) {
    await this.access.ensureAccessible(missionId, user);
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id: missionId },
      include: {
        prospect: {
          select: {
            nom: true,
            prenom: true,
            email: true,
            telephone: true,
            dateNaissance: true,
            lieuNaissance: true,
            typePieceIdentite: true,
          },
        },
        terrain: {
          select: {
            nom: true,
            referenceInterne: true,
            commune: true,
            region: true,
            superficie: true,
            statutJuridique: true,
          },
        },
        responsable: { select: { firstName: true, lastName: true } },
        paiements: { orderBy: { datePaiement: 'asc' } },
        // Les photos sont facultatives : sans elles, on ne lit même pas la table.
        ...(avecPhotos
          ? {
              documents: {
                where: { type: 'photo_visite', resourceType: 'image' },
                orderBy: { createdAt: 'asc' as const },
                take: MAX_PHOTOS_RAPPORT,
                select: { storageKey: true, title: true, isPublic: true },
              },
            }
          : {}),
        etapes: {
          orderBy: { realiseeLe: 'asc' },
          include: {
            realiseePar: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!mission) throw new NotFoundException('Mission introuvable');
    if (!mission.decision) {
      throw new BadRequestException(
        'Renseignez la décision de MTM (favorable, défavorable ou à compléter) avant de générer le rapport',
      );
    }
    if (mission.etapes.length === 0) {
      throw new BadRequestException(
        'Aucune vérification enregistrée : un rapport sans constat n’a pas de valeur pour le client',
      );
    }

    const photos = await this.chargerPhotos(
      avecPhotos && 'documents' in mission ? (mission.documents ?? []) : [],
    );

    const data: MissionReportData = {
      reference: mission.referenceInterne ?? mission.id.slice(0, 8),
      issuedAt: new Date(),
      company: await this.companyInfo(),
      mission: {
        typeVerification: mission.typeVerification,
        objectif: mission.objectif,
        localisation: mission.localisation,
        region: mission.region,
        commune: mission.commune,
        latitude: nombre(mission.latitude),
        longitude: nombre(mission.longitude),
        piecesFournies: mission.piecesFournies,
        dateDemande: mission.dateDemande,
        decision: mission.decision,
        conclusion: mission.conclusion,
        reserves: mission.reserves,
        recommandation: mission.recommandation,
        montantDevis: nombre(mission.montantDevis),
        fraisEtude: nombre(mission.fraisEtude),
        montantPaye: nombre(mission.montantPaye),
        faisabiliteConclusion: mission.faisabiliteConclusion,
        faisabiliteNotes: mission.faisabiliteNotes,
      },
      client: {
        nom:
          [mission.prospect?.prenom, mission.prospect?.nom]
            .filter(Boolean)
            .join(' ') || 'Client non renseigné',
        email: mission.prospect?.email ?? null,
        telephone: mission.prospect?.telephone ?? null,
        dateNaissance: mission.prospect?.dateNaissance ?? null,
        lieuNaissance: mission.prospect?.lieuNaissance ?? null,
        pieceIdentite: libellePieceIdentite(
          mission.prospect?.typePieceIdentite,
        ),
      },
      reglement:
        mission.montantDevis !== null || mission.paiements.length
          ? {
              synthese: syntheseReglement(
                nombre(mission.montantDevis),
                mission.paiements.map((paiement) => ({
                  montantEnvoye: Number(paiement.montantEnvoye),
                  frais: Number(paiement.frais),
                  montantNet: Number(paiement.montantNet),
                })),
              ),
              paiements: mission.paiements.map((paiement) => ({
                datePaiement: paiement.datePaiement,
                montantEnvoye: Number(paiement.montantEnvoye),
                frais: Number(paiement.frais),
              })),
            }
          : null,
      photos,
      terrain: mission.terrain
        ? {
            ...mission.terrain,
            superficie: nombre(mission.terrain.superficie),
          }
        : null,
      responsable: nomComplet(mission.responsable),
      etapes: mission.etapes.map((etape) => ({
        type: etape.type,
        titre: etape.titre,
        observations: etape.observations,
        dateVisite: etape.dateVisite,
        latitude: nombre(etape.latitude),
        longitude: nombre(etape.longitude),
        accesDescription: etape.accesDescription,
        environnement: etape.environnement,
        conformiteApparente: etape.conformiteApparente,
        personnesPresentes: etape.personnesPresentes,
        administration: etape.administration,
        interlocuteur: etape.interlocuteur,
        resultat: etape.resultat,
        realiseePar: nomComplet(etape.realiseePar),
        realiseeLe: etape.realiseeLe,
      })),
    };

    const buffer = renderMissionReport(data);
    const file = {
      buffer,
      mimetype: 'application/pdf',
      originalname: 'rapport-verification.pdf',
      size: buffer.length,
    } as Express.Multer.File;
    const uploaded = await this.cloudinary.upload(
      file,
      `demarches/${missionId}/rapports`,
      false,
    );
    const version =
      (await this.prisma.documentMission.count({
        where: { missionId, type: 'rapport', isGenerated: true },
      })) + 1;

    const document = await this.prisma.documentMission.create({
      data: {
        missionId,
        type: 'rapport',
        title: `Rapport de vérification ${data.reference}`,
        isGenerated: true,
        isPublic: true,
        version,
        storageKey: uploaded.publicId,
        resourceType: uploaded.resourceType,
        createdById: user.id,
      },
      include: documentInclude,
    });

    await this.prisma.missionVerification.update({
      where: { id: missionId },
      data: { dateRapport: new Date(), statut: 'rapport' },
    });
    return document;
  }

  /**
   * Télécharge les photos de la visite et les convertit pour le PDF. Une photo
   * introuvable ou illisible est sautée : le rapport reste générable.
   */
  private async chargerPhotos(
    documents: Array<{
      storageKey: string;
      title: string | null;
      isPublic: boolean;
    }>,
  ): Promise<Array<{ titre: string | null; jpeg: PdfJpeg }>> {
    const lues = await Promise.all(
      documents.map(async (document) => {
        const octets = await this.cloudinary.downloadJpeg(
          document.storageKey,
          false,
        );
        const jpeg = octets ? parseJpeg(octets) : null;
        return jpeg ? { titre: document.title, jpeg } : null;
      }),
    );
    return lues.filter((photo) => photo !== null);
  }

  /**
   * Ce qui manque dans la mission avant de générer le protocole. Rien n'est bloquant : la liste sert à prévenir la personne
   * qui génère, pour qu'elle complète la fiche (ou choisisse de produire un brouillon).
   */
  async controlerProtocole(missionId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id: missionId },
      select: {
        localisation: true,
        commune: true,
        referenceFoncier: true,
        vendeurDeclare: true,
        dateVisitePrevue: true,
        contactSite: true,
        montantDevis: true,
        responsableId: true,
        prospect: {
          select: {
            dateNaissance: true,
            lieuNaissance: true,
            nationalite: true,
            adresse: true,
            telephone: true,
            numeroPieceIdentite: true,
            pieceValiditeLe: true,
          },
        },
        _count: { select: { paiements: true } },
      },
    });
    if (!mission) throw new NotFoundException('Mission introuvable');
    const manques = controleProtocole({
      localisation: mission.localisation,
      commune: mission.commune,
      referenceFoncier: mission.referenceFoncier,
      vendeurDeclare: mission.vendeurDeclare,
      dateVisitePrevue: mission.dateVisitePrevue,
      contactSite: mission.contactSite,
      montantDevis: nombre(mission.montantDevis),
      nombrePaiements: mission._count.paiements,
      responsable: mission.responsableId !== null,
      client: {
        dateNaissance: mission.prospect.dateNaissance,
        lieuNaissance: mission.prospect.lieuNaissance,
        nationalite: mission.prospect.nationalite,
        adresse: mission.prospect.adresse,
        telephone: mission.prospect.telephone,
        pieceNumero: mission.prospect.numeroPieceIdentite,
        pieceExpireLe: mission.prospect.pieceValiditeLe,
      },
    });
    return { complet: manques.length === 0, manques };
  }

  /**
   * Génère le protocole d’accord de prestation pour une vérification foncière.
   * Sa référence est conservée lors des régénérations ; la pièce reste interne
   * jusqu’à publication explicite par un utilisateur habilité.
   */
  /** Mission, données du protocole, référence, date et numéro de la prochaine version : ce que les rendus partagent. */
  private async preparerProtocole(missionId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id: missionId },
      include: {
        prospect: {
          select: {
            nom: true,
            prenom: true,
            email: true,
            telephone: true,
            dateNaissance: true,
            lieuNaissance: true,
            adresse: true,
            nationalite: true,
            typePieceIdentite: true,
            numeroPieceIdentite: true,
            pieceValiditeLe: true,
          },
        },
        terrain: {
          select: { nom: true, referenceInterne: true },
        },
        responsable: { select: { firstName: true, lastName: true } },
        paiements: { orderBy: { datePaiement: 'asc' } },
      },
    });
    if (!mission) throw new NotFoundException('Mission introuvable');

    const protocoleReference =
      mission.protocoleReference ??
      (await this.references.prochaine('protocole', mission.typeVerification));
    const dateEmission = mission.protocoleEmisLe ?? new Date();
    const version =
      (await this.prisma.documentMission.count({
        where: { missionId, type: 'protocole', isGenerated: true },
      })) + 1;
    // Le règlement vient des paiements enregistrés, comme sur la facture : les deux documents ne peuvent pas se contredire.
    const paiementsProtocole = (mission.paiements ?? []).map((paiement) => ({
      datePaiement: paiement.datePaiement,
      montantEnvoye: Number(paiement.montantEnvoye),
      frais: Number(paiement.frais),
      montantNet: Number(paiement.montantNet),
      mode: paiement.mode,
      reference: paiement.reference,
    }));
    const synthese = syntheseReglement(
      nombre(mission.montantDevis),
      paiementsProtocole,
    );
    const dernierPaiement = paiementsProtocole.at(-1) ?? null;
    const donnees: MissionProtocolData = {
      reference: protocoleReference,
      issuedAt: dateEmission,
      version,
      company: await this.companyInfo(),
      mission: {
        typeVerification: mission.typeVerification,
        objectif: mission.objectif,
        localisation: mission.localisation,
        region: mission.region,
        commune: mission.commune,
        departement: mission.departement,
        quartier: mission.quartier,
        lot: mission.lot,
        parcelle: mission.parcelle,
        natureBien: mission.natureBien,
        superficieAnnoncee: nombre(mission.superficieAnnoncee),
        referenceFoncier: mission.referenceFoncier,
        vendeurDeclare: mission.vendeurDeclare,
        latitude: nombre(mission.latitude),
        longitude: nombre(mission.longitude),
        dateVisitePrevue: mission.dateVisitePrevue,
        heureVisite: mission.heureVisite,
        lieuRdv: mission.lieuRdv,
        dateDebutRecherche: mission.dateDebutRecherche,
        dateRemiseRapport: mission.dateRemiseRapport,
        contactSite: mission.contactSite,
      },
      reglement: {
        montantConvenu: synthese.montantConvenu,
        totalEnvoye: synthese.totalEnvoye,
        solde: synthese.solde,
        statut: synthese.statut,
        nombrePaiements: paiementsProtocole.length,
        dernierPaiement: dernierPaiement
          ? {
              date: dernierPaiement.datePaiement,
              mode: dernierPaiement.mode,
              reference: dernierPaiement.reference,
            }
          : null,
      },
      client: {
        nom:
          [mission.prospect.prenom, mission.prospect.nom]
            .filter(Boolean)
            .join(' ') || 'Client non renseigné',
        dateNaissance: mission.prospect.dateNaissance,
        lieuNaissance: mission.prospect.lieuNaissance,
        nationalite: mission.prospect.nationalite,
        adresse: mission.prospect.adresse,
        telephone: mission.prospect.telephone,
        email: mission.prospect.email,
        pieceType: mission.prospect.typePieceIdentite,
        pieceNumero: mission.prospect.numeroPieceIdentite,
        pieceDelivreeLe: null,
        pieceExpireLe: mission.prospect.pieceValiditeLe,
      },
      terrain: mission.terrain,
      responsable: nomComplet(mission.responsable),
      villeEmission: 'Dakar',
    };
    return { mission, donnees, protocoleReference, dateEmission, version };
  }

  async generateProtocol(missionId: string, user: DemarchesUser) {
    const { mission, donnees, protocoleReference, dateEmission, version } =
      await this.preparerProtocole(missionId, user);
    // Le texte modifié à la main dans le back-office, s'il existe, est repris tel quel.
    const texte = mission.protocoleTexte
      ? validerBlocsProtocole(mission.protocoleTexte)
      : null;
    const blocs =
      texte && 'blocs' in texte
        ? actualiserEnteteProtocole(texte.blocs, donnees)
        : null;
    const buffer = renderMissionProtocol(donnees, blocs);

    const file = {
      buffer,
      mimetype: 'application/pdf',
      originalname: 'protocole-verification-fonciere.pdf',
      size: buffer.length,
    } as Express.Multer.File;
    const uploaded = await this.cloudinary.upload(
      file,
      `demarches/${missionId}/protocoles`,
      false,
    );
    const document = await this.prisma.documentMission.create({
      data: {
        missionId,
        type: 'protocole',
        // Chaque génération est une nouvelle version traçable : le titre la distingue dans la liste des pièces.
        title: `Protocole ${protocoleReference} — document n° ${version}`,
        isGenerated: true,
        isPublic: false,
        version,
        storageKey: uploaded.publicId,
        resourceType: uploaded.resourceType,
        createdById: user.id,
      },
      include: documentInclude,
    });

    // La même version en Word, rangée à côté : l'équipe la télécharge, la modifie si besoin, l'enregistre puis dépose la
    // version finale dans le dossier pour la rendre visible au client. Elle reste interne.
    const word = await renderMissionProtocolDocx(donnees, blocs);
    const nomWord = `protocole-${protocoleReference.replace(/[^A-Za-z0-9-]+/g, '-')}-v${version}.docx`;
    const wordEnvoye = await this.cloudinary.upload(
      {
        buffer: word,
        mimetype:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        originalname: nomWord,
        size: word.length,
      } as Express.Multer.File,
      `demarches/${missionId}/protocoles`,
      false,
    );
    await this.prisma.documentMission.create({
      data: {
        missionId,
        type: 'protocole_word',
        title: `Protocole ${protocoleReference} — document n° ${version} (Word modifiable)`,
        isGenerated: true,
        isPublic: false,
        version,
        storageKey: wordEnvoye.publicId,
        resourceType: wordEnvoye.resourceType,
        createdById: user.id,
      },
    });

    if (!mission.protocoleReference) {
      await this.prisma.missionVerification.update({
        where: { id: missionId },
        data: { protocoleReference, protocoleEmisLe: dateEmission },
      });
    }
    return document;
  }

  /**
   * Le texte du protocole à modifier dans le back-office : celui déjà modifié à la main, sinon celui que la fiche
   * produit aujourd'hui (mêmes données que la génération).
   */
  async texteProtocole(missionId: string, user: DemarchesUser) {
    const { mission, donnees } = await this.preparerProtocole(missionId, user);
    const enregistre = mission.protocoleTexte
      ? validerBlocsProtocole(mission.protocoleTexte)
      : null;
    const blocs =
      enregistre && 'blocs' in enregistre
        ? actualiserEnteteProtocole(enregistre.blocs, donnees)
        : blocsProtocole(donnees);
    return {
      blocs,
      modifie: Boolean(enregistre && 'blocs' in enregistre),
      modifieLe: mission.protocoleTexteModifieLe,
    };
  }

  /** Enregistre le texte modifié puis génère la nouvelle version (PDF et Word) du protocole. */
  async enregistrerTexteProtocole(
    missionId: string,
    blocsRecus: unknown,
    user: DemarchesUser,
  ) {
    await this.access.ensureAccessible(missionId, user);
    const verification = validerBlocsProtocole(blocsRecus);
    if ('erreur' in verification) {
      throw new BadRequestException(verification.erreur);
    }
    await this.prisma.missionVerification.update({
      where: { id: missionId },
      data: {
        protocoleTexte: verification.blocs as unknown as Prisma.InputJsonValue,
        protocoleTexteModifieLe: new Date(),
      },
    });
    return this.generateProtocol(missionId, user);
  }

  /** Abandonne le texte modifié : le protocole est de nouveau rédigé depuis la fiche. */
  async reinitialiserTexteProtocole(missionId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    await this.prisma.missionVerification.update({
      where: { id: missionId },
      data: {
        protocoleTexte: Prisma.DbNull,
        protocoleTexteModifieLe: null,
      },
    });
    return this.texteProtocole(missionId, user);
  }

  /**
   * Génère la facture de la mission (prix convenu, règlements, solde) et
   * l'archive. Le numéro est attribué à la première émission puis conservé :
   * régénérer la facture après un règlement met sa situation à jour sans
   * changer de numéro ni de date. Elle n'est visible du client que publiée.
   */
  async generateFacture(missionId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    const mission = await this.prisma.missionVerification.findUnique({
      where: { id: missionId },
      include: {
        prospect: {
          select: {
            nom: true,
            prenom: true,
            email: true,
            telephone: true,
            dateNaissance: true,
            lieuNaissance: true,
            villeResidence: true,
            paysResidence: true,
          },
        },
        responsable: { select: { firstName: true, lastName: true } },
        paiements: { orderBy: { datePaiement: 'asc' } },
      },
    });
    if (!mission) throw new NotFoundException('Mission introuvable');
    const convenu = nombre(mission.montantDevis);
    if (!convenu || convenu <= 0) {
      throw new BadRequestException(
        'Renseignez d’abord le montant convenu de la mission : une facture sans prix n’a pas de sens',
      );
    }

    const factureReference =
      mission.factureReference ??
      (await this.references.prochaine('facture', mission.typeVerification));
    const dateFacture = mission.factureEmiseLe ?? new Date();
    const paiements = mission.paiements.map((paiement) => ({
      datePaiement: paiement.datePaiement,
      montantEnvoye: Number(paiement.montantEnvoye),
      frais: Number(paiement.frais),
      montantNet: Number(paiement.montantNet),
      mode: paiement.mode,
      reference: paiement.reference,
    }));
    const lieu = [mission.localisation, mission.commune]
      .filter(Boolean)
      .join(', ');
    const objet = `${libelleType(mission.typeVerification)}${lieu ? ` — ${lieu}` : ''}`;

    const buffer = renderMissionFacture({
      description: descriptionDossier(mission),
      nature: libelleType(mission.typeVerification),
      dateRemiseRapport: mission.dateRemiseRapport,
      reference: factureReference,
      dateFacture,
      referenceDossier: mission.referenceInterne ?? mission.id.slice(0, 8),
      company: await this.companyInfo(),
      client: {
        nom:
          [mission.prospect.prenom, mission.prospect.nom]
            .filter(Boolean)
            .join(' ') || 'Client non renseigné',
        dateNaissance: mission.prospect.dateNaissance,
        lieuNaissance: mission.prospect.lieuNaissance,
        telephone: mission.prospect.telephone,
        email: mission.prospect.email,
        residence:
          [mission.prospect.villeResidence, mission.prospect.paysResidence]
            .map((valeur) => valeur?.trim())
            .filter(Boolean)
            .join(', ') || null,
      },
      objet,
      designation: mission.objectif?.trim() || objet,
      paiements,
      synthese: syntheseReglement(convenu, paiements),
      responsable: nomComplet(mission.responsable),
    });

    const file = {
      buffer,
      mimetype: 'application/pdf',
      originalname: 'facture-mission.pdf',
      size: buffer.length,
    } as Express.Multer.File;
    const uploaded = await this.cloudinary.upload(
      file,
      `demarches/${missionId}/factures`,
      false,
    );
    const version =
      (await this.prisma.documentMission.count({
        where: { missionId, type: 'facture', isGenerated: true },
      })) + 1;

    const document = await this.prisma.documentMission.create({
      data: {
        missionId,
        type: 'facture',
        title: `Facture ${factureReference}`,
        isGenerated: true,
        isPublic: false,
        version,
        storageKey: uploaded.publicId,
        resourceType: uploaded.resourceType,
        createdById: user.id,
      },
      include: documentInclude,
    });
    // Le numéro n'est retenu qu'une fois la facture archivée : un envoi qui
    // échoue ne laisse pas de trou dans la numérotation.
    // Avec le numéro, l'événement comptable de la facture (client au débit, produit et TVA au crédit) ; une facture
    // régénérée à un autre prix refait l'écriture, au même prix elle ne change rien.
    await this.prisma.$transaction(async (tx) => {
      if (!mission.factureReference) {
        await tx.missionVerification.update({
          where: { id: missionId },
          data: { factureReference, factureEmiseLe: dateFacture },
        });
      }
      await deposerVersion(
        tx,
        {
          source: 'facture_mission',
          sourceId: missionId,
          date: mission.factureReference ? new Date() : dateFacture,
          libelle: `Facture ${factureReference}`,
          montant: convenu,
        },
        'emission',
        { siMontantChange: true },
      );
    });
    return document;
  }

  /**
   * Le contenu d'une pièce, pour l'afficher dans le back-office (Word, PDF, image) sans quitter l'application. Mêmes
   * droits que la liste des pièces : la mission doit être accessible à la personne.
   */
  async contenu(missionId: string, documentId: string, user: DemarchesUser) {
    await this.access.ensureAccessible(missionId, user);
    const document = await this.prisma.documentMission.findFirst({
      where: { id: documentId, missionId },
      select: { title: true, type: true, storageKey: true, resourceType: true },
    });
    if (!document) throw new NotFoundException('Pièce introuvable');
    const fichier = await this.cloudinary.contenu(
      document.storageKey,
      document.resourceType,
      false,
    );
    if (!fichier) {
      throw new NotFoundException(
        'Le fichier n’a pas pu être récupéré auprès du stockage. Réessayez dans un instant.',
      );
    }
    return { ...fichier, titre: document.title ?? document.type };
  }

  /** Rend une pièce visible (ou non) dans l'espace client. */
  async setVisibility(
    missionId: string,
    documentId: string,
    isPublic: boolean,
    user: DemarchesUser,
  ) {
    await this.access.ensureAccessible(missionId, user);
    const document = await this.prisma.documentMission.findFirst({
      where: { id: documentId, missionId },
      select: { id: true },
    });
    if (!document) throw new NotFoundException('Document introuvable');
    return this.prisma.documentMission.update({
      where: { id: documentId },
      data: { isPublic },
      include: documentInclude,
    });
  }

  async removeDocument(
    missionId: string,
    documentId: string,
    user: DemarchesUser,
  ) {
    await this.access.ensureAccessible(missionId, user);
    const document = await this.prisma.documentMission.findFirst({
      where: { id: documentId, missionId },
    });
    if (!document) throw new NotFoundException('Document introuvable');
    await this.cloudinary.destroy(
      document.storageKey,
      document.resourceType,
      false,
    );
    await this.prisma.documentMission.delete({ where: { id: documentId } });
  }

  private companyInfo() {
    return this.company.getSociete();
  }
}
