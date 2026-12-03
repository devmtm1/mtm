import { BadRequestException } from '@nestjs/common';
import { createDemarchesTestContext } from './demarches.test-support';

describe('DemarchesDocumentsService — rapport de vérification', () => {
  const responsable = {
    id: 'u-dem',
    roles: ['responsable_demarches'],
    permissions: [],
  };

  let prismaMock: ReturnType<typeof createDemarchesTestContext>['prismaMock'];
  let documents: ReturnType<typeof createDemarchesTestContext>['documents'];

  const missionComplete = {
    id: 'm1',
    referenceInterne: 'V-2026-0001',
    typeVerification: 'verification_fonciere',
    objectif: 'Vérifier avant achat depuis la France',
    localisation: 'Mbour, quartier Golf',
    region: 'Thiès',
    commune: 'Mbour',
    latitude: 14.42,
    longitude: -16.96,
    piecesFournies: 'Copie du titre foncier',
    dateDemande: new Date('2026-09-01'),
    decision: 'favorable',
    conclusion: 'Le terrain correspond aux informations fournies.',
    reserves: null,
    recommandation: 'Achat possible sous réserve du bornage.',
    montantDevis: 150000,
    fraisEtude: 25000,
    montantPaye: 150000,
    faisabiliteConclusion: 'favorable',
    faisabiliteNotes: null,
    prospect: {
      nom: 'Diallo',
      prenom: 'Awa',
      email: 'awa@example.com',
      telephone: '+221771112233',
      dateNaissance: new Date('1974-11-03'),
      lieuNaissance: 'Pikine',
      typePieceIdentite: 'cni_cedeao',
    },
    paiements: [
      {
        datePaiement: new Date('2026-10-02T17:08:00Z'),
        montantEnvoye: 100000,
        frais: 990,
        montantNet: 99010,
        mode: 'mobile_money',
        reference: 'T_AAA',
      },
    ],
    documents: [],
    terrain: null,
    responsable: { firstName: 'Moussa', lastName: 'Fall' },
    etapes: [
      {
        type: 'verification_physique',
        titre: 'Visite du terrain',
        observations: 'Parcelle libre de toute occupation.',
        dateVisite: new Date('2026-09-10'),
        latitude: 14.42,
        longitude: -16.96,
        accesDescription: 'Piste latéritique praticable',
        environnement: 'Zone résidentielle en construction',
        conformiteApparente: 'conforme',
        personnesPresentes: 'Négociateur et promoteur du site',
        administration: null,
        interlocuteur: null,
        resultat: null,
        realiseePar: { firstName: 'Moussa', lastName: 'Fall' },
        realiseeLe: new Date('2026-09-10'),
      },
      {
        type: 'verification_administrative',
        titre: 'Consultation du service des Domaines',
        observations: 'Titre confirmé, aucune opposition enregistrée.',
        dateVisite: null,
        latitude: null,
        longitude: null,
        accesDescription: null,
        environnement: null,
        conformiteApparente: null,
        personnesPresentes: null,
        administration: 'service_domaines',
        interlocuteur: 'M. Sarr',
        resultat: 'confirme',
        realiseePar: { firstName: 'Moussa', lastName: 'Fall' },
        realiseeLe: new Date('2026-09-12'),
      },
    ],
  };

  beforeEach(() => {
    ({ prismaMock, documents } = createDemarchesTestContext());
    prismaMock.systemSetting.findUnique.mockResolvedValue(null);
    prismaMock.missionVerification.findFirst.mockResolvedValue({ id: 'm1' });
    prismaMock.contentBlock.findMany.mockResolvedValue([]);
    prismaMock.systemSetting.findMany.mockResolvedValue([]);
  });

  it('génère un rapport PDF publié et daté', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue(
      missionComplete,
    );
    prismaMock.documentMission.count.mockResolvedValue(0);
    prismaMock.documentMission.create.mockResolvedValue({
      id: 'd1',
      version: 1,
    });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });

    await documents.generateReport('m1', responsable);

    const data = prismaMock.documentMission.create.mock.calls[0][0].data;
    expect(data.type).toBe('rapport');
    expect(data.isGenerated).toBe(true);
    // Le rapport est le livrable du client : publié d'office.
    expect(data.isPublic).toBe(true);
    expect(data.version).toBe(1);
    // La mission passe à l'étape rapport et garde la date de remise.
    const miseAJour = prismaMock.missionVerification.update.mock.calls[0][0];
    expect(miseAJour.data.statut).toBe('rapport');
    expect(miseAJour.data.dateRapport).toBeInstanceOf(Date);
  });

  it('génère et archive le protocole de prestation', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      protocoleReference: 'MTM-PRO-VF-001/2026',
      protocoleEmisLe: new Date('2026-09-01'),
      natureBien: 'terrain',
      departement: 'Thiès',
      quartier: 'Golf',
      lot: 'Lot 12',
      parcelle: 'Parcelle 34',
      superficieAnnoncee: 300,
      referenceFoncier: 'Titre foncier n° 12345',
      vendeurDeclare: 'Société Exemple',
      dateVisitePrevue: new Date('2026-09-10'),
      heureVisite: '09:30',
      lieuRdv: 'Rond-point Mbour',
      contactSite: 'M. Ndiaye 771112233',
      montantDevis: 250000,
      paiements: [
        {
          datePaiement: new Date('2026-09-02T10:00:00Z'),
          montantEnvoye: 100000,
          frais: 0,
          montantNet: 100000,
          mode: 'mobile_money',
          reference: 'WAVE-TEST-1',
        },
      ],
      dateDebutRecherche: new Date('2026-09-11'),
      dateRemiseRapport: new Date('2026-09-16'),
      prospect: {
        ...missionComplete.prospect,
        adresse: 'Pikine, Dakar',
        nationalite: 'Sénégalaise',
        typePieceIdentite: 'cni_cedeao',
        numeroPieceIdentite: '1234567890',
        pieceValiditeLe: new Date('2030-01-01'),
      },
    });
    prismaMock.systemSetting.findUnique.mockResolvedValue(null);
    prismaMock.documentMission.count.mockResolvedValue(0);
    prismaMock.documentMission.create.mockResolvedValue({
      id: 'p1',
      version: 1,
    });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });

    await documents.generateProtocol('m1', responsable);

    expect(
      prismaMock.documentMission.create.mock.calls[0][0].data,
    ).toMatchObject({
      missionId: 'm1',
      type: 'protocole',
      title: 'Protocole MTM-PRO-VF-001/2026 — document n° 1',
      isGenerated: true,
      isPublic: false,
      version: 1,
    });
    const envoi = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[0][0] as { buffer: Buffer };
    const contenu = envoi.buffer.toString('latin1');
    expect(envoi.buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(contenu).toContain('PROTOCOLE D');
    expect(contenu).toContain('Article 9');
    // Le règlement vient des paiements enregistrés (comme la facture) et la personne à contacter du formulaire.
    expect(contenu).toContain('WAVE-TEST-1');
    expect(contenu).toContain('M. Ndiaye 771112233');
    expect(
      prismaMock.missionVerification.findUnique.mock.calls[0][0].include,
    ).toMatchObject({ paiements: { orderBy: { datePaiement: 'asc' } } });

    // La même pièce en Word, modifiable, interne, sans compter comme une nouvelle version.
    const word = prismaMock.documentMission.create.mock.calls[1][0].data;
    expect(word).toMatchObject({
      type: 'protocole_word',
      isGenerated: true,
      isPublic: false,
      version: 1,
    });
    expect(word.title).toContain('(Word modifiable)');
    const envoiWord = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[1][0] as {
      buffer: Buffer;
      mimetype: string;
      originalname: string;
    };
    // Un .docx est une archive ZIP (« PK »).
    expect(envoiWord.buffer.subarray(0, 2).toString()).toBe('PK');
    expect(envoiWord.mimetype).toBe(
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
    expect(envoiWord.originalname).toMatch(/^protocole-.+-v1\.docx$/);
    // La numérotation des versions ne compte que les PDF du protocole.
    expect(
      prismaMock.documentMission.count.mock.calls[0][0].where,
    ).toMatchObject({ type: 'protocole' });
  });

  it('reprend le texte modifié à la main et refuse un texte mal formé', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      montantDevis: 250000,
      paiements: [],
      protocoleReference: 'MTM-PRO-VF-001/2026',
      protocoleEmisLe: new Date('2026-11-30'),
      protocoleTexte: [
        { type: 'titre', texte: 'PROTOCOLE D’ACCORD' },
        { type: 'texte', texte: 'Clause ajoutée dans le back-office.' },
      ],
    });
    prismaMock.systemSetting.findUnique.mockResolvedValue(null);
    prismaMock.documentMission.count.mockResolvedValue(1);
    prismaMock.documentMission.create.mockResolvedValue({
      id: 'p2',
      version: 2,
    });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });

    await documents.generateProtocol('m1', responsable);
    const envoi = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[0][0] as { buffer: Buffer };
    expect(envoi.buffer.toString('latin1')).toContain('Clause ajout');

    await expect(
      documents.enregistrerTexteProtocole(
        'm1',
        [{ type: 'inconnu' }],
        responsable,
      ),
    ).rejects.toThrow('Bloc 1 : type inconnu.');
  });

  it('produit un PDF exploitable, avec la décision en clair', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue(
      missionComplete,
    );
    prismaMock.documentMission.count.mockResolvedValue(0);
    prismaMock.documentMission.create.mockResolvedValue({ id: 'd1' });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });

    await documents.generateReport('m1', responsable);

    const envoi = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[0][0] as { buffer: Buffer };
    const contenu = envoi.buffer.toString('latin1');
    expect(envoi.buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(contenu).toContain('FAVORABLE');
  });

  it('annexe les photos de la visite et indique le solde', async () => {
    // JPEG minimal : en-tête SOI + SOF0 (400 × 300, 3 composantes) + EOI.
    const jpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, 0x03,
      0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9,
    ]);
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      documents: [
        { storageKey: 'p1', title: 'Vue générale du site', isPublic: false },
        { storageKey: 'p2', title: 'Photo introuvable', isPublic: false },
      ],
    });
    prismaMock.documentMission.count.mockResolvedValue(0);
    prismaMock.documentMission.create.mockResolvedValue({ id: 'd1' });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });
    const stockage = (
      documents as unknown as { cloudinary: { downloadJpeg: jest.Mock } }
    ).cloudinary;
    // La seconde photo est introuvable : le rapport se génère sans elle.
    stockage.downloadJpeg
      .mockResolvedValueOnce(jpeg)
      .mockResolvedValueOnce(null);

    await documents.generateReport('m1', responsable);

    const envoi = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[0][0] as { buffer: Buffer };
    const contenu = envoi.buffer.toString('latin1');
    expect(contenu).toContain('/Filter /DCTDecode');
    // Une photo + le logo, écrit une seule fois malgré l'en-tête et le pied de chaque page.
    expect(contenu.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(contenu).toContain('Reportage photographique');
    expect(contenu).toContain('Personnes pr');
    // 150 000 convenus, 100 000 envoyés : il reste 50 000.
    expect(contenu).toContain('Solde restant');
  });

  it('génère le rapport sans photos quand on les décline', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      documents: undefined,
    });
    prismaMock.documentMission.count.mockResolvedValue(0);
    prismaMock.documentMission.create.mockResolvedValue({ id: 'd1' });
    prismaMock.missionVerification.update.mockResolvedValue({ id: 'm1' });

    await documents.generateReport('m1', responsable, false);

    // La requête ne réclame pas les photos et rien n'est téléchargé.
    expect(
      prismaMock.missionVerification.findUnique.mock.calls[0][0].include,
    ).not.toHaveProperty('documents');
    const stockage = (
      documents as unknown as { cloudinary: { downloadJpeg: jest.Mock } }
    ).cloudinary;
    expect(stockage.downloadJpeg).not.toHaveBeenCalled();
    const envoi = (
      documents as unknown as { cloudinary: { upload: jest.Mock } }
    ).cloudinary.upload.mock.calls[0][0] as { buffer: Buffer };
    expect(envoi.buffer.toString('latin1')).not.toContain(
      'Reportage photographique',
    );
  });

  it('refuse de générer un rapport sans décision', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      decision: null,
    });

    await expect(documents.generateReport('m1', responsable)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuse de générer un rapport sans aucun constat', async () => {
    prismaMock.missionVerification.findUnique.mockResolvedValue({
      ...missionComplete,
      etapes: [],
    });

    await expect(documents.generateReport('m1', responsable)).rejects.toThrow(
      /sans constat/,
    );
  });
});

