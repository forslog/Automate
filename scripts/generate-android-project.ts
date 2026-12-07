import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_SECURITY_POLICY,
  INITIAL_SNIPPETS,
  PRESET_SCRIPTS,
} from '../src/engine/presets';
import { generateAndroidProjectFiles } from '../src/engine/kotlinGenerator';

const outDir = path.resolve(process.cwd(), 'android');
const files = generateAndroidProjectFiles(
  PRESET_SCRIPTS[0],
  INITIAL_SNIPPETS,
  DEFAULT_SECURITY_POLICY
);

const fileMap: Record<string, string> = {
  'README.md': files.readmeMd,
  'settings.gradle.kts': files.settingsGradleKts,
  'gradle.properties': files.gradleProperties,
  'build.gradle.kts': files.rootBuildGradleKts,
  'app/build.gradle.kts': files.appBuildGradleKts,
  'app/src/main/AndroidManifest.xml': files.manifestXml,
  'app/src/main/java/com/droidflow/automation/MainActivity.kt':
    files.mainActivityKotlin,
  'app/src/main/java/com/droidflow/automation/service/AutomationAccessibilityService.kt':
    files.serviceKotlin,
  'app/src/main/java/com/droidflow/automation/service/ActiveAutomationPreset.kt':
    files.scriptRunnerKotlin,
  'app/src/main/res/layout/activity_main.xml': files.activityMainXml,
  'app/src/main/res/xml/accessibility_service_config.xml':
    files.accessibilityConfigXml,
  'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml': files.icLauncherXml,
  'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml':
    files.icLauncherRoundXml,
  'app/src/main/res/drawable/ic_launcher_background.xml':
    files.icLauncherBackgroundXml,
  'app/src/main/res/drawable/ic_launcher_foreground.xml':
    files.icLauncherForegroundXml,
  'app/src/main/res/values/strings.xml': files.stringsXml,
  'droidflow-script.json': files.scriptJson,
};

for (const [relPath, content] of Object.entries(fileMap)) {
  const fullPath = path.join(outDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

const distDir = path.resolve(process.cwd(), 'dist');
const assetsWebDir = path.join(outDir, 'app/src/main/assets/web');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  fs.rmSync(assetsWebDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(assetsWebDir), { recursive: true });
  fs.cpSync(distDir, assetsWebDir, { recursive: true, force: true });
  console.log(`Embedded Web Studio assets in ${assetsWebDir}`);
}

console.log(`Generated Android Gradle project in ${outDir}`);

