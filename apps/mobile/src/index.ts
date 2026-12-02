import { parseGs1Barcode } from '@nexstock/domain-core';
import {
  OfflineInventoryEngine,
  OfflinePosEngine,
  OfflineSyncEngine,
  type SqliteDatabaseLike,
  SqliteOfflineStorageAdapter,
  type OfflineStoragePort,
  type OfflineSyncTransportPort,
} from '@nexstock/offline-engine';
import {
  getCanonicalSqliteMigrations,
  initializeLocalSqliteDatabase,
} from '@nexstock/sqlite-schema';
import {
  BUSINESS_LEGAL_IDENTITY,
  GOOGLE_PLAY_DATA_SAFETY_MATRIX,
  LEGAL_CENTER_BUNDLE,
  LEGAL_CENTER_VERSION,
  LEGAL_DOCUMENTS,
  type LegalDocumentDefinition,
  type LegalLanguageCode,
  type StatusBannerDescriptor,
  createSyncStatusBannerDescriptor,
  getLegalDocumentById,
  getLegalDocumentsByCategory,
} from '@nexstock/ui';

export {
  getCanonicalSqliteMigrations,
  initializeLocalSqliteDatabase,
  OfflineInventoryEngine,
  OfflinePosEngine,
  OfflineSyncEngine,
  SqliteOfflineStorageAdapter,
};
export * from '@nexstock/offline-engine';

export function getMobileConnectionBanner(params: {
  readonly isOnline: boolean;
  readonly pendingOutboxCount: number;
  readonly isSyncInFlight: boolean;
}): StatusBannerDescriptor {
  return createSyncStatusBannerDescriptor({
    ...params,
    clientPlatform: 'MOBILE_APP',
  });
}

export interface ParsedMobileCameraScan {
  readonly rawValue: string;
  readonly normalizedCode: string;
  readonly gtin: string | null;
  readonly batchLot: string | null;
  readonly expiryDate: string | null;
  readonly isGs1: boolean;
  readonly isInternalBatchBarcode: boolean;
}

/**
 * Normalizes camera scanner payloads (MLKit / Vision / Web BarcodeDetector)
 * across GS1-128, internal batch barcodes (NB-B...), EAN-13, UPC-A, and SKUs.
 */
export function parseMobileCameraBarcodeScan(rawValue: string): ParsedMobileCameraScan {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return {
      rawValue,
      normalizedCode: '',
      gtin: null,
      batchLot: null,
      expiryDate: null,
      isGs1: false,
      isInternalBatchBarcode: false,
    };
  }

  const isInternalBatch = /^NB-/i.test(trimmed);
  if (isInternalBatch) {
    return {
      rawValue,
      normalizedCode: trimmed.toUpperCase(),
      gtin: null,
      batchLot: null,
      expiryDate: null,
      isGs1: false,
      isInternalBatchBarcode: true,
    };
  }

  const gs1 = parseGs1Barcode(trimmed);
  if (gs1.isGs1 || gs1.gtin14 || gs1.batchNumber || gs1.expiryDate) {
    return {
      rawValue,
      normalizedCode: gs1.candidateBarcodes[0] || gs1.gtin14 || trimmed,
      gtin: gs1.gtin14 ?? null,
      batchLot: gs1.batchNumber ?? null,
      expiryDate: gs1.expiryDate ?? null,
      isGs1: gs1.isGs1,
      isInternalBatchBarcode: false,
    };
  }

  return {
    rawValue,
    normalizedCode: trimmed,
    gtin: null,
    batchLot: null,
    expiryDate: null,
    isGs1: false,
    isInternalBatchBarcode: false,
  };
}

/**
 * Mobile Offline POS, Inventory & Sync Engine runtime (Phase 9.1 - 9.9).
 * Uses the exact same canonical SQLite 0001..0009 schema and @nexstock/offline-engine
 * business logic as Desktop, with touch/camera barcode extensions.
 */
export class MobileOfflinePosRuntime {
  readonly storage: OfflineStoragePort;
  readonly engine: OfflinePosEngine;
  readonly inventory: OfflineInventoryEngine;
  sync: OfflineSyncEngine;

