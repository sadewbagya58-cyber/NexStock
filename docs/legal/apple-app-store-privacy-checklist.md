# NexStock — Apple App Store Privacy & Readiness Checklist

**Version:** `2026-12-01.v1`  
**Owner Identity:** NexStock (Individual / Sole Owner — unregistered)  
**Legal & Support Email:** `sadewbagya58@gmail.com`  
**Public Privacy Policy URL:** `/privacy-policy`  
**Public Account Deletion URL:** `/account-deletion`  

> **Verified Repository Status Disclosure:** Currently, NexStock **does not have an iOS / iPadOS native binary, Xcode project, Swift source code, or Apple App Store listing** in this repository. NexStock is accessible on mobile devices (Android/iOS) through modern mobile browsers and Progressive Web App (PWA) capabilities. This document prepares App Store Connect Privacy Nutrition Labels and App Review Guideline checks for any future iOS release.

---

## 1. App Store Privacy Nutrition Labels ("Data Linked to You")

Based on the live NexStock backend schema and shared runtime:

| App Privacy Category | Data Type | Linked to User | Used for Tracking | Purpose | Codebase Reality |
|---|---|---|---|---|---|
| **Contact Info** | Name & Email Address | Yes | **No** | App Functionality (Auth, team invites, notifications, deletion support) | `users`, `tenant_invitations`, `account_deletion_requests` |
| **Identifiers** | User ID & Offline Device ID | Yes | **No** | App Functionality & Offline Sync Idempotency | `users.id`, `offline_devices`, `sync_command_log` |
| **User Content / Docs** | Business records, uploaded product/expense images, manual bank slips | Yes (workspace-scoped) | **No** | App Functionality (SaaS ERP, POS, billing proof) | `products`, `sales_invoices`, `expenses`, `subscription_payment_receipts` |
| **Location** | Precise / Coarse Location | Conditional (Only if HRM GPS check-in used) | **No** | App Functionality (Workplace geofencing) | `org_payroll_settings` |
| **Usage Data / Diagnostics** | Audit logs (`audit_logs`, HTTP error traces) | Minimal (admin/security) | **No** | Security, fraud/permission integrity & debugging | `audit_logs`, `platform_audit_logs`, no third-party crash SDKs |
| **Tracking** | IDFA / Cross-App Tracking | **None** | **No** | Zero ads, zero third-party trackers, zero ATT prompt needed unless SDK added | Verified zero third-party ad/tracker packages |

---

## 2. Apple App Review Guideline Checks Before Any Future iOS Build

1. **Guideline 5.1.1(v) — Account Deletion In-App:**
   - Apple strictly requires an easy-to-find in-app account deletion initiation flow if account creation is supported.
   - NexStock already implements **Settings → Legal & Compliance → Account & Data Deletion** (`#account-deletion`) and `POST /v1/legal/deletion-requests`.
   - Ensure deletion can be completed or submitted cleanly inside the iOS app for both personal user accounts (`USER_ACCOUNT`) and Business Owners (`BUSINESS_WORKSPACE`).
2. **Guideline 5.1.1 — Privacy Policy & Consent:**
   - Must display Privacy Policy & Terms links at signup (`renderSignUpView`) and inside Settings (`#orgTab_legal`). Both are already implemented with unchecked consent and modal preview that preserves typed input.
3. **Guideline 3.1.1 / 3.1.3(b) — In-App Subscription Payments:**
   - Read `docs/legal/subscription-billing-compliance.md` carefully before shipping a native iOS app! Apple restricts unapproved external payment links / bank transfer purchase CTAs inside native iOS apps unless using Apple In-App Purchase or structured properly as a multiplatform reader/companion portal under Guideline 3.1.3(b).
4. **Permissions (`Info.plist`):**
   - If using WebKit camera scanning (`NSCameraUsageDescription`) or optional HRM attendance location (`NSLocationWhenInUseUsageDescription`), write plain purpose strings matching exact features (`"Used to scan product barcodes during POS checkout"` and `"Used to verify workplace check-in radius when HRM geofencing is enabled"`).
