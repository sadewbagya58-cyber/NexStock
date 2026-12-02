# NexStock — Subscription Billing & Store Payments Compliance Assessment

**Version:** `2026-12-01.v1`  
**Owner Identity:** NexStock (Individual / Sole Owner — unregistered)  
**Legal & Support Email:** `sadewbagya58@gmail.com`  

---

## 1. Confirmed Live NexStock Subscription Model (Codebase Verified)

- **Pricing (Locked):**
  - **Sri Lanka (LKR / month):** Starter `LKR 2,490` | Growth `LKR 4,990` | Scale `LKR 9,990` | Enterprise `From LKR 19,990`
  - **International (USD / month):** Starter `USD 19` | Growth `USD 39` | Scale `USD 79` | Enterprise `From USD 199`
  - **Additional Branch Add-On:** Starter `LKR 1,200` / `$8` | Growth `LKR 1,750` / `$12` | Scale `LKR 2,000` / `$15` per additional branch/month
- **Trial & Discounts:**
  - **Free Trial:** `30` days (once per business workspace; repeated free trials for the same business are restricted).
  - **Annual Discount:** `15%` off when billed annually; monthly billing remains available.
- **Payment Settlement Mechanism (Current Implementation):**
  - **Manual bank transfer + bank slip / receipt proof submission + Platform Admin manual verification.**
  - **No automatic card/wallet auto-debit is currently active in NexStock.**
- **Renewal, Grace & Post-Expiry Lifecycle:**
  - Subscriptions do **not** auto-renew automatically; workspace owners renew manually by settling renewal invoices.
  - **Grace Period:** `7` days after expiry before switching into restricted read-only state (`GRACE_PERIOD` → `READ_ONLY` / `EXPIRED`).
  - **Post-Expiry Access:** `90`-day read-only access and data export window after expiry; records are not automatically deleted at day 90 (subject to published Account & Data Deletion Policy and human review).
  - **Cancellations & Downgrades:** Effective at period end; mid-cycle cancellations retain current-period access until period end; downgrades require active usage (`users`, `branches`, `warehouses`, `registers`, `products`) to fit target plan limits. No automatic refunds by default except verified billing errors, duplicate bank transfers, or technical faults caused by NexStock (`sadewbagya58@gmail.com`).

---

## 2. Store Policy Risk Assessment (Google Play & Apple App Store)

| Channel | Current Compatibility Status | Independent Legal / Store Policy Analysis |
|---|---|---|
| **Web Browser & Direct Web PWA (`nexstock` web app)** | **Fully Compliant** | Bank transfer settlement, manual slip verification, invoice management, and web subscriptions face no app-store IAP mandate on the open web. |
| **Google Play Store (If Future Native Android App / TWA Is Published)** | **Conditional / Policy Action Required** | Under Google Play's **Payments Policy**, apps distributed on Google Play generally must use **Google Play Billing** for in-app purchases of digital SaaS subscriptions consumed inside the app, and typically may not steer users inside the Play-distributed app directly to external bank transfers to unlock digital SaaS tiers (unless qualifying for approved external offers / regional user-choice billing programs or operating strictly as a Business-to-Business enterprise companion where purchases occur exclusively outside the Play-distributed app under Google's Enterprise/Multiplatform exemptions). |
| **Apple App Store (If Future Native iOS App Is Published)** | **Conditional / Policy Action Required** | Under **Apple App Review Guideline 3.1.1**, digital SaaS upgrades unlocked inside an iOS app require **Apple In-App Purchase (IAP)**. A multiplatform SaaS companion app (**Guideline 3.1.3(b)**) may allow users to sign in and use accounts subscribed via Web **provided the iOS binary removes/hides in-app upgrade purchase CTAs, bank transfer checkout forms, and direct external payment URLs**, OR implements StoreKit IAP alongside web billing (unless eligible under regional external-purchase entitlements). |

---

## 3. Recommended Compliance Architecture Before Store Distribution

1. **Today (Web + PWA + Desktop):**
   - Clearly disclose manual bank transfer, manual verification, lack of auto-debit, `7`-day grace period, `90`-day post-expiry read-only & export period, and limited refund exceptions in **Doc 04** & **Doc 14** (`apps/web/public/index.html` & `packages/ui/src/legal-center.ts`). **(Implemented.)**
2. **Before Publishing a Native Android / Google Play Build:**
   - Owner must decide between two compliant paths:
     - **Option A (Store Companion / Enterprise Model):** Strip/hide self-serve upgrade/bank-slip payment UI inside the Play Store binary (`platformSource === 'ANDROID'`) so the Play Store app functions solely as an operational POS/inventory client for existing workspace accounts (confirm B2B multiplatform eligibility against current Play Console rules at release time).
     - **Option B (Play Billing Integration):** Implement Google Play Billing Library subscriptions (accounting for Play service fees and Sri Lanka LKR vs USD Store pricing).
3. **Before Publishing a Native iOS Build:**
   - Apply Option A (`3.1.3(b)` companion reader/utility rules without payment CTAs inside the iOS bundle) or Option B (StoreKit 2 IAP).
4. **Tax, Invoices & Statutory Advice:**
   - Have Sri Lankan accounting/tax counsel review whether bank-transfer subscription receipts/invoices require VAT/SSCL or sole-proprietor income declarations as revenue scales.
