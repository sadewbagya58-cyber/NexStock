import swagger from '@fastify/swagger';
import {
  type TypeBoxTypeProvider,
  TypeBoxValidatorCompiler,
} from '@fastify/type-provider-typebox';
import {
  AcceptInvitationRequestSchema,
  AccountDeletionRequestResponseSchema,
  AssignMemberRolesRequestSchema,
  AuthenticatedIdempotentHeadersSchema,
  AuthenticatedTenantHeadersSchema,
  BatchResponseSchema,
  BranchResponseSchema,
  CategoryResponseSchema,
  ClosePosShiftRequestSchema,
  CreateAccountDeletionRequestSchema,
  DeletionRequestStatusSchema,
  LegalConsentStatusResponseSchema,
  ListAccountDeletionRequestsResponseSchema,
  RecordLegalConsentsRequestSchema,
  ReviewAccountDeletionRequestSchema,
  CreateBatchRequestSchema,
  CreateBranchRequestSchema,
  CreateCategoryRequestSchema,
  CreateEmployeeRequestSchema,
  CreateExchangeRateRequestSchema,
  CreateGoodsReceiptRequestSchema,
  CreatePayrollRunRequestSchema,
  CreatePosRegisterRequestSchema,
  CreatePosReturnRequestSchema,
  CreatePosSaleRequestSchema,
  CreatePosShiftAdjustmentRequestSchema,
  CreateProductBarcodeRequestSchema,
  CreateProductRequestSchema,
  CreatePurchaseOrderRequestSchema,
  CreateRoleRequestSchema,
  CreateSalaryStructureRequestSchema,
  CreateStocktakeSessionRequestSchema,
  CreateSupplierRequestSchema,
  CreateSupplierReturnRequestSchema,
  CreateWarehouseRequestSchema,
  CurrencyCodeSchema,
  DashboardSummaryQuerySchema,
  DashboardSummaryResponseSchema,
  DecimalMoneyStringSchema,
  DecimalQuantityStringSchema,
  EmployeeDocumentResponseSchema,
  EmployeeListResponseSchema,
  EmployeeProfileResponseSchema,
  EmployeeResponseSchema,
  EmploymentStatusSchema,
  EnsureDefaultPosRegisterRequestSchema,
  FefoSelectionResponseSchema,
  FifoCostLayerResponseSchema,
  type GenerateBarcodeQuery,
  GenerateBarcodeQuerySchema,
  GenerateBarcodeResponseSchema,
  GetActivePosShiftQuerySchema,
  GoodsReceiptResponseSchema,
  HealthStatusResponseSchema,
  IdempotentMutationHeadersSchema,
  InventoryBalanceResponseSchema,
  InventoryReconciliationResponseSchema,
  InventoryValuationResponseSchema,
  InviteStaffRequestSchema,
  LinkEmployeeUserRequestSchema,
  LinkSupplierProductRequestSchema,
  ListBatchesQuerySchema,
  ListCategoriesQuerySchema,
  ListInventoryBalancesQuerySchema,
  ListPosRegistersQuerySchema,
  ListPosShiftsQuerySchema,
  ListProductsQuerySchema,
  ListSalesQuerySchema,
  ListSerialStockGroupsQuerySchema,
  ListSerialsQuerySchema,
  PosReturnResponseSchema,
  PurchaseOrderResponseSchema,
  SupplierReturnResponseSchema,
  UnitOfMeasureResponseSchema,
  ListStockMovementsQuerySchema,
  ListStockIntakeLotsQuerySchema,
  StockIntakeLotResponseSchema,
  UpdateStockIntakeLotRequestSchema,
  ListStockConfigAlertsQuerySchema,
  StockConfigAlertResponseSchema,
  ResolveStockConfigAlertRequestSchema,
  EnableDynamicBatchTrackingRequestSchema,
  EnableDynamicBatchTrackingResponseSchema,
  MarketPriceLookupQuerySchema,
  MarketPriceLookupResponseSchema,
  ListStocktakeSessionsQuerySchema,
  ListSuppliersQuerySchema,
  LoginRequestSchema,
  LoginResponseSchema,
  MemberPermissionsResponseSchema,
  MemberSummaryResponseSchema,
  OnboardBusinessRequestSchema,
  OnboardBusinessResponseSchema,
  OpenPosShiftRequestSchema,
  PasswordResetRequestSchema,
  PayrollFrequencySchema,
  PayrollPaymentResponseSchema,
  PayrollReportSummaryResponseSchema,
  PayrollRunItemResponseSchema,
  PayrollRunResponseSchema,
  PayrollRunStatusSchema,
  PayslipResponseSchema,
  PermissionsCatalogResponseSchema,
  PosProductItemResponseSchema,
  PosProductSearchQuerySchema,
  PosRegisterSummaryResponseSchema,
  PosShiftResponseSchema,
  PostStockMovementRequestSchema,
  ProblemDetailsSchema,
  ProductBarcodeResponseSchema,
  ProductResponseSchema,
  PrintSerialGroupBarcodesRequestSchema,
  QuarantineBatchRequestSchema,
  ReceiptResponseSchema,
  RecordPayrollPaymentRequestSchema,
  RecordStocktakeCountRequestSchema,
  RecordSubscriptionPaymentRequestSchema,
  RefreshTokenRequestSchema,
  RegisterSerialStockRequestSchema,
  ReverseStockMovementRequestSchema,
  ReviewStocktakeRequestSchema,
  RoleDetailResponseSchema,
  RoleSummaryResponseSchema,
  SalaryStructureResponseSchema,
  SalesInvoiceResponseSchema,
  SalesSummaryQuerySchema,
  SalesSummaryResponseSchema,
  SerialResponseSchema,
  SerialStockGroupResponseSchema,
  SettlePosReturnRefundRequestSchema,
  SignUpRequestSchema,
  SignUpResponseSchema,
  StaffInvitationResponseSchema,
  StockMovementResponseSchema,
  StocktakeSessionResponseSchema,
  SubscriptionStatusSchema,
  SupplierProductResponseSchema,
  SupplierResponseSchema,
  SyncPushBatchRequestSchema,
  SyncPushBatchResponseSchema,
  TenantBarcodeSettingsSchema,
  TenantContextHeadersSchema,
  TenantMembershipSummarySchema,
  TransitionSerialStatusRequestSchema,
  UpdateBranchRequestSchema,
  UpdateCategoryRequestSchema,
  UpdateEmployeeRequestSchema,
  UpdateEmployeeStatusRequestSchema,
  UpdateMemberLocationScopesRequestSchema,
  UpdateMemberStatusRequestSchema,
  UpdatePayrollItemRequestSchema,
  UpdatePosRegisterRequestSchema,
  UpdateProductBarcodeRequestSchema,
  UpdateProductRequestSchema,
  UpdateRoleRequestSchema,
  UpdateSupplierRequestSchema,
  UpdateTenantBarcodeSettingsRequestSchema,
  UpdateWarehouseRequestSchema,
  UploadEmployeeDocumentRequestSchema,
  UploadProductImageRequestSchema,
  UploadProductImageResponseSchema,
  UpsertLocalizationSettingsRequestSchema,
  UserMeResponseSchema,
  UuidSchema,
  ValidateInvitationCodeRequestSchema,
  ValidateInvitationResponseSchema,
  VoidSaleRequestSchema,
  WarehouseResponseSchema,
  createCursorPageResponseSchema,
  AttendanceListResponseSchema,
  AttendanceRecordResponseSchema,
  AttendanceStatusSchema,
  CheckInRequestSchema,
  CheckOutRequestSchema,
  RecordManualAttendanceRequestSchema,
  CreateLeaveRequestSchema,
  ReviewLeaveRequestSchema,
  LeaveRequestResponseSchema,
  LeaveRequestListResponseSchema,
  LeaveBalanceListResponseSchema,
  LeaveRequestStatusSchema,
  CreateWorkScheduleRequestSchema,
  WorkScheduleResponseSchema,
  CreateOrgHolidayRequestSchema,
  OrgHolidayResponseSchema,
  OrgHolidayListResponseSchema,
  OrgPayrollSettingsResponseSchema,
  UpdateOrgPayrollSettingsRequestSchema,
  PreCalculationValidationResponseSchema,
  CreateExpenseCategoryRequestSchema,
  CreateExpenseRequestSchema,
  ExpenseAttachmentListResponseSchema,
  ExpenseAttachmentResponseSchema,
  ExpenseCategoryListResponseSchema,
  ExpenseCategoryResponseSchema,
  ExpenseListResponseSchema,
  ExpenseResponseSchema,
  ExpenseStatusSchema,
  ExpenseSummaryReportResponseSchema,
  RecordExpensePaymentRequestSchema,
  RejectExpenseRequestSchema,
  UpdateExpenseCategoryRequestSchema,
  UpdateExpenseRequestSchema,
  UploadExpenseAttachmentRequestSchema,
  type ApproveExpenseRequest,
  type SubmitExpenseRequest,
  CustomerResponseSchema,
  CustomerListResponseSchema,
  CreateCustomerRequestSchema,
  UpdateCustomerRequestSchema,
  ListCustomersQuerySchema,
  CustomerCreditAccountResponseSchema,
  CustomerCreditAccountListResponseSchema,
  CreateCustomerCreditAccountRequestSchema,
  UpdateCreditAccountStatusRequestSchema,
  ManageCreditLimitRequestSchema,
  CreditLimitHistoryResponseSchema,
  ListCreditAccountsQuerySchema,
  CustomerCreditTransactionResponseSchema,
  CustomerCreditTransactionListResponseSchema,
  CreateManualCreditTransactionRequestSchema,
  ListCreditTransactionsQuerySchema,
  CustomerCreditPaymentResponseSchema,
  CustomerCreditPaymentListResponseSchema,
  ListCreditPaymentsQuerySchema,
  RecordCustomerCreditPaymentRequestSchema,
  ReverseCustomerCreditPaymentRequestSchema,
  AllocateUnappliedPaymentRequestSchema,
  PaymentReceiptResponseSchema,
  CustomerCreditSettingsResponseSchema,
  UpdateCustomerCreditSettingsRequestSchema,
  CollectionRecordResponseSchema,
  RecordCollectionFollowUpRequestSchema,
  ProcessBadDebtWriteOffRequestSchema,
  CreditAgingReportResponseSchema,
  CustomerStatementResponseSchema,
  CreditDashboardKpisResponseSchema,
  AgingBucketSchema,
  PricingSettingsResponseSchema,
  UpdatePricingSettingsRequestSchema,
  ProductPricingRuleResponseSchema,
  UpsertProductPricingRuleRequestSchema,
  BranchPriceOverrideResponseSchema,
  PriceSuggestionResponseSchema,
  CreatePriceSuggestionRequestSchema,
  ApprovePriceSuggestionRequestSchema,
  RejectOrDeferPriceSuggestionRequestSchema,
  ProductPriceHistoryResponseSchema,
  PricingAnalyticsDashboardResponseSchema,
  SyncCatalogPricingResponseSchema,
  PricingScopeSchema,
  PriceSuggestionStatusSchema,
  type UpdatePricingSettingsRequest,
  type UpsertProductPricingRuleRequest,
  type CreatePriceSuggestionRequest,
  type ApprovePriceSuggestionRequest,
  type RejectOrDeferPriceSuggestionRequest,
  ResolveBarcodeRequestSchema,
  ResolveBarcodeResponseSchema,
  UpdateBatchPricingRequestSchema,
  GenerateBatchBarcodeRequestSchema,
  GenerateBatchBarcodeResponseSchema,
  BatchBarcodePrintLogRequestSchema,
  BatchBarcodePrintLogResponseSchema,
  BatchHistoryResponseSchema,
  TenantBrandingResponseSchema,
  UpdateTenantBrandingRequestSchema,
  CreateStockTransferRequestSchema,
  StockTransferResponseSchema,
  ReceiveStockTransferRequestSchema,
  ListStockTransfersQuerySchema,
  StockTransferListResponseSchema,
  UomCorrectionPreviewRequestSchema,
  UomCorrectionPreviewResponseSchema,
  UomCorrectionExecuteRequestSchema,
  UomCorrectionExecuteResponseSchema,
  EnrollOfflineDeviceRequestSchema,
  OfflineDeviceRecordSchema,
  ResolveSyncConflictRequestSchema,
  ResolveSyncConflictResponseSchema,
  RevokeOfflineDeviceRequestSchema,
  SyncConflictRecordSchema,
  SyncConflictStatusSchema,
  SyncPullResponseSchema,
  SubscriptionPlanCodeSchema,
  CalculateSubscriptionPricingRequestSchema,
  CancelSubscriptionRequestSchema,
  CreateEnterpriseQuoteRequestSchema,
  RespondEnterpriseQuoteRequestSchema,
  StartFreeTrialRequestSchema,
  SubmitEnterpriseEnquiryRequestSchema,
  UpdateEnterpriseEnquiryStatusRequestSchema,
  UpgradeCheckoutRequestSchema,
  ScheduleDowngradeRequestSchema,
  PurchaseBranchAddonRequestSchema,
  SubmitManualBankTransferRequestSchema,
  VerifyPaymentSubmissionRequestSchema,
  UpdatePlatformBankSettingsRequestSchema,
  UpdatePlatformPlanConfigRequestSchema,
  OnlineGatewayCheckoutRequestSchema,
  OnlineGatewayWebhookRequestSchema,
  PaymentSubmissionStatusSchema,
  PlatformAnalyticsQuerySchema,
  PlatformPinVerifyRequestSchema,
  PlatformPinChangeRequestSchema,
  CreatePlatformAnnouncementRequestSchema,
  AnnouncementScopeSchema,
  PushSubscriptionRegisterRequestSchema,
  ReportExportFormatSchema,
  PlatformProvisionAdminRequestSchema,
  PlatformRestoreBusinessRequestSchema,
  PlatformSubscriptionOverrideRequestSchema,
  PlatformSuspendBusinessRequestSchema,
  PlatformUpdateAdminRequestSchema,
  WasteReasonResponseSchema,
  CreateWasteReasonRequestSchema,
  UpdateWasteReasonRequestSchema,
  CreateWasteLogRequestSchema,
  WasteCostPreviewRequestSchema,
  WasteCostPreviewResponseSchema,
  ReverseWasteLogRequestSchema,
  WasteLogResponseSchema,
  ListWasteLogsQuerySchema,
  WasteReportQuerySchema,
  ApplyPosReturnDispositionsRequestSchema,
} from '@nexstock/contracts';
import { Type } from '@sinclair/typebox';
import Fastify, { type FastifyInstance } from 'fastify';
import { type Kysely } from 'kysely';
import {
  assertDeviceAuthorizedForSync,
  enrollOfflineDevice,
  handleSyncCommand,
  listOfflineDevices,
  listSyncConflicts,
  pullSyncDeltaAndSnapshot,
  resolveSyncConflict,
  revokeOfflineDevice,
} from './modules/sync/index.js';
import {
  acknowledgeOrDeactivateBranchOverride,
  addProductBarcode,
  approvePriceSuggestion,
  archiveCategory,
  archiveProduct,
  restoreProduct,
  createCategory,
  createPriceSuggestion,
  createProduct,
  deleteProductBarcode,
  generateInternalBarcode,
  getCategoryById,
  getPricingAnalyticsDashboard,
  getPricingSettings,
  getProductById,
  getProductMediaAsset,
  getProductPricingRule,
  getSyncCatalogPricingSnapshot,
  getTenantBarcodeSettings,
  listBranchPriceOverrides,
  listCategories,
  listPriceSuggestions,
  listProductBarcodes,
  listProductPriceHistory,
  listProducts,
  lookupMarketPriceReference,
  rejectOrDeferPriceSuggestion,
  updateCategory,
  listUnitsOfMeasure,
  updatePricingSettings,
  updateProduct,
  updateProductBarcode,
  updateTenantBarcodeSettings,
  uploadProductImage,
  upsertProductPricingRule,
  previewLegacyUomCorrection,
  executeLegacyUomCorrection,
} from './modules/cat/index.js';
import {
  type BusinessReportDrilldownQuery,
  type BusinessReportQuery,
  getBusinessReport,
  getBusinessReportDrilldown,
  getDashboardSummary,
} from './modules/reports/index.js';
import {
  convertTenantCurrencyAmount,
  recordTenantExchangeRate,
  upsertTenantLocalizationSettings,
} from './modules/i18n/index.js';
import {
  type AuthServiceConfig,
  DEFAULT_SUPABASE_URL,
  type JwksKeyProvider,
  type JwtVerificationOptions,
  RemoteJwksProvider,
  type SystemRoleCode,
  acceptStaffInvitation,
  assertAuthorized,
  assignMemberRoles,
  cancelStaffInvitation,
  createRole,
  createStaffInvitation,
  deleteRole,
  getEffectiveMemberPermissions,
  getPermissionsCatalog,
  getRoleById,
  getUserProfileAndMemberships,
  handleLogin,
  handleLogout,
  handlePasswordResetRequest,
  handleRefreshToken,
  handleSignUp,
  listMembers,
  listRoles,
  listStaffInvitations,
  provisionTenantMember,
  removeMemberRole,
  resendStaffInvitation,
  resolveMemberAuthorizationContext,
  revokeMemberAccess,
  updateMemberLocationScopes,
  updateMemberStatus,
  updateRole,
  validateStaffInvitation,
  validateStaffInvitationCode,
  verifySupabaseJwt,
  cancelAccountDeletionRequest,
  createAccountDeletionRequest,
  getLegalConsentStatus,
  listPlatformDeletionRequests,
  listUserDeletionRequests,
  recordUserLegalConsents,
  reviewPlatformDeletionRequest,
} from './modules/iam/index.js';
import {
  createBatch,
  createStocktakeSession,
  getBatchById,
  getInventoryValuation,
  getSerialById,
  getStockMovementById,
  getStocktakeSessionById,
  listBatches,
  generateBarcodeForSerial,
  generateSerialBarcodesForGroup,
  getSerialStockGroupById,
  listFifoCostLayers,
  listInventoryBalances,
  listSerialStockGroups,
  listSerials,
  listStockMovements,
  listStocktakeSessions,
  postStockMovement,
  postStocktakeAdjustments,
  quarantineBatch,
  reconcileInventoryBalances,
  recordSerialGroupPrintLog,
  recordStocktakeCounts,
  registerSerialStock,
  releaseBatch,
  reverseStockMovement,
  reviewStocktakeSession,
  selectFefoBatches,
  submitStocktakeSession,
  transitionSerialStatus,
  resolveHybridBarcode,
  updateBatchPricing,
  generateBatchBarcode,
  recordBatchBarcodePrintLog,
  getBatchHistory,
  createStockTransfer,
  getStockTransferById,
  listStockTransfers,
  dispatchStockTransfer,
  receiveStockTransfer,
  listStockIntakeLots,
  updateStockIntakeLot,
  listStockConfigAlerts,
  resolveStockConfigAlert,
  enableDynamicBatchTracking,
  ensureDefaultWasteReasons,
  listWasteReasons,
  createWasteReason,
  updateWasteReason,
  previewWasteLogCost,
  createWasteLog,
  confirmWasteLog,
  cancelWasteLog,
  reverseWasteLog,
  getWasteLogById,
  listWasteLogs,
  getWasteDashboardAndReport,
} from './modules/inv/index.js';
import {
  archiveBranch,
  createBranch,
  createWarehouse,
  getBranchById,
  getTenantBranding,
  getWarehouseById,
  listBranches,
  listWarehouses,
  onboardBusinessAtomic,
  onboardTenantOrganization,
  restoreBranch,
  setMainBranch,
  updateBranch,
  updateTenantBranding,
  updateWarehouse,
} from './modules/org/index.js';
import {
  approvePurchaseOrder,
  archiveSupplier,
  createPurchaseOrder,
  createSupplier,
  createSupplierReturn,
  getSupplierById,
  linkSupplierProduct,
  listGoodsReceipts,
  listPurchaseOrders,
  listSupplierReturns,
  listSuppliers,
  postGoodsReceipt,
  updateSupplier,
} from './modules/pur/index.js';
import {
  checkoutSale,
  closePosShift,
  createPosRegister,
  createPosReturn,
  createPosShiftAdjustment,
  ensureDefaultPosRegisterForBranch,
  getActivePosShift,
  getReceiptData,
  getSaleById,
  getSalesSummary,
  listAuthorizedRegisters,
  listPosReturnsForSale,
  applyPosReturnDispositions,
  listPosShifts,
  listSales,
  openPosShift,
  searchPosProducts,
  settlePosReturnRefund,
  updatePosRegister,
  voidSale,
} from './modules/pos/index.js';
import {
  approvePayrollRun,
  cancelPayrollRun,
  createEmployee,
  createPayrollRun,
  createSalaryStructure,
  deleteEmployeeDocument,
  generatePayslip,
  getActiveSalaryStructure,
  getEmployeeActivity,
  getEmployeeById,
  getMyEmployee,
  getEmployeeDocument,
  getEmployeeDocumentContent,
  getEmployeeProfile,
  getPayrollRunById,
  getPayrollSummaryReport,
  getSalaryStructureHistory,
  linkEmployeeUser,
  listEmployeeDocuments,
  listEmployees,
  listPayrollRuns,
  recordPayrollPayment,
  submitPayrollRunForApproval,
  updateEmployee,
  updateEmployeeStatus,
  updatePayrollItemAdjustments,
  uploadEmployeeDocument,
  createWorkSchedule,
  getActiveWorkSchedule,
  listWorkSchedules,
  checkIn,
  checkOut,
  recordManualAttendance,
  listAttendance,
  createLeaveRequest,
  reviewLeaveRequest,
  listLeaveRequests,
  getLeaveBalances,
  createOrgHoliday,
  listOrgHolidays,
  deleteOrgHoliday,
  getOrgPayrollSettings,
  updateOrgPayrollSettings,
  validatePrePayrollRun,
} from './modules/hrm/index.js';
import {
  approveExpense,
  createExpense,
  createExpenseCategory,
  deleteExpense,
  deleteExpenseAttachment,
  deleteExpenseCategory,
  getExpenseAttachmentContent,
  getExpenseById,
  getExpenseSummaryReport,
  listExpenseAttachments,
  listExpenseCategories,
  listExpenses,
  recordExpensePayment,
  rejectExpense,
  submitExpenseForApproval,
  updateExpense,
  updateExpenseCategory,
  uploadExpenseAttachment,
} from './modules/expenses/index.js';
import {
  createCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
  createCustomerCreditAccount,
  getCreditAccountById,
  getCreditAccountByCustomerId,
  listCreditAccounts,
  updateCreditAccountStatus,
  manageCreditLimit,
  listCreditLimitHistory,
  createManualCreditTransaction,
  getCreditTransactionById,
  listCreditTransactions,
  recordCustomerCreditPayment,
  reverseCustomerCreditPayment,
  listCreditPayments,
  allocateUnappliedPayment,
  getPaymentReceipt,
  getOrInitCreditSettings,
  updateCreditSettings,
  calculateAndAccrueInterest,
  calculateAndApplyLateFees,
  waiveInterestOrLateFee,
  getAccountAging,
  recordCollectionFollowUp,
  listCollectionHistory,
  processBadDebtWriteOff,
  getCreditDashboardKpis,
  getCreditAgingReport,
  getCustomerCreditStatement,
} from './modules/credit/index.js';
import {
  AppError,
  type NexStockDatabase,
  appendAuditLog,
  assertActiveRoleEnforcesRls,
  enqueueOutboxEvent,
  executeIdempotentMutation,
  generateUuidV7,
  processSyncCommandBatch,
  sanitizeLogMessage,
  type TenantTransactionContext,
  withTenantTransaction,
  withAppUserTransaction,
  withPlatformAdminTransaction,
  realtimeEventHub,
  type RealtimeEventPayload,
} from './modules/shared/index.js';
import {
  type SubscriptionPlanCode,
  type OnlineGatewayProviderCode,
  adminOverrideBusinessSubscription,
  assertFeatureEntitlement,
  assertModuleEntitlement,
  assertSubscriptionEntitlement,
  calculateServerSubscriptionPricing,
  cancelScheduledSubscriptionDowngrade,
  cancelTenantSubscription,
  createBranchAddonCheckout,
  createOnlineGatewayPaymentSession,
  createPlatformEnterpriseQuote,
  createRenewalInvoice,
  createSubscriptionCheckoutInvoice,
  defaultManualBillingAdapter,
  evaluateSubscriptionLifecycle,
  exportPlatformAnalyticsCsv,
  getAuthorizedPaymentProofBytes,
  getOnlineGatewayAdapter,
  getPlatformAdminSecurityProfile,
  getPlatformAnalyticsOverview,
  getPlatformBankSettings,
  getPlatformBusinessDetail,
  getTenantSubscriptionEntitlement,
  getTenantSubscriptionUsage,
  getTenantSupportOptions,
  issueSubscriptionInvoice,
  listBackupVerificationRuns,
  listPlatformAdminAccounts,
  listPlatformAuditLogs,
  listPlatformBusinesses,
  listPlatformEnterpriseEnquiries,
  listPlatformPaymentSubmissions,
  listPlatformPlanConfigHistory,
  listPlatformSystemAlerts,
  listSubscriptionPlans,
  listTenantEnterpriseEnquiries,
  listTenantPaymentSubmissions,
  listTenantPlanHistory,
  listTenantSubscriptionInvoices,
  listTenantSubscriptionNotifications,
  markAllSubscriptionNotificationsRead,
  markSubscriptionNotificationRead,
  processOnlineGatewayWebhook,
  provisionPlatformAdminAccount,
  recordSystemAlertSafe,
  resolvePlatformSystemAlert,
  respondToEnterpriseQuote,
  restorePlatformBusiness,
  runBackupAndIntegrityVerification,
  scheduleSubscriptionDowngrade,
  verifyPlatformAdminPinOutcome,
  changePlatformAdminPin,
  startTenantFreeTrial,
  submitEnterpriseEnquiry,
  submitManualBankTransferPayment,
  suspendPlatformBusiness,
  sweepExpiredSubscriptionsPlatformBatch,
  reactivateTenantSubscriptionCancellation,
  updatePlatformAdminAccount,
  updatePlatformBankSettings,
  updatePlatformEnterpriseEnquiryStatus,
  updatePlatformPlanConfig,
  updateSubscriptionLifecycleAndOverride,
  verifyManualPaymentSubmission,
  setNotificationDispatchDb,
  getPushConfigForTenantUser,
  registerDevicePushSubscription,
  unregisterDevicePushSubscription,
  listUserPushSubscriptions,
  listUnifiedTenantNotifications,
  markUnifiedNotificationRead,
  markAllUnifiedNotificationsRead,
  previewPlatformAnnouncementRecipients,
  createPlatformAnnouncement,
  listPlatformAnnouncements,
} from './modules/sub/index.js';

