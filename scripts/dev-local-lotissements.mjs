/**
 * Lotissements et programmes de démonstration (environnement local jetable).
 *
 * Écrit directement dans la base fictive de `npm run dev:local` : trois lotissements publics (avec photos, plan de masse,
 * catégories de lots, lots libres, réservés et vendus) et un programme interne (groupe d'inscrits, jamais sur le site).
 * Les images viennent du compte public de démonstration de Cloudinary ; les noms, prix et descriptions sont fictifs.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);

/** Photos du compte de démonstration Cloudinary (identifiants publics). */
const PHOTOS = ['landscape', 'docs/beach', 'beach'];
const PLAN = 'docs/house';

/**
 * [référence, type, nom, région, commune, détail, statut juridique, description, prix de base, modalité, moratoire (mois),
 *  acompte, publié, catégories [nom, superficie, prix, nombre de lots], disponibles, réservés]. Le reste des lots est vendu.
 */
const GROUPES = [
  [
    'P-2026-0101', 'lotissement', 'Cité Teranga', 'Thiès', 'Sébikotane', 'À 5 minutes de la sortie d’autoroute',
    'Titre foncier',
    'Parcelles de 150 à 200 m² dans un lotissement clôturé, voirie tracée, eau et électricité en bordure de lot. Chaque acquéreur reçoit son titre foncier individuel.',
    6_500_000, 'Moratoire', 12, 1_000_000, true,
    [['Standard', 150, 6_500_000, 16], ['Angle', 200, 8_000_000, 4], ['Façade route', 200, 9_500_000, 4]],
    14, 5,
  ],
  [
    'P-2026-0102', 'lotissement', 'Les Jardins de Saly', 'Thiès', 'Saly', 'À 10 minutes de la plage',
    'Bail',
    'Terrains de 300 m² dans un quartier résidentiel calme, proches des commerces et de la corniche. Idéal pour construire une villa ou un petit immeuble de rapport.',
    14_000_000, 'Cash', null, null, true,
    [['Jardin', 300, 14_000_000, 12], ['Bord de route', 300, 16_000_000, 6]],
    11, 4,
  ],
  [
    'P-2026-0103', 'lotissement', 'Diamniadio Extension', 'Dakar', 'Diamniadio', 'Près du pôle urbain',
    'Délibération',
    'Dernière tranche d’un lotissement très demandé : 250 m² par lot, titre contrôlé par nos équipes. Il ne reste que quelques lots.',
    9_500_000, 'Moratoire', 6, 1_500_000, true,
    [['Standard', 250, 9_500_000, 30]],
    4, 6,
  ],
  [
    'P-2026-0104', 'programme', 'Programme Almadies 2026', 'Dakar', 'Almadies', 'Groupe d’inscrits',
    'Titre foncier',
    'Programme interne : chaque inscrit a son terrain et le règle selon les modalités convenues. Non annoncé sur le site.',
    5_000_000, 'Moratoire', 24, 500_000, false,
    [['Terrain', 200, 5_000_000, 12]],
    3, 4,
  ],
];

async function connecter(urlBase) {
  const { default: pgLib } = await import(pathToFileURL(require.resolve('pg', { paths: [process.cwd()] })).href);
  const client = new pgLib.Client({ connectionString: urlBase });
  await client.connect();
  return client;
}

/**
 * Crée les lotissements et le programme de démonstration.
 * `nettoyer` supprime d'abord tous les groupes existants (base jetable seulement).
 */
