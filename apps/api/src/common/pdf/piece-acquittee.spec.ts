import { amountInWords } from './montant-lettres';
import {
  modeDansPhrase,
  montantFcfa,
  phraseArretee,
  renderPieceAcquittee,
  type PieceAcquittee,
} from './piece-acquittee';
import { renderMissionFacture } from '../../modules/demarches/mission-facture-renderer';
import { descriptionDossier } from '../../modules/demarches/demarches-documents.service';
import { syntheseReglement } from '../../modules/demarches/mission-paiements';

const societe = {
  name: 'MTM Immobilier',
  tagline: 'Immobilier',
  adresse: 'Rond-point Malibu (VDN 3), Dakar, Sénégal',
  telephone: '77 490 02 02',
  email: 'contact@mtm.test',
};

/** Le texte des lignes du PDF (chaque ligne est un « BT … Td (texte) Tj ET »). */
function texteDuPdf(pdf: Buffer): string {
  const brut = pdf.toString('latin1');
  return [...brut.matchAll(/ Td \(((?:\\.|[^\\)])*)\) Tj ET/g)]
    .map((m) => m[1].replace(/\\(.)/g, '$1'))
    .join('\n');
}

describe('pièces de paiement (modèle de la facture acquittée)', () => {
  it('arrête la somme en toutes lettres, intégralement reçue en espèces', () => {
    expect(
      phraseArretee({
        piece: 'facture',
        montant: 110000,
        recu: 110000,
        mode: 'especes',
      }),
    ).toBe(
      'Arrêtée la présente facture à la somme de cent dix mille francs CFA (110 000 FCFA), intégralement reçue en espèces.',
    );
  });

  it('dit ce qui a été reçu quand la facture n’est pas soldée', () => {
    expect(
      phraseArretee({
        piece: 'facture',
        montant: 250000,
        recu: 200000,
        mode: 'virement',
      }),
    ).toBe(
      'Arrêtée la présente facture à la somme de deux cent cinquante mille francs CFA (250 000 FCFA), dont 200 000 FCFA reçus à ce jour.',
    );
  });

  it('accorde le reçu au masculin et la quittance au féminin', () => {
    expect(phraseArretee({ piece: 'recu', montant: 1000, recu: 1000 })).toMatch(
      /^Arrêté le présent reçu/,
    );
    expect(
      phraseArretee({ piece: 'quittance', montant: 1000, recu: 1000 }),
    ).toMatch(/^Arrêtée la présente quittance/);
  });

  it('écrit les montants et les modes de paiement comme sur la pièce papier', () => {
    expect(montantFcfa(110000)).toBe('110 000 FCFA');
    expect(modeDansPhrase('especes')).toBe('en espèces');
    expect(modeDansPhrase('wave')).toBe('par Wave');
    expect(modeDansPhrase(null)).toBe('');
  });

  it('produit une page avec l’en-tête, les totaux et le cadre des signatures', () => {
    const piece: PieceAcquittee = {
      company: societe,
      titreDocument: 'Test',
      activite: 'Prestations immobilières – Vérification foncière',
      titre: 'FACTURE ACQUITTÉE',
      numero: { libelle: 'N° de facture', valeur: 'MTM/VF/2026/014' },
      dateEmission: new Date('2026-11-22T10:00:00Z'),
      destinataire: {
        libelle: 'Facturé à',
        nom: 'Mouhamadou Lamine Ndiaye',
        lignes: ['Résidence : Italie'],
      },
      objet: {
        titre: 'Objet de la prestation',
        texte: 'Vérification d’un dossier foncier.',
      },
      lignes: [
        {
          designation: 'Prestation forfaitaire',
          quantite: 1,
          prixUnitaire: 110000,
        },
      ],
      totaux: { total: 110000, recu: 110000, reste: 0 },
      reglement: {
        mode: 'especes',
        dateReception: new Date('2026-11-19T10:00:00Z'),
        statut: 'intégralement réglée',
      },
      arretee:
        'Arrêtée la présente facture à la somme de cent dix mille francs CFA (110 000 FCFA).',
      signatures: { client: 'Le Client', mtm: 'Pour MTM IMMOBILIER' },
      pied: 'Facture MTM/VF/2026/014',
    };
    const texte = texteDuPdf(renderPieceAcquittee(piece));
    for (const attendu of [
      'MTM IMMOBILIER',
      'PRESTATIONS IMMOBILI',
      'FACTURE ACQUITT',
      'N° de facture : MTM/VF/2026/014',
      'mission : 22 novembre 2026',
      'Facturé à',
      'TOTAL TTC : 110 000 FCFA',
      'Montant reçu : 110 000 FCFA',
      'PAYER : 0 FCFA',
      'Mode de paiement : espèces.',
      'Date de réception : 19 novembre 2026.',
      'Nom, qualité, signature et cachet :',
    ]) {
      expect(texte.replace(/’/g, '')).toContain(attendu.replace(/’/g, ''));
    }
  });
});

