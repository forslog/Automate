export type WebDeployTarget =
  | 'github-pages'
  | 'cloudflare-pages'
  | 'artifact-only';

export interface CiCdConfig {
  branchName: string;
  versionPrefix: string;
  androidProjectDir: string;
  buildSignedRelease: boolean;
  webDeployTarget: WebDeployTarget;
  createGitHubRelease: boolean;
}

export const DEFAULT_CICD_CONFIG: CiCdConfig = {
  branchName: 'main',
  versionPrefix: '1.0',
  androidProjectDir: 'android',
  buildSignedRelease: false,
  webDeployTarget: 'github-pages',
  createGitHubRelease: true,
};

export function generateCiCdWorkflowYaml(config: CiCdConfig): string {
  const branch = config.branchName.trim() || 'main';
  const prefix = config.versionPrefix.trim() || '1.0';
  const projectDir = config.androidProjectDir.trim() || 'android';
  const isRootAndroid = projectDir === '.';
  const gradlePrefix = isRootAndroid ? '' : ` -p ${projectDir}`;
  const apkOutputDir = isRootAndroid
    ? 'app/build/outputs/apk'
    : `${projectDir}/app/build/outputs/apk`;

  const signingStep = config.buildSignedRelease
    ? `
      - name: Décoder le Keystore de signature Android
        if: \${{ secrets.ANDROID_KEYSTORE_BASE64 != '' }}
        run: |
          echo "\${{ secrets.ANDROID_KEYSTORE_BASE64 }}" | base64 -d > ${isRootAndroid ? 'app' : `${projectDir}/app`}/release-keystore.jks

      - name: Compiler l’APK Release versionné
        env:
          ANDROID_KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          ANDROID_KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          ANDROID_KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          gradle${gradlePrefix} assembleRelease \\
            -PversionCode=\${{ steps.version.outputs.version_code }} \\
            -PversionName=\${{ steps.version.outputs.version_name }}
          mkdir -p artifacts/apk
          APK_PATH=$(find ${apkOutputDir}/release -name "*.apk" | head -n 1)
          cp "$APK_PATH" "artifacts/apk/droidflow-automation-v\${{ steps.version.outputs.version_name }}.apk"`
    : `
      - name: Compiler l’APK versionné
        run: |
          gradle${gradlePrefix} assembleDebug \\
            -PversionCode=\${{ steps.version.outputs.version_code }} \\
            -PversionName=\${{ steps.version.outputs.version_name }}
          mkdir -p artifacts/apk
          APK_PATH=$(find ${apkOutputDir}/debug -name "*.apk" | head -n 1)
          cp "$APK_PATH" "artifacts/apk/droidflow-automation-v\${{ steps.version.outputs.version_name }}.apk"`;

  const webJobSection = isRootAndroid
    ? ''
    : `  test-and-build-website:
    name: Tests & Build Website
    runs-on: ubuntu-latest
    steps:
      - name: Récupérer le dépôt
        uses: actions/checkout@v4

      - name: Configurer Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Installer les dépendances
        run: |
          if [ -f package-lock.json ]; then
            npm ci --legacy-peer-deps
          else
            npm install --legacy-peer-deps
          fi

      - name: Exécuter les tests unitaires
        run: npx tsx --test src/engine/executor.test.ts

      - name: Vérifier le typage TypeScript
        run: npm run lint

      - name: Construire le site web
        env:
          VITE_BASE_PATH: /\${{ github.event.repository.name }}/
        run: npm run build

      - name: Archiver le build web
        uses: actions/upload-artifact@v4
        with:
          name: website-dist
          path: dist
          retention-days: 14
`;

  const generateAndroidStep = isRootAndroid
    ? ''
    : `
      - name: Configurer Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Générer les sources Android Kotlin
        run: |
          if [ -f package-lock.json ]; then
            npm ci --legacy-peer-deps
          else
            npm install --legacy-peer-deps
          fi
          npx tsx scripts/generate-android-project.ts
`;

  const releaseStep = config.createGitHubRelease
    ? `
      - name: Publier la Release GitHub avec l’APK versionné
        uses: softprops/action-gh-release@v2
        with:
          tag_name: v\${{ steps.version.outputs.version_name }}
          target_commitish: \${{ github.sha }}
          name: DroidFlow Automation v\${{ steps.version.outputs.version_name }}
          files: |
            artifacts/apk/droidflow-automation-v\${{ steps.version.outputs.version_name }}.apk
            artifacts/apk/checksums.sha256
          generate_release_notes: true`
    : '';

  let deployJob = '';
  if (!isRootAndroid && config.webDeployTarget === 'github-pages') {
    deployJob = `
  prepare-pages:
    name: Préparer l’artefact GitHub Pages
    needs: [test-and-build-website, build-versioned-apk]
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write
    steps:
      - name: Télécharger le build web
        uses: actions/download-artifact@v4
        with:
          name: website-dist
          path: dist

      - name: Joindre l’APK versionné au site web
        uses: actions/download-artifact@v4
        with:
          name: droidflow-apk
          path: dist/releases

      - name: Configurer GitHub Pages
        uses: actions/configure-pages@v5

      - name: Uploader l’artefact Pages
        uses: actions/upload-pages-artifact@v4
        with:
          name: github-pages
          path: dist

  publish-website:
    name: Publier le site web & APK
    needs: prepare-pages
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - name: Déployer sur GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
`;
  } else if (!isRootAndroid && config.webDeployTarget === 'cloudflare-pages') {
    deployJob = `
  publish-website:
    name: Publier sur Cloudflare Pages
    needs: [test-and-build-website, build-versioned-apk]
    runs-on: ubuntu-latest
    steps:
      - name: Télécharger le build web
        uses: actions/download-artifact@v4
        with:
          name: website-dist
          path: dist

      - name: Joindre l’APK versionné
        uses: actions/download-artifact@v4
        with:
          name: droidflow-apk
          path: dist/releases

      - name: Déployer sur Cloudflare Pages
        uses: cloudflare/wrangler-action@v3
        with:
          apiToken: \${{ secrets.CLOUDFLARE_API_TOKEN }}
          accountId: \${{ secrets.CLOUDFLARE_ACCOUNT_ID }}
          command: pages deploy dist --project-name=droidflow-studio
`;
  }

  return `name: CI/CD — APK Versionné & Publication Web

on:
  push:
    branches:
      - "${branch}"
    tags:
      - "v*"
  workflow_dispatch:

permissions:
  contents: write

jobs:
${webJobSection}
  build-versioned-apk:
    name: Build APK Android Versionné
    ${isRootAndroid ? '' : 'needs: test-and-build-website\n    '}runs-on: ubuntu-latest
    steps:
      - name: Récupérer le dépôt
        uses: actions/checkout@v4

      - name: Calculer la version sémantique
        id: version
        run: |
          if [[ "\${{ github.ref }}" == refs/tags/v* ]]; then
            VNAME="\${GITHUB_REF#refs/tags/v}"
          else
            VNAME="${prefix}.\${{ github.run_number }}"
          fi
          echo "version_name=$VNAME" >> "$GITHUB_OUTPUT"
          echo "version_code=\${{ github.run_number }}" >> "$GITHUB_OUTPUT"
${generateAndroidStep}
      - name: Configurer Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Configurer Android SDK
        uses: android-actions/setup-android@v3
        with:
          packages: platform-tools platforms;android-35 build-tools;35.0.0

      - name: Configurer Gradle 8.9
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.9"
${signingStep}

      - name: Générer l’empreinte SHA-256
        run: |
          cd artifacts/apk
          sha256sum *.apk > checksums.sha256

      - name: Uploader l’APK versionné
        uses: actions/upload-artifact@v4
        with:
          name: droidflow-apk
          path: artifacts/apk/
          retention-days: 30
${releaseStep}
${deployJob}`;
}
