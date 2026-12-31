import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CooperativeDemandesService,
  celluleCsv,
} from './cooperative-demandes.service';
import { renderFicheTerrain } from './cooperative-fiche-pdf';
import { montantFcfa } from './cooperative-libelles';
import { CooperativeService } from './cooperative.service';

const attendre = () => new Promise((resolve) => setImmediate(resolve));

function demandes() {
  const prisma = {
    cooperativeOffer: { findFirst: jest.fn(), findUnique: jest.fn() },
    cooperativeRequest: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    cooperativeClic: { create: jest.fn() },
    contentBlock: { findUnique: jest.fn().mockResolvedValue(null) },
  };
  const mail = { send: jest.fn().mockResolvedValue(true) };
  const equipe = { notify: jest.fn().mockResolvedValue(undefined) };
  const notifications = { alerter: jest.fn().mockResolvedValue(1) };
  const service = new CooperativeDemandesService(
    prisma as never,
    mail as never,
    equipe as never,
    notifications as never,
  );
  return { service, prisma, mail, equipe, notifications };
}

const formulaire = {
  nomCooperative: 'Coopérative des enseignants',
  nomRepresentant: 'Awa Diop',
  fonction: 'Présidente',
  telephone: '+221 77 000 00 00',
  email: 'Awa@Exemple.sn',
  nombreMembres: 120,
  budgetParMembre: 4000000,
  typeTitre: 'bail',
  consentement: true as const,
};

const enregistree = {
  id: 'd1',
  ...formulaire,
  email: 'awa@exemple.sn',
  region: null,
  nombreParcelles: null,
  superficieSouhaitee: null,
  delai: null,
  informations: null,
  statut: 'nouvelle',
  noteInterne: null,
  offerId: null,
  offer: null,
  createdAt: new Date('2026-12-30T10:00:00Z'),
};

