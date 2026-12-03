import {
  VERSION_MODELE_PROTOCOLE,
  presentationClient,
  presentationPrestataire,
  actualiserEnteteProtocole,
  blocsProtocole,
  renderMissionProtocol,
  renderMissionProtocolDocx,
  statutPaiementProtocole,
  validerBlocsProtocole,
  type MissionProtocolData,
} from './mission-protocol-renderer';

const company = {
  name: 'MTM Immobilier',
  tagline: 'Cabinet foncier',
  adresse: 'Rond-point Malibu (VDN 3), Dakar',
  telephone: '+221 77 000 00 00',
  email: 'contact@mtm.sn',
  raisonSociale: 'MTM IMMOBILIER SUARL',
  rccm: 'SN.DKR.2026.B.00000',
  ninea: '0000000',
} as MissionProtocolData['company'];

const client: MissionProtocolData['client'] = {
  nom: 'Awa Diop',
  dateNaissance: new Date('1990-05-02'),
  lieuNaissance: 'Dakar',
  nationalite: 'Sénégalaise',
  adresse: 'Pikine, Dakar',
  telephone: '77 123 45 67',
  email: 'awa@example.com',
  pieceType: 'cni_cedeao',
  pieceNumero: '1234567890123',
  pieceDelivreeLe: null,
  pieceExpireLe: new Date('2030-01-01'),
};

const vide = {
  typeVerification: 'verification_fonciere',
  objectif: null,
  localisation: null,
  region: null,
  commune: null,
  departement: null,
  quartier: null,
  lot: null,
  parcelle: null,
  natureBien: null,
  superficieAnnoncee: null,
  referenceFoncier: null,
  vendeurDeclare: null,
  latitude: null,
  longitude: null,
  dateVisitePrevue: null,
  heureVisite: null,
  lieuRdv: null,
  contactSite: null,
  dateDebutRecherche: null,
  dateRemiseRapport: null,
} satisfies MissionProtocolData['mission'];

function donnees(
  surcharge: Partial<MissionProtocolData> = {},
): MissionProtocolData {
  return {
    reference: 'MTM-PRO-VF-014/2026',
    issuedAt: new Date('2026-11-30'),
    version: 1,
    company,
    mission: vide,
    reglement: {
      montantConvenu: 250_000,
      totalEnvoye: 100_000,
      solde: 150_000,
      statut: 'partiel',
      nombrePaiements: 1,
      dernierPaiement: {
        date: new Date('2026-11-29T15:20:00Z'),
        mode: 'mobile_money',
        reference: 'WAVE-8841',
      },
    },
    client,
    terrain: null,
    responsable: 'Fatou Diop',
    villeEmission: 'Dakar',
    ...surcharge,
  };
}

/** Le texte écrit dans le PDF, lignes rejointes : les opérateurs « (…) Tj » dans l'ordre du document. */
function texteDuPdf(pdf: Buffer): string {
  const brut = pdf.toString('latin1');
  // Une ligne de texte s'écrit « BT … Td (texte) Tj ET » : on ne lit que celles-là, pas les images ni les flux binaires.
  const morceaux = [...brut.matchAll(/ Td \(((?:\\.|[^\\)])*)\) Tj ET/g)].map(
    (m) =>
      m[1]
        .replace(/\\([0-7]{3})/g, (_, octal: string) =>
          String.fromCharCode(Number.parseInt(octal, 8)),
        )
        .replace(/\\([()\\])/g, '$1'),
  );
  return morceaux.join(' ').replace(/\s+/g, ' ');
}

