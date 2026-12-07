import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  Minus,
  Pencil,
  Plus,
  Power,
  Search,
  ShieldAlert,
  ShieldCheck,
  StepForward,
  Trash2,
} from 'lucide-react';
import {
  createInitialDeviceState,
  resolveSnippetText,
} from '../engine/executor';
import { SIMULATED_APPS } from '../engine/presets';
import {
  inferSelectorFromCapturedNode,
  type CapturedAndroidNode,
  type InstalledAndroidApp,
} from '../engine/androidBridge';
import type {
  AutomationScript,
  AutomationStep,
  ExecutionLogEntry,
  NodeSelectorType,
  SecurityPolicy,
  StepType,
  TextSnippet,
} from '../engine/types';

interface ScriptEditorViewProps {
  scripts: AutomationScript[];
  activeScript: AutomationScript;
  onSelectScript: (scriptId: string) => void;
  onCreateScript: () => void;
  onDuplicateScript: (scriptId: string) => void;
  onDeleteScript: (scriptId: string) => void;
  onUpdateScript: (updated: AutomationScript) => void;
  selectedStepId: string | null;
  onSelectStep: (stepId: string | null) => void;
  snippets: TextSnippet[];
  securityPolicy: SecurityPolicy;
  securityCheck: { valid: boolean; issues: string[] };
  onAllowPackage: (packageName: string) => void;
  onNotify?: (message: string) => void;
  isRunning: boolean;
  activeRunningStepIndex: number | null;
  onStepByStep: () => void;
  logs: ExecutionLogEntry[];
  onClearLogs: () => void;
  mobileTab?: 'script' | 'simulator' | 'logs';
  installedApps?: InstalledAndroidApp[];
  capturedNodes?: CapturedAndroidNode[];
}

const STEP_TYPE_LABELS: Record<StepType, string> = {
  LAUNCH_APP: 'Ouvrir app',
  WAIT_NODE: 'Attendre élément',
  CLICK_NODE: 'Cliquer bouton',
  COPY_NODE_TEXT: 'Copier texte',
  PASTE_TEXT: 'Coller texte',
  SCROLL_FORWARD: 'Faire défiler',
  DELAY: 'Pause',
  GLOBAL_BACK: 'Bouton Retour',
  GLOBAL_HOME: 'Bouton Accueil',
};

const STEP_TYPE_LONG_LABELS: Record<StepType, string> = {
  LAUNCH_APP: 'Ouvrir une application',
  WAIT_NODE: 'Attendre un élément UI',
  CLICK_NODE: 'Cliquer sur un bouton',
  COPY_NODE_TEXT: 'Copier le texte d’un élément',
  PASTE_TEXT: 'Copier / Coller un texte prédéfini',
  SCROLL_FORWARD: 'Faire défiler la page',
  DELAY: 'Pause de temporisation',
  GLOBAL_BACK: 'Bouton Retour Android',
  GLOBAL_HOME: 'Bouton Accueil Android',
};

