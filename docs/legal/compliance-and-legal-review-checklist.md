# NexStock — Web Storage Audit, Legal Review & Implementation Checklist

**Version:** `2026-12-01.v1`  
**Owner Identity:** NexStock (Individual / Sole Owner — unregistered)  
**Legal & Support Email:** `sadewbagya58@gmail.com`  

---

## 1. Web Cookies & Browser Storage Verification (`apps/web/public/`)

Verified directly across `apps/web/src/server.ts`, `apps/web/public/index.html`, `apps/web/public/nexstock-offline-client.js`, and `apps/web/public/sw.js`:

| Mechanism | Found in Codebase? | Keys / Store Names | Classification | Purpose |
|---|---|---|---|---|
| **HTTP Cookies (`document.cookie` / `Set-Cookie`)** | **No (0 cookies set)** | None | N/A | NexStock does not set tracking, advertising, or session HTTP cookies. |
| **`sessionStorage`** | **No (0 calls)** | None | N/A | Not used. |
| **Third-Party Analytics / Ads / Pixels** | **No (0 SDKs)** | None | N/A | No Google Analytics, Meta Pixel, Hotjar, Mixpanel, or ad networks exist. |
| **`localStorage`** | **Yes** | `nexstock_session_token`, `nexstock_refresh_token`, `nexstock_auth_token`, `nexstock_user_profile`, `nexstock_active_tenant_id`, `nexstock_active_currency`, `nexstock_active_country`, `nexstock_active_timezone`, `nexstock_theme`, `nexstock_legal_lang`, `nexstock_api_base_url`, offline drafts/view caches | Strictly Essential | Maintains authenticated JWT session, active business workspace/currency context, UI theme, Legal Center language preference (`si`/`en`), and offline/view continuity. |
| **`IndexedDB`** | **Yes** | `nexstock_offline_v1` (stores queued offline POS sales/commands) | Strictly Essential | Offline POS queue and synchronization recovery (`nexstock-offline-client.js`). |
| **Service Worker Cache** | **Yes** | `nexstock-app-shell-v10` | Strictly Essential | Caches `/`, `/index.html`, `/nexstock-offline-client.js`, `/legal-center-data.js`, `/manifest.webmanifest` for offline/fast PWA loading. |

Because NexStock uses **zero non-essential cookies or behavioral trackers**, NexStock intentionally **does not** display a deceptive "Accept All / Reject Tracking Cookies" banner, and instead provides a transparent **Doc 15 — Web Cookie & Browser Storage Notice** (`/cookie-notice`).

---

## 2. Single Source of Truth Architecture

1. **Canonical Content Module:** `packages/ui/src/legal-center.ts` (defines all 15 bilingual `si` + `en` documents, Play Data Safety matrix, Apple Privacy matrix, Web Storage inventory, and `2026-12-01.v1` version metadata).
2. **Shared Constants & Wire Contracts:** `packages/contracts/src/index.ts` (`NEXSTOCK_LEGAL_CENTER_VERSION`, `NEXSTOCK_SUPPORT_EMAIL`, consent & deletion TypeBox schemas).
3. **Web / PWA Sync Generator:** `scripts/sync-legal-data.mjs` generates `apps/web/public/legal-center-data.js` cleanly from compiled `packages/ui/dist/src/legal-center.js`.
4. **Mobile Runtime Integration:** `apps/mobile/src/index.ts` imports `@nexstock/ui` directly (`getMobileLegalCatalog`, `getMobileLegalDocument`, `buildMobileLegalAcceptancePayload`, `MOBILE_LEGAL_WEB_PATHS`, `MOBILE_RUNTIME_LEGAL_METADATA`).
5. **Backend Persistence & RLS (`0038_legal_compliance_consents_and_deletion.sql`):**
   - `user_legal_consents`: immutable audit records per `(user_id, document_type, document_version)` for signup, staff invitation acceptance, and versioned re-acceptance.
   - `account_deletion_requests`: separate `USER_ACCOUNT` vs `BUSINESS_WORKSPACE` workflow enforcing `TENANT_OWNER` authorization for workspace closure, requester cancellation, and MFA-protected Platform Admin review.

---

## 3. Items Flagged for Real Legal Counsel Review (Mandatory Disclaimer)

The drafted clauses below are operational software compliance drafts—**not formal legal advice**. Before scaled commercial launch, Sri Lankan legal counsel should formally review:

1. **Business Registration & Tax Thresholds (Doc 01 / Doc 04):** Sole proprietorship / business name registration obligations under Sri Lankan Provincial Statutes and IRD/VAT rules as revenue grows.
2. **Liability Cap & Exclusion Language (Doc 08):** Enforceability of the 12-month subscription fee liability cap (`Unfair Contract Terms Act` & `Consumer Affairs Authority Act No. 09 of 2003` — fraud/gross negligence/death/personal injury cannot be excluded).
3. **Sri Lanka Personal Data Protection Act No. 09 of 2022 (`PDPA`) Alignment (Doc 05 / Doc 09 / Doc 10):** Cross-border cloud hosting disclosures (Supabase/Render), Data Protection Officer requirement thresholds, and data-subject erasure timelines alongside statutory 5–7 year financial/tax retention duties.
4. **Dispute Resolution & Jurisdiction (Doc 11):** Mandatory preservation of customer statutory consumer rights despite Sri Lankan governing law / forum clauses.
5. **App Store IAP vs Companion App Classification (Doc 14):** Pre-submission verification of Google Play Payments & Apple Guideline `3.1.1` / `3.1.3(b)` prior to shipping any native Android or iOS binary.
6. **Hardware Scanners / Scale Local Bridge & Optional Geolocation (Doc 09 / Doc 12):** Confirm explicit employee consent notices when employers activate optional HRM GPS geofencing.
