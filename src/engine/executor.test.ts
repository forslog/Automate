import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialDeviceState,
  executeAutomationStep,
  resolveSnippetText,
  validateScriptSecurity,
} from './executor';
import {
  DEFAULT_SECURITY_POLICY,
  INITIAL_SNIPPETS,
  PRESET_SCRIPTS,
} from './presets';
import {
  buildAndroidProjectZip,
  generateAndroidProjectFiles,
} from './kotlinGenerator';
import {
  DEFAULT_CICD_CONFIG,
  generateCiCdWorkflowYaml,
} from './cicdGenerator';
import {
  buildKeytoolCliCommand,
  DEFAULT_KEYSTORE_PARAMS,
  generateAndroidKeystore,
  generateStrongKeystorePassword,
  validateKeystoreParams,
} from './keystoreGenerator';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('security validator blocks non-allowlisted packages and enforces step limit', () => {
  const unsafeScript = {
    ...PRESET_SCRIPTS[0],
    steps: [
      {
        id: 'x1',
        type: 'LAUNCH_APP' as const,
        label: 'App non autorisée',
        enabled: true,
        packageName: 'com.unknown.bankapp',
      },
    ],
  };

  const result = validateScriptSecurity(unsafeScript, DEFAULT_SECURITY_POLICY);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((i) => i.includes('com.unknown.bankapp')));

  const tooManyRepeats = {
    ...PRESET_SCRIPTS[0],
    repeatCount: 20,
  };
  const limitResult = validateScriptSecurity(
    tooManyRepeats,
    DEFAULT_SECURITY_POLICY
  );
  assert.equal(limitResult.valid, false);
  assert.ok(limitResult.issues.length >= 1);
});

test('cross-app workflow copies note text from Notes Rapides and publishes it in PubliPost Social', () => {
  const script = PRESET_SCRIPTS[0];
  assert.equal(script.id, 'script_cross_app_publish');

  let state = createInitialDeviceState();
  const fixedDate = new Date('2026-12-07T10:30:00Z');

  for (let i = 0; i < script.steps.length; i++) {
    const outcome = executeAutomationStep({
      step: script.steps[i],
      stepIndex: i,
      state,
      snippets: INITIAL_SNIPPETS,
      policy: DEFAULT_SECURITY_POLICY,
      timestampMs: 1000 + i * 200,
      now: fixedDate,
    });
    assert.equal(outcome.ok, true, `Step ${i} failed: ${outcome.log.message}`);
    state = outcome.nextState;
  }

  assert.equal(state.currentPackage, 'com.droidflow.social');
  assert.equal(state.currentScreenId, 'feed');
  assert.equal(state.socialPosts.length, 1);
  assert.ok(
    state.socialPosts[0].caption.includes('synchronisation hors-ligne')
  );
  assert.ok(state.socialPosts[0].caption.includes('07/12/2026'));
});

test('web browser form automation fills and submits portal ticket', () => {
  const webScript = PRESET_SCRIPTS.find(
    (s) => s.id === 'script_web_form_portal'
  )!;
  let state = createInitialDeviceState();
  const fixedDate = new Date('2026-12-07T10:30:00Z');

  for (let i = 0; i < webScript.steps.length; i++) {
    const outcome = executeAutomationStep({
      step: webScript.steps[i],
      stepIndex: i,
      state,
      snippets: INITIAL_SNIPPETS,
      policy: DEFAULT_SECURITY_POLICY,
      timestampMs: 1000 + i * 200,
      now: fixedDate,
    });
    assert.equal(outcome.ok, true, `Step ${i} failed: ${outcome.log.message}`);
    state = outcome.nextState;
  }

  assert.equal(state.currentPackage, 'com.droidflow.browser');
  assert.equal(state.browserSubmissions.length, 1);
  assert.ok(state.browserSubmissions[0].body.includes('Demande #1'));
});