export async function peuplerLotissements({ urlBase, nettoyer = false }) {
  const bd = await connecter(urlBase);
  let lots = 0;
  let images = 0;
  try {
    if (nettoyer) {
      await bd.query('DELETE FROM terrains WHERE "programmeId" IS NOT NULL');
      await bd.query('DELETE FROM programmes_lotissement');
    }
    for (const [i, g] of GROUPES.entries()) {
      const [reference, type, nom, region, commune, detail, juridique, description, prixBase, modalite, moratoire, acompte, publie, categories, disponibles, reserves] = g;
      const groupe = await bd.query(
        `INSERT INTO programmes_lotissement
           (id, reference, type, nom, region, commune, "localisationDetail", description, "statutJuridique", "niveauVerification",
            "prixLot", "modalitePaiement", "dureeMoratoireMois", "acompteMontant", "produitDirect", "margeLot", publie, "updatedAt")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, 'Vérifié', $9, $10, $11, $12, true, 500000, $13, now())
         RETURNING id`,
        [reference, type, nom, region, commune, detail, description, juridique, prixBase, modalite, moratoire, acompte, publie],
      );
      const programmeId = groupe.rows[0].id;

      // Photos (la première sert de couverture) et plan de masse : seulement pour ce qui se montre au public.
      if (type === 'lotissement') {
        for (const [rang, cle] of PHOTOS.entries()) {
          await bd.query(
            `INSERT INTO programme_medias (id, "programmeId", type, title, "storageKey", "resourceType", "sortOrder")
             VALUES (gen_random_uuid(), $1, 'photo', $2, $3, 'image', $4)`,
            [programmeId, `${nom} — vue ${rang + 1}`, PHOTOS[(rang + i) % PHOTOS.length], rang],
          );
          images++;
        }
        await bd.query(
          `INSERT INTO programme_medias (id, "programmeId", type, title, "storageKey", "resourceType", "sortOrder")
           VALUES (gen_random_uuid(), $1, 'plan', 'Plan de masse', $2, 'image', 10)`,
          [programmeId, PLAN],
        );
        images++;
      }

      // Catégories, puis lots numérotés A-01, A-02… répartis dans les catégories.
      const total = categories.reduce((somme, c) => somme + c[3], 0);
      let numero = 0;
      for (const [nomCategorie, superficie, prix, nombre] of categories) {
        const categorie = await bd.query(
          `INSERT INTO categories_lot (id, "programmeId", nom, "prixPublic", "modalitePaiement", "dureeMoratoireMois", "acompteMontant", "updatedAt")
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now()) RETURNING id`,
          [programmeId, nomCategorie, prix, modalite, moratoire, acompte],
        );
        for (let k = 0; k < nombre; k++) {
          numero++;
          // Les derniers lots sont vendus, les précédents réservés, les premiers libres : un état réaliste.
          const rang = numero - 1;
          const statut = rang < disponibles ? 'Disponible' : rang < disponibles + reserves ? 'Réservé' : 'Vendu';
          const numeroLot = `A-${String(numero).padStart(2, '0')}`;
          await bd.query(
            `INSERT INTO terrains
               (id, "referenceInterne", nom, "numeroLot", "programmeId", "categorieLotId", superficie, "uniteSuperficie", "prixPublic",
                "statutJuridique", "niveauVerification", "statutCommercial", region, commune, "typeBien", "produitDirect", marge,
                "modalitePaiement", "dureeMoratoireMois", "acompteMontant", "updatedAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'm²', $7, $8, 'Vérifié', $9, $10, $11, 'terrain', true, 500000,
                     $12, $13, $14, now())`,
            [
              `T-2026-L${i + 1}${String(numero).padStart(2, '0')}`,
              `${nom} — lot ${numeroLot}`,
              numeroLot,
              programmeId,
              categorie.rows[0].id,
              superficie,
              prix,
              juridique,
              statut,
              region,
              commune,
              modalite,
              moratoire,
              acompte,
            ],
          );
          lots++;
        }
      }
      if (numero !== total) throw new Error(`Lots mal comptés pour ${nom}`);
    }
  } finally {
    await bd.end();
  }
  return { groupes: `${GROUPES.length} (3 lotissements, 1 programme)`, lots: `${lots} lots`, images: `${images} images` };
}
