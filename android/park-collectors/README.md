# The Park Collectors App — Android package

This is a Trusted Web Activity (TWA), not a native rewrite or an embedded WebView.
It opens the verified production website https://buckets.herewegovacations.com/
using a supported browser. Accounts, catalog, marketplace, and styles stay on the
existing server. No API keys or member data are bundled.
The package supports Android 7.0 (API 24) and newer and targets Android 16 (API 36).

## Status and scope

This package is **for preparation/testing, not ready for Google Play submission**.
In particular, existing membership buttons still open Stripe Checkout. Digital
membership purchases require a separate Play billing/policy implementation before
distribution, unless an applicable enrolled alternative-billing program applies.
Physical marketplace purchases remain a separate case.

Debug builds use `com.herewegovacations.parkcollectors.test`; release builds use
`com.herewegovacations.parkcollectors`. Confirm the release application ID before
the first Play upload: it becomes a permanent store identifier.

## Build prerequisites

- Java 17, Android SDK platform 36 and build-tools 35.0.0.
- Gradle 8.14.2 (the checked-in wrapper downloads this exact distribution).
- Android SDK licenses accepted by the developer.
- Icons are committed as Android resources. Regeneration, only if desired:
  `python prepare-icons.py` (requires Pillow; the source is the website icon).

From this directory:

```sh
./gradlew --no-daemon :app:bundleDebug :app:assembleDebug :app:lintDebug
```

Outputs:

- `app/build/outputs/bundle/debug/app-debug.aab` — signed with a **test/debug** key;
  not a Play upload bundle.
- `app/build/outputs/apk/debug/app-debug.apk` — sideload for phone testing.

The manual GitHub Actions workflow `.github/workflows/android-package.yml` runs
the same checks/build and uploads the debug outputs. It does not publish anything
and has no payment or database credentials.

### Release signing

For `./gradlew :app:bundleRelease`, supply securely:

- `ANDROID_KEYSTORE_PATH` — absolute path to an existing private upload keystore.
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD` — optional; defaults to the keystore password (PKCS12).

Passwords/private keystores belong in a secure signing system, never Git or chat.
There is intentionally **no silent fallback to a debug-signed release**.
Keep a secure backup of the upload key and enroll in Play App Signing.
The release output is `app/build/outputs/bundle/release/app-release.aab`.
Increase `versionCode` for every subsequent Play upload.

Run the startup component contract checks before packaging:

```sh
python -m unittest discover -s tests -v
```

They can also check XML dumped from a built APK or AAB by setting
`ANDROID_MANIFEST_UNDER_TEST` to that XML path. This is important because
Browser Helper references Android components dynamically; a successful build
and bundle validation do not establish that every required component was
registered. These checks do not replace a real-device launch.

The upload keystore created for this project is kept at
`.local/android-signing/park-collectors-upload.jks` (relative to the workspace
root), with alias `park-collectors-upload`. It is excluded from Git and web
deployments and protected by the `ANDROID_KEYSTORE_PASSWORD` secret. Download
that private file directly from the workspace Files panel to a secure encrypted
backup; do not upload it to chat, commit it, or share it as a Library asset.
Keep the password in a password manager separately. A project fork/checkpoint
must not be treated as a backup of this ignored file.

The public upload certificate can be distributed; it is **not** the Play
app-signing certificate used for Digital Asset Links. Once Play App Signing
is enabled, obtain that separate certificate from Play Console for website
verification.

## Website verification

The website must serve `/.well-known/assetlinks.json` with HTTP 200 JSON, containing
the release package name and the **Play app-signing** certificate SHA-256, not
merely the upload certificate. The website public directory now includes
`.well-known/assetlinks.json` using the Play app-signing fingerprint supplied by
the owner. It must be published and checked at the live HTTPS URL before claiming
that website verification works. `assetlinks-template.json` remains a template
only, not a deployed file.

For a sideloaded test build, use its `.test` package and debug certificate in a
separate statement. Until matching statements are live, Android opens a browser
Custom Tab with an address bar instead of verified full-screen TWA mode.
Third-party authentication/payment origins are not automatically trusted.

## Still required before store submission

1. Membership billing compliance and server-verified Play entitlements.
2. Release signing, real Digital Asset Links, and a signed release AAB.
3. Real Android testing: Google/Clerk login, return links, camera/photo picker,
   notifications, Android back navigation, membership and physical checkout.
4. Play developer verification/testing, screenshots, Data safety, privacy and
   account-deletion requirements, content rating, and brand/content rights review.

Building an AAB alone is not proof of any of those requirements or store approval.
