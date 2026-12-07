import React, { useState } from 'react';
import { Lock, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { InstalledAndroidApp } from '../engine/androidBridge';
import type { SecurityPolicy } from '../engine/types';

interface SecurityPolicyViewProps {
  policy: SecurityPolicy;
  onUpdatePolicy: (updated: SecurityPolicy) => void;
  onResetDefaults: () => void;
  installedApps?: InstalledAndroidApp[];
}

export const SecurityPolicyView: React.FC<SecurityPolicyViewProps> = ({
  policy,
  onUpdatePolicy,
  onResetDefaults,
  installedApps = [],
}) => {
  const [newPackage, setNewPackage] = useState('');
  const [pkgError, setPkgError] = useState('');

  const handleAddPackage = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPackage.trim();
    if (!trimmed || !trimmed.includes('.')) {
      setPkgError(
        'Entrez un identifiant de package Android valide (ex. com.whatsapp).'
      );
      return;
    }
    if (policy.allowedPackages.includes(trimmed)) {
      setPkgError('Ce package figure déjà dans la liste blanche.');
      return;
    }
    setPkgError('');
    onUpdatePolicy({
      ...policy,
      allowedPackages: [...policy.allowedPackages, trimmed],
    });
    setNewPackage('');
  };

  const removePackage = (pkg: string) => {
    onUpdatePolicy({
      ...policy,
      allowedPackages: policy.allowedPackages.filter((p) => p !== pkg),
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      <div className="lg:col-span-7 flex flex-col gap-5 sm:gap-6">
        {/* Guardrails Configuration */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Garde-fous d’exécution et sécurité sans root
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ces règles sont appliquées à la fois dans le simulateur et dans le code Kotlin généré.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDefaults}
              className="self-start sm:self-auto min-h-[36px] sm:min-h-0 px-2 sm:px-0 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Rétablir par défaut
            </button>
          </div>

          <div className="flex flex-col gap-4">
            <label className="flex items-start justify-between gap-4 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Mode sans Root strict (API AccessibilityService uniquement)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Interdit tout appel shell su, ADB privilégié ou modification système.
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.blockRootUsage}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    blockRootUsage: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 min-h-[48px] cursor-pointer pt-3 border-t border-slate-100">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Restreindre aux applications de la liste blanche
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Le service ignore automatiquement toute fenêtre hors des packages approuvés (banques, paramètres sensibles, etc.).
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.enforcePackageAllowlist}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    enforcePackageAllowlist: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 min-h-[48px] cursor-pointer pt-3 border-t border-slate-100">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Arrêt d’urgence matériel (Touche Volume Bas)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Interrompt immédiatement toute boucle ou saisie automatisée dès une pression sur Volume Bas.
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.enableEmergencyStopShortcut}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    enableEmergencyStopShortcut: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 min-h-[48px] cursor-pointer pt-3 border-t border-slate-100">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Tronquer les textes collés dans les journaux
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Évite d’exposer des messages clients complets dans les logs locaux.
                </div>
              </div>
              <input
                type="checkbox"
                checked={policy.redactSensitiveLogs}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    redactSensitiveLogs: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="policy-max-steps"
                className="text-xs font-medium text-slate-700"
              >
                Max actions / exécution
              </label>
              <input
                id="policy-max-steps"
                type="number"
                min={5}
                max={200}
                value={policy.maxStepsPerRun}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    maxStepsPerRun: Math.max(5, Number(e.target.value) || 40),
                  })
                }
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="policy-max-loops"
                className="text-xs font-medium text-slate-700"
              >
                Max répétitions
              </label>
              <input
                id="policy-max-loops"
                type="number"
                min={1}
                max={25}
                value={policy.maxLoopIterations}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    maxLoopIterations: Math.max(1, Number(e.target.value) || 5),
                  })
                }
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="policy-min-delay"
                className="text-xs font-medium text-slate-700"
              >
                Délai minimal (ms)
              </label>
              <input
                id="policy-min-delay"
                type="number"
                min={150}
                max={5000}
                step={50}
                value={policy.minHumanDelayMs}
                onChange={(e) =>
                  onUpdatePolicy({
                    ...policy,
                    minHumanDelayMs: Math.max(
                      150,
                      Number(e.target.value) || 350
                    ),
                  })
                }
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Allowlist Manager */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Liste blanche des applications autorisées ({policy.allowedPackages.length})
          </h3>

          {installedApps.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="allowlist-installed-app-select"
                className="text-xs font-medium text-blue-700"
              >
                Ajouter rapidement une application installée sur ce téléphone
              </label>
              <select
                id="allowlist-installed-app-select"
                value=""
                onChange={(e) => {
                  const pkg = e.target.value;
                  if (!pkg || policy.allowedPackages.includes(pkg)) return;
                  setPkgError('');
                  onUpdatePolicy({
                    ...policy,
                    allowedPackages: [...policy.allowedPackages, pkg],
                  });
                }}
                className="min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-blue-50 border border-blue-200 rounded-xl sm:rounded-lg text-slate-900"
              >
                <option value="">
                  -- Choisir une app du téléphone ({installedApps.length}) --
                </option>
                {installedApps
                  .filter((a) => !policy.allowedPackages.includes(a.packageName))
                  .map((app) => (
                    <option key={app.packageName} value={app.packageName}>
                      {app.appName} ({app.packageName})
                    </option>
                  ))}
              </select>
            </div>
          )}

          <form onSubmit={handleAddPackage} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              aria-label="Ajouter un identifiant de package Android"
              value={newPackage}
              onChange={(e) => setNewPackage(e.target.value)}
              placeholder="Ex. com.whatsapp ou com.Slack"
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Autoriser</span>
            </button>
          </form>

          {pkgError && (
            <div role="alert" className="text-xs text-red-700">
              {pkgError}
            </div>
          )}

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl sm:rounded-lg">
            {policy.allowedPackages.map((pkg) => (
              <div
                key={pkg}
                className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-mono text-slate-800 min-w-0 truncate">{pkg}</span>
                <button
                  type="button"
                  onClick={() => removePackage(pkg)}
                  aria-label={`Retirer ${pkg} de la liste blanche`}
                  className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg shrink-0"
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Android Security & Compliance Summary */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Architecture de confiance Android
          </h3>
        </div>

        <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5 mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Zéro accès Root requis</span>
            </div>
            L’automatisation repose exclusivement sur{' '}
            <code className="font-mono text-slate-900">AccessibilityService</code>, une API système standard disponible depuis Android 8+ sans déverrouillage du bootloader.
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              Saisie et collage non destructifs
            </div>
            Les textes prédéfinis sont placés dans le{' '}
            <code className="font-mono text-slate-900">ClipboardManager</code> puis injectés via{' '}
            <code className="font-mono text-slate-900">ACTION_SET_TEXT</code> uniquement sur des nœuds déclarant{' '}
            <code className="font-mono text-slate-900">isEditable = true</code>.
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              Protection contre les boucles infinies
            </div>
            Le plafond d’actions (
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {policy.maxStepsPerRun}
            </span>
            ) et le délai minimal (
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {policy.minHumanDelayMs} ms
            </span>
            ) empêchent toute saturation de l’interface ou déclenchement involontaire.
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1">
              Portée limitée au premier plan
            </div>
            En déclarant{' '}
            <code className="font-mono text-slate-900">android:packageNames</code> dans le XML de configuration, Android ne transmet au service que les événements des applications explicitement approuvées par l’utilisateur.
          </div>

          <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg">
            <div className="font-semibold text-slate-900 mb-1.5">
              Que doit activer l’utilisateur dans Paramètres → Accessibilité ?
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-700">
              <li>
                Ouvrir <strong className="text-slate-900">Paramètres → Accessibilité → Applications téléchargées / Services installés</strong>.
              </li>
              <li>
                Toucher <strong className="text-slate-900">DroidFlow Automation</strong> puis activer l’interrupteur (et accepter la fenêtre système).
              </li>
              <li>
                <span className="text-slate-600">
                  ColorOS 16 / Android 13–16 (APK hors Play Store) : si bloqué, ouvrir{' '}
                  <strong className="text-slate-900">Informations sur l’appli → Menu ⋮ → Autoriser les paramètres restreints</strong> et activer{' '}
                  <strong className="text-slate-900">Batterie / Activité en arrière-plan sans restriction</strong>.
                </span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
