import { ConflictException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CloudinaryService } from '../../common/storage/cloudinary.service';
import { createPrismaMock } from '../../../test/helpers/prisma-mock';
import { createCloudinaryMock } from '../../../test/helpers/cloudinary-mock';
import { SettingsService } from '../settings/settings.service';
import { ConstructionAccessService } from './construction-access.service';
import { ConstructionOptionsService } from './construction-options.service';
import {
  ProjetsConstructionService,
  raisonDeGarderLeChantier,
} from './projets.service';

describe('ProjetsConstructionService — suppression d’un chantier', () => {
  const directeur = {
    id: 'u-dg',
    roles: ['direction'],
    permissions: ['construction:supprimer'],
  };

  let prismaMock: ReturnType<typeof createPrismaMock>;
  let projets: ProjetsConstructionService;

  beforeEach(() => {
    prismaMock = createPrismaMock();
    const prisma = prismaMock as unknown as PrismaService;
    const cloudinary = createCloudinaryMock(
      'chantiers/ch-1',
    ) as unknown as CloudinaryService;
    projets = new ProjetsConstructionService(
      prisma,
      new ConstructionAccessService(prisma),
      new ConstructionOptionsService(new SettingsService(prisma)),
      cloudinary,
    );
    prismaMock.projetConstruction.findFirst.mockResolvedValue({ id: 'ch-1' });
    prismaMock.projetConstruction.delete.mockResolvedValue({ id: 'ch-1' });
  });

  const compter = (depenses: number, paiements: number) => {
    prismaMock.depenseChantier.count.mockResolvedValue(depenses);
    prismaMock.paiementChantier.count.mockResolvedValue(paiements);
  };

  it('refuse de supprimer un chantier dont un paiement du client est validé', async () => {
    compter(0, 1);

    await expect(projets.remove('ch-1', directeur)).rejects.toThrow(
      ConflictException,
    );
    // Le paiement partirait avec le chantier : son écriture resterait sans origine.
    expect(prismaMock.projetConstruction.delete).not.toHaveBeenCalled();
    expect(prismaMock.paiementChantier.count).toHaveBeenCalledWith({
      where: { projetId: 'ch-1', statut: 'valide' },
    });
  });

  it('refuse toujours de supprimer un chantier aux dépenses validées', async () => {
    compter(2, 0);

    await expect(projets.remove('ch-1', directeur)).rejects.toThrow(
      /2 dépenses validées/,
    );
    expect(prismaMock.projetConstruction.delete).not.toHaveBeenCalled();
  });

  it('supprime un chantier sans opération validée, après avoir verrouillé ses opérations', async () => {
    compter(0, 0);

    await projets.remove('ch-1', directeur);

    // Le chantier, ses dépenses et ses paiements : une validation en cours ne passe pas entre le contrôle et
    // l'effacement.
    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(3);
    expect(prismaMock.projetConstruction.delete).toHaveBeenCalledWith({
      where: { id: 'ch-1' },
    });
  });

  it('dit pourquoi le chantier reste', () => {
    expect(raisonDeGarderLeChantier({ depenses: 0, paiements: 0 })).toBeNull();
    expect(raisonDeGarderLeChantier({ depenses: 1, paiements: 3 })).toBe(
      'Ce chantier porte une dépense validée et 3 paiements du client validés, déjà en comptabilité : il s’archive (statut « abandonné »), il ne se supprime pas',
    );
  });
});
