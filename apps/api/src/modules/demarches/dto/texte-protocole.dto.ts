import { ArrayMaxSize, ArrayMinSize, IsArray } from 'class-validator';

/**
 * Le texte modifié d'un protocole : la liste de ses blocs (titres, paragraphes, listes, tableaux). Leur contenu est
 * vérifié par le service (`validerBlocsProtocole`), qui connaît la forme de chaque bloc.
 */
export class TexteProtocoleDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(600)
  blocs!: unknown[];
}