  constructor(
    storage: OfflineStoragePort,
    currencyCode = 'LKR',
    syncTransport?: OfflineSyncTransportPort,
  ) {
    this.storage = storage;
    this.engine = new OfflinePosEngine(storage, currencyCode);
    this.inventory = new OfflineInventoryEngine(storage);
    this.sync = new OfflineSyncEngine(storage, syncTransport);
  }

  attachSyncTransport(transport: OfflineSyncTransportPort): void {
    this.sync = new OfflineSyncEngine(this.storage, transport);
  }

  static fromSqlite(
    db: SqliteDatabaseLike,
    currencyCode = 'LKR',
    syncTransport?: OfflineSyncTransportPort,
  ): MobileOfflinePosRuntime {
    const adapter = new SqliteOfflineStorageAdapter(db, 'MOBILE_APP');
    return new MobileOfflinePosRuntime(adapter, currencyCode, syncTransport);
  }

  async scanFromCamera(params: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly warehouseId: string;
    readonly rawCameraPayload: string;
    readonly isOnline: boolean;
  }) {
    const parsed = parseMobileCameraBarcodeScan(params.rawCameraPayload);
    const lookup = await this.engine.scanBarcode({
      tenantId: params.tenantId,
      branchId: params.branchId,
      warehouseId: params.warehouseId,
      code: parsed.normalizedCode || parsed.rawValue,
      isOnline: params.isOnline,
    });
    return {
      parsed,
      lookup,
    };
  }
}

export {
  BUSINESS_LEGAL_IDENTITY,
  GOOGLE_PLAY_DATA_SAFETY_MATRIX,
  LEGAL_CENTER_BUNDLE,
  LEGAL_CENTER_VERSION,
  LEGAL_DOCUMENTS,
};

/**
 * Canonical mobile target runtime honesty descriptor and web deep-links
 * for Google Play / App Store metadata and PWA shell integration.
 */
export const MOBILE_LEGAL_WEB_PATHS = {
  legalCenter: '/legal',
  privacyPolicy: '/privacy-policy',
  termsOfService: '/terms',
  accountDeletion: '/account-deletion',
  cookieNotice: '/cookie-notice',
} as const;

export const MOBILE_RUNTIME_LEGAL_METADATA = {
  package: '@nexstock/mobile',
  distributionTarget: 'MOBILE_PWA_AND_SHARED_TS_RUNTIME',
  nativeAndroidBinaryPresent: false,
  nativeIosBinaryPresent: false,
  legalCenterVersion: LEGAL_CENTER_VERSION,
  supportEmail: BUSINESS_LEGAL_IDENTITY.legalContactEmail,
  playDataSafetyRowsCount: GOOGLE_PLAY_DATA_SAFETY_MATRIX.length,
} as const;

export function getMobileLegalCatalog(language: LegalLanguageCode = 'si'): {
  readonly version: string;
  readonly language: LegalLanguageCode;
  readonly identity: typeof BUSINESS_LEGAL_IDENTITY;
  readonly categories: {
    readonly general: readonly LegalDocumentDefinition[];
    readonly privacy: readonly LegalDocumentDefinition[];
    readonly billing: readonly LegalDocumentDefinition[];
  };
  readonly documents: readonly LegalDocumentDefinition[];
} {
  return {
    version: LEGAL_CENTER_VERSION,
    language,
    identity: BUSINESS_LEGAL_IDENTITY,
    categories: {
      general: getLegalDocumentsByCategory('general'),
      privacy: getLegalDocumentsByCategory('privacy'),
      billing: getLegalDocumentsByCategory('billing'),
    },
    documents: LEGAL_DOCUMENTS,
  };
}

export function getMobileLegalDocument(
  docId: string,
): LegalDocumentDefinition | null {
  return getLegalDocumentById(docId);
}

export function buildMobileLegalAcceptancePayload(
  languageCode: LegalLanguageCode = 'si',
  platformSource: 'MOBILE_WEB' | 'ANDROID' = 'MOBILE_WEB',
) {
  return {
    termsAccepted: true,
    privacyAccepted: true,
    termsVersion: LEGAL_CENTER_VERSION,
    privacyVersion: LEGAL_CENTER_VERSION,
    languageCode,
    platformSource,
  };
}
