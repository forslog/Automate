import type {
  AutomationScript,
  SecurityPolicy,
  TextSnippet,
} from './types';
import {
  DEFAULT_CICD_CONFIG,
  generateCiCdWorkflowYaml,
} from './cicdGenerator';
import { buildZipArchive, type ZipInputFile } from './zipBuilder';

export interface GeneratedAndroidFiles {
  serviceKotlin: string;
  scriptRunnerKotlin: string;
  mainActivityKotlin: string;
  activityMainXml: string;
  accessibilityConfigXml: string;
  manifestXml: string;
  icLauncherXml: string;
  icLauncherRoundXml: string;
  icLauncherBackgroundXml: string;
  icLauncherForegroundXml: string;
  appBuildGradleKts: string;
  rootBuildGradleKts: string;
  settingsGradleKts: string;
  gradleProperties: string;
  stringsXml: string;
  cicdWorkflowYaml: string;
  readmeMd: string;
  scriptJson: string;
}

function escapeKotlinString(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('\n', '\\n');
}

export function generateAndroidProjectFiles(
  script: AutomationScript,
  snippets: TextSnippet[],
  policy: SecurityPolicy
): GeneratedAndroidFiles {
  const allowedListKotlin = policy.allowedPackages
    .map((p) => `"${escapeKotlinString(p)}"`)
    .join(',\n        ');

  const enabledSteps = script.steps.filter((s) => s.enabled);

  const stepsDsl = enabledSteps
    .map((step) => {
      const selType =
        step.selector?.by === 'text'
          ? 'TEXT'
          : step.selector?.by === 'contentDescription'
            ? 'CONTENT_DESC'
            : 'VIEW_ID';

      switch (step.type) {
        case 'LAUNCH_APP':
          return `        Step.LaunchApp(packageName = "${escapeKotlinString(step.packageName ?? '')}")`;
        case 'WAIT_NODE':
          return `        Step.WaitForNode(by = SelectorType.${selType}, query = "${escapeKotlinString(step.selector?.value ?? '')}", timeoutMs = ${step.timeoutMs ?? 2500}L)`;
        case 'CLICK_NODE':
          return `        Step.ClickNode(by = SelectorType.${selType}, query = "${escapeKotlinString(step.selector?.value ?? '')}")`;
        case 'COPY_NODE_TEXT':
          return `        Step.CopyNodeText(by = SelectorType.${selType}, query = "${escapeKotlinString(step.selector?.value ?? '')}")`;
        case 'PASTE_TEXT': {
          const snip = snippets.find((s) => s.id === step.snippetId);
          const text = snip ? snip.content : step.customText ?? '';
          return `        Step.PasteText(by = SelectorType.${selType}, query = "${escapeKotlinString(step.selector?.value ?? '')}", template = "${escapeKotlinString(text)}")`;
        }
        case 'SCROLL_FORWARD':
          return `        Step.ScrollForward`;
        case 'DELAY':
          return `        Step.Delay(durationMs = ${Math.max(step.delayMs ?? policy.minHumanDelayMs, policy.minHumanDelayMs)}L)`;
        case 'GLOBAL_BACK':
          return `        Step.GlobalBack`;
        case 'GLOBAL_HOME':
          return `        Step.GlobalHome`;
      }
    })
    .join(',\n');

  const serviceKotlin = `package com.droidflow.automation.service

import android.accessibilityservice.AccessibilityService
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Service d'accessibilité Android (SANS ROOT REQUIS).
 * Exécute des tâches inter-applications uniquement sur les packages autorisés,
 * avec arrêt d'urgence matériel (Touche Volume Bas), capture UI et contrôle flottant.
 */
class AutomationAccessibilityService : AccessibilityService() {

    companion object {
        private const val MAX_STEPS_PER_RUN = ${policy.maxStepsPerRun}
        private const val MIN_HUMAN_DELAY_MS = ${policy.minHumanDelayMs}L
        private const val MAX_LOOP_ITERATIONS = ${policy.maxLoopIterations}
        private const val ENFORCE_ALLOWLIST = ${policy.enforcePackageAllowlist}

        private val ALLOWED_PACKAGES = setOf(
            ${allowedListKotlin}
        )

        val isRunning = AtomicBoolean(false)
        val captureMode = AtomicBoolean(false)
        val floatingOverlayEnabled = AtomicBoolean(false)

        @Volatile
        var instance: AutomationAccessibilityService? = null
            private set

        @Volatile
        private var connectionListener: ((Boolean) -> Unit)? = null

        @Volatile
        private var stateUpdateListener: (() -> Unit)? = null

        private val capturedNodesLock = Any()
        private val capturedNodesList = ArrayList<JSONObject>()

        private val logsLock = Any()
        private val executionLogsList = ArrayList<JSONObject>()

        fun setConnectionListener(listener: ((Boolean) -> Unit)?) {
            connectionListener = listener
        }

        fun setStateUpdateListener(listener: (() -> Unit)?) {
            stateUpdateListener = listener
        }

        fun getCapturedNodesJson(): String {
            synchronized(capturedNodesLock) {
                val arr = JSONArray()
                for (obj in capturedNodesList) arr.put(obj)
                return arr.toString()
            }
        }

        fun clearCapturedNodes() {
            synchronized(capturedNodesLock) {
                capturedNodesList.clear()
            }
            stateUpdateListener?.invoke()
        }

        fun getExecutionLogsJson(): String {
            synchronized(logsLock) {
                val arr = JSONArray()
                for (obj in executionLogsList) arr.put(obj)
                return arr.toString()
            }
        }

        fun clearExecutionLogs() {
            synchronized(logsLock) {
                executionLogsList.clear()
            }
            stateUpdateListener?.invoke()
        }

        private fun recordLog(level: String, message: String) {
            val timeStr = SimpleDateFormat("HH:mm:ss", Locale.FRANCE).format(Date())
            val obj = JSONObject().apply {
                put("id", System.currentTimeMillis().toString() + "_" + executionLogsList.size)
                put("timestamp", timeStr)
                put("level", level)
                put("message", message)
            }
            synchronized(logsLock) {
                executionLogsList.add(obj)
                if (executionLogsList.size > 80) {
                    executionLogsList.removeAt(0)
                }
            }
            stateUpdateListener?.invoke()
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var executedStepsCount = 0

    @Volatile
    private var runtimeMaxSteps = MAX_STEPS_PER_RUN
    @Volatile
    private var runtimeMinDelayMs = MIN_HUMAN_DELAY_MS
    @Volatile
    private var runtimeMaxLoops = MAX_LOOP_ITERATIONS
    @Volatile
    private var runtimeEnforceAllowlist = ENFORCE_ALLOWLIST
    @Volatile
    private var runtimeEmergencyStop = ${policy.enableEmergencyStopShortcut}
    @Volatile
    private var runtimeAllowedPackages: Set<String> = ALLOWED_PACKAGES

    private var overlayView: LinearLayout? = null
    private var lastCapturedSignature: String = ""

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        recordLog("success", "Service d'accessibilité connecté sur cet appareil.")
        mainHandler.post {
            connectionListener?.invoke(true)
            stateUpdateListener?.invoke()
        }
    }

    override fun onUnbind(intent: Intent?): Boolean {
        stopAutomation()
        removeFloatingOverlay()
        instance = null
        mainHandler.post {
            connectionListener?.invoke(false)
            stateUpdateListener?.invoke()
        }
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        stopAutomation()
        removeFloatingOverlay()
        instance = null
        mainHandler.post {
            connectionListener?.invoke(false)
            stateUpdateListener?.invoke()
        }
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (!captureMode.get()) return
        val root = rootInActiveWindow ?: return
        val activePkg = root.packageName?.toString() ?: return
        if (activePkg == packageName || activePkg == "com.android.systemui") return

        val collected = ArrayList<JSONObject>()
        val seen = HashSet<String>()
        collectInteractiveNodes(root, activePkg, collected, seen, 0)
        if (collected.isEmpty()) return

        val sig = activePkg + ":" + collected.size + ":" + collected.firstOrNull()?.optString("viewId")
        if (sig == lastCapturedSignature) return
        lastCapturedSignature = sig

        synchronized(capturedNodesLock) {
            capturedNodesList.clear()
            capturedNodesList.addAll(collected)
        }
        mainHandler.post { stateUpdateListener?.invoke() }
    }

    private fun collectInteractiveNodes(
        node: AccessibilityNodeInfo,
        pkg: String,
        out: MutableList<JSONObject>,
        seen: MutableSet<String>,
        depth: Int
    ) {
        if (out.size >= 40 || depth > 18) return
        val viewId = node.viewIdResourceName ?: ""
        val text = node.text?.toString()?.trim() ?: ""
        val desc = node.contentDescription?.toString()?.trim() ?: ""
        val isUseful = (node.isClickable || node.isEditable || text.isNotEmpty()) &&
            (viewId.isNotEmpty() || text.isNotEmpty() || desc.isNotEmpty())

        if (isUseful) {
            val key = pkg + "|" + viewId + "|" + text + "|" + desc + "|" + node.isEditable
            if (seen.add(key)) {
                out.add(JSONObject().apply {
                    put("packageName", pkg)
                    put("viewId", viewId)
                    put("text", text.take(80))
                    put("contentDesc", desc.take(80))
                    put("className", node.className?.toString() ?: "")
                    put("clickable", node.isClickable)
                    put("editable", node.isEditable)
                })
            }
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collectInteractiveNodes(child, pkg, out, seen, depth + 1)
        }
    }

    override fun onInterrupt() {
        stopAutomation()
    }

    override fun onKeyEvent(event: KeyEvent): Boolean {
        if (runtimeEmergencyStop && event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN && event.action == KeyEvent.ACTION_DOWN) {
            if (isRunning.get()) {
                recordLog("warning", "Arrêt d'urgence déclenché par Volume Bas.")
                stopAutomation()
                return true
            }
        }
        return super.onKeyEvent(event)
    }

    fun setCaptureModeEnabled(enabled: Boolean) {
        captureMode.set(enabled)
        lastCapturedSignature = ""
        recordLog("info", if (enabled) "Capture UI réelle activée : ouvrez une application cible." else "Capture UI réelle désactivée.")
        mainHandler.post { stateUpdateListener?.invoke() }
    }

    fun setFloatingOverlayVisible(enabled: Boolean) {
        floatingOverlayEnabled.set(enabled)
        mainHandler.post {
            if (enabled) showFloatingOverlay() else removeFloatingOverlay()
            stateUpdateListener?.invoke()
        }
    }

    private fun showFloatingOverlay() {
        if (overlayView != null) return
        try {
            val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val container = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(16, 10, 16, 10)
                setBackgroundColor(Color.parseColor("#E60F172A"))
            }
            val titleTv = TextView(this).apply {
                text = "DroidFlow"
                setTextColor(Color.WHITE)
                textSize = 12f
                setPadding(0, 0, 16, 0)
            }
            val stopBtn = Button(this).apply {
                text = "Stop"
                textSize = 11f
                setOnClickListener {
                    recordLog("warning", "Arrêt depuis le contrôle flottant.")
                    stopAutomation()
                }
            }
            val closeBtn = Button(this).apply {
                text = "×"
                textSize = 12f
                setOnClickListener {
                    setFloatingOverlayVisible(false)
                }
            }
            container.addView(titleTv)
            container.addView(stopBtn)
            container.addView(closeBtn)

            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT
            ).apply {
                gravity = Gravity.TOP or Gravity.END
                x = 24
                y = 140
            }
            wm.addView(container, params)
            overlayView = container
        } catch (_: Exception) {
            floatingOverlayEnabled.set(false)
        }
    }

    private fun removeFloatingOverlay() {
        val view = overlayView ?: return
        overlayView = null
        try {
            val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
            wm.removeView(view)
        } catch (_: Exception) {
        }
    }

    fun startScriptFromJson(scriptJson: String, snippetsJson: String, policyJson: String): Boolean {
        return try {
            val scriptObj = JSONObject(scriptJson)
            val policyObj = JSONObject(policyJson)
            val snippetsArr = JSONArray(snippetsJson)

            val snippetMap = HashMap<String, String>()
            for (i in 0 until snippetsArr.length()) {
                val sn = snippetsArr.getJSONObject(i)
                snippetMap[sn.optString("id")] = sn.optString("content")
            }

            val allowedSet = HashSet<String>()
            val allowedArr = policyObj.optJSONArray("allowedPackages")
            if (allowedArr != null) {
                for (i in 0 until allowedArr.length()) {
                    val pkg = allowedArr.optString(i).trim()
                    if (pkg.isNotEmpty()) allowedSet.add(pkg)
                }
            }

            runtimeEnforceAllowlist = policyObj.optBoolean("enforcePackageAllowlist", true)
            runtimeAllowedPackages = allowedSet
            runtimeMaxSteps = policyObj.optInt("maxStepsPerRun", MAX_STEPS_PER_RUN).coerceAtLeast(5)
            runtimeMaxLoops = policyObj.optInt("maxLoopIterations", MAX_LOOP_ITERATIONS).coerceAtLeast(1)
            runtimeMinDelayMs = policyObj.optLong("minHumanDelayMs", MIN_HUMAN_DELAY_MS).coerceAtLeast(150L)
            runtimeEmergencyStop = policyObj.optBoolean("enableEmergencyStopShortcut", true)

            val stepsArr = scriptObj.optJSONArray("steps") ?: JSONArray()
            val parsedSteps = ArrayList<Step>()
            for (i in 0 until stepsArr.length()) {
                val st = stepsArr.getJSONObject(i)
                if (!st.optBoolean("enabled", true)) continue
                val selObj = st.optJSONObject("selector")
                val selType = when (selObj?.optString("by")) {
                    "text" -> SelectorType.TEXT
                    "contentDescription" -> SelectorType.CONTENT_DESC
                    else -> SelectorType.VIEW_ID
                }
                val selValue = selObj?.optString("value", "") ?: ""
                when (st.optString("type")) {
                    "LAUNCH_APP" -> parsedSteps.add(Step.LaunchApp(st.optString("packageName", "")))
                    "WAIT_NODE" -> parsedSteps.add(Step.WaitForNode(selType, selValue, st.optLong("timeoutMs", 2500L)))
                    "CLICK_NODE" -> parsedSteps.add(Step.ClickNode(selType, selValue))
                    "COPY_NODE_TEXT" -> parsedSteps.add(Step.CopyNodeText(selType, selValue))
                    "PASTE_TEXT" -> {
                        val snipId = st.optString("snippetId", "")
                        val template = snippetMap[snipId] ?: st.optString("customText", "")
                        parsedSteps.add(Step.PasteText(selType, selValue, template))
                    }
                    "SCROLL_FORWARD" -> parsedSteps.add(Step.ScrollForward)
                    "DELAY" -> parsedSteps.add(Step.Delay(st.optLong("delayMs", runtimeMinDelayMs).coerceAtLeast(runtimeMinDelayMs)))
                    "GLOBAL_BACK" -> parsedSteps.add(Step.GlobalBack)
                    "GLOBAL_HOME" -> parsedSteps.add(Step.GlobalHome)
                }
            }

            if (parsedSteps.isEmpty()) {
                recordLog("warning", "Aucune étape active dans ce scénario.")
                return false
            }

            val repeatCount = scriptObj.optInt("repeatCount", 1).coerceAtLeast(1)
            recordLog("info", "Démarrage : " + scriptObj.optString("name", "Scénario") + " (" + parsedSteps.size + " étapes)")
            startScript(parsedSteps, repeatCount)
            true
        } catch (e: Exception) {
            recordLog("error", "Erreur de parsing scénario : " + (e.message ?: "inconnue"))
            false
        }
    }

    fun startScript(steps: List<Step>, repeatCount: Int = 1) {
        if (isRunning.getAndSet(true)) return
        executedStepsCount = 0
        mainHandler.post { stateUpdateListener?.invoke() }
        runNextStep(steps, stepIdx = 0, iteration = 1, maxIterations = repeatCount.coerceAtMost(runtimeMaxLoops))
    }

    fun stopAutomation() {
        val wasRunning = isRunning.getAndSet(false)
        mainHandler.removeCallbacksAndMessages(null)
        if (wasRunning) {
            recordLog("info", "Exécution arrêtée.")
        } else {
            mainHandler.post { stateUpdateListener?.invoke() }
        }
    }

    private fun runNextStep(steps: List<Step>, stepIdx: Int, iteration: Int, maxIterations: Int) {
        if (!isRunning.get()) return
        if (executedStepsCount >= runtimeMaxSteps) {
            recordLog("security", "Plafond de " + runtimeMaxSteps + " actions atteint.")
            stopAutomation()
            return
        }
        if (stepIdx >= steps.size) {
            if (iteration < maxIterations) {
                runNextStep(steps, 0, iteration + 1, maxIterations)
            } else {
                recordLog("success", "Scénario terminé avec succès.")
                stopAutomation()
            }
            return
        }

        val step = steps[stepIdx]
        executedStepsCount++

        if (step is Step.WaitForNode) {
            val deadline = System.currentTimeMillis() + step.timeoutMs
            waitForNodeAsync(step, deadline, steps, stepIdx, iteration, maxIterations)
            return
        }

        val delayAfterMs = when (step) {
            is Step.LaunchApp -> {
                if (runtimeEnforceAllowlist && !runtimeAllowedPackages.contains(step.packageName)) {
                    recordLog("security", "Package non autorisé bloqué : " + step.packageName)
                    stopAutomation()
                    return
                }
                val launchIntent = packageManager.getLaunchIntentForPackage(step.packageName)?.apply {
                    addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_CLEAR_TOP or
                            Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
                    )
                }
                if (launchIntent != null) {
                    try {
                        startActivity(launchIntent)
                        recordLog("info", "Ouverture app : " + step.packageName)
                    } catch (e: Exception) {
                        recordLog("error", "Échec ouverture " + step.packageName)
                    }
                } else {
                    recordLog("error", "App introuvable : " + step.packageName)
                }
                950L
            }
            is Step.WaitForNode -> runtimeMinDelayMs
            is Step.ClickNode -> {
                val target = findNode(step.by, step.query)
                val clicked = target != null && performSafeClick(target)
                recordLog(if (clicked) "info" else "warning", (if (clicked) "Clic OK : " else "Élément introuvable : ") + step.query)
                runtimeMinDelayMs
            }
            is Step.CopyNodeText -> {
                val captured = findNode(step.by, step.query)?.text?.toString()
                if (!captured.isNullOrBlank()) {
                    copyToClipboard(captured)
                    recordLog("info", "Texte copié depuis " + step.query)
                } else {
                    recordLog("warning", "Aucun texte copié sur " + step.query)
                }
                runtimeMinDelayMs
            }
            is Step.PasteText -> {
                val inputNode = findNode(step.by, step.query)
                if (inputNode != null) {
                    val resolved = resolveVariables(step.template, iteration)
                    copyToClipboard(resolved)
                    val pasted = pasteTextSafely(inputNode, resolved)
                    recordLog(if (pasted) "info" else "warning", (if (pasted) "Texte collé dans " else "Échec collage dans ") + step.query)
                } else {
                    recordLog("warning", "Champ introuvable : " + step.query)
                }
                runtimeMinDelayMs
            }
            is Step.ScrollForward -> {
                rootInActiveWindow?.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
                recordLog("info", "Défilement avant")
                runtimeMinDelayMs
            }
            is Step.Delay -> {
                val ms = step.durationMs.coerceAtLeast(runtimeMinDelayMs)
                recordLog("info", "Pause " + ms + " ms")
                ms
            }
            is Step.GlobalBack -> {
                performGlobalAction(GLOBAL_ACTION_BACK)
                recordLog("info", "Retour global Android")
                runtimeMinDelayMs
            }
            is Step.GlobalHome -> {
                performGlobalAction(GLOBAL_ACTION_HOME)
                recordLog("info", "Accueil global Android")
                runtimeMinDelayMs
            }
        }

        mainHandler.postDelayed(
            { runNextStep(steps, stepIdx + 1, iteration, maxIterations) },
            delayAfterMs
        )
    }

    private fun waitForNodeAsync(
        step: Step.WaitForNode,
        deadlineMs: Long,
        steps: List<Step>,
        stepIdx: Int,
        iteration: Int,
        maxIterations: Int
    ) {
        if (!isRunning.get()) return
        if (findNode(step.by, step.query) != null || System.currentTimeMillis() >= deadlineMs) {
            mainHandler.postDelayed(
                { runNextStep(steps, stepIdx + 1, iteration, maxIterations) },
                runtimeMinDelayMs
            )
            return
        }
        mainHandler.postDelayed(
            { waitForNodeAsync(step, deadlineMs, steps, stepIdx, iteration, maxIterations) },
            150L
        )
    }

    private fun findNode(by: SelectorType, query: String): AccessibilityNodeInfo? {
        val root = rootInActiveWindow ?: return null
        val activePkg = root.packageName?.toString()
        if (runtimeEnforceAllowlist && activePkg != null && !runtimeAllowedPackages.contains(activePkg)) {
            return null
        }
        return when (by) {
            SelectorType.VIEW_ID -> root.findAccessibilityNodeInfosByViewId(query).firstOrNull()
            SelectorType.TEXT -> root.findAccessibilityNodeInfosByText(query).firstOrNull()
            SelectorType.CONTENT_DESC -> findByContentDescription(root, query)
        }
    }

    private fun findByContentDescription(node: AccessibilityNodeInfo, query: String): AccessibilityNodeInfo? {
        if (node.contentDescription?.toString()?.contains(query, ignoreCase = true) == true) {
            return node
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findByContentDescription(child, query)
            if (match != null) return match
        }
        return null
    }

    private fun performSafeClick(node: AccessibilityNodeInfo): Boolean {
        var current: AccessibilityNodeInfo? = node
        while (current != null) {
            if (current.isClickable && current.isEnabled) {
                return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            current = current.parent
        }
        return false
    }

    private fun copyToClipboard(text: String) {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("DroidFlowSnippet", text))
    }

    private fun readClipboard(): String {
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        val clip = clipboard.primaryClip ?: return ""
        if (clip.itemCount == 0) return ""
        return clip.getItemAt(0).coerceToText(this).toString()
    }

    private fun pasteTextSafely(node: AccessibilityNodeInfo, text: String): Boolean {
        if (!node.isEditable) return false
        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        val setOk = node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        return if (setOk) true else node.performAction(AccessibilityNodeInfo.ACTION_PASTE)
    }

    private fun resolveVariables(template: String, iteration: Int): String {
        val dateStr = SimpleDateFormat("dd/MM/yyyy", Locale.FRANCE).format(Date())
        val timeStr = SimpleDateFormat("HH:mm", Locale.FRANCE).format(Date())
        val clipStr = readClipboard()
        return template
            .replace("{{date}}", dateStr)
            .replace("{{heure}}", timeStr)
            .replace("{{compteur}}", iteration.toString())
            .replace("{{presse_papier}}", clipStr)
    }
}
`;

  const scriptRunnerKotlin = `package com.droidflow.automation.service

enum class SelectorType {
    VIEW_ID,
    TEXT,
    CONTENT_DESC
}

sealed class Step {
    data class LaunchApp(val packageName: String) : Step()
    data class WaitForNode(val by: SelectorType, val query: String, val timeoutMs: Long = 2500L) : Step()
    data class ClickNode(val by: SelectorType, val query: String) : Step()
    data class CopyNodeText(val by: SelectorType, val query: String) : Step()
    data class PasteText(val by: SelectorType, val query: String, val template: String) : Step()
    data object ScrollForward : Step()
    data class Delay(val durationMs: Long) : Step()
    data object GlobalBack : Step()
    data object GlobalHome : Step()
}

/**
 * Script généré : ${escapeKotlinString(script.name)}
 */
object ActiveAutomationPreset {
    val scriptTitle: String = "${escapeKotlinString(script.name)}"
    val repeatCount: Int = ${script.repeatCount}

    val steps: List<Step> = listOf(
${stepsDsl}
    )
}
`;

  const mainActivityKotlin = `package com.droidflow.automation

import android.accessibilityservice.AccessibilityServiceInfo
import android.annotation.SuppressLint
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.TextUtils
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import com.droidflow.automation.service.ActiveAutomationPreset
import com.droidflow.automation.service.AutomationAccessibilityService
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private var webView: WebView? = null
    private lateinit var statusText: TextView
    private lateinit var diagnosticText: TextView
    private lateinit var scriptTitleText: TextView
    private lateinit var openSettingsBtn: Button
    private lateinit var batterySettingsBtn: Button
    private lateinit var runBtn: Button
    private lateinit var stopBtn: Button

    private val uiHandler = Handler(Looper.getMainLooper())
    private var accessibilityManager: AccessibilityManager? = null

    private val accessibilityStateListener =
        AccessibilityManager.AccessibilityStateChangeListener {
            refreshServiceStatus()
        }

    private val settingsObserver = object : ContentObserver(uiHandler) {
        override fun onChange(selfChange: Boolean) {
            super.onChange(selfChange)
            refreshServiceStatus()
        }
    }

    private fun hasEmbeddedWebStudio(): Boolean {
        return try {
            assets.open("web/index.html").use { true }
        } catch (_: Exception) {
            false
        }
    }

    @SuppressLint("BatteryLife", "SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        accessibilityManager = getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager

        if (hasEmbeddedWebStudio()) {
            setupEmbeddedWebStudio()
        } else {
            setupNativeFallbackUi()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupEmbeddedWebStudio() {
        val rootFrame = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F8FAFC"))
        }
        ViewCompat.setOnApplyWindowInsetsListener(rootFrame) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val wv = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }
            }
            loadUrl("https://appassets.androidplatform.net/assets/web/index.html")
        }

        rootFrame.addView(wv)
        setContentView(rootFrame)
        webView = wv

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (wv.canGoBack()) {
                    wv.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    @SuppressLint("BatteryLife")
    private fun setupNativeFallbackUi() {
        setContentView(R.layout.activity_main)

        val safeContainer = findViewById<View>(R.id.main_safe_container)
        val baseLeft = safeContainer.paddingLeft
        val baseTop = safeContainer.paddingTop
        val baseRight = safeContainer.paddingRight
        val baseBottom = safeContainer.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(safeContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(
                baseLeft + insets.left,
                baseTop + insets.top,
                baseRight + insets.right,
                baseBottom + insets.bottom
            )
            WindowInsetsCompat.CONSUMED
        }

        statusText = findViewById(R.id.tv_service_status)
        diagnosticText = findViewById(R.id.tv_diagnostic_status)
        scriptTitleText = findViewById(R.id.tv_script_title)
        openSettingsBtn = findViewById(R.id.btn_open_accessibility)
        batterySettingsBtn = findViewById(R.id.btn_battery_settings)
        runBtn = findViewById(R.id.btn_start_script)
        stopBtn = findViewById(R.id.btn_stop_script)

        scriptTitleText.text = getString(R.string.active_script_label, ActiveAutomationPreset.scriptTitle)

        openSettingsBtn.setOnClickListener {
            openAccessibilitySettingsScreen()
        }

        batterySettingsBtn.setOnClickListener {
            openBatterySettingsScreen()
        }

        runBtn.setOnClickListener {
            val service = AutomationAccessibilityService.instance
            if (service == null) {
                if (isEnabledInSystemSettings()) {
                    Toast.makeText(
                        this,
                        "Service activé dans Applications téléchargées, mais ColorOS bloque ou retarde la liaison. Désactivez/réactivez le service et autorisez l'activité en arrière-plan.",
                        Toast.LENGTH_LONG
                    ).show()
                } else {
                    Toast.makeText(
                        this,
                        "Activez d'abord DroidFlow Automation dans Paramètres > Accessibilité > Applications téléchargées.",
                        Toast.LENGTH_LONG
                    ).show()
                }
                openAccessibilitySettingsScreen()
                return@setOnClickListener
            }
            service.startScript(ActiveAutomationPreset.steps, ActiveAutomationPreset.repeatCount)
            Toast.makeText(this, "Automatisation démarrée (Volume Bas pour stopper).", Toast.LENGTH_SHORT).show()
        }

        stopBtn.setOnClickListener {
            AutomationAccessibilityService.instance?.stopAutomation()
            Toast.makeText(this, "Script arrêté.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openAccessibilitySettingsScreen() {
        startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
    }

    @SuppressLint("BatteryLife")
    private fun openBatterySettingsScreen() {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val ignoring = pm?.isIgnoringBatteryOptimizations(packageName) == true
        if (!ignoring) {
            try {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:" + packageName)
                }
                startActivity(intent)
                return
            } catch (_: Exception) {
            }
        }
        val detailsIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.parse("package:" + packageName)
        }
        startActivity(detailsIntent)
    }

    override fun onStart() {
        super.onStart()
        AutomationAccessibilityService.setConnectionListener {
            refreshServiceStatus()
        }
        AutomationAccessibilityService.setStateUpdateListener {
            uiHandler.post { notifyWebBridgeUpdate() }
        }
    }

    override fun onStop() {
        AutomationAccessibilityService.setConnectionListener(null)
        AutomationAccessibilityService.setStateUpdateListener(null)
        super.onStop()
    }

    override fun onResume() {
        super.onResume()
        accessibilityManager?.addAccessibilityStateChangeListener(accessibilityStateListener)
        try {
            contentResolver.registerContentObserver(
                Settings.Secure.getUriFor(Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES),
                false,
                settingsObserver
            )
        } catch (_: SecurityException) {
        }
        refreshServiceStatus()
        uiHandler.postDelayed({ refreshServiceStatus() }, 350L)
        uiHandler.postDelayed({ refreshServiceStatus() }, 1000L)
    }

    override fun onPause() {
        uiHandler.removeCallbacksAndMessages(null)
        accessibilityManager?.removeAccessibilityStateChangeListener(accessibilityStateListener)
        try {
            contentResolver.unregisterContentObserver(settingsObserver)
        } catch (_: Exception) {
        }
        super.onPause()
    }

    private fun notifyWebBridgeUpdate() {
        webView?.evaluateJavascript(
            "window.__onAndroidBridgeUpdate && window.__onAndroidBridgeUpdate();",
            null
        )
    }

    private fun refreshServiceStatus() {
        if (webView != null) {
            notifyWebBridgeUpdate()
            return
        }
        if (!::statusText.isInitialized) return

        val connected = AutomationAccessibilityService.instance != null
        val enabledInSettings = connected || isEnabledInSystemSettings()
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val batteryUnrestricted = pm?.isIgnoringBatteryOptimizations(packageName) == true

        when {
            connected -> {
                statusText.text = "Service d'accessibilité actif et connecté (Sans root)"
                statusText.setTextColor(Color.parseColor("#15803D"))
            }
            enabledInSettings -> {
                statusText.text = "Service activé dans Applications téléchargées — liaison système en cours…"
                statusText.setTextColor(Color.parseColor("#B45309"))
            }
            else -> {
                statusText.text = "Service d'accessibilité inactif — activation requise"
                statusText.setTextColor(Color.parseColor("#B91C1C"))
            }
        }

        diagnosticText.text =
            "Accessibilité : " + (if (enabledInSettings) "Activé" else "Inactif") +
                " · Service lié : " + (if (connected) "Oui" else "En attente") +
                " · Batterie libre : " + (if (batteryUnrestricted) "Oui" else "Restreinte")

        runBtn.isEnabled = enabledInSettings
    }

    private fun isEnabledInSystemSettings(): Boolean {
        val expectedComponent = ComponentName(this, AutomationAccessibilityService::class.java)

        val am = accessibilityManager
        if (am != null) {
            val enabledServices = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
            val matchedInManager = enabledServices.any { info ->
                val svcInfo = info.resolveInfo?.serviceInfo
                val byResolveInfo = if (svcInfo != null) {
                    val fullName = if (svcInfo.name.startsWith(".")) {
                        svcInfo.packageName + svcInfo.name
                    } else {
                        svcInfo.name
                    }
                    svcInfo.packageName == packageName && fullName == expectedComponent.className
                } else {
                    false
                }
                val parsedId = ComponentName.unflattenFromString(info.id)
                byResolveInfo || parsedId == expectedComponent
            }
            if (matchedInManager) return true
        }

        return try {
            val enabledValue = Settings.Secure.getString(
                contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            val splitter = TextUtils.SimpleStringSplitter(':')
            splitter.setString(enabledValue)
            while (splitter.hasNext()) {
                val entry = splitter.next()
                val parsed = ComponentName.unflattenFromString(entry)
                if (parsed == expectedComponent ||
                    (entry.contains(packageName) && entry.contains("AutomationAccessibilityService"))
                ) {
                    return true
                }
            }
            false
        } catch (_: Exception) {
            false
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun getStatusJson(): String {
            val connected = AutomationAccessibilityService.instance != null
            val enabled = connected || isEnabledInSystemSettings()
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            val batteryUnrestricted = pm?.isIgnoringBatteryOptimizations(packageName) == true
            return JSONObject().apply {
                put("inApk", true)
                put("accessibilityEnabled", enabled)
                put("serviceConnected", connected)
                put("batteryUnrestricted", batteryUnrestricted)
                put("isRunning", AutomationAccessibilityService.isRunning.get())
                put("captureMode", AutomationAccessibilityService.captureMode.get())
                put("floatingOverlay", AutomationAccessibilityService.floatingOverlayEnabled.get())
                put("deviceModel", Build.MODEL ?: "")
                put("androidRelease", Build.VERSION.RELEASE ?: "")
            }.toString()
        }

        @JavascriptInterface
        fun openAccessibilitySettings() {
            uiHandler.post { openAccessibilitySettingsScreen() }
        }

        @JavascriptInterface
        fun openBatterySettings() {
            uiHandler.post { openBatterySettingsScreen() }
        }

        @JavascriptInterface
        fun runScriptJson(scriptJson: String, snippetsJson: String, policyJson: String): Boolean {
            val service = AutomationAccessibilityService.instance
            if (service == null) {
                uiHandler.post {
                    Toast.makeText(
                        this@MainActivity,
                        if (isEnabledInSystemSettings()) {
                            "Service activé dans Applications téléchargées, en attente de liaison ColorOS."
                        } else {
                            "Activez d'abord DroidFlow Automation dans Accessibilité."
                        },
                        Toast.LENGTH_LONG
                    ).show()
                    openAccessibilitySettingsScreen()
                }
                return false
            }
            return service.startScriptFromJson(scriptJson, snippetsJson, policyJson)
        }

        @JavascriptInterface
        fun stopAutomation() {
            AutomationAccessibilityService.instance?.stopAutomation()
        }

        @JavascriptInterface
        fun getInstalledAppsJson(): String {
            val pm = packageManager
            val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            val resolves = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(intent, 0)
            }
            val seen = HashSet<String>()
            val list = ArrayList<Pair<String, String>>()
            for (ri in resolves) {
                val pkg = ri.activityInfo?.packageName ?: continue
                if (pkg == packageName || !seen.add(pkg)) continue
                val label = ri.loadLabel(pm)?.toString()?.trim().takeUnless { it.isNullOrEmpty() } ?: pkg
                list.add(label to pkg)
            }
            list.sortBy { it.first.lowercase() }
            val arr = JSONArray()
            for ((label, pkg) in list) {
                arr.put(JSONObject().apply {
                    put("appName", label)
                    put("packageName", pkg)
                })
            }
            return arr.toString()
        }

        @JavascriptInterface
        fun setCaptureMode(enabled: Boolean) {
            val service = AutomationAccessibilityService.instance
            if (service == null) {
                uiHandler.post { openAccessibilitySettingsScreen() }
                return
            }
            service.setCaptureModeEnabled(enabled)
        }

        @JavascriptInterface
        fun getCapturedNodesJson(): String {
            return AutomationAccessibilityService.getCapturedNodesJson()
        }

        @JavascriptInterface
        fun clearCapturedNodes() {
            AutomationAccessibilityService.clearCapturedNodes()
        }

        @JavascriptInterface
        fun setFloatingOverlay(enabled: Boolean) {
            AutomationAccessibilityService.instance?.setFloatingOverlayVisible(enabled)
        }

        @JavascriptInterface
        fun getExecutionLogsJson(): String {
            return AutomationAccessibilityService.getExecutionLogsJson()
        }

        @JavascriptInterface
        fun clearExecutionLogs() {
            AutomationAccessibilityService.clearExecutionLogs()
        }
    }
}
`;

  const activityMainXml = `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/main_safe_container"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#F8FAFC"
    android:clipToPadding="false"
    android:fillViewport="true"
    android:padding="24dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical">

        <TextView
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="@string/app_name"
            android:textColor="#0F172A"
            android:textSize="22sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_service_status"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="12dp"
            android:textColor="#334155"
            android:textSize="14sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_diagnostic_status"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="4dp"
            android:textColor="#64748B"
            android:textSize="12sp" />

        <TextView
            android:id="@+id/tv_script_title"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="8dp"
            android:textColor="#475569"
            android:textSize="13sp" />

        <TextView
            android:id="@+id/tv_activation_guide"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="16dp"
            android:background="#EEF2FF"
            android:padding="14dp"
            android:text="@string/accessibility_activation_guide"
            android:textColor="#1E293B"
            android:textSize="13sp" />

        <Button
            android:id="@+id/btn_open_accessibility"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="20dp"
            android:minHeight="48dp"
            android:text="@string/btn_enable_accessibility" />

        <Button
            android:id="@+id/btn_battery_settings"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="10dp"
            android:minHeight="48dp"
            android:text="@string/btn_battery_app_settings" />

        <Button
            android:id="@+id/btn_start_script"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="10dp"
            android:minHeight="48dp"
            android:text="@string/btn_run_script" />

        <Button
            android:id="@+id/btn_stop_script"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="10dp"
            android:minHeight="48dp"
            android:text="@string/btn_stop_script" />
    </LinearLayout>
</ScrollView>
`;

  const accessibilityConfigXml = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagReportViewIds|flagRetrieveInteractiveWindows${policy.enableEmergencyStopShortcut ? '|flagRequestFilterKeyEvents' : ''}"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"${policy.enableEmergencyStopShortcut ? '\n    android:canRequestFilterKeyEvents="true"' : ''}
    android:description="@string/accessibility_service_description"
    android:notificationTimeout="120"
    android:settingsActivity="com.droidflow.automation.MainActivity"
    android:summary="@string/accessibility_service_summary" />
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Aucune permission Root (su) requise. API AccessibilityService officielle uniquement. -->
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
${policy.allowedPackages.map((pkg) => `        <package android:name="${pkg}" />`).join('\n')}
    </queries>

    <application
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.Material3.DayNight.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".service.AutomationAccessibilityService"
            android:exported="true"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/accessibility_service_config" />
        </service>
    </application>
</manifest>
`;

  const icLauncherXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;

  const icLauncherRoundXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;

  const icLauncherBackgroundXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#0F172A"
        android:pathData="M0,0h108v108h-108z" />
    <path
        android:fillColor="#1E293B"
        android:fillAlpha="0.65"
        android:pathData="M54,54m-46,0a46,46 0,1 1,92 0a46,46 0,1 1,-92 0" />
</vector>
`;

  const icLauncherForegroundXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <!-- Antennae -->
    <path
        android:fillColor="#475569"
        android:pathData="M37,33 L39.5,24.5 L43,24.5 L44.5,32 Z" />
    <path
        android:fillColor="#1E293B"
        android:pathData="M41.2,24.5m-2,0a2,2 0,1 0,4 0a2,2 0,1 0,-4 0" />
    <path
        android:fillColor="#475569"
        android:pathData="M63.5,32 L65,24.5 L68.5,24.5 L71,33 Z" />
    <path
        android:fillColor="#1E293B"
        android:pathData="M66.8,24.5m-2,0a2,2 0,1 0,4 0a2,2 0,1 0,-4 0" />

    <!-- Side ear pods -->
    <path
        android:fillColor="#64748B"
        android:pathData="M24,47 C22.5,47 22,50 22,54 C22,58 22.5,61 24,61 L28,61 L28,47 Z" />
    <path
        android:fillColor="#64748B"
        android:pathData="M80,47 L84,47 C85.5,47 86,50 86,54 C86,58 85.5,61 84,61 L80,61 Z" />

    <!-- Metallic charcoal robot head bezel -->
    <path
        android:fillColor="#64748B"
        android:pathData="M40,30 L68,30 C75.2,30 81,35.8 81,43 L81,65 C81,72.2 75.2,78 68,78 L40,78 C32.8,78 27,72.2 27,65 L27,43 C27,35.8 32.8,30 40,30 Z" />
    <path
        android:fillColor="#334155"
        android:pathData="M41,32 L67,32 C73.6,32 79,37.4 79,44 L79,64 C79,70.6 73.6,76 67,76 L41,76 C34.4,76 29,70.6 29,64 L29,44 C29,37.4 34.4,32 41,32 Z" />

    <!-- Glossy black LED visor screen -->
    <path
        android:fillColor="#090D16"
        android:pathData="M42,36 L66,36 C71,36 75,40 75,45 L75,63 C75,68 71,72 66,72 L42,72 C37,72 33,68 33,63 L33,45 C33,40 37,36 42,36 Z" />

    <!-- Glowing yellow eyes -->
    <path
        android:fillColor="#FACC15"
        android:fillAlpha="0.28"
        android:pathData="M44.5,51.5m-6.5,0a6.5,6.5 0,1 0,13 0a6.5,6.5 0,1 0,-13 0" />
    <path
        android:fillColor="#FDE047"
        android:pathData="M44.5,51.5m-4.8,0a4.8,4.8 0,1 0,9.6 0a4.8,4.8 0,1 0,-9.6 0" />
    <path
        android:fillColor="#FACC15"
        android:fillAlpha="0.28"
        android:pathData="M63.5,51.5m-6.5,0a6.5,6.5 0,1 0,13 0a6.5,6.5 0,1 0,-13 0" />
    <path
        android:fillColor="#FDE047"
        android:pathData="M63.5,51.5m-4.8,0a4.8,4.8 0,1 0,9.6 0a4.8,4.8 0,1 0,-9.6 0" />

    <!-- Glowing yellow smile -->
    <path
        android:pathData="M48.5,60.5 Q54,66.2 59.5,60.5"
        android:strokeColor="#FDE047"
        android:strokeLineCap="round"
        android:strokeWidth="3.2" />
</vector>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">DroidFlow Automation</string>
    <string name="accessibility_service_summary">Automatisation sécurisée sans root</string>
    <string name="accessibility_service_description">Automatise de manière sécurisée et sans root l’ouverture des applications autorisées, les clics sur les boutons et le collage de textes prédéfinis.</string>
    <string name="accessibility_activation_guide">Sur ColorOS 16 / Android 13–16 : ouvrez Paramètres &gt; Accessibilité &gt; Applications téléchargées (ou Services installés) &gt; DroidFlow Automation et activez le service. Si le bouton est grisé ou si la liaison reste en attente, ouvrez Informations sur l’appli &gt; menu ⋮ &gt; Autoriser les paramètres restreints, puis autorisez la batterie sans restriction / activité en arrière-plan.</string>
    <string name="active_script_label">Scénario actif : %1$s</string>
    <string name="btn_enable_accessibility">1. Activer dans Paramètres Accessibilité</string>
    <string name="btn_battery_app_settings">Batterie &amp; Arrière-plan (ColorOS)</string>
    <string name="btn_run_script">2. Exécuter le scénario</string>
    <string name="btn_stop_script">Arrêt d’urgence</string>
</resources>
`;

  const appBuildGradleKts = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val ciVersionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
val ciVersionName = (project.findProperty("versionName") as String?) ?: "1.0.0"

android {
    namespace = "com.droidflow.automation"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.droidflow.automation"
        minSdk = 26
        targetSdk = 35
        versionCode = ciVersionCode
        versionName = ciVersionName
    }

    signingConfigs {
        create("release") {
            val keystoreFile = file("release-keystore.jks")
            if (keystoreFile.exists()) {
                storeFile = keystoreFile
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val keystoreFile = file("release-keystore.jks")
            if (keystoreFile.exists()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

base {
    archivesName.set("droidflow-automation-v$ciVersionName")
}

dependencies {
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.material:material:1.12.0")
}
`;

  const rootBuildGradleKts = `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`;

  const settingsGradleKts = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "DroidFlowAutomation"
include(":app")
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`;

  const cicdWorkflowYaml = generateCiCdWorkflowYaml({
    ...DEFAULT_CICD_CONFIG,
    androidProjectDir: '.',
  });

  const readmeMd = `# DroidFlow Automation — Projet Android Studio (Sans Root)

Ce dossier est un projet Android Studio complet prêt à compiler et installer sur un appareil Android 8.0+ (API 26+) **sans aucun droit Root**.

## Scénario embarqué
- **Nom** : ${script.name}
- **Répétitions** : ${script.repeatCount}
- **Packages autorisés** : ${policy.allowedPackages.join(', ')}

## Installation et utilisation
1. Ouvrez ce dossier dans **Android Studio** (File > Open).
2. Connectez votre téléphone en USB (ou générez l’APK via **Build > Build APK(s)**).
3. Installez et ouvrez **DroidFlow Automation** sur le téléphone.
4. Appuyez sur **1. Activer dans Paramètres Accessibilité** et autorisez le service.
5. Revenez dans l’application et appuyez sur **2. Exécuter le scénario** (appuyez sur **Volume Bas** à tout moment pour un arrêt d’urgence).

## CI/CD GitHub Actions inclus
Le fichier \`.github/workflows/ci-cd.yml\` compile automatiquement des APK versionnés (\`droidflow-automation-v1.0.<run_number>.apk\`) à chaque push ou tag \`v*\`.
`;

  const scriptJson = JSON.stringify(
    {
      schemaVersion: '1.0',
      rootRequired: false,
      securityPolicy: policy,
      script,
      snippets: snippets.filter((sn) =>
        enabledSteps.some((st) => st.snippetId === sn.id)
      ),
    },
    null,
    2
  );

  return {
    serviceKotlin,
    scriptRunnerKotlin,
    mainActivityKotlin,
    activityMainXml,
    accessibilityConfigXml,
    manifestXml,
    icLauncherXml,
    icLauncherRoundXml,
    icLauncherBackgroundXml,
    icLauncherForegroundXml,
    appBuildGradleKts,
    rootBuildGradleKts,
    settingsGradleKts,
    gradleProperties,
    stringsXml,
    cicdWorkflowYaml,
    readmeMd,
    scriptJson,
  };
}

