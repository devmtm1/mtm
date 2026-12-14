import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateTerrainDto } from './update-terrain.dto';

async function erreursPosition(latitude: number, longitude: number) {
  const dto = plainToInstance(UpdateTerrainDto, { latitude, longitude });
  const erreurs = await validate(dto);
  return erreurs.map((erreur) => erreur.property);
}

describe('position d’un terrain', () => {
  it('accepte un point au Sénégal', async () => {
    expect(await erreursPosition(14.55, -17.1)).toEqual([]);
    expect(await erreursPosition(12.56, -16.27)).toEqual([]); // Ziguinchor
  });

  it('refuse une longitude sans son signe moins, qui placerait le terrain au Tchad', async () => {
    expect(await erreursPosition(14.55, 17.1)).toEqual(['longitude']);
  });

  it('refuse une latitude et une longitude inversées', async () => {
    expect(await erreursPosition(-17.1, 14.55)).toEqual([
      'latitude',
      'longitude',
    ]);
  });
});