describe('DemarchesDocumentsService — pièces rattachées à un constat', () => {
  const responsable = {
    id: 'u-dem',
    roles: ['responsable_demarches'],
    permissions: [],
  };
  const photo = {
    originalname: 'terrain.jpg',
    mimetype: 'image/jpeg',
    size: 120_000,
    // En-tête JPEG : la validation des pièces vérifie la signature du fichier.
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  } as Express.Multer.File;

  let prismaMock: ReturnType<typeof createDemarchesTestContext>['prismaMock'];
  let documents: ReturnType<typeof createDemarchesTestContext>['documents'];

  beforeEach(() => {
    ({ prismaMock, documents } = createDemarchesTestContext());
    prismaMock.systemSetting.findUnique.mockResolvedValue(null);
    prismaMock.missionVerification.findFirst.mockResolvedValue({ id: 'm1' });
    prismaMock.documentMission.create.mockResolvedValue({ id: 'd1' });
  });

  it('rattache la photo au constat de visite', async () => {
    prismaMock.etapeMission.findFirst.mockResolvedValue({ id: 'e1' });

    await documents.addDocument(
      'm1',
      { type: 'photo_visite', etapeId: 'e1' },
      photo,
      responsable,
    );

    // Le constat cherché doit appartenir à la mission, pas seulement exister.
    expect(prismaMock.etapeMission.findFirst.mock.calls[0][0].where).toEqual({
      id: 'e1',
      missionId: 'm1',
    });
    expect(
      prismaMock.documentMission.create.mock.calls[0][0].data.etapeId,
    ).toBe('e1');
  });

  it('refuse un constat qui appartient à une autre mission', async () => {
    prismaMock.etapeMission.findFirst.mockResolvedValue(null);

    await expect(
      documents.addDocument(
        'm1',
        { type: 'photo_visite', etapeId: 'e-ailleurs' },
        photo,
        responsable,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prismaMock.documentMission.create).not.toHaveBeenCalled();
  });

  it('accepte une pièce du dossier sans constat', async () => {
    await documents.addDocument(
      'm1',
      { type: 'piece_fournie' },
      {
        originalname: 'titre.pdf',
        mimetype: 'application/pdf',
        size: 80_000,
        buffer: Buffer.from('%PDF-1.4'),
      } as Express.Multer.File,
      responsable,
    );

    expect(prismaMock.etapeMission.findFirst).not.toHaveBeenCalled();
    expect(
      prismaMock.documentMission.create.mock.calls[0][0].data.etapeId,
    ).toBeNull();
  });
});
