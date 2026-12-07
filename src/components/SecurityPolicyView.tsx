import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { InstalledAndroidApp } from '../engine/androidBridge';
import {
  fetchGeminiServerStatus,
  type GeminiServerStatus,
} from '../engine/geminiService';
import type {
  GeminiReplyLanguage,
  GeminiReplyTone,
  GeminiSettings,
  SecurityPolicy,
} from '../engine/types';

interface SecurityPolicyViewProps {
  policy: SecurityPolicy;
  onUpdatePolicy: (updated: SecurityPolicy) => void;
  onResetDefaults: () => void;
  installedApps?: InstalledAndroidApp[];
  geminiSettings: GeminiSettings;
  onUpdateGeminiSettings: (updated: GeminiSettings) => void;
}

export const SecurityPolicyView: React.FC<SecurityPolicyViewProps> = ({
  policy,
  onUpdatePolicy,
  onResetDefaults,
  installedApps = [],
  geminiSettings,
  onUpdateGeminiSettings,
}) => {
  const [newPackage, setNewPackage] = useState('');
  const [pkgError, setPkgError] = useState('');
  const [appFilter, setAppFilter] = useState('');
  const [serverStatus, setServerStatus] = useState<GeminiServerStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const checkServerStatus = async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const status = await fetchGeminiServerStatus(geminiSettings);
      setServerStatus(status);
    } catch (err) {
      setServerStatus(null);
      setStatusError(
        err instanceof Error
          ? err.message
          : 'Impossible de joindre le serveur Gemini.'
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void checkServerStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geminiSettings.serverBaseUrl]);

  const filteredInstalledApps = useMemo(() => {
    const q = appFilter.trim().toLowerCase();
    if (!q) return installedApps;
    return installedApps.filter(
      (a) =>
        a.appName.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [installedApps, appFilter]);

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

  const togglePackage = (pkg: string) => {
    if (policy.allowedPackages.includes(pkg)) {
      onUpdatePolicy({
        ...policy,
        allowedPackages: policy.allowedPackages.filter((p) => p !== pkg),
      });
    } else {
      onUpdatePolicy({
        ...policy,
        allowedPackages: [...policy.allowedPackages, pkg],
      });
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="lg:col-span-7 flex flex-col gap-5">
        {/* Gemini LLM & Quota Fallback Settings */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-slate-900">
                  IA Gemini : compréhension & réponses automatiques
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Analyse les textes capturés et rédige des réponses prêtes à coller avec bascule automatique sur la clé de secours si le quota par défaut expire.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void checkServerStatus()}
              disabled={loadingStatus}
              aria-label="Actualiser l'état des clés serveur"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Read-only Server Secret Readiness (managed in Settings > Secrets) */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col gap-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-slate-800">
                État des clés serveur (Settings → Secrets)
              </span>
              {serverStatus && (
                <span className="font-mono text-[11px] text-slate-500">
                  {serverStatus.model}
                </span>
              )}
            </div>

            {statusError ? (
              <div className="text-amber-800">
                {statusError} Si vous utilisez l’APK hors ligne, renseignez l’URL du serveur Studio ci-dessous.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg">
                  <span className="font-mono text-[11px] text-slate-700 truncate">
                    GEMINI_API_KEY
                  </span>
                  <span
                    className={`font-medium shrink-0 ${
                      serverStatus?.primaryConfigured
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {serverStatus?.primaryConfigured ? 'Active' : 'Non définie'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg">
                  <span className="font-mono text-[11px] text-slate-700 truncate">
                    GEMINI_FALLBACK_API_KEY
                  </span>
                  <span
                    className={`font-medium shrink-0 ${
                      serverStatus?.fallbackConfigured
                        ? 'text-emerald-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {serverStatus?.fallbackConfigured
                      ? 'Prête (secours)'
                      : 'Optionnelle'}
                  </span>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Les clés restent stockées côté serveur dans{' '}
              <strong className="text-slate-700">Settings → Secrets</strong>. Ajoutez{' '}
              <code className="font-mono text-slate-700">GEMINI_FALLBACK_API_KEY</code>{' '}
              pour prendre le relais automatiquement dès qu’un quota 429 survient.
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            <label className="flex items-start justify-between gap-4 py-2.5 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Activer Gemini pour comprendre et répondre
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Affiche l’analyse IA sur les textes capturés et les modèles de messages.
                </div>
              </div>
              <input
                type="checkbox"
                checked={geminiSettings.enabled}
                onChange={(e) =>
                  onUpdateGeminiSettings({
                    ...geminiSettings,
                    enabled: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-2.5 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Bascule automatique si le quota par défaut expire (429)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Réessaie automatiquement avec la clé de secours serveur (<code className="font-mono">GEMINI_FALLBACK_API_KEY</code>) en cas de <code className="font-mono">RESOURCE_EXHAUSTED</code>.
                </div>
              </div>
              <input
                type="checkbox"
                checked={geminiSettings.autoFallbackOnQuota}
                onChange={(e) =>
                  onUpdateGeminiSettings({
                    ...geminiSettings,
                    autoFallbackOnQuota: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>

            <label className="flex items-start justify-between gap-4 py-2.5 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Mode réponse ultra-rapide
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Réduit la latence sur mobile pour générer les réponses quasi instantanément.
                </div>
              </div>
              <input
                type="checkbox"
                checked={geminiSettings.fastMode}
                onChange={(e) =>
                  onUpdateGeminiSettings({
                    ...geminiSettings,
                    fastMode: e.target.checked,
                  })
                }
                className="mt-1 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="gemini-tone-select"
                className="text-xs font-medium text-slate-700"
              >
                Ton des réponses
              </label>
              <select
                id="gemini-tone-select"
                value={geminiSettings.replyTone}
                onChange={(e) =>
                  onUpdateGeminiSettings({
                    ...geminiSettings,
                    replyTone: e.target.value as GeminiReplyTone,
                  })
                }
                className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              >
                <option value="professionnel">Professionnel</option>
                <option value="concis">Concis & direct</option>
                <option value="amical">Amical</option>
                <option value="commercial">Commercial / Support</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="gemini-lang-select"
                className="text-xs font-medium text-slate-700"
              >
                Langue des réponses
              </label>
              <select
                id="gemini-lang-select"
                value={geminiSettings.replyLanguage}
                onChange={(e) =>
                  onUpdateGeminiSettings({
                    ...geminiSettings,
                    replyLanguage: e.target.value as GeminiReplyLanguage,
                  })
                }
                className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              >
                <option value="fr">Français</option>
                <option value="auto">Détecter selon le texte capturé</option>
                <option value="en">Anglais</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="gemini-custom-instruction"
              className="text-xs font-medium text-slate-700"
            >
              Consigne permanente (optionnelle)
            </label>
            <input
              id="gemini-custom-instruction"
              type="text"
              value={geminiSettings.customInstruction}
              onChange={(e) =>
                onUpdateGeminiSettings({
                  ...geminiSettings,
                  customInstruction: e.target.value,
                })
              }
              placeholder="Ex. Toujours vouvoyer le client et rester sous 2 phrases."
              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="gemini-server-url"
              className="text-xs font-medium text-slate-700"
            >
              URL du serveur Studio (pour l’APK autonome)
            </label>
            <input
              id="gemini-server-url"
              type="url"
              value={geminiSettings.serverBaseUrl}
              onChange={(e) =>
                onUpdateGeminiSettings({
                  ...geminiSettings,
                  serverBaseUrl: e.target.value,
                })
              }
              placeholder="Laisser vide sur le web, ou https://votre-studio.run.app dans l'APK"
              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>
        </div>

        {/* Allowlist Manager */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 tabular-nums">
              Applications autorisées ({policy.allowedPackages.length})
            </h2>
          </div>

          {installedApps.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Rechercher une application installée sur le téléphone"
                  value={appFilter}
                  onChange={(e) => setAppFilter(e.target.value)}
                  placeholder={`Filtrer parmi ${installedApps.length} apps du téléphone...`}
                  className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-3 py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {filteredInstalledApps.slice(0, 35).map((app) => {
                  const allowed = policy.allowedPackages.includes(app.packageName);
                  return (
                    <button
                      key={app.packageName}
                      type="button"
                      onClick={() => togglePackage(app.packageName)}
                      className={`w-full min-h-[44px] px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        allowed ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">
                          {app.appName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {app.packageName}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium shrink-0 ${
                          allowed
                            ? 'text-emerald-700 bg-emerald-100/80'
                            : 'text-blue-700 bg-blue-50'
                        }`}
                      >
                        {allowed ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Autorisée</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            <span>Autoriser</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleAddPackage} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              aria-label="Ajouter un identifiant de package Android"
              value={newPackage}
              onChange={(e) => setNewPackage(e.target.value)}
              placeholder="Ajouter manuellement (ex. com.whatsapp)"
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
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
                className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-mono text-slate-800 min-w-0 truncate">{pkg}</span>
                <button
                  type="button"
                  onClick={() => togglePackage(pkg)}
                  aria-label={`Retirer ${pkg} de la liste blanche`}
                  className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center text-slate-400 hover:text-red-600 rounded-lg shrink-0"
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Guardrails Configuration */}
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Garde-fous d’exécution et sécurité sans root
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Appliqués dans le simulateur et sur le téléphone Android.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetDefaults}
              className="min-h-[36px] px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Rétablir par défaut
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            <label className="flex items-start justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Mode sans Root strict (AccessibilityService uniquement)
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

            <label className="flex items-start justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Restreindre aux applications de la liste blanche
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Ignore toute fenêtre hors des packages approuvés.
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

            <label className="flex items-start justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Arrêt d’urgence matériel (Touche Volume Bas)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Stoppe immédiatement le scénario dès une pression sur Volume Bas.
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

            <label className="flex items-start justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Tronquer les textes collés dans les journaux
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Évite d’exposer des messages complets dans l’historique local.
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
            <div className="flex flex-col gap-1">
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
                className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1">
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
                className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            <div className="flex flex-col gap-1">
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
                className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Single-Elevation Android Trust Summary */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Lock className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Architecture sans root & ColorOS 16
          </h3>
        </div>

        <div className="divide-y divide-slate-100 text-xs text-slate-700 leading-relaxed">
          <div className="py-3 first:pt-1">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5 mb-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>API officielle AccessibilityService</span>
            </div>
            Fonctionne sans root ni ADB depuis Android 8+ : clique sur les boutons et colle les textes via{' '}
            <code className="font-mono text-slate-900">ClipboardManager</code> +{' '}
            <code className="font-mono text-slate-900">ACTION_SET_TEXT</code>.
          </div>

          <div className="py-3">
            <div className="font-semibold text-slate-900 mb-1">
              Bascule de quota Gemini sans coupure
            </div>
            En cas d’erreur <code className="font-mono text-slate-900">429 RESOURCE_EXHAUSTED</code> sur la clé par défaut, le serveur bascule automatiquement sur{' '}
            <code className="font-mono text-slate-900">GEMINI_FALLBACK_API_KEY</code> (configurable dans Settings → Secrets).
          </div>

          <div className="py-3">
            <div className="font-semibold text-slate-900 mb-1">
              Protection contre les boucles infinies
            </div>
            Plafond de{' '}
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {policy.maxStepsPerRun}
            </span>{' '}
            actions et délai minimal de{' '}
            <span className="font-mono tabular-nums font-medium text-slate-900">
              {policy.minHumanDelayMs} ms
            </span>
            .
          </div>

          <div className="py-3 last:pb-1">
            <div className="font-semibold text-slate-900 mb-1.5">
              Activation sur ColorOS 16 / Android 13–16
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-700">
              <li>
                Ouvrir <strong className="text-slate-900">Paramètres → Accessibilité → Applications téléchargées</strong> et activer <strong className="text-slate-900">DroidFlow Automation</strong>.
              </li>
              <li>
                Si bloqué : <strong className="text-slate-900">Informations sur l’appli → Menu ⋮ → Autoriser les paramètres restreints</strong>.
              </li>
              <li>
                Activer <strong className="text-slate-900">Batterie sans restriction</strong> pour éviter la coupure en arrière-plan.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
