import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import {
  buildKeytoolCliCommand,
  DEFAULT_KEYSTORE_PARAMS,
  generateAndroidKeystore,
  generateStrongKeystorePassword,
  validateKeystoreParams,
  type GeneratedKeystoreResult,
} from '../engine/keystoreGenerator';

interface SecretCopyRowProps {
  secretName: string;
  value: string;
  masked?: boolean;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}

const SecretCopyRow: React.FC<SecretCopyRowProps> = ({
  secretName,
  value,
  masked = false,
  copiedKey,
  onCopy,
}) => {
  const [revealed, setRevealed] = useState(false);
  const isCopied = copiedKey === secretName;
  const displayValue =
    masked && !revealed
      ? `${value.slice(0, 4)}••••••••••••••••`
      : value.length > 72
        ? `${value.slice(0, 36)}…${value.slice(-16)} (${value.length} car.)`
        : value;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg">
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-mono font-semibold text-slate-900">
          {secretName}
        </div>
        <div
          className="text-[11px] font-mono text-slate-600 break-all mt-0.5"
          data-testid={`secret-val-${secretName}`}
        >
          {displayValue}
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {masked && (
          <button
            type="button"
            onClick={() => setRevealed((prev) => !prev)}
            aria-label={
              revealed ? `Masquer ${secretName}` : `Afficher ${secretName}`
            }
            className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] sm:min-h-[30px] sm:min-w-[30px] px-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            {revealed ? (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopy(secretName, value)}
          aria-label={`Copier ${secretName}`}
          className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[30px] px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
        >
          {isCopied ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{isCopied ? 'Copié' : 'Copier'}</span>
        </button>
      </div>
    </div>
  );
};

export const KeystoreGeneratorCard: React.FC = () => {
  const [alias, setAlias] = useState(DEFAULT_KEYSTORE_PARAMS.alias);
  const [password, setPassword] = useState(() =>
    generateStrongKeystorePassword()
  );
  const [showPassword, setShowPassword] = useState(false);
  const [commonName, setCommonName] = useState(
    DEFAULT_KEYSTORE_PARAMS.commonName
  );
  const [organization, setOrganization] = useState(
    DEFAULT_KEYSTORE_PARAMS.organization
  );
  const [countryCode, setCountryCode] = useState(
    DEFAULT_KEYSTORE_PARAMS.countryCode
  );
  const [validityDays, setValidityDays] = useState(
    DEFAULT_KEYSTORE_PARAMS.validityDays
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedKeystoreResult | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const cliCommand = useMemo(
    () =>
      buildKeytoolCliCommand({
        alias,
        password,
        commonName,
        organization,
        countryCode,
        validityDays,
      }),
    [alias, password, commonName, organization, countryCode, validityDays]
  );

  const handleCopyValue = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1500);
    } catch {
      // Clipboard API may be restricted
    }
  };

  const handleGenerate = () => {
    const params = {
      alias,
      password,
      commonName,
      organization,
      countryCode,
      validityDays,
    };
    const validationErr = validateKeystoreParams(params);
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setErrorMsg(null);
    setIsGenerating(true);

    // Yield one frame so the button updates cleanly before RSA-2048 keygen runs
    setTimeout(() => {
      try {
        const result = generateAndroidKeystore(params);
        setGenerated(result);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Erreur lors de la génération du Keystore.'
        );
      } finally {
        setIsGenerating(false);
      }
    }, 20);
  };

  const handleDownloadKeystore = () => {
    if (!generated) return;
    const buffer = new ArrayBuffer(generated.keystoreBytes.byteLength);
    new Uint8Array(buffer).set(generated.keystoreBytes);
    const blob = new Blob([buffer], {
      type: 'application/x-pkcs12',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generated.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      aria-labelledby="keystore-generator-heading"
      className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-blue-600 shrink-0" aria-hidden="true" />
            <h3
              id="keystore-generator-heading"
              className="text-sm font-semibold text-slate-900"
            >
              Générateur de Keystore Android (RSA-2048 · PKCS#12)
            </h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Générez votre clé de signature persistante localement dans le navigateur (aucune clé n’est envoyée sur un serveur) pour conserver la même signature d’APK à chaque mise à jour sur votre OPPO K12x.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-xl sm:rounded-lg hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            {isGenerating
              ? 'Génération RSA-2048…'
              : generated
                ? 'Régénérer le Keystore'
                : 'Générer le Keystore RSA-2048'}
          </span>
        </button>
      </div>

      {/* Form Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="ks-alias"
            className="text-xs font-medium text-slate-700"
          >
            Alias de la clé
          </label>
          <input
            id="ks-alias"
            type="text"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
          />
        </div>

        <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-2">
          <label
            htmlFor="ks-password"
            className="text-xs font-medium text-slate-700"
          >
            Mot de passe Keystore (min. 6 car.)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="ks-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword
                  ? 'Masquer le mot de passe'
                  : 'Afficher le mot de passe'
              }
              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] px-2 text-slate-600 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 shrink-0"
            >
              {showPassword ? (
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setPassword(generateStrongKeystorePassword())}
              aria-label="Générer un mot de passe aléatoire"
              title="Nouveau mot de passe aléatoire"
              className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Aléatoire</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="ks-cn"
            className="text-xs font-medium text-slate-700"
          >
            Nom complet (CN)
          </label>
          <input
            id="ks-cn"
            type="text"
            value={commonName}
            onChange={(e) => setCommonName(e.target.value)}
            className="min-h-[44px] sm:min-h-0 px-3 py-2 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="ks-org"
              className="text-xs font-medium text-slate-700"
            >
              Org (O)
            </label>
            <input
              id="ks-org"
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              className="min-h-[44px] sm:min-h-0 px-2.5 py-2 text-base sm:text-xs bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="ks-country"
              className="text-xs font-medium text-slate-700"
            >
              Pays · Jours
            </label>
            <div className="flex items-center gap-1">
              <input
                id="ks-country"
                type="text"
                maxLength={2}
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                aria-label="Code pays"
                className="w-11 min-h-[44px] sm:min-h-0 px-2 py-2 text-base sm:text-xs font-mono text-center bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
              <input
                id="ks-days"
                type="number"
                min={1}
                max={36500}
                value={validityDays}
                onChange={(e) => setValidityDays(Number(e.target.value) || 0)}
                aria-label="Validité en jours"
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-2 py-2 text-base sm:text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl sm:rounded-lg"
        >
          {errorMsg}
        </div>
      )}

      {generated && (
        <div
          className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 space-y-4"
          data-testid="keystore-result-panel"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>
                  Keystore PKCS#12 prêt ({generated.keystoreBytes.byteLength}{' '}
                  octets · alias « {generated.alias} »)
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-700 break-all">
                SHA-256 : {generated.sha256Fingerprint}
              </div>
              <div className="text-[11px] font-mono text-slate-500 break-all">
                SHA-1 : {generated.sha1Fingerprint}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadKeystore}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Télécharger {generated.filename}</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-900">
              Secrets à coller dans GitHub → Settings → Secrets and variables → Actions
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <SecretCopyRow
                secretName="ANDROID_KEYSTORE_BASE64"
                value={generated.keystoreBase64}
                masked
                copiedKey={copiedKey}
                onCopy={handleCopyValue}
              />
              <SecretCopyRow
                secretName="ANDROID_KEYSTORE_PASSWORD"
                value={generated.password}
                masked
                copiedKey={copiedKey}
                onCopy={handleCopyValue}
              />
              <SecretCopyRow
                secretName="ANDROID_KEY_ALIAS"
                value={generated.alias}
                copiedKey={copiedKey}
                onCopy={handleCopyValue}
              />
              <SecretCopyRow
                secretName="ANDROID_KEY_PASSWORD"
                value={generated.password}
                masked
                copiedKey={copiedKey}
                onCopy={handleCopyValue}
              />
            </div>
          </div>
        </div>
      )}

      {/* Optional CLI keytool equivalent */}
      <details className="group border border-slate-200 rounded-xl sm:rounded-lg bg-slate-50">
        <summary className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <span className="inline-flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            Alternative en ligne de commande (<code className="font-mono">keytool</code>)
          </span>
          <span className="text-[11px] text-slate-500">Afficher</span>
        </summary>
        <div className="px-3.5 pb-3.5 pt-1 space-y-2">
          <pre className="p-3 bg-slate-950 text-slate-100 text-[11px] font-mono rounded-lg overflow-x-auto leading-relaxed">
            <code>{cliCommand}</code>
          </pre>
          <button
            type="button"
            onClick={() => handleCopyValue('KEYTOOL_CLI', cliCommand)}
            className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[30px] px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            {copiedKey === 'KEYTOOL_CLI' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copiedKey === 'KEYTOOL_CLI' ? 'Copié' : 'Copier la commande'}</span>
          </button>
        </div>
      </details>
    </section>
  );
};
