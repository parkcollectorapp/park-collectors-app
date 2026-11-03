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
| Release/upload signing | NOT CONFIGURED |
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
