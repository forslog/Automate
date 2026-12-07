import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Plus,
  ShieldAlert,
  StepForward,
  Trash2,
  Power,
} from 'lucide-react';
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
  onUpdateScript: (updated: AutomationScript) => void;
  selectedStepId: string | null;
  onSelectStep: (stepId: string | null) => void;
  snippets: TextSnippet[];
  securityPolicy: SecurityPolicy;
  securityCheck: { valid: boolean; issues: string[] };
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

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = ({
  scripts,
  activeScript,
  onSelectScript,
  onCreateScript,
  onUpdateScript,
  selectedStepId,
  onSelectStep,
  snippets,
  securityPolicy,
  securityCheck,
  isRunning,
  activeRunningStepIndex,
  onStepByStep,
  logs,
  onClearLogs,
  mobileTab = 'script',
  installedApps = [],
  capturedNodes = [],
}) => {
  const selectedStep =
    activeScript.steps.find((s) => s.id === selectedStepId) ??
    activeScript.steps[0] ??
    null;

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

  const deleteStep = (stepId: string) => {
    const nextSteps = activeScript.steps.filter((s) => s.id !== stepId);
    onUpdateScript({ ...activeScript, steps: nextSteps });
    if (selectedStepId === stepId) {
      onSelectStep(nextSteps[0]?.id ?? null);
    }
  };

  const addStep = (type: StepType) => {
    const id = `step_${Date.now()}`;
    const base: AutomationStep = {
      id,
      type,
      label: STEP_TYPE_LABELS[type],
      enabled: true,
    };

    if (type === 'LAUNCH_APP') {
      base.packageName =
        securityPolicy.allowedPackages[0] ?? 'com.droidflow.notes';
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
  };

  const describeStepSummary = (step: AutomationStep): string => {
    if (step.type === 'LAUNCH_APP') {
      const app = step.packageName ? SIMULATED_APPS[step.packageName] : null;
      return app ? `${app.appName} (${step.packageName})` : step.packageName ?? 'Package non défini';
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

  const availablePackages = Object.values(SIMULATED_APPS).filter(
    (app) => app.packageName !== 'com.android.launcher'
  );

  const hideScriptOnMobile = mobileTab === 'logs';
  const hideLogsOnMobile = mobileTab !== 'logs';

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* Workspace Preset & Step-by-Step Toolbar */}
      <div
        className={`${
          hideScriptOnMobile ? 'hidden xl:flex' : 'flex'
        } bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-3.5 flex-col sm:flex-row sm:flex-wrap sm:items-end justify-between gap-3`}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3 min-w-0 flex-1">
          <div className="flex flex-col gap-1 min-w-0 flex-1 sm:max-w-sm">
            <label
              htmlFor="preset-script-select"
              className="text-xs font-medium text-slate-500"
            >
              Scénario d’automatisation
            </label>
            <div className="flex items-center gap-2 min-w-0">
              <select
                id="preset-script-select"
                value={activeScript.id}
                onChange={(e) => onSelectScript(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 truncate"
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
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Nouveau</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-end gap-2.5 sm:gap-3">
            <div className="flex flex-col gap-1">
              <label
                htmlFor="script-repeat-input"
                className="text-xs font-medium text-slate-500 truncate"
              >
                Répétitions (max {securityPolicy.maxLoopIterations})
              </label>
              <input
                id="script-repeat-input"
                type="number"
                min={1}
                max={10}
                value={activeScript.repeatCount}
                onChange={(e) =>
                  onUpdateScript({
                    ...activeScript,
                    repeatCount: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="w-full sm:w-20 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-base sm:text-sm font-mono tabular-nums text-slate-900 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <button
              type="button"
              onClick={onStepByStep}
              disabled={isRunning || activeScript.steps.length === 0}
              className="self-end inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <StepForward className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pas à pas</span>
            </button>
          </div>
        </div>
      </div>

      {/* Security Validation Notice if blocked */}
      {!securityCheck.valid && (
        <div
          role="alert"
          className={`${
            hideScriptOnMobile ? 'hidden xl:flex' : 'flex'
          } p-3.5 bg-red-50 border border-red-200 rounded-2xl sm:rounded-xl items-start gap-3 text-xs text-red-900`}
        >
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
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
      )}

      {/* Script Steps + Quick Add Bar */}
      <div
        className={`${
          hideScriptOnMobile ? 'hidden xl:block' : 'block'
        } bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden`}
      >
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              Séquence d’actions ({activeScript.steps.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeScript.description}
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
            <button
              type="button"
              onClick={() => addStep('LAUNCH_APP')}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              + Ouvrir app
            </button>
            <button
              type="button"
              onClick={() => addStep('CLICK_NODE')}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              + Cliquer bouton
            </button>
            <button
              type="button"
              onClick={() => addStep('COPY_NODE_TEXT')}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              + Copier texte
            </button>
            <button
              type="button"
              onClick={() => addStep('PASTE_TEXT')}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              + Coller texte
            </button>
            <button
              type="button"
              onClick={() => addStep('DELAY')}
              className="min-h-[40px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              + Pause
            </button>
          </div>
        </div>

        {activeScript.steps.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aucune étape dans ce script. Utilisez les boutons ci-dessus ou l’inspecteur Android pour ajouter une action.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeScript.steps.map((step, index) => {
              const isSelected = selectedStep?.id === step.id;
              const isActiveRun = activeRunningStepIndex === index;
              return (
                <div
                  key={step.id}
                  className={`px-3.5 sm:px-4 py-3 sm:py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 transition-colors ${
                    isActiveRun
                      ? 'bg-blue-50'
                      : isSelected
                        ? 'bg-slate-50'
                        : 'hover:bg-slate-50/70'
                  } ${!step.enabled ? 'opacity-55' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectStep(step.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-3 min-h-[44px] sm:min-h-0"
                  >
                    <span className="text-xs font-mono tabular-nums text-slate-400 w-6 shrink-0">
                      {String(index + 1).padStart(2, '0')}.
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {step.label}
                      </div>
                      <div className="text-xs text-slate-500 truncate font-mono">
                        {STEP_TYPE_LABELS[step.type]} · {describeStepSummary(step)}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center justify-end gap-1.5 sm:gap-1 pl-9 sm:pl-0 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        updateStep(step.id, { enabled: !step.enabled })
                      }
                      aria-label={`${step.enabled ? 'Désactiver' : 'Activer'} l'étape ${step.label}`}
                      title={step.enabled ? 'Désactiver' : 'Activer'}
                      className={`min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg border transition-colors ${
                        step.enabled
                          ? 'text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100'
                          : 'text-slate-400 border-slate-200 bg-white hover:bg-slate-100'
                      }`}
                    >
                      <Power className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(index, -1)}
                      disabled={index === 0}
                      aria-label={`Monter l'étape ${step.label}`}
                      className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowUp className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveStep(index, 1)}
                      disabled={index === activeScript.steps.length - 1}
                      aria-label={`Descendre l'étape ${step.label}`}
                      className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                    >
                      <ArrowDown className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteStep(step.id)}
                      aria-label={`Supprimer l'étape ${step.label}`}
                      className="min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Step Parameters + Execution Trace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {selectedStep && (
          <div
            className={`${
              hideScriptOnMobile ? 'hidden xl:flex' : 'flex'
            } lg:col-span-6 bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 flex-col gap-3.5`}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Paramètres de l’étape
              </h3>
              <span className="text-xs text-slate-500 truncate">
                {STEP_TYPE_LABELS[selectedStep.type]}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="step-label-input"
                  className="text-xs font-medium text-slate-700"
                >
                  Nom de l’étape
                </label>
                <input
                  id="step-label-input"
                  type="text"
                  value={selectedStep.label}
                  onChange={(e) =>
                    updateStep(selectedStep.id, { label: e.target.value })
                  }
                  className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="step-type-select"
                  className="text-xs font-medium text-slate-700"
                >
                  Type d’action d’accessibilité
                </label>
                <select
                  id="step-type-select"
                  value={selectedStep.type}
                  onChange={(e) =>
                    updateStep(selectedStep.id, {
                      type: e.target.value as StepType,
                    })
                  }
                  className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  {Object.entries(STEP_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              {selectedStep.type === 'LAUNCH_APP' && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="step-package-input"
                    className="text-xs font-medium text-slate-700"
                  >
                    Package Android cible
                  </label>
                  <select
                    aria-label="Choisir une application"
                    value={selectedStep.packageName ?? ''}
                    onChange={(e) =>
                      updateStep(selectedStep.id, {
                        packageName: e.target.value,
                      })
                    }
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                  >
                    {installedApps.length > 0 && (
                      <optgroup label="Applications installées sur le téléphone">
                        {installedApps.map((app) => (
                          <option key={app.packageName} value={app.packageName}>
                            {app.appName} ({app.packageName})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Applications simulées (atelier)">
                      {availablePackages.map((app) => (
                        <option key={app.packageName} value={app.packageName}>
                          {app.appName} ({app.packageName})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <input
                    id="step-package-input"
                    type="text"
                    value={selectedStep.packageName ?? ''}
                    onChange={(e) =>
                      updateStep(selectedStep.id, {
                        packageName: e.target.value,
                      })
                    }
                    placeholder="com.exemple.application"
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                  />
                </div>
              )}

              {(selectedStep.type === 'WAIT_NODE' ||
                selectedStep.type === 'CLICK_NODE' ||
                selectedStep.type === 'COPY_NODE_TEXT' ||
                selectedStep.type === 'PASTE_TEXT') && (
                <>
                  {capturedNodes.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor="step-captured-node-select"
                        className="text-xs font-medium text-blue-700"
                      >
                        Remplir depuis un élément capturé du téléphone
                      </label>
                      <select
                        id="step-captured-node-select"
                        value=""
                        onChange={(e) => {
                          const idx = Number(e.target.value);
                          const picked = capturedNodes[idx];
                          if (!picked) return;
                          updateStep(selectedStep.id, {
                            selector: inferSelectorFromCapturedNode(picked),
                          });
                        }}
                        className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-sm bg-blue-50 border border-blue-200 rounded-xl sm:rounded-lg text-slate-900"
                      >
                        <option value="">
                          -- Choisir parmi {capturedNodes.length} éléments capturés --
                        </option>
                        {capturedNodes.map((n, i) => (
                          <option
                            key={`${n.packageName}-${n.viewId}-${n.text}-${i}`}
                            value={i}
                          >
                            {n.text || n.contentDesc || n.viewId} (
                            {n.viewId || n.packageName})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="step-selector-by"
                      className="text-xs font-medium text-slate-700"
                    >
                      Critère AccessibilityNodeInfo
                    </label>
                    <select
                      id="step-selector-by"
                      value={selectedStep.selector?.by ?? 'resourceId'}
                      onChange={(e) =>
                        updateStep(selectedStep.id, {
                          selector: {
                            by: e.target.value as NodeSelectorType,
                            value: selectedStep.selector?.value ?? '',
                          },
                        })
                      }
                      className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                    >
                      <option value="resourceId">View ID (resource-id)</option>
                      <option value="text">Texte visible</option>
                      <option value="contentDescription">
                        Description d’accessibilité
                      </option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="step-selector-value"
                      className="text-xs font-medium text-slate-700"
                    >
                      Valeur cible
                    </label>
                    <input
                      id="step-selector-value"
                      type="text"
                      value={selectedStep.selector?.value ?? ''}
                      onChange={(e) =>
                        updateStep(selectedStep.id, {
                          selector: {
                            by: selectedStep.selector?.by ?? 'resourceId',
                            value: e.target.value,
                          },
                        })
                      }
                      placeholder="com.droidflow.messaging:id/btn_send_message"
                      className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                    />
                  </div>
                </>
              )}

              {selectedStep.type === 'PASTE_TEXT' && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="step-snippet-select"
                    className="text-xs font-medium text-slate-700"
                  >
                    Texte prédéfini à copier / coller
                  </label>
                  <select
                    id="step-snippet-select"
                    value={selectedStep.snippetId ?? ''}
                    onChange={(e) =>
                      updateStep(selectedStep.id, { snippetId: e.target.value })
                    }
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                  >
                    <option value="">-- Texte personnalisé --</option>
                    {snippets.map((sn) => (
                      <option key={sn.id} value={sn.id}>
                        {sn.title} ({sn.category})
                      </option>
                    ))}
                  </select>
                  {!selectedStep.snippetId && (
                    <textarea
                      aria-label="Texte personnalisé à coller"
                      rows={2}
                      value={selectedStep.customText ?? ''}
                      onChange={(e) =>
                        updateStep(selectedStep.id, {
                          customText: e.target.value,
                        })
                      }
                      placeholder="Saisissez le texte à copier/coller..."
                      className="mt-1 px-3 py-2 sm:py-1.5 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                    />
                  )}
                </div>
              )}

              {selectedStep.type === 'DELAY' && (
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="step-delay-input"
                    className="text-xs font-medium text-slate-700"
                  >
                    Durée de pause (ms)
                  </label>
                  <input
                    id="step-delay-input"
                    type="number"
                    min={securityPolicy.minHumanDelayMs}
                    step={50}
                    value={selectedStep.delayMs ?? securityPolicy.minHumanDelayMs}
                    onChange={(e) =>
                      updateStep(selectedStep.id, {
                        delayMs: Number(e.target.value) || 350,
                      })
                    }
                    className="min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-base sm:text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-xl sm:rounded-lg"
                  />
                </div>
              )}
            </div>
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
              Journal d’exécution ({logs.length})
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
              Lancez une exécution pour observer les appels AccessibilityService en direct.
            </div>
          ) : (
            <>
              {/* Mobile Log Cards */}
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

              {/* Desktop / Tablet Log Table */}
              <div className="hidden sm:block overflow-x-auto max-h-[280px] overflow-y-auto">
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