test('runtime step execution blocks non-allowlisted package launch cleanly', () => {
  const state = createInitialDeviceState();
  const outcome = executeAutomationStep({
    step: {
      id: 'bad_launch',
      type: 'LAUNCH_APP',
      label: 'Ouvrir app externe',
      enabled: true,
      packageName: 'com.unauthorized.app',
    },
    stepIndex: 0,
    state,
    snippets: INITIAL_SNIPPETS,
    policy: DEFAULT_SECURITY_POLICY,
    timestampMs: 500,
  });

  assert.equal(outcome.ok, false);
  assert.equal(outcome.blockedBySecurity, true);
  assert.equal(outcome.log.level, 'security');
});

test('snippet variable resolver substitutes date, time, counter, and clipboard', () => {
  const state = {
    ...createInitialDeviceState(),
    iteration: 3,
    clipboardText: 'REF-99',
  };
  const resolved = resolveSnippetText(
    'Lot {{compteur}} le {{date}} / {{presse_papier}}',
    state,
    new Date(2026, 11, 7, 9, 5)
  );
  assert.equal(resolved, 'Lot 3 le 07/12/2026 / REF-99');
});

test('Android Studio project generator emits complete Gradle project and valid ZIP archive', () => {
  const files = generateAndroidProjectFiles(
    PRESET_SCRIPTS[0],
    INITIAL_SNIPPETS,
    DEFAULT_SECURITY_POLICY
  );

  assert.ok(
    files.serviceKotlin.includes(
      'class AutomationAccessibilityService : AccessibilityService()'
    )
  );
  assert.ok(files.serviceKotlin.includes('Step.CopyNodeText'));
  assert.ok(files.serviceKotlin.includes('setConnectionListener'));
  assert.ok(files.serviceKotlin.includes('startScriptFromJson'));
  assert.ok(files.mainActivityKotlin.includes('ACTION_ACCESSIBILITY_SETTINGS'));
  assert.ok(files.mainActivityKotlin.includes('ENABLED_ACCESSIBILITY_SERVICES'));
  assert.ok(files.mainActivityKotlin.includes('ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'));
  assert.ok(files.mainActivityKotlin.includes('WebViewAssetLoader'));
  assert.ok(files.mainActivityKotlin.includes('AndroidBridge'));
  assert.ok(files.mainActivityKotlin.includes('enableEdgeToEdge()'));
  assert.ok(files.mainActivityKotlin.includes('WindowInsetsCompat.Type.displayCutout()'));
  assert.ok(files.activityMainXml.includes('main_safe_container'));
  assert.ok(files.activityMainXml.includes('tv_diagnostic_status'));
  assert.ok(files.activityMainXml.includes('btn_battery_settings'));
  assert.ok(files.accessibilityConfigXml.includes('android:summary="@string/accessibility_service_summary"'));
  assert.ok(files.stringsXml.includes('accessibility_activation_guide'));
  assert.ok(files.appBuildGradleKts.includes('minSdk = 26'));
  assert.ok(files.appBuildGradleKts.includes('androidx.activity:activity-ktx'));
  assert.ok(files.appBuildGradleKts.includes('androidx.webkit:webkit'));
  assert.ok(files.appBuildGradleKts.includes('project.findProperty("versionName")'));
  assert.ok(files.gradleProperties.includes('android.useAndroidX=true'));
  assert.ok(files.manifestXml.includes('BIND_ACCESSIBILITY_SERVICE'));
  assert.ok(files.manifestXml.includes('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'));
  assert.ok(files.manifestXml.includes('android:exported="true"'));
  assert.ok(files.manifestXml.includes('android:icon="@mipmap/ic_launcher"'));
  assert.ok(files.icLauncherXml.includes('<adaptive-icon'));
  assert.ok(files.icLauncherForegroundXml.includes('#FDE047'));
  assert.ok(files.scriptJson.includes('"rootRequired": false'));

  const zipBytes = buildAndroidProjectZip(
    PRESET_SCRIPTS[0],
    INITIAL_SNIPPETS,
    DEFAULT_SECURITY_POLICY
  );
  assert.equal(zipBytes[0], 0x50); // 'P'
  assert.equal(zipBytes[1], 0x4b); // 'K'
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
  const decoder = new TextDecoder();
  const textPayload = decoder.decode(zipBytes);
  assert.ok(textPayload.includes('MainActivity.kt'));
  assert.ok(textPayload.includes('gradle.properties'));
  assert.ok(textPayload.includes('mipmap-anydpi-v26/ic_launcher.xml'));
  assert.ok(textPayload.includes('drawable/ic_launcher_foreground.xml'));
  assert.ok(textPayload.includes('app/build.gradle.kts'));
  assert.ok(textPayload.includes('.github/workflows/ci-cd.yml'));
});

