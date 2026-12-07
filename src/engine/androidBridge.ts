import type {
  AutomationScript,
  NodeSelectorType,
  SecurityPolicy,
  TextSnippet,
} from './types';

export interface NativeAndroidStatus {
  inApk: boolean;
  accessibilityEnabled: boolean;
  serviceConnected: boolean;
  batteryUnrestricted: boolean;
  isRunning: boolean;
  captureMode: boolean;
  floatingOverlay: boolean;
  deviceModel?: string;
  androidRelease?: string;
}

export interface InstalledAndroidApp {
  appName: string;
  packageName: string;
}

export interface CapturedAndroidNode {
  packageName: string;
  viewId: string;
  text: string;
  contentDesc: string;
  className: string;
  clickable: boolean;
  editable: boolean;
}

export interface NativeExecutionLog {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error' | 'security';
  message: string;
}

interface AndroidBridgeNative {
  getStatusJson: () => string;
  openAccessibilitySettings: () => void;
  openBatterySettings: () => void;
  runScriptJson: (
    scriptJson: string,
    snippetsJson: string,
    policyJson: string
  ) => boolean;
  stopAutomation: () => void;
  getInstalledAppsJson: () => string;
  setCaptureMode: (enabled: boolean) => void;
  getCapturedNodesJson: () => string;
  clearCapturedNodes: () => void;
  setFloatingOverlay: (enabled: boolean) => void;
  getExecutionLogsJson: () => string;
  clearExecutionLogs: () => void;
}

declare global {
  interface Window {
    AndroidBridge?: AndroidBridgeNative;
    __onAndroidBridgeUpdate?: () => void;
  }
}

function getBridge(): AndroidBridgeNative | null {
  if (typeof window === 'undefined') return null;
  return window.AndroidBridge ?? null;
}

export function isInsideAndroidApk(): boolean {
  return getBridge() !== null;
}

export function getNativeAndroidStatus(): NativeAndroidStatus | null {
  const bridge = getBridge();
  if (!bridge) return null;
  try {
    return JSON.parse(bridge.getStatusJson()) as NativeAndroidStatus;
  } catch {
    return null;
  }
}

export function openNativeAccessibilitySettings(): void {
  getBridge()?.openAccessibilitySettings();
}

export function openNativeBatterySettings(): void {
  getBridge()?.openBatterySettings();
}

export function runScriptOnDevice(
  script: AutomationScript,
  snippets: TextSnippet[],
  policy: SecurityPolicy
): boolean {
  const bridge = getBridge();
  if (!bridge) return false;
  try {
    return bridge.runScriptJson(
      JSON.stringify(script),
      JSON.stringify(snippets),
      JSON.stringify(policy)
    );
  } catch {
    return false;
  }
}

export function stopDeviceAutomation(): void {
  getBridge()?.stopAutomation();
}

export function getInstalledAndroidApps(): InstalledAndroidApp[] {
  const bridge = getBridge();
  if (!bridge) return [];
  try {
    return JSON.parse(bridge.getInstalledAppsJson()) as InstalledAndroidApp[];
  } catch {
    return [];
  }
}

export function setNativeCaptureMode(enabled: boolean): void {
  getBridge()?.setCaptureMode(enabled);
}

export function getNativeCapturedNodes(): CapturedAndroidNode[] {
  const bridge = getBridge();
  if (!bridge) return [];
  try {
    return JSON.parse(bridge.getCapturedNodesJson()) as CapturedAndroidNode[];
  } catch {
    return [];
  }
}

export function clearNativeCapturedNodes(): void {
  getBridge()?.clearCapturedNodes();
}

export function setNativeFloatingOverlay(enabled: boolean): void {
  getBridge()?.setFloatingOverlay(enabled);
}

export function getNativeExecutionLogs(): NativeExecutionLog[] {
  const bridge = getBridge();
  if (!bridge) return [];
  try {
    return JSON.parse(bridge.getExecutionLogsJson()) as NativeExecutionLog[];
  } catch {
    return [];
  }
}

export function clearNativeExecutionLogs(): void {
  getBridge()?.clearExecutionLogs();
}

export function inferSelectorFromCapturedNode(node: CapturedAndroidNode): {
  by: NodeSelectorType;
  value: string;
} {
  if (node.viewId) {
    return { by: 'resourceId', value: node.viewId };
  }
  if (node.text) {
    return { by: 'text', value: node.text };
  }
  return { by: 'contentDescription', value: node.contentDesc };
}
