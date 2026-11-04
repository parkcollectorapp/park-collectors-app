# Android packaging verification

Verified in this workspace on 2026-11-03:

| Check | Result |
| --- | --- |
| Gradle wrapper build: `bundleDebug`, `assembleDebug` | PASS |
| Android lint | PASS: no errors; four non-blocking warnings |
| Google bundletool AAB validation | PASS |
| AAB JAR signature verification | PASS, self-signed Android debug certificate (expected) |
| APK signature verification | PASS |
| Packaged application ID | `com.herewegovacations.parkcollectors.test` |
| Packaged version | `0.1.0-test` / code `1` |
| Minimum / target Android API | 24 / 36 |
| Packaged launch URL | `https://buckets.herewegovacations.com/` |
| Compiled asset-statements JSON | Valid; points at the production website |
| Website mobile preview | Loads; no web application code changed |
| On-device / emulator test | NOT RUN |
| Release/upload signing | CONFIGURED; release verification below |
| Website Digital Asset Links | NOT DEPLOYED by this work |
| Play membership billing | NOT IMPLEMENTED by this work |
| Google Play submission | NOT ATTEMPTED |

Lint warnings: redundant activity label, newer Gradle available, Android 12+
data-extraction rules suggestion, and optional monochrome launcher icon missing.

Deliverables under ignored `generated-artifacts/android/`:

- `park-collectors-test.apk` — installable test package.
- `park-collectors-test.aab` — signed test bundle, NOT a store release.

Both open the **live website**, not isolated test data. Signing/structure checks
do not establish that login, checkout, push, or uploads work on a physical device.
Until Digital Asset Links are deployed with the matching package/certificate,
the browser fallback can display an address bar.

Nothing was published. No member data, catalog data, payment configuration,
website styling, or website application code was changed.

## Upload-key signing verification

Verified 2026-11-04 UTC (2026-11-03 America/New_York):

| Check | Result |
| --- | --- |
| New private upload key | Created, password-protected PKCS12; RSA 2048 / SHA256withRSA |
| Private-key storage | Ignored `.local/android-signing/`; directory mode 700, file mode 600 |
| Release Gradle build | PASS: `bundleRelease`, `assembleRelease`, `lintRelease` |
| Release lint | PASS: 0 errors, 4 non-blocking warnings |
| Release AAB bundletool validation | PASS |
| Release AAB signature | PASS; expected self-signed upload certificate |
| Release APK signature | PASS; matches the upload certificate |
| Release package | `com.herewegovacations.parkcollectors` |
| Release version | `0.1.0` / code `1`; not debuggable |
| Minimum / target API | 24 / 36 |
| Play App Signing / website association | Owner supplied Play fingerprint; association file prepared in draft, live verification pending |
| Membership billing compliance / on-device testing | NOT COMPLETED |

New files under ignored `generated-artifacts/android/`:

- `park-collectors-release.aab` — upload-key-signed release preparation bundle.
- `park-collectors-release.apk` — upload-key-signed APK for device verification.
- `park-collectors-upload-certificate.pem` — public certificate only.

The release APK/AAB opens the live website. A release signature does not make
the app ready for a public Play launch: website verification, billing compliance,
device tests, and Play Console requirements remain.

The private keystore is not included in these downloads. The owner must make a
secure external backup of it and retain the password; see README.md. The upload
certificate is not necessarily the final Google Play app-signing certificate.
No app or website was published, and no payment/member/catalog data was changed.

The owner-supplied Play signing SHA-256 fingerprint is now configured in the
website's `public/.well-known/assetlinks.json` for the release package. This
does not trust the upload-key-signed sideload APK or the `.test` package.
Publishing the website and checking the live JSON endpoint are still required.
