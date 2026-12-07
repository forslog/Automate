import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  Code2,
  Eye,
  FileText,
  GitBranch,
  Layers,
  Play,
  Settings,
  ShieldCheck,
  Smartphone,
  Square,
  Terminal,
  Workflow,
} from 'lucide-react';
import droidflowAppIcon from './assets/images/droidflow_app_icon_1796653522624.jpg';
import { AndroidSimulator } from './components/AndroidSimulator';
import { CiCdWorkflowView } from './components/CiCdWorkflowView';
import { KotlinExportView } from './components/KotlinExportView';
import { ScriptEditorView } from './components/ScriptEditorView';
import { SecurityPolicyView } from './components/SecurityPolicyView';
import { SnippetsLibraryView } from './components/SnippetsLibraryView';
import {
  clearNativeCapturedNodes,
  clearNativeExecutionLogs,
  getInstalledAndroidApps,
  getNativeAndroidStatus,
  getNativeCapturedNodes,
  getNativeExecutionLogs,
  inferSelectorFromCapturedNode,
  isInsideAndroidApk,
  openNativeAccessibilitySettings,
  openNativeBatterySettings,
  runScriptOnDevice,
  setNativeCaptureMode,
  setNativeFloatingOverlay,
  stopDeviceAutomation,
  type CapturedAndroidNode,
  type InstalledAndroidApp,
  type NativeAndroidStatus,
  type NativeExecutionLog,
} from './engine/androidBridge';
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
type MobileEditorTab = 'script' | 'simulator' | 'logs';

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
  const [mobileEditorTab, setMobileEditorTab] =
    useState<MobileEditorTab>('script');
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

  const inApk = useMemo(() => isInsideAndroidApk(), []);
  const [nativeStatus, setNativeStatus] = useState<NativeAndroidStatus | null>(
    () => getNativeAndroidStatus()
  );
  const [installedApps, setInstalledApps] = useState<InstalledAndroidApp[]>(() =>
    getInstalledAndroidApps()
  );
  const [capturedNodes, setCapturedNodes] = useState<CapturedAndroidNode[]>(() =>
    getNativeCapturedNodes()
  );
  const [nativeLogs, setNativeLogs] = useState<NativeExecutionLog[]>(() =>
    getNativeExecutionLogs()
  );
  const [showCapturedPanel, setShowCapturedPanel] = useState(false);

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
    if (!inApk) return;
    const syncNative = () => {
      setNativeStatus(getNativeAndroidStatus());
      setCapturedNodes(getNativeCapturedNodes());
      setNativeLogs(getNativeExecutionLogs());
    };
    window.__onAndroidBridgeUpdate = syncNative;
    setInstalledApps(getInstalledAndroidApps());
    syncNative();
    const id = window.setInterval(syncNative, 1200);
    return () => {
      window.clearInterval(id);
      if (window.__onAndroidBridgeUpdate === syncNative) {
        delete window.__onAndroidBridgeUpdate;
      }
    };
  }, [inApk]);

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
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileEditorTab('simulator');
    }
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

  const handleAddCapturedAndroidNode = (
    node: CapturedAndroidNode,
    type: 'CLICK_NODE' | 'COPY_NODE_TEXT' | 'PASTE_TEXT'
  ) => {
    const selector = inferSelectorFromCapturedNode(node);
    const id = `cap_${Date.now()}`;
    const displayTarget = node.text || node.contentDesc || node.viewId || 'Élément';
    const newStep: AutomationStep =
      type === 'CLICK_NODE'
        ? {
            id,
            type: 'CLICK_NODE',
            label: `Cliquer sur "${displayTarget}"`,
            enabled: true,
            selector,
          }
        : type === 'COPY_NODE_TEXT'
          ? {
              id,
              type: 'COPY_NODE_TEXT',
              label: `Copier "${displayTarget}"`,
              enabled: true,
              selector,
            }
          : {
              id,
              type: 'PASTE_TEXT',
              label: `Coller texte dans "${displayTarget}"`,
              enabled: true,
              selector,
              snippetId: snippets[0]?.id,
            };

    if (
      node.packageName &&
      !securityPolicy.allowedPackages.includes(node.packageName)
    ) {
      setSecurityPolicy((prev) => ({
        ...prev,
        allowedPackages: [...prev.allowedPackages, node.packageName],
      }));
    }

    handleUpdateScript({
      ...activeScript,
      steps: [...activeScript.steps, newStep],
    });
    setSelectedStepId(id);
    setActiveView('editor');
    setMobileEditorTab('script');
  };

  const handleRunOnRealPhone = () => {
    if (nativeStatus?.isRunning) {
      stopDeviceAutomation();
      setNativeStatus(getNativeAndroidStatus());
      return;
    }
    if (!nativeStatus?.accessibilityEnabled) {
      openNativeAccessibilitySettings();
      return;
    }
    runScriptOnDevice(activeScript, snippets, securityPolicy);
    setNativeStatus(getNativeAndroidStatus());
    setNativeLogs(getNativeExecutionLogs());
  };

  const navItems: Array<{
    id: ActiveView;
    label: string;
    mobileLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'editor', label: 'Éditeur', mobileLabel: 'Éditeur', icon: Workflow },
    {
      id: 'snippets',
      label: 'Textes prédéfinis',
      mobileLabel: 'Textes',
      icon: FileText,
    },
    { id: 'kotlin', label: 'Code Kotlin', mobileLabel: 'Kotlin', icon: Code2 },
    { id: 'cicd', label: 'CI/CD', mobileLabel: 'CI/CD', icon: GitBranch },
    {
      id: 'security',
      label: 'Sécurité',
      mobileLabel: 'Sécurité',
      icon: ShieldCheck,
    },
  ];

  const currentRunningStep =
    activeRunningStepIndex !== null
      ? activeScript.steps[activeRunningStepIndex]
      : null;

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: Brand wordmark — concise single-line nav links — 1 primary CTA */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe px-safe">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-3 sm:py-3.5 flex items-center justify-between gap-4 md:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('editor');
            }}
            className="inline-flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <img
              src={droidflowAppIcon}
              alt="Icône DroidFlow Studio"
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-xl object-cover shadow-xs border border-slate-200/80 shrink-0"
            />
            <span>DroidFlow Studio</span>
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
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 min-h-[40px] sm:min-h-0 py-2 text-xs font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 active:scale-[0.98] ${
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
              <span className="sm:hidden">
                {isRunning ? 'Arrêter' : 'Exécuter'}
              </span>
              <span className="hidden sm:inline">
                {isRunning ? 'Arrêter le script' : 'Exécuter le script'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content (pb-mobile-nav clears the fixed bottom thumb bar + safe-area on mobile) */}
      <main className="flex-1 w-full px-safe">
        <div className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 pt-4 pb-mobile-nav md:py-6 flex flex-col gap-4 sm:gap-6">
        {/* Contextual View Intro (clean typography, zero-pill metadata) */}
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-slate-200 pb-3 sm:pb-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 text-balance leading-snug">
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
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              API officielle Android · Sans root ·{' '}
              {securityPolicy.allowedPackages.length} apps autorisées
            </p>
          </div>
        </div>

        {/* Native APK Control Panel (shown ONLY when running inside the Android APK) */}
        {inApk && nativeStatus && (
          <section
            aria-label="Contrôle natif du téléphone Android"
            className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${
                      nativeStatus.serviceConnected
                        ? 'bg-emerald-500'
                        : nativeStatus.accessibilityEnabled
                          ? 'bg-amber-500'
                          : 'bg-red-500'
                    }`}
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    {nativeStatus.serviceConnected
                      ? 'Service Android connecté (Sans root)'
                      : nativeStatus.accessibilityEnabled
                        ? 'Accessibilité activée — liaison ColorOS en cours…'
                        : 'Service d’accessibilité inactif'}
                  </h2>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
                  Accessibilité : {nativeStatus.accessibilityEnabled ? 'Activé' : 'Inactif'} · Service :{' '}
                  {nativeStatus.serviceConnected ? 'Oui' : 'En attente'} · Batterie :{' '}
                  {nativeStatus.batteryUnrestricted ? 'Libre' : 'Restreinte'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRunOnRealPhone}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 text-xs font-semibold text-white rounded-xl transition-colors whitespace-nowrap shrink-0 ${
                  nativeStatus.isRunning
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {nativeStatus.isRunning ? (
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {nativeStatus.isRunning
                    ? 'Arrêter sur le téléphone'
                    : 'Exécuter sur ce téléphone'}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openNativeAccessibilitySettings}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Accessibilité</span>
              </button>

              <button
                type="button"
                onClick={openNativeBatterySettings}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl border ${
                  nativeStatus.batteryUnrestricted
                    ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                    : 'text-amber-800 bg-amber-50 border-amber-200'
                }`}
              >
                <BatteryCharging className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Batterie ColorOS</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !nativeStatus.captureMode;
                  setNativeCaptureMode(next);
                  setNativeStatus(getNativeAndroidStatus());
                  if (next) setShowCapturedPanel(true);
                }}
                aria-pressed={nativeStatus.captureMode}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl border ${
                  nativeStatus.captureMode
                    ? 'text-white bg-slate-900 border-slate-900'
                    : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {nativeStatus.captureMode ? 'Capture UI active' : 'Capturer UI réelle'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !nativeStatus.floatingOverlay;
                  setNativeFloatingOverlay(next);
                  setNativeStatus(getNativeAndroidStatus());
                }}
                aria-pressed={nativeStatus.floatingOverlay}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl border ${
                  nativeStatus.floatingOverlay
                    ? 'text-blue-700 bg-blue-50 border-blue-200'
                    : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bouton flottant</span>
              </button>

              {capturedNodes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCapturedPanel((p) => !p)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-xl"
                >
                  <span>Nœuds capturés ({capturedNodes.length})</span>
                </button>
              )}
            </div>

            {showCapturedPanel && (
              <div className="border-t border-slate-200 pt-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Éléments capturés sur les autres applications ({capturedNodes.length})
                  </span>
                  {capturedNodes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearNativeCapturedNodes();
                        setCapturedNodes([]);
                      }}
                      className="text-xs text-slate-500 hover:text-slate-900"
                    >
                      Vider
                    </button>
                  )}
                </div>

                {capturedNodes.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Activez « Capturer UI réelle », ouvrez une application cible sur le téléphone (ex. WhatsApp, Chrome), puis revenez ici pour importer ses boutons et champs.
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {capturedNodes.map((node, idx) => (
                      <div
                        key={`${node.packageName}-${node.viewId}-${idx}`}
                        className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {node.text || node.contentDesc || node.viewId || 'Élément'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {node.packageName} · {node.viewId || 'sans-id'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {node.clickable && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddCapturedAndroidNode(node, 'CLICK_NODE')
                              }
                              className="px-2.5 py-1.5 bg-blue-600 text-white rounded-lg text-[11px] font-medium"
                            >
                              + Clic
                            </button>
                          )}
                          {(node.text || node.contentDesc) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddCapturedAndroidNode(node, 'COPY_NODE_TEXT')
                              }
                              className="px-2.5 py-1.5 bg-slate-100 text-slate-800 rounded-lg text-[11px] font-medium"
                            >
                              + Copier
                            </button>
                          )}
                          {node.editable && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddCapturedAndroidNode(node, 'PASTE_TEXT')
                              }
                              className="px-2.5 py-1.5 bg-slate-900 text-white rounded-lg text-[11px] font-medium"
                            >
                              + Coller
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {nativeLogs.length > 0 && (
              <div className="border-t border-slate-200 pt-2.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Journal réel du téléphone ({nativeLogs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearNativeExecutionLogs();
                      setNativeLogs([]);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Effacer
                  </button>
                </div>
                <div className="max-h-32 overflow-y-auto bg-slate-950 text-slate-100 rounded-xl p-2.5 font-mono text-[11px] space-y-1">
                  {nativeLogs.slice(-15).map((entry) => (
                    <div key={entry.id} className="leading-snug">
                      <span className="text-slate-400">[{entry.timestamp}]</span>{' '}
                      <span
                        className={
                          entry.level === 'error' || entry.level === 'security'
                            ? 'text-red-400'
                            : entry.level === 'success'
                              ? 'text-emerald-400'
                              : 'text-slate-200'
                        }
                      >
                        {entry.message}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {activeView === 'editor' && (
          <div className="flex flex-col gap-4 sm:gap-6">
            {/* Mobile & Tablet Workspace Switcher (hidden on xl desktop where columns are side-by-side) */}
            <div
              role="tablist"
              aria-label="Vues de l'atelier mobile"
              className="xl:hidden grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileEditorTab === 'script'}
                onClick={() => setMobileEditorTab('script')}
                className={`min-h-[42px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mobileEditorTab === 'script'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Workflow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Script ({activeScript.steps.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileEditorTab === 'simulator'}
                onClick={() => setMobileEditorTab('simulator')}
                className={`min-h-[42px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mobileEditorTab === 'simulator'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Simulateur</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileEditorTab === 'logs'}
                onClick={() => setMobileEditorTab('logs')}
                className={`min-h-[42px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mobileEditorTab === 'logs'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">Journal ({logs.length})</span>
              </button>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              <div
                className={`xl:col-span-8 ${
                  mobileEditorTab === 'simulator' ? 'hidden xl:block' : 'block'
                }`}
              >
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
                  mobileTab={mobileEditorTab}
                  installedApps={installedApps}
                  capturedNodes={capturedNodes}
                />
              </div>

              <aside
                className={`xl:col-span-4 bg-white border border-slate-200 rounded-2xl xl:rounded-xl p-3.5 sm:p-4 flex flex-col gap-3 ${
                  mobileEditorTab === 'simulator' ? 'flex' : 'hidden xl:flex'
                }`}
              >
                {/* Live execution bar on mobile/tablet when running or after a run */}
                {(isRunning || currentRunningStep || logs.length > 0) && (
                  <div className="xl:hidden px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">
                        {currentRunningStep
                          ? `Étape ${(activeRunningStepIndex ?? 0) + 1}/${activeScript.steps.length} · ${currentRunningStep.label}`
                          : logs[logs.length - 1]?.message ?? 'Prêt'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileEditorTab('logs')}
                      className="text-blue-600 font-medium whitespace-nowrap shrink-0 min-h-[36px] px-2"
                    >
                      Journal ({logs.length})
                    </button>
                  </div>
                )}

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
                  onAddClickStepFromNode={(node) => {
                    handleAddStepFromInspector(node, 'CLICK_NODE');
                    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                      setMobileEditorTab('script');
                    }
                  }}
                  onAddCopyStepFromNode={(node) => {
                    handleAddStepFromInspector(node, 'COPY_NODE_TEXT');
                    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                      setMobileEditorTab('script');
                    }
                  }}
                  onAddPasteStepFromNode={(node) => {
                    handleAddStepFromInspector(node, 'PASTE_TEXT');
                    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                      setMobileEditorTab('script');
                    }
                  }}
                />
              </aside>
            </div>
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
            installedApps={installedApps}
          />
        )}
        </div>
      </main>

      {/* Fixed Thumb-Zone Bottom Tab Bar (Mobile only, clears home indicator via pb-safe) */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe px-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const active = activeView === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 transition-colors ${
                  active
                    ? 'text-blue-600'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-3 right-3 h-0.5 bg-blue-600 rounded-b-full"
                  />
                )}
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-[10px] font-medium tracking-tight truncate max-w-full">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
