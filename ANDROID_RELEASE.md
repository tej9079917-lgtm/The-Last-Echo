# Android APK Release Guide — The Last Echo

This repository includes a ready-to-run **Capacitor Android** configuration (`capacitor.config.json`) and a **GitHub Actions** release workflow (`.github/workflows/android-apk-release.yml`) that builds an installable Android `.apk` and publishes it automatically under **GitHub Releases**.

## Publish an APK to GitHub Releases

1. **Sync / push these files to your GitHub repository** (`https://github.com/tej9079917-lgtm/The-Last-Echo`), either using the AI Studio GitHub export/sync button or via Git locally:
   ```bash
   git add capacitor.config.json .github/workflows/android-apk-release.yml ANDROID_RELEASE.md package.json src/
   git commit -m "Add Cinematic Photo Mode and Android APK release workflow"
   git push origin main
   ```
2. **Trigger the APK Release** in either of two ways:
   - **Tag push**:
     ```bash
     git tag v1.0.0
     git push origin v1.0.0
     ```
   - **Manual trigger**: Open **Actions → Build & Release Android APK → Run workflow** on GitHub and enter a tag such as `v1.0.0`.
3. Download `TheLastEcho-v1.0.0.apk` directly from your repository's **Releases** page.

## Optional Release Signing Secrets

By default, the workflow builds an immediately installable APK without extra setup. To sign production Play Store / release APKs automatically, add these GitHub repository secrets under **Settings → Secrets and variables → Actions**:
- `ANDROID_KEYSTORE_BASE64` — Base64-encoded `.jks` keystore file
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`
