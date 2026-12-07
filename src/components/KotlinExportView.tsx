import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FolderArchive, ShieldCheck } from 'lucide-react';
import {
  buildAndroidProjectZip,
  generateAndroidProjectFiles,
} from '../engine/kotlinGenerator';
import droidflowAppIcon from '../assets/images/droidflow_app_icon_1796653522624.jpg';
import type {
  AutomationScript,
  SecurityPolicy,
  TextSnippet,
} from '../engine/types';

interface KotlinExportViewProps {
  script: AutomationScript;
  snippets: TextSnippet[];
  policy: SecurityPolicy;
}

type FileTab =
  | 'serviceKotlin'
  | 'mainActivityKotlin'
  | 'scriptRunnerKotlin'
  | 'accessibilityConfigXml'
  | 'manifestXml'
  | 'icLauncherXml'
  | 'icLauncherForegroundXml'
  | 'appBuildGradleKts'
  | 'scriptJson';

const FILE_TABS: Array<{ key: FileTab; label: string; filename: string }> = [
  {
    key: 'serviceKotlin',
    label: 'AutomationAccessibilityService.kt',
    filename: 'AutomationAccessibilityService.kt',
  },
  {
    key: 'mainActivityKotlin',
    label: 'MainActivity.kt',
    filename: 'MainActivity.kt',
  },
  {
    key: 'scriptRunnerKotlin',
    label: 'ActiveAutomationPreset.kt',
    filename: 'ActiveAutomationPreset.kt',
  },
  {
    key: 'accessibilityConfigXml',
    label: 'accessibility_service_config.xml',
    filename: 'accessibility_service_config.xml',
  },
  {
    key: 'manifestXml',
    label: 'AndroidManifest.xml',
    filename: 'AndroidManifest.xml',
  },
  {
    key: 'icLauncherXml',
    label: 'mipmap-anydpi-v26/ic_launcher.xml',
    filename: 'ic_launcher.xml',
  },
  {
    key: 'icLauncherForegroundXml',
    label: 'drawable/ic_launcher_foreground.xml',
    filename: 'ic_launcher_foreground.xml',
  },
  {
    key: 'appBuildGradleKts',
    label: 'app/build.gradle.kts',
    filename: 'build.gradle.kts',
  },
  {
    key: 'scriptJson',
    label: 'script-export.json',
    filename: 'droidflow-script.json',
  },
];

export const KotlinExportView: React.FC<KotlinExportViewProps> = ({
  script,
  snippets,
  policy,
}) => {
  const [activeTab, setActiveTab] = useState<FileTab>('serviceKotlin');
  const [copied, setCopied] = useState(false);

  const generated = useMemo(
    () => generateAndroidProjectFiles(script, snippets, policy),
    [script, snippets, policy]
  );

  const currentTabMeta =
    FILE_TABS.find((t) => t.key === activeTab) ?? FILE_TABS[0];
  const currentCode = generated[activeTab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  };

  const handleDownloadFile = () => {
    const blob = new Blob([currentCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentTabMeta.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadProjectZip = () => {
    const zipBytes = buildAndroidProjectZip(script, snippets, policy);
    const blob = new Blob([zipBytes as unknown as BlobPart], {
      type: 'application/zip',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'droidflow-android-project.zip';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <img
            src={droidflowAppIcon}
            alt="Icône DroidFlow Automation"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-2xl object-cover border border-slate-200 shadow-xs shrink-0"
          />
          <div className="space-y-1 min-w-0">
            <div className="flex items-start sm:items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Projet Android Studio complet (Kotlin · AccessibilityService sans root)
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Inclut l’icône adaptative Android, MainActivity edge-to-edge safe-area, le service Kotlin et votre scénario « {script.name} ».
            </p>
          </div>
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
            <span className="truncate">{copied ? 'Copié' : 'Copier'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadFile}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 min-w-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{currentTabMeta.filename}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadProjectZip}
            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-xl sm:rounded-lg hover:bg-blue-700 whitespace-nowrap"
          >
            <FolderArchive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Télécharger le projet (.zip)</span>
          </button>
        </div>
      </div>

      {/* File Selector + Code Viewer */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden">
        <div className="px-3 pt-2.5 border-b border-slate-200 flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1 bg-slate-50">
          {FILE_TABS.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`min-h-[40px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-slate-900 border-blue-600 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <pre className="p-3.5 sm:p-4 bg-slate-950 text-slate-100 text-[11px] sm:text-xs font-mono overflow-x-auto leading-relaxed max-h-[380px] sm:max-h-[540px] overflow-y-auto">
          <code>{currentCode}</code>
        </pre>
      </div>

      {/* End-user Activation Steps (No Root) */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">
          Compilation & installation sur Android (sans root)
        </h3>
        <ol className="grid grid-cols-1 md:grid-cols-4 gap-3 sm:gap-4 text-xs text-slate-700">
          <li className="p-3 bg-slate-50 rounded-xl sm:rounded-lg border border-slate-200">
            <div className="font-semibold text-slate-900 mb-1">
              01. Ouvrir dans Android Studio
            </div>
            Décompressez le fichier .zip et ouvrez le dossier dans Android Studio (minSdk 26, aucune dépendance root).
          </li>
          <li className="p-3 bg-slate-50 rounded-xl sm:rounded-lg border border-slate-200">
            <div className="font-semibold text-slate-900 mb-1">
              02. Installer l’APK
            </div>
            Générez l’APK via Build → Build APK(s) et installez-le sur le smartphone de l’utilisateur final.
          </li>
          <li className="p-3 bg-slate-50 rounded-xl sm:rounded-lg border border-slate-200">
            <div className="font-semibold text-slate-900 mb-1">
              03. Activer dans Accessibilité
            </div>
            Ouvrez <strong>Paramètres → Accessibilité → Applications téléchargées (ou Services installés) → DroidFlow Automation</strong> et activez le service. Sur ColorOS 16 / Android 13–16, autorisez aussi les <em>paramètres restreints</em> et la <em>batterie sans restriction</em> dans Informations sur l’appli.
          </li>
          <li className="p-3 bg-slate-50 rounded-xl sm:rounded-lg border border-slate-200">
            <div className="font-semibold text-slate-900 mb-1">
              04. Exécuter & arrêter
            </div>
            Lancez le scénario sur les apps autorisées ; appuyez sur Volume Bas à tout moment pour stopper immédiatement.
          </li>
        </ol>
      </div>
    </div>
  );
};
