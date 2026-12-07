import React from 'react';
import {
  ArrowLeft,
  Clipboard,
  Copy,
  Eye,
  Globe,
  Home,
  MessageSquare,
  FileText,
  Briefcase,
  RotateCcw,
  Plus,
  MousePointerClick,
  Share2,
} from 'lucide-react';
import { SIMULATED_APPS } from '../engine/presets';
import type {
  AccessibilityNode,
  DeviceRuntimeState,
} from '../engine/types';

interface AndroidSimulatorProps {
  deviceState: DeviceRuntimeState;
  highlightedNodeId: string | null;
  inspectorMode: boolean;
  onToggleInspector: () => void;
  inspectedNode: AccessibilityNode | null;
  onInspectNode: (node: AccessibilityNode) => void;
  onInteractiveNodeClick: (node: AccessibilityNode) => void;
  onGlobalBack: () => void;
  onGlobalHome: () => void;
  onResetDevice: () => void;
  onAddClickStepFromNode: (node: AccessibilityNode) => void;
  onAddCopyStepFromNode: (node: AccessibilityNode) => void;
  onAddPasteStepFromNode: (node: AccessibilityNode) => void;
}

export const AndroidSimulator: React.FC<AndroidSimulatorProps> = ({
  deviceState,
  highlightedNodeId,
  inspectorMode,
  onToggleInspector,
  inspectedNode,
  onInspectNode,
  onInteractiveNodeClick,
  onGlobalBack,
  onGlobalHome,
  onResetDevice,
  onAddClickStepFromNode,
  onAddCopyStepFromNode,
  onAddPasteStepFromNode,
}) => {
  const currentApp =
    SIMULATED_APPS[deviceState.currentPackage] ??
    SIMULATED_APPS['com.android.launcher'];
  const currentScreen =
    currentApp.screens[deviceState.currentScreenId] ??
    currentApp.screens[currentApp.initialScreenId];

  const handleNodePress = (node: AccessibilityNode) => {
    if (inspectorMode) {
      onInspectNode(node);
      return;
    }
    onInteractiveNodeClick(node);
  };

  const renderAppIcon = (pkgHint?: string) => {
    if (pkgHint === 'launch:com.droidflow.social') {
      return <Share2 className="w-5 h-5 text-violet-600" aria-hidden="true" />;
    }
    if (pkgHint === 'launch:com.droidflow.browser') {
      return <Globe className="w-5 h-5 text-blue-600" aria-hidden="true" />;
    }
    if (pkgHint === 'launch:com.droidflow.messaging') {
      return <MessageSquare className="w-5 h-5 text-sky-600" aria-hidden="true" />;
    }
    if (pkgHint === 'launch:com.droidflow.crm') {
      return <Briefcase className="w-5 h-5 text-emerald-600" aria-hidden="true" />;
    }
    return <FileText className="w-5 h-5 text-amber-600" aria-hidden="true" />;
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">
            Simulateur Android
          </h2>
          <p className="text-xs text-slate-500 truncate">
            Arbre d’accessibilité · Sans root
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleInspector}
            aria-pressed={inspectorMode}
            className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-xl sm:rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              inspectorMode
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{inspectorMode ? 'Inspecteur actif' : 'Inspecteur UI'}</span>
          </button>
          <button
            type="button"
            onClick={onResetDevice}
            aria-label="Réinitialiser l'appareil virtuel"
            title="Réinitialiser l'appareil"
            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1.5 text-slate-600 bg-white border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 transition-colors"
          >
            <RotateCcw className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Smartphone Frame */}
      <div
        data-testid="android-device-frame"
        className="mx-auto w-full max-w-[320px] rounded-[28px] bg-slate-900 p-2 sm:p-2.5 shadow-sm border border-slate-800"
      >
        <div className="rounded-[20px] bg-white overflow-hidden flex flex-col min-h-[430px] sm:min-h-[470px]">
          {/* Android Safe-Area Status Bar with Camera Cutout */}
          <div className="flex items-center justify-between px-4 pt-2.5 pb-2 bg-slate-950 text-white text-[11px] font-mono tabular-nums">
            <span>12:30</span>
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-700 shrink-0"
              />
              <span className="text-slate-300 truncate max-w-[140px]">
                {currentApp.shortName}
              </span>
            </span>
            <span className="text-emerald-400">A11y</span>
          </div>

          {/* App Top Bar */}
          <div
            className="px-4 py-3 text-white flex items-center justify-between gap-2"
            style={{ backgroundColor: currentApp.accentColor }}
          >
            <div className="min-w-0">
              <div className="text-[11px] text-white/80 font-mono truncate">
                {currentApp.packageName}
              </div>
              <div className="text-sm font-semibold truncate">
                {currentScreen.title}
              </div>
            </div>
          </div>

          {/* Screen Body */}
          <div className="flex-1 p-3.5 bg-slate-50 flex flex-col gap-2.5 overflow-y-auto">
            {deviceState.currentPackage === 'com.android.launcher' && (
              <div className="grid grid-cols-3 gap-2 pt-2">
                {currentScreen.nodes.map((node) => {
                  const isHighlighted = highlightedNodeId === node.id;
                  const isInspected = inspectedNode?.id === node.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => handleNodePress(node)}
                      className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl bg-white border text-center transition-all ${
                        isHighlighted
                          ? 'border-blue-600 ring-2 ring-blue-500/40'
                          : isInspected
                            ? 'border-amber-500 ring-2 ring-amber-400/40'
                            : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <span className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
                        {renderAppIcon(node.actionHint)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-800 leading-tight">
                        {node.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {deviceState.currentPackage !== 'com.android.launcher' && (
              <>
                {currentScreen.nodes.map((node) => {
                  const isHighlighted = highlightedNodeId === node.id;
                  const isInspected = inspectedNode?.id === node.id;
                  const liveFieldVal =
                    deviceState.fieldValues[node.id] ?? node.text;

                  if (node.kind === 'input') {
                    return (
                      <div key={node.id} className="flex flex-col gap-1">
                        <label
                          htmlFor={`sim-${node.id}`}
                          className="text-[11px] font-medium text-slate-600"
                        >
                          {node.contentDescription || node.viewIdResourceName}
                        </label>
                        <button
                          id={`sim-${node.id}`}
                          type="button"
                          onClick={() => handleNodePress(node)}
                          className={`w-full text-left px-3 py-2.5 rounded-lg bg-white border text-xs min-h-[54px] transition-all ${
                            isHighlighted
                              ? 'border-blue-600 ring-2 ring-blue-500/40'
                              : isInspected
                                ? 'border-amber-500 ring-2 ring-amber-400/40'
                                : 'border-slate-300 hover:border-slate-400'
                          }`}
                        >
                          {liveFieldVal ? (
                            <span className="text-slate-900 whitespace-pre-wrap break-words">
                              {liveFieldVal}
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              Zone de texte (ACTION_SET_TEXT)
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  }

                  const isPrimaryBtn =
                    node.kind === 'button' || node.kind === 'fab';
                  const isBack = node.text === 'Retour';

                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => handleNodePress(node)}
                      className={`w-full text-left min-h-[42px] px-3 py-2.5 rounded-lg border text-xs font-medium transition-all flex items-center justify-between gap-2 ${
                        isPrimaryBtn && !isBack
                          ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                          : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-100'
                      } ${
                        isHighlighted
                          ? 'ring-2 ring-blue-500 ring-offset-1'
                          : isInspected
                            ? 'ring-2 ring-amber-500 ring-offset-1'
                            : ''
                      }`}
                    >
                      <span className="line-clamp-2">{node.text}</span>
                      {inspectorMode && (
                        <span className="text-[10px] font-mono opacity-75 shrink-0">
                          #{node.viewIdResourceName.split(':id/')[1]}
                        </span>
                      )}
                    </button>
                  );
                })}
              </>
            )}

            {/* Dynamic results rendered inside simulated apps */}
            {deviceState.currentPackage === 'com.droidflow.social' &&
              deviceState.socialPosts.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Publications publiées ({deviceState.socialPosts.length})
                  </div>
                  {deviceState.socialPosts.slice(-2).map((post, idx) => (
                    <div
                      key={`${post.timestamp}-${idx}`}
                      className="p-2 rounded-lg bg-violet-50 border border-violet-200 text-[11px] text-slate-800"
                    >
                      <div className="font-medium text-violet-900">
                        {post.channel} · {post.timestamp}
                      </div>
                      <div className="mt-0.5 text-slate-700">{post.caption}</div>
                    </div>
                  ))}
                </div>
              )}

            {deviceState.currentPackage === 'com.droidflow.browser' &&
              deviceState.browserSubmissions.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Formulaires soumis ({deviceState.browserSubmissions.length})
                  </div>
                  {deviceState.browserSubmissions.slice(-2).map((sub, idx) => (
                    <div
                      key={`${sub.timestamp}-${idx}`}
                      className="p-2 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-slate-800"
                    >
                      <div className="font-medium text-blue-900">
                        {sub.subject} · {sub.timestamp}
                      </div>
                      <div className="mt-0.5 text-slate-700">{sub.body}</div>
                    </div>
                  ))}
                </div>
              )}

            {deviceState.currentPackage === 'com.droidflow.messaging' &&
              deviceState.sentMessages.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Messages envoyés ({deviceState.sentMessages.length})
                  </div>
                  {deviceState.sentMessages.slice(-2).map((msg, idx) => (
                    <div
                      key={`${msg.timestamp}-${idx}`}
                      className="p-2 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-slate-800"
                    >
                      <div className="font-medium text-sky-900">
                        À : {msg.recipient} · {msg.timestamp}
                      </div>
                      <div className="mt-0.5 text-slate-700">{msg.text}</div>
                    </div>
                  ))}
                </div>
              )}

            {deviceState.currentPackage === 'com.droidflow.crm' &&
              deviceState.crmEntries.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Fiches CRM enregistrées ({deviceState.crmEntries.length})
                  </div>
                  {deviceState.crmEntries.slice(-2).map((entry, idx) => (
                    <div
                      key={`${entry.timestamp}-${idx}`}
                      className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-slate-800"
                    >
                      <div className="font-medium text-emerald-900">
                        {entry.client} · {entry.status}
                      </div>
                      <div className="mt-0.5 text-slate-700">{entry.note}</div>
                    </div>
                  ))}
                </div>
              )}

            {deviceState.currentPackage === 'com.droidflow.notes' &&
              deviceState.notesSaved.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-200 flex flex-col gap-1.5">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Notes archivées ({deviceState.notesSaved.length})
                  </div>
                  {deviceState.notesSaved.slice(-2).map((note, idx) => (
                    <div
                      key={`${note.timestamp}-${idx}`}
                      className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-slate-800"
                    >
                      <div className="font-medium text-amber-900">
                        {note.title} · {note.timestamp}
                      </div>
                      <div className="mt-0.5 text-slate-700">{note.body}</div>
                    </div>
                  ))}
                </div>
              )}
          </div>

          {/* Virtual Clipboard Strip */}
          <div className="px-3 py-2 bg-slate-100 border-t border-slate-200 flex items-center gap-2 text-[11px] text-slate-600">
            <Clipboard className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono">
              {deviceState.clipboardText
                ? deviceState.clipboardText
                : 'Presse-papier vide'}
            </span>
          </div>

          {/* Android Safe-Area Navigation & Gesture Bar */}
          <div className="bg-slate-950 text-slate-300 border-t border-slate-800 pb-1.5">
            <div className="grid grid-cols-3">
              <button
                type="button"
                onClick={onGlobalBack}
                aria-label="Bouton Retour Android"
                className="min-h-[44px] py-2 flex items-center justify-center hover:bg-slate-900 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onGlobalHome}
                aria-label="Bouton Accueil Android"
                className="min-h-[44px] py-2 flex items-center justify-center hover:bg-slate-900 hover:text-white transition-colors"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onResetDevice}
                aria-label="Réinitialiser l'état Android"
                className="min-h-[44px] py-2 flex items-center justify-center hover:bg-slate-900 hover:text-white transition-colors text-[11px] font-mono"
              >
                RAZ
              </button>
            </div>
            <div className="flex justify-center pt-0.5" aria-hidden="true">
              <span className="w-20 h-1 rounded-full bg-slate-600/80" />
            </div>
          </div>
        </div>
      </div>

      {/* Accessibility Node Inspector Panel */}
      {inspectorMode && (
        <div className="p-3.5 bg-white border border-slate-200 rounded-xl flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Nœud AccessibilityNodeInfo
            </span>
            {inspectedNode && (
              <span className="text-[11px] font-mono text-slate-500">
                {inspectedNode.className.split('.').pop()}
              </span>
            )}
          </div>

          {!inspectedNode ? (
            <p className="text-xs text-slate-500">
              Touchez un élément dans l’écran Android ci-dessus pour inspecter son identifiant et l’ajouter au script.
            </p>
          ) : (
            <>
              <div className="text-xs space-y-1 font-mono bg-slate-50 p-2.5 rounded-lg border border-slate-200 break-all">
                <div className="text-slate-700">
                  <span className="text-slate-500">id: </span>
                  {inspectedNode.viewIdResourceName}
                </div>
                <div className="text-slate-700">
                  <span className="text-slate-500">props: </span>
                  clickable={String(inspectedNode.clickable)} · editable=
                  {String(inspectedNode.editable)}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2">
                {inspectedNode.clickable && (
                  <button
                    type="button"
                    onClick={() => onAddClickStepFromNode(inspectedNode)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium bg-blue-600 text-white rounded-xl sm:rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <MousePointerClick className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ajouter un clic</span>
                  </button>
                )}
                {inspectedNode.text && (
                  <button
                    type="button"
                    onClick={() => onAddCopyStepFromNode(inspectedNode)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium bg-white text-slate-800 border border-slate-200 rounded-xl sm:rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ajouter copie texte</span>
                  </button>
                )}
                {inspectedNode.editable && (
                  <button
                    type="button"
                    onClick={() => onAddPasteStepFromNode(inspectedNode)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 text-xs font-medium bg-slate-900 text-white rounded-xl sm:rounded-lg hover:bg-slate-800 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ajouter collage texte</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
