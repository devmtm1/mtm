import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { VenteDetailPage } from './vente-detail';
import { ClientAccountDialog } from '../../../shared/dialogs/client-account-dialog';
import { CrmApiService } from '../../../core/services/api/crm-api.service';
import { ProtocolesApiService } from '../../../core/services/api/protocoles-api.service';
import { VentesApiService } from '../../../core/services/api/ventes-api.service';
import { SessionService } from '../../../core/services/session.service';
import { NotificationService } from '../../../shared/services/notification.service';
import type { VenteDetail, VenteProspect } from '../../../core/models/vente.model';

const prospect = (surcharge: Partial<VenteProspect> = {}): VenteProspect => ({
  id: 'p-1',
  nom: 'Mbaye',
  prenom: 'Talla',
  email: 'talla@example.com',
  telephone: null,
  clientUser: null,
  ...surcharge,
});

interface Interne {
  dossier: { set(valeur: unknown): void };
  espaceClient(): {
    compte: unknown;
    aUnContact: boolean;
    peutOuvrir: boolean;
    manqueContact: boolean;
  } | null;
  ouvrirEspaceClient(): void;
}

function monter(permissions: string[], p: VenteProspect) {
  const api = {
    getOptions: vi.fn().mockReturnValue(of(null)),
    getEcheances: vi.fn().mockReturnValue(of([])),
    findOne: vi.fn().mockReturnValue(of({ id: 'd-1', prospect: p })),
    createClientAccount: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [VenteDetailPage],
    providers: [
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'd-1' } } } },
      { provide: VentesApiService, useValue: api },
      { provide: CrmApiService, useValue: { getCommercials: () => of([]) } },
      { provide: ProtocolesApiService, useValue: { lister: () => of({ items: [] }) } },
      {
        provide: SessionService,
        useValue: {
          hasPermission: (nom: string) => permissions.includes(nom),
          hasRole: () => false,
          user: () => ({ id: 'u-moi', roles: [], permissions }),
        },
      },
      { provide: NotificationService, useValue: { success: vi.fn(), error: vi.fn() } },
      { provide: MatDialog, useValue: { open: vi.fn() } },
    ],
  });
  // Le gabarit n'est pas dessiné : on vérifie la logique de la page, pas ses composants enfants.
  const page = TestBed.createComponent(VenteDetailPage).componentInstance as unknown as Interne;
  page.dossier.set({ id: 'd-1', prospect: p } as unknown as VenteDetail);
  return { page, api };
}

describe('Dossier de vente — espace client du client', () => {
  it('propose de l’ouvrir quand le client n’a pas d’accès, qu’on en a le droit et qu’il a un contact', () => {
    const { page } = monter(['clients:creer'], prospect());
    expect(page.espaceClient()).toMatchObject({
      peutOuvrir: true,
      manqueContact: false,
      compte: null,
    });
  });

  it('accepte un client qui n’a qu’un numéro de téléphone', () => {
    const { page } = monter(
      ['clients:creer'],
      prospect({ email: null, telephone: '+221771234567' }),
    );
    expect(page.espaceClient()?.peutOuvrir).toBe(true);
  });

  it('demande de compléter la fiche d’un client sans e-mail ni téléphone', () => {
    const { page } = monter(['clients:creer'], prospect({ email: null, telephone: null }));
    expect(page.espaceClient()).toMatchObject({ peutOuvrir: false, manqueContact: true });
  });

  it('ne propose rien à qui n’a pas le droit d’ouvrir un espace client', () => {
    const { page } = monter(['ventes:consulter'], prospect());
    expect(page.espaceClient()).toMatchObject({ peutOuvrir: false, manqueContact: false });
  });

  it('indique l’accès déjà ouvert, sans proposer de le rouvrir', () => {
    const compte = { id: 'u-1', createdAt: '2026-11-01T10:00:00Z', lastLoginAt: null };
    const { page } = monter(['clients:creer'], prospect({ clientUser: compte }));
    expect(page.espaceClient()).toMatchObject({ compte, peutOuvrir: false });
  });

  it('ouvre l’espace avec le nom et le contact du client, puis recharge le dossier', () => {
    const ouvrir = vi.spyOn(ClientAccountDialog, 'open').mockReturnValue(of(true));
    const { page, api } = monter(['clients:creer'], prospect());
    page.ouvrirEspaceClient();
    expect(ouvrir).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ email: 'talla@example.com', name: 'Talla Mbaye' }),
    );
    // L'accès vient d'être ouvert : le dossier est relu pour afficher « Espace client ouvert ».
    expect(api.findOne).toHaveBeenCalledWith('d-1');
    ouvrir.mockRestore();
  });

  it('ne rouvre pas un espace déjà ouvert', () => {
    const ouvrir = vi.spyOn(ClientAccountDialog, 'open').mockReturnValue(of(true));
    const compte = { id: 'u-1', createdAt: '2026-11-01T10:00:00Z', lastLoginAt: null };
    const { page } = monter(['clients:creer'], prospect({ clientUser: compte }));
    page.ouvrirEspaceClient();
    expect(ouvrir).not.toHaveBeenCalled();
    ouvrir.mockRestore();
  });
});
