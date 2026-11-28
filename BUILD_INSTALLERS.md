# Сборка установочных файлов Sota AI 7.0 (APK, IPA, EXE)

В проекте уже подготовлена вся веб-сборка (`npm run build` -> `dist/`), конфигурация Capacitor (`capacitor.config.ts`) для мобильных платформ и оболочка Electron (`electron/main.cjs`, `electron/preload.cjs`, `electron-builder.json`) для Windows.

Поскольку компиляция нативных бинарников требует SDK целевых ОС (Android SDK / Gradle, macOS + Xcode, Windows / Electron Builder), финальные установочные файлы собираются на соответствующей машине по шагам ниже.

---

## 1. Android — `.apk` / `.aab`

Требования: Node.js 20+, JDK 17+, Android Studio / Android SDK.

```bash
# 1. Собрать веб-бандл (dist/)
npm run build

# 2. Установить Capacitor и добавить платформу Android (один раз)
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android

# 3. Разрешить микрофон в android/app/src/main/AndroidManifest.xml:
# <uses-permission android:name="android.permission.RECORD_AUDIO" />
# <uses-permission android:name="android.permission.INTERNET" />

# 4. Синхронизировать dist/ с Android-проектом
npx cap sync android

# 5. Создать ключ подписи (один раз)
keytool -genkey -v -keystore sota-ai-release.keystore -alias sota_key -keyalg RSA -keysize 2048 -validity 10000

# 6. Собрать подписанный Release APK:
# Настройте signingConfigs в android/app/build.gradle, затем:
cd android && ./gradlew assembleRelease
# Итоговый файл: android/app/build/outputs/apk/release/app-release.apk
```

---

## 2. iPhone / iOS — `.ipa`

Требования: компьютер Mac с macOS, Xcode 15+, учётная запись Apple Developer.

```bash
# 1. Собрать веб-бандл (dist/)
npm run build

# 2. Установить платформу iOS и синхронизировать
npm install @capacitor/core @capacitor/cli @capacitor/ios
npx cap add ios
npx cap sync ios

# 3. Открыть проект в Xcode
npx cap open ios
```

В Xcode:
1. В разделе **Signing & Capabilities** выберите свою **Team** и Bundle Identifier `ai.sota.assistant7`.
2. В `Info.plist` добавьте ключ **`NSMicrophoneUsageDescription`** (доступ к микрофону для голосового общения) и **`NSSpeechRecognitionUsageDescription`**.
3. Выберите **Product → Archive** → **Distribute App** → сохраните подписанный **`.ipa`** (Ad Hoc / Development / App Store).

---

## 3. Windows — `.exe` (установщик и portable)

Требования: Windows 10/11 (или macOS/Linux с Wine) и Node.js 20+.

```bash
# 1. Собрать веб-бандл (dist/)
npm run build

# 2. Установить Electron и electron-builder (один раз)
npm install -D electron electron-builder

# 3. Собрать установщик Windows (.exe)
npx electron-builder --win --config electron-builder.json
# Итог в папке release/: Sota-AI-7.0-Setup-0.0.0.exe
```

Для цифровой подписи Windows Authenticode задайте переменные окружения:
`CSC_LINK=path\to\certificate.pfx` и `CSC_KEY_PASSWORD=ваш_пароль` перед запуском `electron-builder`.