export { DEFAULT_SUPABASE_URL };
export const DEFAULT_SUPABASE_JWKS_URL = `${DEFAULT_SUPABASE_URL}/auth/v1/.well-known/jwks.json`;
export const DEFAULT_SUPABASE_JWT_ISSUER = `${DEFAULT_SUPABASE_URL}/auth/v1`;
export const DEFAULT_SUPABASE_JWT_AUDIENCE = 'authenticated';

export interface BuildAppOptions {
  readonly db: Kysely<NexStockDatabase>;
  readonly jwksProvider?: JwksKeyProvider | undefined;
  readonly jwtVerificationOptions?: Partial<JwtVerificationOptions> | undefined;
  readonly authServiceConfig?: AuthServiceConfig | undefined;
}

const KernelAuditMutationBodySchema = Type.Object(
  {
    action: Type.String({ minLength: 1, maxLength: 120 }),
    resourceType: Type.String({ minLength: 1, maxLength: 80 }),
    resourceId: UuidSchema,
    amount: DecimalMoneyStringSchema,
    simulateFailureAfterInsert: Type.Optional(Type.Boolean()),
  },
  { additionalProperties: false },
);

const KernelAuditMutationResponseSchema = Type.Object({
  auditLogId: UuidSchema,
  outboxEventId: UuidSchema,
  tenantId: UuidSchema,
  action: Type.String(),
  amount: DecimalMoneyStringSchema,
});

const KernelAuditLogListResponseSchema = Type.Object({
  items: Type.Array(
    Type.Object({
      id: UuidSchema,
      tenantId: UuidSchema,
      actorUserId: UuidSchema,
      action: Type.String(),
      resourceType: Type.String(),
      resourceId: UuidSchema,
    }),
  ),
});

