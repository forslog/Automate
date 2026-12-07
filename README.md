# DroidFlow Studio — Automation Android Sans Root

Studio visuel de création, simulation et export de scripts d'automatisation Android sans accès Root, basé sur l'API officielle `AccessibilityService`.

---

## 1. Architecture & Pile Technique

- **Frontend Web** : React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion.
- **Moteur de simulation & génération** (`src/engine/`) :
  - `types.ts` : Modèles de scripts, étapes (`LAUNCH_APP`, `WAIT_NODE`, `CLICK_NODE`, `COPY_NODE_TEXT`, `PASTE_TEXT`, `SCROLL_FORWARD`, `DELAY`, `GLOBAL_BACK`, `GLOBAL_HOME`), nœuds d'accessibilité et politique de sécurité.
  - `presets.ts` : Applications simulées, scénarios prédéfinis, snippets et politique de sécurité par défaut.
  - `executor.ts` : Exécution pas à pas dans le simulateur et validation de sécurité (liste blanche de packages, plafond d'étapes).
  - `kotlinGenerator.ts` : Génération d'un projet Android Studio complet en Kotlin (Gradle, `AndroidManifest.xml`, `MainActivity.kt`, `AutomationAccessibilityService.kt`, `ActiveAutomationPreset.kt`, ressources XML, icône adaptative) + archive `.zip`.
  - `keystoreGenerator.ts` : Génération de keystore PKCS#12 côté navigateur (via `node-forge`).
  - `cicdGenerator.ts` & `.github/workflows/ci-cd.yml` : Compilation automatisée d'APK signés/versionnés et déploiement web.
  - `zipBuilder.ts` : Constructeur d'archive ZIP sans dépendance native.
- **Composants UI** (`src/components/`) :
  - `ScriptEditorView.tsx`, `AndroidSimulator.tsx`, `SnippetsLibraryView.tsx`, `KotlinExportView.tsx`, `CiCdWorkflowView.tsx`, `KeystoreGeneratorCard.tsx`, `SecurityPolicyView.tsx`.
- **Script CLI** :
  - `scripts/generate-android-project.ts` : Génère le dossier `android/` utilisé par le pipeline GitHub Actions.

---

## 2. Commandes Utiles

```bash
# Installer les dépendances
npm install --legacy-peer-deps

# Lancer le serveur de développement (port 3000)
npm run dev

# Vérifier le typage TypeScript
npm run lint

# Exécuter les tests unitaires
npx tsx --test src/engine/executor.test.ts

# Compiler le site web pour la production
npm run build

# Générer les sources Android Kotlin dans ./android
npx tsx scripts/generate-android-project.ts
```

---

## 3. Appareil Cible & Correctifs Récents (Contexte pour reprise)

### Appareil de test réel
- **Modèle** : OPPO K12s 5G (`PLD110`)
- **Système** : ColorOS 16.0.5 (`PLD110_16.0.5.1300 (CN01C20P01)` — Android 16, ROM Chine)
- **Processeur / RAM** : Snapdragon 6 Gen 4 · 8 Go + 8 Go RAM

### Problème identifié et résolu
Sur ColorOS 16, même lorsque **DroidFlow Automation** apparaissait **Activé** dans *Paramètres → Accessibilité → Applications téléchargées*, l'écran principal Android (`MainActivity`) restait bloqué sur *« Service d'accessibilité inactif — activation requise »* avec le bouton **« 2. Exécuter le scénario »** désactivé.

### Modifications effectuées
1. **Migration environnement Node.js / npm** :
   - Suppression de `bun.lock`.
   - Configuration de `vite.config.ts` (`host: '0.0.0.0'`, `port: 3000`, `allowedHosts: true as const`).
   - Ajout de `.env.example` (`GEMINI_API_KEY`, `VITE_BASE_PATH`).
2. **Détection & liaison `AccessibilityService` (`src/engine/kotlinGenerator.ts`)** :
   - `MainActivity.kt` : détection combinée via `AutomationAccessibilityService.instance`, `AccessibilityManager.getEnabledAccessibilityServiceList` (normalisation des noms relatifs `.service.*`) et `Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES`, avec écouteurs en direct (`AccessibilityStateChangeListener`, `ContentObserver`, `setConnectionListener`) et re-vérifications différées au retour dans `onResume()`.
   - `AndroidManifest.xml` : passage du service à `android:exported="true"` (protégé par `BIND_ACCESSIBILITY_SERVICE`) et ajout de `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.
   - `AutomationAccessibilityService.kt` : remplacement de `Thread.sleep` bloquant dans `WaitForNode` par un polling asynchrone via `Handler.postDelayed` (évite les ANR/kill système) et sécurisation de `startActivity` dans `Step.LaunchApp`.
   - **Alignement ColorOS 16** : ajout d'une ligne de diagnostic en direct (`tv_diagnostic_status`), d'un bouton **« Batterie & Arrière-plan (ColorOS) »** (`btn_battery_settings`), et mise à jour des textes d'aide dans `strings.xml`, `KotlinExportView.tsx` et `SecurityPolicyView.tsx`.
3. **Studio Web embarqué 100 % autonome dans l'APK (`src/engine/androidBridge.ts`, `kotlinGenerator.ts`, `scripts/generate-android-project.ts`)** :
   - Le build Vite (`VITE_BASE_PATH=/assets/web/ npm run build`) est embarqué dans `android/app/src/main/assets/web/` et chargé hors-ligne par `MainActivity` via `WebViewAssetLoader` (`https://appassets.androidplatform.net/assets/web/index.html`) — sans permission `INTERNET`.
   - Pont natif `window.AndroidBridge` (`@JavascriptInterface`) permettant de tout faire directement depuis l'APK :
     - **Exécuter / Arrêter sur le téléphone réel** le scénario actif, les snippets et la politique de sécurité édités dans le studio.
     - **Lister les applications installées** sur le téléphone (`PackageManager`) pour `LAUNCH_APP` et la liste blanche.
     - **Capture UI réelle** : inspecter les boutons/champs de n'importe quelle application ouverte et les importer en 1 tap dans le script.
     - **Contrôle flottant** (`TYPE_ACCESSIBILITY_OVERLAY`) + **Journal d'exécution réel** en direct.
4. **Tests** (`src/engine/executor.test.ts`) :
   - 8/8 tests unitaires passent, incluant la validation des nouveaux éléments Kotlin/XML générés et du pont `WebViewAssetLoader` / `AndroidBridge`.

---

## 4. Points d'attention pour la suite (autre IA)

- **Recompilation APK requise** : le workflow `.github/workflows/ci-cd.yml` compile le studio web avec `VITE_BASE_PATH=/assets/web/` puis exécute `npx tsx scripts/generate-android-project.ts` pour embarquer `dist/` dans `android/app/src/main/assets/web/` avant `gradle assembleRelease`.
- **Particularités ColorOS 16 CN ROM (`CN01`)** :
  - Activer le service dans *Paramètres → Accessibilité → Applications téléchargées → DroidFlow Automation*.
  - Si bloqué (APK sideloadé) : *Informations sur l'appli → menu ⋮ → Autoriser les paramètres restreints*.
  - Pour éviter la mise en veille par *Vitalisation du processus* : utiliser le bouton **Batterie ColorOS** directement dans le studio de l'APK.
- **Pistes d'évolution possibles** :
  - Ajouter des gestes `dispatchGesture` (swipe/appui long) dans `AutomationAccessibilityService.kt` et dans le studio.
