# Scott.F.N Android wrapper

This small Android app uses the supplied Scott.F.N emblem as its launcher icon and opens the hosted Scott.F.N site in Android WebView. It needs internet for the first load, app updates, new sign-ins, live member sync, phone verification, and calls. After its first successful load, the cached app shell and local sections can reopen offline. Browser storage belongs to this app installation and stays separate from Chrome and other phones.

Camera, microphone, location, and file access are requested only after the corresponding site feature is used. Android permission prompts must be accepted as well as the website prompt. WhatsApp opens outside the app. Firebase member chat and calls require the Firebase project setup described in the main README.

The Phone security section is included in this same app. It opens Google's Remote Lock and Find Hub pages so you can lock, locate, mark as lost, or erase a lost Android phone. Enable Remote Lock ahead of time in Settings → Google → All services → Theft protection. Google handles sign-in and device actions; this app does not store your Google password.

The password screen is a local browser lock, not an online account. Private messages, cycle notes, and financial signatures are encrypted locally after password unlock. Other app data and uploaded files remain in the app browser storage without at-rest encryption. The universal reset code `@254` permanently erases this installation’s app data; it cannot restore encrypted records.

The checked-in build helper builds a debug-signed APK for local development only. It is not suitable for sending to users and may trigger Play Protect warnings when sideloaded. The website workflow removes this development APK before publishing. A production Android release requires a protected signing key, a Play App Bundle, Play Console declarations and review, and a Google Play Protect assessment. Never commit signing keys or disable Play Protect to install a development build.
