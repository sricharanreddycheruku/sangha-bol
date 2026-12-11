# Sangha Bol Android app

A Trusted Web Activity that opens https://sangha-bol.onrender.com full screen (androidbrowserhelper, no app code).
Package `app.sanghabol.twa`, minSdk 21, targetSdk 34.

## Build

Needs JDK 17 or newer and the Android SDK (platform 34, build-tools 34.0.0). Point `ANDROID_HOME` at it, then:

```
cd android
ANDROID_HOME=/path/to/android-sdk SANGHA_KEYSTORE=/path/to/sangha-bol.jks SANGHA_STOREPASS=<password> ./gradlew assembleRelease
```

The signed APK lands in `app/build/outputs/apk/release/app-release.apk`. The keystore (alias `sanghabol`) is not in this repo.

## Full-screen link

The address bar disappears only when Android can verify the site belongs to the app. `public/.well-known/assetlinks.json` holds the SHA-256 of the release key; if you sign with a different keystore, replace that fingerprint (`keytool -list -v -keystore <file>`) and redeploy.
