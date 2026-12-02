import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { CloudinaryService } from './cloudinary.service';
import { FilesController } from './files.controller';

/** Lecture d'une pièce privée dans le back-office : le lien signé donne le fichier lui-même avec « contenu=1 ». */
describe('FilesController — contenu d’un lien privé', () => {
  const service = new CloudinaryService({
    get: (cle: string) =>
      ({
        STOCKAGE_FICTIF: 'true',
        CLOUDINARY_API_SECRET: 'secret-de-test',
        API_PUBLIC_URL: 'http://localhost:3000/api',
      })[cle],
  } as unknown as ConfigService);
  const controleur = new FilesController(service);
  const reponse = () => {
    const res = {
      setHeader: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      redirect: jest.fn(),
    };
    return res;
  };

  it('renvoie le fichier, avec son type, pour un lien valide', async () => {
    const word = Buffer.from('PK protocole');
    const envoye = await service.upload(
      {
        buffer: word,
        mimetype:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        originalname: 'protocole.docx',
        size: word.length,
      } as Express.Multer.File,
      'demarches/m1/protocoles',
      false,
    );
    const params = new URL(envoye.secureUrl).searchParams;
    const res = reponse();
    await controleur.privateFile(
      params.get('key') ?? undefined,
      params.get('rt') ?? undefined,
      params.get('exp') ?? undefined,
      params.get('sig') ?? undefined,
      '1',
      res as unknown as Response,
    );
    expect(res.send).toHaveBeenCalledWith(word);
    expect(res.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('refuse un lien dont la signature a été modifiée', async () => {
    const exp = String(Math.floor(Date.now() / 1000) + 600);
    await expect(
      controleur.privateFile(
        'demarches/m1/x',
        'raw',
        exp,
        'fausse-signature',
        '1',
        reponse() as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
