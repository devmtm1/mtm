import { A4, PdfDocument, wrapText } from '../../common/pdf/pdf-document';
import { ligneLegale, type Societe } from '../../common/pdf/societe';
import { DocxDocument } from '../../common/docx/docx-document';
import { formatDate, formatMoney } from '../ventes/vente-document-renderer';
import { formatDateHeure, modeLibelle } from './mission-facture-renderer';
import type { StatutReglement } from './mission-paiements';
import {
  ACCENT,
  CONTENT_WIDTH,
  MARGIN,
  NAVY,
  NAVY_DARK,
  drawEntete,
  drawPied,
  drawTable,
  paragraphe,
  sectionTitle,
  type Cursor,
  type Page,
  type TableColumn,
} from './mission-pdf-kit';

/** Version du texte du protocole : à augmenter quand le modèle change, pour retrouver quel texte le client a signé. */
export const VERSION_MODELE_PROTOCOLE = '1.0';

export interface MissionProtocolData {
  reference: string;
  issuedAt: Date;
  /** Numéro de génération de ce document (une régénération crée une nouvelle version traçable). */
  version: number;
  company: Societe;
  mission: {
    typeVerification: string;
    objectif: string | null;
    localisation: string | null;
    region: string | null;
    commune: string | null;
    departement: string | null;
    quartier: string | null;
    lot: string | null;
    parcelle: string | null;
    natureBien: string | null;
    superficieAnnoncee: number | null;
    referenceFoncier: string | null;
    vendeurDeclare: string | null;
    latitude: number | null;
    longitude: number | null;
    dateVisitePrevue: Date | null;
    heureVisite: string | null;
    lieuRdv: string | null;
    contactSite: string | null;
    dateDebutRecherche: Date | null;
    dateRemiseRapport: Date | null;
  };
  /** Règlement tel qu'il ressort des paiements enregistrés : le même calcul que la facture. */
  reglement: {
    montantConvenu: number | null;
    totalEnvoye: number;
    solde: number | null;
    statut: StatutReglement;
    nombrePaiements: number;
    dernierPaiement: {
      date: Date;
      mode: string;
      reference: string | null;
    } | null;
  };
  client: {
    nom: string;
    dateNaissance: Date | null;
    lieuNaissance: string | null;
    nationalite: string | null;
    adresse: string | null;
    telephone: string | null;
    email: string | null;
    pieceType: string | null;
    pieceNumero: string | null;
    pieceDelivreeLe: Date | null;
    pieceExpireLe: Date | null;
  };
  terrain: {
    nom: string;
    referenceInterne: string | null;
  } | null;
  responsable: string | null;
  villeEmission: string;
}

const pieces = (piece: string | null): string =>
  piece
    ? ((
        {
          cni_cedeao: 'une carte d’identité CEDEAO',
          passeport: 'un passeport',
          permis: 'un permis de conduire',
          autre: 'une pièce d’identité',
        } as Record<string, string>
      )[piece] ?? 'une pièce d’identité')
    : 'une pièce d’identité';

/** Case à cocher : le PDF (Helvetica, WinAnsi) ne sait pas écrire « ☐ ». */
const CASE = '[    ]';
const BAS_DE_PAGE = 90;
const HAUTEUR_LIGNE = 9.5 * 1.5;

/** Statut de règlement, dans les termes du modèle de protocole. */
export function statutPaiementProtocole(statut: StatutReglement): string {
  switch (statut) {
    case 'partiel':
      return 'ACOMPTE REÇU';
    case 'solde':
    case 'trop_percu':
      return 'INTÉGRALEMENT RÉGLÉ';
    default:
      return 'NON PAYÉ';
  }
}

/**
 * Le Prestataire, tel que le modèle le présente, avec ce que contiennent les paramètres de l'entreprise : rien n'est figé dans
 * le document, et une mention absente (RCCM, NINEA…) n'y laisse pas de trou.
 */
export function presentationPrestataire(company: Societe): string {
  const nom = company.raisonSociale?.trim() || company.name;
  const forme =
    company.formeJuridique &&
    !nom.toLowerCase().includes(company.formeJuridique.toLowerCase())
      ? `, ${company.formeJuridique}`
      : '';
  const morceaux = [
    `${nom}${forme}, exerçant notamment une activité de cabinet foncier`,
  ];
  if (company.adresse?.trim())
    morceaux.push(
      `dont le siège est situé à l’adresse suivante : ${company.adresse.trim()}`,
    );
  if (company.rccm?.trim())
    morceaux.push(`immatriculée au RCCM sous le numéro ${company.rccm.trim()}`);
  if (company.ninea?.trim())
    morceaux.push(`identifiée sous le NINEA ${company.ninea.trim()}`);
  morceaux.push(
    'représentée par son Directeur Général ou toute personne dûment habilitée, ci-après dénommée « le Prestataire »',
  );
  return `${morceaux.join(', ')}.`;
}

