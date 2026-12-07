import { SIMULATED_APPS } from './presets';
import type {
  AccessibilityNode,
  AutomationScript,
  AutomationStep,
  DeviceRuntimeState,
  NodeSelector,
  SecurityPolicy,
  SimulatedScreen,
  StepExecutionOutcome,
  TextSnippet,
} from './types';

export function createInitialDeviceState(): DeviceRuntimeState {
  return {
    currentPackage: 'com.android.launcher',
    currentScreenId: 'home',
    clipboardText: '',
    fieldValues: {},
    sentMessages: [],
    crmEntries: [],
    notesSaved: [],
    socialPosts: [],
    browserSubmissions: [],
    scrollOffsets: {},
    iteration: 1,
  };
}

export function getActiveScreen(state: DeviceRuntimeState): SimulatedScreen | null {
  const app = SIMULATED_APPS[state.currentPackage];
  if (!app) return null;
  return app.screens[state.currentScreenId] ?? null;
}

export function findMatchingNode(
  nodes: AccessibilityNode[],
  selector?: NodeSelector
): AccessibilityNode | null {
  if (!selector || !selector.value.trim()) return null;
  const query = selector.value.trim();

  for (const node of nodes) {
    if (selector.by === 'resourceId' && node.viewIdResourceName === query) {
      return node;
    }
    if (
      selector.by === 'text' &&
      node.text.toLowerCase().includes(query.toLowerCase())
    ) {
      return node;
    }
    if (
      selector.by === 'contentDescription' &&
      node.contentDescription &&
      node.contentDescription.toLowerCase().includes(query.toLowerCase())
    ) {
      return node;
    }
  }
  return null;
}

export function resolveSnippetText(
  rawText: string,
  state: DeviceRuntimeState,
  now: Date = new Date()
): string {
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  const hours = String(now.getHours()).padStart(2, '0');
  const mins = String(now.getMinutes()).padStart(2, '0');

  return rawText
    .replaceAll('{{date}}', `${day}/${month}/${year}`)
    .replaceAll('{{heure}}', `${hours}:${mins}`)
    .replaceAll('{{compteur}}', String(state.iteration))
    .replaceAll('{{presse_papier}}', state.clipboardText || '(vide)');
}

