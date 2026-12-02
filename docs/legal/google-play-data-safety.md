# NexStock — Google Play Data Safety & User Data Policy Mapping

**Version:** `2026-12-01.v1`  
**Owner Identity:** NexStock (Individual / Sole Owner — unregistered)  
**Legal & Support Email:** `sadewbagya58@gmail.com`  
**Public Privacy Policy URL:** `/privacy-policy` (`#privacy-policy`)  
**Public Account Deletion URL:** `/account-deletion` (`#account-deletion`)  
**Public Legal Center URL:** `/legal` (`#legal`)  

> **Verified Repository Status Note:** In the current repository state, `apps/mobile` (`@nexstock/mobile`) is a TypeScript offline POS & sync runtime library integrated into the **Mobile PWA** (`apps/web/public/`). No compiled native Android APK/AAB, Gradle project, Capacitor wrapper, or Google Play SDK is shipped yet. The Play Console answers below are derived from real backend, database (`0001`–`0038`), and Mobile PWA runtime behavior so any future TWA / Android Play Store wrapper has an accurate, verified Data Safety declaration.

---

## 1. Google Play Data Safety Overview Questions

| Console Question | Verified Answer | Codebase Evidence |
|---|---|---|
| Does your app collect or share any required user data types? | **Yes** | Account, business, employee, customer, POS, financial, bank slip proof, and consent records stored in PostgreSQL/Supabase (`0001`–`0038`). |
| Is all user data collected by your app encrypted in transit? | **Yes (Cloud APIs)** — HTTPS/TLS in production (`onrender.com` / HTTPS origins). *(Caveat: if optional local LAN print/scale bridge over HTTP on `127.0.0.1`/LAN is later added inside native Android, disclose or disable clear-text LAN traffic in `network_security_config`.)* | `apps/web/public/index.html` (`resolveApiBaseUrl()` uses `https://` for remote hosts), `apps/api/src/app.ts` HTTPS behind cloud proxy. |
| Do you provide a way for users to request that their data is deleted? | **Yes (Both In-App & Web URL)** | In-app: **Settings → Legal & Compliance → 10. Account & Data Deletion** or Profile button (`POST /v1/legal/deletion-requests`). Public Web URL: `/account-deletion` (`#account-deletion`). Verified `TENANT_OWNER` role required for `BUSINESS_WORKSPACE` scope. |
| Can users request partial data deletion without full account deletion? | **Contact / Partial Support Available** | Individual records/staff profiles can be deactivated/corrected by workspace owners or requested via `sadewbagya58@gmail.com`; permanent account closure uses the deletion queue. |
| Does the app use any third-party advertising, analytics, or crash-reporting SDKs? | **No (Zero ad/analytics SDKs)** | Verified `package.json` across `apps/*` and `packages/*`; zero Google Analytics, Firebase Analytics, AdMob, Meta Pixel, Sentry, or Mixpanel dependencies. |

---

## 2. Category-by-Category Google Play Data Safety Matrix

| Data Category | Specific Data Type | Collected | Shared with 3rd Parties | Ephemerality | Purpose | Code / Component Evidence |
|---|---|---|---|---|---|---|
| **Personal Info** | Name & Email address | Yes | **No** (hosted on Supabase Auth/DB infrastructure) | Stored | Account creation, staff invitations, authentication, legal consent logs | `users`, `tenant_invitations`, `user_legal_consents`, Supabase GoTrue |
| **Personal Info** | User IDs | Yes | **No** | Stored | JWT identity, tenant membership, RLS isolation (`app.current_user_id`) | `users.id`, `tenant_memberships`, `account_deletion_requests` |
| **Personal Info** | Employee HR details (salary, role, employment docs) | Yes (business-entered) | **No** | Stored | Optional HRM, leave & payroll processing when HRM module enabled | `employees`, `employee_documents`, `payroll_runs` |
| **Financial Info** | User payment / subscription bank transfer info & proof slips | Yes (manual submission) | **No** | Stored | Subscription billing verification, invoice settlement, tax/statutory records | `subscription_payments`, `subscription_payment_receipts` |
| **Financial Info** | Business sales, POS invoices, expenses & supplier bills | Yes (business-entered) | **No** | Stored | Core multi-tenant ERP, POS checkout, inventory costing & reports | `sales_invoices`, `expenses`, `purchase_orders`, `inventory_ledger` |
| **Location** | Precise / Approximate GPS coordinates | Optional (Opt-in per workspace) | **No** | Stored when HRM geofencing enabled | Optional HRM workplace attendance geofence verification | `org_payroll_settings` (`gps_attendance_enabled`), `navigator.geolocation.getCurrentPosition` |
| **Photos & Camera** | Camera video stream / scanned barcode images | Ephemeral (in-memory only) | **No** | Ephemeral (not uploaded) | Camera barcode scanning on Mobile PWA POS (`BarcodeDetector` / `getUserMedia`) | `apps/web/public/index.html` POS camera scanner + `@nexstock/mobile` (`parseMobileCameraBarcodeScan`) |
| **Photos & Docs** | Uploaded files (product images, expense receipts, payment proof slips, employee docs) | Optional (user-selected upload) | **No** | Stored | Business catalog, expense receipts, and subscription verification | Private storage / API upload endpoints |
| **Device or Other IDs** | Offline client device ID (`deviceId`, `sync_command_log`) | Yes (for offline POS) | **No** | Stored (App functionality & fraud/duplication prevention) | Idempotent offline sales/sync deduplication across POS terminals | `offline_devices`, `sync_command_log`, `IndexedDB` `nexstock_offline_v1` |
| **App Activity & Consent** | User consent acceptance (`TERMS_OF_SERVICE`, `PRIVACY_POLICY`), truncated User-Agent | Yes | **No** | Stored | Auditable legal compliance & versioned re-acceptance checks | `user_legal_consents` (`0038`) |
| **Contacts / Messages / Audio / Health / Browsing History** | All subtypes | **No** | **No** | N/A | Not accessed or collected anywhere in NexStock | Verified across codebase |

---

## 3. Native Android Wrapper Pre-Submission Checklist (When APK/AAB Is Created Later)

1. Verify `AndroidManifest.xml` declares only minimal permissions (`INTERNET`, optional `CAMERA` for barcode scanning, optional `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` only if HRM geofencing is shipped in APK).
2. Point Play Console **Privacy Policy URL** to hosted `https://<your-domain>/privacy-policy` (rendered directly as HTML, never a PDF download).
3. Point Play Console **Delete Account URL** to `https://<your-domain>/account-deletion`.
4. Confirm in-app Settings → Legal & Compliance → Account & Data Deletion works smoothly in mobile WebView / TWA without popup blockers.
5. Re-audit all Gradle dependencies if any native library (e.g., MLKit Barcode Scanner, Firebase Cloud Messaging, Capacitor plugins) is added prior to build, and update `packages/ui/src/legal-center.ts` accordingly before Play Console submission.