test('CI/CD workflow generator builds signed versioned APKs and publishes website', () => {
  const pagesYaml = generateCiCdWorkflowYaml(DEFAULT_CICD_CONFIG);
  assert.ok(pagesYaml.includes('actions/upload-pages-artifact@v4'));
  assert.ok(pagesYaml.includes('needs: prepare-pages'));
  assert.ok(pagesYaml.includes('actions/deploy-pages@v4'));
  assert.ok(pagesYaml.includes('gradle -p android assembleRelease'));
  assert.ok(pagesYaml.includes('apksigner'));
  assert.ok(pagesYaml.includes('keytool -genkeypair'));
  assert.ok(pagesYaml.includes('droidflow-automation-v'));
  assert.ok(pagesYaml.includes('sha256sum *.apk'));
  assert.equal(pagesYaml.includes('cache: "npm"'), false);
  assert.ok(pagesYaml.includes('npm install --legacy-peer-deps'));
  assert.ok(
    pagesYaml.includes(
      'packages: platform-tools platforms;android-35 build-tools;35.0.0'
    )
  );
  assert.ok(pagesYaml.includes('softprops/action-gh-release@v2'));
  assert.ok(pagesYaml.includes('target_commitish: ${{ github.sha }}'));
  assert.equal(
    pagesYaml.includes("if: startsWith(github.ref, 'refs/tags/v')"),
    false
  );
  assert.equal(pagesYaml.includes('packages: tools'), false);

  const debugCloudflareYaml = generateCiCdWorkflowYaml({
    ...DEFAULT_CICD_CONFIG,
    buildSignedRelease: false,
    webDeployTarget: 'cloudflare-pages',
    versionPrefix: '2.3',
  });
  assert.ok(debugCloudflareYaml.includes('assembleDebug'));
  assert.ok(debugCloudflareYaml.includes('cloudflare/wrangler-action@v3'));
  assert.ok(debugCloudflareYaml.includes('VNAME="2.3.${{ github.run_number }}"'));
});

test('Android keystore generator creates valid PKCS#12 keystore readable by OpenSSL and base64 CI secrets', () => {
  const pw = generateStrongKeystorePassword(20);
  assert.equal(pw.length, 20);

  const badValidation = validateKeystoreParams({
    ...DEFAULT_KEYSTORE_PARAMS,
    password: '123',
  });
  assert.ok(badValidation?.includes('6 caractères'));

  const result = generateAndroidKeystore({
    ...DEFAULT_KEYSTORE_PARAMS,
    password: pw,
  });

  assert.equal(result.filename, 'release-keystore.jks');
  assert.equal(result.alias, 'droidflow-release');
  assert.ok(result.keystoreBytes.byteLength > 1000);
  assert.match(result.sha256Fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.match(result.sha1Fingerprint, /^([0-9A-F]{2}:){19}[0-9A-F]{2}$/);

  const decoded = Buffer.from(result.keystoreBase64, 'base64');
  assert.deepEqual(Buffer.from(result.keystoreBytes), decoded);

  const cli = buildKeytoolCliCommand({
    ...DEFAULT_KEYSTORE_PARAMS,
    password: pw,
  });
  assert.ok(cli.includes('keytool -genkeypair'));
  assert.ok(cli.includes('-storetype PKCS12'));

  const tempDir = mkdtempSync(join(tmpdir(), 'droidflow-ks-'));
  try {
    const ksFile = join(tempDir, 'release-keystore.jks');
    writeFileSync(ksFile, decoded);
    const info = execFileSync(
      'openssl',
      ['pkcs12', '-in', ksFile, '-noout', '-info', '-passin', `pass:${pw}`],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    );
    // OpenSSL writes -info summary to stderr or stdout depending on version; command exit 0 guarantees valid PKCS#12 + MAC + password
    assert.equal(typeof info, 'string');
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
});
