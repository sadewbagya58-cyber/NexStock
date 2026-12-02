/**
 * Canonical Single Source of Truth for the NexStock Legal & Compliance Center.
 * Consumed by @nexstock/ui, @nexstock/mobile, and synchronized to
 * apps/web/public/legal-center-data.js for zero-latency static rendering across Web & Mobile PWA.
 */

export type LegalLanguageCode = 'si' | 'en';

export type LegalCategoryId = 'general' | 'privacy' | 'billing';

export type ConsentDocumentKey =
  | 'TERMS_OF_SERVICE'
  | 'PRIVACY_POLICY'
  | 'ACCOUNT_DELETION_POLICY'
  | 'SUBSCRIPTION_PAYMENT_DISCLOSURE';

export interface BilingualText {
  readonly si: string;
  readonly en: string;
}

export interface LegalSectionContent {
  readonly heading: BilingualText;
  readonly paragraphs: readonly BilingualText[];
  readonly bullets?: readonly BilingualText[];
  readonly legalReviewNote?: BilingualText;
}

export interface LegalDocumentDefinition {
  readonly id: string;
  readonly sectionNumber: string;
  readonly category: LegalCategoryId;
  readonly consentDocumentType?: ConsentDocumentKey;
  readonly version: string;
  readonly effectiveDate: string;
  readonly lastUpdated: string;
  readonly title: BilingualText;
  readonly summary: BilingualText;
  readonly relatedDocIds: readonly string[];
  readonly requiresLegalReview?: boolean;
  readonly supportsInteractiveDeletion?: boolean;
  readonly sections: readonly LegalSectionContent[];
}

export interface PlayDataSafetyRow {
  readonly category: string;
  readonly dataType: string;
  readonly collected: boolean;
  readonly shared: boolean;
  readonly ephemerality: 'STORED' | 'EPHEMERAL_OR_OPT_IN' | 'LOCAL_ONLY';
  readonly purpose: string;
  readonly componentOrSdk: string;
  readonly encryptedInTransit: 'YES_HTTPS' | 'LOCAL_OPTIONAL_HTTP_BRIDGE';
  readonly verifiedByCode: boolean;
  readonly notes: string;
}

export interface ApplePrivacyRow {
  readonly category: string;
  readonly dataType: string;
  readonly collectedWhenNativeShipped: boolean;
  readonly linkedToUser: boolean;
  readonly usedForTracking: boolean;
  readonly purpose: string;
  readonly verificationNote: string;
}

export interface WebStorageTechnologyRow {
  readonly mechanism: 'HTTP_COOKIE' | 'LOCAL_STORAGE' | 'SESSION_STORAGE' | 'INDEXED_DB' | 'SERVICE_WORKER_CACHE';
  readonly nameOrPattern: string;
  readonly essential: boolean;
  readonly currentlyUsed: boolean;
  readonly purpose: BilingualText;
}

export const LEGAL_CENTER_VERSION = '2026-12-01.v1';
export const LEGAL_EFFECTIVE_DATE = '2026-12-01';
export const LEGAL_LAST_UPDATED = '2026-12-01';

export const BUSINESS_LEGAL_IDENTITY = {
  brandName: 'NexStock',
  ownershipStatus: 'Individual / Sole Owner',
  ownershipStatusSi: 'තනි පුද්ගල අයිතිය (Individual / Sole Owner)',
  registrationStatus: 'Not registered as an incorporated company',
  registrationStatusSi: 'සමාගමක් ලෙස ලියාපදිංචි කර නොමැත (ලියාපදිංචි නොකළ තනි ව්‍යාපාරයකි)',
  legalContactEmail: 'sadewbagya58@gmail.com',
  supportContactEmail: 'sadewbagya58@gmail.com',
  physicalAddressDisclosed: false,
  physicalAddressPolicyEn: 'Not publicly disclosed. Inquiries are handled via official email.',
  physicalAddressPolicySi: 'භෞතික ලිපිනය ප්‍රසිද්ධ කර නොමැත. සියලු විමසීම් නිල විද්‍යුත් තැපෑල හරහා සිදු කෙරේ.',
} as const;

export const LEGAL_CATEGORY_LABELS: Record<
  LegalCategoryId,
  { readonly id: LegalCategoryId; readonly title: BilingualText; readonly subtitle: BilingualText }
> = {
  general: {
    id: 'general',
    title: { si: 'පොදු නීතිමය ලේඛන', en: 'General Legal Documents' },
    subtitle: {
      si: 'ව්‍යාපාර අනන්‍යතාව, සේවා කොන්දේසි, ගිණුම් නීති, දායකත්ව බිල්පත්කරණය, බුද්ධිමය දේපළ සහ වගකීම් සීමාවන්',
      en: 'Business identity, service scope, account rules, billing terms, acceptable use, IP & liability',
    },
  },
  privacy: {
    id: 'privacy',
    title: { si: 'පෞද්ගලිකත්ව සහ වේදිකා හෙළිදරව්', en: 'Privacy & Platform Disclosures' },
    subtitle: {
      si: 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය, ගිණුම් මැකීම, Google Play, Apple App Store සහ වෙබ් ගබඩා දැනුම්දීම්',
      en: 'Privacy policy, account deletion, Google Play Data Safety, Apple privacy & web storage notice',
    },
  },
  billing: {
    id: 'billing',
    title: { si: 'බිල්පත්කරණ සහ ගෙවීම් තොරතුරු', en: 'Billing Information' },
    subtitle: {
      si: 'සැලසුම් මිල ගණන්, දින 30 නොමිලේ අත්හදා බැලීම, බැංකු හුවමාරු සහ දින 90 දත්ත ප්‍රවේශ කොන්දේසි',
      en: 'Subscription plans, 30-day free trial, manual bank transfers, grace period & 90-day export',
    },
  },
};

export const GOOGLE_PLAY_DATA_SAFETY_MATRIX: readonly PlayDataSafetyRow[] = [
  {
    category: 'Personal info',
    dataType: 'Name & Email address',
    collected: true,
    shared: true,
    ephemerality: 'STORED',
    purpose: 'App functionality, Account management, Authentication (Supabase Auth & PostgreSQL)',
    componentOrSdk: 'Supabase Auth REST API, Fastify IAM module (`users`)',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'Phone number only collected when entered in enterprise enquiries or employee/customer business records.',
  },
  {
    category: 'Financial info & Purchase history',
    dataType: 'Subscription invoices, bank transfer reference & uploaded proof slips (JPEG/PNG/WebP/PDF)',
    collected: true,
    shared: false,
    ephemerality: 'STORED',
    purpose: 'App functionality, Fraud prevention & compliance (manual bank transfer verification)',
    componentOrSdk: 'Fastify Subscriptions module (`subscription_payment_submissions`)',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'Card numbers are NOT stored or collected inside the app; payments use manual bank transfer.',
  },
  {
    category: 'Enterprise / Customer & Employee records',
    dataType: 'Business inventory, POS sales, customers, credit balances, suppliers, optional HR/payroll records',
    collected: true,
    shared: true,
    ephemerality: 'STORED',
    purpose: 'App functionality (cloud ERP/POS storage isolated by PostgreSQL RLS; synced with Supabase/Render Postgres)',
    componentOrSdk: 'Fastify API + PostgreSQL RLS + Web/Mobile IndexedDB/SQLite offline outbox',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'Owned by tenant customer; never used for advertising or sold to data brokers.',
  },
  {
    category: 'Photos and media files',
    dataType: 'Product photos, expense attachments, employee documents, bank transfer proofs, camera barcode stream frames',
    collected: true,
    shared: false,
    ephemerality: 'STORED',
    purpose: 'App functionality when explicitly uploaded by user (camera stream frames processed locally for barcode decode)',
    componentOrSdk: 'Web `getUserMedia` + `BarcodeDetector`, `apps/mobile` parser, Fastify media storage',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'Camera frames for barcode scanning are processed ephemerally in-device and not uploaded.',
  },
  {
    category: 'Location',
    dataType: 'Precise / Approximate GPS coordinates',
    collected: true,
    shared: false,
    ephemerality: 'EPHEMERAL_OR_OPT_IN',
    purpose: 'App functionality & Security ONLY when HRM GPS geofenced attendance or workplace setup is explicitly triggered',
    componentOrSdk: '`navigator.geolocation.getCurrentPosition` + Fastify Attendance module',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'Not collected during standard Inventory/POS V1 flows unless GPS attendance geofencing is enabled.',
  },
  {
    category: 'App info and performance / Device IDs',
    dataType: 'Device identifier (`nexstock_device_id`), offline sync cursor, IP/user-agent in audit & server logs',
    collected: true,
    shared: false,
    ephemerality: 'STORED',
    purpose: 'App functionality, Offline sync conflict tracking, Security, Fraud prevention & Diagnostics',
    componentOrSdk: '`nexstock-offline-client.js`, Fastify audit logs & offline device registration',
    encryptedInTransit: 'YES_HTTPS',
    verifiedByCode: true,
    notes: 'No third-party crash SDK (e.g. Firebase Crashlytics / Sentry) or ad ID SDK is present.',
  },
];

export const APPLE_APP_PRIVACY_MATRIX: readonly ApplePrivacyRow[] = [
  {
    category: 'Contact Info',
    dataType: 'Name, Email Address, Optional Phone Number (if entered on enterprise enquiry or staff/customer profiles)',
    collectedWhenNativeShipped: true,
    linkedToUser: true,
    usedForTracking: false,
    purpose: 'App Functionality, Account Management & Support',
    verificationNote: 'Required on signup (`POST /v1/auth/signup`) and staff invitation acceptance.',
  },
  {
    category: 'User Content & Financial/Purchase Records',
    dataType: 'Uploaded Photos/Documents (product images, bank slip proofs, expenses), Subscription Payment References',
    collectedWhenNativeShipped: true,
    linkedToUser: true,
    usedForTracking: false,
    purpose: 'App Functionality (ERP/POS operations & manual bank transfer verification)',
    verificationNote: 'No Apple Pay or third-party consumer card processor implemented.',
  },
  {
    category: 'Identifiers & Diagnostics',
    dataType: 'User ID, Device ID (offline sync), Audit & Request Trace Logs',
    collectedWhenNativeShipped: true,
    linkedToUser: true,
    usedForTracking: false,
    purpose: 'App Functionality, Security & Offline Synchronization Integrity',
    verificationNote: 'Zero IDFA / Ad tracking / third-party analytics SDKs in repository.',
  },
  {
    category: 'Location',
    dataType: 'Precise Location (only if optional HRM attendance geofence check-in is enabled & authorized)',
    collectedWhenNativeShipped: true,
    linkedToUser: true,
    usedForTracking: false,
    purpose: 'App Functionality (workplace attendance verification)',
    verificationNote: 'Standard V1 Inventory/POS works without location permission.',
  },
];

export const WEB_STORAGE_INVENTORY: readonly WebStorageTechnologyRow[] = [
  {
    mechanism: 'HTTP_COOKIE',
    nameOrPattern: 'None (0 HTTP or JS cookies set)',
    essential: false,
    currentlyUsed: false,
    purpose: {
      si: 'NexStock වෙබ් යෙදුම authentication cookies, analytics cookies හෝ advertising cookies කිසිවක් භාවිත නොකරයි.',
      en: 'NexStock Web does not set HTTP cookies or `document.cookie` for authentication, analytics, or advertising.',
    },
  },
  {
    mechanism: 'SESSION_STORAGE',
    nameOrPattern: 'None (0 sessionStorage keys used)',
    essential: false,
    currentlyUsed: false,
    purpose: {
      si: 'වත්මන් කේත පදනම තුළ බ්‍රව්සර් sessionStorage භාවිත නොකෙරේ.',
      en: 'Browser `sessionStorage` is not used anywhere in the current NexStock codebase.',
    },
  },
  {
    mechanism: 'LOCAL_STORAGE',
    nameOrPattern: 'nexstock_session_token, nexstock_auth_token, nexstock_refresh_token, nexstock_user_profile',
    essential: true,
    currentlyUsed: true,
    purpose: {
      si: 'පරිශීලක පිවිසුම, JWT Bearer token අලුත් කිරීම සහ පරිශීලක සැසිය පවත්වා ගැනීම (අත්‍යවශ්‍ය ක්‍රියාකාරී ගබඩා).',
      en: 'Stores Bearer JWT session, refresh token, and user profile metadata for authenticated API access (Strictly Essential).',
    },
  },
  {
    mechanism: 'LOCAL_STORAGE',
    nameOrPattern: 'nexstock_active_tenant_id, nexstock_active_branch_*, nexstock_active_membership, nexstock_active_currency, nexstock_active_country, nexstock_active_timezone',
    essential: true,
    currentlyUsed: true,
    purpose: {
      si: 'බහු-ව්‍යාපාර සහ ශාඛා සන්දර්භය, මුදල් ඒකකය, රට සහ වේලා කලාපය නිවැරදිව පැටවීම.',
      en: 'Persists active workspace, branch/warehouse context, currency, country, and timezone across page reloads (Strictly Essential).',
    },
  },
  {
    mechanism: 'LOCAL_STORAGE',
    nameOrPattern: 'nexstock_theme, nexstock_api_url, nexstock_scale_bridge_url, nexstock_device_id',
    essential: true,
    currentlyUsed: true,
    purpose: {
      si: 'ආලෝක/අඳුරු තේමා මනාපය, API සම්බන්ධතා ලිපිනය, ඉලෙක්ට්‍රොනික තරාදි bridge URL සහ Offline Sync උපාංග අනන්‍යතාව.',
      en: 'Stores UI theme preference, API base URL, optional local scale bridge URL, and offline device ID (Strictly Essential).',
    },
  },
  {
    mechanism: 'INDEXED_DB',
    nameOrPattern: 'nexstock_offline_v1 (11 object stores)',
    essential: true,
    currentlyUsed: true,
    purpose: {
      si: 'අන්තර්ජාල සම්බන්ධතාව විසන්ධි වූ විට සහාය දක්වන Offline POS සහ ගබඩා දත්ත ගබඩා කර පසුව සමමුහුර්ත කිරීම.',
      en: 'Persists offline snapshots, drafts, local invoices, and sync outbox queue for reconnection sync (Strictly Essential).',
    },
  },
  {
    mechanism: 'SERVICE_WORKER_CACHE',
    nameOrPattern: 'nexstock-app-shell-v10 (`/`, `/index.html`, `/nexstock-offline-client.js`, `/legal-center-data.js`, `/manifest.webmanifest`)',
    essential: true,
    currentlyUsed: true,
    purpose: {
      si: 'PWA යෙදුම් කවචය වේගවත්ව පැටවීම සහ ජාලය නොමැති අවස්ථාවලදී මූලික අතුරුමුහුණත ප්‍රවේශය ලබා දීම (API දත්ත cache නොකෙරේ).',
      en: 'Caches static app-shell assets for fast startup and PWA offline availability; never caches `/v1/` API responses.',
    },
  },
];

