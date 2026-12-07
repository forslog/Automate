import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryCharging,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  FileText,
  GitBranch,
  Layers,
  Play,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Square,
  Terminal,
  Workflow,
  X,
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
  analyzeCapturedTextsWithGemini,
  DEFAULT_GEMINI_SETTINGS,
  type CapturedAnalysisResult,
} from './engine/geminiService';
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
  GeminiSettings,
  SecurityPolicy,
  TextSnippet,
} from './engine/types';

type ActiveView = 'editor' | 'snippets' | 'kotlin' | 'cicd' | 'security';
type MobileEditorTab = 'script' | 'simulator' | 'logs';
type NativeSheetTab = 'nodes' | 'logs';

const STORAGE_KEYS = {
  scripts: 'droidflow_scripts_v2',
  snippets: 'droidflow_snippets_v2',
  policy: 'droidflow_policy_v2',
  activeScriptId: 'droidflow_active_script_v2',
  gemini: 'droidflow_gemini_v2',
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
  const [geminiSettings, setGeminiSettings] = useState<GeminiSettings>(() => ({
    ...DEFAULT_GEMINI_SETTINGS,
    ...loadFromStorage<Partial<GeminiSettings>>(STORAGE_KEYS.gemini, {}),
  }));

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
  const [showNativeSheet, setShowNativeSheet] = useState(false);
  const [nativeSheetTab, setNativeSheetTab] = useState<NativeSheetTab>('nodes');
  const [capturedSearch, setCapturedSearch] = useState('');

  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<CapturedAnalysisResult | null>(
    null
  );
  const [aiAnalysisError, setAiAnalysisError] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const runAbortRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.scripts, JSON.stringify(scripts));
      localStorage.setItem(STORAGE_KEYS.snippets, JSON.stringify(snippets));
      localStorage.setItem(STORAGE_KEYS.policy, JSON.stringify(securityPolicy));
      localStorage.setItem(
        STORAGE_KEYS.activeScriptId,
        JSON.stringify(activeScriptId)
      );
      localStorage.setItem(
        STORAGE_KEYS.gemini,
        JSON.stringify(geminiSettings)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [scripts, snippets, securityPolicy, activeScriptId, geminiSettings]);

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
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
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

  const filteredCapturedNodes = useMemo(() => {
    const q = capturedSearch.trim().toLowerCase();
    if (!q) return capturedNodes;
    return capturedNodes.filter(
      (n) =>
        n.text.toLowerCase().includes(q) ||
        n.contentDesc.toLowerCase().includes(q) ||
        n.viewId.toLowerCase().includes(q) ||
        n.packageName.toLowerCase().includes(q)
    );
  }, [capturedNodes, capturedSearch]);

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
    const defaultPkg =
      installedApps[0]?.packageName ??
      securityPolicy.allowedPackages[0] ??
      'com.droidflow.messaging';
    const created: AutomationScript = {
      id,
      name: `Nouveau scénario ${scripts.length + 1}`,
      description: 'Automatisation sans root par AccessibilityService.',
      targetPackage: defaultPkg,
      repeatCount: 1,
      steps: [
        {
          id: `st_${Date.now()}`,
          type: 'LAUNCH_APP',
          label: 'Ouvrir l’application cible',
          enabled: true,
          packageName: defaultPkg,
        },
      ],
    };
    setScripts((prev) => [...prev, created]);
    setActiveScriptId(id);
    setSelectedStepId(created.steps[0].id);
    setStepCursor(0);
    showToast('Nouveau scénario créé');
  };

  const handleDuplicateScript = (scriptId: string) => {
    const source = scripts.find((s) => s.id === scriptId);
    if (!source) return;
    stopExecution();
    const id = `script_${Date.now()}`;
    const duplicatedSteps = source.steps.map((step, i) => ({
      ...step,
      id: `st_${Date.now()}_${i}`,
      selector: step.selector ? { ...step.selector } : undefined,
    }));
    const copy: AutomationScript = {
      ...source,
      id,
      name: `${source.name} (copie)`,
      steps: duplicatedSteps,
    };
    setScripts((prev) => [...prev, copy]);
    setActiveScriptId(id);
    setSelectedStepId(duplicatedSteps[0]?.id ?? null);
    setStepCursor(0);
    showToast('Scénario dupliqué');
  };

  const handleDeleteScript = (scriptId: string) => {
    if (scripts.length <= 1) return;
    stopExecution();
    const remaining = scripts.filter((s) => s.id !== scriptId);
    setScripts(remaining);
    if (activeScriptId === scriptId && remaining[0]) {
      setActiveScriptId(remaining[0].id);
      setSelectedStepId(remaining[0].steps[0]?.id ?? null);
      setStepCursor(0);
    }
    showToast('Scénario supprimé');
  };

  const handleUpdateScript = (updated: AutomationScript) => {
    setScripts((prev) =>
      prev.map((s) => (s.id === updated.id ? updated : s))
    );
  };

  const handleAllowPackage = (pkg: string) => {
    if (!pkg || securityPolicy.allowedPackages.includes(pkg)) return;
    setSecurityPolicy((prev) => ({
      ...prev,
      allowedPackages: [...prev.allowedPackages, pkg],
    }));
    showToast(`Autorisé : ${pkg}`);
  };

  const handleResetDevice = () => {
    stopExecution();
    setDeviceState(createInitialDeviceState());
    setHighlightedNodeId(null);
    setInspectedNode(null);
    setStepCursor(0);
    setAiAnalysis(null);
    setAiAnalysisError(null);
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
      showToast('Bloqué par la politique de sécurité');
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
      showToast('Simulation arrêtée');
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
      showToast('Vérifiez la liste blanche ou les limites');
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
        showToast('Simulation terminée avec succès');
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
    showToast(`Étape ajoutée : ${newStep.label}`);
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
    showToast(`Ajouté au script : ${displayTarget}`);
  };

  const handleAnalyzeCaptured = async (source: 'native' | 'simulator') => {
    if (!geminiSettings.enabled) {
      setActiveView('security');
      showToast('Activez Gemini dans Paramètres');
      return;
    }

    const items: Array<{ app?: string; text: string; viewId?: string }> = [];
    if (source === 'native') {
      for (const n of capturedNodes) {
        const text = (n.text || n.contentDesc || '').trim();
        if (text) {
          items.push({
            app: n.packageName,
            text,
            viewId: n.viewId || undefined,
          });
        }
      }
    } else {
      const currentApp =
        SIMULATED_APPS[deviceState.currentPackage] ??
        SIMULATED_APPS['com.android.launcher'];
      const currentScreen =
        currentApp.screens[deviceState.currentScreenId] ??
        currentApp.screens[currentApp.initialScreenId];
      for (const node of currentScreen.nodes) {
        const liveVal = (deviceState.fieldValues[node.id] ?? node.text).trim();
        if (liveVal) {
          items.push({
            app: currentApp.appName,
            text: liveVal,
            viewId: node.viewIdResourceName,
          });
        }
      }
      if (deviceState.clipboardText.trim()) {
        items.push({
          app: 'Presse-papier',
          text: deviceState.clipboardText.trim(),
        });
      }
    }

    if (items.length === 0) {
      showToast('Aucun texte à analyser sur cet écran');
      return;
    }

    setAiAnalyzing(true);
    setAiAnalysisError(null);
    try {
      const result = await analyzeCapturedTextsWithGemini(items, geminiSettings);
      setAiAnalysis(result);
      showToast(
        result.usedKey === 'fallback'
          ? 'Analyse Gemini prête (clé de secours utilisée)'
          : 'Analyse Gemini prête'
      );
    } catch (err) {
      setAiAnalysisError(
        err instanceof Error ? err.message : 'Erreur d’analyse Gemini.'
      );
    } finally {
      setAiAnalyzing(false);
    }
  };

  const handleSaveAiReplyAsSnippet = (reply: string, intent?: string) => {
    const created: TextSnippet = {
      id: `snip_ai_${Date.now()}`,
      title: intent ? `IA : ${intent.slice(0, 32)}` : 'Réponse Gemini',
      category: 'Messagerie',
      content: reply,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    setSnippets((prev) => [created, ...prev]);
    showToast('Réponse ajoutée aux textes prédéfinis');
    return created.id;
  };

  const handleInsertAiPasteStep = (reply: string, intent?: string) => {
    const editableNative = capturedNodes.find((n) => n.editable);
    const currentApp = SIMULATED_APPS[deviceState.currentPackage];
    const currentScreen = currentApp?.screens[deviceState.currentScreenId];
    const editableSim = currentScreen?.nodes.find((n) => n.editable);

    const selector = editableNative
      ? inferSelectorFromCapturedNode(editableNative)
      : editableSim
        ? { by: 'resourceId' as const, value: editableSim.viewIdResourceName }
        : {
            by: 'resourceId' as const,
            value: 'com.droidflow.messaging:id/edit_reply',
          };

    const snippetId = handleSaveAiReplyAsSnippet(reply, intent);
    const newStep: AutomationStep = {
      id: `ai_paste_${Date.now()}`,
      type: 'PASTE_TEXT',
      label: `Coller réponse IA (${intent?.slice(0, 22) || 'Gemini'})`,
      enabled: true,
      selector,
      snippetId,
    };

    if (
      editableNative?.packageName &&
      !securityPolicy.allowedPackages.includes(editableNative.packageName)
    ) {
      handleAllowPackage(editableNative.packageName);
    }

    handleUpdateScript({
      ...activeScript,
      steps: [...activeScript.steps, newStep],
    });
    setSelectedStepId(newStep.id);
    setShowNativeSheet(false);
    setActiveView('editor');
    setMobileEditorTab('script');
    showToast('Étape de réponse IA ajoutée au script');
  };

  const handleRunOnRealPhone = () => {
    if (nativeStatus?.isRunning) {
      stopDeviceAutomation();
      setNativeStatus(getNativeAndroidStatus());
      showToast('Automatisation arrêtée sur le téléphone');
      return;
    }
    if (!nativeStatus?.accessibilityEnabled) {
      openNativeAccessibilitySettings();
      return;
    }
    if (!securityCheck.valid) {
      showToast(securityCheck.issues[0] ?? 'Scénario bloqué par la sécurité');
      return;
    }
    runScriptOnDevice(activeScript, snippets, securityPolicy);
    setNativeStatus(getNativeAndroidStatus());
    setNativeLogs(getNativeExecutionLogs());
    showToast('Scénario lancé sur votre téléphone');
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
      label: 'Paramètres',
      mobileLabel: 'Paramètres',
      icon: SlidersHorizontal,
    },
  ];

  const currentRunningStep =
    activeRunningStepIndex !== null
      ? activeScript.steps[activeRunningStepIndex]
      : null;

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe px-safe">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 md:gap-8">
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
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl object-cover border border-slate-200/80 shrink-0"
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

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRunAll}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 min-h-[40px] py-1.5 text-xs font-semibold text-white rounded-xl sm:rounded-lg transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 ${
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
                {isRunning ? 'Arrêter' : inApk ? 'Tester' : 'Exécuter'}
              </span>
              <span className="hidden sm:inline">
                {isRunning ? 'Arrêter le script' : 'Exécuter le script'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full px-safe">
        <div className="max-w-[1360px] w-full mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-mobile-nav md:py-6 flex flex-col gap-3.5 sm:gap-5">
          {/* Desktop Contextual Title */}
          <div
            className={`${
              activeView === 'editor' ? 'hidden md:flex' : 'flex'
            } flex-wrap items-baseline justify-between gap-3 border-b border-slate-200 pb-2.5 sm:pb-3.5`}
          >
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-bold text-slate-900 text-balance leading-snug">
                {activeView === 'editor' &&
                  'Éditeur de scripts & simulateur d’accessibilité Android'}
                {activeView === 'snippets' &&
                  'Bibliothèque de textes prédéfinis'}
                {activeView === 'kotlin' &&
                  'Export du service AccessibilityService (Kotlin)'}
                {activeView === 'cicd' &&
                  'Workflow CI/CD : APK versionnés & publication web'}
                {activeView === 'security' &&
                  'Paramètres IA Gemini, applications & sécurité sans root'}
              </h1>
              <p className="hidden sm:block text-xs sm:text-sm text-slate-500 mt-0.5">
                API officielle Android · Sans root ·{' '}
                {securityPolicy.allowedPackages.length} apps autorisées
                {geminiSettings.enabled ? ' · Gemini actif' : ''}
              </p>
            </div>
          </div>

          {/* Compact Native APK Control Bar (only inside the Android APK) */}
          {inApk && nativeStatus && (
            <section
              aria-label="Contrôle natif du téléphone Android"
              className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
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
                        ? 'Service Android actif'
                        : nativeStatus.accessibilityEnabled
                          ? 'Liaison ColorOS en cours…'
                          : 'Accessibilité à activer'}
                    </h2>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5 font-mono truncate">
                    {nativeStatus.accessibilityEnabled ? 'A11y OK' : 'A11y Off'} ·{' '}
                    {nativeStatus.serviceConnected ? 'Connecté' : 'En attente'} ·{' '}
                    {nativeStatus.batteryUnrestricted
                      ? 'Batterie libre'
                      : 'Batterie restreinte'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunOnRealPhone}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white rounded-xl transition-transform active:scale-[0.98] whitespace-nowrap shrink-0 ${
                    nativeStatus.isRunning
                      ? 'bg-red-600 hover:bg-red-700'
                      : nativeStatus.accessibilityEnabled
                        ? 'bg-blue-600 hover:bg-blue-700'
                        : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {nativeStatus.isRunning ? (
                    <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : nativeStatus.accessibilityEnabled ? (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {nativeStatus.isRunning
                      ? 'Arrêter'
                      : nativeStatus.accessibilityEnabled
                        ? 'Lancer sur téléphone'
                        : 'Activer'}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = !nativeStatus.captureMode;
                    setNativeCaptureMode(next);
                    setNativeStatus(getNativeAndroidStatus());
                    if (next) {
                      setNativeSheetTab('nodes');
                      setShowNativeSheet(true);
                    }
                    showToast(
                      next
                        ? 'Capture UI activée : ouvrez l’app cible'
                        : 'Capture UI désactivée'
                    );
                  }}
                  aria-pressed={nativeStatus.captureMode}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                    nativeStatus.captureMode
                      ? 'text-white bg-slate-900 border-slate-900'
                      : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {nativeStatus.captureMode ? 'Capture active' : 'Capturer UI'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNativeSheetTab('nodes');
                    setShowNativeSheet(true);
                  }}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap shrink-0 tabular-nums ${
                    capturedNodes.length > 0
                      ? 'text-blue-700 bg-blue-50 border-blue-200'
                      : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span>Nœuds ({capturedNodes.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNativeSheetTab('logs');
                    setShowNativeSheet(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 whitespace-nowrap shrink-0 tabular-nums"
                >
                  <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Journal ({nativeLogs.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !nativeStatus.floatingOverlay;
                    setNativeFloatingOverlay(next);
                    setNativeStatus(getNativeAndroidStatus());
                    showToast(
                      next
                        ? 'Bouton d’arrêt flottant activé'
                        : 'Bouton flottant masqué'
                    );
                  }}
                  aria-pressed={nativeStatus.floatingOverlay}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap shrink-0 ${
                    nativeStatus.floatingOverlay
                      ? 'text-blue-700 bg-blue-50 border-blue-200'
                      : 'text-slate-700 bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Flottant</span>
                </button>

                <button
                  type="button"
                  onClick={openNativeBatterySettings}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border whitespace-nowrap shrink-0 ${
                    nativeStatus.batteryUnrestricted
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : 'text-amber-800 bg-amber-50 border-amber-200'
                  }`}
                >
                  <BatteryCharging className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Batterie</span>
                </button>

                <button
                  type="button"
                  onClick={openNativeAccessibilitySettings}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Accessibilité</span>
                </button>
              </div>
            </section>
          )}

          {activeView === 'editor' && (
            <div className="flex flex-col gap-3.5 sm:gap-5">
              {/* Mobile & Tablet Workspace Switcher */}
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
                  className={`min-h-[44px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    mobileEditorTab === 'script'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Workflow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    Script ({activeScript.steps.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileEditorTab === 'simulator'}
                  onClick={() => setMobileEditorTab('simulator')}
                  className={`min-h-[44px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    mobileEditorTab === 'simulator'
                      ? 'bg-white text-slate-900 shadow-xs'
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
                  className={`min-h-[44px] px-2.5 py-2 text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    mobileEditorTab === 'logs'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">Journal ({logs.length})</span>
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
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
                    onDuplicateScript={handleDuplicateScript}
                    onDeleteScript={handleDeleteScript}
                    onUpdateScript={handleUpdateScript}
                    selectedStepId={selectedStepId}
                    onSelectStep={setSelectedStepId}
                    snippets={snippets}
                    securityPolicy={securityPolicy}
                    securityCheck={securityCheck}
                    onAllowPackage={handleAllowPackage}
                    onNotify={showToast}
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
                  {(isRunning || currentRunningStep || logs.length > 0) && (
                    <div className="xl:hidden px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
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

                  {/* Gemini Screen Understanding & Reply Helper (Web Simulator & APK) */}
                  {geminiSettings.enabled && (
                    <div className="border-t border-slate-200 pt-3 flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleAnalyzeCaptured('simulator')}
                        disabled={aiAnalyzing}
                        className="w-full min-h-[42px] px-3 py-2 bg-blue-50 text-blue-800 border border-blue-200 rounded-xl text-xs font-semibold hover:bg-blue-100 flex items-center justify-center gap-1.5 disabled:opacity-60"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {aiAnalyzing
                            ? 'Analyse Gemini en cours…'
                            : 'Comprendre cet écran & répondre (Gemini)'}
                        </span>
                      </button>

                      {aiAnalysisError && (
                        <div
                          role="alert"
                          className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
                        >
                          {aiAnalysisError}
                        </div>
                      )}

                      {aiAnalysis && (
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col gap-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {aiAnalysis.intent}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">
                              {aiAnalysis.usedKey === 'fallback'
                                ? 'Clé secours'
                                : 'Clé défaut'}
                            </span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">
                            {aiAnalysis.summary}
                          </p>
                          <div className="p-2.5 bg-white border border-slate-200 rounded-lg text-slate-900">
                            {aiAnalysis.suggestedReply}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    aiAnalysis.suggestedReply
                                  );
                                  showToast('Réponse copiée');
                                } catch {
                                  // Ignore clipboard errors
                                }
                              }}
                              className="min-h-[34px] px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-medium text-slate-700 inline-flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Copier</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleInsertAiPasteStep(
                                  aiAnalysis.suggestedReply,
                                  aiAnalysis.intent
                                )
                              }
                              className="min-h-[34px] px-2.5 py-1 bg-slate-900 text-white rounded-lg font-medium inline-flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              <span>Ajouter étape Coller</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </aside>
              </div>
            </div>
          )}

          {activeView === 'snippets' && (
            <SnippetsLibraryView
              snippets={snippets}
              onAddSnippet={(sn) => {
                setSnippets((prev) => [...prev, sn]);
                showToast(`Modèle ajouté : ${sn.title}`);
              }}
              onUpdateSnippet={(updated) =>
                setSnippets((prev) =>
                  prev.map((s) => (s.id === updated.id ? updated : s))
                )
              }
              onDeleteSnippet={(id) => {
                setSnippets((prev) => prev.filter((s) => s.id !== id));
                showToast('Modèle supprimé');
              }}
              geminiSettings={geminiSettings}
              onNotify={showToast}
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
              onResetDefaults={() => {
                setSecurityPolicy(DEFAULT_SECURITY_POLICY);
                showToast('Politique par défaut rétablie');
              }}
              installedApps={installedApps}
              geminiSettings={geminiSettings}
              onUpdateGeminiSettings={setGeminiSettings}
            />
          )}
        </div>
      </main>

      {/* Native APK Bottom Sheet / Drawer for Captured UI Nodes, Gemini Understanding & Real Logs */}
      {inApk && showNativeSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center animate-df-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Capture UI et journal réel Android"
          onClick={() => setShowNativeSheet(false)}
        >
          <div
            className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[85dvh] flex flex-col overflow-hidden animate-df-slide-up pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
              <span className="w-10 h-1.5 rounded-full bg-slate-300" />
            </div>

            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNativeSheetTab('nodes')}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                    nativeSheetTab === 'nodes'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nœuds capturés ({capturedNodes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNativeSheetTab('logs')}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                    nativeSheetTab === 'logs'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Journal réel ({nativeLogs.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowNativeSheet(false)}
                aria-label="Fermer le panneau"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {nativeSheetTab === 'nodes' ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="p-3.5 border-b border-slate-100 flex flex-col gap-2.5">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        aria-label="Filtrer les éléments capturés"
                        value={capturedSearch}
                        onChange={(e) => setCapturedSearch(e.target.value)}
                        placeholder="Rechercher texte, ID ou app..."
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    {capturedNodes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          clearNativeCapturedNodes();
                          setCapturedNodes([]);
                          setAiAnalysis(null);
                          showToast('Liste des nœuds vidée');
                        }}
                        className="min-h-[44px] px-3 text-xs font-medium text-slate-600 bg-slate-100 rounded-xl hover:bg-slate-200 whitespace-nowrap shrink-0"
                      >
                        Vider
                      </button>
                    )}
                  </div>

                  {geminiSettings.enabled && capturedNodes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleAnalyzeCaptured('native')}
                      disabled={aiAnalyzing}
                      className="w-full min-h-[42px] px-3.5 py-2 bg-blue-600 text-white rounded-xl text-xs font-semibold hover:bg-blue-700 flex items-center justify-center gap-1.5 disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {aiAnalyzing
                          ? 'Analyse Gemini en cours…'
                          : 'Comprendre les textes capturés & répondre (Gemini)'}
                      </span>
                    </button>
                  )}

                  {aiAnalysisError && (
                    <div
                      role="alert"
                      className="p-2.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl"
                    >
                      {aiAnalysisError}
                    </div>
                  )}

                  {aiAnalysis && (
                    <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-col gap-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          {aiAnalysis.intent}
                        </span>
                        <span className="font-mono text-[10px] text-slate-600">
                          {aiAnalysis.usedKey === 'fallback'
                            ? 'Clé secours'
                            : 'Clé défaut'}
                        </span>
                      </div>
                      <p className="text-slate-700 leading-relaxed">
                        {aiAnalysis.summary}
                      </p>
                      <div className="p-2.5 bg-white border border-blue-200 rounded-lg text-slate-900">
                        {aiAnalysis.suggestedReply}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                aiAnalysis.suggestedReply
                              );
                              showToast('Réponse copiée');
                            } catch {
                              // Ignore clipboard errors
                            }
                          }}
                          className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800"
                        >
                          Copier
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveAiReplyAsSnippet(
                              aiAnalysis.suggestedReply,
                              aiAnalysis.intent
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-medium text-slate-800"
                        >
                          Sauver modèle
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleInsertAiPasteStep(
                              aiAnalysis.suggestedReply,
                              aiAnalysis.intent
                            )
                          }
                          className="min-h-[36px] px-3 py-1.5 bg-slate-900 text-white rounded-xl font-medium"
                        >
                          + Coller dans script
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {filteredCapturedNodes.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500 leading-relaxed">
                      {capturedNodes.length === 0
                        ? 'Activez « Capturer UI », ouvrez une application sur votre téléphone (ex. WhatsApp, Chrome), puis revenez ici pour analyser les textes ou ajouter ses boutons.'
                        : 'Aucun élément capturé ne correspond à votre recherche.'}
                    </div>
                  ) : (
                    filteredCapturedNodes.map((node, idx) => (
                      <div
                        key={`${node.packageName}-${node.viewId}-${idx}`}
                        className="p-3.5 flex flex-col gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {node.text ||
                              node.contentDesc ||
                              node.viewId ||
                              'Élément'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                            {node.packageName} · {node.viewId || 'sans-id'}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {node.clickable && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddCapturedAndroidNode(node, 'CLICK_NODE')
                              }
                              className="min-h-[40px] px-3 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-medium active:scale-[0.98]"
                            >
                              + Clic
                            </button>
                          )}
                          {(node.text || node.contentDesc) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAddCapturedAndroidNode(
                                  node,
                                  'COPY_NODE_TEXT'
                                )
                              }
                              className="min-h-[40px] px-3 py-1.5 bg-slate-100 text-slate-800 rounded-xl text-xs font-medium active:scale-[0.98]"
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
                              className="min-h-[40px] px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-medium active:scale-[0.98]"
                            >
                              + Coller
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="text-xs text-slate-500">
                    Événements du service natif AccessibilityService
                  </span>
                  {nativeLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        clearNativeExecutionLogs();
                        setNativeLogs([]);
                        showToast('Journal réel effacé');
                      }}
                      className="min-h-[36px] px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Effacer
                    </button>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-3.5 bg-slate-950 text-slate-100 font-mono text-xs space-y-1.5 min-h-[220px]">
                  {nativeLogs.length === 0 ? (
                    <div className="text-slate-400 text-center py-8">
                      Aucune exécution enregistrée sur le téléphone.
                    </div>
                  ) : (
                    nativeLogs.slice(-40).map((entry) => (
                      <div key={entry.id} className="leading-relaxed">
                        <span className="text-slate-400">
                          [{entry.timestamp}]
                        </span>{' '}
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
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Non-blocking Instant Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 md:left-auto md:right-5 md:translate-x-0 z-50 max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-lg flex items-center gap-2 animate-df-slide-up pointer-events-none"
        >
          <CheckCircle2
            className="w-4 h-4 text-emerald-400 shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe px-safe"
      >
        <div className="grid grid-cols-5 h-14">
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
                    className="absolute top-0 left-3.5 right-3.5 h-0.5 bg-blue-600 rounded-b-full"
                  />
                )}
                <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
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
