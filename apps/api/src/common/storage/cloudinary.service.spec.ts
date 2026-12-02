import { ConfigService } from '@nestjs/config';
import {
  CloudinaryService,
  typeDuFichier,
  typeParContenu,
} from './cloudinary.service';

/**
 * Construction des liens publics : le format et la compression sont laissés
 * à Cloudinary pour les images (gros gain de poids), mais jamais imposés à
 * une vidéo ou à un document.
 */
describe('CloudinaryService — liens publics', () => {
  const config = {
    get: (cle: string) =>
      ({
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'cle',
        CLOUDINARY_API_SECRET: 'secret',
      })[cle],
  } as unknown as ConfigService;

  const service = new CloudinaryService(config);

  it('demande le format et la qualité automatiques pour une image', () => {
    const url = service.url('mtm-prod/terrains/t1/media/photo', 'image', true);

    expect(url).toContain('f_auto');
    expect(url).toContain('q_auto');
    expect(url.startsWith('https://')).toBe(true);
  });

  it('laisse une vidéo intacte', () => {
    const url = service.url('mtm-prod/terrains/t1/media/visite', 'video', true);

    expect(url).not.toContain('f_auto');
    expect(url).not.toContain('q_auto');
  });
});

describe('CloudinaryService — contenu des pièces affichées dans le back-office', () => {
  it('reconnaît le type par l’extension, Cloudinary répondant souvent « octet-stream »', () => {
    expect(
      typeDuFichier(
        'demarches/m1/protocoles/protocole-v1_abc.docx',
        'application/octet-stream',
      ),
    ).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(typeDuFichier('demarches/m1/x.PDF', null)).toBe('application/pdf');
    expect(
      typeDuFichier('demarches/m1/photo', 'image/jpeg; charset=binary'),
    ).toBe('image/jpeg');
    expect(typeDuFichier('demarches/m1/inconnu', null)).toBe(
      'application/octet-stream',
    );
  });

  it('relit en local un fichier du stockage fictif, avec son type', async () => {
    const service = new CloudinaryService({
      get: (cle: string) => (cle === 'STOCKAGE_FICTIF' ? 'true' : undefined),
    } as unknown as ConfigService);
    const word = Buffer.from('PK contenu word');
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
    const contenu = await service.contenu(
      envoye.publicId,
      envoye.resourceType,
      false,
    );
    expect(contenu?.buffer.equals(word)).toBe(true);
    expect(contenu?.type).toContain('wordprocessingml');
    expect(await service.contenu('inconnu', 'raw', false)).toBeNull();
  });
});

describe('type d’un fichier sans extension (envoi par flux vers Cloudinary)', () => {
  it('reconnaît un Word, un PDF, une image et un ancien .doc à leur contenu', () => {
    expect(
      typeParContenu(
        Buffer.from('PK....[Content_Types].xml...word/document.xml'),
      ),
    ).toContain('wordprocessingml');
    expect(typeParContenu(Buffer.from('%PDF-1.4'))).toBe('application/pdf');
    expect(typeParContenu(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    expect(
      typeParContenu(
        Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
      ),
    ).toBe('application/msword');
    expect(typeParContenu(Buffer.from('texte'))).toBeNull();
  });

  it('préfère le contenu à « application/octet-stream » quand l’identifiant n’a pas d’extension', () => {
    expect(
      typeDuFichier(
        'mtm-prod/demarches/m1/protocoles/xk2j9s',
        'application/octet-stream',
        Buffer.from('PKword/document.xml'),
      ),
    ).toContain('wordprocessingml');
  });
});