describe('facture de mission', () => {
  const base = {
    reference: 'MTM-FAC-VF-001/2026',
    dateFacture: new Date('2026-11-22T10:00:00Z'),
    referenceDossier: 'MTM-VF-001/2026',
    company: societe,
    client: {
      nom: 'Client',
      dateNaissance: null,
      lieuNaissance: null,
      telephone: null,
      email: null,
    },
    objet: 'Vérification foncière — Malika',
    designation: 'Prestation forfaitaire',
    responsable: null,
  };

  it('devient « FACTURE ACQUITTÉE » une fois soldée', () => {
    const paiements = [
      {
        datePaiement: new Date('2026-11-19'),
        montantEnvoye: 110000,
        frais: 0,
        montantNet: 110000,
        mode: 'especes',
        reference: null,
      },
    ];
    const texte = texteDuPdf(
      renderMissionFacture({
        ...base,
        paiements,
        synthese: syntheseReglement(110000, paiements),
      }),
    );
    expect(texte).toContain('FACTURE ACQUITT');
    expect(texte).toContain('PAYER : 0 FCFA');
  });

  it('reste « FACTURE » avec le reste à payer tant qu’elle n’est pas soldée', () => {
    const paiements = [
      {
        datePaiement: new Date('2026-11-19'),
        montantEnvoye: 50000,
        frais: 0,
        montantNet: 50000,
        mode: 'wave',
        reference: null,
      },
    ];
    const texte = texteDuPdf(
      renderMissionFacture({
        ...base,
        paiements,
        synthese: syntheseReglement(110000, paiements),
      }),
    );
    expect(texte).not.toContain('FACTURE ACQUITT');
    expect(texte).toContain('PAYER : 60 000 FCFA');
  });

  it('ne répète pas un lieu déjà contenu dans la localisation', () => {
    expect(
      descriptionDossier({
        typeVerification: 'verification_fonciere',
        quartier: 'Tivaouane Peulh',
        localisation: 'Yeumbeul Nord – Malika – Tivaouane Peulh',
        commune: 'Malika',
      }),
    ).toBe(
      'Vérification physique et administrative d’un dossier foncier situé à Yeumbeul Nord – Malika – Tivaouane Peulh.',
    );
  });

  it('décrit le dossier avec seulement ce qui est renseigné', () => {
    expect(
      descriptionDossier({
        typeVerification: 'verification_fonciere',
        localisation: 'Malika',
        commune: null,
        lot: 'GBL/12',
        superficieAnnoncee: 150,
        referenceFoncier: 'TF n° 14140/DP',
      }),
    ).toBe(
      'Vérification physique et administrative d’un dossier foncier situé à Malika, concernant la parcelle identifiée dans les pièces communiquées comme lot GBL/12, d’une superficie de 150 m², rattachée au TF n° 14140/DP.',
    );
    expect(
      descriptionDossier({
        typeVerification: 'verification_fonciere',
        localisation: null,
        commune: null,
      }),
    ).toBeNull();
  });
});

describe('montants en toutes lettres', () => {
  it.each([
    [110000, 'cent dix mille francs CFA'],
    [2000000, 'deux millions de francs CFA'],
    [2500000, 'deux millions cinq cent mille francs CFA'],
    [80000, 'quatre-vingt mille francs CFA'],
    [200, 'deux cents francs CFA'],
    [200000000, 'deux cents millions de francs CFA'],
    [71, 'soixante et onze francs CFA'],
  ])('%i → %s', (montant, attendu) => {
    expect(amountInWords(montant)).toBe(attendu);
  });
});