export async function buildApp(
  options: BuildAppOptions,
): Promise<FastifyInstance> {
  setNotificationDispatchDb(options.db);
  const jwksUrl =
    process.env['SUPABASE_JWKS_URL'] ?? DEFAULT_SUPABASE_JWKS_URL;
  const jwksProvider =
    options.jwksProvider ?? new RemoteJwksProvider({ jwksUrl });

  const jwtOptions: JwtVerificationOptions = {
    expectedIssuer:
      options.jwtVerificationOptions?.expectedIssuer ??
      process.env['SUPABASE_JWT_ISSUER'] ??
      DEFAULT_SUPABASE_JWT_ISSUER,
    expectedAudience:
      options.jwtVerificationOptions?.expectedAudience ??
      process.env['SUPABASE_JWT_AUDIENCE'] ??
      DEFAULT_SUPABASE_JWT_AUDIENCE,
    ...(options.jwtVerificationOptions?.allowedAlgorithms
      ? { allowedAlgorithms: options.jwtVerificationOptions.allowedAlgorithms }
      : {}),
    ...(options.jwtVerificationOptions?.clockToleranceSeconds !== undefined
      ? {
          clockToleranceSeconds:
            options.jwtVerificationOptions.clockToleranceSeconds,
        }
      : {}),
    ...(options.jwtVerificationOptions?.nowMs
      ? { nowMs: options.jwtVerificationOptions.nowMs }
      : {}),
    ...(options.jwtVerificationOptions?.legacyHs256SharedSecret
      ? {
          legacyHs256SharedSecret:
            options.jwtVerificationOptions.legacyHs256SharedSecret,
        }
      : {}),
  };

  const app = Fastify({
    logger: false,
    genReqId: () => `req_${generateUuidV7()}`,
    bodyLimit: 10 * 1024 * 1024,
    ajv: {
      customOptions: {
        coerceTypes: false,
        allErrors: true,
      },
    },
  })
    .setValidatorCompiler(TypeBoxValidatorCompiler)
    .withTypeProvider<TypeBoxTypeProvider>();

  // CORS Support for Browser Web UI Preview & Local Development
  app.addHook('onRequest', async (request, reply) => {
    reply.header('access-control-allow-origin', '*');
    reply.header(
      'access-control-allow-methods',
      'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    );
    reply.header(
      'access-control-allow-headers',
      'Content-Type, Authorization, x-tenant-id, x-branch-id, x-device-id, x-user-id, idempotency-key',
    );
    reply.header('access-control-expose-headers', 'x-idempotent-replayed');
    reply.header('access-control-max-age', '600');

    if (
      (request.method === 'POST' || request.method === 'DELETE' || request.method === 'PATCH') &&
      request.headers['content-type']?.includes('application/json') &&
      (!request.headers['content-length'] || request.headers['content-length'] === '0')
    ) {
      delete request.headers['content-type'];
    }

    if (request.method === 'OPTIONS') {
      return reply.status(204).send();
    }
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'NexStock Modular Monolith API',
        version: '0.1.0',
        description:
          'Universal Inventory Management and Point-of-Sale (POS) SaaS API (Fastify + TypeBox + Kysely)',
      },
    },
  });

  // RFC 9457 Problem Details Error Handler (NEX-DOC-07 Section 6)
  app.setErrorHandler((error, request, reply) => {
    const traceId = String(request.id);

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        console.error('[NexStock Server Error]', {
          traceId,
          route: request.url,
          method: request.method,
          status: error.statusCode,
          errorCode: error.errorCode,
          title: error.title,
          detail: sanitizeLogMessage(error.message),
        });
      } else if (request.url.startsWith('/v1/auth')) {
        console.warn('[NexStock Auth Diagnostic]', {
          traceId,
          route: request.url,
          method: request.method,
          status: error.statusCode,
          errorCode: error.errorCode,
          detail: sanitizeLogMessage(error.message),
        });
      }

      if (
        error.errorCode === 'SUB_PLATFORM_ADMIN_REQUIRED' ||
        error.errorCode === 'SUB_PLATFORM_MFA_REQUIRED' ||
        error.errorCode === 'SUB_PLATFORM_PIN_REQUIRED'
      ) {
        void recordSystemAlertSafe(options.db, {
          eventCategory: 'UNAUTHORIZED_ACCESS',
          severity: 'WARNING',
          summary: `${error.errorCode} on ${request.method} ${request.url}`,
          details: { errorCode: error.errorCode, route: request.url },
          traceId,
        });
      } else if (error.errorCode === 'SUB_WEBHOOK_SIGNATURE_INVALID') {
        void recordSystemAlertSafe(options.db, {
          eventCategory: 'WEBHOOK_FAILURE',
          severity: 'WARNING',
          summary: `Invalid payment gateway webhook signature on ${request.url}`,
          details: { route: request.url },
          traceId,
        });
      } else if (error.statusCode >= 500) {
        void recordSystemAlertSafe(options.db, {
          eventCategory: 'DB_ERROR',
          severity: 'CRITICAL',
          summary: `Server error (${error.statusCode}) on ${request.method} ${request.url}`,
          details: { errorCode: error.errorCode, detail: sanitizeLogMessage(error.message) },
          traceId,
        });
      }

      return reply
        .status(error.statusCode)
        .header('content-type', 'application/problem+json')
        .send(error.toProblemDetails(traceId, request.url));
    }

    const fastifyErr = error as {
      validation?: unknown;
      statusCode?: number;
      message?: string;
    };
    if (fastifyErr.validation) {
      console.warn('[NexStock Validation Failed]', {
        traceId,
        route: request.url,
        method: request.method,
        status: 400,
        message: sanitizeLogMessage(fastifyErr.message ?? 'Payload failed validation'),
      });

      return reply
        .status(400)
        .header('content-type', 'application/problem+json')
        .send({
          type: 'https://api.nexstock.io/errors/err-validation-failed',
          title: 'Request Validation Failed',
          status: 400,
          detail: fastifyErr.message ?? 'Payload failed TypeBox validation.',
          instance: request.url,
          errorCode: 'ERR_VALIDATION_FAILED',
          traceId,
          extensions: { validation: fastifyErr.validation },
        });
    }

    if (
      fastifyErr.statusCode &&
      fastifyErr.statusCode >= 400 &&
      fastifyErr.statusCode < 500
    ) {
      console.warn('[NexStock Request Error]', {
        traceId,
        route: request.url,
        method: request.method,
        status: fastifyErr.statusCode,
        message: sanitizeLogMessage(fastifyErr.message ?? 'Client request rejected'),
      });

      return reply
        .status(fastifyErr.statusCode)
        .header('content-type', 'application/problem+json')
        .send({
          type: 'https://api.nexstock.io/errors/err-bad-request',
          title: 'Bad Request',
          status: fastifyErr.statusCode,
          detail: fastifyErr.message ?? 'Client request rejected.',
          instance: request.url,
          errorCode: 'ERR_BAD_REQUEST',
          traceId,
        });
    }

    const errObj = error as Record<string, unknown>;
    const sanitizedMsg =
      error instanceof Error
        ? sanitizeLogMessage(error.message)
        : sanitizeLogMessage(String(error));

    console.error('[NexStock Unhandled Error]', {
      traceId,
      route: request.url,
      method: request.method,
      status: 500,
      errName: error instanceof Error ? error.name : typeof error,
      errCode: errObj?.['code'],
      errMessage: sanitizedMsg,
    });

    return reply
      .status(500)
      .header('content-type', 'application/problem+json')
      .send({
        type: 'https://api.nexstock.io/errors/err-internal-server-error',
        title: 'Internal Server Error',
        status: 500,
        detail: 'An unexpected internal server error occurred.',
        instance: request.url,
        errorCode: 'ERR_INTERNAL_SERVER_ERROR',
        traceId,
      });
  });

  // 1. Liveness Probe
  app.get(
    '/v1/health/live',
    {
      schema: {
        response: {
          200: HealthStatusResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: 'nexstock-api' as const,
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    }),
  );

  // 2. Readiness Probe (Verifies DB connection & NOBYPASSRLS enforcement)
  app.get(
    '/v1/health/ready',
    {
      schema: {
        response: {
          200: HealthStatusResponseSchema,
          500: ProblemDetailsSchema,
          503: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      try {
        const probeTenantId = '00000000-0000-7000-8000-000000000000';
        const probeUserId = '00000000-0000-7000-8000-000000000000';
        await withTenantTransaction(
          options.db,
          {
            tenantId: probeTenantId,
            userId: probeUserId,
            traceId,
          },
          async (trx) => {
            await assertActiveRoleEnforcesRls(trx);
          },
        );
        return {
          status: 'ok' as const,
          service: 'nexstock-api' as const,
          version: '0.1.0',
          timestamp: new Date().toISOString(),
        };
      } catch (err) {
        const errObj = err as Record<string, unknown>;
        request.log.error(
          {
            probe: 'readiness',
            traceId,
            errName: err instanceof Error ? err.name : typeof err,
            errCode: errObj?.['code'],
            errMessage:
              err instanceof Error
                ? sanitizeLogMessage(err.message)
                : String(err),
          },
          '[NexStock Readiness Probe Failed]',
        );

        return reply
          .status(503)
          .header('content-type', 'application/problem+json')
          .send({
            type: 'https://api.nexstock.io/errors/err-internal-server-error',
            title: 'Service Unavailable',
            status: 503,
            detail: 'Database readiness check failed.',
            instance: request.url,
            errorCode: 'ERR_INTERNAL_SERVER_ERROR',
            traceId,
          });
      }
    },
  );

  // 3. OpenAPI 3.1 JSON Spec Endpoint
  app.get('/v1/openapi.json', async () => {
    return app.swagger();
  });

  const authConfig: AuthServiceConfig = {
    supabaseUrl:
      options.authServiceConfig?.supabaseUrl ??
      process.env['SUPABASE_URL'] ??
      DEFAULT_SUPABASE_URL,
    supabaseAnonKey:
      options.authServiceConfig?.supabaseAnonKey ??
      process.env['SUPABASE_ANON_KEY'] ??
      process.env['SUPABASE_PUBLISHABLE_KEY'],
    isDevOrTestMode: options.authServiceConfig?.isDevOrTestMode,
  };

  // ==========================================================================
  // Phase 5.0 Authentication & User Profile Endpoints
  // ==========================================================================

  // Auth 1: Sign Up
  app.post(
    '/v1/auth/signup',
    {
      schema: {
        body: SignUpRequestSchema,
        response: {
          201: SignUpResponseSchema,
          400: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await handleSignUp(
        options.db,
        authConfig,
        request.body,
        traceId,
      );
      return reply.status(201).send(result);
    },
  );

  // Auth 2: Log In
  app.post(
    '/v1/auth/login',
    {
      schema: {
        body: LoginRequestSchema,
        response: {
          200: LoginResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await handleLogin(
        options.db,
        authConfig,
        request.body,
        traceId,
      );
      return reply.send(result);
    },
  );

  // Auth 3: Log Out
  app.post(
    '/v1/auth/logout',
    {
      schema: {
        response: {
          200: Type.Object({
            success: Type.Boolean(),
            message: Type.String(),
          }),
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const token = request.headers.authorization?.replace(/^Bearer\s+/i, '');
      const result = await handleLogout(authConfig, token, traceId);
      return reply.send(result);
    },
  );

  // Auth 4: Refresh Token
  app.post(
    '/v1/auth/refresh',
    {
      schema: {
        body: RefreshTokenRequestSchema,
        response: {
          200: Type.Object({
            token: Type.String(),
            refreshToken: Type.Optional(Type.String()),
            expiresIn: Type.Optional(Type.Integer()),
          }),
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await handleRefreshToken(authConfig, request.body, traceId);
      return reply.send(result);
    },
  );

  // Auth 5: Password Recovery Request
  app.post(
    '/v1/auth/recover',
    {
      schema: {
        body: PasswordResetRequestSchema,
        response: {
          200: Type.Object({
            message: Type.String(),
          }),
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await handlePasswordResetRequest(
        authConfig,
        request.body,
        undefined,
        traceId,
      );
      return reply.send(result);
    },
  );

  // Auth 6: Get Current User Profile & Memberships
  app.get(
    '/v1/auth/me',
    {
      schema: {
        headers: Type.Object({
          authorization: Type.Optional(Type.String()),
        }),
        response: {
          200: UserMeResponseSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const traceId = String(request.id);
      const result = await getUserProfileAndMemberships(
        options.db,
        principal.userId,
        traceId,
      );
      return reply.send(result);
    },
  );

  // Auth 7: Validate Staff Invitation Token / Code (Public)
  app.get(
    '/v1/auth/invitations/validate',
    {
      schema: {
        querystring: Type.Object({
          token: Type.Optional(Type.String({ minLength: 4 })),
          code: Type.Optional(Type.String({ minLength: 4, maxLength: 4 })),
        }),
        response: {
          200: ValidateInvitationResponseSchema,
          400: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          410: ProblemDetailsSchema,
          423: ProblemDetailsSchema,
          429: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const identifier = (request.query.code || request.query.token || '').trim();
      if (!identifier) {
        throw new AppError({
          statusCode: 400,
          errorCode: 'IAM_INVITATION_CODE_INVALID',
          title: 'Invitation Code Required',
          detail: 'Either a valid 4-digit code or invitation token must be provided.',
          extensions: { traceId },
        });
      }
      const result = await validateStaffInvitation(
        options.db,
        identifier,
        traceId,
        request.ip,
      );
      return reply.send(result);
    },
  );

  // Auth 7b: Validate Staff Invitation Code (Public - 4 Digit Code Redesign)
  app.post(
    '/v1/auth/invitations/validate-code',
    {
      schema: {
        body: ValidateInvitationCodeRequestSchema,
        response: {
          200: ValidateInvitationResponseSchema,
          400: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          410: ProblemDetailsSchema,
          423: ProblemDetailsSchema,
          429: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await validateStaffInvitationCode(
        options.db,
        request.body,
        traceId,
        request.ip,
      );
      return reply.send(result);
    },
  );

  // Auth 8: Accept Staff Invitation & Provision Account (Public)
  app.post(
    '/v1/auth/invitations/accept',
    {
      schema: {
        body: AcceptInvitationRequestSchema,
        response: {
          200: LoginResponseSchema,
          400: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          410: ProblemDetailsSchema,
          423: ProblemDetailsSchema,
          429: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const traceId = String(request.id);
      const result = await acceptStaffInvitation(
        options.db,
        authConfig,
        request.body,
        traceId,
        request.ip,
      );
      return reply.send(result);
    },
  );

  // ==========================================================================
  // Legal & Compliance Center Endpoints (Consents & Account/Workspace Deletion)
  // ==========================================================================

  app.get(
    '/v1/legal/consents',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        response: {
          200: LegalConsentStatusResponseSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await getLegalConsentStatus(
        options.db,
        principal.userId,
        String(request.id),
      );
      return reply.send(result);
    },
  );

  app.post(
    '/v1/legal/consents',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
            'x-tenant-id': Type.Optional(UuidSchema),
          },
          { additionalProperties: true },
        ),
        body: RecordLegalConsentsRequestSchema,
        response: {
          200: LegalConsentStatusResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantIdHeader =
        typeof request.headers['x-tenant-id'] === 'string'
          ? request.headers['x-tenant-id']
          : undefined;
      const userAgentHeader =
        typeof request.headers['user-agent'] === 'string'
          ? request.headers['user-agent']
          : undefined;
      const result = await recordUserLegalConsents(
        options.db,
        principal.userId,
        request.body,
        String(request.id),
        tenantIdHeader,
        userAgentHeader,
      );
      return reply.send(result);
    },
  );

  app.get(
    '/v1/legal/deletion-requests',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
            'x-tenant-id': Type.Optional(UuidSchema),
          },
          { additionalProperties: true },
        ),
        response: {
          200: ListAccountDeletionRequestsResponseSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantIdHeader =
        typeof request.headers['x-tenant-id'] === 'string'
          ? request.headers['x-tenant-id']
          : undefined;
      const result = await listUserDeletionRequests(
        options.db,
        principal.userId,
        String(request.id),
        tenantIdHeader,
      );
      return reply.send(result);
    },
  );

  app.post(
    '/v1/legal/deletion-requests',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
            'x-tenant-id': Type.Optional(UuidSchema),
          },
          { additionalProperties: true },
        ),
        body: CreateAccountDeletionRequestSchema,
        response: {
          201: AccountDeletionRequestResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantIdHeader =
        typeof request.headers['x-tenant-id'] === 'string'
          ? request.headers['x-tenant-id']
          : undefined;
      const result = await createAccountDeletionRequest(
        options.db,
        principal.userId,
        request.body,
        String(request.id),
        tenantIdHeader,
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/legal/deletion-requests/:requestId/cancel',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        params: Type.Object(
          { requestId: UuidSchema },
          { additionalProperties: false },
        ),
        response: {
          200: AccountDeletionRequestResponseSchema,
          401: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await cancelAccountDeletionRequest(
        options.db,
        principal.userId,
        request.params.requestId,
        String(request.id),
      );
      return reply.send(result);
    },
  );

  // ==========================================================================
  // Phase 5.0 Business Onboarding Endpoints
  // ==========================================================================

  // Onboard 1: Atomic Business Setup (Tenant + First Branch + Stockroom + POS Register)
  app.post(
    '/v1/org/onboard',
    {
      schema: {
        headers: Type.Object({
          authorization: Type.Optional(Type.String()),
        }),
        body: OnboardBusinessRequestSchema,
        response: {
          201: OnboardBusinessResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const traceId = String(request.id);
      const idempotencyKey = (request.headers as Record<string, string | undefined>)['idempotency-key'];
      const result = await onboardBusinessAtomic(options.db, {
        userId: principal.userId,
        userEmail: principal.email,
        idempotencyKey,
        request: request.body,
        traceId,
      });
      await withTenantTransaction(
        options.db,
        { tenantId: result.tenant.id, userId: principal.userId, traceId },
        (trx) => ensureDefaultWasteReasons(trx),
      );
      return reply.status(201).send(result);
    },
  );

  // Onboard 2: List My Tenants / Businesses
  app.get(
    '/v1/org/my-tenants',
    {
      schema: {
        headers: Type.Object({
          authorization: Type.Optional(Type.String()),
        }),
        response: {
          200: Type.Array(TenantMembershipSummarySchema),
          401: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const traceId = String(request.id);
      const result = await getUserProfileAndMemberships(
        options.db,
        principal.userId,
        traceId,
      );
      return reply.send(result.memberships);
    },
  );

  // 4. Tenant-Scoped Idempotent Kernel Mutation Endpoint
  app.post(
    '/v1/kernel/audit-mutations',
    {
      schema: {
        headers: IdempotentMutationHeadersSchema,
        body: KernelAuditMutationBodySchema,
        response: {
          201: KernelAuditMutationResponseSchema,
          400: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const tenantId = request.headers['x-tenant-id'];
      const userId =
        request.headers['x-user-id'] ?? '0192b4a0-0000-7000-8000-000000000001';
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId, traceId },
        async (trx) => {
          return executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: 'POST /v1/kernel/audit-mutations',
            requestPayload: request.body,
            execute: async (innerTrx) => {
              const auditLogId = await appendAuditLog(innerTrx, {
                action: request.body.action,
                resourceType: request.body.resourceType,
                resourceId: request.body.resourceId,
                metadata: { amount: request.body.amount },
              });

              const outboxEventId = await enqueueOutboxEvent(innerTrx, {
                aggregateType: request.body.resourceType,
                aggregateId: request.body.resourceId,
                eventType: `${request.body.action}_RECORDED`,
                payload: { auditLogId, amount: request.body.amount },
              });

              if (request.body.simulateFailureAfterInsert) {
                throw new AppError({
                  statusCode: 409,
                  errorCode: 'INV_INSUFFICIENT_AVAILABLE_STOCK',
                  title: 'Simulated Domain Rollback',
                  detail:
                    'Simulated failure after insert to verify atomic transaction rollback.',
                });
              }

              return {
                statusCode: 201,
                body: {
                  auditLogId,
                  outboxEventId,
                  tenantId,
                  action: request.body.action,
                  amount: request.body.amount,
                },
              };
            },
          });
        },
      );

      return reply
        .status(outcome.statusCode as 201)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  // 5. Tenant-Scoped Audit Log Query (Demonstrates RLS Isolation without explicit WHERE tenant_id)
  app.get(
    '/v1/kernel/audit-logs',
    {
      schema: {
        headers: TenantContextHeadersSchema,
        response: {
          200: KernelAuditLogListResponseSchema,
        },
      },
    },
    async (request) => {
      const tenantId = request.headers['x-tenant-id'];
      const userId =
        request.headers['x-user-id'] ?? '0192b4a0-0000-7000-8000-000000000001';
      const traceId = String(request.id);

      const rows = await withTenantTransaction(
        options.db,
        { tenantId, userId, traceId },
        async (trx) => {
          return trx
            .selectFrom('audit_logs')
            .select([
              'id',
              'tenant_id',
              'actor_user_id',
              'action',
              'resource_type',
              'resource_id',
            ])
            .orderBy('id', 'asc')
            .execute();
        },
      );

      return {
        items: rows.map((r) => ({
          id: r.id,
          tenantId: r.tenant_id,
          actorUserId: r.actor_user_id,
          action: r.action,
          resourceType: r.resource_type,
          resourceId: r.resource_id,
        })),
      };
    },
  );

  // 6. Foundation Offline Sync Push Batch Endpoint (Savepoint Isolation & Quarantine)
  app.post(
    '/v1/sync/push',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: SyncPushBatchRequestSchema,
        response: {
          200: SyncPushBatchResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        {
          tenantId,
          userId: principal.userId,
          deviceId: request.body.deviceId,
          traceId,
        },
        async (trx) => {
          await assertDeviceAuthorizedForSync(trx, request.body.deviceId, {
            requireEnrolled: true,
            branchId: request.body.branchId,
            commands: request.body.commands,
          });
          return processSyncCommandBatch({
            trx,
            deviceId: request.body.deviceId,
            branchId: request.body.branchId,
            commands: request.body.commands,
            handler: (cmdTrx, envelope) => handleSyncCommand(cmdTrx, envelope),
          });
        },
      );
    },
  );

  // 6b. Sync Approved Catalog & Branch Pricing Snapshot (Read-Only for Offline POS)
  app.get(
    '/v1/sync/catalog-pricing',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            deviceId: Type.Optional(UuidSchema),
          },
          { additionalProperties: false },
        ),
        response: {
          200: SyncCatalogPricingResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          const devId =
            request.query.deviceId ??
            (typeof request.headers['x-device-id'] === 'string'
              ? request.headers['x-device-id']
              : undefined);
          if (devId) {
            await assertDeviceAuthorizedForSync(trx, devId);
          }
          return getSyncCatalogPricingSnapshot(trx, request.query);
        },
      );
    },
  );

  // 6c. Sync Pull & Reconciliation Delta (Phase 9.6 / 9.7 / 9.9)
  app.get(
    '/v1/sync/pull',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            deviceId: Type.Optional(UuidSchema),
            since: Type.Optional(Type.String()),
          },
          { additionalProperties: false },
        ),
        response: {
          200: SyncPullResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => pullSyncDeltaAndSnapshot(trx, request.query),
      );
    },
  );

  // 6d. List Sync Conflicts (Phase 9.7)
  app.get(
    '/v1/sync/conflicts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            deviceId: Type.Optional(UuidSchema),
            status: Type.Optional(SyncConflictStatusSchema),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(SyncConflictRecordSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSyncConflicts(trx, request.query),
      );
    },
  );

  // 6e. Resolve / Reconcile a Sync Conflict (Phase 9.7)
  app.post(
    '/v1/sync/conflicts/:conflictId/resolve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ conflictId: UuidSchema }),
        body: ResolveSyncConflictRequestSchema,
        response: {
          200: ResolveSyncConflictResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          resolveSyncConflict(trx, request.params.conflictId, request.body),
      );
    },
  );

  // 6f. Offline Device Enrollment, Listing & Revocation (Phase 9.9)
  app.get(
    '/v1/sync/devices',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          { branchId: Type.Optional(UuidSchema) },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(OfflineDeviceRecordSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listOfflineDevices(trx, request.query.branchId),
      );
    },
  );

  app.post(
    '/v1/sync/devices/enroll',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: EnrollOfflineDeviceRequestSchema,
        response: {
          200: OfflineDeviceRecordSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        {
          tenantId,
          userId: principal.userId,
          deviceId: request.body.deviceId,
          traceId,
        },
        (trx) =>
          (async () => {
            const isMobilePlatform =
              request.body.clientPlatform === 'MOBILE_APP' ||
              request.body.clientPlatform === 'MOBILE_PWA' ||
              request.body.clientPlatform === 'FLUTTER_MOBILE';
            const featureKey = isMobilePlatform
              ? 'mobileOfflinePos'
              : 'desktopOfflinePos';
            await assertSubscriptionEntitlement(trx, {
              requireWriteAccess: true,
            });
            await assertFeatureEntitlement(
              trx,
              featureKey,
              'Offline device sync requires a Pro or Enterprise subscription plan.',
            );
            return enrollOfflineDevice(trx, request.body);
          })(),
      );
    },
  );

  app.post(
    '/v1/sync/devices/:deviceId/revoke',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ deviceId: UuidSchema }),
        body: RevokeOfflineDeviceRequestSchema,
        response: {
          200: OfflineDeviceRecordSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          revokeOfflineDevice(trx, request.params.deviceId, request.body.reason),
      );
    },
  );

  // ==========================================================================
  // Milestone 1 Routes: IAM, ORG, SUB, I18N (JWT Verified + 3D RBAC + RLS)
  // ==========================================================================

  // 7. Onboard Tenant Organization
  app.post(
    '/v1/org/tenants/onboard',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            slug: Type.String({ minLength: 2, maxLength: 64 }),
            legalName: Type.String({ minLength: 2, maxLength: 160 }),
            baseCurrency: CurrencyCodeSchema,
            defaultLocale: Type.Optional(Type.String()),
            defaultTimezone: Type.Optional(Type.String()),
            countryCode: Type.Optional(Type.String({ pattern: '^[A-Z]{2}$' })),
            ownerEmail: Type.String({ minLength: 3, maxLength: 160 }),
            ownerFullName: Type.String({ minLength: 2, maxLength: 160 }),
            planCode: Type.Optional(
              Type.Union([
                Type.Literal('STARTER'),
                Type.Literal('GROWTH'),
                Type.Literal('SCALE'),
                Type.Literal('PROFESSIONAL'),
                Type.Literal('ENTERPRISE'),
              ]),
            ),
            trialDays: Type.Optional(Type.Integer({ minimum: 1, maximum: 90 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          const onboarded = await onboardTenantOrganization(trx, {
            slug: request.body.slug,
            legalName: request.body.legalName,
            baseCurrency: request.body.baseCurrency,
            defaultLocale: request.body.defaultLocale,
            defaultTimezone: request.body.defaultTimezone,
            countryCode: request.body.countryCode,
            ownerEmail: request.body.ownerEmail,
            ownerFullName: request.body.ownerFullName,
            planCode: request.body.planCode as SubscriptionPlanCode | undefined,
            trialDays: request.body.trialDays,
          });
          await ensureDefaultWasteReasons(trx);
          return onboarded;
        },
      );

      return reply.status(201).send(result);
    },
  );

  // 8. Create Branch (Enforces JWT + 3D RBAC + SUB Quota + Auto Default Warehouse)
  for (const path of ['/v1/org/branches', '/v1/branches'] as const) {
    app.post(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          body: CreateBranchRequestSchema,
          response: {
            201: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            409: ProblemDetailsSchema,
          },
        },
      },
      async (request, reply) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        const branch = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return createBranch(trx, request.body);
          },
        );

        return reply.status(201).send(branch);
      },
    );
  }

  // 9. List Branches (Enforces JWT + 3D Location Scope Filter + RLS + Status/Search Filter)
  const listBranchesQuerySchema = Type.Optional(
    Type.Object({
      status: Type.Optional(
        Type.Union([
          Type.Literal('ACTIVE'),
          Type.Literal('ARCHIVED'),
          Type.Literal('ALL'),
        ]),
      ),
      search: Type.Optional(Type.String({ maxLength: 160 })),
    }),
  );

  for (const path of ['/v1/org/branches', '/v1/branches'] as const) {
    app.get(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          querystring: listBranchesQuerySchema,
          response: {
            200: Type.Object({
              items: Type.Array(BranchResponseSchema),
            }),
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);
        const q = (request.query ?? {}) as {
          status?: 'ACTIVE' | 'ARCHIVED' | 'ALL';
          search?: string;
        };

        const items = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return listBranches(trx, {
              status: q.status,
              search: q.search,
            });
          },
        );

        return { items: [...items] };
      },
    );
  }

  // 10. Get Branch by ID (Enforces JWT + Branch Scope + RLS)
  for (const path of ['/v1/org/branches/:branchId', '/v1/branches/:branchId'] as const) {
    app.get(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          params: Type.Object({ branchId: UuidSchema }),
          response: {
            200: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            404: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        return withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return getBranchById(trx, request.params.branchId);
          },
        );
      },
    );
  }

  // 11. Update Branch (Enforces JWT + Branch Scope + SUB Write Entitlement)
  for (const path of ['/v1/org/branches/:branchId', '/v1/branches/:branchId'] as const) {
    app.patch(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          params: Type.Object({ branchId: UuidSchema }),
          body: UpdateBranchRequestSchema,
          response: {
            200: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            404: ProblemDetailsSchema,
            409: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        return withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return updateBranch(trx, {
              branchId: request.params.branchId,
              ...request.body,
            });
          },
        );
      },
    );
  }

  // 11a-1. Archive Branch
  for (const path of [
    '/v1/org/branches/:branchId/archive',
    '/v1/branches/:branchId/archive',
  ] as const) {
    app.post(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          params: Type.Object({ branchId: UuidSchema }),
          response: {
            200: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            404: ProblemDetailsSchema,
            409: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        return withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return archiveBranch(trx, request.params.branchId);
          },
        );
      },
    );
  }

  // 11a-2. Restore Archived Branch
  for (const path of [
    '/v1/org/branches/:branchId/restore',
    '/v1/branches/:branchId/restore',
  ] as const) {
    app.post(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          params: Type.Object({ branchId: UuidSchema }),
          response: {
            200: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            404: ProblemDetailsSchema,
            409: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        return withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return restoreBranch(trx, request.params.branchId);
          },
        );
      },
    );
  }

  // 11a-3. Designate Main Branch
  for (const path of [
    '/v1/org/branches/:branchId/set-main',
    '/v1/branches/:branchId/set-main',
  ] as const) {
    app.post(
      path,
      {
        schema: {
          headers: AuthenticatedTenantHeadersSchema,
          params: Type.Object({ branchId: UuidSchema }),
          response: {
            200: BranchResponseSchema,
            401: ProblemDetailsSchema,
            403: ProblemDetailsSchema,
            404: ProblemDetailsSchema,
            409: ProblemDetailsSchema,
          },
        },
      },
      async (request) => {
        const principal = await verifySupabaseJwt(
          request.headers.authorization,
          jwksProvider,
          jwtOptions,
        );
        const tenantId = request.headers['x-tenant-id'];
        const traceId = String(request.id);

        return withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          async (trx) => {
            return setMainBranch(trx, request.params.branchId);
          },
        );
      },
    );
  }

  // 11b. List Warehouses (Enforces JWT + 3D Location Scope Filter + RLS)
  app.get(
    '/v1/org/warehouses',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Optional(
          Type.Object({
            branchId: Type.Optional(UuidSchema),
          }),
        ),
        response: {
          200: Type.Object({
            items: Type.Array(WarehouseResponseSchema),
          }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const items = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          return listWarehouses(trx, {
            branchId: (request.query as { branchId?: string } | undefined)?.branchId,
          });
        },
      );

      return { items: [...items] };
    },
  );

  // 11c. Get Warehouse by ID (Enforces JWT + Warehouse Scope + RLS)
  app.get(
    '/v1/org/warehouses/:warehouseId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ warehouseId: UuidSchema }),
        response: {
          200: WarehouseResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          return getWarehouseById(trx, request.params.warehouseId);
        },
      );
    },
  );

  // 12. Create Warehouse (Enforces JWT + Branch Scope + SUB Quota)
  app.post(
    '/v1/org/warehouses',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateWarehouseRequestSchema,
        response: {
          201: WarehouseResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const warehouse = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          return createWarehouse(trx, request.body);
        },
      );

      return reply.status(201).send(warehouse);
    },
  );

  // 12b. Update Warehouse (Enforces JWT + Branch Scope + SUB Write Entitlement)
  app.patch(
    '/v1/org/warehouses/:warehouseId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ warehouseId: UuidSchema }),
        body: UpdateWarehouseRequestSchema,
        response: {
          200: WarehouseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateWarehouse(trx, request.params.warehouseId, request.body),
      );
    },
  );

  // 12c. Tenant Shop Branding (Thermal Labels & Receipts)
  app.get(
    '/v1/org/branding',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: TenantBrandingResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getTenantBranding(trx),
      );
    },
  );

  app.patch(
    '/v1/org/branding',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpdateTenantBrandingRequestSchema,
        response: {
          200: TenantBrandingResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateTenantBranding(trx, request.body),
      );
    },
  );

  // 13. Provision Organization Member (Enforces JWT + iam:member:manage + SUB Quota)
  app.post(
    '/v1/iam/members',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            userId: UuidSchema,
            email: Type.String({ minLength: 3, maxLength: 160 }),
            fullName: Type.String({ minLength: 2, maxLength: 160 }),
            roleCodes: Type.Array(Type.String({ minLength: 2 }), {
              minItems: 1,
            }),
            allLocationsAccess: Type.Boolean(),
            branchIds: Type.Optional(Type.Array(UuidSchema)),
            warehouseIds: Type.Optional(Type.Array(UuidSchema)),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const member = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'iam:member:manage',
            requireAllLocationsAccess: true,
          });

          const existingMembers = await trx.db
            .selectFrom('tenant_memberships')
            .select(['id'])
            .where('tenant_id', '=', trx.tenantId)
            .where('status', '=', 'ACTIVE')
            .execute();

          await assertSubscriptionEntitlement(trx, {
            requireWriteAccess: true,
            quotaCheck: {
              resource: 'USER',
              currentActiveCount: existingMembers.length,
            },
          });

          return provisionTenantMember(trx, {
            userId: request.body.userId,
            email: request.body.email,
            fullName: request.body.fullName,
            roleCodes: request.body.roleCodes as SystemRoleCode[],
            allLocationsAccess: request.body.allLocationsAccess,
            branchIds: request.body.branchIds,
            warehouseIds: request.body.warehouseIds,
          });
        },
      );

      return reply.status(201).send(member);
    },
  );

  // 13b. Permissions Catalog (Phase 7.2)
  app.get(
    '/v1/iam/permissions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: PermissionsCatalogResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return getPermissionsCatalog();
    },
  );

  // 13c. List Roles (Phase 7.2)
  app.get(
    '/v1/iam/roles',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: Type.Array(RoleSummaryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listRoles(trx),
      );
    },
  );

  // 13d. Create Custom Role (Phase 7.2)
  app.post(
    '/v1/iam/roles',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateRoleRequestSchema,
        response: {
          201: RoleDetailResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'customRoles',
            'Custom RBAC roles and permission builder require the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return createRole(trx, request.body);
        },
      );

      return reply.status(201).send(created);
    },
  );

  // 13e. Get Role Details (Phase 7.2)
  app.get(
    '/v1/iam/roles/:roleId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ roleId: UuidSchema }),
        response: {
          200: RoleDetailResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getRoleById(trx, request.params.roleId),
      );
    },
  );

  // 13f. Update Custom Role (Phase 7.2)
  app.patch(
    '/v1/iam/roles/:roleId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ roleId: UuidSchema }),
        body: UpdateRoleRequestSchema,
        response: {
          200: RoleDetailResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'customRoles',
            'Modifying custom RBAC roles requires the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return updateRole(trx, request.params.roleId, request.body);
        },
      );
    },
  );

  // 13g. Delete Custom Role (Phase 7.2)
  app.delete(
    '/v1/iam/roles/:roleId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ roleId: UuidSchema }),
        response: {
          200: Type.Object({
            success: Type.Boolean(),
            roleId: UuidSchema,
          }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => deleteRole(trx, request.params.roleId),
      );
    },
  );

  // 13g. Get Effective Permissions for Calling Member (Phase 7.2 RBAC)
  app.get(
    '/v1/iam/members/me',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: MemberPermissionsResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getEffectiveMemberPermissions(trx),
      );
    },
  );

  // 13h. List Members with Roles & Scopes (Phase 7.2)
  app.get(
    '/v1/iam/members',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: Type.Array(MemberSummaryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listMembers(trx),
      );
    },
  );

  // 13i. Assign Member Roles (Phase 7.2)
  app.put(
    '/v1/iam/members/:membershipId/roles',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ membershipId: UuidSchema }),
        body: AssignMemberRolesRequestSchema,
        response: {
          200: MemberSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });
          return assignMemberRoles(
            trx,
            request.params.membershipId,
            request.body.roleIds,
          );
        },
      );
    },
  );

  // 13j. Remove Member Role (Phase 7.2)
  app.delete(
    '/v1/iam/members/:membershipId/roles/:roleId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          membershipId: UuidSchema,
          roleId: UuidSchema,
        }),
        response: {
          200: MemberSummaryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          removeMemberRole(
            trx,
            request.params.membershipId,
            request.params.roleId,
          ),
      );
    },
  );

  // 13k. Update Member Location Scopes (Phase 7.2)
  app.put(
    '/v1/iam/members/:membershipId/location-scopes',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ membershipId: UuidSchema }),
        body: UpdateMemberLocationScopesRequestSchema,
        response: {
          200: MemberSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertSubscriptionEntitlement(trx, { requireWriteAccess: true });
          return updateMemberLocationScopes(
            trx,
            request.params.membershipId,
            request.body,
          );
        },
      );
    },
  );

  // 13l. Update Member Status (Active/Disabled) (Phase 7.2)
  app.patch(
    '/v1/iam/members/:membershipId/status',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ membershipId: UuidSchema }),
        body: UpdateMemberStatusRequestSchema,
        response: {
          200: MemberSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          const targetStatus =
            typeof request.body === 'object' && request.body && 'status' in request.body
              ? (request.body as { status?: string }).status
              : undefined;
          await assertSubscriptionEntitlement(trx, {
            requireWriteAccess: true,
            ...(targetStatus === 'ACTIVE' ? { quotaCheck: { resource: 'USER' } } : {}),
          });
          return updateMemberStatus(
            trx,
            request.params.membershipId,
            request.body,
          );
        },
      );
    },
  );

  // 13m. Revoke Member Access (Phase 7.2)
  app.delete(
    '/v1/iam/members/:membershipId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ membershipId: UuidSchema }),
        response: {
          200: Type.Object({ success: Type.Boolean(), message: Type.String() }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => revokeMemberAccess(trx, request.params.membershipId),
      );
    },
  );

  // 13n. Create Staff Invitation (Phase 7.2)
  app.post(
    '/v1/iam/invitations',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: InviteStaffRequestSchema,
        response: {
          201: StaffInvitationResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const invitation = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertSubscriptionEntitlement(trx, {
            requireWriteAccess: true,
            quotaCheck: { resource: 'USER', includePendingInvitations: true },
          });
          return createStaffInvitation(trx, request.body);
        },
      );

      return reply.status(201).send(invitation);
    },
  );

  // 13o. List Staff Invitations (Phase 7.2)
  app.get(
    '/v1/iam/invitations',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Optional(
          Type.Object({
            status: Type.Optional(Type.String()),
          }),
        ),
        response: {
          200: Type.Array(StaffInvitationResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          listStaffInvitations(
            trx,
            (request.query as { status?: string } | undefined)?.status,
          ),
      );
    },
  );

  // 13p. Resend Staff Invitation (Phase 7.2)
  app.post(
    '/v1/iam/invitations/:invitationId/resend',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ invitationId: UuidSchema }),
        response: {
          200: StaffInvitationResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => resendStaffInvitation(trx, request.params.invitationId),
      );
    },
  );

  // 13q. Cancel Staff Invitation (Phase 7.2)
  app.post(
    '/v1/iam/invitations/:invitationId/cancel',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ invitationId: UuidSchema }),
        response: {
          200: StaffInvitationResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => cancelStaffInvitation(trx, request.params.invitationId),
      );
    },
  );

  // 14. Get & Update Subscription Entitlement / Administrative Override
  app.get(
    '/v1/subscriptions/entitlement',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:read',
          });
          await evaluateSubscriptionLifecycle(trx);
          return getTenantSubscriptionEntitlement(trx);
        },
      );
    },
  );

  app.patch(
    '/v1/subscriptions/lifecycle',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            status: Type.Optional(SubscriptionStatusSchema),
            planCode: Type.Optional(SubscriptionPlanCodeSchema),
            allowAdminOverride: Type.Optional(Type.Boolean()),
            overrideReason: Type.Optional(
              Type.Union([Type.String(), Type.Null()]),
            ),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const targetTenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      // SECURITY: Tenant owners/members are strictly prohibited from self-upgrading or overriding lifecycle.
      // Only authenticated Platform Super Admin / Billing Admin with verified MFA may mutate lifecycle directly.
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          targetTenantId,
          traceId,
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) => {
          const scopedTrx: TenantTransactionContext = Object.assign(trx, {
            tenantId: targetTenantId,
            tenantContext: { ...trx.tenantContext, tenantId: targetTenantId },
          });
          return updateSubscriptionLifecycleAndOverride(scopedTrx, {
            status: request.body.status,
            planCode: request.body.planCode as SubscriptionPlanCode | undefined,
            allowAdminOverride: request.body.allowAdminOverride,
            overrideReason: request.body.overrideReason,
          });
        },
      );
    },
  );

  // 15. Admin-Only Invoice Issuance & Verified Payment Settlement (Never Customer Self-Settlement)
  app.post(
    '/v1/subscriptions/invoices',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            invoiceNumber: Type.String({ minLength: 3, maxLength: 64 }),
            currencyCode: CurrencyCodeSchema,
            totalAmount: DecimalMoneyStringSchema,
            dueDate: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const targetTenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const invoice = await withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          targetTenantId,
          traceId,
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) => {
          const scopedTrx: TenantTransactionContext = Object.assign(trx, {
            tenantId: targetTenantId,
            tenantContext: { ...trx.tenantContext, tenantId: targetTenantId },
          });
          return issueSubscriptionInvoice(scopedTrx, request.body);
        },
      );

      return reply.status(201).send(invoice);
    },
  );

  app.post(
    '/v1/subscriptions/invoices/:invoiceId/payments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ invoiceId: UuidSchema }),
        body: RecordSubscriptionPaymentRequestSchema,
        response: {
          201: Type.Object({
            paymentId: UuidSchema,
            subscriptionStatus: SubscriptionStatusSchema,
            invoice: Type.Object({
              id: UuidSchema,
              tenantId: UuidSchema,
              subscriptionId: UuidSchema,
              invoiceNumber: Type.String(),
              currencyCode: CurrencyCodeSchema,
              totalAmount: DecimalMoneyStringSchema,
              amountPaid: DecimalMoneyStringSchema,
              status: Type.String(),
              dueDate: Type.String(),
            }),
          }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const targetTenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const result = await withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          targetTenantId,
          traceId,
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) => {
          const scopedTrx: TenantTransactionContext = Object.assign(trx, {
            tenantId: targetTenantId,
            tenantContext: { ...trx.tenantContext, tenantId: targetTenantId },
          });
          return defaultManualBillingAdapter.recordVerifiedPayment(scopedTrx, {
            invoiceId: request.params.invoiceId,
            currencyCode: request.body.currencyCode,
            amount: request.body.amount,
            paymentMethod: request.body.paymentMethod,
            referenceNumber: request.body.referenceNumber,
          });
        },
      );

      return reply.status(201).send(result);
    },
  );

  // 15B. Phase 10.1-10.4 SaaS Subscription Catalog, Pricing, Usage, Lifecycle & Billing
  app.get(
    '/v1/subscriptions/plans',
    {
      schema: {
        querystring: Type.Object(
          {
            includeHidden: Type.Optional(Type.Boolean()),
            currencyCode: Type.Optional(CurrencyCodeSchema),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      return withAppUserTransaction(
        options.db,
        { traceId: String(request.id) },
        async (trx) => {
          const items = await listSubscriptionPlans(
            trx,
            Boolean(request.query.includeHidden),
            request.query.currencyCode,
          );
          return { items };
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/calculate-pricing',
    {
      schema: {
        body: CalculateSubscriptionPricingRequestSchema,
      },
    },
    async (request) => {
      return withAppUserTransaction(
        options.db,
        { traceId: String(request.id) },
        async (trx) => calculateServerSubscriptionPricing(trx, request.body),
      );
    },
  );

  app.get(
    '/v1/subscriptions/bank-settings',
    async (request) => {
      return withAppUserTransaction(
        options.db,
        { traceId: String(request.id) },
        async (trx) => getPlatformBankSettings(trx),
      );
    },
  );

  app.get(
    '/v1/subscriptions/usage',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return getTenantSubscriptionUsage(trx);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/trial/start',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: StartFreeTrialRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return startTenantFreeTrial(trx, request.body);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/subscriptions/checkout/upgrade',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpgradeCheckoutRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return createSubscriptionCheckoutInvoice(trx, request.body);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/subscriptions/downgrade/schedule',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: ScheduleDowngradeRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return scheduleSubscriptionDowngrade(trx, request.body);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/downgrade/cancel',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return cancelScheduledSubscriptionDowngrade(trx);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/branch-addons/checkout',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: PurchaseBranchAddonRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return createBranchAddonCheckout(trx, request.body);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/subscriptions/renewals/invoice',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            billingCycle: Type.Optional(
              Type.Union([Type.Literal('MONTHLY'), Type.Literal('ANNUAL')]),
            ),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return createRenewalInvoice(trx, request.body.billingCycle);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/subscriptions/evaluate-lifecycle',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return evaluateSubscriptionLifecycle(trx);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/cancel',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CancelSubscriptionRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return cancelTenantSubscription(trx, request.body);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/cancel/reactivate',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return reactivateTenantSubscriptionCancellation(trx);
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/enterprise-enquiry',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: SubmitEnterpriseEnquiryRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
          });
          return submitEnterpriseEnquiry(trx, request.body);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.get(
    '/v1/subscriptions/enterprise-enquiries',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:read',
          });
          return { items: await listTenantEnterpriseEnquiries(trx) };
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/enterprise-enquiries/:enquiryId/respond',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object(
          { enquiryId: UuidSchema },
          { additionalProperties: false },
        ),
        body: RespondEnterpriseQuoteRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
          });
          return respondToEnterpriseQuote(
            trx,
            request.params.enquiryId,
            request.body,
          );
        },
      );
    },
  );

  app.get(
    '/v1/subscriptions/invoices',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          const items = await listTenantSubscriptionInvoices(trx);
          return { items };
        },
      );
    },
  );

  app.get(
    '/v1/subscriptions/history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          const items = await listTenantPlanHistory(trx);
          return { items };
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/payments/bank-transfer',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        body: SubmitManualBankTransferRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const idempotencyKey = request.headers['idempotency-key'];
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return submitManualBankTransferPayment(trx, request.body, idempotencyKey);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.get(
    '/v1/subscriptions/payments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          const items = await listTenantPaymentSubmissions(trx);
          return { items };
        },
      );
    },
  );

  app.get(
    '/v1/subscriptions/payments/:submissionId/proof',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object(
          { submissionId: UuidSchema },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const proof = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return getAuthorizedPaymentProofBytes(
            trx,
            request.params.submissionId,
            false,
          );
        },
      );
      const safeName = proof.fileName.replace(/[^\w.-]/g, '_');
      return reply
        .header('Content-Type', proof.mimeType)
        .header('Content-Disposition', `inline; filename="${safeName}"`)
        .header('Cache-Control', 'no-store')
        .send(proof.buffer);
    },
  );

  app.post(
    '/v1/subscriptions/checkout/online',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: OnlineGatewayCheckoutRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const result = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'sub:subscription:manage',
            requireAllLocationsAccess: true,
          });
          return createOnlineGatewayPaymentSession(trx, request.body);
        },
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/v1/subscriptions/webhooks/:providerCode',
    {
      schema: {
        params: Type.Object(
          {
            providerCode: Type.Union([
              Type.Literal('PAYHERE_LK'),
              Type.Literal('STRIPE'),
              Type.Literal('PADDLE'),
            ]),
          },
          { additionalProperties: false },
        ),
        body: OnlineGatewayWebhookRequestSchema,
      },
    },
    async (request) => {
      const providerCode = request.params.providerCode as OnlineGatewayProviderCode;
      const rawBodyString = JSON.stringify(request.body);
      const sigHeaderRaw =
        request.headers['x-gateway-signature'] ??
        request.headers['x-webhook-signature'] ??
        request.headers['stripe-signature'] ??
        request.headers['paddle-signature'];
      const signatureHeader = Array.isArray(sigHeaderRaw)
        ? sigHeaderRaw[0]
        : sigHeaderRaw;

      const adapter = getOnlineGatewayAdapter(providerCode);
      if (
        !adapter.verifyWebhookSignature({
          rawPayload: rawBodyString,
          signatureHeader,
        })
      ) {
        throw new AppError({
          statusCode: 401,
          errorCode: 'SUB_WEBHOOK_SIGNATURE_INVALID',
          title: 'Invalid Gateway Webhook Signature',
          detail: 'Gateway callback signature verification failed.',
        });
      }

      return withTenantTransaction(
        options.db,
        {
          tenantId: request.body.tenantId,
          userId: request.body.tenantId,
          traceId: String(request.id),
        },
        async (trx) =>
          processOnlineGatewayWebhook(trx, {
            providerCode,
            rawBodyString,
            signatureHeader,
            body: request.body,
          }),
      );
    },
  );

  // 15C. Platform Super Admin Subscription Governance Endpoints (strictly users.is_platform_admin = true)
  app.get(
    '/v1/platform/subscriptions/payments',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        querystring: Type.Object(
          {
            status: Type.Optional(PaymentSubmissionStatusSchema),
            search: Type.Optional(Type.String({ maxLength: 160 })),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
            offset: Type.Optional(Type.Integer({ minimum: 0 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN', 'SUPPORT_ADMIN', 'ANALYST'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) => {
          const items = await listPlatformPaymentSubmissions(
            trx,
            request.query.status,
            request.query.search,
            request.query.limit,
            request.query.offset,
          );
          return { items };
        },
      );
    },
  );

  app.get(
    '/v1/platform/subscriptions/payments/:submissionId/proof',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        params: Type.Object(
          { submissionId: UuidSchema },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const proof = await withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN', 'SUPPORT_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) =>
          getAuthorizedPaymentProofBytes(trx, request.params.submissionId, true),
      );
      const safeName = proof.fileName.replace(/[^\w.-]/g, '_');
      return reply
        .header('Content-Type', proof.mimeType)
        .header('Content-Disposition', `inline; filename="${safeName}"`)
        .header('Cache-Control', 'no-store')
        .send(proof.buffer);
    },
  );

  app.post(
    '/v1/platform/subscriptions/payments/:submissionId/verify',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        params: Type.Object(
          { submissionId: UuidSchema },
          { additionalProperties: false },
        ),
        body: VerifyPaymentSubmissionRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) =>
          verifyManualPaymentSubmission(
            trx,
            request.params.submissionId,
            request.body,
          ),
      );
    },
  );

  app.patch(
    '/v1/platform/subscriptions/settings',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        body: UpdatePlatformBankSettingsRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) => updatePlatformBankSettings(trx, request.body),
      );
    },
  );

  app.patch(
    '/v1/platform/subscriptions/plans/:planCode',
    {
      schema: {
        headers: Type.Object(
          {
            authorization: Type.Optional(Type.String()),
          },
          { additionalProperties: true },
        ),
        params: Type.Object(
          { planCode: SubscriptionPlanCodeSchema },
          { additionalProperties: false },
        ),
        body: UpdatePlatformPlanConfigRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        async (trx) =>
          updatePlatformPlanConfig(
            trx,
            request.params.planCode,
            request.body,
          ),
      );
    },
  );

  // 15D. Business Notifications, Web Push & Support Channels (QA-NOTIF-01/02, FR-NOTIF-01)
  app.get(
    '/v1/notifications',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          const authCtx = await resolveMemberAuthorizationContext(trx);
          const canReadSubscriptions = authCtx.permissions.has(
            'sub:subscription:read',
          );
          return listUnifiedTenantNotifications(trx, {
            includeSubscriptionEvents: canReadSubscriptions,
          });
        },
      );
    },
  );

  app.post(
    '/v1/notifications/:notificationId/read',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object(
          { notificationId: UuidSchema },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          const authCtx = await resolveMemberAuthorizationContext(trx);
          const canReadSubscriptions = authCtx.permissions.has(
            'sub:subscription:read',
          );
          return markUnifiedNotificationRead(trx, request.params.notificationId, {
            includeSubscriptionEvents: canReadSubscriptions,
          });
        },
      );
    },
  );

  app.post(
    '/v1/notifications/read-all',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          const authCtx = await resolveMemberAuthorizationContext(trx);
          const canReadSubscriptions = authCtx.permissions.has(
            'sub:subscription:read',
          );
          return markAllUnifiedNotificationsRead(trx, {
            includeSubscriptionEvents: canReadSubscriptions,
          });
        },
      );
    },
  );

  app.get(
    '/v1/notifications/push/config',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        (trx) => getPushConfigForTenantUser(trx),
      );
    },
  );

  app.get(
    '/v1/notifications/push/subscriptions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        (trx) => listUserPushSubscriptions(trx),
      );
    },
  );

  app.post(
    '/v1/notifications/push/subscriptions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: PushSubscriptionRegisterRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const sub = await withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        (trx) => registerDevicePushSubscription(trx, request.body),
      );
      return reply.status(201).send(sub);
    },
  );

  app.delete(
    '/v1/notifications/push/subscriptions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          { endpoint: Type.String({ minLength: 10, maxLength: 2048 }) },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        (trx) => unregisterDevicePushSubscription(trx, request.body.endpoint),
      );
    },
  );

  app.get(
    '/v1/subscriptions/notifications',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          const items = await listTenantSubscriptionNotifications(trx);
          return { items };
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/notifications/:notificationId/read',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object(
          { notificationId: UuidSchema },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return markSubscriptionNotificationRead(
            trx,
            request.params.notificationId,
          );
        },
      );
    },
  );

  app.post(
    '/v1/subscriptions/notifications/read-all',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return markAllSubscriptionNotificationsRead(trx);
        },
      );
    },
  );

  app.get(
    '/v1/subscriptions/support',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      return withTenantTransaction(
        options.db,
        {
          tenantId: request.headers['x-tenant-id'],
          userId: principal.userId,
          traceId: String(request.id),
        },
        async (trx) => {
          await assertAuthorized(trx, { permission: 'sub:subscription:read' });
          return getTenantSupportOptions(trx);
        },
      );
    },
  );

  // 15E. Platform Super Admin PIN Security, Announcements, Businesses, Analytics, Audit & Backups
  app.get(
    '/v1/platform/security/me',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => getPlatformAdminSecurityProfile(trx),
      );
    },
  );

  app.post(
    '/v1/platform/security/pin/verify',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        body: PlatformPinVerifyRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const outcome = await withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => verifyPlatformAdminPinOutcome(trx, request.body.pin, request.ip),
      );
      if (!outcome.ok) {
        throw new AppError(outcome.error);
      }
      return outcome.payload;
    },
  );

  app.post(
    '/v1/platform/security/pin/change',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        body: PlatformPinChangeRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) =>
          changePlatformAdminPin(trx, {
            currentPin: request.body.currentPin,
            newPin: request.body.newPin,
            clientIp: request.ip,
          }),
      );
    },
  );

  app.get(
    '/v1/platform/announcements/preview-recipients',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            scope: AnnouncementScopeSchema,
            targetTenantIds: Type.Optional(Type.String({ maxLength: 10000 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const parsedIds = request.query.targetTenantIds
        ? request.query.targetTenantIds
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean)
        : undefined;
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => previewPlatformAnnouncementRecipients(trx, request.query.scope, parsedIds),
      );
    },
  );

  app.get(
    '/v1/platform/announcements',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN', 'BILLING_ADMIN', 'ANALYST'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => listPlatformAnnouncements(trx),
      );
    },
  );

  app.post(
    '/v1/platform/announcements',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        body: CreatePlatformAnnouncementRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const created = await withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => createPlatformAnnouncement(trx, request.body),
      );
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/v1/platform/security/admins',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        async (trx) => ({ items: await listPlatformAdminAccounts(trx) }),
      );
    },
  );

  app.post(
    '/v1/platform/security/admins',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        body: PlatformProvisionAdminRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const items = await withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => provisionPlatformAdminAccount(trx, request.body),
      );
      return reply.status(201).send({ items });
    },
  );

  app.patch(
    '/v1/platform/security/admins/:userId',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ userId: UuidSchema }, { additionalProperties: false }),
        body: PlatformUpdateAdminRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        async (trx) => ({ items: await updatePlatformAdminAccount(trx, request.params.userId, request.body) }),
      );
    },
  );

  app.get(
    '/v1/platform/analytics/overview',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: PlatformAnalyticsQuerySchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => getPlatformAnalyticsOverview(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/platform/analytics/export',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: PlatformAnalyticsQuerySchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const csv = await withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => exportPlatformAnalyticsCsv(trx, request.query),
      );
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="nexstock-saas-analytics.csv"')
        .header('Cache-Control', 'no-store')
        .send(csv);
    },
  );

  app.get(
    '/v1/platform/businesses',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            search: Type.Optional(Type.String({ maxLength: 160 })),
            status: Type.Optional(SubscriptionStatusSchema),
            planCode: Type.Optional(SubscriptionPlanCodeSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
            offset: Type.Optional(Type.Integer({ minimum: 0 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => listPlatformBusinesses(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/platform/businesses/:tenantId',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ tenantId: UuidSchema }, { additionalProperties: false }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, targetTenantId: request.params.tenantId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => getPlatformBusinessDetail(trx, request.params.tenantId),
      );
    },
  );

  app.post(
    '/v1/platform/businesses/:tenantId/suspend',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ tenantId: UuidSchema }, { additionalProperties: false }),
        body: PlatformSuspendBusinessRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, targetTenantId: request.params.tenantId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => suspendPlatformBusiness(trx, request.params.tenantId, request.body.reason),
      );
    },
  );

  app.post(
    '/v1/platform/businesses/:tenantId/restore',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ tenantId: UuidSchema }, { additionalProperties: false }),
        body: PlatformRestoreBusinessRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, targetTenantId: request.params.tenantId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => restorePlatformBusiness(trx, request.params.tenantId, request.body),
      );
    },
  );

  app.post(
    '/v1/platform/businesses/:tenantId/subscription/override',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ tenantId: UuidSchema }, { additionalProperties: false }),
        body: PlatformSubscriptionOverrideRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, targetTenantId: request.params.tenantId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => adminOverrideBusinessSubscription(trx, request.params.tenantId, request.body),
      );
    },
  );

  app.get(
    '/v1/platform/subscriptions/plans/history',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            planCode: Type.Optional(SubscriptionPlanCodeSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        async (trx) => ({ items: await listPlatformPlanConfigHistory(trx, request.query.planCode, request.query.limit) }),
      );
    },
  );

  app.get(
    '/v1/platform/audit-logs',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            tenantId: Type.Optional(UuidSchema),
            action: Type.Optional(Type.String({ maxLength: 120 })),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
            offset: Type.Optional(Type.Integer({ minimum: 0 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, targetTenantId: request.query.tenantId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => listPlatformAuditLogs(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/platform/legal/deletion-requests',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            status: Type.Optional(DeletionRequestStatusSchema),
          },
          { additionalProperties: false },
        ),
        response: {
          200: ListAccountDeletionRequestsResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        (trx) => listPlatformDeletionRequests(trx, request.query.status),
      );
    },
  );

  app.patch(
    '/v1/platform/legal/deletion-requests/:requestId',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ requestId: UuidSchema }, { additionalProperties: false }),
        body: ReviewAccountDeletionRequestSchema,
        response: {
          200: AccountDeletionRequestResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        {
          userId: principal.userId,
          traceId: String(request.id),
          allowedRoles: ['SUPER_ADMIN', 'SUPPORT_ADMIN'],
          requirePinStepUp: true,
          jwtAal: principal.aal,
          jwtAmr: principal.amr,
        },
        (trx) => reviewPlatformDeletionRequest(trx, request.params.requestId, request.body),
      );
    },
  );

  app.get(
    '/v1/platform/monitoring/alerts',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            status: Type.Optional(Type.Union([Type.Literal('OPEN'), Type.Literal('ACKNOWLEDGED'), Type.Literal('RESOLVED')])),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => listPlatformSystemAlerts(trx, request.query.status),
      );
    },
  );

  app.post(
    '/v1/platform/monitoring/alerts/:alertId/resolve',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ alertId: UuidSchema }, { additionalProperties: false }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => resolvePlatformSystemAlert(trx, request.params.alertId),
      );
    },
  );

  app.get(
    '/v1/platform/backups/status',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => listBackupVerificationRuns(trx),
      );
    },
  );

  app.post(
    '/v1/platform/backups/verify',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const run = await withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => runBackupAndIntegrityVerification(trx, 'MANUAL_CHECK'),
      );
      return reply.status(201).send(run);
    },
  );

  app.post(
    '/v1/platform/subscriptions/sweep-lifecycle',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => sweepExpiredSubscriptionsPlatformBatch(trx),
      );
    },
  );

  app.get(
    '/v1/platform/subscriptions/enterprise-enquiries',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        querystring: Type.Object(
          {
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
            offset: Type.Optional(Type.Integer({ minimum: 0 })),
            status: Type.Optional(Type.String({ maxLength: 40 })),
            search: Type.Optional(Type.String({ maxLength: 160 })),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN', 'SUPPORT_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        async (trx) => {
          const all = await listPlatformEnterpriseEnquiries(trx);
          const off = Math.max(0, request.query.offset ?? 0);
          const lim = Math.min(200, Math.max(1, request.query.limit ?? 100));
          return { items: all.slice(off, off + lim) };
        },
      );
    },
  );

  app.post(
    '/v1/platform/subscriptions/enterprise-enquiries/:enquiryId/quote',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ enquiryId: UuidSchema }, { additionalProperties: false }),
        body: CreateEnterpriseQuoteRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => createPlatformEnterpriseQuote(trx, request.params.enquiryId, request.body),
      );
    },
  );

  app.patch(
    '/v1/platform/subscriptions/enterprise-enquiries/:enquiryId/status',
    {
      schema: {
        headers: Type.Object({ authorization: Type.Optional(Type.String()) }, { additionalProperties: true }),
        params: Type.Object({ enquiryId: UuidSchema }, { additionalProperties: false }),
        body: UpdateEnterpriseEnquiryStatusRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      return withPlatformAdminTransaction(
        options.db,
        { userId: principal.userId, traceId: String(request.id), allowedRoles: ['SUPER_ADMIN', 'BILLING_ADMIN'], requirePinStepUp: true, jwtAal: principal.aal, jwtAmr: principal.amr },
        (trx) => updatePlatformEnterpriseEnquiryStatus(trx, request.params.enquiryId, request.body),
      );
    },
  );

  // 16. I18N Localization Settings & Exchange Rates
  app.put(
    '/v1/i18n/localization',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpsertLocalizationSettingsRequestSchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'i18n:settings:manage',
          });
          await assertSubscriptionEntitlement(trx, {
            requireWriteAccess: true,
          });
          return upsertTenantLocalizationSettings(trx, request.body);
        },
      );
    },
  );

  app.post(
    '/v1/i18n/exchange-rates',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateExchangeRateRequestSchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const fx = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'i18n:fx:manage',
          });
          await assertFeatureEntitlement(
            trx,
            'multiCurrency',
            'Multi-currency exchange rates require the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return recordTenantExchangeRate(trx, request.body);
        },
      );

      return reply.status(201).send(fx);
    },
  );

  app.post(
    '/v1/i18n/convert',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            amount: DecimalMoneyStringSchema,
            sourceCurrency: CurrencyCodeSchema,
            targetCurrency: CurrencyCodeSchema,
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'i18n:settings:read',
          });
          await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });
          if (
            request.body.sourceCurrency.trim().toUpperCase() !==
            request.body.targetCurrency.trim().toUpperCase()
          ) {
            await assertFeatureEntitlement(
              trx,
              'multiCurrency',
              'Multi-currency FX conversion requires the Scale plan or higher.',
            );
          }
          return convertTenantCurrencyAmount(trx, request.body);
        },
      );
    },
  );

  // =========================================================================
  // Phase 2: Core Inventory — Category Management (CAT)
  // =========================================================================

  app.post(
    '/v1/categories',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateCategoryRequestSchema,
        response: {
          201: CategoryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const category = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => {
          const headerBranchId = request.headers['x-branch-id'] as string | undefined;
          const branchId = request.body.branchId ?? headerBranchId;
          return createCategory(trx, {
            ...request.body,
            ...(branchId ? { branchId } : {}),
          });
        },
      );

      return reply.status(201).send(category);
    },
  );

  app.get(
    '/v1/categories',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListCategoriesQuerySchema,
        response: {
          200: createCursorPageResponseSchema(CategoryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => {
          const headerBranchId = request.headers['x-branch-id'] as string | undefined;
          const branchId = request.query.branchId ?? headerBranchId;
          return listCategories(trx, {
            ...request.query,
            ...(branchId ? { branchId } : {}),
          });
        },
      );
    },
  );

  app.get(
    '/v1/categories/:categoryId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ categoryId: UuidSchema }),
        response: {
          200: CategoryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCategoryById(trx, request.params.categoryId),
      );
    },
  );

  app.patch(
    '/v1/categories/:categoryId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ categoryId: UuidSchema }),
        body: UpdateCategoryRequestSchema,
        response: {
          200: CategoryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateCategory(trx, request.params.categoryId, request.body),
      );
    },
  );

  app.post(
    '/v1/categories/:categoryId/archive',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ categoryId: UuidSchema }),
        response: {
          200: CategoryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => archiveCategory(trx, request.params.categoryId),
      );
    },
  );

  // =========================================================================
  // Phase 2: Core Inventory — Product Management (CAT)
  // =========================================================================

  app.get(
    '/v1/uom/units',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: Type.Array(UnitOfMeasureResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listUnitsOfMeasure(trx),
      );
    },
  );

  app.post(
    '/v1/products',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateProductRequestSchema,
        response: {
          201: ProductResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'] as
        | string
        | undefined;
      const traceId = String(request.id);

      if (idempotencyKey) {
        const outcome = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/products',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                const headerBranchId = request.headers['x-branch-id'] as string | undefined;
                const branchId = request.body.branchId ?? headerBranchId;
                const body = await createProduct(innerTrx, {
                  ...request.body,
                  ...(branchId ? { branchId } : {}),
                });
                return { statusCode: 201, body };
              },
            }),
        );

        return reply
          .status(outcome.statusCode as 201)
          .header('x-idempotent-replayed', String(outcome.replayed))
          .send(outcome.body);
      }

      const product = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => {
          const headerBranchId = request.headers['x-branch-id'] as string | undefined;
          const branchId = request.body.branchId ?? headerBranchId;
          return createProduct(trx, {
            ...request.body,
            ...(branchId ? { branchId } : {}),
          });
        },
      );

      return reply.status(201).send(product);
    },
  );

  app.get(
    '/v1/products',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListProductsQuerySchema,
        response: {
          200: createCursorPageResponseSchema(ProductResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => {
          const headerBranchId = request.headers['x-branch-id'] as string | undefined;
          const branchId = request.query.branchId ?? headerBranchId;
          return listProducts(trx, {
            ...request.query,
            ...(branchId ? { branchId } : {}),
          });
        },
      );
    },
  );

  app.get(
    '/v1/products/:productId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        response: {
          200: ProductResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          getProductById(
            trx,
            request.params.productId,
            request.headers['x-branch-id'] as string | undefined,
          ),
      );
    },
  );

  app.patch(
    '/v1/products/:productId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: UpdateProductRequestSchema,
        response: {
          200: ProductResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => {
          const headerBranchId = request.headers['x-branch-id'] as string | undefined;
          const branchId =
            request.body.branchId !== undefined ? request.body.branchId : headerBranchId;
          return updateProduct(trx, request.params.productId, {
            ...request.body,
            ...(branchId !== undefined ? { branchId } : {}),
          });
        },
      );
    },
  );

  app.post(
    '/v1/products/:productId/archive',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        response: {
          200: ProductResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          archiveProduct(
            trx,
            request.params.productId,
            request.headers['x-branch-id'] as string | undefined,
          ),
      );
    },
  );

  app.post(
    '/v1/products/:productId/restore',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        response: {
          200: ProductResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          restoreProduct(
            trx,
            request.params.productId,
            request.headers['x-branch-id'] as string | undefined,
          ),
      );
    },
  );

  app.post(
    '/v1/products/:productId/enable-batch-tracking',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: Type.Optional(EnableDynamicBatchTrackingRequestSchema),
        response: {
          200: EnableDynamicBatchTrackingResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => enableDynamicBatchTracking(trx, request.params.productId, request.body),
      );
    },
  );

  // Legacy Product Base UOM Correction Wizard (Rebasing Preview & Atomic Execution)
  app.post(
    '/v1/products/:productId/uom-correction-preview',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: UomCorrectionPreviewRequestSchema,
        response: {
          200: UomCorrectionPreviewResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          previewLegacyUomCorrection(trx, request.params.productId, request.body),
      );
    },
  );

  app.post(
    '/v1/products/:productId/uom-correction',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: UomCorrectionExecuteRequestSchema,
        response: {
          200: UomCorrectionExecuteResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeLegacyUomCorrection(trx, request.params.productId, request.body),
      );
    },
  );

  // Hybrid Barcode & GS1 Resolution (POS, GRN, Inventory)
  app.post(
    '/v1/barcodes/resolve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: ResolveBarcodeRequestSchema,
        response: {
          200: ResolveBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => resolveHybridBarcode(trx, request.body),
      );
    },
  );

  // =========================================================================
  // Phase 6: Universal Barcode Management & Dual-Mode POS Scanning
  // =========================================================================

  // 1. Generate Collision-Free Internal Barcode (POST or GET)
  app.post(
    '/v1/products/generate-barcode',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Optional(GenerateBarcodeQuerySchema),
        response: {
          200: GenerateBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const queryParams = (request.query as GenerateBarcodeQuery) || {};
      const bodyParams = (request.body as GenerateBarcodeQuery) || {};
      const mergedInput: GenerateBarcodeQuery = {
        ...queryParams,
        ...bodyParams,
      };

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => generateInternalBarcode(trx, mergedInput),
      );
    },
  );

  app.get(
    '/v1/products/generate-barcode',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Optional(GenerateBarcodeQuerySchema),
        response: {
          200: GenerateBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const queryParams = (request.query as GenerateBarcodeQuery) || {};

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => generateInternalBarcode(trx, queryParams),
      );
    },
  );

  // 1b. Upload Product Image (BUG-018 & BUG-019)
  app.post(
    '/v1/products/upload-image',
    {
      bodyLimit: 10 * 1024 * 1024,
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UploadProductImageRequestSchema,
        response: {
          201: UploadProductImageResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => uploadProductImage(trx, request.body),
      );

      return reply.status(201).send(result);
    },
  );

  // 1c. Media Asset Content Delivery (BUG-018)
  app.get(
    '/v1/media/:tenantId/:mediaFilename',
    {
      schema: {
        params: Type.Object({
          tenantId: UuidSchema,
          mediaFilename: Type.String({ minLength: 1, maxLength: 255 }),
        }),
      },
    },
    async (request, reply) => {
      const { tenantId, mediaFilename } = request.params;
      const mediaId = mediaFilename.split('.')[0] || '';

      const asset = await getProductMediaAsset(options.db, tenantId, mediaId);
      if (!asset) {
        return reply.status(404).send({
          type: 'https://api.nexstock.io/errors/err-not-found',
          title: 'Media Asset Not Found',
          status: 404,
          detail: `Media asset "${mediaFilename}" was not found.`,
          instance: request.url,
          errorCode: 'ERR_NOT_FOUND',
        });
      }

      return reply
        .header('content-type', asset.mimeType)
        .header('content-length', asset.buffer.length)
        .header('cache-control', 'public, max-age=86400, stale-while-revalidate=604800')
        .header('content-disposition', `inline; filename="${asset.fileName}"`)
        .send(asset.buffer);
    },
  );

  // 2. List Product Barcodes
  app.get(
    '/v1/products/:productId/barcodes',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        response: {
          200: Type.Array(ProductBarcodeResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listProductBarcodes(trx, request.params.productId),
      );
    },
  );

  // 3. Register Product Barcode
  app.post(
    '/v1/products/:productId/barcodes',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: CreateProductBarcodeRequestSchema,
        response: {
          201: ProductBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => addProductBarcode(trx, request.params.productId, request.body),
      );

      return reply.status(201).send(created);
    },
  );

  // 4. Update Product Barcode (Toggle active, make primary, update symbology)
  app.patch(
    '/v1/products/:productId/barcodes/:barcodeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema, barcodeId: UuidSchema }),
        body: UpdateProductBarcodeRequestSchema,
        response: {
          200: ProductBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          updateProductBarcode(
            trx,
            request.params.productId,
            request.params.barcodeId,
            request.body,
          ),
      );
    },
  );

  // 5. Delete Product Barcode
  app.delete(
    '/v1/products/:productId/barcodes/:barcodeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema, barcodeId: UuidSchema }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          deleteProductBarcode(
            trx,
            request.params.productId,
            request.params.barcodeId,
          ),
      );
    },
  );

  // 6. Get Tenant Barcode Settings
  app.get(
    '/v1/settings/barcode',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: TenantBarcodeSettingsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getTenantBarcodeSettings(trx),
      );
    },
  );

  // 7. Update Tenant Barcode Settings
  app.put(
    '/v1/settings/barcode',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpdateTenantBarcodeSettingsRequestSchema,
        response: {
          200: TenantBarcodeSettingsSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateTenantBarcodeSettings(trx, request.body),
      );
    },
  );

  // =========================================================================
  // Phase 4: Smart Pricing Management System (CAT / PRICE-01..PRICE-20)
  // =========================================================================

  app.get(
    '/v1/pricing/settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: PricingSettingsResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getPricingSettings(trx),
      );
    },
  );

  app.put(
    '/v1/pricing/settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpdatePricingSettingsRequestSchema,
        response: {
          200: PricingSettingsResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updatePricingSettings(trx, request.body as UpdatePricingSettingsRequest),
      );
    },
  );

  app.get(
    '/v1/pricing/dashboard',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: PricingAnalyticsDashboardResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getPricingAnalyticsDashboard(trx),
      );
    },
  );

  app.get(
    '/v1/products/:productId/pricing-rule',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        response: {
          200: ProductPricingRuleResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getProductPricingRule(trx, request.params.productId),
      );
    },
  );

  app.put(
    '/v1/products/:productId/pricing-rule',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ productId: UuidSchema }),
        body: UpsertProductPricingRuleRequestSchema,
        response: {
          200: Type.Object({
            rule: ProductPricingRuleResponseSchema,
            createdSuggestion: Type.Union([PriceSuggestionResponseSchema, Type.Null()]),
          }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          upsertProductPricingRule(
            trx,
            request.params.productId,
            request.body as UpsertProductPricingRuleRequest,
          ),
      );
    },
  );

  app.get(
    '/v1/pricing/suggestions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            status: Type.Optional(PriceSuggestionStatusSchema),
            scope: Type.Optional(PricingScopeSchema),
            branchId: Type.Optional(UuidSchema),
            productId: Type.Optional(UuidSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(PriceSuggestionResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listPriceSuggestions(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/pricing/suggestions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreatePriceSuggestionRequestSchema,
        response: {
          201: PriceSuggestionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          createPriceSuggestion(trx, request.body as CreatePriceSuggestionRequest),
      );
      return reply.status(201).send(created);
    },
  );

  app.post(
    '/v1/pricing/suggestions/:suggestionId/approve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ suggestionId: UuidSchema }),
        body: Type.Optional(ApprovePriceSuggestionRequestSchema),
        response: {
          200: PriceSuggestionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          approvePriceSuggestion(
            trx,
            request.params.suggestionId,
            (request.body ?? {}) as ApprovePriceSuggestionRequest,
          ),
      );
    },
  );

  app.get(
    '/v1/pricing/market-price-lookup',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: MarketPriceLookupQuerySchema,
        response: {
          200: MarketPriceLookupResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => lookupMarketPriceReference(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/pricing/suggestions/:suggestionId/reject-or-defer',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ suggestionId: UuidSchema }),
        body: RejectOrDeferPriceSuggestionRequestSchema,
        response: {
          200: PriceSuggestionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          rejectOrDeferPriceSuggestion(
            trx,
            request.params.suggestionId,
            request.body as RejectOrDeferPriceSuggestionRequest,
          ),
      );
    },
  );

  app.get(
    '/v1/pricing/branch-overrides',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            productId: Type.Optional(UuidSchema),
            needsReviewOnly: Type.Optional(
              Type.Union([Type.Boolean(), Type.Literal('true'), Type.Literal('false')]),
            ),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(BranchPriceOverrideResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      const rawNeedsReview = request.query.needsReviewOnly;
      const needsReviewOnly =
        rawNeedsReview === true || rawNeedsReview === 'true'
          ? true
          : rawNeedsReview === false || rawNeedsReview === 'false'
            ? false
            : undefined;
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          listBranchPriceOverrides(trx, {
            ...(request.query.branchId !== undefined
              ? { branchId: request.query.branchId }
              : {}),
            ...(request.query.productId !== undefined
              ? { productId: request.query.productId }
              : {}),
            ...(needsReviewOnly !== undefined ? { needsReviewOnly } : {}),
          }),
      );
    },
  );

  app.post(
    '/v1/pricing/branch-overrides/:overrideId/acknowledge',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ overrideId: UuidSchema }),
        response: {
          200: BranchPriceOverrideResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          acknowledgeOrDeactivateBranchOverride(
            trx,
            request.params.overrideId,
            'CLEAR_REVIEW',
          ),
      );
    },
  );

  app.post(
    '/v1/pricing/branch-overrides/:overrideId/revert',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ overrideId: UuidSchema }),
        response: {
          200: BranchPriceOverrideResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          acknowledgeOrDeactivateBranchOverride(
            trx,
            request.params.overrideId,
            'REVERT_TO_GLOBAL',
          ),
      );
    },
  );

  app.get(
    '/v1/pricing/history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            productId: Type.Optional(UuidSchema),
            branchId: Type.Optional(UuidSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(ProductPriceHistoryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listProductPriceHistory(trx, request.query),
      );
    },
  );

  // =========================================================================
  // Phase 2: Core Inventory — Supplier Management (PUR)
  // =========================================================================

  app.post(
    '/v1/suppliers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateSupplierRequestSchema,
        response: {
          201: SupplierResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const supplier = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createSupplier(trx, request.body),
      );

      return reply.status(201).send(supplier);
    },
  );

  app.get(
    '/v1/suppliers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListSuppliersQuerySchema,
        response: {
          200: createCursorPageResponseSchema(SupplierResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSuppliers(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/suppliers/:supplierId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ supplierId: UuidSchema }),
        response: {
          200: SupplierResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getSupplierById(trx, request.params.supplierId),
      );
    },
  );

  app.patch(
    '/v1/suppliers/:supplierId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ supplierId: UuidSchema }),
        body: UpdateSupplierRequestSchema,
        response: {
          200: SupplierResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateSupplier(trx, request.params.supplierId, request.body),
      );
    },
  );

  app.post(
    '/v1/suppliers/:supplierId/archive',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ supplierId: UuidSchema }),
        response: {
          200: SupplierResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => archiveSupplier(trx, request.params.supplierId),
      );
    },
  );

  app.post(
    '/v1/suppliers/:supplierId/products',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ supplierId: UuidSchema }),
        body: LinkSupplierProductRequestSchema,
        response: {
          201: SupplierProductResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const association = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => linkSupplierProduct(trx, request.params.supplierId, request.body),
      );

      return reply.status(201).send(association);
    },
  );

  // UOM-04 & UOM-07: Purchase Orders, Goods Receipts (GRN), Supplier Returns
  app.post(
    '/v1/purchase-orders',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreatePurchaseOrderRequestSchema,
        response: {
          201: PurchaseOrderResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const po = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createPurchaseOrder(trx, request.body),
      );
      return reply.status(201).send(po);
    },
  );

  app.get(
    '/v1/purchase-orders',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            status: Type.Optional(Type.String({ maxLength: 30 })),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(PurchaseOrderResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listPurchaseOrders(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/purchase-orders/:poId/approve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ poId: UuidSchema }),
        response: {
          200: PurchaseOrderResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => approvePurchaseOrder(trx, request.params.poId),
      );
    },
  );

  app.post(
    '/v1/goods-receipts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateGoodsReceiptRequestSchema,
        response: {
          201: GoodsReceiptResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey =
        (request.headers['idempotency-key'] as string | undefined) ||
        generateUuidV7();
      const traceId = String(request.id);

      if (request.headers['idempotency-key']) {
        const result = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/goods-receipts',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                const body = await postGoodsReceipt(
                  innerTrx,
                  idempotencyKey,
                  request.body,
                );
                return { statusCode: 201, body };
              },
            }),
        );
        return reply
          .status(result.statusCode as 201)
          .header('x-idempotent-replayed', String(result.replayed))
          .send(result.body);
      }

      const grn = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => postGoodsReceipt(trx, idempotencyKey, request.body),
      );
      return reply.status(201).send(grn);
    },
  );

  app.get(
    '/v1/goods-receipts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            warehouseId: Type.Optional(UuidSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(GoodsReceiptResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listGoodsReceipts(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/supplier-returns',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateSupplierReturnRequestSchema,
        response: {
          201: SupplierReturnResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey =
        (request.headers['idempotency-key'] as string | undefined) ||
        generateUuidV7();
      const traceId = String(request.id);

      if (request.headers['idempotency-key']) {
        const result = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/supplier-returns',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                const body = await createSupplierReturn(
                  innerTrx,
                  idempotencyKey,
                  request.body,
                );
                return { statusCode: 201, body };
              },
            }),
        );
        return reply
          .status(result.statusCode as 201)
          .header('x-idempotent-replayed', String(result.replayed))
          .send(result.body);
      }

      const ret = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createSupplierReturn(trx, idempotencyKey, request.body),
      );
      return reply.status(201).send(ret);
    },
  );

  app.get(
    '/v1/supplier-returns',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(SupplierReturnResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSupplierReturns(trx, request.query),
      );
    },
  );

  // =========================================================================
  // Phase 2: Core Inventory — Stock Movements & Inventory Balances (INV)
  // =========================================================================

  app.post(
    '/v1/inventory/movements',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        body: PostStockMovementRequestSchema,
        response: {
          201: StockMovementResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: 'POST /v1/inventory/movements',
            requestPayload: request.body,
            execute: async (innerTrx) => {
              const body = await postStockMovement(
                innerTrx,
                idempotencyKey,
                request.body,
              );
              return { statusCode: 201, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 201)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  app.post(
    '/v1/inventory/movements/:movementId/reverse',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        params: Type.Object({ movementId: UuidSchema }),
        body: ReverseStockMovementRequestSchema,
        response: {
          201: StockMovementResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: `POST /v1/inventory/movements/${request.params.movementId}/reverse`,
            requestPayload: {
              movementId: request.params.movementId,
              body: request.body,
            },
            execute: async (innerTrx) => {
              const body = await reverseStockMovement(
                innerTrx,
                request.params.movementId,
                idempotencyKey,
                request.body,
              );
              return { statusCode: 201, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 201)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  app.get(
    '/v1/inventory/movements',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListStockMovementsQuerySchema,
        response: {
          200: createCursorPageResponseSchema(StockMovementResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listStockMovements(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/movements/:movementId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ movementId: UuidSchema }),
        response: {
          200: StockMovementResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getStockMovementById(trx, request.params.movementId),
      );
    },
  );

  // ============================================================================
  // Waste Log & Inventory Loss Management Routes
  // ============================================================================

  app.get(
    '/v1/inventory/waste-reasons',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          { activeOnly: Type.Optional(Type.Boolean()) },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(WasteReasonResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          listWasteReasons(
            trx,
            request.query.activeOnly !== undefined
              ? { activeOnly: request.query.activeOnly }
              : {},
          ),
      );
    },
  );

  app.post(
    '/v1/inventory/waste-reasons',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateWasteReasonRequestSchema,
        response: {
          201: WasteReasonResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createWasteReason(trx, request.body),
      );
      return reply.status(201).send(created);
    },
  );

  app.patch(
    '/v1/inventory/waste-reasons/:reasonId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ reasonId: UuidSchema }),
        body: UpdateWasteReasonRequestSchema,
        response: {
          200: WasteReasonResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateWasteReason(trx, request.params.reasonId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/waste-logs/preview-cost',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: WasteCostPreviewRequestSchema,
        response: {
          200: WasteCostPreviewResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => previewWasteLogCost(trx, request.body),
      );
    },
  );

  app.get(
    '/v1/inventory/waste-logs/dashboard',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: WasteReportQuerySchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getWasteDashboardAndReport(trx, request.query, 'inv:waste:read'),
      );
    },
  );

  app.get(
    '/v1/inventory/waste-logs/report',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: WasteReportQuerySchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getWasteDashboardAndReport(trx, request.query, 'inv:waste:report'),
      );
    },
  );

  app.get(
    '/v1/inventory/waste-logs/export',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: WasteReportQuerySchema,
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const data = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'inv:waste:export',
            branchId: request.query.branchId,
            warehouseId: request.query.warehouseId,
          });
          await assertFeatureEntitlement(
            trx,
            'basicCsvExport',
            'CSV report export is not enabled on this plan.',
          );
          const report = await getWasteDashboardAndReport(
            trx,
            request.query,
            'inv:waste:report',
          );
          const logs = await listWasteLogs(trx, {
            ...(request.query.branchId !== undefined ? { branchId: request.query.branchId } : {}),
            ...(request.query.warehouseId !== undefined ? { warehouseId: request.query.warehouseId } : {}),
            status: 'CONFIRMED',
            ...(request.query.reasonCode !== undefined ? { reasonCode: request.query.reasonCode } : {}),
            ...(request.query.sourceType !== undefined ? { sourceType: request.query.sourceType } : {}),
            ...(request.query.startDate !== undefined ? { startDate: request.query.startDate } : {}),
            ...(request.query.endDate !== undefined ? { endDate: request.query.endDate } : {}),
            limit: 100,
            offset: 0,
          });
          return { report, logs: logs.items };
        },
      );

      const safeCsv = (v: unknown) => {
        const s = String(v ?? '');
        const g = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
        return `"${g.replace(/"/g, '""')}"`;
      };

      const rows: string[][] = [
        ['Section', 'Reference / Reason', 'Branch / Context', 'Warehouse / Source', 'Base Qty', 'Cost Amount', 'Status / Date'],
        ['KPI', 'Total Confirmed Waste Cost', data.report.currencyCode, '', data.report.kpis.totalWasteQuantity, data.report.kpis.totalWasteCost, `${data.report.kpis.totalWasteRecords} record(s)`],
        ['KPI', 'Customer Return Waste Cost', data.report.currencyCode, '', '', data.report.kpis.customerReturnWasteCost, `${data.report.kpis.customerReturnWasteCount} return waste record(s)`],
      ];

      for (const r of data.report.byReason) {
        rows.push(['By Reason', `${r.reasonName} (${r.reasonCode})`, `${r.recordCount} record(s)`, '', r.totalQty, r.totalCost, '']);
      }
      for (const p of data.report.byProduct) {
        rows.push(['By Product', `${p.name} (${p.sku})`, p.baseUom, `${p.recordCount} record(s)`, p.totalQty, p.totalCost, '']);
      }
      for (const w of data.logs) {
        for (const line of w.lines) {
          rows.push([
            'Confirmed Waste Line',
            w.wasteNumber,
            w.branchName ?? w.branchId,
            `${w.warehouseName ?? w.warehouseId} (${w.sourceType})`,
            line.normalizedBaseQty,
            line.totalCostSnapshot,
            `${w.reasonName} | ${w.confirmedAt ?? w.createdAt}`,
          ]);
        }
      }

      const csvBody = '\uFEFF' + rows.map((r) => r.map(safeCsv).join(',')).join('\r\n');
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="nexstock-waste-report.csv"')
        .header('Cache-Control', 'no-store')
        .send(csvBody);
    },
  );

  app.get(
    '/v1/inventory/waste-logs',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListWasteLogsQuerySchema,
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listWasteLogs(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/inventory/waste-logs',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        body: CreateWasteLogRequestSchema,
        response: {
          201: WasteLogResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: 'POST /v1/inventory/waste-logs',
            requestPayload: request.body,
            execute: async (innerTrx) => {
              const body = await createWasteLog(
                innerTrx,
                idempotencyKey,
                request.body,
              );
              return { statusCode: 201, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 201)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  app.get(
    '/v1/inventory/waste-logs/:wasteLogId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ wasteLogId: UuidSchema }),
        response: {
          200: WasteLogResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getWasteLogById(trx, request.params.wasteLogId),
      );
    },
  );

  app.post(
    '/v1/inventory/waste-logs/:wasteLogId/confirm',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        params: Type.Object({ wasteLogId: UuidSchema }),
        response: {
          200: WasteLogResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: `POST /v1/inventory/waste-logs/${request.params.wasteLogId}/confirm`,
            requestPayload: { wasteLogId: request.params.wasteLogId },
            execute: async (innerTrx) => {
              const body = await confirmWasteLog(
                innerTrx,
                idempotencyKey,
                request.params.wasteLogId,
              );
              return { statusCode: 200, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 200)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  app.post(
    '/v1/inventory/waste-logs/:wasteLogId/cancel',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ wasteLogId: UuidSchema }),
        response: {
          200: WasteLogResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => cancelWasteLog(trx, request.params.wasteLogId),
      );
    },
  );

  app.post(
    '/v1/inventory/waste-logs/:wasteLogId/reverse',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ wasteLogId: UuidSchema }),
        body: ReverseWasteLogRequestSchema,
        response: {
          200: WasteLogResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => reverseWasteLog(trx, request.params.wasteLogId, request.body),
      );
    },
  );

  app.get(
    '/v1/inventory/balances',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListInventoryBalancesQuerySchema,
        response: {
          200: createCursorPageResponseSchema(InventoryBalanceResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listInventoryBalances(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/balances/reconcile',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            branchId: Type.Optional(UuidSchema),
            warehouseId: Type.Optional(UuidSchema),
            productId: Type.Optional(UuidSchema),
          },
          { additionalProperties: false },
        ),
        response: {
          200: InventoryReconciliationResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => reconcileInventoryBalances(trx, request.query),
      );
    },
  );

  // ============================================================================
  // PHASE 4: ADVANCED INVENTORY (BATCHES, SERIALS, COSTING, STOCKTAKES)
  // ============================================================================

  // 1. Batches / Lots
  app.post(
    '/v1/inventory/batches',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateBatchRequestSchema,
        response: {
          201: BatchResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = (request.headers as Record<string, string | undefined>)['idempotency-key'];
      const traceId = String(request.id);

      if (idempotencyKey) {
        const outcome = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/inventory/batches',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                await assertFeatureEntitlement(
                  innerTrx,
                  'batchTracking',
                  'Batch & Expiry tracking requires an active Starter, Pro, or Enterprise subscription plan.',
                );
                const body = await createBatch(
                  innerTrx,
                  request.body,
                  idempotencyKey,
                );
                return { statusCode: 201, body };
              },
            }),
        );

        return reply
          .status(outcome.statusCode as 201)
          .header('x-idempotent-replayed', String(outcome.replayed))
          .send(outcome.body);
      }

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'batchTracking',
            'Batch & Expiry tracking requires an active Starter, Pro, or Enterprise subscription plan.',
          );
          return createBatch(trx, request.body);
        },
      );

      reply.status(201);
      return result;
    },
  );

  app.get(
    '/v1/inventory/batches',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListBatchesQuerySchema,
        response: {
          200: createCursorPageResponseSchema(BatchResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listBatches(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/batches/:batchId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        response: {
          200: BatchResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getBatchById(trx, request.params.batchId),
      );
    },
  );

  app.post(
    '/v1/inventory/batches/:batchId/quarantine',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        body: QuarantineBatchRequestSchema,
        response: {
          200: BatchResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          quarantineBatch(trx, request.params.batchId, request.body.reason),
      );
    },
  );

  app.post(
    '/v1/inventory/batches/:batchId/release',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        body: Type.Optional(
          Type.Object(
            { reason: Type.Optional(Type.String()) },
            { additionalProperties: false },
          ),
        ),
        response: {
          200: BatchResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => releaseBatch(trx, request.params.batchId, request.body?.reason),
      );
    },
  );

  app.post(
    '/v1/inventory/batches/fefo-select',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object(
          {
            warehouseId: UuidSchema,
            productId: UuidSchema,
            requiredQuantity: DecimalQuantityStringSchema,
            allowExpiringSoon: Type.Optional(Type.Boolean()),
          },
          { additionalProperties: false },
        ),
        response: {
          200: FefoSelectionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => selectFefoBatches(trx, request.body),
      );
    },
  );

  app.patch(
    '/v1/inventory/batches/:batchId/pricing',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        body: UpdateBatchPricingRequestSchema,
        response: {
          200: BatchResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateBatchPricing(trx, request.params.batchId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/batches/:batchId/barcode/generate',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        body: GenerateBatchBarcodeRequestSchema,
        response: {
          200: GenerateBatchBarcodeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => generateBatchBarcode(trx, request.params.batchId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/batches/:batchId/barcode/print-log',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        body: BatchBarcodePrintLogRequestSchema,
        response: {
          201: BatchBarcodePrintLogResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const logRow = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => recordBatchBarcodePrintLog(trx, request.params.batchId, request.body),
      );
      return reply.status(201).send(logRow);
    },
  );

  app.get(
    '/v1/inventory/batches/:batchId/history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ batchId: UuidSchema }),
        response: {
          200: BatchHistoryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getBatchHistory(trx, request.params.batchId),
      );
    },
  );

  // 1b. Multi-Branch Batch Stock Transfers (Dispatch -> In Transit -> Receive)
  app.post(
    '/v1/inventory/transfers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateStockTransferRequestSchema,
        response: {
          201: StockTransferResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'stockTransfers',
            'Inter-branch stock transfers require a Pro or Enterprise subscription plan.',
          );
          return createStockTransfer(trx, request.body);
        },
      );
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/v1/inventory/transfers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListStockTransfersQuerySchema,
        response: {
          200: StockTransferListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listStockTransfers(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/transfers/:transferId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ transferId: UuidSchema }),
        response: {
          200: StockTransferResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getStockTransferById(trx, request.params.transferId),
      );
    },
  );

  app.post(
    '/v1/inventory/transfers/:transferId/dispatch',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ transferId: UuidSchema }),
        response: {
          200: StockTransferResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => dispatchStockTransfer(trx, request.params.transferId),
      );
    },
  );

  app.post(
    '/v1/inventory/transfers/:transferId/receive',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ transferId: UuidSchema }),
        body: Type.Optional(ReceiveStockTransferRequestSchema),
        response: {
          200: StockTransferResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          receiveStockTransfer(trx, request.params.transferId, request.body),
      );
    },
  );

  // 2. Serial Numbers
  app.post(
    '/v1/inventory/serials',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        body: RegisterSerialStockRequestSchema,
        response: {
          201: Type.Array(SerialResponseSchema),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      if (idempotencyKey) {
        const outcome = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/inventory/serials',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                await assertFeatureEntitlement(
                  innerTrx,
                  'serialTracking',
                  'Serial number tracking requires a Pro or Enterprise subscription plan.',
                );
                const body = await registerSerialStock(
                  innerTrx,
                  idempotencyKey,
                  request.body,
                );
                return { statusCode: 201, body };
              },
            }),
        );

        return reply
          .status(outcome.statusCode as 201)
          .header('x-idempotent-replayed', String(outcome.replayed))
          .send(outcome.body);
      }

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'serialTracking',
            'Serial number tracking requires a Pro or Enterprise subscription plan.',
          );
          return registerSerialStock(trx, generateUuidV7(), request.body);
        },
      );

      reply.status(201);
      return result;
    },
  );

  app.get(
    '/v1/inventory/serials',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListSerialsQuerySchema,
        response: {
          200: createCursorPageResponseSchema(SerialResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSerials(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/serials/:serialId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ serialId: UuidSchema }),
        response: {
          200: SerialResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getSerialById(trx, request.params.serialId),
      );
    },
  );

  app.post(
    '/v1/inventory/serials/:serialId/transition',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ serialId: UuidSchema }),
        body: TransitionSerialStatusRequestSchema,
        response: {
          200: SerialResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          transitionSerialStatus(trx, request.params.serialId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/serials/:serialId/barcode/generate',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ serialId: UuidSchema }),
        response: {
          200: SerialResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'serialTracking',
            'Serial barcode generation requires a Pro or Enterprise subscription plan.',
          );
          return generateBarcodeForSerial(trx, request.params.serialId);
        },
      );
    },
  );

  app.get(
    '/v1/inventory/serial-groups',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListSerialStockGroupsQuerySchema,
        response: {
          200: createCursorPageResponseSchema(SerialStockGroupResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSerialStockGroups(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/serial-groups/:groupId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ groupId: UuidSchema }),
        response: {
          200: SerialStockGroupResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getSerialStockGroupById(trx, request.params.groupId),
      );
    },
  );

  app.post(
    '/v1/inventory/serial-groups/:groupId/barcodes/generate',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ groupId: UuidSchema }),
        response: {
          200: SerialStockGroupResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'serialTracking',
            'Serial barcode generation requires a Pro or Enterprise subscription plan.',
          );
          return generateSerialBarcodesForGroup(trx, request.params.groupId);
        },
      );
    },
  );

  app.post(
    '/v1/inventory/serial-groups/:groupId/print-log',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ groupId: UuidSchema }),
        body: PrintSerialGroupBarcodesRequestSchema,
        response: {
          200: SerialStockGroupResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          recordSerialGroupPrintLog(trx, request.params.groupId, request.body),
      );
    },
  );

  // 3. Inventory Costing & Valuation
  app.get(
    '/v1/inventory/valuation',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          { warehouseId: UuidSchema },
          { additionalProperties: false },
        ),
        response: {
          200: InventoryValuationResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getInventoryValuation(trx, request.query.warehouseId),
      );
    },
  );

  app.get(
    '/v1/inventory/cost-layers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            warehouseId: UuidSchema,
            productId: UuidSchema,
          },
          { additionalProperties: false },
        ),
        response: {
          200: Type.Array(FifoCostLayerResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listFifoCostLayers(trx, request.query),
      );
    },
  );

  // 3B. Smart Stock Intake Layers & Configuration Alerts
  app.get(
    '/v1/inventory/intake-lots',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListStockIntakeLotsQuerySchema,
        response: {
          200: Type.Array(StockIntakeLotResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listStockIntakeLots(trx, request.query),
      );
    },
  );

  app.patch(
    '/v1/inventory/intake-lots/:intakeLotId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ intakeLotId: UuidSchema }, { additionalProperties: false }),
        body: UpdateStockIntakeLotRequestSchema,
        response: {
          200: StockIntakeLotResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateStockIntakeLot(trx, request.params.intakeLotId, request.body),
      );
    },
  );

  app.get(
    '/v1/inventory/config-alerts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListStockConfigAlertsQuerySchema,
        response: {
          200: Type.Array(StockConfigAlertResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listStockConfigAlerts(trx, request.query),
      );
    },
  );

  app.post(
    '/v1/inventory/config-alerts/:alertId/resolve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ alertId: UuidSchema }, { additionalProperties: false }),
        body: ResolveStockConfigAlertRequestSchema,
        response: {
          200: StockConfigAlertResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => resolveStockConfigAlert(trx, request.params.alertId, request.body),
      );
    },
  );

  // 4. Stocktake Sessions & Counts
  app.post(
    '/v1/inventory/stocktakes',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateStocktakeSessionRequestSchema,
        response: {
          201: StocktakeSessionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createStocktakeSession(trx, request.body),
      );

      reply.status(201);
      return result;
    },
  );

  app.get(
    '/v1/inventory/stocktakes',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListStocktakeSessionsQuerySchema,
        response: {
          200: createCursorPageResponseSchema(StocktakeSessionResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listStocktakeSessions(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/inventory/stocktakes/:sessionId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ sessionId: UuidSchema }),
        response: {
          200: StocktakeSessionResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getStocktakeSessionById(trx, request.params.sessionId),
      );
    },
  );

  app.post(
    '/v1/inventory/stocktakes/:sessionId/counts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ sessionId: UuidSchema }),
        body: RecordStocktakeCountRequestSchema,
        response: {
          200: StocktakeSessionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          recordStocktakeCounts(trx, request.params.sessionId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/stocktakes/:sessionId/submit',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ sessionId: UuidSchema }),
        response: {
          200: StocktakeSessionResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => submitStocktakeSession(trx, request.params.sessionId),
      );
    },
  );

  app.post(
    '/v1/inventory/stocktakes/:sessionId/review',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ sessionId: UuidSchema }),
        body: ReviewStocktakeRequestSchema,
        response: {
          200: StocktakeSessionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          reviewStocktakeSession(trx, request.params.sessionId, request.body),
      );
    },
  );

  app.post(
    '/v1/inventory/stocktakes/:sessionId/post-adjustments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ sessionId: UuidSchema }),
        response: {
          200: StocktakeSessionResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => postStocktakeAdjustments(trx, request.params.sessionId),
      );
    },
  );

  // ============================================================================
  // PHASE 3: POS & BILLING ROUTES
  // ============================================================================

  // 1. List Authorized POS Registers
  app.get(
    '/v1/pos/registers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListPosRegistersQuerySchema,
        response: {
          200: Type.Array(PosRegisterSummaryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listAuthorizedRegisters(trx, request.query),
      );
    },
  );

  // 1a. Create POS Register
  app.post(
    '/v1/pos/registers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreatePosRegisterRequestSchema,
        response: {
          201: PosRegisterSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const register = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createPosRegister(trx, request.body),
      );

      reply.code(201).send(register);
    },
  );

  // 1b. Update POS Register
  app.patch(
    '/v1/pos/registers/:registerId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ registerId: UuidSchema }),
        body: UpdatePosRegisterRequestSchema,
        response: {
          200: PosRegisterSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const register = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updatePosRegister(trx, request.params.registerId, request.body),
      );

      reply.code(200).send(register);
    },
  );

  // 1c. Ensure Default POS Register for Branch (Phase 8.5 on-demand provisioning)
  app.post(
    '/v1/pos/registers/ensure-default',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: EnsureDefaultPosRegisterRequestSchema,
        response: {
          200: PosRegisterSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const register = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => ensureDefaultPosRegisterForBranch(trx, request.body.branchId),
      );

      reply.code(200).send(register);
    },
  );

  // 2. Open Cashier Shift
  app.post(
    '/v1/pos/shifts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: OpenPosShiftRequestSchema,
        response: {
          201: PosShiftResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const shift = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => openPosShift(trx, request.body),
      );

      reply.code(201).send(shift);
    },
  );

  // 3. Close Cashier Shift
  app.post(
    '/v1/pos/shifts/:shiftId/close',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ shiftId: UuidSchema }),
        body: ClosePosShiftRequestSchema,
        response: {
          200: PosShiftResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const shift = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => closePosShift(trx, request.params.shiftId, request.body),
      );

      reply.code(200).send(shift);
    },
  );

  // 4. Get Active POS Shift for Register
  app.get(
    '/v1/pos/shifts/active',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: GetActivePosShiftQuerySchema,
        response: {
          200: PosShiftResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const shift = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          getActivePosShift(trx, request.query.registerId, request.query.branchId),
      );

      if (!shift) {
        reply.code(404).send({
          type: 'https://nexstock.io/errors/pos-no-active-shift',
          title: 'No Active Shift Found',
          status: 404,
          errorCode: 'POS_NO_ACTIVE_SHIFT',
          detail: `No open cashier shift currently exists for register "${request.query.registerId}".`,
          traceId,
        });
        return;
      }

      reply.code(200).send(shift);
    },
  );

  // 4a. List POS Shifts (Shift History)
  app.get(
    '/v1/pos/shifts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListPosShiftsQuerySchema,
        response: {
          200: Type.Array(PosShiftResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listPosShifts(trx, request.query),
      );
    },
  );

  // 4b. Record Shift Cash Adjustment (Cash In / Cash Out / Cash Refund)
  app.post(
    '/v1/pos/shifts/:shiftId/adjustments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ shiftId: UuidSchema }),
        body: CreatePosShiftAdjustmentRequestSchema,
        response: {
          201: PosShiftResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const adjustment = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          createPosShiftAdjustment(trx, request.params.shiftId, request.body),
      );

      reply.code(201).send(adjustment);
    },
  );

  // 5. Product Discovery for Checkout (Barcode / SKU / Text Search)
  app.get(
    '/v1/pos/products/search',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: PosProductSearchQuerySchema,
        response: {
          200: Type.Array(PosProductItemResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => searchPosProducts(trx, request.query),
      );
    },
  );

  // 6. Checkout & Sale Creation (Idempotent Atomic Server Transaction)
  app.post(
    '/v1/pos/sales',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        body: CreatePosSaleRequestSchema,
        response: {
          201: SalesInvoiceResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: 'POST /v1/pos/sales',
            requestPayload: request.body,
            execute: async (innerTrx) => {
              const body = await checkoutSale(
                innerTrx,
                idempotencyKey,
                request.body,
              );
              return { statusCode: 201, body };
            },
          }),
      );

      return reply
        .status(result.statusCode as 201)
        .header('x-idempotent-replayed', String(result.replayed))
        .send(result.body);
    },
  );

  // 7. List Sales History
  app.get(
    '/v1/pos/sales',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListSalesQuerySchema,
        response: {
          200: Type.Array(SalesInvoiceResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listSales(trx, request.query),
      );
    },
  );

  // 7b. Sales KPI Summary (Precedes /v1/pos/sales/:saleId)
  app.get(
    '/v1/pos/sales/summary',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: SalesSummaryQuerySchema,
        response: {
          200: SalesSummaryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getSalesSummary(trx, request.query),
      );
    },
  );

  // 8. Get Sale by ID
  app.get(
    '/v1/pos/sales/:saleId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ saleId: UuidSchema }),
        response: {
          200: SalesInvoiceResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getSaleById(trx, request.params.saleId),
      );
    },
  );

  // 9. Void Sale (Idempotent Compensating Inventory Restock)
  app.post(
    '/v1/pos/sales/:saleId/void',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        params: Type.Object({ saleId: UuidSchema }),
        body: VoidSaleRequestSchema,
        response: {
          200: SalesInvoiceResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const result = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: `POST /v1/pos/sales/${request.params.saleId}/void`,
            requestPayload: {
              saleId: request.params.saleId,
              body: request.body,
            },
            execute: async (innerTrx) => {
              const body = await voidSale(
                innerTrx,
                request.params.saleId,
                request.body,
              );
              return { statusCode: 200, body };
            },
          }),
      );

      return reply
        .status(result.statusCode as 200)
        .header('x-idempotent-replayed', String(result.replayed))
        .send(result.body);
    },
  );

  // 10. Printable Receipt Data
  app.get(
    '/v1/pos/sales/:saleId/receipt',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ saleId: UuidSchema }),
        response: {
          200: ReceiptResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getReceiptData(trx, request.params.saleId),
      );
    },
  );

  // 11. POS Customer Returns (Partial / UOM-Aware Return & Restock)
  app.post(
    '/v1/pos/sales/:saleId/returns',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ saleId: UuidSchema }),
        body: CreatePosReturnRequestSchema,
        response: {
          201: PosReturnResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey =
        (request.headers['idempotency-key'] as string | undefined) ||
        generateUuidV7();
      const traceId = String(request.id);

      if (request.headers['idempotency-key']) {
        const result = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: `POST /v1/pos/sales/${request.params.saleId}/returns`,
              requestPayload: {
                saleId: request.params.saleId,
                body: request.body,
              },
              execute: async (innerTrx) => {
                const body = await createPosReturn(
                  innerTrx,
                  idempotencyKey,
                  request.params.saleId,
                  request.body,
                );
                return { statusCode: 201, body };
              },
            }),
        );
        return reply
          .status(result.statusCode as 201)
          .header('x-idempotent-replayed', String(result.replayed))
          .send(result.body);
      }

      const ret = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          createPosReturn(trx, idempotencyKey, request.params.saleId, request.body),
      );
      return reply.status(201).send(ret);
    },
  );

  app.get(
    '/v1/pos/sales/:saleId/returns',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ saleId: UuidSchema }),
        response: {
          200: Type.Array(PosReturnResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listPosReturnsForSale(trx, request.params.saleId),
      );
    },
  );

  app.post(
    '/v1/pos/returns/:returnId/dispositions',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        params: Type.Object({ returnId: UuidSchema }),
        body: ApplyPosReturnDispositionsRequestSchema,
        response: {
          200: PosReturnResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: `POST /v1/pos/returns/${request.params.returnId}/dispositions`,
            requestPayload: {
              returnId: request.params.returnId,
              body: request.body,
            },
            execute: async (innerTrx) => {
              await assertFeatureEntitlement(
                innerTrx,
                'advancedReturns',
                'Multi-disposition POS return inspection & split workflows require the Growth plan or higher.',
                { requireWriteAccess: true },
              );
              const body = await applyPosReturnDispositions(
                innerTrx,
                idempotencyKey,
                request.params.returnId,
                request.body,
              );
              return { statusCode: 200, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 200)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  app.post(
    '/v1/pos/returns/:returnId/settle-refund',
    {
      schema: {
        headers: AuthenticatedIdempotentHeadersSchema,
        params: Type.Object({ returnId: UuidSchema }),
        body: SettlePosReturnRefundRequestSchema,
        response: {
          200: PosReturnResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
          422: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      const outcome = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          executeIdempotentMutation({
            trx,
            idempotencyKey,
            endpoint: `POST /v1/pos/returns/${request.params.returnId}/settle-refund`,
            requestPayload: {
              returnId: request.params.returnId,
              body: request.body,
            },
            execute: async (innerTrx) => {
              const body = await settlePosReturnRefund(
                innerTrx,
                idempotencyKey,
                request.params.returnId,
                request.body,
              );
              return { statusCode: 200, body };
            },
          }),
      );

      return reply
        .status(outcome.statusCode as 200)
        .header('x-idempotent-replayed', String(outcome.replayed))
        .send(outcome.body);
    },
  );

  // ============================================================================
  // Phase 7.1 HRM & Flexible Payroll API Routes (Protected by V2 Feature Entitlement)
  // ============================================================================

  const withHrmTransaction = async <T>(
    tenantId: string,
    userId: string,
    traceId: string,
    operation: (trx: TenantTransactionContext) => Promise<T>,
  ): Promise<T> => {
    return withTenantTransaction(
      options.db,
      { tenantId, userId, traceId },
      async (trx) => {
        await assertModuleEntitlement(trx, 'HRM');
        return operation(trx);
      },
    );
  };

  // 1. Create Employee
  app.post(
    '/v1/employees',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateEmployeeRequestSchema,
        response: {
          201: EmployeeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const employee = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => createEmployee(trx, request.body),
      );
      return reply.status(201).send(employee);
    },
  );

  // 2. List Employees
  app.get(
    '/v1/employees',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          search: Type.Optional(Type.String()),
          status: Type.Optional(EmploymentStatusSchema),
          department: Type.Optional(Type.String()),
          branchId: Type.Optional(UuidSchema),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
          offset: Type.Optional(Type.Integer({ minimum: 0 })),
        }),
        response: {
          200: EmployeeListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          listEmployees(trx, {
            search: request.query.search,
            status: request.query.status,
            department: request.query.department,
            branchId: request.query.branchId,
            limit: request.query.limit,
            offset: request.query.offset,
          }),
      );
    },
  );

  // 2.5 Get My Employee Profile (Self-Service)
  app.get(
    '/v1/employees/me',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: EmployeeResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getMyEmployee(trx),
      );
    },
  );

  // 3. Get Employee By ID
  app.get(
    '/v1/employees/:employeeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: EmployeeResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getEmployeeById(trx, request.params.employeeId),
      );
    },
  );

  // 4. Update Employee
  app.patch(
    '/v1/employees/:employeeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        body: UpdateEmployeeRequestSchema,
        response: {
          200: EmployeeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => updateEmployee(trx, request.params.employeeId, request.body),
      );
    },
  );

  // 5. Update Employee Status
  app.post(
    '/v1/employees/:employeeId/status',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        body: UpdateEmployeeStatusRequestSchema,
        response: {
          200: EmployeeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          updateEmployeeStatus(
            trx,
            request.params.employeeId,
            request.body.status,
            request.body.reason,
          ),
      );
    },
  );

  // 6. Link / Unlink User Account
  app.post(
    '/v1/employees/:employeeId/link-user',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        body: LinkEmployeeUserRequestSchema,
        response: {
          200: EmployeeResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          linkEmployeeUser(trx, request.params.employeeId, request.body.userId),
      );
    },
  );

  // 7. Get Employee Profile
  app.get(
    '/v1/employees/:employeeId/profile',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: EmployeeProfileResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getEmployeeProfile(trx, request.params.employeeId),
      );
    },
  );

  // 8. Get Employee Activity History
  app.get(
    '/v1/employees/:employeeId/activity',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: Type.Array(
            Type.Object({
              id: Type.String(),
              timestamp: Type.String(),
              activityType: Type.String(),
              description: Type.String(),
              referenceId: Type.Optional(Type.String()),
              details: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
            }),
          ),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getEmployeeActivity(trx, request.params.employeeId),
      );
    },
  );

  // 9. Upload Document
  app.post(
    '/v1/employees/:employeeId/documents',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        body: UploadEmployeeDocumentRequestSchema,
        response: {
          201: EmployeeDocumentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          413: ProblemDetailsSchema,
          415: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const doc = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          uploadEmployeeDocument(trx, request.params.employeeId, request.body),
      );
      return reply.status(201).send(doc);
    },
  );

  // 10. List Documents
  app.get(
    '/v1/employees/:employeeId/documents',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: Type.Array(EmployeeDocumentResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => listEmployeeDocuments(trx, request.params.employeeId),
      );
    },
  );

  // 11. Get Document Metadata
  app.get(
    '/v1/employees/:employeeId/documents/:documentId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
          documentId: UuidSchema,
        }),
        response: {
          200: EmployeeDocumentResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          getEmployeeDocument(
            trx,
            request.params.employeeId,
            request.params.documentId,
          ),
      );
    },
  );

  // 12. Get Document Content (Preview / Download)
  app.get(
    '/v1/employees/:employeeId/documents/:documentId/content',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
          documentId: UuidSchema,
        }),
        response: {
          200: Type.Object({
            fileName: Type.String(),
            mimeType: Type.String(),
            fileSize: Type.Integer(),
            dataBase64: Type.String(),
          }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          getEmployeeDocumentContent(
            trx,
            request.params.employeeId,
            request.params.documentId,
          ),
      );
    },
  );

  // 13. Delete Document
  app.delete(
    '/v1/employees/:employeeId/documents/:documentId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
          documentId: UuidSchema,
        }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          deleteEmployeeDocument(
            trx,
            request.params.employeeId,
            request.params.documentId,
          ),
      );
    },
  );

  // 14. Create / Replace Salary Structure
  app.post(
    '/v1/employees/:employeeId/salary-structure',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        body: CreateSalaryStructureRequestSchema,
        response: {
          201: SalaryStructureResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const structure = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          createSalaryStructure(
            trx,
            request.params.employeeId,
            request.body,
          ),
      );
      return reply.status(201).send(structure);
    },
  );

  // 15. Get Active Salary Structure
  app.get(
    '/v1/employees/:employeeId/salary-structure',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: Type.Union([SalaryStructureResponseSchema, Type.Null()]),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getActiveSalaryStructure(trx, request.params.employeeId),
      );
    },
  );

  // 16. Get Salary Structure History
  app.get(
    '/v1/employees/:employeeId/salary-structure/history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ employeeId: UuidSchema }),
        response: {
          200: Type.Array(SalaryStructureResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getSalaryStructureHistory(trx, request.params.employeeId),
      );
    },
  );

  // 17. Create Payroll Run
  app.post(
    '/v1/payroll/runs',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreatePayrollRunRequestSchema,
        response: {
          201: PayrollRunResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const run = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => createPayrollRun(trx, request.body),
      );
      return reply.status(201).send(run);
    },
  );

  // 18. List Payroll Runs
  app.get(
    '/v1/payroll/runs',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          frequency: Type.Optional(PayrollFrequencySchema),
          status: Type.Optional(PayrollRunStatusSchema),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
          offset: Type.Optional(Type.Integer({ minimum: 0 })),
        }),
        response: {
          200: Type.Array(PayrollRunResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          listPayrollRuns(trx, {
            frequency: request.query.frequency,
            status: request.query.status,
            limit: request.query.limit,
            offset: request.query.offset,
          }),
      );
    },
  );

  // 19. Get Payroll Run by ID
  app.get(
    '/v1/payroll/runs/:runId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ runId: UuidSchema }),
        response: {
          200: PayrollRunResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getPayrollRunById(trx, request.params.runId),
      );
    },
  );

  // 20. Update Payroll Item Adjustments
  app.patch(
    '/v1/payroll/runs/:runId/items/:itemId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          runId: UuidSchema,
          itemId: UuidSchema,
        }),
        body: UpdatePayrollItemRequestSchema,
        response: {
          200: PayrollRunItemResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          updatePayrollItemAdjustments(
            trx,
            request.params.runId,
            request.params.itemId,
            request.body,
          ),
      );
    },
  );

  // 21. Submit Payroll Run for Approval
  app.post(
    '/v1/payroll/runs/:runId/submit',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ runId: UuidSchema }),
        body: Type.Optional(Type.Object({ notes: Type.Optional(Type.String()) })),
        response: {
          200: PayrollRunResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => submitPayrollRunForApproval(trx, request.params.runId),
      );
    },
  );

  // 22. Approve Payroll Run
  app.post(
    '/v1/payroll/runs/:runId/approve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ runId: UuidSchema }),
        body: Type.Optional(Type.Object({ notes: Type.Optional(Type.String()) })),
        response: {
          200: PayrollRunResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => approvePayrollRun(trx, request.params.runId),
      );
    },
  );

  // 23. Cancel Payroll Run
  app.post(
    '/v1/payroll/runs/:runId/cancel',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ runId: UuidSchema }),
        body: Type.Optional(Type.Object({ reason: Type.Optional(Type.String()) })),
        response: {
          200: PayrollRunResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          cancelPayrollRun(trx, request.params.runId, request.body?.reason),
      );
    },
  );

  // 24. Record Payroll Payment
  app.post(
    '/v1/payroll/runs/:runId/payments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ runId: UuidSchema }),
        body: RecordPayrollPaymentRequestSchema,
        response: {
          201: PayrollPaymentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const payment = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          recordPayrollPayment(trx, request.params.runId, request.body),
      );
      return reply.status(201).send(payment);
    },
  );

  // 25. Generate Payslip
  app.get(
    '/v1/payroll/runs/:runId/payslips/:employeeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          runId: UuidSchema,
          employeeId: UuidSchema,
        }),
        response: {
          200: PayslipResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          generatePayslip(
            trx,
            request.params.runId,
            request.params.employeeId,
          ),
      );
    },
  );

  // 26. Payroll Summary Report
  app.get(
    '/v1/payroll/reports/summary',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          startDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          endDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          frequency: Type.Optional(PayrollFrequencySchema),
        }),
        response: {
          200: PayrollReportSummaryResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          getPayrollSummaryReport(trx, {
            startDate: request.query.startDate,
            endDate: request.query.endDate,
            frequency: request.query.frequency,
          }),
      );
    },
  );

  // 27. Pre-Calculation Payroll Run Validation
  app.post(
    '/v1/payroll/runs/validate-pre-run',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreatePayrollRunRequestSchema,
        response: {
          200: PreCalculationValidationResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => validatePrePayrollRun(trx, request.body),
      );
    },
  );

  // 28. Work Schedules
  app.post(
    '/v1/employees/:employeeId/work-schedules',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
        }),
        body: CreateWorkScheduleRequestSchema,
        response: {
          201: WorkScheduleResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          createWorkSchedule(trx, request.params.employeeId, request.body),
      );
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/v1/employees/:employeeId/work-schedules/active',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
        }),
        querystring: Type.Object({
          date: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        }),
        response: {
          200: Type.Union([WorkScheduleResponseSchema, Type.Null()]),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          getActiveWorkSchedule(
            trx,
            request.params.employeeId,
            request.query.date,
          ),
      );
    },
  );

  app.get(
    '/v1/employees/:employeeId/work-schedules',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
        }),
        response: {
          200: Type.Array(WorkScheduleResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => listWorkSchedules(trx, request.params.employeeId),
      );
    },
  );

  // 29. Attendance Management
  app.post(
    '/v1/attendance/check-in',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CheckInRequestSchema,
        response: {
          200: AttendanceRecordResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => checkIn(trx, request.body),
      );
    },
  );

  app.post(
    '/v1/attendance/check-out',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CheckOutRequestSchema,
        response: {
          200: AttendanceRecordResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => checkOut(trx, request.body),
      );
    },
  );

  app.post(
    '/v1/attendance/manual',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: RecordManualAttendanceRequestSchema,
        response: {
          200: AttendanceRecordResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => recordManualAttendance(trx, request.body),
      );
    },
  );

  const attendanceListRouteOpts = {
    schema: {
      headers: AuthenticatedTenantHeadersSchema,
      querystring: Type.Object({
        employeeId: Type.Optional(UuidSchema),
        startDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        endDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        date: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        status: Type.Optional(AttendanceStatusSchema),
        limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
        offset: Type.Optional(Type.Integer({ minimum: 0 })),
      }),
      response: {
        200: AttendanceListResponseSchema,
        401: ProblemDetailsSchema,
        403: ProblemDetailsSchema,
      },
    },
  };

  app.get('/v1/attendance', attendanceListRouteOpts, async (request) => {
    const principal = await verifySupabaseJwt(
      request.headers.authorization,
      jwksProvider,
      jwtOptions,
    );
    const tenantId = request.headers['x-tenant-id'];
    const traceId = String(request.id);

    return withHrmTransaction(
      tenantId,
      principal.userId,
        traceId,
      (trx) =>
        listAttendance(trx, {
          employeeId: request.query.employeeId,
          startDate: request.query.startDate,
          endDate: request.query.endDate,
          date: request.query.date,
          status: request.query.status,
          limit: request.query.limit,
          offset: request.query.offset,
        }),
    );
  });

  app.get('/v1/attendance/records', attendanceListRouteOpts, async (request) => {
    const principal = await verifySupabaseJwt(
      request.headers.authorization,
      jwksProvider,
      jwtOptions,
    );
    const tenantId = request.headers['x-tenant-id'];
    const traceId = String(request.id);

    return withHrmTransaction(
      tenantId,
      principal.userId,
        traceId,
      (trx) =>
        listAttendance(trx, {
          employeeId: request.query.employeeId,
          startDate: request.query.startDate,
          endDate: request.query.endDate,
          date: request.query.date,
          status: request.query.status,
          limit: request.query.limit,
          offset: request.query.offset,
        }),
    );
  });

  // 30. Leave Management
  app.post(
    '/v1/leaves/requests',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateLeaveRequestSchema,
        response: {
          201: LeaveRequestResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => createLeaveRequest(trx, request.body),
      );
      return reply.status(201).send(created);
    },
  );

  app.post(
    '/v1/leaves/requests/:requestId/review',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          requestId: UuidSchema,
        }),
        body: ReviewLeaveRequestSchema,
        response: {
          200: LeaveRequestResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          reviewLeaveRequest(trx, request.params.requestId, request.body),
      );
    },
  );

  app.get(
    '/v1/leaves/requests',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          employeeId: Type.Optional(UuidSchema),
          status: Type.Optional(LeaveRequestStatusSchema),
          year: Type.Optional(Type.Integer()),
        }),
        response: {
          200: LeaveRequestListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          listLeaveRequests(trx, {
            employeeId: request.query.employeeId,
            status: request.query.status,
            year: request.query.year,
          }),
      );
    },
  );

  app.get(
    '/v1/leaves/balances/:employeeId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          employeeId: UuidSchema,
        }),
        querystring: Type.Object({
          year: Type.Optional(Type.Integer()),
        }),
        response: {
          200: LeaveBalanceListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) =>
          getLeaveBalances(
            trx,
            request.params.employeeId,
            request.query.year,
          ),
      );
    },
  );

  // 31. Organization Holidays
  app.post(
    '/v1/org/holidays',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateOrgHolidayRequestSchema,
        response: {
          201: OrgHolidayResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => createOrgHoliday(trx, request.body),
      );
      return reply.status(201).send(created);
    },
  );

  app.get(
    '/v1/org/holidays',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          year: Type.Optional(Type.Integer()),
        }),
        response: {
          200: OrgHolidayListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => listOrgHolidays(trx, { year: request.query.year }),
      );
    },
  );

  app.delete(
    '/v1/org/holidays/:holidayId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          holidayId: UuidSchema,
        }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => deleteOrgHoliday(trx, request.params.holidayId),
      );
    },
  );

  // 32. Organization Payroll Settings & Proration
  app.get(
    '/v1/org/payroll-settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: OrgPayrollSettingsResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => getOrgPayrollSettings(trx),
      );
    },
  );

  app.patch(
    '/v1/org/payroll-settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpdateOrgPayrollSettingsRequestSchema,
        response: {
          200: OrgPayrollSettingsResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withHrmTransaction(
        tenantId,
        principal.userId,
        traceId,
        (trx) => updateOrgPayrollSettings(trx, request.body),
      );
    },
  );

  // ==========================================
  // 33. Phase 7.3 Expenses Management Routes
  // ==========================================

  // --- Categories ---
  app.get(
    '/v1/expenses/categories',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          includeInactive: Type.Optional(Type.Boolean()),
        }),
        response: {
          200: ExpenseCategoryListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listExpenseCategories(trx, request.query.includeInactive !== false),
      );
    },
  );

  app.post(
    '/v1/expenses/categories',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateExpenseCategoryRequestSchema,
        response: {
          201: ExpenseCategoryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createExpenseCategory(trx, request.body),
      );
      return reply.code(201).send(created);
    },
  );

  app.patch(
    '/v1/expenses/categories/:categoryId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          categoryId: UuidSchema,
        }),
        body: UpdateExpenseCategoryRequestSchema,
        response: {
          200: ExpenseCategoryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          updateExpenseCategory(trx, request.params.categoryId, request.body),
      );
    },
  );

  app.delete(
    '/v1/expenses/categories/:categoryId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          categoryId: UuidSchema,
        }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => deleteExpenseCategory(trx, request.params.categoryId),
      );
      return { success: true };
    },
  );

  // --- Expenses Summary Report ---
  app.get(
    '/v1/expenses/summary',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          startDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          endDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          branchId: Type.Optional(UuidSchema),
        }),
        response: {
          200: ExpenseSummaryReportResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getExpenseSummaryReport(trx, request.query),
      );
    },
  );

  // --- Expense Records CRUD ---
  app.post(
    '/v1/expenses',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateExpenseRequestSchema,
        response: {
          201: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createExpense(trx, request.body),
      );
      return reply.code(201).send(created);
    },
  );

  app.get(
    '/v1/expenses',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          startDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          endDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          status: Type.Optional(ExpenseStatusSchema),
          categoryId: Type.Optional(UuidSchema),
          branchId: Type.Optional(UuidSchema),
          search: Type.Optional(Type.String()),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200 })),
          offset: Type.Optional(Type.Integer({ minimum: 0 })),
        }),
        response: {
          200: ExpenseListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listExpenses(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/expenses/:expenseId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        response: {
          200: ExpenseResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getExpenseById(trx, request.params.expenseId),
      );
    },
  );

  app.patch(
    '/v1/expenses/:expenseId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        body: UpdateExpenseRequestSchema,
        response: {
          200: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateExpense(trx, request.params.expenseId, request.body),
      );
    },
  );

  app.delete(
    '/v1/expenses/:expenseId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => deleteExpense(trx, request.params.expenseId),
      );
      return { success: true };
    },
  );

  // --- Workflow Transitions ---
  app.post(
    '/v1/expenses/:expenseId/submit',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        response: {
          200: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          submitExpenseForApproval(
            trx,
            request.params.expenseId,
            request.body as SubmitExpenseRequest | undefined,
          ),
      );
    },
  );

  app.post(
    '/v1/expenses/:expenseId/approve',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        response: {
          200: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          approveExpense(
            trx,
            request.params.expenseId,
            request.body as ApproveExpenseRequest | undefined,
          ),
      );
    },
  );

  app.post(
    '/v1/expenses/:expenseId/reject',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        body: RejectExpenseRequestSchema,
        response: {
          200: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => rejectExpense(trx, request.params.expenseId, request.body),
      );
    },
  );

  app.post(
    '/v1/expenses/:expenseId/pay',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        body: RecordExpensePaymentRequestSchema,
        response: {
          200: ExpenseResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          recordExpensePayment(trx, request.params.expenseId, request.body),
      );
    },
  );

  // --- Attachments ---
  app.post(
    '/v1/expenses/:expenseId/attachments',
    {
      bodyLimit: 16 * 1024 * 1024,
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        body: UploadExpenseAttachmentRequestSchema,
        response: {
          201: ExpenseAttachmentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          413: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const created = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          uploadExpenseAttachment(
            trx,
            request.params.expenseId,
            request.body,
          ),
      );
      return reply.code(201).send(created);
    },
  );

  app.get(
    '/v1/expenses/:expenseId/attachments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
        }),
        response: {
          200: ExpenseAttachmentListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listExpenseAttachments(trx, request.params.expenseId),
      );
    },
  );

  app.get(
    '/v1/expenses/:expenseId/attachments/:attachmentId/content',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
          attachmentId: UuidSchema,
        }),
        response: {
          200: Type.Object({
            fileName: Type.String(),
            mimeType: Type.String(),
            dataBase64: Type.String(),
          }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const doc = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          getExpenseAttachmentContent(
            trx,
            request.params.expenseId,
            request.params.attachmentId,
          ),
      );

      return {
        fileName: doc.file_name,
        mimeType: doc.mime_type,
        dataBase64: doc.data_base64,
      };
    },
  );

  app.delete(
    '/v1/expenses/:expenseId/attachments/:attachmentId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({
          expenseId: UuidSchema,
          attachmentId: UuidSchema,
        }),
        response: {
          200: Type.Object({ success: Type.Boolean() }),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          deleteExpenseAttachment(
            trx,
            request.params.expenseId,
            request.params.attachmentId,
          ),
      );
      return { success: true };
    },
  );

  // ============================================================================
  // PHASE 7.4 CUSTOMER CREDIT MANAGEMENT ROUTES
  // ============================================================================

  // 1. Customers
  app.post(
    '/v1/customers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateCustomerRequestSchema,
        response: {
          201: CustomerResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const customer = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createCustomer(trx, request.body),
      );
      return reply.status(201).send(customer);
    },
  );

  app.get(
    '/v1/customers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListCustomersQuerySchema,
        response: {
          200: CustomerListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCustomers(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/customers/:customerId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ customerId: UuidSchema }),
        response: {
          200: CustomerResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCustomerById(trx, request.params.customerId),
      );
    },
  );

  app.patch(
    '/v1/customers/:customerId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ customerId: UuidSchema }),
        body: UpdateCustomerRequestSchema,
        response: {
          200: CustomerResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateCustomer(trx, request.params.customerId, request.body),
      );
    },
  );

  // 2. Customer Credit Accounts
  app.post(
    '/v1/credit/accounts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateCustomerCreditAccountRequestSchema,
        response: {
          201: CustomerCreditAccountResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const account = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createCustomerCreditAccount(trx, request.body),
      );
      return reply.status(201).send(account);
    },
  );

  app.get(
    '/v1/credit/accounts',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListCreditAccountsQuerySchema,
        response: {
          200: CustomerCreditAccountListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCreditAccounts(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        response: {
          200: CustomerCreditAccountResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCreditAccountById(trx, request.params.accountId),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/customer/:customerId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ customerId: UuidSchema }),
        response: {
          200: CustomerCreditAccountResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCreditAccountByCustomerId(trx, request.params.customerId),
      );
    },
  );

  app.patch(
    '/v1/credit/accounts/:accountId/status',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        body: UpdateCreditAccountStatusRequestSchema,
        response: {
          200: CustomerCreditAccountResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateCreditAccountStatus(trx, request.params.accountId, request.body),
      );
    },
  );

  app.post(
    '/v1/credit/accounts/:accountId/limits',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        body: ManageCreditLimitRequestSchema,
        response: {
          200: CustomerCreditAccountResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => manageCreditLimit(trx, request.params.accountId, request.body),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/limits/history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        response: {
          200: Type.Array(CreditLimitHistoryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCreditLimitHistory(trx, request.params.accountId),
      );
    },
  );

  // Alias routes for limit and limit-history (BUG-081)
  app.post(
    '/v1/credit/accounts/:accountId/limit',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        body: ManageCreditLimitRequestSchema,
        response: {
          200: CustomerCreditAccountResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => manageCreditLimit(trx, request.params.accountId, request.body),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/limit-history',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        response: {
          200: Type.Array(CreditLimitHistoryResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCreditLimitHistory(trx, request.params.accountId),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/aging',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        querystring: Type.Object({ asOfDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })) }),
        response: {
          200: AgingBucketSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getAccountAging(trx, request.params.accountId, request.query.asOfDate),
      );
    },
  );

  // 3. Credit Transactions & Ledger
  app.post(
    '/v1/credit/transactions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: CreateManualCreditTransactionRequestSchema,
        response: {
          201: CustomerCreditTransactionResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const tx = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => createManualCreditTransaction(trx, request.body),
      );
      return reply.status(201).send(tx);
    },
  );

  app.get(
    '/v1/credit/transactions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListCreditTransactionsQuerySchema,
        response: {
          200: CustomerCreditTransactionListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCreditTransactions(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/transactions',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        querystring: ListCreditTransactionsQuerySchema,
        response: {
          200: CustomerCreditTransactionListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          listCreditTransactions(trx, {
            ...request.query,
            accountId: request.params.accountId,
          }),
      );
    },
  );

  app.get(
    '/v1/credit/transactions/:transactionId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ transactionId: UuidSchema }),
        response: {
          200: CustomerCreditTransactionResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCreditTransactionById(trx, request.params.transactionId),
      );
    },
  );

  // 4. Payments & Allocations
  app.post(
    '/v1/credit/payments',
    {
      schema: {
        headers: Type.Object({
          authorization: Type.Optional(Type.String()),
          'x-tenant-id': UuidSchema,
          'idempotency-key': Type.Optional(UuidSchema),
        }),
        body: RecordCustomerCreditPaymentRequestSchema,
        response: {
          201: CustomerCreditPaymentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const idempotencyKey = request.headers['idempotency-key'];
      const traceId = String(request.id);

      if (idempotencyKey) {
        const outcome = await withTenantTransaction(
          options.db,
          { tenantId, userId: principal.userId, traceId },
          (trx) =>
            executeIdempotentMutation({
              trx,
              idempotencyKey,
              endpoint: 'POST /v1/credit/payments',
              requestPayload: request.body,
              execute: async (innerTrx) => {
                const body = await recordCustomerCreditPayment(innerTrx, request.body);
                return { statusCode: 201, body };
              },
            }),
        );
        return reply
          .status(outcome.statusCode as 201)
          .header('x-idempotent-replayed', String(outcome.replayed))
          .send(outcome.body);
      }

      const pay = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => recordCustomerCreditPayment(trx, request.body),
      );
      return reply.status(201).send(pay);
    },
  );

  app.get(
    '/v1/credit/payments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: ListCreditPaymentsQuerySchema,
        response: {
          200: CustomerCreditPaymentListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCreditPayments(trx, request.query),
      );
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/payments',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        querystring: ListCreditPaymentsQuerySchema,
        response: {
          200: CustomerCreditPaymentListResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          listCreditPayments(trx, {
            ...request.query,
            accountId: request.params.accountId,
          }),
      );
    },
  );

  app.post(
    '/v1/credit/payments/:paymentId/reverse',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ paymentId: UuidSchema }),
        body: ReverseCustomerCreditPaymentRequestSchema,
        response: {
          200: CustomerCreditPaymentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => reverseCustomerCreditPayment(trx, request.params.paymentId, request.body),
      );
    },
  );

  app.post(
    '/v1/credit/payments/allocate',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: AllocateUnappliedPaymentRequestSchema,
        response: {
          200: CustomerCreditPaymentResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => allocateUnappliedPayment(trx, request.body),
      );
    },
  );

  app.get(
    '/v1/credit/payments/:paymentId/receipt',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ paymentId: UuidSchema }),
        response: {
          200: PaymentReceiptResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getPaymentReceipt(trx, request.params.paymentId),
      );
    },
  );

  // 5. Interest & Late Fees
  app.post(
    '/v1/credit/interest/accrue',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Optional(Type.Object({
          accountId: Type.Optional(UuidSchema),
          asOfDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        })),
        response: {
          200: Type.Object({
            processedCount: Type.Integer(),
            totalInterestAccrued: DecimalMoneyStringSchema,
          }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'creditAdvancedFeesWriteoff',
            'Automated customer credit interest accrual requires the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return calculateAndAccrueInterest(
            trx,
            request.body as { accountId?: string; asOfDate?: string } | undefined,
          );
        },
      );
    },
  );

  app.post(
    '/v1/credit/late-fees/apply',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Optional(Type.Object({
          accountId: Type.Optional(UuidSchema),
          asOfDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        })),
        response: {
          200: Type.Object({
            processedCount: Type.Integer(),
            totalLateFeesApplied: DecimalMoneyStringSchema,
          }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'creditAdvancedFeesWriteoff',
            'Automated customer late-fee charging requires the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return calculateAndApplyLateFees(
            trx,
            request.body as { accountId?: string; asOfDate?: string } | undefined,
          );
        },
      );
    },
  );

  app.post(
    '/v1/credit/waivers',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: Type.Object({
          entryId: UuidSchema,
          feeType: Type.Union([Type.Literal('INTEREST'), Type.Literal('LATE_FEE')]),
          reason: Type.String({ minLength: 3, maxLength: 500 }),
        }),
        response: {
          200: Type.Object({
            success: Type.Boolean(),
            waivedAmount: DecimalMoneyStringSchema,
          }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
          409: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => waiveInterestOrLateFee(trx, request.body),
      );
    },
  );

  // 6. Collections & Bad Debt Write-offs
  app.post(
    '/v1/credit/collections',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: RecordCollectionFollowUpRequestSchema,
        response: {
          201: CollectionRecordResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      const record = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => recordCollectionFollowUp(trx, request.body),
      );
      return reply.status(201).send(record);
    },
  );

  app.get(
    '/v1/credit/accounts/:accountId/collections',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ accountId: UuidSchema }),
        response: {
          200: Type.Array(CollectionRecordResponseSchema),
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => listCollectionHistory(trx, request.params.accountId),
      );
    },
  );

  app.post(
    '/v1/credit/writeoffs',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: ProcessBadDebtWriteOffRequestSchema,
        response: {
          200: Type.Object({
            success: Type.Boolean(),
            writeoffAmount: DecimalMoneyStringSchema,
            remainingBalance: DecimalMoneyStringSchema,
          }),
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'creditAdvancedFeesWriteoff',
            'Bad-debt credit write-offs require the Scale plan or higher.',
            { requireWriteAccess: true },
          );
          return processBadDebtWriteOff(trx, request.body);
        },
      );
    },
  );

  // 7. Settings & Reports
  app.get(
    '/v1/credit/settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: CustomerCreditSettingsResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getOrInitCreditSettings(trx),
      );
    },
  );

  app.patch(
    '/v1/credit/settings',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        body: UpdateCustomerCreditSettingsRequestSchema,
        response: {
          200: CustomerCreditSettingsResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => updateCreditSettings(trx, request.body),
      );
    },
  );

  app.get(
    '/v1/credit/reports/dashboard',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        response: {
          200: CreditDashboardKpisResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getCreditDashboardKpis(trx),
      );
    },
  );

  app.get(
    '/v1/credit/reports/aging',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({ asOfDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })) }),
        response: {
          200: CreditAgingReportResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertFeatureEntitlement(
            trx,
            'advancedCustomerCredit',
            'Customer credit aging & collection analytics require the Growth plan or higher.',
          );
          return getCreditAgingReport(trx, request.query.asOfDate);
        },
      );
    },
  );

  app.get(
    '/v1/credit/reports/statement/:customerId',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        params: Type.Object({ customerId: UuidSchema }),
        querystring: Type.Object({
          startDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
          endDate: Type.Optional(Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        }),
        response: {
          200: CustomerStatementResponseSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) =>
          getCustomerCreditStatement(
            trx,
            request.params.customerId,
            request.query.startDate,
            request.query.endDate,
          ),
      );
    },
  );

  // --------------------------------------------------------------------------
  // Realtime Data Synchronization Engine (BUG-071)
  // --------------------------------------------------------------------------
  app.get(
    '/v1/realtime/events',
    async (request, reply) => {
      const authHeader = request.headers.authorization;
      const queryToken = (request.query as { token?: string })?.token;
      const rawToken = authHeader || (queryToken ? `Bearer ${queryToken}` : null);
      if (!rawToken) {
        return reply.status(401).send({ error: 'Missing authorization' });
      }

      let principal;
      try {
        principal = await verifySupabaseJwt(rawToken, jwksProvider, jwtOptions);
      } catch {
        return reply.status(401).send({ error: 'Invalid authentication token' });
      }

      const tenantId =
        (request.headers['x-tenant-id'] as string) ||
        (request.query as { tenantId?: string })?.tenantId;
      if (!tenantId) {
        return reply.status(400).send({ error: 'x-tenant-id required' });
      }

      const branchId = (request.query as { branchId?: string })?.branchId || null;

      reply.raw.setHeader('Access-Control-Allow-Origin', '*');
      reply.raw.setHeader('Content-Type', 'text/event-stream');
      reply.raw.setHeader('Cache-Control', 'no-cache, no-transform');
      reply.raw.setHeader('Connection', 'keep-alive');
      reply.raw.setHeader('X-Accel-Buffering', 'no');
      if (reply.raw.flushHeaders) {
        reply.raw.flushHeaders();
      }

      reply.raw.write(
        `event: connected\ndata: ${JSON.stringify({
          status: 'connected',
          tenantId,
          userId: principal.userId,
          timestamp: new Date().toISOString(),
        })}\n\n`,
      );

      const onEvent = (event: RealtimeEventPayload) => {
        if (event.tenantId !== tenantId) return;
        if (branchId && event.branchId && event.branchId !== branchId) return;
        reply.raw.write(`event: ${event.eventType}\ndata: ${JSON.stringify(event)}\n\n`);
      };

      const channel = `tenant:${tenantId}`;
      realtimeEventHub.on(channel, onEvent);

      const pingInterval = setInterval(() => {
        try {
          reply.raw.write(`: ping ${Date.now()}\n\n`);
        } catch {
          clearInterval(pingInterval);
          realtimeEventHub.off(channel, onEvent);
        }
      }, 20000);

      request.raw.on('close', () => {
        clearInterval(pingInterval);
        realtimeEventHub.off(channel, onEvent);
      });
    },
  );

  app.get(
    '/v1/realtime/poll',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object({
          since: Type.Optional(Type.Integer({ minimum: 0 })),
          lastEventId: Type.Optional(Type.Integer({ minimum: 0 })),
          branchId: Type.Optional(UuidSchema),
        }),
      },
    },
    async (request) => {
      await verifySupabaseJwt(request.headers.authorization, jwksProvider, jwtOptions);
      const tenantId = request.headers['x-tenant-id'];
      const q = request.query as { since?: number; lastEventId?: number; branchId?: string };
      const sinceEpoch = q?.since ?? q?.lastEventId ?? 0;
      const branchId = q?.branchId || null;
      const events = realtimeEventHub.getEventsSince(tenantId, sinceEpoch, branchId);
      return { events, currentEpoch: Date.now() };
    },
  );

  // --------------------------------------------------------------------------
  // Phase 8.6: Centralized Multi-Branch Business Dashboard Summary
  // --------------------------------------------------------------------------
  app.get(
    '/v1/dashboard/summary',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: DashboardSummaryQuerySchema,
        response: {
          200: DashboardSummaryResponseSchema,
          400: ProblemDetailsSchema,
          401: ProblemDetailsSchema,
          403: ProblemDetailsSchema,
          404: ProblemDetailsSchema,
        },
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        (trx) => getDashboardSummary(trx, request.query),
      );
    },
  );

  // --------------------------------------------------------------------------
  // Phase 7.5: Business Reports & Source Transaction Drilldown
  // --------------------------------------------------------------------------
  app.get(
    '/v1/reports/business',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            category: Type.Optional(
              Type.Union([
                Type.Literal('SALES'),
                Type.Literal('INVENTORY'),
                Type.Literal('PROFITABILITY'),
                Type.Literal('PURCHASING'),
                Type.Literal('CUSTOMER_CREDIT'),
                Type.Literal('EMPLOYEE_HR'),
                Type.Literal('FINANCIAL_EXPENSE'),
                Type.Literal('AUDIT_OPERATIONAL'),
              ]),
            ),
            granularity: Type.Optional(
              Type.Union([
                Type.Literal('DAILY'),
                Type.Literal('WEEKLY'),
                Type.Literal('MONTHLY'),
              ]),
            ),
            startDate: Type.Optional(Type.String()),
            endDate: Type.Optional(Type.String()),
            branchId: Type.Optional(UuidSchema),
            warehouseId: Type.Optional(UuidSchema),
            employeeId: Type.Optional(Type.String()),
            productId: Type.Optional(UuidSchema),
            categoryId: Type.Optional(UuidSchema),
            supplierId: Type.Optional(UuidSchema),
            comparePrevious: Type.Optional(Type.String()),
            comparePeriod: Type.Optional(Type.String()),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });
          if (request.query.category && request.query.category !== 'SALES') {
            await assertFeatureEntitlement(
              trx,
              'advancedReports',
              'Detailed inventory, profitability, purchasing, credit, HR, financial, and audit reports require the Growth plan or higher.',
            );
          }
          if (
            request.query.comparePrevious === 'true' ||
            request.query.comparePeriod === 'true'
          ) {
            await assertFeatureEntitlement(
              trx,
              'advancedReports',
              'Period-over-period comparative analytics require the Growth plan or higher.',
            );
          }
          return getBusinessReport(trx, request.query as BusinessReportQuery);
        },
      );
    },
  );

  app.get(
    '/v1/reports/business/drilldown',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            drilldownType: Type.Union([
              Type.Literal('PRODUCT'),
              Type.Literal('PRODUCT_SALES'),
              Type.Literal('CATEGORY'),
              Type.Literal('CATEGORY_SALES'),
              Type.Literal('BRANCH'),
              Type.Literal('BRANCH_SALES'),
              Type.Literal('EMPLOYEE'),
              Type.Literal('EMPLOYEE_SALES'),
              Type.Literal('STOCK_MOVEMENTS'),
              Type.Literal('SUPPLIER'),
              Type.Literal('SUPPLIER_PURCHASES'),
              Type.Literal('CUSTOMER'),
              Type.Literal('CUSTOMER_HISTORY'),
              Type.Literal('EXPENSE_CATEGORY'),
              Type.Literal('VOIDED_INVOICE'),
            ]),
            targetId: Type.Optional(Type.String()),
            startDate: Type.Optional(Type.String()),
            endDate: Type.Optional(Type.String()),
            branchId: Type.Optional(UuidSchema),
            warehouseId: Type.Optional(UuidSchema),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);

      return withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertSubscriptionEntitlement(trx, { requireWriteAccess: false });
          await assertFeatureEntitlement(
            trx,
            'advancedReports',
            'Interactive report drilldown requires the Growth plan or higher.',
          );
          return getBusinessReportDrilldown(
            trx,
            request.query as BusinessReportDrilldownQuery,
          );
        },
      );
    },
  );

  app.get(
    '/v1/reports/business/export',
    {
      schema: {
        headers: AuthenticatedTenantHeadersSchema,
        querystring: Type.Object(
          {
            category: Type.Optional(
              Type.Union([
                Type.Literal('SALES'),
                Type.Literal('INVENTORY'),
                Type.Literal('PROFITABILITY'),
                Type.Literal('PURCHASING'),
                Type.Literal('CUSTOMER_CREDIT'),
                Type.Literal('EMPLOYEE_HR'),
                Type.Literal('FINANCIAL_EXPENSE'),
                Type.Literal('AUDIT_OPERATIONAL'),
              ]),
            ),
            granularity: Type.Optional(
              Type.Union([
                Type.Literal('DAILY'),
                Type.Literal('WEEKLY'),
                Type.Literal('MONTHLY'),
              ]),
            ),
            format: Type.Optional(ReportExportFormatSchema),
            startDate: Type.Optional(Type.String()),
            endDate: Type.Optional(Type.String()),
            branchId: Type.Optional(UuidSchema),
            warehouseId: Type.Optional(UuidSchema),
            employeeId: Type.Optional(Type.String()),
            productId: Type.Optional(UuidSchema),
            categoryId: Type.Optional(UuidSchema),
            supplierId: Type.Optional(UuidSchema),
          },
          { additionalProperties: false },
        ),
      },
    },
    async (request, reply) => {
      const principal = await verifySupabaseJwt(
        request.headers.authorization,
        jwksProvider,
        jwtOptions,
      );
      const tenantId = request.headers['x-tenant-id'];
      const traceId = String(request.id);
      const exportFormat = request.query.format ?? 'csv';

      const report = await withTenantTransaction(
        options.db,
        { tenantId, userId: principal.userId, traceId },
        async (trx) => {
          await assertAuthorized(trx, {
            permission: 'rep:report:export',
            branchId: request.query.branchId,
            warehouseId: request.query.warehouseId,
          });
          if (request.query.category && request.query.category !== 'SALES') {
            await assertFeatureEntitlement(
              trx,
              'advancedReports',
              'Exporting detailed report categories requires the Growth plan or higher.',
            );
          }
          if (exportFormat === 'excel') {
            await assertFeatureEntitlement(
              trx,
              'excelExport',
              'Excel report export requires the Growth plan or higher.',
            );
          } else {
            await assertFeatureEntitlement(
              trx,
              'basicCsvExport',
              'CSV report export is not enabled on this plan.',
            );
          }
          return getBusinessReport(trx, request.query as BusinessReportQuery);
        },
      );

      if (exportFormat === 'json') {
        return reply
          .header('Content-Type', 'application/json; charset=utf-8')
          .header('Content-Disposition', 'attachment; filename="nexstock-business-report.json"')
          .header('Cache-Control', 'no-store')
          .send(JSON.stringify(report, null, 2));
      }

      const safeFormulaCell = (v: unknown) => {
        const s = String(v ?? '');
        return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      };
      const safeCsv = (v: unknown) => {
        const g = safeFormulaCell(v);
        return `"${g.replace(/"/g, '""')}"`;
      };

      const rows: string[][] = [
        ['Section', 'Label', 'Value', 'Previous / Context'],
      ];
      const summary = report as unknown as {
        readonly kpis?: ReadonlyArray<{ label?: string; value?: unknown; previousValue?: unknown }>;
        readonly summary?: Record<string, unknown>;
        readonly tables?: ReadonlyArray<{
          title?: string;
          columns?: ReadonlyArray<{ key: string; label?: string }>;
          rows?: ReadonlyArray<Record<string, unknown>>;
        }>;
      };
      if (Array.isArray(summary.kpis)) {
        for (const k of summary.kpis) {
          rows.push(['KPI', k.label ?? '', String(k.value ?? ''), String(k.previousValue ?? '')]);
        }
      }
      if (summary.summary && typeof summary.summary === 'object') {
        for (const [k, v] of Object.entries(summary.summary)) {
          if (typeof v !== 'object' || v === null) {
            rows.push(['Summary', k, String(v ?? ''), '']);
          }
        }
      }
      if (Array.isArray(summary.tables)) {
        for (const tbl of summary.tables) {
          if (!tbl.columns || !tbl.rows) continue;
          rows.push([tbl.title ?? 'Table', ...tbl.columns.map((c: { label?: string; key: string }) => c.label ?? c.key)]);
          for (const row of tbl.rows) {
            rows.push([tbl.title ?? 'Table', ...tbl.columns.map((c: { label?: string; key: string }) => String(row[c.key] ?? ''))]);
          }
        }
      }

      if (exportFormat === 'excel') {
        const xmlEsc = (s: string) =>
          s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        const xmlRows = rows
          .map(
            (r) =>
              `<Row>${r
                .map((cell) => `<Cell><Data ss:Type="String">${xmlEsc(safeFormulaCell(cell))}</Data></Cell>`)
                .join('')}</Row>`,
          )
          .join('');
        const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Business Report"><Table>${xmlRows}</Table></Worksheet></Workbook>`;
        return reply
          .header('Content-Type', 'application/vnd.ms-excel; charset=utf-8')
          .header('Content-Disposition', 'attachment; filename="nexstock-business-report.xls"')
          .header('Cache-Control', 'no-store')
          .send(workbookXml);
      }

      const csvBody = '\uFEFF' + rows.map((r) => r.map(safeCsv).join(',')).join('\r\n');
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="nexstock-business-report.csv"')
        .header('Cache-Control', 'no-store')
        .send(csvBody);
    },
  );

  return app;
}
