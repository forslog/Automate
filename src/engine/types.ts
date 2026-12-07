export type StepType =
  | 'LAUNCH_APP'
  | 'WAIT_NODE'
  | 'CLICK_NODE'
  | 'COPY_NODE_TEXT'
  | 'PASTE_TEXT'
  | 'SCROLL_FORWARD'
  | 'DELAY'
  | 'GLOBAL_BACK'
  | 'GLOBAL_HOME';

export type NodeSelectorType = 'resourceId' | 'text' | 'contentDescription';

export interface NodeSelector {
  by: NodeSelectorType;
  value: string;
}

export interface AutomationStep {
  id: string;
  type: StepType;
  label: string;
  enabled: boolean;
  packageName?: string;
  selector?: NodeSelector;
  snippetId?: string;
  customText?: string;
  delayMs?: number;
  timeoutMs?: number;
}

export interface TextSnippet {
  id: string;
  title: string;
  category: string;
  content: string;
  updatedAt: string;
}

export interface SecurityPolicy {
  requireExplicitUserConsent: boolean;
  blockRootUsage: boolean;
  enforcePackageAllowlist: boolean;
  allowedPackages: string[];
  maxStepsPerRun: number;
  maxLoopIterations: number;
  minHumanDelayMs: number;
  enableEmergencyStopShortcut: boolean;
  redactSensitiveLogs: boolean;
}

export type GeminiReplyTone = 'professionnel' | 'amical' | 'concis' | 'commercial';
export type GeminiReplyLanguage = 'fr' | 'auto' | 'en';

export interface GeminiSettings {
  enabled: boolean;
  fastMode: boolean;
  autoFallbackOnQuota: boolean;
  replyTone: GeminiReplyTone;
  replyLanguage: GeminiReplyLanguage;
  customInstruction: string;
  serverBaseUrl: string;
}

export interface AutomationScript {
  id: string;
  name: string;
  description: string;
  targetPackage: string;
  repeatCount: number;
  steps: AutomationStep[];
}

export interface AccessibilityNode {
  id: string;
  viewIdResourceName: string;
  className: string;
  text: string;
  contentDescription?: string;
  clickable: boolean;
  editable: boolean;
  scrollable?: boolean;
  enabled: boolean;
  kind: 'button' | 'input' | 'text' | 'listItem' | 'fab' | 'header' | 'card';
  actionHint?: string;
  nextScreen?: string;
}

export interface SimulatedScreen {
  id: string;
  title: string;
  nodes: AccessibilityNode[];
}

export interface SimulatedApp {
  packageName: string;
  appName: string;
  shortName: string;
  accentColor: string;
  initialScreenId: string;
  screens: Record<string, SimulatedScreen>;
}

export interface DeviceRuntimeState {
  currentPackage: string;
  currentScreenId: string;
  clipboardText: string;
  fieldValues: Record<string, string>;
  sentMessages: Array<{ app: string; recipient: string; text: string; timestamp: string }>;
  crmEntries: Array<{ client: string; note: string; status: string; timestamp: string }>;
  notesSaved: Array<{ title: string; body: string; timestamp: string }>;
  socialPosts: Array<{ channel: string; caption: string; timestamp: string }>;
  browserSubmissions: Array<{ url: string; subject: string; body: string; timestamp: string }>;
  scrollOffsets: Record<string, number>;
  iteration: number;
}

export type LogLevel = 'info' | 'success' | 'warning' | 'error' | 'security';

export interface ExecutionLogEntry {
  id: string;
  stepIndex: number;
  stepId: string;
  action: StepType | 'SYSTEM' | 'SECURITY';
  level: LogLevel;
  message: string;
  targetInfo?: string;
  timestampMs: number;
}

export interface StepExecutionOutcome {
  ok: boolean;
  nextState: DeviceRuntimeState;
  highlightedNodeId: string | null;
  log: ExecutionLogEntry;
  blockedBySecurity?: boolean;
}