const QUICK_ADD_TYPES: Array<{ type: StepType; label: string }> = [
  { type: 'LAUNCH_APP', label: '+ Ouvrir app' },
  { type: 'CLICK_NODE', label: '+ Cliquer' },
  { type: 'PASTE_TEXT', label: '+ Coller texte' },
  { type: 'COPY_NODE_TEXT', label: '+ Copier texte' },
  { type: 'WAIT_NODE', label: '+ Attendre' },
  { type: 'SCROLL_FORWARD', label: '+ Défiler' },
  { type: 'DELAY', label: '+ Pause' },
  { type: 'GLOBAL_BACK', label: '+ Retour' },
];

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = ({
  scripts,
  activeScript,
  onSelectScript,
  onCreateScript,
  onDuplicateScript,
  onDeleteScript,
  onUpdateScript,
  selectedStepId,
  onSelectStep,
  snippets,
  securityPolicy,
  securityCheck,
  onAllowPackage,
  onNotify,
  isRunning,
  activeRunningStepIndex,
  onStepByStep,
  logs,
  onClearLogs,
  mobileTab = 'script',
  installedApps = [],
  capturedNodes = [],
}) => {
  const [editingMeta, setEditingMeta] = useState(false);
  const [confirmDeleteScript, setConfirmDeleteScript] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [nodeSearch, setNodeSearch] = useState('');

  const selectedStep =
    activeScript.steps.find((s) => s.id === selectedStepId) ??
    activeScript.steps[0] ??
    null;

  const availablePackages = useMemo(
    () =>
      Object.values(SIMULATED_APPS).filter(
        (app) => app.packageName !== 'com.android.launcher'
      ),
    []
  );

  const combinedAppCatalog = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    const seen = new Set<string>();
    const list: Array<{ packageName: string; appName: string; source: 'phone' | 'sim' }> = [];

    for (const app of installedApps) {
      if (!seen.has(app.packageName)) {
        seen.add(app.packageName);
        list.push({ ...app, source: 'phone' });
      }
    }
    for (const app of availablePackages) {
      if (!seen.has(app.packageName)) {
        seen.add(app.packageName);
        list.push({
          packageName: app.packageName,
          appName: app.appName,
          source: 'sim',
        });
      }
    }

    if (!q) return list;
    return list.filter(
      (item) =>
        item.appName.toLowerCase().includes(q) ||
        item.packageName.toLowerCase().includes(q)
    );
  }, [installedApps, availablePackages, appSearch]);

  const filteredCapturedNodes = useMemo(() => {
    const q = nodeSearch.trim().toLowerCase();
    if (!q) return capturedNodes;
    return capturedNodes.filter(
      (n) =>
        n.text.toLowerCase().includes(q) ||
        n.contentDesc.toLowerCase().includes(q) ||
        n.viewId.toLowerCase().includes(q) ||
        n.packageName.toLowerCase().includes(q)
    );
  }, [capturedNodes, nodeSearch]);

  const blockedPackagesInScript = useMemo(() => {
    if (!securityPolicy.enforcePackageAllowlist) return [];
    const missing = new Set<string>();
    for (const st of activeScript.steps) {
      if (
        st.enabled &&
        st.type === 'LAUNCH_APP' &&
        st.packageName &&
        !securityPolicy.allowedPackages.includes(st.packageName)
      ) {
        missing.add(st.packageName);
      }
    }
    return Array.from(missing);
  }, [activeScript.steps, securityPolicy]);

  const updateStep = (stepId: string, patch: Partial<AutomationStep>) => {
    onUpdateScript({
      ...activeScript,
      steps: activeScript.steps.map((s) =>
        s.id === stepId ? { ...s, ...patch } : s
      ),
    });
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= activeScript.steps.length) return;
    const next = [...activeScript.steps];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onUpdateScript({ ...activeScript, steps: next });
  };

  const duplicateStep = (index: number) => {
    const source = activeScript.steps[index];
    if (!source) return;
    const id = `step_${Date.now()}`;
    const cloned: AutomationStep = {
      ...source,
      id,
      label: `${source.label} (copie)`,
      selector: source.selector ? { ...source.selector } : undefined,
    };
    const next = [...activeScript.steps];
    next.splice(index + 1, 0, cloned);
    onUpdateScript({ ...activeScript, steps: next });
    onSelectStep(id);
    onNotify?.('Étape dupliquée');
  };

  const deleteStep = (stepId: string) => {
    const nextSteps = activeScript.steps.filter((s) => s.id !== stepId);
    onUpdateScript({ ...activeScript, steps: nextSteps });
    if (selectedStepId === stepId) {
      onSelectStep(nextSteps[0]?.id ?? null);
    }
    onNotify?.('Étape supprimée');
  };

  const addStep = (type: StepType) => {
    const id = `step_${Date.now()}`;
    const base: AutomationStep = {
      id,
      type,
      label: STEP_TYPE_LONG_LABELS[type],
      enabled: true,
    };

    if (type === 'LAUNCH_APP') {
      base.packageName =
        installedApps[0]?.packageName ??
        securityPolicy.allowedPackages[0] ??
        'com.droidflow.notes';
    } else if (
      type === 'WAIT_NODE' ||
      type === 'CLICK_NODE' ||
      type === 'COPY_NODE_TEXT'
    ) {
      base.selector = {
        by: 'resourceId',
        value:
          type === 'COPY_NODE_TEXT'
            ? 'com.droidflow.notes:id/draft_note_content'
            : 'com.droidflow.social:id/btn_new_post',
      };
      base.timeoutMs = 2500;
    } else if (type === 'PASTE_TEXT') {
      base.selector = {
        by: 'resourceId',
        value: 'com.droidflow.social:id/edit_post_caption',
      };
      base.snippetId = snippets[0]?.id;
    } else if (type === 'DELAY') {
      base.delayMs = Math.max(500, securityPolicy.minHumanDelayMs);
    }

    onUpdateScript({
      ...activeScript,
      steps: [...activeScript.steps, base],
    });
    onSelectStep(id);
    onNotify?.(`Étape ajoutée : ${STEP_TYPE_LABELS[type]}`);
  };

  const describeStepSummary = (step: AutomationStep): string => {
    if (step.type === 'LAUNCH_APP') {
      const realApp = installedApps.find((a) => a.packageName === step.packageName);
      const simApp = step.packageName ? SIMULATED_APPS[step.packageName] : null;
      const name = realApp?.appName ?? simApp?.appName;
      return name ? `${name} (${step.packageName})` : step.packageName ?? 'Package non défini';
    }
    if (
      step.type === 'CLICK_NODE' ||
      step.type === 'WAIT_NODE' ||
      step.type === 'COPY_NODE_TEXT'
    ) {
      return `${step.selector?.by ?? 'resourceId'}: ${step.selector?.value ?? '—'}`;
    }
    if (step.type === 'PASTE_TEXT') {
      const snip = snippets.find((s) => s.id === step.snippetId);
      const target = step.selector?.value ?? 'champ';
      return `${snip ? snip.title : 'Texte libre'} → ${target}`;
    }
    if (step.type === 'DELAY') {
      return `${Math.max(step.delayMs ?? 0, securityPolicy.minHumanDelayMs)} ms`;
    }
    return STEP_TYPE_LABELS[step.type];
  };

  const renderStepParameters = (step: AutomationStep, idSuffix: string) => {
    const selectedSnippet = snippets.find((s) => s.id === step.snippetId);
    const resolvedPastePreview = selectedSnippet
      ? resolveSnippetText(selectedSnippet.content, createInitialDeviceState())
      : step.customText
        ? resolveSnippetText(step.customText, createInitialDeviceState())
        : '';

    const isPackageBlocked =
      step.type === 'LAUNCH_APP' &&
      securityPolicy.enforcePackageAllowlist &&
      Boolean(step.packageName) &&
      !securityPolicy.allowedPackages.includes(step.packageName ?? '');

    return (
      <div className="grid grid-cols-1 gap-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label
              htmlFor={`step-label-${idSuffix}`}
              className="text-xs font-medium text-slate-700"
            >
              Nom de l’étape
            </label>
            <input
              id={`step-label-${idSuffix}`}
              type="text"
              value={step.label}
              onChange={(e) => updateStep(step.id, { label: e.target.value })}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor={`step-type-${idSuffix}`}
              className="text-xs font-medium text-slate-700"
            >
              Type d’action
            </label>
            <select
              id={`step-type-${idSuffix}`}
              value={step.type}
              onChange={(e) =>
                updateStep(step.id, { type: e.target.value as StepType })
              }
              className="min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {Object.entries(STEP_TYPE_LONG_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {step.type === 'LAUNCH_APP' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`step-app-search-${idSuffix}`}
                className="text-xs font-medium text-slate-700"
              >
                Application cible
              </label>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {combinedAppCatalog.length} disponibles
              </span>
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id={`step-app-search-${idSuffix}`}
                type="search"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Rechercher une app (ex. WhatsApp, Chrome, Notes)..."
                className="w-full min-h-[42px] sm:min-h-[38px] pl-9 pr-3 py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl sm:rounded-lg bg-white">
              {combinedAppCatalog.length === 0 ? (
                <div className="p-3 text-xs text-slate-500 text-center">
                  Aucune application trouvée. Saisissez le package ci-dessous.
                </div>
              ) : (
                combinedAppCatalog.slice(0, 40).map((app) => {
                  const selected = step.packageName === app.packageName;
                  return (
                    <button
                      key={app.packageName}
                      type="button"
                      onClick={() => {
                        updateStep(step.id, {
                          packageName: app.packageName,
                          label:
                            step.label === STEP_TYPE_LONG_LABELS.LAUNCH_APP ||
                            step.label.startsWith('Ouvrir ')
                              ? `Ouvrir ${app.appName}`
                              : step.label,
                        });
                      }}
                      className={`w-full min-h-[42px] px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        selected ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium truncate">{app.appName}</div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          {app.packageName}
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="w-4 h-4 text-blue-600 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor={`step-package-${idSuffix}`}
                className="text-[11px] font-medium text-slate-500"
              >
                Identifiant de package (modifiable)
              </label>
              <input
                id={`step-package-${idSuffix}`}
                type="text"
                value={step.packageName ?? ''}
                onChange={(e) =>
                  updateStep(step.id, { packageName: e.target.value })
                }
                placeholder="com.exemple.application"
                className="min-h-[42px] sm:min-h-[38px] px-3 py-1.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            {isPackageBlocked && step.packageName && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                <span>Ce package n’est pas encore dans votre liste blanche.</span>
                <button
                  type="button"
                  onClick={() => onAllowPackage(step.packageName!)}
                  className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 bg-amber-600 text-white rounded-lg font-medium hover:bg-amber-700"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Autoriser en 1 clic</span>
                </button>
              </div>
            )}
          </div>
        )}

        {(step.type === 'WAIT_NODE' ||
          step.type === 'CLICK_NODE' ||
          step.type === 'COPY_NODE_TEXT' ||
          step.type === 'PASTE_TEXT') && (
          <>
            {capturedNodes.length > 0 && (
              <div className="flex flex-col gap-1.5 p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-blue-900">
                    Choisir depuis l’écran capturé ({capturedNodes.length})
                  </span>
                  <input
                    type="search"
                    aria-label="Filtrer les nœuds capturés"
                    value={nodeSearch}
                    onChange={(e) => setNodeSearch(e.target.value)}
                    placeholder="Filtrer..."
                    className="w-32 sm:w-44 min-h-[34px] px-2.5 py-1 text-xs bg-white border border-blue-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="max-h-32 overflow-y-auto divide-y divide-blue-100 bg-white rounded-lg border border-blue-100">
                  {filteredCapturedNodes.slice(0, 20).map((n, i) => (
                    <button
                      key={`${n.packageName}-${n.viewId}-${n.text}-${i}`}
                      type="button"
                      onClick={() => {
                        updateStep(step.id, {
                          selector: inferSelectorFromCapturedNode(n),
                        });
                        onNotify?.('Sélecteur rempli depuis l’écran réel');
                      }}
                      className="w-full min-h-[40px] px-2.5 py-1.5 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-900 truncate">
                        {n.text || n.contentDesc || n.viewId}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 truncate shrink-0 max-w-[45%]">
                        {n.viewId || n.packageName}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-slate-700">
                Critère de ciblage
              </span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {(
                  [
                    { id: 'resourceId', label: 'View ID' },
                    { id: 'text', label: 'Texte' },
                    { id: 'contentDescription', label: 'Description' },
                  ] as Array<{ id: NodeSelectorType; label: string }>
                ).map((opt) => {
                  const active = (step.selector?.by ?? 'resourceId') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateStep(step.id, {
                          selector: {
                            by: opt.id,
                            value: step.selector?.value ?? '',
                          },
                        })
                      }
                      className={`min-h-[38px] sm:min-h-[32px] px-2 py-1 text-xs font-medium rounded-lg transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor={`step-selector-value-${idSuffix}`}
                className="text-xs font-medium text-slate-700"
              >
                Valeur cible
              </label>
              <input
                id={`step-selector-value-${idSuffix}`}
                type="text"
                value={step.selector?.value ?? ''}
                onChange={(e) =>
                  updateStep(step.id, {
                    selector: {
                      by: step.selector?.by ?? 'resourceId',
                      value: e.target.value,
                    },
                  })
                }
                placeholder="com.droidflow.messaging:id/btn_send_message"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
              />
            </div>

            {step.type === 'WAIT_NODE' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Délai max (timeout)
                </span>
                <div className="flex items-center gap-1.5">
                  {[1500, 2500, 5000].map((ms) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => updateStep(step.id, { timeoutMs: ms })}
                      className={`min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-lg border ${
                        (step.timeoutMs ?? 2500) === ms
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {ms / 1000} s
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {step.type === 'PASTE_TEXT' && (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={`step-snippet-${idSuffix}`}
              className="text-xs font-medium text-slate-700"
            >
              Texte prédéfini à coller
            </label>
            <select
              id={`step-snippet-${idSuffix}`}
              value={step.snippetId ?? ''}
              onChange={(e) =>
                updateStep(step.id, { snippetId: e.target.value })
              }
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
            >
              <option value="">-- Saisir un texte personnalisé --</option>
              {snippets.map((sn) => (
                <option key={sn.id} value={sn.id}>
                  {sn.title} ({sn.category})
                </option>
              ))}
            </select>

            {!step.snippetId && (
              <>
                <textarea
                  aria-label="Texte personnalisé à coller"
                  rows={2}
                  value={step.customText ?? ''}
                  onChange={(e) =>
                    updateStep(step.id, { customText: e.target.value })
                  }
                  placeholder="Saisissez le texte à copier/coller..."
                  className="px-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {['{{date}}', '{{heure}}', '{{compteur}}', '{{presse_papier}}'].map(
                    (tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() =>
                          updateStep(step.id, {
                            customText: `${step.customText ?? ''}${
                              step.customText ? ' ' : ''
                            }${tok}`,
                          })
                        }
                        className="min-h-[34px] px-2.5 py-1 text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded-lg whitespace-nowrap shrink-0"
                      >
                        + {tok}
                      </button>
                    )
                  )}
                </div>
              </>
            )}

            {resolvedPastePreview && (
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                <span className="font-medium text-slate-500">Aperçu : </span>
                <span className="break-words">{resolvedPastePreview}</span>
              </div>
            )}
          </div>
        )}

        {step.type === 'DELAY' && (
          <div className="flex flex-col gap-2">
            <label
              htmlFor={`step-delay-${idSuffix}`}
              className="text-xs font-medium text-slate-700"
            >
              Durée de pause (ms)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[350, 500, 1000, 2000].map((ms) => {
                const clamped = Math.max(ms, securityPolicy.minHumanDelayMs);
                return (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => updateStep(step.id, { delayMs: clamped })}
                    className={`min-h-[38px] px-3 py-1 text-xs font-mono rounded-xl border ${
                      step.delayMs === clamped
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {clamped} ms
                  </button>
                );
              })}
              <input
                id={`step-delay-${idSuffix}`}
                type="number"
                min={securityPolicy.minHumanDelayMs}
                step={50}
                value={step.delayMs ?? securityPolicy.minHumanDelayMs}
                onChange={(e) =>
                  updateStep(step.id, {
                    delayMs: Number(e.target.value) || 350,
                  })
                }
                className="w-24 min-h-[38px] px-3 py-1 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const hideScriptOnMobile = mobileTab === 'logs';
  const hideLogsOnMobile = mobileTab !== 'logs';

  return (
    <div className="flex flex-col gap-3.5 sm:gap-5">
      {/* Scenario Selector & Quick Controls */}
      <div
        className={`${
          hideScriptOnMobile ? 'hidden xl:flex' : 'flex'
        } bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-3.5 flex-col gap-3`}
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex flex-col gap-1 min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="preset-script-select"
                className="text-xs font-medium text-slate-500"
              >
                Scénario actif
              </label>
              <button
                type="button"
                onClick={() => setEditingMeta((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
                <span>{editingMeta ? 'Terminer' : 'Renommer'}</span>
              </button>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <select
                id="preset-script-select"
                value={activeScript.id}
                onChange={(e) => {
                  setConfirmDeleteScript(false);
                  onSelectScript(e.target.value);
                }}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px] px-3 py-2 sm:py-1.5 text-base sm:text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 truncate"
              >
                {scripts.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onCreateScript}
                title="Nouveau scénario"
                aria-label="Créer un nouveau scénario"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Nouveau</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicateScript(activeScript.id)}
                title="Dupliquer ce scénario"
                aria-label="Dupliquer ce scénario"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] p-2 text-slate-600 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 transition-colors shrink-0"
              >
                <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              </button>
              {scripts.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmDeleteScript) {
                      setConfirmDeleteScript(false);
                      onDeleteScript(activeScript.id);
                    } else {
                      setConfirmDeleteScript(true);
                    }
                  }}
                  onBlur={() => setConfirmDeleteScript(false)}
                  aria-label={
                    confirmDeleteScript
                      ? 'Confirmer la suppression du scénario'
                      : 'Supprimer ce scénario'
                  }
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[38px] px-2.5 rounded-xl sm:rounded-lg border text-xs font-medium transition-colors shrink-0 ${
                    confirmDeleteScript
                      ? 'bg-red-600 text-white border-red-600'
                      : 'text-slate-500 bg-white border-slate-200 hover:text-red-600 hover:bg-red-50'
                  }`}
                >
                  <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                  {confirmDeleteScript && <span>Supprimer ?</span>}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-end justify-between sm:justify-end gap-2.5">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-500">
                Cycles (max {securityPolicy.maxLoopIterations})
              </span>
              <div className="inline-flex items-center border border-slate-200 rounded-xl sm:rounded-lg bg-slate-50 overflow-hidden">
                <button
                  type="button"
                  aria-label="Diminuer les répétitions"
                  onClick={() =>
                    onUpdateScript({
                      ...activeScript,
                      repeatCount: Math.max(1, activeScript.repeatCount - 1),
                    })
                  }
                  className="min-h-[44px] min-w-[40px] sm:min-h-[36px] sm:min-w-[34px] flex items-center justify-center text-slate-700 hover:bg-slate-200/70"
                >
                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="px-2.5 text-sm font-mono tabular-nums font-semibold text-slate-900">
                  {activeScript.repeatCount}
                </span>
                <button
                  type="button"
                  aria-label="Augmenter les répétitions"
                  onClick={() =>
                    onUpdateScript({
                      ...activeScript,
                      repeatCount: Math.min(
                        securityPolicy.maxLoopIterations,
                        activeScript.repeatCount + 1
                      ),
                    })
                  }
                  className="min-h-[44px] min-w-[40px] sm:min-h-[36px] sm:min-w-[34px] flex items-center justify-center text-slate-700 hover:bg-slate-200/70"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onStepByStep}
              disabled={isRunning || activeScript.steps.length === 0}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pas à pas</span>
            </button>
          </div>
        </div>

        {editingMeta && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 animate-df-fade-in">
            <input
              type="text"
              aria-label="Nom du scénario"
              value={activeScript.name}
              onChange={(e) =>
                onUpdateScript({ ...activeScript, name: e.target.value })
              }
              placeholder="Nom du scénario"
              className="min-h-[42px] px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              aria-label="Description du scénario"
              value={activeScript.description}
              onChange={(e) =>
                onUpdateScript({
                  ...activeScript,
                  description: e.target.value,
                })
              }
              placeholder="Description courte..."
              className="min-h-[42px] px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-xl"
            />
          </div>
        )}
      </div>

      {/* Security Validation Notice with 1-tap Allowlist Fix */}
      {!securityCheck.valid && (
        <div
          role="alert"
          className={`${
            hideScriptOnMobile ? 'hidden xl:flex' : 'flex'
          } p-3.5 bg-red-50 border border-red-200 rounded-2xl sm:rounded-xl flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-900`}
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="font-semibold">
                Exécution bloquée par la politique de sécurité
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {securityCheck.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          </div>
          {blockedPackagesInScript.length > 0 && (
            <div className="flex flex-wrap gap-1.5 shrink-0">
              {blockedPackagesInScript.map((pkg) => (
                <button
                  key={pkg}
                  type="button"
                  onClick={() => onAllowPackage(pkg)}
                  className="min-h-[38px] px-3 py-1.5 bg-red-700 text-white rounded-xl font-medium hover:bg-red-800 whitespace-nowrap"
                >
                  Autoriser {pkg.split('.').pop()}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Script Steps + Inline Mobile Accordion */}
      <div
        className={`${
          hideScriptOnMobile ? 'hidden xl:block' : 'block'
        } bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden`}
      >
        <div className="px-3.5 sm:px-4 py-3 border-b border-slate-200 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Étapes du scénario ({activeScript.steps.length})
            </h2>
            <span className="text-xs text-slate-500 hidden sm:inline truncate max-w-[55%]">
              {activeScript.description}
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {QUICK_ADD_TYPES.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => addStep(item.type)}
                className="min-h-[40px] sm:min-h-[32px] px-3 sm:px-2.5 py-1.5 sm:py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 active:scale-[0.98] whitespace-nowrap shrink-0"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {activeScript.steps.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aucune étape dans ce script. Touchez un bouton ci-dessus (ex. « + Ouvrir app ») pour commencer.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeScript.steps.map((step, index) => {
              const isSelected = selectedStep?.id === step.id;
              const isActiveRun = activeRunningStepIndex === index;
              return (
                <div
                  key={step.id}
                  className={`transition-colors ${
                    isActiveRun
                      ? 'bg-blue-50'
                      : isSelected
                        ? 'bg-slate-50/90'
                        : 'hover:bg-slate-50/60'
                  } ${!step.enabled ? 'opacity-60' : ''}`}
                >
                  <div className="px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectStep(isSelected ? null : step.id)
                      }
                      aria-expanded={isSelected}
                      className="flex-1 min-w-0 text-left flex items-center gap-2.5 min-h-[44px] sm:min-h-0"
                    >
                      <span className="text-xs font-mono tabular-nums text-slate-400 w-5 shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 truncate">
                            {step.label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 truncate font-mono mt-0.5">
                          <span className="text-blue-700 font-medium">
                            {STEP_TYPE_LABELS[step.type]}
                          </span>{' '}
                          · {describeStepSummary(step)}
                        </div>
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 lg:hidden shrink-0 transition-transform duration-150 ${
                          isSelected ? 'rotate-180 text-blue-600' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <div className="flex items-center justify-end gap-1 pl-7 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateStep(step.id, { enabled: !step.enabled })
                        }
                        aria-label={`${step.enabled ? 'Désactiver' : 'Activer'} l'étape ${step.label}`}
                        title={step.enabled ? 'Désactiver' : 'Activer'}
                        className={`min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg border transition-colors ${
                          step.enabled
                            ? 'text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                            : 'text-slate-400 border-slate-200 bg-white hover:bg-slate-100'
                        }`}
                      >
                        <Power
                          className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStep(index, -1)}
                        disabled={index === 0}
                        aria-label={`Monter l'étape ${step.label}`}
                        className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp
                          className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStep(index, 1)}
                        disabled={index === activeScript.steps.length - 1}
                        aria-label={`Descendre l'étape ${step.label}`}
                        className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown
                          className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateStep(index)}
                        aria-label={`Dupliquer l'étape ${step.label}`}
                        title="Dupliquer"
                        className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                      >
                        <Copy
                          className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                          aria-hidden="true"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteStep(step.id)}
                        aria-label={`Supprimer l'étape ${step.label}`}
                        className="min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                      >
                        <Trash2
                          className="w-4 h-4 sm:w-3.5 sm:h-3.5"
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>

                  {/* Mobile/Tablet Inline Accordion Editor (zero scroll ping-pong) */}
                  {isSelected && (
                    <div className="lg:hidden px-3.5 pb-4 pt-2 border-t border-slate-200/80 bg-white animate-df-fade-in">
                      {renderStepParameters(step, `inline-${step.id}`)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Desktop Step Parameters + Execution Trace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {selectedStep && (
          <div className="hidden lg:flex lg:col-span-6 bg-white border border-slate-200 rounded-xl p-4 flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Paramètres de l’étape
              </h3>
              <span className="text-xs text-slate-500 truncate">
                {STEP_TYPE_LONG_LABELS[selectedStep.type]}
              </span>
            </div>
            {renderStepParameters(selectedStep, 'desktop')}
          </div>
        )}

        {/* Execution Trace Table / Mobile Log List */}
        <div
          className={`${
            hideLogsOnMobile ? 'hidden xl:block' : 'block'
          } ${
            selectedStep && mobileTab !== 'logs'
              ? 'lg:col-span-6'
              : 'lg:col-span-12'
          } bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden`}
        >
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Journal du simulateur ({logs.length})
            </h3>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="min-h-[36px] sm:min-h-0 px-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Effacer
              </button>
            )}
          </div>

          {logs.length === 0 ? (
            <div className="px-4 py-8 text-xs text-slate-500 text-center">
              Lancez une simulation pour observer les appels AccessibilityService étape par étape.
            </div>
          ) : (
            <>
              <div className="sm:hidden divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {logs.map((entry) => {
                  const statusColor =
                    entry.level === 'success'
                      ? 'text-emerald-700'
                      : entry.level === 'security' || entry.level === 'error'
                        ? 'text-red-700'
                        : entry.level === 'warning'
                          ? 'text-amber-700'
                          : 'text-slate-700';
                  return (
                    <div key={entry.id} className="px-4 py-3 flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                        <span>
                          {entry.stepIndex >= 0
                            ? `Étape #${entry.stepIndex + 1}`
                            : 'Système'}
                        </span>
                        <span>{entry.timestampMs} ms</span>
                      </div>
                      <div className={`text-xs leading-relaxed ${statusColor}`}>
                        {entry.message}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden sm:block overflow-x-auto max-h-[320px] overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-medium">Étape</th>
                      <th className="py-2 px-3 font-medium">Résultat</th>
                      <th className="py-2 px-3 font-medium text-right">Temps</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logs.map((entry) => {
                      const statusColor =
                        entry.level === 'success'
                          ? 'text-emerald-700'
                          : entry.level === 'security' || entry.level === 'error'
                            ? 'text-red-700'
                            : entry.level === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-600';
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                            {entry.stepIndex >= 0
                              ? `#${entry.stepIndex + 1}`
                              : 'SYS'}
                          </td>
                          <td className={`py-2 px-3 ${statusColor}`}>
                            {entry.message}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-500 text-right whitespace-nowrap">
                            {entry.timestampMs} ms
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
