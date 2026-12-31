import { useState } from 'react';
import { CheckCircle2, Send, X } from 'lucide-react';
import { ApiError } from '../../api/client';
import { sendDemandeCooperative } from '../../api/cooperative';
import type { TerrainCoop } from '../../types/cooperative';
import {
  DEMANDE_VIDE,
  MESSAGE_WHATSAPP_COOPERATIVE,
  messageWhatsappTerrain,
  validateDemandeCooperative,
  type DemandeCooperativeValues,
} from '../../utils/cooperative';
import { hasErrors, type FieldErrors } from '../../utils/validation';
import { Button } from '../ui/Button';
import { ChampTelephone } from '../ui/ChampTelephone';
import { FormField, fieldInputClass } from '../ui/FormField';
import { BoutonWhatsappCoop } from './BoutonWhatsappCoop';

interface FormulaireCooperativeProps {
  /** Demande faite depuis un terrain (« Demander une offre ») : elle lui reste rattachée. */
  terrain?: Pick<TerrainCoop, 'id' | 'nom' | 'region'> | null;
  /** Le visiteur retire le terrain : la demande devient générale. */
  onRetirerTerrain?: () => void;
  /** Préfixe des identifiants de champs, quand deux formulaires cohabitent sur la page. */
  idPrefix?: string;
}

/**
 * Demande de partenariat d'une coopérative (cahier des charges, § 4.8 et 4.9). Les champs obligatoires sont ceux qui
 * permettent de rappeler ; le reste aide l'équipe à préparer une proposition. Après l'envoi : confirmation, accusé de
 * réception par e-mail, et WhatsApp pour aller plus vite.
 */
