import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../modules/auth/decorators/public.decorator';
import { CloudinaryService } from './cloudinary.service';

/**
 * Point d'entrée des liens de documents privés produits par
 * `CloudinaryService.url()` : vérifie la signature et la date d'expiration,
 * puis redirige vers un téléchargement Cloudinary de courte durée. Public
 * car ouvert dans un nouvel onglet (sans en-tête d'authentification) ; la
 * signature HMAC tient lieu d'autorisation. Avec `contenu=1`, renvoie le
 * fichier lui-même (lecture dans le back-office) plutôt qu'une redirection.
 */
@ApiExcludeController()
@Controller('files')
export class FilesController {
  constructor(private readonly cloudinary: CloudinaryService) {}

  @Public()
  @Get('private')
  async privateFile(
    @Query('key') key: string | undefined,
    @Query('rt') resourceType: string | undefined,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Query('contenu') contenu: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const expires = Number(exp);
    if (!key || !resourceType || !sig || !Number.isFinite(expires)) {
      throw new BadRequestException('Lien de document incomplet');
    }
    // « contenu=1 » : le fichier lui-même, pour que le back-office l'affiche dans sa propre page (Word, PDF, image)
    // au lieu de renvoyer vers un téléchargement. Même signature, donc mêmes droits que le lien.
    if (contenu === '1') {
      this.cloudinary.verifierLienPrive(key, resourceType, expires, sig);
      const fichier = await this.cloudinary.contenu(key, resourceType, false);
      if (!fichier) {
        throw new NotFoundException(
          'Le fichier n’a pas pu être récupéré auprès du stockage. Réessayez dans un instant.',
        );
      }
      res
        .setHeader('Content-Type', fichier.type)
        .setHeader('Content-Disposition', 'inline')
        .setHeader('Cache-Control', 'private, no-store')
        .send(fichier.buffer);
      return;
    }
    const target = await this.cloudinary.resolvePrivateLink(
      key,
      resourceType,
      expires,
      sig,
    );
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, target);
  }
}