describe('Protocole de vérification foncière — texte du modèle', () => {
  it('reprend les 15 articles, les signatures et l’annexe du modèle', () => {
    const texte = texteDuPdf(renderMissionProtocol(donnees()));
    for (let n = 1; n <= 15; n++) expect(texte).toContain(`Article ${n} `);
    expect(texte).toContain('Signatures');
    expect(texte).toContain('Check-list des pièces');
  });

  it('garde les clauses qui protègent le client, que la première version avait coupées', () => {
    const texte = texteDuPdf(renderMissionProtocol(donnees()));
    // Article 5 : l'autorisation d'utiliser les pièces, limitée à la mission.
    expect(texte).toContain('exclusivement pour');
    // Article 7 : annulation avant exécution, droit applicable, reconnaissance de la clause.
    expect(texte).toContain('décompte des diligences');
    expect(texte).toContain('dispositions légales impératives');
    expect(texte).toContain('avoir pris connaissance de cette clause');
    // Article 9, 13, 15 : conclusions limitées, délais des administrations, deux exemplaires.
    expect(texte).toContain('Les conclusions sont limitées');
    expect(texte).toContain('administrations ne sont pas garantis');
    expect(texte).toContain('deux exemplaires');
  });

  it('s’étend sur plusieurs pages numérotées, sans titre seul en bas de page', () => {
    const pdf = renderMissionProtocol(donnees());
    const texte = texteDuPdf(pdf);
    const total = Number(texte.match(/page 1\/(\d+)/)?.[1]);
    expect(total).toBeGreaterThanOrEqual(5);
    for (let page = 1; page <= total; page++)
      expect(texte).toContain(`page ${page}/${total}`);
    expect(texte).toContain(`modèle ${VERSION_MODELE_PROTOCOLE}`);
  });

  it('n’imprime aucune valeur vide : ni crochet de modèle, ni « undefined », ni case illisible', () => {
    const texte = texteDuPdf(
      renderMissionProtocol(
        donnees({
          client: {
            ...client,
            dateNaissance: null,
            lieuNaissance: null,
            adresse: null,
            pieceNumero: null,
          },
        }),
      ),
    );
    expect(texte).not.toMatch(/\[[A-Z]{3,}/);
    for (const mot of ['undefined', 'null', 'NaN', '☐'])
      expect(texte).not.toContain(mot);
    expect(texte).not.toContain('?');
  });
});

describe('Protocole — règlement', () => {
  it('reprend le règlement des paiements enregistrés, dans les termes du modèle', () => {
    const texte = texteDuPdf(renderMissionProtocol(donnees()));
    expect(texte).toContain('250 000 FCFA');
    expect(texte).toContain('150 000 FCFA');
    expect(texte).toContain('ACOMPTE REÇU');
    expect(texte).toContain('Mobile money');
    expect(texte).toContain('WAVE-8841');
  });

  it.each([
    ['a_facturer', 'NON PAYÉ'],
    ['non_regle', 'NON PAYÉ'],
    ['partiel', 'ACOMPTE REÇU'],
    ['solde', 'INTÉGRALEMENT RÉGLÉ'],
    ['trop_percu', 'INTÉGRALEMENT RÉGLÉ'],
  ] as const)('le statut « %s » s’écrit %s', (statut, attendu) => {
    expect(statutPaiementProtocole(statut)).toBe(attendu);
  });

  it('annonce un prix à fixer et aucun paiement sans inventer de montant', () => {
    const texte = texteDuPdf(
      renderMissionProtocol(
        donnees({
          reglement: {
            montantConvenu: null,
            totalEnvoye: 0,
            solde: null,
            statut: 'a_facturer',
            nombrePaiements: 0,
            dernierPaiement: null,
          },
        }),
      ),
    );
    expect(texte).toContain('fixer');
    expect(texte).toContain('NON PAYÉ');
  });

  it('parle du dernier paiement quand il y en a plusieurs', () => {
    const base = donnees();
    const texte = texteDuPdf(
      renderMissionProtocol(
        donnees({ reglement: { ...base.reglement, nombrePaiements: 2 } }),
      ),
    );
    expect(texte).toContain('du dernier paiement');
  });
});

describe('Protocole — parties', () => {
  it('présente MTM avec ses mentions légales issues des paramètres, sans les figer', () => {
    const texte = presentationPrestataire(company);
    expect(texte).toContain('MTM IMMOBILIER SUARL');
    expect(texte).toContain('RCCM sous le numéro SN.DKR.2026.B.00000');
    expect(texte).toContain('NINEA 0000000');
    expect(texte).toContain('Rond-point Malibu');
    // Une mention absente des paramètres n'y laisse pas de trou.
    const sansMentions = presentationPrestataire({
      ...company,
      rccm: undefined,
      ninea: undefined,
    });
    expect(sansMentions).not.toContain('RCCM');
    expect(sansMentions).not.toContain('NINEA');
    expect(sansMentions).toContain('ci-après dénommée « le Prestataire »');
  });

  it('n’ajoute pas la forme juridique quand la raison sociale la contient déjà', () => {
    const texte = presentationPrestataire({
      ...company,
      formeJuridique: 'SUARL',
    });
    expect(texte.match(/SUARL/g)).toHaveLength(1);
  });

  it('écrit la validité de la pièce et omet ce que la fiche ne contient pas', () => {
    const complet = presentationClient(client);
    expect(complet).toContain('carte d’identité CEDEAO n° 1234567890123');
    expect(complet).toContain('valable jusqu’au');
    const partiel = presentationClient({
      ...client,
      dateNaissance: null,
      lieuNaissance: null,
      nationalite: null,
      pieceNumero: null,
      adresse: null,
    });
    expect(partiel).toBe(
      'Awa Diop, téléphone 77 123 45 67, e-mail awa@example.com, ci-après dénommé(e) « le Client ».',
    );
  });
});

describe('Protocole — article 4', () => {
  it('reprend la personne à contacter sur le site, ou l’annonce à communiquer', () => {
    const avec = texteDuPdf(
      renderMissionProtocol(
        donnees({
          mission: { ...vide, contactSite: 'M. Ndiaye — 77 111 22 33' },
        }),
      ),
    );
    expect(avec).toContain('M. Ndiaye');
    const sans = texteDuPdf(renderMissionProtocol(donnees()));
    expect(sans).toContain('communiquer');
  });
});

describe('protocole modifié dans le back-office', () => {
  it('rejouer les blocs redonne exactement le même protocole', () => {
    const data = donnees();
    const original = texteDuPdf(renderMissionProtocol(data));
    const rejoue = texteDuPdf(
      renderMissionProtocol(data, blocsProtocole(data)),
    );
    expect(rejoue).toBe(original);
  });

  it('reprend une modification dans le PDF et dans le Word', async () => {
    const data = donnees();
    const blocs = blocsProtocole(data);
    const index = blocs.findIndex((b) => b.type === 'texte');
    blocs[index] = {
      type: 'texte',
      texte: 'Clause particulière ajoutée par MTM.',
    };

    expect(texteDuPdf(renderMissionProtocol(data, blocs))).toContain(
      'Clause particulière ajoutée par MTM.',
    );
    const word = await renderMissionProtocolDocx(data, blocs);
    // Le texte d'un .docx est compressé : on vérifie le contenu de l'archive.
    const JSZip = (await import('jszip')).default;
    const document = await (
      await JSZip.loadAsync(word)
    )
      .file('word/document.xml')!
      .async('string');
    expect(document).toContain('Clause particulière ajoutée par MTM.');
  });

  it('accepte les blocs du protocole et refuse un contenu mal formé', () => {
    const blocs = blocsProtocole(donnees());
    expect('blocs' in validerBlocsProtocole(blocs)).toBe(true);
    expect(validerBlocsProtocole([])).toEqual({
      erreur: 'Le protocole est vide.',
    });
    expect(validerBlocsProtocole([{ type: 'script', texte: 'x' }])).toEqual({
      erreur: 'Bloc 1 : type inconnu.',
    });
    expect(
      validerBlocsProtocole([
        {
          type: 'tableau',
          colonnes: [{ label: 'A', width: 100 }],
          lignes: [['a', 'b']],
        },
      ]),
    ).toEqual({ erreur: 'Bloc 1 : chaque ligne doit avoir 1 cases.' });
    expect(
      validerBlocsProtocole([{ type: 'texte', texte: 'x'.repeat(9000) }]),
    ).toEqual({ erreur: 'Bloc 1 : texte trop long.' });
  });
});

describe('en-tête d’un protocole modifié', () => {
  it('reprend la référence, la date et le numéro de la version en cours', () => {
    const blocs = blocsProtocole(donnees({ version: 2 }));
    const aJour = actualiserEnteteProtocole(blocs, donnees({ version: 5 }));
    const entete = aJour.find(
      (b) =>
        b.type === 'tableau' &&
        b.colonnes[0].label === 'Référence du protocole',
    );
    expect(entete?.type === 'tableau' && entete.lignes[0][2]).toContain(
      'Document n° 5',
    );
    // Le reste du texte, lui, n'est pas touché.
    expect(aJour.filter((b) => b.type === 'texte')).toEqual(
      blocs.filter((b) => b.type === 'texte'),
    );
  });
});
