import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { RecusClientService, pieceRecu } from './recus-client.service';

const societe = {
  name: 'MTM Immobilier',
  tagline: 'Immobilier',
  adresse: 'Dakar',
  telephone: '+221 77 000 00 00',
  email: 'contact@mtm.test',
};

function montage(opts: {
  user?: Record<string, unknown> | null;
  paiement?: unknown;
}) {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(opts.user ?? null) },
    paiement: {
      findFirst: jest.fn().mockResolvedValue(opts.paiement ?? null),
      aggregate: jest.fn().mockResolvedValue({ _sum: { montant: 5000000 } }),
    },
    paiementLoyer: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const service = new RecusClientService(
    prisma as never,
    { getSociete: jest.fn().mockResolvedValue(societe) } as never,
  );
  return { service, prisma };
}

describe('RecusClientService', () => {
  it('refuse un compte qui n’est pas rattaché à un client', async () => {
    const { service } = montage({ user: { clientProspectId: null } });
    await expect(service.recuVente('u', 'p')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('ne cherche que les paiements validés du dossier du client : sinon « introuvable »', async () => {
    const { service, prisma } = montage({ user: { clientProspectId: 'pr-1' } });
    await expect(service.recuVente('u', 'p')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.paiement.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'p',
      statut: 'valide',
      dossierVente: { prospectId: 'pr-1' },
    });
  });

  it('délivre un PDF pour un paiement validé de ce client', async () => {
    const { service } = montage({
      user: { clientProspectId: 'pr-1' },
      paiement: {
        id: 'abcdef12-0000',
        montant: 5000000,
        datePaiement: new Date('2026-11-05'),
        mode: 'acompte',
        reference: 'RES-1',
        dossierVenteId: 'd1',
        dossierVente: {
          referenceInterne: 'DV-1',
          prixVente: 49000000,
          terrain: { nom: 'Terrain Bambilor', commune: 'Bambilor' },
          prospect: { nom: 'Thiam', prenom: 'Sokhna' },
        },
      },
    });
    const pdf = await service.recuVente('u', 'abcdef12-0000');
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  });
});

describe('pieceRecu', () => {
  const recu = {
    numero: 'R1',
    date: new Date('2026-11-05'),
    montant: 250000,
    mode: 'wave',
    reference: 'W-123',
    objet: 'Loyer de novembre 2026.',
    activite: 'Gestion locative',
    client: 'Aminata Diallo',
    libelleClient: 'Le Locataire',
    designation: 'Loyer de novembre 2026',
    total: 300000,
    cumul: 250000,
    libelleTotal: 'LOYER DÛ',
  };

  it('suit le modèle de la facture acquittée : titre, numéro, totaux et somme en toutes lettres', () => {
    const piece = pieceRecu(recu, societe);
    expect(piece.titre).toBe('REÇU DE PAIEMENT');
    expect(piece.numero).toEqual({ libelle: 'N° de reçu', valeur: 'R1' });
    expect(piece.totaux).toEqual({
      total: 300000,
      recu: 250000,
      reste: 50000,
      libelleTotal: 'LOYER DÛ',
    });
    expect(piece.arretee).toBe(
      'Arrêté le présent reçu à la somme de deux cent cinquante mille francs CFA (250 000 FCFA), intégralement reçue par Wave.',
    );
    expect(piece.reglement.statut).toContain('reste à payer 50 000 FCFA');
  });

  it('dit que le montant dû est réglé quand plus rien ne reste', () => {
    const piece = pieceRecu({ ...recu, cumul: 300000 }, societe);
    expect(piece.totaux.reste).toBe(0);
    expect(piece.reglement.statut).toContain('intégralement réglé');
  });
});
