import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { AndroidSimulator } from './components/AndroidSimulator';
import { CiCdWorkflowView } from './components/CiCdWorkflowView';
import { KotlinExportView } from './components/KotlinExportView';
import { ScriptEditorView } from './components/ScriptEditorView';
import { SecurityPolicyView } from './components/SecurityPolicyView';
import { SnippetsLibraryView } from './components/SnippetsLibraryView';
import {
  createInitialDeviceState,
  executeAutomationStep,
  validateScriptSecurity,
} from './engine/executor';
import {
  DEFAULT_SECURITY_POLICY,
  INITIAL_SNIPPETS,
  PRESET_SCRIPTS,
  SIMULATED_APPS,
} from './engine/presets';
import type {
  AccessibilityNode,
  AutomationScript,
  AutomationStep,
  DeviceRuntimeState,
  ExecutionLogEntry,
  SecurityPolicy,
  TextSnippet,
} from './engine/types';

type ActiveView = 'editor' | 'snippets' | 'kotlin' | 'cicd' | 'security';

const STORAGE_KEYS = {
  scripts: 'droidflow_scripts_v2',
  snippets: 'droidflow_snippets_v2',
  policy: 'droidflow_policy_v2',
  activeScriptId: 'droidflow_active_script_v2',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('editor');
  const [scripts, setScripts] = useState<AutomationScript[]>(() =>
    loadFromStorage(STORAGE_KEYS.scripts, PRESET_SCRIPTS)
  );
  const [activeScriptId, setActiveScriptId] = useState<string>(() =>
    loadFromStorage(STORAGE_KEYS.activeScriptId, PRESET_SCRIPTS[0].id)
  );
  const [snippets, setSnippets] = useState<TextSnippet[]>(() =>
    loadFromStorage(STORAGE_KEYS.snippets, INITIAL_SNIPPETS)
  );
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicy>(() =>
    loadFromStorage(STORAGE_KEYS.policy, DEFAULT_SECURITY_POLICY)
  );

  const [selectedStepId, setSelectedStepId] = useState<string | null>(
    () => PRESET_SCRIPTS[0].steps[0]?.id ?? null
  );
  const [deviceState, setDeviceState] = useState<DeviceRuntimeState>(() =>
    createInitialDeviceState()
  );
  const [logs, setLogs] = useState<ExecutionLogEntry[]>([]);
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [inspectorMode, setInspectorMode] = useState(false);
  const [inspectedNode, setInspectedNode] = useState<AccessibilityNode | null>(
    null
  );

  const [isRunning, setIsRunning] = useState(false);
  const [activeRunningStepIndex, setActiveRunningStepIndex] = useState<
    number | null
  >(null);
  const [stepCursor, setStepCursor] = useState(0);

  const runAbortRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.scripts, JSON.stringify(scripts));
      localStorage.setItem(STORAGE_KEYS.snippets, JSON.stringify(snippets));
      localStorage.setItem(STORAGE_KEYS.policy, JSON.stringify(securityPolicy));
      localStorage.setItem(
        STORAGE_KEYS.activeScriptId,
        JSON.stringify(activeScriptId)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [scripts, snippets, securityPolicy, activeScriptId]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === activeScriptId) ?? scripts[0],
    [scripts, activeScriptId]
  );

  const securityCheck = useMemo(
    () => validateScriptSecurity(activeScript, securityPolicy),
    [activeScript, securityPolicy]
  );

  const stopExecution = () => {
    runAbortRef.current = true;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsRunning(false);
    setActiveRunningStepIndex(null);
  };

  const handleSelectScript = (scriptId: string) => {
    stopExecution();
    setActiveScriptId(scriptId);
    const target = scripts.find((s) => s.id === scriptId);
    setSelectedStepId(target?.steps[0]?.id ?? null);
    setStepCursor(0);
    setHighlightedNodeId(null);
  };

  const handleCreateScript = () => {
    stopExecution();
    const id = `script_${Date.now()}`;
    const created: AutomationScript = {
      id,
      name: `Nouveau script ${scripts.length + 1}`,
      description: 'Script personnalisé sans root par services d’accessibilité.',
      targetPackage:
        securityPolicy.allowedPackages[0] ?? 'com.droidflow.messaging',
      repeatCount: 1,
      steps: [
        {
          id: `st_${Date.now()}`,
          type: 'LAUNCH_APP',
          label: 'Ouvrir Messagerie Pro',
          enabled: true,
          packageName:
            securityPolicy.allowedPackages[0] ?? 'com.droidflow.messaging',
        },
      ],
    };
    setScripts((prev) => [...prev, created]);
    setActiveScriptId(id);
    setSelectedStepId(created.steps[0].id);
    setStepCursor(0);
  };

  const handleUpdateScript = (updated: AutomationScript) => {
    setScripts((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  const handleResetDevice = () => {
    stopExecution();
    setDeviceState(createInitialDeviceState());
    setHighlightedNodeId(null);
    setInspectedNode(null);
    setStepCursor(0);
  };

  const handleStepByStep = () => {
    if (isRunning || activeScript.steps.length === 0) return;
    if (!securityCheck.valid) {
      setLogs((prev) => [
        ...prev,
        {
          id: `sec_block_${Date.now()}`,
          stepIndex: -1,
          stepId: 'security',
          action: 'SECURITY',
          level: 'security',
          message: securityCheck.issues[0] ?? 'Exécution bloquée par sécurité.',
          timestampMs: 0,
        },
      ]);
      return;
    }

    const idx = stepCursor % activeScript.steps.length;
    const step = activeScript.steps[idx];
    const outcome = executeAutomationStep({
      step,
      stepIndex: idx,
      state: deviceState,
      snippets,
      policy: securityPolicy,
      timestampMs: (idx + 1) * 350,
    });

    setDeviceState(outcome.nextState);
    setHighlightedNodeId(outcome.highlightedNodeId);
    setActiveRunningStepIndex(idx);
    setLogs((prev) => [...prev, outcome.log]);
    setStepCursor(idx + 1);
  };

  const handleRunAll = () => {
    if (isRunning) {
      stopExecution();
      setLogs((prev) => [
        ...prev,
        {
          id: `abort_${Date.now()}`,
          stepIndex: -1,
          stepId: 'abort',
          action: 'SYSTEM',
          level: 'warning',
          message: 'Exécution interrompue manuellement par l’utilisateur.',
          timestampMs: 0,
        },
      ]);
      return;
    }

    if (!securityCheck.valid) {
      setActiveView('editor');
      setLogs((prev) => [
        ...prev,
        {
          id: `sec_block_${Date.now()}`,
          stepIndex: -1,
          stepId: 'security',
          action: 'SECURITY',
          level: 'security',
          message:
            securityCheck.issues[0] ??
            'Exécution refusée par la politique de sécurité.',
          timestampMs: 0,
        },
      ]);
      return;
    }

    setActiveView('editor');
    runAbortRef.current = false;
    setIsRunning(true);
    setLogs([]);
    setHighlightedNodeId(null);

    let currentRuntime = createInitialDeviceState();
    setDeviceState(currentRuntime);

    const startTime = Date.now();
    const totalRepeats = Math.min(
      Math.max(1, activeScript.repeatCount),
      securityPolicy.maxLoopIterations
    );

    const runStep = (idx: number, iteration: number, totalExecuted: number) => {
      if (runAbortRef.current) return;

      if (totalExecuted >= securityPolicy.maxStepsPerRun) {
        setIsRunning(false);
        setActiveRunningStepIndex(null);
        setLogs((prev) => [
          ...prev,
          {
            id: `limit_${Date.now()}`,
            stepIndex: -1,
            stepId: 'limit',
            action: 'SECURITY',
            level: 'security',
            message: `Arrêt automatique : plafond de ${securityPolicy.maxStepsPerRun} actions atteint.`,
            timestampMs: Date.now() - startTime,
          },
        ]);
        return;
      }

      if (idx >= activeScript.steps.length) {
        if (iteration < totalRepeats) {
          const nextIter = iteration + 1;
          currentRuntime = { ...currentRuntime, iteration: nextIter };
          setDeviceState(currentRuntime);
          runStep(0, nextIter, totalExecuted);
          return;
        }
        setIsRunning(false);
        setActiveRunningStepIndex(null);
        setHighlightedNodeId(null);
        setLogs((prev) => [
          ...prev,
          {
            id: `done_${Date.now()}`,
            stepIndex: -1,
            stepId: 'done',
            action: 'SYSTEM',
            level: 'success',
            message: `Scénario terminé avec succès (${totalRepeats} cycle${totalRepeats > 1 ? 's' : ''}).`,
            timestampMs: Date.now() - startTime,
          },
        ]);
        return;
      }

      const step = activeScript.steps[idx];
      setActiveRunningStepIndex(idx);

      const outcome = executeAutomationStep({
        step,
        stepIndex: idx,
        state: currentRuntime,
        snippets,
        policy: securityPolicy,
        timestampMs: Date.now() - startTime,
      });

      currentRuntime = outcome.nextState;
      setDeviceState(currentRuntime);
      setHighlightedNodeId(outcome.highlightedNodeId);
      setLogs((prev) => [...prev, outcome.log]);

      if (!outcome.ok) {
        setIsRunning(false);
        setActiveRunningStepIndex(null);
        return;
      }

      const waitMs =
        step.type === 'DELAY'
          ? Math.min(
              1500,
              Math.max(step.delayMs ?? 350, securityPolicy.minHumanDelayMs)
            )
          : Math.max(420, securityPolicy.minHumanDelayMs);

      timerRef.current = window.setTimeout(() => {
        runStep(idx + 1, iteration, totalExecuted + 1);
      }, waitMs);
    };

    runStep(0, 1, 0);
  };

  const handleInteractiveNodeClick = (node: AccessibilityNode) => {
    const manualStep: AutomationStep = node.editable
      ? {
          id: `manual_paste_${Date.now()}`,
          type: 'PASTE_TEXT',
          label: `Saisie manuelle sur ${node.viewIdResourceName}`,
          enabled: true,
          selector: { by: 'resourceId', value: node.viewIdResourceName },
          snippetId: snippets[0]?.id,
        }
      : {
          id: `manual_click_${Date.now()}`,
          type: 'CLICK_NODE',
          label: `Clic manuel sur ${node.text}`,
          enabled: true,
          selector: { by: 'resourceId', value: node.viewIdResourceName },
        };

    const outcome = executeAutomationStep({
      step: manualStep,
      stepIndex: -1,
      state: deviceState,
      snippets,
      policy: securityPolicy,
      timestampMs: 0,
    });
    setDeviceState(outcome.nextState);
    setHighlightedNodeId(outcome.highlightedNodeId);
  };

  const handleGlobalBack = () => {
    const app = SIMULATED_APPS[deviceState.currentPackage];
    if (app && deviceState.currentScreenId !== app.initialScreenId) {
      setDeviceState((prev) => ({
        ...prev,
        currentScreenId: app.initialScreenId,
      }));
    } else {
      setDeviceState((prev) => ({
        ...prev,
        currentPackage: 'com.android.launcher',
        currentScreenId: 'home',
      }));
    }
  };

  const handleGlobalHome = () => {
    setDeviceState((prev) => ({
      ...prev,
      currentPackage: 'com.android.launcher',
      currentScreenId: 'home',
    }));
  };

  const handleAddStepFromInspector = (
    node: AccessibilityNode,
    type: 'CLICK_NODE' | 'COPY_NODE_TEXT' | 'PASTE_TEXT'
  ) => {
    const id = `insp_${Date.now()}`;
    const newStep: AutomationStep =
      type === 'CLICK_NODE'
        ? {
            id,
            type: 'CLICK_NODE',
            label: `Cliquer sur "${node.text || node.contentDescription || 'Bouton'}"`,
            enabled: true,
            selector: { by: 'resourceId', value: node.viewIdResourceName },
          }
        : type === 'COPY_NODE_TEXT'
          ? {
              id,
              type: 'COPY_NODE_TEXT',
              label: `Copier texte de "${node.contentDescription || node.text || 'Élément'}"`,
              enabled: true,
              selector: { by: 'resourceId', value: node.viewIdResourceName },
            }
          : {
              id,
              type: 'PASTE_TEXT',
              label: `Coller texte dans "${node.contentDescription || 'Champ'}"`,
              enabled: true,
              selector: { by: 'resourceId', value: node.viewIdResourceName },
              snippetId: snippets[0]?.id,
            };

    handleUpdateScript({
      ...activeScript,
      steps: [...activeScript.steps, newStep],
    });
    setSelectedStepId(id);
  };

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'editor', label: 'Éditeur' },
    { id: 'snippets', label: 'Textes prédéfinis' },
    { id: 'kotlin', label: 'Code Kotlin' },
    { id: 'cicd', label: 'CI/CD' },
    { id: 'security', label: 'Sécurité' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — 4 concise single-line nav links — 1 primary CTA */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('editor');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            DroidFlow Studio
          </a>

          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-slate-900 border-blue-600'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRunAll}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                isRunning
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              {isRunning ? (
                <Square className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isRunning ? 'Arrêter le script' : 'Exécuter le script'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Row (non-sticky) */}
      <div className="md:hidden bg-white border-b border-slate-200 px-4 py-2 flex items-center gap-1 overflow-x-auto">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-6 py-6 flex flex-col gap-6">
        {/* Contextual View Intro (clean typography, zero-pill metadata) */}
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 text-balance">
              {activeView === 'editor' &&
                'Éditeur de scripts & simulateur d’accessibilité Android'}
              {activeView === 'snippets' &&
                'Bibliothèque de textes prédéfinis'}
              {activeView === 'kotlin' &&
                'Export du service AccessibilityService (Kotlin)'}
              {activeView === 'cicd' &&
                'Workflow CI/CD : APK versionnés & publication web'}
              {activeView === 'security' &&
                'Politique de sécurité & exécution sans root'}
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Automatisation d’interface par API officielle Android · Sans root requis · {securityPolicy.allowedPackages.length} applications autorisées
            </p>
          </div>
        </div>

        {activeView === 'editor' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8">
              <ScriptEditorView
                scripts={scripts}
                activeScript={activeScript}
                onSelectScript={handleSelectScript}
                onCreateScript={handleCreateScript}
                onUpdateScript={handleUpdateScript}
                selectedStepId={selectedStepId}
                onSelectStep={setSelectedStepId}
                snippets={snippets}
                securityPolicy={securityPolicy}
                securityCheck={securityCheck}
                isRunning={isRunning}
                activeRunningStepIndex={activeRunningStepIndex}
                onStepByStep={handleStepByStep}
                logs={logs}
                onClearLogs={() => setLogs([])}
              />
            </div>

            <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4">
              <AndroidSimulator
                deviceState={deviceState}
                highlightedNodeId={highlightedNodeId}
                inspectorMode={inspectorMode}
                onToggleInspector={() => {
                  setInspectorMode((prev) => !prev);
                  setInspectedNode(null);
                }}
                inspectedNode={inspectedNode}
                onInspectNode={setInspectedNode}
                onInteractiveNodeClick={handleInteractiveNodeClick}
                onGlobalBack={handleGlobalBack}
                onGlobalHome={handleGlobalHome}
                onResetDevice={handleResetDevice}
                onAddClickStepFromNode={(node) =>
                  handleAddStepFromInspector(node, 'CLICK_NODE')
                }
                onAddCopyStepFromNode={(node) =>
                  handleAddStepFromInspector(node, 'COPY_NODE_TEXT')
                }
                onAddPasteStepFromNode={(node) =>
                  handleAddStepFromInspector(node, 'PASTE_TEXT')
                }
              />
            </aside>
          </div>
        )}

        {activeView === 'snippets' && (
          <SnippetsLibraryView
            snippets={snippets}
            onAddSnippet={(sn) => setSnippets((prev) => [...prev, sn])}
            onUpdateSnippet={(updated) =>
              setSnippets((prev) =>
                prev.map((s) => (s.id === updated.id ? updated : s))
              )
            }
            onDeleteSnippet={(id) =>
              setSnippets((prev) => prev.filter((s) => s.id !== id))
            }
          />
        )}

        {activeView === 'kotlin' && (
          <KotlinExportView
            script={activeScript}
            snippets={snippets}
            policy={securityPolicy}
          />
        )}

        {activeView === 'cicd' && <CiCdWorkflowView />}

        {activeView === 'security' && (
          <SecurityPolicyView
            policy={securityPolicy}
            onUpdatePolicy={setSecurityPolicy}
            onResetDefaults={() => setSecurityPolicy(DEFAULT_SECURITY_POLICY)}
          />
        )}
      </main>
    </div>
  );
}
