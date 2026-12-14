# Dukaan Saathi — Android app

The Android app opens https://dukaansathi.cv inside the app (same code as the website, so every website
update reaches the app without a new release). It adds two things a website cannot do:

1. **UPI payments recorded automatically.** After the user turns on *Notification access* for Dukaan
   Saathi, payment notifications of Google Pay, PhonePe, Paytm, BHIM, CRED, Amazon Pay and MobiKwik are
   kept on the phone and added to the personal book when the app opens. Other apps' notifications are
   ignored and never stored. SMS are not read.
   - Native side: `UpiNotificationService.java` (listener) and `UpiNotifyPlugin.java` (`status`, `openSettings`, `drain`).
   - Page side: `src/lib/upiNotify.ts` (reads the text) and `src/components/self/UpiAutoCapture.tsx`.
2. **Saving files.** Excel / PDF / CSV made in the page open the Android share sheet (`SaveFilePlugin.java`).

## Build

Needs Node 24+, JDK 21 and the Android SDK (Android Studio installs it).

```bash
cd android-app
npm install
npx cap sync android
cd android && ./gradlew assembleDebug      # test APK: app/build/outputs/apk/debug/app-debug.apk
```

For the Play Store build an `.aab` signed with your upload key (Android Studio → Build → Generate Signed
App Bundle, or `./gradlew bundleRelease` with a signing config). Keep the keystore and its passwords
outside git.

## Play Store checklist

- App id `cv.dukaansathi.app`, name "Dukaan Saathi". Raise `versionCode` / `versionName` in
  `android/app/build.gradle` for every upload.
- Privacy policy URL: the website's privacy page.
- Data safety form: financial info (payment amount, payee name) is collected from UPI app notifications,
  used only for the user's own expense book, stored on the user's account, not shared or sold.
- The in-app card explains, before the user opens the setting, exactly what is read (UPI payment
  notifications only, not WhatsApp or SMS). Keep that text if you change the card.
- Test on a real phone: Google Pay / PhonePe payment → open the app → the payment appears with a note at the top.