describe('CooperativeDemandesService.creer', () => {
  it('enregistre la demande, prévient l’équipe et accuse réception au demandeur', async () => {
    const { service, prisma, mail, equipe, notifications } = demandes();
    prisma.cooperativeRequest.create.mockResolvedValue(enregistree);

    const resultat = await service.creer({ ...formulaire });
    await attendre();

    expect(resultat.enregistre).toBe(true);
    expect(prisma.cooperativeRequest.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'awa@exemple.sn',
          consentementLe: expect.any(Date),
          offerId: null,
        }),
      }),
    );
    expect(equipe.notify).toHaveBeenCalledWith(
      'Demande de partenariat — Coopérative des enseignants',
      expect.arrayContaining(['Budget par membre : 4 000 000 FCFA']),
    );
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'awa@exemple.sn' }),
    );
    expect(notifications.alerter).toHaveBeenCalledWith(
      'contact:modifier',
      expect.objectContaining({ type: 'demande_cooperative' }),
    );
  });

  it('écrit à l’adresse désignée par MTM quand elle est renseignée', async () => {
    const { service, prisma, mail, equipe } = demandes();
    prisma.contentBlock.findUnique.mockResolvedValue({
      content: ' cooperatives@mtm.sn ',
      isActive: true,
    });
    prisma.cooperativeRequest.create.mockResolvedValue(enregistree);

    await service.creer({ ...formulaire });
    await attendre();

    expect(equipe.notify).not.toHaveBeenCalled();
    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'cooperatives@mtm.sn' }),
    );
  });

  it('ignore sans le dire une demande de robot (champ piège rempli)', async () => {
    const { service, prisma } = demandes();
    const resultat = await service.creer({
      ...formulaire,
      siteWeb: 'http://spam',
    });
    expect(resultat.enregistre).toBe(false);
    expect(prisma.cooperativeRequest.create).not.toHaveBeenCalled();
  });

  it('refuse une demande sur un terrain qui n’est pas publié', async () => {
    const { service, prisma } = demandes();
    prisma.cooperativeOffer.findFirst.mockResolvedValue(null);
    await expect(
      service.creer({
        ...formulaire,
        offerId: '7f1b8a52-6f4e-4d0e-9a59-1d3c2b4a5e6f',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('garde la demande même si l’e-mail ne part pas', async () => {
    const { service, prisma, mail } = demandes();
    mail.send.mockRejectedValue(new Error('SMTP indisponible'));
    prisma.cooperativeRequest.create.mockResolvedValue(enregistree);
    await expect(service.creer({ ...formulaire })).resolves.toEqual(
      expect.objectContaining({ enregistre: true }),
    );
    await attendre();
  });
});

describe('CooperativeDemandesService.exporterCsv', () => {
  it('produit un fichier lisible par Excel en français', async () => {
    const { service, prisma } = demandes();
    prisma.cooperativeRequest.findMany.mockResolvedValue([
      {
        ...enregistree,
        informations: 'Terrain proche ; route goudronnée',
        budgetParMembre: 4000000,
      },
    ]);
    const csv = await service.exporterCsv({});
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const [entetes, ligne] = csv.slice(1).split('\r\n');
    expect(entetes.split(';')).toContain('Coopérative');
    expect(ligne).toContain('Nouvelle');
    expect(ligne).toContain('"Terrain proche ; route goudronnée"');
    expect(ligne).toContain('+221 77 000 00 00');
  });

  it('neutralise une formule mais garde un numéro de téléphone', () => {
    expect(celluleCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celluleCsv('+221 77 000 00 00')).toBe('+221 77 000 00 00');
  });
});

function contenus() {
  const prisma = {
    cooperativeOffer: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    cooperativeProject: { findUnique: jest.fn(), create: jest.fn() },
    cooperativeMedia: { create: jest.fn() },
  };
  const cloudinary = {
    url: jest.fn(
      (cle: string) => `https://res.cloudinary.com/demo/image/upload/${cle}`,
    ),
    upload: jest.fn(),
    destroy: jest.fn(),
  };
  const service = new CooperativeService(prisma as never, cloudinary as never);
  return { service, prisma, cloudinary };
}

const redacteur = {
  id: 'u1',
  roles: ['commercial'],
  permissions: ['content:creer'],
};
const publieur = {
  id: 'u2',
  roles: ['commercial'],
  permissions: ['content:creer', 'content:publier'],
};

describe('CooperativeService', () => {
  it('ne montre au public que les terrains publiés sous Titre Foncier ou Bail', async () => {
    const { service, prisma } = contenus();
    prisma.cooperativeOffer.findMany.mockResolvedValue([
      {
        id: 'o1',
        slug: 'diender',
        nom: 'Diender',
        region: 'Thiès',
        localisation: null,
        superficieParcelle: 300,
        superficieTotale: null,
        typeDocument: 'bail',
        prixIndicatif: '3500000',
        nombreParcelles: 40,
        modalitesPaiement: null,
        description: null,
        statut: 'disponible',
        medias: [
          {
            id: 'm1',
            storageKey: 'mtm/cooperative/a',
            resourceType: 'image',
            legende: null,
          },
        ],
      },
    ]);

    const [terrain] = await service.terrainsPublics();

    expect(prisma.cooperativeOffer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          typeDocument: { in: ['titre_foncier', 'bail'] },
        },
      }),
    );
    expect(terrain.prixIndicatif).toBe(3500000);
    expect(terrain.coverUrl).toContain('mtm/cooperative/a');
    expect(terrain).not.toHaveProperty('isActive');
  });

  it('un rédacteur sans droit de publication crée une fiche non publiée', async () => {
    const { service, prisma } = contenus();
    prisma.cooperativeOffer.findUnique.mockResolvedValue(null);
    prisma.cooperativeOffer.create.mockImplementation(({ data }) => data);

    const brouillon = await service.creerTerrain(
      {
        nom: 'Ndayane – Petite Côte',
        region: 'Thiès',
        superficieParcelle: 300,
        typeDocument: 'titre_foncier',
        isActive: true,
      },
      redacteur,
    );
    const publie = await service.creerTerrain(
      {
        nom: 'Ndayane – Petite Côte',
        region: 'Thiès',
        superficieParcelle: 300,
        typeDocument: 'titre_foncier',
        isActive: true,
      },
      publieur,
    );

    expect(brouillon).toEqual(
      expect.objectContaining({ isActive: false, slug: 'ndayane-petite-cote' }),
    );
    expect(publie).toEqual(expect.objectContaining({ isActive: true }));
  });

  it('donne une adresse distincte à deux terrains du même nom', async () => {
    const { service, prisma } = contenus();
    prisma.cooperativeOffer.findUnique
      .mockResolvedValueOnce({ id: 'existant' })
      .mockResolvedValueOnce(null);
    prisma.cooperativeOffer.create.mockImplementation(({ data }) => data);
    const offre = await service.creerTerrain(
      {
        nom: 'Kounoune',
        region: 'Dakar',
        superficieParcelle: 225,
        typeDocument: 'bail',
      },
      publieur,
    );
    expect(offre.slug).toBe('kounoune-2');
  });

  it('limite la galerie à dix photos', async () => {
    const { service, prisma } = contenus();
    prisma.cooperativeProject.findUnique.mockResolvedValue({
      id: 'p1',
      medias: Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, ordre: i })),
    });
    const photo = {
      buffer: Buffer.from('x'),
      mimetype: 'image/jpeg',
      size: 10,
    } as Express.Multer.File;
    await expect(
      service.ajouterPhotos({ projectId: 'p1' }, [photo, photo]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Fiche PDF d’un terrain', () => {
  it('produit un PDF, prix « sur demande » quand il n’est pas renseigné', () => {
    const pdf = renderFicheTerrain(
      {
        nom: 'Yenne Ndoukhoura',
        region: 'Dakar',
        localisation: 'Yenne',
        superficieParcelle: 150,
        superficieTotale: null,
        typeDocument: 'titre_foncier',
        prixIndicatif: null,
        nombreParcelles: 12,
        modalitesPaiement: null,
        description: 'Site viabilisé, accès par la route nationale.',
        statut: 'disponible',
        lien: 'https://www.mtm-immobilier.com/cooperative-habitat/terrains/yenne-ndoukhoura',
      },
      {
        name: 'MTM Immobilier',
        tagline: '',
        adresse: 'Dakar',
        telephone: '+221 33 000 00 00',
        email: 'contact@mtm.sn',
      },
      null,
    );
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('Sur demande');
  });

  it('écrit les montants à la française', () => {
    expect(montantFcfa(5500000)).toBe('5 500 000 FCFA');
  });
});
