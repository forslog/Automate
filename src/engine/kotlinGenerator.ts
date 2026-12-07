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
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Service d'accessibilité Android (SANS ROOT REQUIS).
 * Exécute des tâches inter-applications uniquement sur les packages autorisés,
 * avec arrêt d'urgence matériel (Touche Volume Bas) et plafond d'actions.
 */
class AutomationAccessibilityService : AccessibilityService() {

    companion object {
        private const val MAX_STEPS_PER_RUN = ${policy.maxStepsPerRun}
        private const val MIN_HUMAN_DELAY_MS = ${policy.minHumanDelayMs}L
        private const val ENFORCE_ALLOWLIST = ${policy.enforcePackageAllowlist}

        private val ALLOWED_PACKAGES = setOf(
            ${allowedListKotlin}
        )

        val isRunning = AtomicBoolean(false)
        @Volatile
        var instance: AutomationAccessibilityService? = null
            private set

        @Volatile
        private var connectionListener: ((Boolean) -> Unit)? = null

        fun setConnectionListener(listener: ((Boolean) -> Unit)?) {
            connectionListener = listener
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var executedStepsCount = 0

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        mainHandler.post { connectionListener?.invoke(true) }
    }

    override fun onUnbind(intent: Intent?): Boolean {
        stopAutomation()
        instance = null
        mainHandler.post { connectionListener?.invoke(false) }
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        stopAutomation()
        instance = null
        mainHandler.post { connectionListener?.invoke(false) }
        super.onDestroy()
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Écoute passive utilisée pour vérifier la fenêtre active.
    }

    override fun onInterrupt() {
        stopAutomation()
    }

    ${
      policy.enableEmergencyStopShortcut
        ? `override fun onKeyEvent(event: KeyEvent): Boolean {
        // Arrêt d'urgence immédiat par pression sur Volume Bas
        if (event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN && event.action == KeyEvent.ACTION_DOWN) {
            if (isRunning.get()) {
                stopAutomation()
                return true
            }
        }
        return super.onKeyEvent(event)
    }`
        : '// Raccourci matériel Volume Bas désactivé dans la configuration.'
    }

    fun startScript(steps: List<Step>, repeatCount: Int = 1) {
        if (isRunning.getAndSet(true)) return
        executedStepsCount = 0
        runNextStep(steps, stepIdx = 0, iteration = 1, maxIterations = repeatCount.coerceAtMost(${policy.maxLoopIterations}))
    }

    fun stopAutomation() {
        isRunning.set(false)
        mainHandler.removeCallbacksAndMessages(null)
    }

    private fun runNextStep(steps: List<Step>, stepIdx: Int, iteration: Int, maxIterations: Int) {
        if (!isRunning.get()) return
        if (executedStepsCount >= MAX_STEPS_PER_RUN) {
            stopAutomation()
            return
        }
        if (stepIdx >= steps.size) {
            if (iteration < maxIterations) {
                runNextStep(steps, 0, iteration + 1, maxIterations)
            } else {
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
                if (ENFORCE_ALLOWLIST && !ALLOWED_PACKAGES.contains(step.packageName)) {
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
                    } catch (_: Exception) {
                    }
                }
                950L
            }
            is Step.WaitForNode -> MIN_HUMAN_DELAY_MS
            is Step.ClickNode -> {
                findNode(step.by, step.query)?.let { target ->
                    performSafeClick(target)
                }
                MIN_HUMAN_DELAY_MS
            }
            is Step.CopyNodeText -> {
                findNode(step.by, step.query)?.text?.toString()?.let { captured ->
                    if (captured.isNotBlank()) copyToClipboard(captured)
                }
                MIN_HUMAN_DELAY_MS
            }
            is Step.PasteText -> {
                findNode(step.by, step.query)?.let { inputNode ->
                    val resolved = resolveVariables(step.template, iteration)
                    copyToClipboard(resolved)
                    pasteTextSafely(inputNode, resolved)
                }
                MIN_HUMAN_DELAY_MS
            }
            is Step.ScrollForward -> {
                rootInActiveWindow?.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
                MIN_HUMAN_DELAY_MS
            }
            is Step.Delay -> step.durationMs.coerceAtLeast(MIN_HUMAN_DELAY_MS)
            is Step.GlobalBack -> {
                performGlobalAction(GLOBAL_ACTION_BACK)
                MIN_HUMAN_DELAY_MS
            }
            is Step.GlobalHome -> {
                performGlobalAction(GLOBAL_ACTION_HOME)
                MIN_HUMAN_DELAY_MS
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
                MIN_HUMAN_DELAY_MS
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
        if (ENFORCE_ALLOWLIST && activePkg != null && !ALLOWED_PACKAGES.contains(activePkg)) {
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
import android.database.ContentObserver
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.text.TextUtils
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.widget.Button
import android.widget.TextView
import android.widget.Toast
import androidx.activity.enableEdgeToEdge
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.droidflow.automation.service.ActiveAutomationPreset
import com.droidflow.automation.service.AutomationAccessibilityService

class MainActivity : AppCompatActivity() {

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

    @SuppressLint("BatteryLife")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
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

        accessibilityManager = getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
        scriptTitleText.text = getString(R.string.active_script_label, ActiveAutomationPreset.scriptTitle)

        openSettingsBtn.setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }

        batterySettingsBtn.setOnClickListener {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            val ignoring = pm?.isIgnoringBatteryOptimizations(packageName) == true
            if (!ignoring) {
                try {
                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                        data = Uri.parse("package:" + packageName)
                    }
                    startActivity(intent)
                    return@setOnClickListener
                } catch (_: Exception) {
                }
            }
            val detailsIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:" + packageName)
            }
            startActivity(detailsIntent)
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
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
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

    override fun onStart() {
        super.onStart()
        AutomationAccessibilityService.setConnectionListener {
            refreshServiceStatus()
        }
    }

    override fun onStop() {
        AutomationAccessibilityService.setConnectionListener(null)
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
        // ColorOS 16 / Android 16 peut lier le service quelques instants après onResume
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

    private fun refreshServiceStatus() {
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
    android:summary="@string/accessibility_service_summary"${policy.enforcePackageAllowlist && policy.allowedPackages.length > 0 ? `\n    android:packageNames="${policy.allowedPackages.join(',')}"` : ''} />
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Aucune permission Root (su) requise. API AccessibilityService officielle uniquement. -->
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <queries>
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