export const LEGAL_DOCUMENTS: readonly LegalDocumentDefinition[] = [
  // =========================================================================
  // SECTION 01 — BUSINESS IDENTITY
  // =========================================================================
  {
    id: 'business-identity',
    sectionNumber: '01',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'ව්‍යාපාර අනන්‍යතාව සහ සන්නාම හෙළිදරව්ව', en: 'Business Identity & Brand Disclosure' },
    summary: {
      si: 'NexStock සන්නාමය, තනි හිමිකාරීත්ව තත්ත්වය, ලියාපදිංචි නොකළ ව්‍යාපාර ස්වභාවය සහ නිල සම්බන්ධතා විස්තර.',
      en: 'NexStock sole/individual ownership status, unregistered business disclosure, and official contact channels.',
    },
    relatedDocIds: ['service-scope', 'subscription-payments-terms', 'governing-law'],
    sections: [
      {
        heading: { si: '1.1 සන්නාමය සහ හිමිකාරීත්ව තත්ත්වය', en: '1.1 Brand Identity & Ownership Status' },
        paragraphs: [
          {
            si: 'NexStock යනු තනි පුද්ගල අයිතියක් යටතේ ක්‍රියාත්මක වන නිෂ්පාදනයක් සහ ව්‍යාපාරික සන්නාමයකි (Individual / Sole Owner).',
            en: 'NexStock is a software product and business brand operated directly by its individual sole owner (Individual / Sole Owner).',
          },
          {
            si: 'NexStock දැනට සංස්ථාපිත සමාගමක් (Incorporated Company / Pvt Ltd) ලෙස හෝ විධිමත්ව ලියාපදිංචි කළ ව්‍යාපාරික ආයතනයක් ලෙස ලියාපදිංචි කර නොමැත. එබැවින් සමාගම් ලියාපදිංචි අංකයක් හෝ සංස්ථාපිත නීතිමය නියෝජිතයින් නොමැත.',
            en: 'NexStock is currently not registered as a formal business entity or incorporated legal company. Accordingly, NexStock does not claim a corporate registration number or incorporated entity status.',
          },
        ],
        bullets: [
          { si: 'සන්නාම නාමය: NexStock', en: 'Brand Name: NexStock' },
          { si: 'හිමිකාරීත්වය: තනි පුද්ගල හිමිකාරීත්වය (Individual / Sole Owner)', en: 'Ownership: Individual / Sole Owner' },
          { si: 'ව්‍යාපාර ලියාපදිංචිය: ලියාපදිංචි කර නොමැත (Not Registered)', en: 'Business Registration: Not Registered' },
        ],
      },
      {
        heading: { si: '1.2 නිල සම්බන්ධතා තොරතුරු සහ ලිපිනය', en: '1.2 Contact Details & Address Disclosure' },
        paragraphs: [
          {
            si: 'NexStock ක්‍රියාකරුගේ භෞතික ව්‍යාපාර ලිපිනය ප්‍රසිද්ධියේ හෙළිදරව් කර නොමැත. සියලුම නීතිමය, පෞද්ගලිකත්ව සහ පාරිභෝගික සහාය සන්නිවේදන කටයුතු පහත නිල විද්‍යුත් තැපැල් ලිපිනය හරහා පවත්වනු ලැබේ.',
            en: 'A physical business postal address is not publicly disclosed. All legal notices, privacy inquiries, compliance requests, and customer support communications are handled via our official email address below.',
          },
        ],
        bullets: [
          { si: 'නීතිමය සම්බන්ධතා විද්‍යුත් තැපෑල: sadewbagya58@gmail.com', en: 'Legal Contact Email: sadewbagya58@gmail.com' },
          { si: 'පාරිභෝගික සහාය විද්‍යුත් තැපෑල: sadewbagya58@gmail.com', en: 'Customer Support Email: sadewbagya58@gmail.com' },
          { si: 'භෞතික ලිපිනය: ප්‍රසිද්ධ කර නොමැත (විශේෂිත නීතිමය අවශ්‍යතාවලදී විමසීම් සඳහා ඉහත විද්‍යුත් තැපෑල භාවිත කරන්න)', en: 'Physical Address: Not publicly disclosed (use the legal email above for formal notices)' },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 02 — SERVICE IDENTITY & SCOPE
  // =========================================================================
  {
    id: 'service-scope',
    sectionNumber: '02',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'සේවා අනන්‍යතාව සහ විෂය පථය', en: 'Service Identity & Scope' },
    summary: {
      si: 'වලාකුළු SaaS ආකෘතිය, සහාය දක්වන මොඩියුල, බලපත්‍ර කොන්දේසි, නඩත්තුව, තෙවන පාර්ශ්ව යැපීම් සහ Offline සීමාවන්.',
      en: 'Cloud multi-tenant SaaS model, supported business modules, software license, service changes, maintenance & third-party dependencies.',
    },
    relatedDocIds: ['business-identity', 'account-security', 'disclaimers-liability'],
    sections: [
      {
        heading: { si: '2.1 සේවා ආකෘතිය සහ මොඩියුල විෂය පථය', en: '2.1 Cloud Multi-Tenant SaaS Model & Module Scope' },
        paragraphs: [
          {
            si: 'NexStock යනු ගබඩා පාලනය හෝ POS වලට පමණක් සීමා නොවූ පුළුල් බහු-ව්‍යාපාර (Multi-Tenant) ව්‍යාපාර කළමනාකරණ SaaS වේදිකාවකි. එයට ව්‍යාපාර සහ ශාඛා කළමනාකරණය, කණ්ඩායම් හා පරිශීලක කළමනාකරණය, භූමිකා-පාදක ප්‍රවේශ පාලනය (RBAC), තොග සහ භාණ්ඩ කළමනාකරණය, මිලදී ගැනීම් (PO/GRN), විකුණුම්, POS, පාරිභෝගික හා ණය කළමනාකරණය, නාස්ති සටහන් (Waste Log), Smart Pricing, වාර්තා සහ විශ්ලේෂණ, මෙන්ම සක්‍රීය කළ විට සේවක හා වැටුප් කළමනාකරණය ඇතුළත් වේ.',
            en: 'NexStock is a broad multi-tenant cloud Business Management SaaS platform—not limited solely to Inventory or POS. Capabilities span Business & Branch Management, Team & Role-Based Access Control (RBAC), Inventory, Products & Categories, Purchasing, Sales, POS, Customer & Credit Management, Waste Log, Smart Pricing, Reports & Analytics, and optional Employee & Payroll modules where enabled.',
          },
          {
            si: 'සහය දක්වන වෙබ් බ්‍රව්සර් (PWA Mobile ඇතුළුව) සහ ලබා ගත හැකි යෙදුම් අතුරුමුහුණත් හරහා සේවාවට ප්‍රවේශ විය හැකිය. Offline ක්‍රියාකාරීත්වය ලබා දෙන්නේ තාක්ෂණිකව එය ක්‍රියාත්මක කර ඇති මොඩියුලවල පමණි (උදා: සහාය දක්වන POS Cash විකුණුම් සහ දේශීය ගබඩා පෝලිම්); උපාංගය නැවත අන්තර්ජාලයට සම්බන්ධ වූ පසු දත්ත සමමුහුර්ත කිරීම (Synchronization) අවශ්‍ය වේ. සියලුම මොඩියුල Offline ක්‍රියා කරන බවට පොරොන්දු නොවේ.',
            en: 'Access is provided through supported web/PWA and application interfaces. Offline operation is supported ONLY in modules where specifically implemented (e.g., local Cash POS and sync outbox via IndexedDB or SQLite where available), and server synchronization is required once connectivity returns. NexStock does not promise that all modules work offline.',
          },
        ],
      },
      {
        heading: { si: '2.2 මෘදුකාංග බලපත්‍රය', en: '2.2 Software License Grant' },
        paragraphs: [
          {
            si: 'අදාළ දායකත්ව හෝ නොමිලේ අත්හදා බැලීමේ කාලසීමාව තුළ, ඔබේ ව්‍යාපාරයේ අභ්‍යන්තර මෙහෙයුම් සඳහා පමණක් NexStock භාවිත කිරීමට සීමිත (Limited), අනන්‍ය නොවන (Non-exclusive), පැවරිය නොහැකි (Non-transferable), සහ උප-බලපත්‍ර දිය නොහැකි (Non-sublicensable) බලපත්‍රයක් ඔබට හිමි වේ. මෙම බලපත්‍රය මිලදී ගත් සැලසුම, පරිශීලක සීමා සහ ආයතනික සීමාවන්ට යටත් වේ.',
            en: 'Subject to payment and compliance with these terms, NexStock grants you a limited, non-exclusive, non-transferable, non-sublicensable right during your active trial or subscription period to access NexStock solely for your internal business operations within your purchased plan, user limits, and organizational quotas.',
          },
        ],
      },
      {
        heading: { si: '2.3 සේවා වෙනස්කම්, නඩත්තුව සහ තෙවන පාර්ශ්ව යැපීම්', en: '2.3 Service Changes, Availability & Third-Party Dependencies' },
        paragraphs: [
          {
            si: 'සංවර්ධන, ආරක්ෂක, නඩත්තු, මෙහෙයුම් හෝ ව්‍යාපාරික හේතූන් මත NexStock විසින් සේවා අංග යාවත්කාලීන කිරීම, වෙනස් කිරීම හෝ අත්හිටුවීම සිදු කළ හැකිය. ප්‍රායෝගික අවස්ථාවලදී සැලකිය යුතු වෙනස්කම් සඳහා සාධාරණ පූර්ව දැනුම්දීමක් ලබා දෙනු ලැබේ. හදිසි ආරක්ෂක හෝ තාක්ෂණික වෙනස්කම් පූර්ව දැනුම්දීමකින් තොරව සිදු විය හැක.',
            en: 'NexStock may update, modify, improve, or discontinue service components for legitimate engineering, security, maintenance, or operational reasons. Reasonable advance notice will be given for material changes where practicable, while urgent security or technical fixes may be deployed without prior notice.',
          },
          {
            si: 'සාධාරණ නඩත්තු ක්‍රියා පටිපාටි අනුගමනය කළද සේවා බාධා ඇති විය හැකි අතර කිසිදු ස්ථිර අඛණ්ඩ කාල (Uptime %) ප්‍රතිශතයක් හෝ බාධා රහිත ලබා ගැනීමක් සහතික නොකෙරේ. සේවාව බිඳ වැටුණහොත් එය යථා තත්ත්වයට පත් කිරීමට සාධාරණ උත්සාහයන් දරනු ඇත. තවද සේවාව සැපයීමට තෙවන පාර්ශ්ව වලාකුළු සහ සත්කාරක (Hosting/Auth/Database) සැපයුම්කරුවන් අවශ්‍ය වන අතර ඒවා කෙරෙහි NexStock හට සම්පූර්ණ පාලනයක් නොමැත. විශේෂාංග ලබා ගැනීම ඔබේ සැලසුම සහ සැබෑ නිකුතු තත්ත්වය මත රඳා පවතින අතර Beta විශේෂාංග වෙනස් වීමට හෝ ඉවත් වීමට ඉඩ ඇත.',
            en: 'While reasonable maintenance procedures are followed, service interruptions may occur and NexStock guarantees no specific uptime percentage or uninterrupted availability, though reasonable efforts will be made to restore service. Delivery depends on third-party infrastructure providers outside NexStock’s complete control. Feature availability depends on both your selected plan and actual implementation release status; Beta features are not guaranteed to remain stable or available.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 03 — ACCOUNT REGISTRATION, USERS & ACCOUNT SECURITY
  // =========================================================================
  {
    id: 'account-security',
    sectionNumber: '03',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'ගිණුම් ලියාපදිංචිය, පරිශීලකයින් සහ ආරක්ෂාව', en: 'Account Registration, Users & Account Security' },
    summary: {
      si: 'විවෘත ලියාපදිංචිය, හිමිකරු අධිකාරිය, තනි ගිණුම්, MFA නොමැති බව හෙළිදරව් කිරීම, අත්හිටුවීම් සහ අක්‍රියතා රැකවරණය.',
      en: 'Open registration, owner authority, individual user accounts, security disclosure (no MFA currently), suspension & account closure.',
    },
    relatedDocIds: ['service-scope', 'acceptable-use', 'account-deletion'],
    sections: [
      {
        heading: { si: '3.1 ලියාපදිංචිය සහ හිමිකරු අධිකාරිය', en: '3.1 Open Registration & Organizational Authority' },
        paragraphs: [
          {
            si: 'NexStock ලියාපදිංචිය විවෘත වන අතර ගිණුමක් සෑදීම සඳහා පොදු පූර්ව අවශ්‍යතාවයක් ලෙස විධිමත් රාජ්‍ය ව්‍යාපාර ලියාපදිංචියක් අනිවාර්ය නොවේ. කෙසේ වෙතත් නීතිමය, ආරක්ෂක හෝ මෙහෙයුම් හේතූන් මත සාධාරණ ලෙස අවශ්‍ය වූ විට තහවුරු කිරීමක් ඉල්ලා සිටිය හැක. දැනට වේදිකාව තුළ ස්වයංක්‍රීය අනන්‍යතා හෝ ව්‍යාපාර ලියාපදිංචි තහවුරු කිරීමේ පද්ධතියක් ක්‍රියාත්මක නොවන බව මෙයින් නිවැරදිව ප්‍රකාශ කෙරේ.',
            en: 'Registration is open and formal business registration is not a general prerequisite. Verification may be requested where reasonably necessary for legal, security, or operational reasons; NexStock does not currently operate an automated formal identity or government business verification system.',
          },
          {
            si: 'ව්‍යාපාරික ගිණුමේ ප්‍රධාන අධිකාරිය ව්‍යාපාර හිමිකරු (Business Owner) සතු වන අතර බලයලත් පරිපාලකයින් විසින් අදාළ පරිශීලකයින් සහ අවසර (Permissions) කළමනාකරණය කරනු ලැබේ. හිමිකාරීත්ව මාරු කිරීම සඳහා නිසි අනුමැතිය සහ තහවුරු කිරීම අවශ්‍ය වේ.',
            en: 'The Business Owner holds primary authority over the organization account, while authorized administrators manage staff users and permissions. Ownership transfer requires proper authorization and verification.',
          },
        ],
      },
      {
        heading: { si: '3.2 තනි පරිශීලක ගිණුම් සහ ආරක්ෂක වගකීම්', en: '3.2 Individual Accounts, Shared Credentials & Security' },
        paragraphs: [
          {
            si: 'සෑම පරිශීලකයෙකුටම තනි ගිණුමක් තිබීම සම්මතය වන අතර පොදු ක්‍රමවේදයක් ලෙස මුරපද හෝ ගිණුම් හුවමාරු කර ගැනීම (Shared credentials) තහනම් වේ. පරිශීලකයින් තම මුරපද සහ ප්‍රවේශ උපාංග ආරක්ෂා කර ගත යුතු අතර අනවසර ප්‍රවේශයක් සැක කළ වහාම sadewbagya58@gmail.com වෙත දැනුම් දිය යුතුය.',
            en: 'Individual user accounts are mandatory and sharing login credentials is prohibited as a standard practice. Users must protect their passwords and devices and promptly report any suspected unauthorized access to sadewbagya58@gmail.com. Business administrators must assign appropriate permissions and revoke access promptly when staff depart.',
          },
          {
            si: 'වැදගත් හෙළිදරව්ව: සාමාන්‍ය ව්‍යාපාරික පරිශීලක ගිණුම් සඳහා Multi-Factor Authentication (MFA) දැනට ලබා ගත නොහැක (MFA පවතින්නේ අභ්‍යන්තර Platform Admin කොන්සෝලය සඳහා පමණි). එබැවින් සාමාන්‍ය පරිශීලකයින් සඳහා MFA විශේෂාංගයක් පවතින බවට ප්‍රචාරණය හෝ පොරොන්දු නොකෙරේ. NexStock හි නීතිමය හා ආරක්ෂක වගකීම් ඉවත් නොකර, අදාළ නීතියට යටත්ව පරිශීලකයින් තම බලයලත් ගිණුම් හරහා සිදු කරන ක්‍රියාකාරකම් සඳහා වගකියනු ඇත.',
            en: 'Important Disclosure: Multi-Factor Authentication (MFA) is NOT currently available for customer tenant user accounts (TOTP MFA exists only for internal Platform Admin operations). NexStock preserves its own lawful security obligations while users remain accountable for actions performed through their authorized accounts subject to applicable law.',
          },
        ],
      },
      {
        heading: { si: '3.3 අත්හිටුවීම, අවසන් කිරීම, අක්‍රියතාව සහ ගිණුම් වැසීම', en: '3.3 Suspension, Inactivity & Account Closure' },
        paragraphs: [
          {
            si: 'කොන්දේසි උල්ලංඝනය, ආරක්ෂක සිදුවීම්, වංචා, නීතිවිරෝධී ක්‍රියා, ගෙවීම් ගැටලු හෝ අනිසි භාවිතයන් වැනි සාධාරණ අවස්ථාවලදී NexStock විසින් ගිණුම් විමර්ශනය කිරීම, සීමා කිරීම, අත්හිටුවීම හෝ අවසන් කිරීම සිදු කළ හැක. ප්‍රායෝගික අවස්ථාවලදී පූර්ව දැනුම්දීමක් දෙනු ලබන අතර හදිසි අවස්ථාවලදී ක්ෂණික පියවර ගත හැක. පරිශීලකයින්ට පාරිභෝගික සහාය හරහා සමාලෝචන හෝ අභියාචනා ඉදිරිපත් කළ හැක (ආපසු හැරවීම සහතික නොකෙරේ).',
            en: 'NexStock may investigate, restrict, suspend, or terminate accounts when reasonably required for terms violations, security incidents, fraud, unlawful conduct, payment issues, or platform misuse. Notice is generally given where practicable, though urgent incidents may require immediate action. Affected users may request a support review or appeal via sadewbagya58@gmail.com without guarantee of reversal.',
          },
          {
            si: 'අක්‍රියතාව (Inactivity) පමණක් හේතු කරගෙන ගිණුමක් අත්හිටුවීම හෝ අවසන් කිරීම සිදු නොකෙරේ. තවද ගිණුමක් වැසීම (Account closure) සහ දත්ත සම්පූර්ණයෙන් මැකීම (Data deletion) වෙන වෙනම ක්‍රියාවලි දෙකක් ලෙස සලකනු ලබන අතර ක්ෂණික ස්ථිර මැකීමක් සහතික නොකෙරේ.',
            en: 'No account will be suspended or terminated solely due to inactivity. Account closure requests require proper owner/user authorization and are handled separately from permanent data deletion subject to retention and backup cycles.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 04 — SUBSCRIPTION PLANS, BILLING & PAYMENTS (Full Terms Binding)
  // =========================================================================
  {
    id: 'subscription-payments-terms',
    sectionNumber: '04',
    category: 'general',
    consentDocumentType: 'TERMS_OF_SERVICE',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'දායකත්ව සැලසුම්, බිල්පත්කරණය සහ ගෙවීම් (සේවා කොන්දේසි)', en: 'Subscription Plans, Billing & Payments (Terms)' },
    summary: {
      si: 'ශ්‍රී ලංකා සහ ජාත්‍යන්තර මිල ගණන්, දින 30 නොමිලේ අත්හදා බැලීම, බැංකු හුවමාරු ක්‍රියාවලිය, දින 7 සහන කාලය සහ දින 90 දත්ත රැකවරණය.',
      en: 'Binding Sri Lanka & International plan pricing, 30-day free trial, manual bank transfer workflow, 7-day grace period, refunds & 90-day post-expiry access.',
    },
    relatedDocIds: ['subscription-payment-disclosure', 'account-deletion', 'disclaimers-liability'],
    sections: [
      {
        heading: { si: '4.1 දායකත්ව සැලසුම්, මිල ගණන් සහ බිල්පත් කාලසීමා', en: '4.1 Subscription Plans, Pricing & Billing Periods' },
        paragraphs: [
          {
            si: 'NexStock මාසික (Monthly) සහ වාර්ෂික (Annual — 15% වට්ටමක් සහිතව) බිල්පත් කාලසීමා පිරිනමයි. ශ්‍රී ලංකාව සඳහා මුදල් ඒකකය LKR වන අතර ජාත්‍යන්තර පාරිභෝගිකයින් සඳහා මුදල් ඒකකය USD වේ.',
            en: 'NexStock offers Monthly subscriptions and Annual subscriptions with a 15% annual discount. Billing operates in LKR for Sri Lanka and USD for international customers. Enterprise plans are quotation-based.',
          },
        ],
        bullets: [
          { si: 'ශ්‍රී ලංකාව (LKR / මසකට): Starter — LKR 2,490 | Growth — LKR 4,990 | Scale — LKR 9,990 | Enterprise — LKR 19,990 සිට (මිල ගණන් කැඳවීම් මත)', en: 'Sri Lanka (LKR / month): Starter LKR 2,490 | Growth LKR 4,990 | Scale LKR 9,990 | Enterprise From LKR 19,990 (quotation-based)' },
          { si: 'ජාත්‍යන්තර (USD / මසකට): Starter — USD 19 | Growth — USD 39 | Scale — USD 79 | Enterprise — USD 199 සිට (මිල ගණන් කැඳවීම් මත)', en: 'International (USD / month): Starter USD 19 | Growth USD 39 | Scale USD 79 | Enterprise From USD 199 (quotation-based)' },
          { si: 'අතිරේක ශාඛා (Add-On මසකට): Starter LKR 1,200 / USD 8 | Growth LKR 1,750 / USD 12 | Scale LKR 2,000 / USD 15', en: 'Additional Branch Add-On (monthly): Starter LKR 1,200 / USD 8 | Growth LKR 1,750 / USD 12 | Scale LKR 2,000 / USD 15' },
        ],
      },
      {
        heading: { si: '4.2 දින 30 නොමිලේ අත්හදා බැලීම (Free Trial)', en: '4.2 30-Day Free Trial Policy' },
        paragraphs: [
          {
            si: 'සුදුසුකම් ලබන නව ව්‍යාපාර සඳහා එක් ව්‍යාපාරයකට එක් වරක් දින 30ක නොමිලේ අත්හදා බැලීමක් හිමි වේ. මෙය තෝරාගත් සැලසුමේ පවතින විශේෂාංග සහ සීමාවන්ට ප්‍රවේශය ලබා දේ. අත්හදා බැලීම ආරම්භ කිරීමට ගෙවීමක් අවශ්‍ය නොවන අතර, අත්හදා බැලීමේ කාලය තුළ කිසිදු අය කිරීමක් හෝ කල් ඉකුත් වූ පසු ස්වයංක්‍රීය අය කිරීමක් සිදු නොවේ. කල් ඉකුත් වූ පසු, ගෙවූ දායකත්වයක් තහවුරු කර සක්‍රීය කරන තෙක් ගෙවන විශේෂාංග සීමා කෙරේ.',
            en: 'Eligible new businesses receive a one-time 30-day free trial per business granting access to available features and limits of the selected plan. No payment details are required to start, no charges apply during the trial, and no automatic charge occurs upon expiry. After expiry, paid capabilities may be restricted until a paid subscription is verified and activated.',
          },
        ],
      },
      {
        heading: { si: '4.3 බැංකු හුවමාරු ගෙවීම් ක්‍රියාවලිය සහ අතින් අලුත් කිරීම', en: '4.3 Bank Transfer Workflow & Manual Renewal' },
        paragraphs: [
          {
            si: 'දැනට ස්ථාපිත ගෙවීම් ක්‍රමය බැංකු හුවමාරුව (Bank Transfer) පමණි. ක්‍රියාවලිය මෙසේය: (1) පාරිභෝගිකයා සැලසුමක් තෝරයි; (2) බැංකු හුවමාරු උපදෙස් ලැබේ; (3) පාරිභෝගිකයා මුදල් ගෙවයි; (4) රිසිට්පත හෝ ගෙවීම් යොමු අංකය ඉදිරිපත් කරයි; (5) ගෙවීම තහවුරු කිරීම සඳහා පොරොත්තුවෙන් පවතී; (6) බලයලත් පරිපාලකයෙකු ස්වාධීනව ගෙවීම තහවුරු කරයි; (7) සාර්ථක තහවුරු කිරීමෙන් පසු දායකත්වය සක්‍රීය වේ.',
            en: 'Bank transfer is the established payment method. The workflow is: select plan -> receive transfer instructions -> transfer payment -> submit slip/reference -> pending verification -> independent administrator verification -> activation upon verified settlement. Uploading a receipt slip alone does NOT confirm payment, and no fixed verification SLA turnaround time is promised.',
          },
          {
            si: 'සියලු අලුත් කිරීම් අතින් (Manual Renewal) සිදු කළ යුතු අතර ස්වයංක්‍රීය පුනරාවර්තන අය කිරීම් ක්‍රියාත්මක නොවේ. දායකත්වය කල් ඉකුත් වීමෙන් පසු දින හතක (7-day) සහන කාලයක් (Grace period) හිමි වන අතර ඉන්පසු ගෙවූ ප්‍රවේශය සීමා කළ හැක. සක්‍රීය කිරීමෙන් පසු නැවත ක්‍රියාත්මක කිරීම (Reactivation) සඳහා හිඟ මුදල් නිරවුල් කර නව ගෙවීම තහවුරු කිරීම අවශ්‍ය වේ.',
            en: 'Renewals are manual; no automatic recurring charges are implemented or promised. A 7-day grace period applies after subscription expiry before paid write access is restricted. Reactivation requires settling outstanding balances and verifying the new payment.',
          },
        ],
      },
      {
        heading: { si: '4.4 මිල වෙනස්කම්, වැඩි/අඩු ගෙවීම්, ආපසු ගෙවීම්, අවලංගු කිරීම සහ දින 90 දත්ත ප්‍රවේශය', en: '4.4 Price Changes, Refunds, Cancellation & 90-Day Post-Expiry Data Access' },
        paragraphs: [
          {
            si: 'මිල වෙනස්කම් සඳහා සාධාරණ පූර්ව දැනුම්දීමක් ලබා දෙන අතර නව මිල ගණන් අදාළ වන්නේ ඊළඟ බිල්පත් වාරයට පමණි (පෙර ගෙවූ කාලසීමා සඳහා පසුගාමීව අදාළ නොවේ). අඩු ගෙවීමකදී ඉතිරි මුදල ගෙවිය යුතු අතර, වැඩි ගෙවීම් සාධාරණ ලෙස ගිණුම් බැර හෝ ආපසු ගෙවීම් මගින් නිරවුල් කෙරේ. වලංගු නොවන සාක්ෂි ප්‍රතික්ෂේප කළ හැකි අතර නිවැරදි සාක්ෂි නැවත ඉදිරිපත් කරන ලෙස ඉල්ලා සිටිය හැක.',
            en: 'Price updates carry reasonable advance notice and apply only from the next billing period without retroactive repricing. Underpayments must be settled; verified overpayments are resolved reasonably via account credit or refund. Unverifiable payment evidence may be rejected for resubmission.',
          },
          {
            si: 'දායකත්වය සක්‍රීය කිරීමෙන් පසු ගෙවීම් සාමාන්‍යයෙන් ආපසු නොගෙවනු ලැබේ (Non-refundable). කෙසේ වෙතත් ද්විත්ව ගෙවීම්, තහවුරු කළ වැඩි ගෙවීම්, වැරදි අය කිරීම් සහ නීතියෙන් අනිවාර්ය වන අවස්ථා ව්‍යතිරේක ලෙස සලකන අතර අනිවාර්ය ව්‍යවස්ථාපිත පාරිභෝගික අයිතිවාසිකම් සුරැකේ. අවලංගු කිරීම් වත්මන් ගෙවූ කාලසීමාව අවසානයේ සිට ක්‍රියාත්මක වන අතර ස්වයංක්‍රීය ආපසු ගෙවීමක් සිදු නොවේ; ක්‍රියාත්මක වූ පසු නව අලුත් කිරීමක් සිදු නොවේ.',
            en: 'Payments are generally non-refundable after activation, except for duplicate payments, verified overpayments, erroneous charges, or where required by mandatory statutory consumer law. Cancellations apply at current-period end without automatic refund and prevent future renewals.',
          },
          {
            si: 'දායකත්වය කල් ඉකුත් වීමෙන් පසු පාරිභෝගික දත්ත ක්ෂණිකව මකා දමනු නොලැබේ. දින 90ක් සඳහා කියවීමට පමණක් (Read-only) ප්‍රවේශය සහ සහාය දක්වන දත්ත අපනයනය (Export) ලබා දේ. දින 90ට පසු සාමාන්‍ය පාරිභෝගික ප්‍රවේශය අවසන් වුවද දින 90 කාලය අවසන් වූ පමණින් දත්ත ස්වයංක්‍රීයව මැකී නොයයි (ප්‍රවේශ හෝ දත්ත ඉල්ලීම් නීතිමය, තාක්ෂණික සහ රඳවා ගැනීමේ සීමාවන්ට යටත් වේ). Upgrade තහවුරු කිරීමෙන් පසු ක්‍රියාත්මක වන අතර Downgrade ඊළඟ වාරයේ ක්‍රියාත්මක වේ; වාරය මැද වෙනස්කම් සඳහා සමානුපාතික (Prorated) ගණනය කිරීම් භාවිත කෙරේ. සැලසුම් සීමා ළඟා වන විට දැනුම්දීම් ලබා දෙන අතර සාර්ථක ගෙවීම් සඳහා රිසිට්පත් සහ අදාළ බදු/ගාස්තු ගෙවීමට පෙර පෙන්වනු ලැබේ.',
            en: 'After expiry, customer data is never immediately deleted: a 90-day read-only and supported export period is provided. Normal access ends after 90 days, though expiry of the 90-day window alone does not trigger automatic deletion; post-expiry requests remain subject to legal, technical, security, and retention rules. Upgrades take effect on payment verification; downgrades apply next cycle using reasonable prorated calculations. Plan limit alerts, payment receipts, and pre-payment tax/fee breakdowns are provided.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 05 — DATA OWNERSHIP & PRIVACY
  // =========================================================================
  {
    id: 'data-ownership-privacy',
    sectionNumber: '05',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'දත්ත හිමිකාරීත්වය සහ පෞද්ගලිකත්වය', en: 'Data Ownership & Privacy Governance' },
    summary: {
      si: 'පාරිභෝගික ව්‍යාපාර දත්තවල අයිතිය, සීමිත සැකසුම් අයිතිවාසිකම්, දත්ත විකිණීම තහනම් කිරීම සහ පාරිභෝගික වගකීම්.',
      en: 'Customer business data ownership, strictly limited processing rights, zero ad-sale guarantee & customer data responsibilities.',
    },
    relatedDocIds: ['privacy-policy', 'account-deletion', 'acceptable-use'],
    sections: [
      {
        heading: { si: '5.1 දත්ත අයිතිය සහ සීමිත සැකසුම් අරමුණු', en: '5.1 Customer Data Ownership & Processing Scope' },
        paragraphs: [
          {
            si: 'ඔබ NexStock තුළට ඇතුළත් කරන හෝ ගබඩා කරන සියලුම ව්‍යාපාරික දත්තවල (Customer Business Data) සම්පූර්ණ හිමිකාරීත්වය ඔබ සතුය. වේදිකාව තුළ දත්ත ගබඩා කළ පමණින් NexStock එම දත්තවල හිමිකරු බවට පත් නොවේ.',
            en: 'Customer Business Data remains solely owned by you. NexStock never becomes the owner of your records merely because they are hosted on the platform.',
          },
          {
            si: 'NexStock හට පාරිභෝගික දත්ත සැකසීමට අයිතිය ඇත්තේ සේවාව සැපයීම, වේදිකාව ක්‍රියාත්මක කිරීම, ගිණුම් කළමනාකරණය, ආරක්ෂාව, දෝෂ නිරාකරණය, පාරිභෝගික සහාය, උපස්ථ (Backups), නීතිමය අනුකූලතාව සහ කොන්දේසි බලාත්මක කිරීම සඳහා සාධාරණ ලෙස අවශ්‍ය ප්‍රමාණයට පමණි. පාරිභෝගික ව්‍යාපාර දත්ත වෙළඳ දැන්වීම් සඳහා භාවිත කිරීම හෝ දැන්වීම්කරුවන්ට විකිණීම කිසිසේත්ම සිදු නොකෙරේ.',
            en: 'NexStock processes Customer Data only as reasonably required for service delivery, platform operations, account administration, security, troubleshooting, customer support, backups, legal compliance, and terms enforcement. NexStock never uses Customer Business Data for advertising or sells it to advertisers.',
          },
        ],
      },
      {
        heading: { si: '5.2 ආරක්ෂාව, තෙවන පාර්ශ්ව සැකසීම සහ පාරිභෝගික වගකීම්', en: '5.2 Safeguards, Sub-Processors, Legal Disclosures & Customer Duties' },
        paragraphs: [
          {
            si: 'සේවාව සැපයීමට අවශ්‍ය තෙවන පාර්ශ්ව යටිතල පහසුකම් සැපයුම්කරුවන් සුදුසු ආරක්ෂක පියවර යටතේ භාවිත කරන අතර අදාළ නීතිය අනුව නීත්‍යානුකූල හෙළිදරව් කිරීම් සිදු විය හැක. PostgreSQL Row-Level Security (RLS) හා සංකේතනය වැනි සාධාරණ තාක්ෂණික සහ ආයතනික ආරක්ෂක පියවර යොදවා ඇතත් කිසිදු අනවසර සිදුවීමක් කිසිදා සිදු නොවන බවට නිරපේක්ෂ ආරක්ෂාවක් සහතික නොකෙරේ. ආරක්ෂක කඩකිරීම් තක්සේරු කිරීම, අවම කිරීම සහ දැනුම්දීම අදාළ නීති අනුව සිදු කෙරේ.',
            en: 'Necessary third-party infrastructure sub-processors operate under appropriate safeguards; legal disclosures occur where compelled by law. Reasonable technical safeguards (such as PostgreSQL RLS, scoped JWTs, and HTTPS transport) are maintained without promising absolute immunity from security incidents. Breach assessment and notification follow applicable legal requirements.',
          },
          {
            si: 'දත්ත නීත්‍යානුකූලව රැස් කිරීම, සේවක/පාරිභෝගික කැමැත්ත ලබා ගැනීම, ඇතුළත් කරන දත්තවල නිරවද්‍යතාව සහ පද්ධතියට ඇතුළත් කරන පුද්ගලික තොරතුරු සම්බන්ධ තීරණ පාරිභෝගිකයාගේ වගකීම වේ.',
            en: 'Customers remain responsible for lawful data collection, obtaining required consents, data accuracy, business record legitimacy, and privacy decisions regarding personal data uploaded to NexStock.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 06 — ACCEPTABLE USE POLICY
  // =========================================================================
  {
    id: 'acceptable-use',
    sectionNumber: '06',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'පිළිගත හැකි භාවිත ප්‍රතිපත්තිය (AUP)', en: 'Acceptable Use Policy' },
    summary: {
      si: 'වේදිකාව තුළ තහනම් කර ඇති නීතිවිරෝධී, වංචනික හා අනවසර තාක්ෂණික ක්‍රියාකාරකම් සහ උල්ලංඝන පියවර.',
      en: 'Prohibited unlawful, fraudulent, abusive & technical activities, enforcement & notice standards.',
    },
    relatedDocIds: ['account-security', 'intellectual-property', 'data-ownership-privacy'],
    sections: [
      {
        heading: { si: '6.1 තහනම් කරන ලද ක්‍රියාකාරකම්', en: '6.1 Prohibited Conduct' },
        paragraphs: [
          {
            si: 'NexStock භාවිතා කරන සෑම පරිශීලකයෙකුම පහත සඳහන් තහනම් ක්‍රියාවලින් වැළකී සිටිය යුතුය:',
            en: 'All users accessing NexStock are strictly prohibited from engaging in or enabling:',
          },
        ],
        bullets: [
          { si: 'නීතිවිරෝධී ක්‍රියාකාරකම්, වංචනික ගනුදෙනු සහ හිතාමතාම අසත්‍ය හෝ නොමඟ යවන ව්‍යාපාරික වාර්තා ඇතුළත් කිරීම.', en: 'Unlawful activity, fraudulent transactions, or deliberately falsified/misleading business records.' },
          { si: 'අනවසර පද්ධති ප්‍රවේශය, ගිණුම් හා මුරපද බෙදා ගැනීම, අනවසර ආරක්ෂක පරීක්ෂණ හෝ ප්‍රහාර (Penetration tests / attacks), සහ අනිෂ්ට මෘදුකාංග (Malware) පැතිරවීම.', en: 'Unauthorized system access, credential sharing, unauthorized security testing or cyberattacks, and malware/malicious code.' },
          { si: 'අනවසර දත්ත සූරා ගැනීම (Scraping/automation), අනවසර Reverse Engineering, සහ බුද්ධිමය දේපළ අයිතිවාසිකම් උල්ලංඝනය කිරීම.', en: 'Unauthorized scraping/automation, unauthorized reverse engineering, and intellectual property infringement.' },
          { si: 'පුද්ගලික තොරතුරු අනිසි ලෙස භාවිත කිරීම, අනෙකුත් පාරිභෝගිකයින්ට හෝ ව්‍යාපාරවලට බාධා කිරීම, හානිකර හෝ අපවාදාත්මක අන්තර්ගතයන්, සහ සම්පත් අපයෝජනය (Resource abuse).', en: 'Misuse of personal information, interference with other tenants, harmful/abusive content, and platform resource abuse.' },
          { si: 'අනවසර නැවත විකිණීම හෝ බෙදා හැරීම (Resale/redistribution) සහ පද්ධතියට බාධා කරන අනවසර අනුකලනයන් (Integrations).', en: 'Unauthorized resale or redistribution, and unauthorized third-party integrations or system interference.' },
        ],
      },
      {
        heading: { si: '6.2 විමර්ශන සහ බලාත්මක කිරීම', en: '6.2 Enforcement & Lawful Rights' },
        paragraphs: [
          {
            si: 'උල්ලංඝනයක් සාධාරණ ලෙස තහවුරු වන විට NexStock විසින් විමර්ශනය, සාධාරණ ප්‍රවේශ සීමා, අත්හිටුවීම හෝ අවසන් කිරීම සිදු කළ හැක. ප්‍රායෝගික අවස්ථාවලදී පූර්ව දැනුම්දීමක් දෙනු ලැබේ; අදාළ නීතිමය අයිතිවාසිකම් සහ ව්‍යතිරේක සුරැකේ.',
            en: 'Where justified, NexStock may investigate, apply reasonable access restrictions, suspend, or terminate offending accounts, giving notice where practicable while preserving lawful rights and exceptions.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 07 — INTELLECTUAL PROPERTY RIGHTS
  // =========================================================================
  {
    id: 'intellectual-property',
    sectionNumber: '07',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'බුද්ධිමය දේපළ අයිතිවාසිකම් (IP)', en: 'Intellectual Property Rights' },
    summary: {
      si: 'NexStock මෘදුකාංග අයිතිය, පාරිභෝගික දත්ත හිමිකම, සීමා, ප්‍රතිපෝෂණ (Feedback) සහ තෙවන පාර්ශ්ව විවෘත-මූලාශ්‍ර බලපත්‍ර.',
      en: 'NexStock platform IP vs customer data ownership, restrictions, feedback rules, OSS licenses & IP complaints.',
    },
    relatedDocIds: ['service-scope', 'acceptable-use', 'data-ownership-privacy'],
    sections: [
      {
        heading: { si: '7.1 NexStock හි සහ පාරිභෝගිකයාගේ බුද්ධිමය දේපළ', en: '7.1 Platform IP vs Customer Property' },
        paragraphs: [
          {
            si: 'අදාළ හිමිකාරීත්ව හෝ බලපත්‍ර විධිවිධාන මත පදනම්ව, මෘදුකාංග, මූලාශ්‍ර කේතය, පද්ධති ගෘහනිර්මාණ ශිල්පය (Architecture), දත්ත සමුදා සැකැස්ම, UI/දෘශ්‍ය අංග, සන්නාම, ලේඛන සහ හිමිකාර කාර්ය ප්‍රවාහයන් ඒවායේ නීත්‍යානුකූල හිමිකරුවන් සතුව පවතී. තෙවන පාර්ශ්ව හෝ විවෘත-මූලාශ්‍ර (Open-Source) ද්‍රව්‍යවල හිමිකම NexStock විසින් ප්‍රකාශ නොකරන අතර අදාළ බලපත්‍ර කොන්දේසිවලට ගරු කෙරේ.',
            en: 'Software, source code, architecture, database schema, UI elements, branding, documentation, and proprietary workflows remain with their respective lawful owners. Third-party and open-source components remain governed by their applicable licenses without NexStock claiming ownership over third-party code.',
          },
          {
            si: 'පාරිභෝගික දත්ත පාරිභෝගිකයාගේම දේපළ ලෙස පවතින අතර සේවාව සැපයීමට අවශ්‍ය සීමිත සැකසුම් අයිතිවාසිකම් පමණක් NexStock හට හිමි වේ. සේවා වැඩිදියුණු කිරීමට සාමාන්‍ය නිෂ්පාදන ප්‍රතිපෝෂණ (Feedback) භාවිත කළ හැකි නමුත් ප්‍රතිපෝෂණ ලබා දුන් පමණින් පාරිභෝගික රහස්‍ය දත්ත හෝ පාරිභෝගික-සතු IP හිමිකම මාරු නොවේ.',
            en: 'Customer Data remains customer property. NexStock may use general product feedback to improve services, provided submitting feedback never transfers customer confidential information or customer-owned intellectual property.',
          },
        ],
      },
      {
        heading: { si: '7.2 සීමා සහ IP පැමිණිලි', en: '7.2 Restrictions & IP Complaints' },
        paragraphs: [
          {
            si: 'අනවසර පිටපත් කිරීම, නැවත බෙදා හැරීම, වෙනස් කිරීම, Reverse Engineering, වාණිජමය නැවත විකිණීම සහ සන්නාම අනිසි භාවිතය සීමා කෙරේ (නීතියෙන් ඉවත් කළ නොහැකි අයිතිවාසිකම් සුරැකේ). බුද්ධිමය දේපළ පැමිණිලි sadewbagya58@gmail.com වෙත යොමු කළ හැකිය.',
            en: 'Unauthorized copying, redistribution, modification, reverse engineering, commercial resale, and brand misuse are prohibited subject to non-waivable statutory rights. Report IP complaints to sadewbagya58@gmail.com.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 08 — DISCLAIMERS & LIMITATION OF LIABILITY
  // =========================================================================
  {
    id: 'disclaimers-liability',
    sectionNumber: '08',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'වගකීම් ප්‍රතික්ෂේප කිරීම් සහ වගකීම් සීමා කිරීම', en: 'Disclaimers & Limitation of Liability' },
    summary: {
      si: 'සේවා ලබා ගැනීමේ සීමා, ව්‍යාපාරික තීරණ, උපස්ථ, Offline සමමුහුර්තකරණය සහ මාස 12 යෝජිත වගකීම් සීමාව.',
      en: 'Availability disclaimers, data/backup duties, non-advisory notice & proposed 12-month liability cap (Sri Lankan legal review required).',
    },
    relatedDocIds: ['service-scope', 'subscription-payments-terms', 'governing-law'],
    sections: [
      {
        heading: { si: '8.1 සේවා, දත්ත නිරවද්‍යතාව සහ උපස්ථ සීමාවන්', en: '8.1 Service, Data, Offline & Professional Advice Disclaimers' },
        paragraphs: [
          {
            si: 'බාධා රහිත සේවාවක්, දෝෂ-රහිත ක්‍රියාකාරීත්වයක් හෝ Uptime % සහතිකයක් ලබා නොදේ. පාරිභෝගිකයා ඇතුළත් කළ දත්තවල දෝෂ තිබිය හැකි බැවින් වැදගත් වාර්තා සහ ප්‍රතිදාන පරීක්ෂා කර තහවුරු කර ගැනීම පාරිභෝගිකයාගේ වගකීම වේ. වාර්තා, ගණනය කිරීම් සහ යෝජනා (උදා: Smart Pricing) මත ගනු ලබන ව්‍යාපාරික තීරණ සඳහා පාරිභෝගිකයා වගකිව යුතුය. NexStock යනු නීති, ගිණුම්කරණ, බදු හෝ මූල්‍ය උපදේශන සඳහා ආදේශකයක් නොවේ.',
            en: 'NexStock provides no guarantee of uninterrupted uptime or error-free operation. Customers must verify important inputs and outputs and remain responsible for business decisions derived from reports or pricing suggestions. NexStock is not legal, accounting, tax, or financial advice.',
          },
          {
            si: 'උපස්ථ (Backups) සහ ප්‍රතිසාධනය සීමාවන්ට යටත් වන අතර දෝෂ-රහිත පූර්ණ උපස්ථ ප්‍රතිසාධනයක් පොරොන්දු නොවේ; වැදගත් තොරතුරු වරින් වර Export කර තබා ගැනීම නිර්දේශ කෙරේ. Offline මොඩියුලවලදී සම්බන්ධතා ගැටලු හේතුවෙන් සමමුහුර්තකරණ ප්‍රමාද හෝ ගැටුම් ඇති විය හැක.',
            en: 'Backups carry operational limitations and perfect recovery is not guaranteed; customers are encouraged to export critical records periodically. Offline sync timing depends on connectivity and may experience conflict quarantine when reconnecting.',
          },
        ],
      },
      {
        heading: { si: '8.2 වගකීම් සීමාව සහ නීතිමය සමාලෝචන අවශ්‍යතාව', en: '8.2 Limitation of Liability & Legal Review Notice' },
        paragraphs: [
          {
            si: 'නීතියෙන් ඉඩ දෙන ප්‍රමාණයට වක්‍ර හා අනුෂංගික පාඩු (Indirect & consequential losses) බැහැර කෙරේ. ගිවිසුම්ගත යෝජිත වගකීම් සීමාව වන්නේ අදාළ සිදුවීමට පෙර මාස 12 තුළ පාරිභෝගිකයා විසින් ගෙවන ලද මුළු දායකත්ව ගාස්තු ප්‍රමාණයයි. කෙසේ වෙතත් වංචා, හිතාමතා සිදු කරන වැරදි සහ නීතියෙන් බැහැර කළ නොහැකි අනිවාර්ය ව්‍යවස්ථාපිත අයිතිවාසිකම් මෙම සීමාවෙන් ඉවත් නොකෙරේ.',
            en: 'To the extent permitted by law, indirect and consequential losses are excluded. NexStock’s proposed aggregate contractual liability cap is limited to total subscription fees actually paid by the customer during the preceding 12 months. Mandatory non-waivable statutory rights and liabilities for fraud or intentional misconduct remain unaffected.',
          },
        ],
        legalReviewNote: {
          si: '[නීතිමය සමාලෝචනය අවශ්‍යයි — ශ්‍රී ලංකා නීතිඥ උපදෙස්]: මාස 12 ගෙවූ දායකත්ව ගාස්තු සීමාව (Liability Cap) සහ බැහැර කිරීම් සියලුම ශ්‍රී ලංකා සහ විදේශීය පාරිභෝගික නීති යටතේ සර්වව්‍යාපීව බලාත්මක කළ හැකි බව තහවුරු නොවන අතර, ප්‍රකාශයට පෙර ශ්‍රී ලාංකික නීති වෘත්තිකයෙකු විසින් සමාලෝචනය කළ යුතුය.',
          en: '[LEGAL REVIEW REQUIRED — Sri Lankan Counsel Review Needed]: The proposed 12-month fee liability cap and consequential damages exclusion require formal verification by a qualified Sri Lankan lawyer prior to commercial reliance and are not claimed universally enforceable across jurisdictions.',
        },
      },
    ],
  },

  // =========================================================================
  // SECTION 09 — PRIVACY POLICY
  // =========================================================================
  {
    id: 'privacy-policy',
    sectionNumber: '09',
    category: 'privacy',
    consentDocumentType: 'PRIVACY_POLICY',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'පෞද්ගලිකත්ව ප්‍රතිපත්තිය (Privacy Policy)', en: 'Privacy Policy' },
    summary: {
      si: 'වෙබ්, Android / PWA යෙදුම සහ වලාකුළු සේවා හරහා රැස් කරන දත්ත, අරමුණු, අවසර, රඳවා ගැනීම සහ ඔබේ අයිතිවාසිකම්.',
      en: 'Comprehensive Privacy Policy covering NexStock Web, Android/PWA runtime, cloud services, permissions, retention & user rights.',
    },
    relatedDocIds: ['account-deletion', 'google-play-data-safety', 'web-cookie-notice'],
    sections: [
      {
        heading: { si: '9.1 විෂය පථය සහ රැස් කරන තොරතුරු වර්ග', en: '9.1 Scope & Categories of Information Processed' },
        paragraphs: [
          {
            si: 'මෙම පෞද්ගලිකත්ව ප්‍රතිපත්තිය NexStock Web යෙදුම, NexStock Android / ජංගම යෙදුම් අතුරුමුහුණත, වලාකුළු API සේවා, පාරිභෝගික සහාය සහ භාවිත කරන අනුකලනයන් සඳහා අදාළ වේ.',
            en: 'This Privacy Policy applies to the NexStock Web Application, NexStock Android / Mobile Application experience, cloud API services, customer support, and supported integrations.',
          },
        ],
        bullets: [
          { si: 'ගිණුම් හා ලියාපදිංචි තොරතුරු: සම්පූර්ණ නම, විද්‍යුත් තැපැල් ලිපිනය, සහ ලබා දී ඇත්නම් දුරකථන අංකය.', en: 'Account & Registration Info: Full name, email address, and phone number where provided.' },
          { si: 'ව්‍යාපාර, ශාඛා, භූමිකා හා අවසර තොරතුරු, සහ ව්‍යාපාරික/මෙහෙයුම් වාර්තා (භාණ්ඩ, POS විකුණුම්, තොග, වියදම්).', en: 'Business & branch structure, roles/permissions, and operational records (inventory, POS sales, expenses).' },
          { si: 'පාරිභෝගික හා සේවක වාර්තා (ණය කළමනාකරණය හෝ HRM සක්‍රීය කර ඇති විට පමණක්).', en: 'Customer and employee records where Customer Credit or HRM modules are used.' },
          { si: 'දායකත්ව හා ගෙවීම් තොරතුරු (බැංකු හුවමාරු යොමු අංක සහ උඩුගත කළ ගෙවීම් ස්ලිප් ගොනු).', en: 'Subscription invoices, bank transfer references, and uploaded payment proof documents.' },
          { si: 'තාක්ෂණික ලොග් (Audit/API trace IDs), දෝෂ විමර්ශන තොරතුරු සහ සහාය සන්නිවේදන.', en: 'Technical audit/diagnostic request logs, offline device IDs, and support emails.' },
        ],
      },
      {
        heading: { si: '9.2 අරමුණු, නීතිමය පදනම් සහ තොරතුරු හුවමාරුව', en: '9.2 Processing Purposes, Legal Grounds & Sharing' },
        paragraphs: [
          {
            si: 'සේවා සැපයීම, සත්‍යාපනය, ගිණුම් හා ව්‍යාපාර මෙහෙයුම් කළමනාකරණය, බිල්පත්කරණය, පාරිභෝගික සහාය, වේදිකා ආරක්ෂාව, වංචා වැළැක්වීම, දෝෂ නිරාකරණය, උපස්ථ සහ නීතිමය අනුකූලතාව සඳහා ගිවිසුම් ඉටු කිරීම (Contract performance), අවශ්‍ය විට කැමැත්ත, නීතිමය බැඳීම් සහ සුදුසු නීත්‍යානුකූල අවශ්‍යතා මත තොරතුරු සැකසේ.',
            en: 'Data is processed on contractual necessity, user consent where required, legal obligations, and applicable legitimate interests for service delivery, authentication, billing, support, security, fraud prevention, backups, and legal compliance.',
          },
          {
            si: 'පුද්ගලික හෝ ව්‍යාපාරික තොරතුරු දැන්වීම්කරුවන්ට විකිණීම කිසි විටෙක සිදු නොකෙරේ. තොරතුරු බෙදා ගන්නේ සත්කාරක හා සත්‍යාපන යටිතල පහසුකම් සපයන්නන් (උදා: Supabase Auth / PostgreSQL, Render, Vercel) සමඟ සහ නීතියෙන් නියම කර ඇති විට පමණි. දත්ත ජාත්‍යන්තර වලාකුළු සේවාදායකයන්හි සැකසිය හැකි බැවින් සුදුසු ආරක්ෂක පියවර අදාළ වේ.',
            en: 'Personal or business data is never sold to advertisers. Necessary third-party infrastructure providers (such as Supabase, Render, Vercel) and legally mandated authorities are the only recipients. Cross-border cloud processing may occur with appropriate safeguards.',
          },
        ],
      },
      {
        heading: { si: '9.3 සැබෑ උපාංග අවසර, කුකී සහ පරිශීලක අයිතිවාසිකම්', en: '9.3 Actual Device Permissions, Retention, User Rights & Children' },
        paragraphs: [
          {
            si: 'වත්මන් කේත පදනම පරීක්ෂා කිරීම අනුව: කැමරාව (Camera — `getUserMedia`) ඉල්ලා සිටින්නේ POS තීරු කේත (Barcode) ස්කෑන් කිරීම පරිශීලකයා විසින් ආරම්භ කළ විට පමණි; ස්ථානය (Location — `geolocation`) ඉල්ලා සිටින්නේ GPS පැමිණීමේ සීමාව (Geofence) වින්‍යාස කිරීම හෝ භාවිත කිරීම සක්‍රීය කළ විට පමණි; ගොනු තේරීම ඉල්ලා සිටින්නේ භාණ්ඩ රූප හෝ ගෙවීම් ස්ලිප් උඩුගත කිරීමට පමණි; WebHID/WebSerial අවසර විකල්ප දෘඪාංග ස්කෑනර් හෝ තරාදි සඳහා පමණි. පසුබිම් ස්ථාන ලුහුබැඳීමක් හෝ push දැන්වීම් SDK එකක් දැනට නොමැත.',
            en: 'Based on verified repository inspection: Camera access is requested solely when scanning barcodes; Location access is requested solely when GPS geofence attendance features are used; File selection is requested only for user-initiated uploads (product photos, receipts, employee docs); optional WebHID/WebSerial prompts apply only when connecting external scanners/scales. Background tracking and push notification SDKs are not used.',
          },
          {
            si: 'වෙබ් පරිශීලකයින්ට වෙබ් කුකී සහ ගබඩා දැනුම්දීම (Section 15) යොමු කෙරේ. දත්ත රඳවා ගැනීම ගිණුම් තත්ත්වය, ගෙවීම්/ගිණුම්කරණ වගකීම්, ආරක්ෂාව, ආරවුල් නිරාකරණය සහ උපස්ථ චක්‍ර මත රඳා පවතී. NexStock ව්‍යාපාරික කටයුතු සඳහා වන සේවාවක් වන අතර වයස අවුරුදු 18ට අඩු ළමුන්ගෙන් හිතාමතා දත්ත රැස් නොකරයි. පෞද්ගලිකත්ව අයිතිවාසිකම් හෝ ආරක්ෂක සිදුවීම් සඳහා sadewbagya58@gmail.com අමතන්න.',
            en: 'Web users may consult Section 15 for essential local storage details. Retention follows account status, payment/tax compliance, security, disputes, and backup cycles. NexStock is intended for adult business operators and does not knowingly collect children’s data. Users may exercise privacy rights or report incidents via sadewbagya58@gmail.com.',
          },
        ],
        legalReviewNote: {
          si: '[ප්‍රකාශන පූර්ව සමාලෝචනය]: ප්‍රකාශයට පත් කිරීමට පෙර සත්කාරක කලාප, දේශසීමා දත්ත මාරු කිරීම් සහ ශ්‍රී ලංකා PDPA (2022 අංක 9 දරන පුද්ගලික දත්ත ආරක්ෂණ පනත) අනුකූලතාව නීතිඥයෙකු හරහා තහවුරු කළ යුතුය.',
          en: '[PRE-PUBLICATION VERIFICATION]: Cross-border cloud transfers and Sri Lanka PDPA No. 9 of 2022 / international privacy compliance require legal verification against live production hosting regions prior to final store publication.',
        },
      },
    ],
  },

  // =========================================================================
  // SECTION 10 — ACCOUNT & DATA DELETION POLICY
  // =========================================================================
  {
    id: 'account-deletion',
    sectionNumber: '10',
    category: 'privacy',
    consentDocumentType: 'ACCOUNT_DELETION_POLICY',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    supportsInteractiveDeletion: true,
    title: { si: 'ගිණුම් සහ දත්ත මැකීමේ ප්‍රතිපත්තිය', en: 'Account & Data Deletion Policy' },
    summary: {
      si: 'පුද්ගලික ගිණුම් මැකීම හා ව්‍යාපාර වැසීමේ ඉල්ලීම්, බලයලත් මාර්ග, රඳවා ගැනීමේ ව්‍යතිරේක සහ උපස්ථ චක්‍ර.',
      en: 'Account & business deletion request rights, verified authority, in-app + web/email submission routes, retention exceptions & backups.',
    },
    relatedDocIds: ['privacy-policy', 'google-play-data-safety', 'subscription-payments-terms'],
    sections: [
      {
        heading: { si: '10.1 ඉල්ලීම් කළ හැක්කේ කාටද සහ ලබා ගත හැකි මාර්ග', en: '10.1 Eligibility, Verified Authority & Request Channels' },
        paragraphs: [
          {
            si: 'ඕනෑම තනි පරිශීලකයෙකුට තමාගේම පුද්ගලික ගිණුම මැකීම (USER_ACCOUNT) ඉල්ලා සිටිය හැක. සම්පූර්ණ ව්‍යාපාරික වැඩබිමක් වැසීම සහ අදාළ දත්ත ඉවත් කිරීම (BUSINESS_WORKSPACE) ඉල්ලා සිටිය හැක්කේ බලයලත් ව්‍යාපාර හිමිකරුට (Business Owner) පමණි. සැබෑ ඉල්ලීමක් ක්‍රියාත්මක කිරීමට පෙර NexStock විසින් ඉල්ලුම්කරුගේ අනන්‍යතාව සහ අධිකාරිය තහවුරු කරනු ලැබේ.',
            en: 'Individual users may submit a deletion request for their own user account (`USER_ACCOUNT`). Requests to close an entire business workspace (`BUSINESS_WORKSPACE`) require verified `TENANT_OWNER` authority. All requests undergo ownership and authority verification.',
          },
        ],
        bullets: [
          { si: 'යෙදුම තුළ මාර්ගය (Web & Mobile PWA): Settings → Legal & Compliance → Account & Data Deletion කොටස හරහා සජීවී ඉල්ලීම් යොමු කළ හැක.', en: 'In-App Route (Web & Mobile PWA): Settings -> Legal & Compliance -> Account & Data Deletion request form (signed-in).' },
          { si: 'පොදු වෙබ් මාර්ගය (Store Policy Link): `#account-deletion` / `/account-deletion` පිටුව හරහා උපදෙස් සහ පිවිසුම් මාර්ගය.', en: 'Public Web Route: Accessible without login at `#account-deletion` / `/account-deletion`.' },
          { si: 'විද්‍යුත් තැපැල් මාර්ගය: ඔබේ ලියාපදිංචි විද්‍යුත් තැපෑලෙන් sadewbagya58@gmail.com වෙත ලිඛිත ඉල්ලීමක් එවන්න.', en: 'Email Channel: Send a deletion request from your registered email address to sadewbagya58@gmail.com.' },
        ],
      },
      {
        heading: { si: '10.2 මැකීමේ විෂය පථය, රඳවා ගැනීමේ ව්‍යතිරේක සහ උපස්ථ', en: '10.2 Deletion Scope, Legal Retention Exceptions & Backups' },
        paragraphs: [
          {
            si: 'ගිණුමක් වැසීම සහ දත්ත සම්පූර්ණයෙන් මැකීම වෙනම පියවර වේ; ක්ෂණික ස්ථිර මැකීමක් පොරොන්දු නොවේ. ඉල්ලීම තහවුරු වූ පසු පරිශීලක පැතිකඩ, පිවිසුම් අක්තපත්‍ර සහ පුද්ගලික අනන්‍යතා දත්ත ඉවත් කෙරේ හෝ නිර්නාමික කෙරේ. කෙසේ වෙතත් නීතිමය බැඳීම්, ගිණුම්කරණ හා බදු වාර්තා, ගෙවීම් සහ බැංකු ස්ලිප් වාර්තා, ආරක්ෂක ලොග්, වංචා විමර්ශන සහ පවතින ආරවුල් සඳහා අවශ්‍ය තොරතුරු රඳවා ගැනීමේ ව්‍යතිරේක යටතේ තබා ගත හැක.',
            en: 'Account closure and permanent deletion are separate processes and immediate instant deletion is not guaranteed. Personal profile credentials are removed or anonymized once verified, while financial/payment records, invoices, audit logs, security/fraud investigations, and dispute records may be retained under lawful exceptions.',
          },
          {
            si: 'දත්ත සමුදා උපස්ථ (Backups) තුළ අදාළ උපස්ථ රඳවා ගැනීමේ චක්‍රය සම්පූර්ණ වන තෙක් තාවකාලිකව දත්ත රැඳී පැවතිය හැකිය. ගිණුමක් මැකීමෙන් සක්‍රීය දායකත්වයක් සඳහා ස්වයංක්‍රීය ආපසු ගෙවීමක් හිමි නොවේ; ඉල්ලීමට පෙර ඔබේ ව්‍යාපාර වාර්තා සහ දත්ත Export කර ගැනීමට දැඩි ලෙස උපදෙස් දෙනු ලැබේ. බලයලත් ඉල්ලීම් සාධාරණ කාලයක් හෝ අදාළ නීතිමය කාලසීමාව තුළ සැකසෙනු ඇත; අධිකාරිය නොමැති නම් හෝ නීතිමය/ආරක්ෂක විමර්ශනයක් පවතී නම් ඉල්ලීම ප්‍රමාද හෝ ප්‍රතික්ෂේප කළ හැක.',
            en: 'Backups retain deleted data temporarily until the scheduled backup cycle expires. Account deletion does not trigger an automatic subscription refund—always export records prior to requesting closure. Verified requests are processed within a reasonable timeframe or statutory deadline unless delayed or refused for lack of authority, active disputes, or mandatory legal/security holds.',
          },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 11 — GOVERNING LAW & DISPUTE RESOLUTION
  // =========================================================================
  {
    id: 'governing-law',
    sectionNumber: '11',
    category: 'general',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'පාලන නීතිය සහ ආරවුල් විසඳීම', en: 'Governing Law & Dispute Resolution' },
    summary: {
      si: 'ශ්‍රී ලංකා නීතියේ අදාළත්වය, අභ්‍යන්තර පැමිණිලි සමාලෝචනය, සාකච්ඡා, මැදිහත්වීම සහ අධිකරණ බලය.',
      en: 'Sri Lankan governing law preserving mandatory foreign customer rights, internal review, negotiation & Sri Lankan courts.',
    },
    relatedDocIds: ['business-identity', 'disclaimers-liability'],
    sections: [
      {
        heading: { si: '11.1 පාලන නීතිය සහ පාරිභෝගික ආරක්ෂාව', en: '11.1 Governing Law & Mandatory Consumer Rights' },
        paragraphs: [
          {
            si: 'මෙම කොන්දේසි ශ්‍රී ලංකාවේ නීති මගින් පාලනය වන අතර, පාරිභෝගිකයා පදිංචි හෝ ක්‍රියාත්මක වන අධිකරණ බල ප්‍රදේශයේ ඉවත් කළ නොහැකි අනිවාර්ය නීතිවලට එය යටත් වේ. කිසිදු විදේශීය පාරිභෝගිකයෙකුගේ ඉවත් කළ නොහැකි ව්‍යවස්ථාපිත අයිතිවාසිකම් මෙම වගන්තියෙන් අහිමි නොකෙරේ.',
            en: 'These agreements are governed by the laws of Sri Lanka, subject always to any mandatory laws and non-waivable statutory consumer rights applicable in a customer’s own jurisdiction.',
          },
        ],
      },
      {
        heading: { si: '11.2 ආරවුල් නිරවුල් කිරීමේ ක්‍රියාවලිය', en: '11.2 Informal Resolution, Mediation & Courts' },
        paragraphs: [
          {
            si: 'ආරවුලක් හෝ පැමිණිල්ලක් ඇති වුවහොත් පාරිභෝගිකයින් ප්‍රථමයෙන් sadewbagya58@gmail.com වෙත දැනුම් දී NexStock අභ්‍යන්තර සමාලෝචනය සහ සාකච්ඡා හරහා විසඳා ගැනීමට උත්සාහ කළ යුතුය. දෙපාර්ශ්වයේ එකඟතාව මත සුදුසු අවස්ථාවල මැදිහත්වීම (Mediation) භාවිත කළ හැක. සමථයකට පත් නොවන ආරවුල් නීත්‍යානුකූලව අදාළ වන පරිදි ශ්‍රී ලංකාවේ නිසි බලයලත් අධිකරණ වෙත ඉදිරිපත් කළ හැකිය. කෙසේ වෙතත් හදිසි නීත්‍යානුකූල ආරක්ෂක හෝ අධිකරණ සහන පියවර ගැනීම මෙමගින් වැළැක්වෙන්නේ නැත.',
            en: 'Customers should first contact sadewbagya58@gmail.com for internal review and good-faith negotiation. Mutual mediation may be used where appropriate. Unresolved disputes may be brought before competent courts of Sri Lanka as legally applicable, without preventing urgent lawful security or injunctive relief.',
          },
        ],
        legalReviewNote: {
          si: '[නීතිමය සමාලෝචනය අවශ්‍යයි]: අධිකරණ බල ප්‍රදේශ වගන්තිය අවසන් ප්‍රකාශනයට පෙර ශ්‍රී ලාංකික නීතිඥයෙකු ලවා සමාලෝචනය කරවා ගත යුතුය.',
          en: '[LEGAL REVIEW REQUIRED]: Governing law and jurisdiction phrasing requires final review by a Sri Lankan legal practitioner prior to public launch.',
        },
      },
    ],
  },

  // =========================================================================
  // SECTION 12 — GOOGLE PLAY DATA SAFETY DISCLOSURE
  // =========================================================================
  {
    id: 'google-play-data-safety',
    sectionNumber: '12',
    category: 'privacy',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'Google Play දත්ත ආරක්ෂණ හෙළිදරව්ව', en: 'Google Play Data Safety Disclosure' },
    summary: {
      si: 'වත්මන් Android/PWA ක්‍රියාත්මක කිරීම අනුව සැබෑ ලෙස රැස් කරන දත්ත, HTTPS ආරක්ෂණය, SDK තත්ත්වය සහ මැකීමේ මාර්ග.',
      en: 'Code-verified Android/PWA data collection, encryption in transit, SDK inventory & Google Play Data Safety declarations.',
    },
    relatedDocIds: ['privacy-policy', 'account-deletion', 'subscription-payment-disclosure'],
    sections: [
      {
        heading: { si: '12.1 සත්‍ය යෙදුම් ගෘහනිර්මාණ තත්ත්වය සහ SDK පරීක්ෂාව', en: '12.1 Actual Application Architecture & SDK Verification' },
        paragraphs: [
          {
            si: 'වත්මන් කේත ගබඩාව (`apps/mobile`) තුළ ස්වදේශීය Kotlin/Java/Capacitor `AndroidManifest.xml` ගොනුවක් තවමත් නොමැති අතර, ජංගම පරිශීලක අතුරුමුහුණත Mobile PWA (`apps/web/public/`) සහ `@nexstock/mobile` TypeScript Offline POS/Sync එන්ජිම මගින් සැපයේ. තෙවන පාර්ශ්ව වෙළඳ දැන්වීම් (Ads), Google Analytics, Firebase Crashlytics හෝ Facebook SDK කිසිවක් යෙදුමේ නොමැත.',
            en: 'Inspection of `apps/mobile` confirms there is currently no native `AndroidManifest.xml` wrapper binary; the live Android mobile interface is delivered via Mobile PWA (`apps/web/public/`) paired with `@nexstock/mobile` TypeScript offline engines. Zero third-party advertising, analytics, or crash reporting SDKs exist in the codebase.',
          },
          {
            si: 'සියලුම වලාකුළු සන්නිවේදන (Supabase Auth REST API හා Fastify Backend `/v1/*`) නිෂ්පාදන පරිසරයේදී HTTPS/TLS මගින් සංකේතනය වේ. දේශීය Offline දත්ත IndexedDB (`nexstock_offline_v1`) හෝ SQLite තුළ උපාංගයේ ගබඩා වේ.',
            en: 'All cloud network traffic to Fastify API and Supabase Auth uses HTTPS/TLS in production (a local optional scale bridge runs only at localhost `127.0.0.1`). Offline queues persist locally in IndexedDB/SQLite.',
          },
        ],
      },
      {
        heading: { si: '12.2 Google Play Data Safety ප්‍රධාන ප්‍රකාශන', en: '12.2 Summary of Play Data Safety Declarations' },
        paragraphs: [
          {
            si: 'පාරිභෝගිකයින්ට Play Store හිදී දෘශ්‍යමාන වන නිවැරදි සාරාංශය (සවිස්තරාත්මක Play Console වගුව `docs/legal/google-play-data-safety.md` ගොනුවේ ඇත):',
            en: 'Verified declaration summary mapped directly to our live API, storage, and permissions (full developer mapping matrix in `docs/legal/google-play-data-safety.md`):',
          },
        ],
        bullets: [
          { si: 'රැස් කරන දත්ත: පුද්ගලික තොරතුරු (නම, ඊමේල්), මූල්‍ය/දායකත්ව රිසිට්පත් ස්ලිප්, ව්‍යාපාරික/පාරිභෝගික/සේවක වාර්තා, උඩුගත කළ ගොනු/ඡායාරූප, සහ (HRM GPS විශේෂාංගය සක්‍රීය කළහොත් පමණක්) ස්ථාන දත්ත.', en: 'Data Collected: Name & email, bank slip proof & invoice references, business/customer/employee data, user-uploaded photos/documents, device sync ID & technical logs, plus GPS coordinates only when HRM geofencing is used.' },
          { si: 'තෙවන පාර්ශ්ව බෙදා ගැනීම: දැන්වීම්කරුවන් සමඟ බෙදා නොගනී; වලාකුළු සේවා සපයන්නන් (Supabase / Render / Vercel) සමඟ සේවා සැපයීමට පමණක් භාවිත කෙරේ.', en: 'Third-Party Sharing: Zero advertising or broker sharing; data transits only to infrastructure processors required to run NexStock.' },
          { si: 'සංකේතනය හා මැකීම: වලාකුළු සන්නිවේදන HTTPS මගින් සංකේතනය වන අතර යෙදුම තුළින් (`Settings → Legal & Compliance`) සහ පොදු වෙබ් ලිපිනය (`#account-deletion`) හරහා ගිණුම් මැකීම ඉල්ලා සිටිය හැක.', en: 'Encryption & Deletion: HTTPS in transit for cloud calls; account deletion requests supported both inside the app and on the public web route `#account-deletion`.' },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 13 — APPLE APP STORE PRIVACY DISCLOSURE
  // =========================================================================
  {
    id: 'apple-app-store-privacy',
    sectionNumber: '13',
    category: 'privacy',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'Apple App Store පෞද්ගලිකත්ව හෙළිදරව්ව', en: 'Apple App Store Privacy Disclosure' },
    summary: {
      si: 'වත්මන් iOS යෙදුමක් නොමැති බව සැබෑවට හෙළි කිරීම සහ අනාගත iOS නිකුතුව සඳහා App Privacy සූදානම් කිරීම.',
      en: 'Accurate iOS availability status (no iOS binary currently in repo) & App Privacy Nutrition Label readiness mapping.',
    },
    relatedDocIds: ['privacy-policy', 'account-deletion', 'subscription-payment-disclosure'],
    sections: [
      {
        heading: { si: '13.1 iOS යෙදුම් තත්ත්වය සහ App Privacy වර්ගීකරණය', en: '13.1 Current iOS Status & App Privacy Mapping' },
        paragraphs: [
          {
            si: 'වත්මන් NexStock කේත ගබඩාව තුළ ස්වදේශීය iOS (Swift/Xcode) යෙදුමක් ක්‍රියාත්මක කර නොමැති බව මෙයින් නිවැරදිව ප්‍රකාශ කෙරේ. මෙම ලේඛනය අනාගත iOS නිකුතුවක් සඳහා Apple App Store Connect හි App Privacy ලේබල සහ Guideline 5.1.1(v) අවශ්‍යතා සඳහා පෙර සූදානමක් ලෙස පමණක් සකසා ඇත.',
            en: 'Disclosure of Actual Scope: No native iOS application exists in the NexStock repository at this time. This section documents future iOS App Store Connect privacy alignment without claiming an iOS app is currently implemented or published.',
          },
        ],
        bullets: [
          { si: 'පරිශීලකයාට සම්බන්ධ දත්ත (Data Linked to You): නම, විද්‍යුත් තැපෑල, ව්‍යාපාරික/මූල්‍ය වාර්තා, උඩුගත කළ ගොනු, පරිශීලක/උපාංග අනන්‍යතා.', en: 'Data Linked to User: Contact Info (name, email), Financial/Bank slip metadata, User Content, Business Identifiers & Sync Diagnostics.' },
          { si: 'ලුහුබැඳීම (Tracking — ATT): 0%. NexStock කිසිදු දැන්වීම් ජාලයකට හෝ දත්ත තැරැව්කරුවෙකුට දත්ත සම්බන්ධ නොකරන බැවින් Tracking නොමැත.', en: 'Data Used to Track You: None (Zero ad tracking, zero cross-app data broker linking).' },
          { si: 'Guideline 5.1.1(v) සහ 3.1.1: යෙදුම තුළ ගිණුම් මැකීමේ ඉල්ලීම සහ iOS In-App Purchase / Multiplatform 3.1.3(b) අනුකූලතාව iOS නිකුතුවට පෙර සම්පූර්ණ කළ යුතුය.', en: 'Guideline 5.1.1(v) & 3.1.1: In-app deletion route provided; native iOS IAP vs multiplatform external-billing rules must be resolved prior to App Store submission.' },
        ],
      },
    ],
  },

  // =========================================================================
  // SECTION 14 — SUBSCRIPTION & PAYMENT DISCLOSURE (Customer-Friendly Summary)
  // =========================================================================
  {
    id: 'subscription-payment-disclosure',
    sectionNumber: '14',
    category: 'billing',
    consentDocumentType: 'SUBSCRIPTION_PAYMENT_DISCLOSURE',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    requiresLegalReview: true,
    title: { si: 'දායකත්ව සහ ගෙවීම් සාරාංශ හෙළිදරව්ව', en: 'Subscription & Payment Disclosure' },
    summary: {
      si: 'සැලසුම් 4 මිල ගණන්, දින 30 අත්හදා බැලීම, බැංකු හුවමාරු ක්‍රමය, සහන කාලය, අවලංගු කිරීම සහ Play/App Store ප්‍රතිපත්ති සටහන.',
      en: 'Customer-friendly summary matching live billing rules + Google Play & Apple Store payment policy compliance notice.',
    },
    relatedDocIds: ['subscription-payments-terms', 'google-play-data-safety', 'apple-app-store-privacy'],
    sections: [
      {
        heading: { si: '14.1 සැලසුම්, මිල ගණන් සහ නොමිලේ අත්හදා බැලීම (සාරාංශය)', en: '14.1 Plans, Pricing & 30-Day Trial Summary' },
        paragraphs: [
          {
            si: 'මෙය Section 04 (සේවා කොන්දේසි) වෙනුවට ආදේශකයක් නොවන අතර පාරිභෝගිකයින්ගේ පහසුව සඳහා සකස් කළ සාරාංශයකි. සියලුම සංඛ්‍යා සජීවී NexStock බිල්පත් පද්ධතියට අනුරූප වේ:',
            en: 'This customer summary mirrors live billing system calculations without replacing Section 04 binding terms:',
          },
        ],
        bullets: [
          { si: 'සැලසුම් 4 (LKR / මාසික): Starter LKR 2,490 | Growth LKR 4,990 | Scale LKR 9,990 | Enterprise LKR 19,990 සිට.', en: 'Sri Lanka Plans (LKR/mo): Starter 2,490 | Growth 4,990 | Scale 9,990 | Enterprise From 19,990.' },
          { si: 'සැලසුම් 4 (USD / මාසික): Starter USD 19 | Growth USD 39 | Scale USD 79 | Enterprise USD 199 සිට.', en: 'International Plans (USD/mo): Starter $19 | Growth $39 | Scale $79 | Enterprise From $199.' },
          { si: 'වාර්ෂික බිල්පත්: සම්මත සැලසුම් සඳහා 15% වාර්ෂික වට්ටමක් ලැබේ. නව ව්‍යාපාරයකට එක් වරක් දින 30 නොමිලේ අත්හදා බැලීමක් (ගෙවීම් කාඩ්පතක් අනවශ්‍යයි, ස්වයංක්‍රීය අය කිරීම් නැත) හිමි වේ.', en: 'Annual Cycle: 15% discount applied automatically. 30-day free trial (1 per new business, no card required, zero auto-charge at expiry).' },
          { si: 'ගෙවීම්, සහන කාලය සහ අවලංගු කිරීම: අතින් අලුත් කිරීම සහ බැංකු හුවමාරු රිසිට්පත් සත්‍යාපනය (සක්‍රීය වන්නේ Admin අනුමැතියෙන් පසුව පමණි); කල් ඉකුත් වී දින 7 සහන කාලය; සක්‍රීය කිරීමෙන් පසු ද්විත්ව/වැඩි ගෙවීම් හා නීතිමය හේතු හැර ආපසු ගෙවීම් නොමැත; අවලංගු කිරීම වාරය අවසානයේ සිට; Upgrade තහවුරු කිරීමෙන් පසු සහ Downgrade ඊළඟ වාරයේදී සමානුපාතික ගණනය මත ක්‍රියාත්මක වේ; කල් ඉකුත් වී දින 90ක් Read-Only හා Export ප්‍රවේශය හිමි වේ.', en: 'Payments & Lifecycle: Manual renewal via bank transfer proof verification (activation only upon admin approval); 7-day grace period; generally non-refundable except duplicate/overpayment/error/statutory cases; period-end cancellation; prorated upgrade upon verification & next-cycle downgrade; 90-day read-only & export retention after expiry with receipts and pre-payment fee/tax visibility.' },
        ],
      },
      {
        heading: { si: '14.2 Google Play සහ Apple App Store ගෙවීම් ප්‍රතිපත්ති අනුකූලතා දැනුම්දීම', en: '14.2 Store Billing Policy Review Notice' },
        paragraphs: [
          {
            si: 'වැදගත් අනුකූලතා සටහන: Google Play Payments ප්‍රතිපත්තිය සහ Apple App Review Guideline 3.1.1 යටතේ, වලාකුළු ව්‍යාපාරික මෘදුකාංග සේවා ඇතුළු ඩිජිටල් දායකත්වයන් ස්වදේශීය Mobile Store යෙදුමක් තුළින් අලෙවි කිරීමේදී හෝ බාහිර ගෙවීම් ලින්ක්/බැංකු හුවමාරු ප්‍රවර්ධනය කිරීමේදී Play Billing හෝ Apple In-App Purchase අවශ්‍ය විය හැකිය. දැනට Web/PWA හි බැංකු හුවමාරු ක්‍රමය ක්‍රියාත්මක වන අතර, Play Store හෝ Apple App Store වෙත ස්වදේශීය Binary එකක් ඉදිරිපත් කිරීමට පෙර ගෙවීම් ප්‍රවාහය (Consumption-only Companion Mode vs In-App Purchase) හිමිකරු විසින් තීරණය කළ යුතුය (`docs/legal/subscription-billing-compliance.md` බලන්න).',
            en: 'Platform Billing Compliance Note: Google Play Payments Policy and Apple Guideline 3.1.1 govern in-app digital/cloud SaaS subscription purchases and external payment CTAs inside store-distributed native apps. The bank-transfer workflow remains active for Web/B2B billing; prior to native Google Play or Apple App Store binary submission, the owner must select either consumption-only/companion access (Guideline 3.1.3(b)) or store IAP integration (see `docs/legal/subscription-billing-compliance.md`).',
          },
        ],
        legalReviewNote: {
          si: '[හිමිකරු සහ වේදිකා තීරණය අවශ්‍යයි]: Play Store හෝ App Store වෙත ස්වදේශීය යෙදුමක් යොමු කිරීමේදී, යෙදුම තුළ බැංකු හුවමාරු උපදෙස්/ගෙවීම් පෙන්වීම සීමා කර Web බ්‍රව්සර් මගින් පමණක් බිල්පත් කළමනාකරණය කරන්නේද නැතහොත් Google Play Billing / Apple IAP එකතු කරන්නේද යන්න තහවුරු කරන්න.',
          en: '[OWNER DECISION REQUIRED BEFORE STORE SUBMISSION]: Confirm whether store-submitted Android/iOS binaries will operate as consumption-only multiplatform companion clients (no in-app bank-transfer purchase UI/CTAs) or integrate Play Billing / StoreKit.',
        },
      },
    ],
  },

  // =========================================================================
  // SECTION 15 — WEB COOKIE / WEBSITE PRIVACY NOTICE
  // =========================================================================
  {
    id: 'web-cookie-notice',
    sectionNumber: '15',
    category: 'privacy',
    version: LEGAL_CENTER_VERSION,
    effectiveDate: LEGAL_EFFECTIVE_DATE,
    lastUpdated: LEGAL_LAST_UPDATED,
    title: { si: 'වෙබ් කුකී සහ බ්‍රව්සර් ගබඩා දැනුම්දීම', en: 'Web Cookie & Browser Storage Notice' },
    summary: {
      si: 'වෙබ් යෙදුම කුකී/ලුහුබැඳීම් භාවිත නොකරන බව තහවුරු කිරීම සහ අත්‍යවශ්‍ය localStorage / IndexedDB / PWA ගබඩා පැහැදිලි කිරීම.',
      en: 'Factual Web notice explaining zero HTTP cookies, zero tracking scripts & essential localStorage / IndexedDB / Service Worker cache.',
    },
    relatedDocIds: ['privacy-policy', 'google-play-data-safety'],
    sections: [
      {
        heading: { si: '15.1 කුකී, sessionStorage සහ තෙවන පාර්ශ්ව ස්ක්‍රිප්ට් තත්ත්වය', en: '15.1 Cookies, sessionStorage & Third-Party Scripts Audit' },
        paragraphs: [
          {
            si: 'NexStock වෙබ් යෙදුමේ සැබෑ කේතය පරීක්ෂා කිරීමේදී: පිවිසුම් කුකී (Authentication cookies), ආරක්ෂක කුකී, ප්‍රචාරණ කුකී, Google Analytics වැනි විශ්ලේෂණ ස්ක්‍රිප්ට් හෝ බ්‍රව්සර් `sessionStorage` කිසිවක් භාවිත නොකෙරේ. එබැවින් භාවිත නොකරන ලුහුබැඳීමේ තාක්ෂණ පාලනය කරන බවට නොමඟ යවන Cookie Banner එකක් ප්‍රදර්ශනය නොකෙරේ.',
            en: 'Verified Audit of NexStock Web: NexStock does NOT set HTTP cookies or `document.cookie`, does NOT use browser `sessionStorage`, and embeds ZERO third-party analytics, telemetry, or advertising scripts. Consequently, NexStock does not display a deceptive consent banner pretending to toggle non-existent tracking scripts.',
          },
        ],
      },
      {
        heading: { si: '15.2 භාවිත කරන අත්‍යවශ්‍ය බ්‍රව්සර් ගබඩා (Essential Storage)', en: '15.2 Essential Browser Storage Used & User Controls' },
        paragraphs: [
          {
            si: 'වෙබ් යෙදුම නිසි ලෙස ක්‍රියාත්මක වීමට පමණක් පහත දැක්වෙන Strictly Essential දේශීය ගබඩා ක්‍රම භාවිත කෙරේ. ඔබට ඕනෑම අවස්ථාවක Sign Out වීමෙන් හෝ බ්‍රව්සර් Site Data මැකීමෙන් මෙම දත්ත ඉවත් කළ හැකිය (එවිට නැවත පිවිසීම අවශ්‍ය වේ).',
            en: 'Only strictly essential local storage mechanisms operate to keep NexStock functional and offline-capable. Users can clear them anytime by signing out or clearing browser site storage:',
          },
        ],
        bullets: [
          { si: 'localStorage (`nexstock_session_token`, `nexstock_refresh_token`, `nexstock_user_profile`): ආරක්ෂිත Bearer JWT පිවිසුම පවත්වා ගැනීමට (අත්‍යවශ්‍යයි).', en: 'localStorage (`nexstock_session_token`, `nexstock_refresh_token`, `nexstock_user_profile`): Authentication & token refresh (Essential).' },
          { si: 'localStorage (`nexstock_active_tenant_id`, `nexstock_active_branch_*`, `nexstock_active_currency`, `nexstock_active_country`, `nexstock_active_timezone`, `nexstock_active_membership`, `nexstock_theme`, `nexstock_device_id`, `nexstock_api_url`, `nexstock_scale_bridge_url`): සක්‍රීය ව්‍යාපාරය/ශාඛාව, මුදල් ඒකකය, තේමාව සහ උපාංග අනන්‍යතාව (අත්‍යවශ්‍යයි).', en: 'localStorage (`nexstock_active_tenant_id`, `nexstock_active_branch_*`, `nexstock_active_currency/country/timezone`, `nexstock_theme`, `nexstock_device_id`, bridge/API URLs): Workspace state & preferences (Essential).' },
          { si: 'IndexedDB (`nexstock_offline_v1`) සහ Service Worker (`nexstock-app-shell-v10`): Offline POS / ගබඩා පෝලිම් දත්ත සහ ස්ථිතික යෙදුම් කවච ගොනු ගබඩා කිරීම (API දත්ත cache නොකරයි).', en: 'IndexedDB (`nexstock_offline_v1`) & Service Worker (`nexstock-app-shell-v10`): Offline POS queue durability and app-shell asset caching only.' },
        ],
      },
    ],
  },
];

export const LEGAL_CENTER_BUNDLE = {
  version: LEGAL_CENTER_VERSION,
  effectiveDate: LEGAL_EFFECTIVE_DATE,
  lastUpdated: LEGAL_LAST_UPDATED,
  businessIdentity: BUSINESS_LEGAL_IDENTITY,
  categories: LEGAL_CATEGORY_LABELS,
  documents: LEGAL_DOCUMENTS,
  googlePlayDataSafetyMatrix: GOOGLE_PLAY_DATA_SAFETY_MATRIX,
  applePrivacyMatrix: APPLE_APP_PRIVACY_MATRIX,
  webStorageInventory: WEB_STORAGE_INVENTORY,
} as const;

export function getLegalDocumentById(docId: string): LegalDocumentDefinition | null {
  const clean = String(docId || '').trim().toLowerCase();
  const aliasMap: Record<string, string> = {
    terms: 'subscription-payments-terms',
    'terms-of-service': 'subscription-payments-terms',
    privacy: 'privacy-policy',
    'privacy-policy': 'privacy-policy',
    cancellation: 'subscription-payments-terms',
    deletion: 'account-deletion',
    'account-deletion': 'account-deletion',
    'cookie-notice': 'web-cookie-notice',
    'cookies': 'web-cookie-notice',
    'data-safety': 'google-play-data-safety',
  };
  const resolved = aliasMap[clean] || clean;
  return LEGAL_DOCUMENTS.find((d) => d.id === resolved) ?? null;
}

export function getLegalDocumentsByCategory(category: LegalCategoryId): readonly LegalDocumentDefinition[] {
  return LEGAL_DOCUMENTS.filter((d) => d.category === category);
}