/** Le Client, sans trou : une information absente de la fiche n'est tout simplement pas écrite. */
export function presentationClient(
  client: MissionProtocolData['client'],
): string {
  const naissance = [
    client.dateNaissance ? `le ${formatDate(client.dateNaissance)}` : '',
    client.lieuNaissance ? `à ${client.lieuNaissance}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const piece = client.pieceNumero
    ? [
        `titulaire de ${pieces(client.pieceType)} n° ${client.pieceNumero}`,
        client.pieceDelivreeLe
          ? `délivrée le ${formatDate(client.pieceDelivreeLe)}`
          : '',
        client.pieceExpireLe
          ? `valable jusqu’au ${formatDate(client.pieceExpireLe)}`
          : '',
      ]
        .filter(Boolean)
        .join(', ')
    : '';
  const morceaux = [
    client.nom,
    naissance ? `né(e) ${naissance}` : '',
    client.nationalite ? `de nationalité ${client.nationalite}` : '',
    piece,
    client.adresse ? `domicilié(e) à ${client.adresse}` : '',
    client.telephone ? `téléphone ${client.telephone}` : '',
    client.email ? `e-mail ${client.email}` : '',
    'ci-après dénommé(e) « le Client »',
  ].filter(Boolean);
  return `${morceaux.join(', ')}.`;
}

/**
 * Ce qu'on sait écrire d'un protocole, quel que soit le format : le PDF officiel et le Word que l'équipe peut modifier
 * partagent ce texte, ils ne peuvent donc pas diverger.
 */
export interface RedacteurProtocole {
  titre(texte: string): void;
  sousTitre(texte: string): void;
  /** Un titre d'article ; `hauteurMini` : place à garder avec lui en bas de page (PDF). */
  article(titre: string, hauteurMini?: number): void;
  texte(contenu: string, gras?: boolean): void;
  puces(elements: string[]): void;
  tableau(colonnes: TableColumn[], lignes: string[][], titre?: string): void;
}

/** Le texte du protocole, article par article. */
export function redigerProtocole(
  data: MissionProtocolData,
  ecrire: RedacteurProtocole,
): void {
  const tableDeuxColonnes = (
    titre: string,
    lignes: string[][],
    droite: 'left' | 'right' = 'left',
  ): void =>
    ecrire.tableau(
      [
        { label: 'Élément', width: 190 },
        { label: 'Information', width: CONTENT_WIDTH - 190, align: droite },
      ],
      lignes,
      titre,
    );

  // ---------------------------------------------------------------- Titre
  ecrire.titre('PROTOCOLE D’ACCORD DE PRESTATION DE SERVICES');
  ecrire.sousTitre('VÉRIFICATION FONCIÈRE — PHYSIQUE ET ADMINISTRATIVE');
  ecrire.tableau(
    [
      { label: 'Référence du protocole', width: 210 },
      { label: 'Date d’émission', width: 190 },
      { label: 'Version', width: CONTENT_WIDTH - 400 },
    ],
    [
      [
        data.reference,
        formatDate(data.issuedAt),
        `Document n° ${data.version} — modèle ${VERSION_MODELE_PROTOCOLE}`,
      ],
    ],
  );

  // ---------------------------------------------------------------- Parties
  ecrire.article('Entre les soussignés');
  ecrire.texte(`1. ${presentationPrestataire(data.company)}`);
  ecrire.texte('ET');
  ecrire.texte(`2. ${presentationClient(data.client)}`);
  ecrire.texte(
    'Le Prestataire et le Client sont ensemble désignés « les Parties ».',
  );

  // ---------------------------------------------------------------- Art. 1
  ecrire.article('Article 1 — Objet et nature de la mission');
  ecrire.texte(
    `Le présent protocole définit les conditions dans lesquelles le Client confie à ${data.company.raisonSociale?.trim() || data.company.name} une mission de vérification foncière physique et administrative portant sur le bien identifié à l’article 2. Cette mission est une prestation de diligences, de constat et de recherche d’informations. Elle a pour finalité de recueillir et confronter les éléments accessibles à la date des vérifications afin d’informer le Client sur la situation apparente du bien et les éventuelles réserves relevées.`,
  );

  // ---------------------------------------------------------------- Art. 2
  const m = data.mission;
  tableDeuxColonnes('Article 2 — Identification et localisation du bien', [
    ['Nature du bien', m.natureBien ?? 'Terrain'],
    ['Bien du catalogue MTM', data.terrain?.nom ?? 'Bien hors catalogue'],
    ['Référence interne', data.terrain?.referenceInterne ?? '—'],
    [
      'Région / Département',
      [m.region, m.departement].filter(Boolean).join(' / ') || '—',
    ],
    ['Commune', m.commune ?? '—'],
    ['Quartier / Localité / Site', m.quartier ?? m.localisation ?? '—'],
    [
      'Lot / Parcelle / Lotissement',
      [m.lot, m.parcelle].filter(Boolean).join(' / ') || '—',
    ],
    [
      'Superficie annoncée',
      m.superficieAnnoncee !== null
        ? `${m.superficieAnnoncee.toLocaleString('fr-FR')} m²`
        : '—',
    ],
    ['Référence foncière', m.referenceFoncier ?? '—'],
    ['Nom du vendeur / détenteur déclaré', m.vendeurDeclare ?? '—'],
    [
      'Coordonnées GPS / plan de situation',
      m.latitude !== null && m.longitude !== null
        ? `${m.latitude}, ${m.longitude}`
        : '—',
    ],
  ]);

  // ---------------------------------------------------------------- Art. 3
  ecrire.article('Article 3 — Détail des vérifications convenues');
  ecrire.texte('A. Vérification physique du bien', true);
  ecrire.puces([
    'Déplacement sur le site et visite physique à la date convenue, sous réserve de l’accessibilité du terrain et des autorisations nécessaires ;',
    'Repérage du bien à partir des indications, plans, coordonnées ou documents remis par le Client ;',
    'Constat visuel de la situation, des accès, de l’occupation apparente, des constructions éventuelles et des limites ou bornes visibles ;',
    'Prises de photographies et/ou vidéos, lorsque les conditions de visite le permettent ;',
    'Rédaction d’un compte rendu des constatations effectuées. Le constat visuel ne constitue pas un bornage officiel ni un relevé topographique certifié.',
  ]);
  ecrire.texte('B. Vérification administrative et documentaire', true);
  ecrire.puces([
    'Réception et examen des pièces foncières et administratives communiquées par le Client ;',
    'Contrôle de cohérence des noms, références, superficies, numéros de parcelle et autres mentions figurant sur les documents disponibles ;',
    'Démarches de renseignement auprès des services fonciers, cadastraux, domaniaux, collectivités territoriales ou autres organismes compétents, dans la mesure où ces informations sont accessibles et où les démarches sont autorisées ;',
    'Vérification, lorsque cela est possible, de la concordance entre les documents présentés et les informations obtenues auprès des services concernés ;',
    'Identification des pièces manquantes, contradictions, réserves ou éléments qui nécessitent une confirmation officielle.',
  ]);
  ecrire.texte(
    'Les vérifications effectivement réalisées, les administrations contactées et les réponses obtenues seront décrites dans le rapport. MTM ne déclarera pas une information « vérifiée » lorsqu’elle n’aura pas pu être confirmée par une source ou une pièce suffisamment fiable.',
  );

  // ---------------------------------------------------------------- Art. 4
  tableDeuxColonnes(
    'Article 4 — Date, organisation et périmètre de l’intervention',
    [
      [
        'Date prévue de visite physique',
        m.dateVisitePrevue ? formatDate(m.dateVisitePrevue) : 'À convenir',
      ],
      [
        'Heure / rendez-vous',
        [m.heureVisite, m.lieuRdv].filter(Boolean).join(' — ') || 'À convenir',
      ],
      [
        'Date de début des démarches administratives',
        m.dateDebutRecherche ? formatDate(m.dateDebutRecherche) : 'À convenir',
      ],
      [
        'Délai prévisionnel de remise du rapport',
        m.dateRemiseRapport ? formatDate(m.dateRemiseRapport) : 'À convenir',
      ],
      ['Intervenant MTM désigné', data.responsable ?? 'À désigner'],
      ['Personne à contacter sur le site', m.contactSite ?? 'À communiquer'],
    ],
  );
  ecrire.texte(
    'Toute modification de date sera communiquée au Client. Le calendrier demeure indicatif lorsque l’intervention dépend de l’accès au site, de la disponibilité d’un interlocuteur ou des délais de réponse des administrations.',
  );

  // ---------------------------------------------------------------- Art. 5
  ecrire.article('Article 5 — Documents et collaboration du Client');
  ecrire.texte(
    'Avant ou au moment de la mission, le Client s’engage à transmettre les documents et renseignements dont il dispose, notamment :',
  );
  ecrire.puces([
    'Une copie lisible de sa pièce d’identité ;',
    'Les documents fonciers disponibles : titre foncier, bail, délibération, NICAD, attestation, plan, extrait ou toute autre pièce utile ;',
    'Les coordonnées précises du bien, un plan de situation ou des coordonnées GPS si disponibles ;',
    'Les coordonnées du vendeur, propriétaire déclaré, détenteur ou mandataire ;',
    'Tout mandat, autorisation ou accord d’accès nécessaire à la visite ou aux demandes d’informations.',
  ]);
  ecrire.texte(
    'Le Client déclare que les documents et renseignements transmis sont, à sa connaissance, exacts, complets et obtenus licitement. Il autorise MTM à utiliser ces éléments exclusivement pour l’exécution de la mission et à les présenter aux administrations ou interlocuteurs compétents lorsque cela est nécessaire.',
  );

  // ---------------------------------------------------------------- Art. 6
  const r = data.reglement;
  const dernier = r.dernierPaiement;
  tableDeuxColonnes(
    'Article 6 — Honoraires, paiement et validation',
    [
      [
        'Montant total de la prestation',
        r.montantConvenu !== null ? formatMoney(r.montantConvenu) : 'À fixer',
      ],
      ['Acompte / montant reçu', formatMoney(r.totalEnvoye)],
      ['Solde restant dû', r.solde !== null ? formatMoney(r.solde) : '—'],
      [
        r.nombrePaiements > 1
          ? 'Date et heure du dernier paiement'
          : 'Date et heure du paiement',
        dernier ? formatDateHeure(dernier.date) : '—',
      ],
      ['Mode de paiement', dernier ? modeLibelle(dernier.mode) : '—'],
      ['Référence de transaction / reçu', dernier?.reference ?? '—'],
      ['Statut', statutPaiementProtocole(r.statut)],
    ],
    'right',
  );
  ecrire.texte(
    'La mission débute après signature du protocole et réception du paiement ou de l’acompte convenu, sauf accord écrit différent. Le reçu ou justificatif de paiement est annexé au dossier du Client.',
  );
  ecrire.texte(
    'Les frais administratifs officiels, frais de déplacement exceptionnels, frais de reproduction, timbres, prestations de tiers et débours non compris dans le forfait ne peuvent être facturés en supplément qu’après information préalable du Client et, lorsque cela est nécessaire, son accord écrit.',
  );

  // ---------------------------------------------------------------- Art. 7
  ecrire.article(
    'Article 7 — Annulation, arrêt de la mission et non-remboursement',
  );
  ecrire.texte(
    'Le Client reconnaît que les honoraires rémunèrent notamment la mobilisation du personnel, le temps de traitement du dossier, la préparation, les déplacements, les visites, les recherches et les démarches administratives.',
  );
  ecrire.texte(
    'Après le commencement effectif de la prestation — notamment dès l’engagement des recherches individualisées, la mobilisation de l’équipe, le déplacement ou la réalisation de la visite — les sommes correspondant aux diligences déjà réalisées et aux frais engagés ou non récupérables sont acquises à MTM et ne sont pas remboursables.',
  );
  ecrire.texte(
    'Lorsque la prestation convenue a été intégralement exécutée, le montant total des honoraires est définitivement acquis au Prestataire et aucun remboursement ne peut être exigé au seul motif que les résultats des vérifications ne correspondent pas aux attentes du Client, qu’une anomalie a été relevée, qu’un document n’a pas pu être obtenu ou que le Client décide de ne pas poursuivre son projet.',
  );
  ecrire.texte(
    'Si la mission est annulée avant tout commencement d’exécution, ou si MTM ne peut exécuter une partie substantielle de la prestation pour une cause qui lui est imputable, les Parties établiront un décompte des diligences réellement accomplies et des frais justifiés ; le solde correspondant à des prestations non exécutées et non engagées sera traité conformément au droit applicable. La présente clause ne prive aucune Partie des droits résultant de dispositions légales impératives.',
  );
  ecrire.texte(
    'Le Client reconnaît avoir pris connaissance de cette clause avant de signer le présent protocole.',
  );

  // ---------------------------------------------------------------- Art. 8
  ecrire.article('Article 8 — Rapport, livrables et réserves');
  ecrire.texte(
    'À l’issue de la mission, MTM remettra au Client un rapport écrit pouvant comprendre, selon les éléments obtenus :',
  );
  ecrire.puces([
    'L’identification du bien et le rappel de la mission ;',
    'La date de visite, les constats physiques et les photographies/vidéos disponibles ;',
    'La liste des documents examinés ;',
    'Les services ou interlocuteurs sollicités et les réponses effectivement obtenues ;',
    'Les concordances, incohérences, réserves, pièces manquantes et limites de vérification ;',
    'Une conclusion de mission formulée selon les éléments effectivement vérifiés : éléments concordants, réserves à lever ou vérification non concluante.',
  ]);
  ecrire.texte(
    'Le rapport est un compte rendu professionnel de diligences. Il ne remplace pas un certificat, état de droits réels, attestation ou décision délivré par une administration compétente.',
  );

  // ---------------------------------------------------------------- Art. 9
  ecrire.article(
    'Article 9 — Limites de la prestation et absence de garantie absolue',
  );
  ecrire.texte(
    'MTM est tenue à une obligation de diligence et de moyens dans le cadre des vérifications décrites. La mission ne constitue ni une garantie absolue de propriété, ni une certification de l’authenticité de tout document, ni une garantie d’absence de litige, d’hypothèque, de revendication, d’occupation, de servitude ou de procédure non portée à la connaissance du Prestataire.',
  );
  ecrire.texte(
    'MTM ne délivre pas de titre foncier, ne décide pas de l’attribution d’un terrain et ne se substitue pas aux services publics, notaires, géomètres-experts, avocats ou juridictions. Sauf convention distincte, la prestation n’inclut pas le bornage officiel, le levé topographique certifié, la mutation, le morcellement, la régularisation, l’expertise judiciaire ou la garantie de constructibilité.',
  );
  ecrire.texte(
    'Les conclusions sont limitées aux pièces, réponses et constats accessibles à la date de la mission. Toute impossibilité d’obtenir une confirmation officielle sera clairement signalée.',
  );

  // ---------------------------------------------------------------- Art. 10 et 11
  ecrire.article('Article 10 — Obligations du Prestataire');
  ecrire.puces([
    'Réaliser les diligences convenues avec professionnalisme, prudence et impartialité ;',
    'Informer le Client des difficultés importantes ou des pièces complémentaires nécessaires ;',
    'Ne pas présenter comme certaine une information qui n’a pas été confirmée ;',
    'Remettre le rapport et les pièces appartenant au Client, sous réserve de conserver les traces nécessaires au suivi du dossier ;',
    'Respecter la confidentialité des informations reçues.',
  ]);
  ecrire.article('Article 11 — Obligations du Client');
  ecrire.puces([
    'Fournir des informations exactes et des documents lisibles ;',
    'Garantir l’accès au site et obtenir les autorisations nécessaires ;',
    'Être disponible ou désigner un représentant pour faciliter la visite ;',
    'Régler les honoraires et les frais supplémentaires préalablement acceptés ;',
    'Ne pas modifier, tronquer ou présenter le rapport de manière trompeuse.',
  ]);

  // ---------------------------------------------------------------- Art. 12 à 15
  ecrire.article('Article 12 — Confidentialité et données personnelles');
  ecrire.texte(
    'Les Parties s’engagent à préserver la confidentialité des informations et documents échangés. Les données personnelles du Client sont utilisées pour la gestion du dossier, l’exécution de la mission, la facturation, la conservation des justificatifs et le respect des obligations légales. Elles ne sont communiquées qu’aux personnes ou organismes dont l’intervention est nécessaire ou lorsque la loi l’exige.',
  );
  ecrire.article(
    'Article 13 — Force majeure et dépendance aux administrations',
  );
  ecrire.texte(
    'Les délais peuvent être suspendus ou prolongés en cas de force majeure, d’indisponibilité des services, de fermeture administrative, de grève, de restriction d’accès, d’informations non communicables ou de retard imputable à un tiers. MTM informera le Client et proposera, lorsque cela est possible, une nouvelle échéance ou une solution adaptée. Les délais de réponse des administrations ne sont pas garantis par MTM.',
  );
  ecrire.article('Article 14 — Réclamations et règlement des différends');
  ecrire.texte(
    'Toute réclamation relative à la mission doit être adressée par écrit à MTM en précisant le numéro du protocole et les motifs. Les Parties rechercheront une solution amiable. À défaut d’accord, le différend sera soumis aux juridictions compétentes de la République du Sénégal, sous réserve des règles impératives de compétence.',
  );
  ecrire.article('Article 15 — Dispositions finales et entrée en vigueur');
  ecrire.texte(
    'Le présent protocole, ses annexes, le devis accepté et le justificatif de paiement forment l’accord entre les Parties pour la mission décrite. Toute modification doit être consignée par écrit et acceptée par les Parties. Le protocole prend effet à la date de sa signature et, pour le démarrage opérationnel, après réception du paiement ou de l’acompte convenu.',
  );
  ecrire.texte(
    'Le présent document est établi en deux exemplaires, un pour chaque Partie, ou accepté par voie électronique selon le procédé de signature retenu par MTM.',
  );

  // ---------------------------------------------------------------- Signatures : jamais coupées
  ecrire.article('Signatures', 30 + 40 + 160);
  ecrire.texte(
    `Fait à ${data.villeEmission}, le ${formatDate(data.issuedAt)}.`,
  );
  ecrire.tableau(
    [
      { label: 'Le Client', width: CONTENT_WIDTH / 2 },
      {
        label: `Pour ${data.company.raisonSociale?.trim() || data.company.name}`,
        width: CONTENT_WIDTH / 2,
      },
    ],
    [
      [
        `Nom : ${data.client.nom}\nMention : « Lu et approuvé »\nDate : __________________\n\nSignature :\n\n\n`,
        `Nom et qualité : ${data.responsable ?? 'Représentant habilité'}\nDate : __________________\n\nSignature et cachet :\n\n\n`,
      ],
    ],
  );

  // ---------------------------------------------------------------- Annexe
  ecrire.tableau(
    [
      { label: 'Pièce / élément', width: CONTENT_WIDTH - 80 },
      { label: 'À joindre', width: 80, align: 'right' },
    ],
    [
      ['Pièce d’identité du Client', CASE],
      ['Document foncier principal communiqué', CASE],
      ['Plan / croquis / coordonnées GPS', CASE],
      [
        'Pièce d’identité ou mandat du vendeur / mandataire, si disponible',
        CASE,
      ],
      ['Justificatif du paiement', CASE],
      ['Photos / vidéos de la visite', CASE],
      ['Rapport final de vérification', CASE],
      ['Correspondances ou réponses des administrations', CASE],
    ],
    'Annexe — Check-list des pièces et éléments du dossier',
  );
}

/**
 * Protocole d'accord de prestation de services (vérification foncière), d'après le modèle de MTM
 * « MTM_Modele_Protocole_Verification_Fonciere_Automatisable ». Le texte contractuel est repris tel quel ; seules les valeurs
 * entre crochets du modèle viennent de la fiche de la mission. Le document s'étend sur autant de pages que nécessaire.
 */
export function renderMissionProtocol(
  data: MissionProtocolData,
  blocs?: BlocProtocole[] | null,
): Buffer {
  const pdf = new PdfDocument(`Protocole ${data.reference}`);
  const pages: Page[] = [];
  const cursor: Cursor = { y: 116 };
  let page: Page = pdf.addPage();
  pages.push(page);
  drawEntete(page, data.company);

  const nouvellePage = (): void => {
    page = pdf.addPage();
    pages.push(page);
    drawEntete(page, data.company);
    cursor.y = 116;
  };
  const dispo = (): number => A4.height - BAS_DE_PAGE - cursor.y;
  const place = (hauteur: number): void => {
    if (hauteur > dispo()) nouvellePage();
  };

  /** Un titre ne reste jamais seul en bas de page : il emmène au moins deux lignes avec lui. */
  const article = (titre: string): void => {
    place(30 + 2 * HAUTEUR_LIGNE + 12);
    sectionTitle(page, cursor, titre);
  };

  /** Un paragraphe se coupe entre deux lignes au bas d'une page et continue sur la suivante. */
  const texte = (contenu: string, gras = false): void => {
    const lignes = wrapText(
      contenu,
      gras ? 'bold' : 'regular',
      9.5,
      CONTENT_WIDTH,
    );
    let i = 0;
    while (i < lignes.length) {
      const possibles = Math.floor((dispo() - 12) / HAUTEUR_LIGNE);
      const restantes = lignes.length - i;
      if (possibles < Math.min(2, restantes)) {
        nouvellePage();
        continue;
      }
      const n = Math.min(restantes, possibles);
      paragraphe(page, cursor, lignes.slice(i, i + n).join('\n'), {
        font: gras ? 'bold' : undefined,
      });
      i += n;
    }
  };
  const puces = (elements: string[]): void => {
    for (const element of elements) texte(`• ${element}`);
  };

  const hauteurTableau = (
    colonnes: TableColumn[],
    lignes: string[][],
  ): number =>
    22 +
    lignes.reduce((total, ligne) => {
      const n = Math.max(
        ...ligne.map(
          (cellule, k) =>
            wrapText(cellule, 'regular', 9.5, colonnes[k].width - 20).length,
        ),
      );
      return total + Math.max(22, 9 + n * 13);
    }, 0);
  /** Un tableau ne se coupe pas ; son titre (s'il en a un) change de page avec lui plutôt que de rester seul en bas. */
  const tableau = (
    colonnes: TableColumn[],
    lignes: string[][],
    titre?: string,
  ): void => {
    place((titre ? 30 : 0) + hauteurTableau(colonnes, lignes) + 12);
    if (titre) sectionTitle(page, cursor, titre);
    drawTable(page, cursor, colonnes, lignes);
  };

  const redacteur: RedacteurProtocole = {
    titre: (texteTitre) => {
      page.text(texteTitre, MARGIN, cursor.y, {
        font: 'bold',
        size: 16,
        color: NAVY_DARK,
      });
      cursor.y += 22;
    },
    sousTitre: (texteSousTitre) => {
      page.text(texteSousTitre, MARGIN, cursor.y, {
        font: 'bold',
        size: 10,
        color: ACCENT,
      });
      cursor.y += 22;
    },
    article: (titre, hauteurMini) => {
      if (hauteurMini) {
        place(hauteurMini);
        sectionTitle(page, cursor, titre);
      } else article(titre);
    },
    texte,
    puces,
    tableau,
  };
  if (blocs?.length) rejouerProtocole(blocs, redacteur);
  else redigerProtocole(data, redacteur);

  // ---------------------------------------------------------------- Pieds de page numérotés
  pages.forEach((p, index) =>
    drawPied(
      p,
      data.company,
      `Protocole ${data.reference} — document n° ${data.version} — page ${index + 1}/${pages.length}`,
    ),
  );
  return pdf.build();
}

/**
 * Le même protocole en Word (.docx), pour l'équipe : on l'ouvre, on retouche ce qui doit l'être (une clause, une date,
 * une mention particulière), on l'enregistre puis on le dépose dans le dossier pour le remettre au client.
 */
export async function renderMissionProtocolDocx(
  data: MissionProtocolData,
  blocs?: BlocProtocole[] | null,
): Promise<Buffer> {
  const contact = [
    data.company.adresse,
    data.company.telephone ? `Tél. : ${data.company.telephone}` : null,
    data.company.email ? `E-mail : ${data.company.email}` : null,
  ]
    .map((valeur) => valeur?.trim())
    .filter(Boolean)
    .join(' · ');
  const legale = ligneLegale(data.company);
  const doc = new DocxDocument({
    titre: `Protocole ${data.reference}`,
    entete: [
      [
        {
          texte: data.company.name.toUpperCase(),
          gras: true,
          taille: 13,
          couleur: NAVY,
        },
      ],
      [{ texte: contact, taille: 8, couleur: '#6B7280' }],
      ...(legale ? [[{ texte: legale, taille: 7.5, couleur: '#6B7280' }]] : []),
    ],
    pied: `Protocole ${data.reference} — document n° ${data.version}`,
  });
  const titreArticle = (titre: string): void =>
    doc.ajouter({
      type: 'paragraphe',
      runs: [{ texte: titre, gras: true, taille: 11.5, couleur: NAVY }],
      espaceAvant: 12,
      espaceApres: 6,
      avecSuivant: true,
    });
  const redacteur: RedacteurProtocole = {
    titre: (texte) =>
      doc.ajouter({
        type: 'paragraphe',
        runs: [{ texte, gras: true, taille: 16, couleur: NAVY_DARK }],
        espaceApres: 4,
      }),
    sousTitre: (texte) =>
      doc.ajouter({
        type: 'paragraphe',
        runs: [{ texte, gras: true, taille: 10, couleur: ACCENT }],
        espaceApres: 12,
      }),
    article: (titre) => titreArticle(titre),
    texte: (contenu, gras = false) =>
      doc.ajouter({
        type: 'paragraphe',
        runs: [{ texte: contenu, gras }],
        alignement: 'both',
      }),
    puces: (elements) => {
      for (const element of elements) {
        doc.ajouter({
          type: 'paragraphe',
          runs: [{ texte: `•  ${element}` }],
          retrait: 14,
          espaceApres: 3,
        });
      }
    },
    tableau: (colonnes, lignes, titre) => {
      if (titre) titreArticle(titre);
      doc.ajouter({
        type: 'tableau',
        colonnes: colonnes.map((c) => ({
          libelle: c.label,
          largeur: c.width,
          alignement: c.align,
        })),
        lignes,
      });
    },
  };
  if (blocs?.length) rejouerProtocole(blocs, redacteur);
  else redigerProtocole(data, redacteur);
  return doc.toBuffer();
}

/**
 * Le protocole sous forme de blocs (titres, paragraphes, listes, tableaux) : c'est ce que l'équipe modifie dans le
 * back-office. Rejoués dans le moteur PDF ou Word, ils redonnent le même document, avec les modifications.
 */
export type BlocProtocole =
  | { type: 'titre'; texte: string }
  | { type: 'sousTitre'; texte: string }
  | { type: 'article'; titre: string; hauteurMini?: number }
  | { type: 'texte'; texte: string; gras?: boolean }
  | { type: 'puces'; elements: string[] }
  | {
      type: 'tableau';
      titre?: string;
      colonnes: TableColumn[];
      lignes: string[][];
    };

/** Le texte du protocole, rédigé depuis la fiche, sous forme de blocs modifiables. */
export function blocsProtocole(data: MissionProtocolData): BlocProtocole[] {
  const blocs: BlocProtocole[] = [];
  redigerProtocole(data, {
    titre: (texte) => blocs.push({ type: 'titre', texte }),
    sousTitre: (texte) => blocs.push({ type: 'sousTitre', texte }),
    article: (titre, hauteurMini) =>
      blocs.push(
        hauteurMini
          ? { type: 'article', titre, hauteurMini }
          : { type: 'article', titre },
      ),
    texte: (texte, gras) =>
      blocs.push(
        gras ? { type: 'texte', texte, gras } : { type: 'texte', texte },
      ),
    puces: (elements) => blocs.push({ type: 'puces', elements: [...elements] }),
    tableau: (colonnes, lignes, titre) =>
      blocs.push({
        type: 'tableau',
        ...(titre ? { titre } : {}),
        colonnes: colonnes.map((c) => ({ ...c })),
        lignes: lignes.map((ligne) => [...ligne]),
      }),
  });
  return blocs;
}

const ENTETE_PROTOCOLE = 'Référence du protocole';

/**
 * Un texte modifié garde l'en-tête du jour de sa modification ; référence, date et surtout numéro de version doivent
 * être ceux de la génération en cours : on reprend le tableau d'en-tête que la fiche produit aujourd'hui.
 */
export function actualiserEnteteProtocole(
  blocs: BlocProtocole[],
  data: MissionProtocolData,
): BlocProtocole[] {
  const frais = blocsProtocole(data).find(
    (b) => b.type === 'tableau' && b.colonnes[0]?.label === ENTETE_PROTOCOLE,
  );
  if (!frais || frais.type !== 'tableau') return blocs;
  return blocs.map((bloc) =>
    bloc.type === 'tableau' && bloc.colonnes[0]?.label === ENTETE_PROTOCOLE
      ? { ...bloc, lignes: frais.lignes.map((ligne) => [...ligne]) }
      : bloc,
  );
}

/** Rejoue des blocs (éventuellement modifiés) dans un moteur de rendu, PDF ou Word. */
export function rejouerProtocole(
  blocs: BlocProtocole[],
  ecrire: RedacteurProtocole,
): void {
  for (const bloc of blocs) {
    switch (bloc.type) {
      case 'titre':
        ecrire.titre(bloc.texte);
        break;
      case 'sousTitre':
        ecrire.sousTitre(bloc.texte);
        break;
      case 'article':
        ecrire.article(bloc.titre, bloc.hauteurMini);
        break;
      case 'texte':
        ecrire.texte(bloc.texte, bloc.gras);
        break;
      case 'puces':
        ecrire.puces(bloc.elements);
        break;
      case 'tableau':
        ecrire.tableau(bloc.colonnes, bloc.lignes, bloc.titre);
        break;
    }
  }
}

const LIMITE_TEXTE = 8000;

/**
 * Vérifie des blocs reçus du back-office avant de les enregistrer : types connus, textes bornés, tableaux cohérents.
 * Renvoie des blocs propres (sans champ inconnu), ou la raison du refus.
 */
export function validerBlocsProtocole(
  entree: unknown,
): { blocs: BlocProtocole[] } | { erreur: string } {
  if (!Array.isArray(entree) || entree.length === 0) {
    return { erreur: 'Le protocole est vide.' };
  }
  if (entree.length > 600)
    return { erreur: 'Le protocole compte trop de blocs.' };
  const texte = (valeur: unknown, champ: string): string => {
    if (typeof valeur !== 'string')
      throw new Error(`${champ} : texte attendu.`);
    if (valeur.length > LIMITE_TEXTE)
      throw new Error(`${champ} : texte trop long.`);
    return valeur;
  };
  try {
    const blocs = entree.map((brut, index): BlocProtocole => {
      const bloc = (brut ?? {}) as Record<string, unknown>;
      const ou = `Bloc ${index + 1}`;
      switch (bloc.type) {
        case 'titre':
        case 'sousTitre':
          return { type: bloc.type, texte: texte(bloc.texte, ou) };
        case 'article': {
          const hauteur = Number(bloc.hauteurMini);
          return {
            type: 'article',
            titre: texte(bloc.titre, ou),
            ...(Number.isFinite(hauteur) && hauteur > 0 && hauteur < 800
              ? { hauteurMini: hauteur }
              : {}),
          };
        }
        case 'texte':
          return {
            type: 'texte',
            texte: texte(bloc.texte, ou),
            ...(bloc.gras === true ? { gras: true } : {}),
          };
        case 'puces': {
          if (!Array.isArray(bloc.elements) || bloc.elements.length > 100) {
            throw new Error(`${ou} : liste invalide.`);
          }
          return {
            type: 'puces',
            elements: bloc.elements.map((e) => texte(e, ou)),
          };
        }
        case 'tableau': {
          if (
            !Array.isArray(bloc.colonnes) ||
            bloc.colonnes.length === 0 ||
            bloc.colonnes.length > 6 ||
            !Array.isArray(bloc.lignes) ||
            bloc.lignes.length > 100
          ) {
            throw new Error(`${ou} : tableau invalide.`);
          }
          const colonnes = bloc.colonnes.map((c): TableColumn => {
            const colonne = (c ?? {}) as Record<string, unknown>;
            const largeur = Number(colonne.width);
            if (!Number.isFinite(largeur) || largeur <= 0 || largeur > 1000) {
              throw new Error(`${ou} : largeur de colonne invalide.`);
            }
            return {
              label: texte(colonne.label, ou),
              width: largeur,
              ...(colonne.align === 'right' ? { align: 'right' as const } : {}),
            };
          });
          const lignes = bloc.lignes.map((l) => {
            if (!Array.isArray(l) || l.length !== colonnes.length) {
              throw new Error(
                `${ou} : chaque ligne doit avoir ${colonnes.length} cases.`,
              );
            }
            return l.map((cellule) => texte(cellule, ou));
          });
          return {
            type: 'tableau',
            ...(typeof bloc.titre === 'string' && bloc.titre.trim()
              ? { titre: texte(bloc.titre, ou) }
              : {}),
            colonnes,
            lignes,
          };
        }
        default:
          throw new Error(`${ou} : type inconnu.`);
      }
    });
    return { blocs };
  } catch (erreur) {
    return { erreur: (erreur as Error).message };
  }
}