export function FormulaireCooperative({ terrain = null, onRetirerTerrain, idPrefix = 'coop' }: FormulaireCooperativeProps) {
  const [values, setValues] = useState<DemandeCooperativeValues>(DEMANDE_VIDE);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [envoi, setEnvoi] = useState(false);
  const [envoye, setEnvoye] = useState(false);
  const [erreurEnvoi, setErreurEnvoi] = useState<string | null>(null);
  // Piège à robots : un visiteur ne voit pas ce champ, un robot le remplit.
  const [piege, setPiege] = useState('');
  const id = (champ: string) => `${idPrefix}-${champ}`;

  const set = <K extends keyof DemandeCooperativeValues>(champ: K, valeur: DemandeCooperativeValues[K]): void => {
    setValues((precedent) => ({ ...precedent, [champ]: valeur }));
    setErrors((precedentes) => (precedentes[champ] ? { ...precedentes, [champ]: undefined } : precedentes));
  };

  const nombre = (valeur: string): number | undefined => (valeur.trim() ? Number(valeur) : undefined);
  const texte = (valeur: string): string | undefined => valeur.trim() || undefined;

  async function envoyer(): Promise<void> {
    const erreurs = validateDemandeCooperative(values);
    setErrors(erreurs);
    if (hasErrors(erreurs)) {
      const premier = Object.keys(erreurs).find((champ) => erreurs[champ]);
      if (premier) document.getElementById(id(premier))?.focus();
      return;
    }
    setEnvoi(true);
    setErreurEnvoi(null);
    try {
      await sendDemandeCooperative({
        nomCooperative: values.nomCooperative.trim(),
        nomRepresentant: values.nomRepresentant.trim(),
        fonction: values.fonction.trim(),
        telephone: values.telephone.trim(),
        email: values.email.trim(),
        region: texte(values.region),
        nombreMembres: nombre(values.nombreMembres),
        nombreParcelles: nombre(values.nombreParcelles),
        superficieSouhaitee: texte(values.superficieSouhaitee),
        budgetParMembre: nombre(values.budgetParMembre),
        typeTitre: values.typeTitre || undefined,
        delai: texte(values.delai),
        informations: texte(values.informations),
        offerId: terrain?.id,
        consentement: values.consentement,
        siteWeb: piege || undefined,
      });
      setEnvoye(true);
    } catch (error) {
      setErreurEnvoi(error instanceof ApiError ? error.message : 'L’envoi a échoué. Merci de réessayer.');
    } finally {
      setEnvoi(false);
    }
  }

  if (envoye) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-mtm-success/30 bg-mtm-success/5 px-6 py-10 text-center" role="status">
        <CheckCircle2 className="h-10 w-10 text-mtm-success" aria-hidden="true" />
        <h3 className="font-display text-lg font-bold text-mtm-text">Merci, votre demande est bien enregistrée</h3>
        <p className="max-w-md text-sm text-mtm-muted">
          Un accusé de réception vient de partir à {values.email.trim()}. Un conseiller MTM étudie votre projet et vous
          recontacte rapidement avec des propositions adaptées à vos membres.
        </p>
        <BoutonWhatsappCoop
          message={terrain ? messageWhatsappTerrain(terrain) : MESSAGE_WHATSAPP_COOPERATIVE}
          offerId={terrain?.id}
          libelle="Poursuivre sur WhatsApp"
          variante="plein"
          className="mt-2"
        />
      </div>
    );
  }

  return (
    <form
      noValidate
      aria-label="Demande de partenariat pour une coopérative"
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void envoyer();
      }}
    >
      {terrain && (
        <p className="flex items-center justify-between gap-3 rounded-xl border border-mtm-primary/20 bg-mtm-primary-subtle px-4 py-3 text-sm text-mtm-primary">
          <span>
            Demande d’offre pour le site <strong>{terrain.nom}</strong> ({terrain.region})
          </span>
          {onRetirerTerrain && (
            <button type="button" onClick={onRetirerTerrain} className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-white" aria-label="Faire une demande générale, sans ce terrain">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </p>
      )}

      <fieldset className="grid items-start gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-mtm-accent">Votre organisation</legend>
        <div className="sm:col-span-2">
          <FormField label="Nom de la coopérative ou de l’organisation" htmlFor={id('nomCooperative')} error={errors.nomCooperative} required>
            <input id={id('nomCooperative')} type="text" autoComplete="organization" className={fieldInputClass} value={values.nomCooperative} onChange={(e) => set('nomCooperative', e.target.value)} />
          </FormField>
        </div>
        <FormField label="Nom et prénom du président ou représentant" htmlFor={id('nomRepresentant')} error={errors.nomRepresentant} required>
          <input id={id('nomRepresentant')} type="text" autoComplete="name" className={fieldInputClass} value={values.nomRepresentant} onChange={(e) => set('nomRepresentant', e.target.value)} />
        </FormField>
        <FormField label="Fonction" htmlFor={id('fonction')} error={errors.fonction} required>
          <input id={id('fonction')} type="text" autoComplete="organization-title" placeholder="Président, secrétaire général…" className={fieldInputClass} value={values.fonction} onChange={(e) => set('fonction', e.target.value)} />
        </FormField>
        <ChampTelephone label="Téléphone ou WhatsApp" id={id('telephone')} value={values.telephone} onChange={(valeur) => set('telephone', valeur)} error={errors.telephone} required />
        <FormField label="Adresse e-mail" htmlFor={id('email')} error={errors.email} required>
          <input id={id('email')} type="email" autoComplete="email" className={fieldInputClass} value={values.email} onChange={(e) => set('email', e.target.value)} />
        </FormField>
      </fieldset>

      <fieldset className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-xs font-bold uppercase tracking-[0.18em] text-mtm-accent">Votre projet</legend>
        <FormField label="Région ou localité souhaitée" htmlFor={id('region')} error={errors.region}>
          <input id={id('region')} type="text" placeholder="Petite Côte, Thiès…" className={fieldInputClass} value={values.region} onChange={(e) => set('region', e.target.value)} />
        </FormField>
        <FormField label="Nombre total de membres" htmlFor={id('nombreMembres')} error={errors.nombreMembres}>
          <input id={id('nombreMembres')} type="number" inputMode="numeric" min={1} className={fieldInputClass} value={values.nombreMembres} onChange={(e) => set('nombreMembres', e.target.value)} />
        </FormField>
        <FormField label="Nombre de parcelles recherchées" htmlFor={id('nombreParcelles')} error={errors.nombreParcelles}>
          <input id={id('nombreParcelles')} type="number" inputMode="numeric" min={1} className={fieldInputClass} value={values.nombreParcelles} onChange={(e) => set('nombreParcelles', e.target.value)} />
        </FormField>
        <FormField label="Superficie souhaitée par parcelle" htmlFor={id('superficieSouhaitee')} error={errors.superficieSouhaitee}>
          <input id={id('superficieSouhaitee')} type="text" placeholder="Ex. 300 m²" className={fieldInputClass} value={values.superficieSouhaitee} onChange={(e) => set('superficieSouhaitee', e.target.value)} />
        </FormField>
        <FormField label="Budget prévu par membre (FCFA)" htmlFor={id('budgetParMembre')} error={errors.budgetParMembre}>
          <input id={id('budgetParMembre')} type="number" inputMode="numeric" min={0} step={100000} className={fieldInputClass} value={values.budgetParMembre} onChange={(e) => set('budgetParMembre', e.target.value)} />
        </FormField>
        <FormField label="Type de titre souhaité" htmlFor={id('typeTitre')} error={errors.typeTitre}>
          <select id={id('typeTitre')} className={fieldInputClass} value={values.typeTitre} onChange={(e) => set('typeTitre', e.target.value as DemandeCooperativeValues['typeTitre'])}>
            <option value="">Choisir…</option>
            <option value="titre_foncier">Titre Foncier</option>
            <option value="bail">Bail</option>
            <option value="indifferent">L’un ou l’autre</option>
          </select>
        </FormField>
        <FormField label="Délai souhaité pour le projet" htmlFor={id('delai')} error={errors.delai}>
          <input id={id('delai')} type="text" placeholder="Ex. d’ici 6 mois" className={fieldInputClass} value={values.delai} onChange={(e) => set('delai', e.target.value)} />
        </FormField>
        <div className="sm:col-span-2 lg:col-span-3">
          <FormField label="Informations complémentaires" htmlFor={id('informations')} error={errors.informations}>
            <textarea id={id('informations')} rows={4} maxLength={3000} placeholder="Modalités envisagées, contraintes, calendrier de vos assemblées…" className={fieldInputClass} value={values.informations} onChange={(e) => set('informations', e.target.value)} />
          </FormField>
        </div>
      </fieldset>

      {/* Piège à robots : hors écran, ignoré des lecteurs d'écran et de l'autocomplétion. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor={id('site')}>Ne pas remplir</label>
        <input id={id('site')} type="text" tabIndex={-1} autoComplete="off" value={piege} onChange={(e) => setPiege(e.target.value)} />
      </div>

      <div>
        <label className="flex items-start gap-3 text-sm text-mtm-muted">
          <input
            id={id('consentement')}
            type="checkbox"
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-mtm-border text-mtm-primary focus:ring-mtm-primary"
            checked={values.consentement}
            onChange={(e) => set('consentement', e.target.checked)}
          />
          <span>
            J’accepte que MTM Immobilier utilise ces informations pour traiter la demande de ma coopérative et me
            recontacter. Elles ne sont pas transmises à des tiers.
          </span>
        </label>
        {errors.consentement && (
          <p className="mt-1 text-xs font-medium text-mtm-error" role="alert">
            {errors.consentement}
          </p>
        )}
      </div>

      {erreurEnvoi && (
        <p className="rounded-xl border border-mtm-error/30 bg-mtm-error/5 px-4 py-3 text-sm text-mtm-error" role="alert">
          {erreurEnvoi}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" variant="accent" disabled={envoi} className="px-6 py-3 text-[15px]">
          <Send className="h-4 w-4" aria-hidden="true" />
          {envoi ? 'Envoi…' : 'Envoyer ma demande'}
        </Button>
        <p className="text-xs text-mtm-muted">Les champs marqués * sont obligatoires.</p>
      </div>
    </form>
  );
}