export function validateScriptSecurity(
  script: AutomationScript,
  policy: SecurityPolicy
): { valid: boolean; issues: string[] } {
  const issues: string[] = [];

  if (!policy.blockRootUsage) {
    issues.push(
      'Le mode sans root doit rester activé pour garantir la sécurité utilisateur.'
    );
  }

  const enabledSteps = script.steps.filter((s) => s.enabled);
  const totalProjectedSteps = enabledSteps.length * Math.max(1, script.repeatCount);

  if (totalProjectedSteps > policy.maxStepsPerRun) {
    issues.push(
      `Nombre total d’actions (${totalProjectedSteps}) supérieur à la limite de sécurité (${policy.maxStepsPerRun}).`
    );
  }

  if (script.repeatCount > policy.maxLoopIterations) {
    issues.push(
      `Nombre de répétitions (${script.repeatCount}) supérieur au plafond autorisé (${policy.maxLoopIterations}).`
    );
  }

  if (policy.enforcePackageAllowlist) {
    for (const step of enabledSteps) {
      if (
        step.type === 'LAUNCH_APP' &&
        step.packageName &&
        !policy.allowedPackages.includes(step.packageName)
      ) {
        issues.push(
          `Application non autorisée par la liste blanche : ${step.packageName}`
        );
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function executeAutomationStep(params: {
  step: AutomationStep;
  stepIndex: number;
  state: DeviceRuntimeState;
  snippets: TextSnippet[];
  policy: SecurityPolicy;
  timestampMs: number;
  now?: Date;
}): StepExecutionOutcome {
  const { step, stepIndex, state, snippets, policy, timestampMs, now } = params;
  const nextState: DeviceRuntimeState = {
    ...state,
    fieldValues: { ...state.fieldValues },
    sentMessages: [...state.sentMessages],
    crmEntries: [...state.crmEntries],
    notesSaved: [...state.notesSaved],
    socialPosts: [...state.socialPosts],
    browserSubmissions: [...state.browserSubmissions],
    scrollOffsets: { ...state.scrollOffsets },
  };

  const makeLog = (
    level: StepExecutionOutcome['log']['level'],
    message: string,
    targetInfo?: string
  ): StepExecutionOutcome['log'] => ({
    id: `log_${step.id}_${timestampMs}_${stepIndex}`,
    stepIndex,
    stepId: step.id,
    action: step.type,
    level,
    message,
    targetInfo,
    timestampMs,
  });

  if (!step.enabled) {
    return {
      ok: true,
      nextState,
      highlightedNodeId: null,
      log: makeLog('info', `Étape ignorée (désactivée) : ${step.label}`),
    };
  }

  switch (step.type) {
    case 'LAUNCH_APP': {
      const pkg = step.packageName?.trim() ?? '';
      if (!pkg) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', 'Aucun identifiant de package spécifié.'),
        };
      }
      if (
        policy.enforcePackageAllowlist &&
        !policy.allowedPackages.includes(pkg)
      ) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          blockedBySecurity: true,
          log: {
            ...makeLog(
              'security',
              `Lancement bloqué par la politique de sécurité : ${pkg} n’est pas dans la liste blanche.`,
              pkg
            ),
            action: 'SECURITY',
          },
        };
      }
      const targetApp = SIMULATED_APPS[pkg];
      if (!targetApp) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', `Application introuvable dans le simulateur : ${pkg}`, pkg),
        };
      }
      nextState.currentPackage = pkg;
      nextState.currentScreenId = targetApp.initialScreenId;
      return {
        ok: true,
        nextState,
        highlightedNodeId: null,
        log: makeLog(
          'success',
          `Application lancée via Intent Android : ${targetApp.appName}`,
          pkg
        ),
      };
    }

    case 'WAIT_NODE': {
      const screen = getActiveScreen(nextState);
      if (!screen) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', 'Aucun écran actif détecté par AccessibilityService.'),
        };
      }
      const node = findMatchingNode(screen.nodes, step.selector);
      if (!node) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog(
            'error',
            `Délai dépassé : élément introuvable (${step.selector?.value ?? 'non défini'}).`,
            step.selector?.value
          ),
        };
      }
      return {
        ok: true,
        nextState,
        highlightedNodeId: node.id,
        log: makeLog(
          'success',
          `Élément détecté dans l’arbre d’accessibilité : "${node.text || node.viewIdResourceName}"`,
          node.viewIdResourceName
        ),
      };
    }

    case 'COPY_NODE_TEXT': {
      const screen = getActiveScreen(nextState);
      if (!screen) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', 'Aucun écran actif pour copier le texte.'),
        };
      }
      const node = findMatchingNode(screen.nodes, step.selector);
      if (!node) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog(
            'error',
            `Élément source introuvable pour copie : ${step.selector?.value ?? 'non défini'}`,
            step.selector?.value
          ),
        };
      }
      const extracted = nextState.fieldValues[node.id] ?? node.text;
      if (!extracted.trim()) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: node.id,
          log: makeLog('warning', 'Le nœud cible ne contient aucun texte à copier.'),
        };
      }
      nextState.clipboardText = extracted;
      const preview =
        policy.redactSensitiveLogs && extracted.length > 48
          ? `${extracted.slice(0, 48)}…`
          : extracted;
      return {
        ok: true,
        nextState,
        highlightedNodeId: node.id,
        log: makeLog(
          'success',
          `Texte copié dans le presse-papier Android : "${preview}"`,
          node.viewIdResourceName
        ),
      };
    }

    case 'CLICK_NODE': {
      const screen = getActiveScreen(nextState);
      if (!screen) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', 'Fenêtre active indisponible.'),
        };
      }
      const node = findMatchingNode(screen.nodes, step.selector);
      if (!node) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog(
            'error',
            `Impossible de cliquer : élément introuvable (${step.selector?.value ?? 'vide'}).`,
            step.selector?.value
          ),
        };
      }
      if (!node.clickable || !node.enabled) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: node.id,
          log: makeLog(
            'warning',
            `Élément non cliquable via ACTION_CLICK : ${node.viewIdResourceName}`,
            node.viewIdResourceName
          ),
        };
      }

      const timeStr = new Date(now ?? Date.now()).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });

      if (node.actionHint?.startsWith('launch:')) {
        const launchPkg = node.actionHint.replace('launch:', '');
        const app = SIMULATED_APPS[launchPkg];
        if (app) {
          nextState.currentPackage = launchPkg;
          nextState.currentScreenId = app.initialScreenId;
        }
      } else if (node.actionHint?.startsWith('send_message:')) {
        const recipient = node.actionHint.replace('send_message:', '');
        const messageBody = nextState.fieldValues['msg_input_box'] ?? '';
        if (!messageBody.trim()) {
          return {
            ok: false,
            nextState,
            highlightedNodeId: node.id,
            log: makeLog(
              'warning',
              'Clic sur Envoyer effectué mais le champ de message est vide.',
              node.viewIdResourceName
            ),
          };
        }
        nextState.sentMessages.push({
          app: 'Messagerie Pro',
          recipient,
          text: messageBody,
          timestamp: timeStr,
        });
        nextState.fieldValues['msg_input_box'] = '';
      } else if (node.actionHint === 'publish_social_post') {
        const caption = nextState.fieldValues['social_caption_input'] ?? '';
        if (!caption.trim()) {
          return {
            ok: false,
            nextState,
            highlightedNodeId: node.id,
            log: makeLog(
              'warning',
              'Clic sur Publier effectué mais le champ de publication est vide.',
              node.viewIdResourceName
            ),
          };
        }
        nextState.socialPosts.push({
          channel: 'Canal Entreprise',
          caption,
          timestamp: timeStr,
        });
        nextState.fieldValues['social_caption_input'] = '';
        nextState.currentScreenId = 'feed';
      } else if (node.actionHint === 'submit_web_form') {
        const subject =
          nextState.fieldValues['browser_subject_input'] ??
          'Validation accès site Nord';
        const body = nextState.fieldValues['browser_body_input'] ?? '';
        if (!body.trim()) {
          return {
            ok: false,
            nextState,
            highlightedNodeId: node.id,
            log: makeLog(
              'warning',
              'Soumission bloquée : le champ de détails du formulaire est vide.',
              node.viewIdResourceName
            ),
          };
        }
        nextState.browserSubmissions.push({
          url: 'portail-interventions.fr',
          subject,
          body,
          timestamp: timeStr,
        });
        nextState.fieldValues['browser_body_input'] = '';
        nextState.currentScreenId = 'portal_home';
      } else if (node.actionHint === 'save_crm_report') {
        const clientName =
          nextState.fieldValues['crm_client_input'] ?? 'Atelier Moreau';
        const noteText = nextState.fieldValues['crm_note_input'] ?? '';
        nextState.crmEntries.push({
          client: clientName,
          note: noteText || 'Compte-rendu enregistré',
          status: 'Enregistré',
          timestamp: timeStr,
        });
        nextState.fieldValues['crm_note_input'] = '';
        nextState.currentScreenId = 'clients_list';
      } else if (node.actionHint === 'save_note') {
        const title = nextState.fieldValues['note_title_input'] ?? 'Annonce produit';
        const body = nextState.fieldValues['note_body_input'] ?? '';
        nextState.notesSaved.push({
          title,
          body: body || '(Note vide)',
          timestamp: timeStr,
        });
        nextState.fieldValues['note_body_input'] = '';
        nextState.currentScreenId = 'notes_home';
      }

      if (node.nextScreen) {
        nextState.currentScreenId = node.nextScreen;
      }

      return {
        ok: true,
        nextState,
        highlightedNodeId: node.id,
        log: makeLog(
          'success',
          `ACTION_CLICK exécutée sur "${node.text || node.contentDescription || node.viewIdResourceName}"`,
          node.viewIdResourceName
        ),
      };
    }

    case 'PASTE_TEXT': {
      const screen = getActiveScreen(nextState);
      if (!screen) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog('error', 'Aucun écran actif pour coller le texte.'),
        };
      }
      const node = findMatchingNode(screen.nodes, step.selector);
      if (!node) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: null,
          log: makeLog(
            'error',
            `Champ cible introuvable : ${step.selector?.value ?? 'non défini'}`,
            step.selector?.value
          ),
        };
      }
      if (!node.editable) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: node.id,
          log: makeLog(
            'error',
            `Le nœud ${node.viewIdResourceName} n’est pas éditable (isEditable=false).`,
            node.viewIdResourceName
          ),
        };
      }

      const snippet = snippets.find((s) => s.id === step.snippetId);
      const rawContent = snippet ? snippet.content : step.customText ?? '';
      if (!rawContent.trim()) {
        return {
          ok: false,
          nextState,
          highlightedNodeId: node.id,
          log: makeLog('error', 'Le texte prédéfini sélectionné est vide.'),
        };
      }

      const resolved = resolveSnippetText(rawContent, nextState, now);
      nextState.clipboardText = resolved;
      nextState.fieldValues[node.id] = resolved;

      const preview =
        policy.redactSensitiveLogs && resolved.length > 48
          ? `${resolved.slice(0, 48)}…`
          : resolved;

      return {
        ok: true,
        nextState,
        highlightedNodeId: node.id,
        log: makeLog(
          'success',
          `Copié dans le presse-papier et collé via ACTION_SET_TEXT : "${preview}"`,
          node.viewIdResourceName
        ),
      };
    }

    case 'SCROLL_FORWARD': {
      const key = `${nextState.currentPackage}:${nextState.currentScreenId}`;
      nextState.scrollOffsets[key] = (nextState.scrollOffsets[key] ?? 0) + 120;
      return {
        ok: true,
        nextState,
        highlightedNodeId: null,
        log: makeLog(
          'info',
          'Défilement effectué via ACTION_SCROLL_FORWARD.',
          nextState.currentPackage
        ),
      };
    }

    case 'DELAY': {
      const requested = step.delayMs ?? policy.minHumanDelayMs;
      const effective = Math.max(requested, policy.minHumanDelayMs);
      return {
        ok: true,
        nextState,
        highlightedNodeId: null,
        log: makeLog(
          'info',
          `Pause sécurisée respectée (${effective} ms).`
        ),
      };
    }

    case 'GLOBAL_BACK': {
      const app = SIMULATED_APPS[nextState.currentPackage];
      if (app && nextState.currentScreenId !== app.initialScreenId) {
        nextState.currentScreenId = app.initialScreenId;
      } else {
        nextState.currentPackage = 'com.android.launcher';
        nextState.currentScreenId = 'home';
      }
      return {
        ok: true,
        nextState,
        highlightedNodeId: null,
        log: makeLog(
          'info',
          'GLOBAL_ACTION_BACK exécuté.',
          nextState.currentPackage
        ),
      };
    }

    case 'GLOBAL_HOME': {
      nextState.currentPackage = 'com.android.launcher';
      nextState.currentScreenId = 'home';
      return {
        ok: true,
        nextState,
        highlightedNodeId: null,
        log: makeLog('info', 'GLOBAL_ACTION_HOME exécuté : retour à l’accueil.'),
      };
    }
  }
}
