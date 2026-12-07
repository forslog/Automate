import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, GitBranch, PackageCheck } from 'lucide-react';
import {
  DEFAULT_CICD_CONFIG,
  generateCiCdWorkflowYaml,
  type CiCdConfig,
  type WebDeployTarget,
} from '../engine/cicdGenerator';
import { KeystoreGeneratorCard } from './KeystoreGeneratorCard';

export const CiCdWorkflowView: React.FC = () => {
  const [config, setConfig] = useState<CiCdConfig>(DEFAULT_CICD_CONFIG);
  const [copied, setCopied] = useState(false);

  const yamlOutput = useMemo(
    () => generateCiCdWorkflowYaml(config),
    [config]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(yamlOutput);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be restricted
    }
  };

  const handleDownload = () => {
    const blob = new Blob([yamlOutput], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ci-cd.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Top Action & Pipeline Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-start sm:items-center gap-2">
            <GitBranch className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Pipeline GitHub Actions : APK versionnés & publication du site web
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Ce workflow est déjà présent dans{' '}
            <code className="font-mono text-slate-900 break-all">.github/workflows/ci-cd.yml</code>{' '}
            et inclus dans l’archive Android Studio exportée.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{copied ? 'Copié' : 'Copier YAML'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Télécharger .yml</span>
          </button>
        </div>
      </div>

      {/* 3-Stage Pipeline Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4">
          <div className="text-xs font-mono text-slate-500 mb-1">
            01. Tests & Build Web
          </div>
          <div className="text-sm font-semibold text-slate-900">
            Validation & bundle Vite
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Exécute les tests unitaires du moteur d’accessibilité, la vérification TypeScript et génère le dossier statique du site.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4">
          <div className="text-xs font-mono text-slate-500 mb-1">
            02. Build APK Versionné
          </div>
          <div className="text-sm font-semibold text-slate-900">
            Gradle 8.9 · Java 17 · SDK 35
          </div>
          <p className="text-xs text-slate-600 mt-1 break-words">
            Calcule la version (<span className="font-mono">{config.versionPrefix}.N</span> ou tag <span className="font-mono">v*</span>), compile l’APK <span className="font-mono break-all">droidflow-automation-v*.apk</span> et génère le SHA-256.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4">
          <div className="text-xs font-mono text-slate-500 mb-1">
            03. Publication & Release
          </div>
          <div className="text-sm font-semibold text-slate-900">
            Déploiement Site + APK
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Publie le site web avec l’APK versionné joint dans <span className="font-mono">/releases/</span> et crée la Release GitHub sur tag.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* Left Config Form */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Paramètres du workflow
            </h3>
            <button
              type="button"
              onClick={() => setConfig(DEFAULT_CICD_CONFIG)}
              className="min-h-[36px] sm:min-h-0 px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Réinitialiser
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="cicd-branch"
              className="text-xs font-medium text-slate-700"
            >
              Branche déclencheur
            </label>
            <input
              id="cicd-branch"
              type="text"
              value={config.branchName}
              onChange={(e) =>
                setConfig({ ...config, branchName: e.target.value })
              }
              className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="cicd-version-prefix"
              className="text-xs font-medium text-slate-700"
            >
              Préfixe de version (Majeur.Mineur)
            </label>
            <input
              id="cicd-version-prefix"
              type="text"
              value={config.versionPrefix}
              onChange={(e) =>
                setConfig({ ...config, versionPrefix: e.target.value })
              }
              placeholder="1.0"
              className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="cicd-deploy-target"
              className="text-xs font-medium text-slate-700"
            >
              Hébergement du site web
            </label>
            <select
              id="cicd-deploy-target"
              value={config.webDeployTarget}
              onChange={(e) =>
                setConfig({
                  ...config,
                  webDeployTarget: e.target.value as WebDeployTarget,
                })
              }
              className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            >
              <option value="github-pages">GitHub Pages (actions/deploy-pages)</option>
              <option value="cloudflare-pages">Cloudflare Pages (Wrangler)</option>
              <option value="artifact-only">Artefact ZIP/Dist uniquement</option>
            </select>
          </div>

          <label className="flex items-start justify-between gap-3 pt-3 min-h-[48px] border-t border-slate-100 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900">
                Signature Release APK (Keystore)
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                Signe <span className="font-mono">assembleRelease</span> via <span className="font-mono break-all">ANDROID_KEYSTORE_BASE64</span> (ou génère une clé RSA-2048 automatique si non configuré).
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.buildSignedRelease}
              onChange={(e) =>
                setConfig({ ...config, buildSignedRelease: e.target.checked })
              }
              className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
            />
          </label>

          <label className="flex items-start justify-between gap-3 pt-3 min-h-[48px] border-t border-slate-100 cursor-pointer">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900">
                Créer une Release GitHub automatique
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Publie l’APK versionné et son SHA-256 dans GitHub Releases à chaque build.
              </div>
            </div>
            <input
              type="checkbox"
              checked={config.createGitHubRelease}
              onChange={(e) =>
                setConfig({ ...config, createGitHubRelease: e.target.checked })
              }
              className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 accent-blue-600 shrink-0"
            />
          </label>

          {(config.buildSignedRelease ||
            config.webDeployTarget === 'cloudflare-pages') && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg text-[11px] text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                <PackageCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Secrets GitHub optionnels (clé persistante)</span>
              </div>
              {config.buildSignedRelease && (
                <div className="font-mono text-[11px] text-slate-600 break-words">
                  ANDROID_KEYSTORE_BASE64 · ANDROID_KEYSTORE_PASSWORD · ANDROID_KEY_ALIAS · ANDROID_KEY_PASSWORD
                </div>
              )}
              {config.webDeployTarget === 'cloudflare-pages' && (
                <div className="font-mono text-[11px] text-slate-600 break-words">
                  CLOUDFLARE_API_TOKEN · CLOUDFLARE_ACCOUNT_ID
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right YAML Preview */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-medium text-slate-700 truncate">
              .github/workflows/ci-cd.yml
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
              GitHub Actions YAML
            </span>
          </div>
          <pre className="p-3.5 sm:p-4 bg-slate-950 text-slate-100 text-[11px] sm:text-xs font-mono overflow-x-auto leading-relaxed max-h-[380px] sm:max-h-[560px] overflow-y-auto">
            <code>{yamlOutput}</code>
          </pre>
        </div>
      </div>

      {/* Client-side Android Release Keystore Generator */}
      <KeystoreGeneratorCard />
    </div>
  );
};