export function buildAndroidProjectZip(
  script: AutomationScript,
  snippets: TextSnippet[],
  policy: SecurityPolicy
): Uint8Array {
  const files = generateAndroidProjectFiles(script, snippets, policy);
  const zipEntries: ZipInputFile[] = [
    { path: 'README.md', content: files.readmeMd },
    { path: '.github/workflows/ci-cd.yml', content: files.cicdWorkflowYaml },
    { path: 'settings.gradle.kts', content: files.settingsGradleKts },
    { path: 'gradle.properties', content: files.gradleProperties },
    { path: 'build.gradle.kts', content: files.rootBuildGradleKts },
    { path: 'app/build.gradle.kts', content: files.appBuildGradleKts },
    { path: 'app/src/main/AndroidManifest.xml', content: files.manifestXml },
    {
      path: 'app/src/main/java/com/droidflow/automation/MainActivity.kt',
      content: files.mainActivityKotlin,
    },
    {
      path: 'app/src/main/java/com/droidflow/automation/service/AutomationAccessibilityService.kt',
      content: files.serviceKotlin,
    },
    {
      path: 'app/src/main/java/com/droidflow/automation/service/ActiveAutomationPreset.kt',
      content: files.scriptRunnerKotlin,
    },
    {
      path: 'app/src/main/res/layout/activity_main.xml',
      content: files.activityMainXml,
    },
    {
      path: 'app/src/main/res/xml/accessibility_service_config.xml',
      content: files.accessibilityConfigXml,
    },
    {
      path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
      content: files.icLauncherXml,
    },
    {
      path: 'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
      content: files.icLauncherRoundXml,
    },
    {
      path: 'app/src/main/res/drawable/ic_launcher_background.xml',
      content: files.icLauncherBackgroundXml,
    },
    {
      path: 'app/src/main/res/drawable/ic_launcher_foreground.xml',
      content: files.icLauncherForegroundXml,
    },
    {
      path: 'app/src/main/res/values/strings.xml',
      content: files.stringsXml,
    },
    { path: 'droidflow-script.json', content: files.scriptJson },
  ];

  return buildZipArchive(zipEntries);
}
