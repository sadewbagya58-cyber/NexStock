class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.fullName,
    this.isPlatformAdmin = false,
    this.platformRole,
  });

  final String id;
  final String email;
  final String fullName;
  final bool isPlatformAdmin;
  final String? platformRole;

  factory AuthUser.fromJson(Map<String, dynamic> json) => AuthUser(
        id: json['id'] as String,
        email: json['email'] as String,
        fullName: (json['fullName'] as String?) ?? '',
        isPlatformAdmin: (json['isPlatformAdmin'] as bool?) ?? false,
        platformRole: json['platformRole'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'email': email,
        'fullName': fullName,
        'isPlatformAdmin': isPlatformAdmin,
        if (platformRole != null) 'platformRole': platformRole,
      };
}

class TenantBranchSummary {
  const TenantBranchSummary({
    required this.id,
    required this.code,
    required this.name,
    this.defaultWarehouseId,
    this.timezone,
    this.countryCode,
  });

  final String id;
  final String code;
  final String name;
  final String? defaultWarehouseId;
  final String? timezone;
  final String? countryCode;

  factory TenantBranchSummary.fromJson(Map<String, dynamic> json) =>
      TenantBranchSummary(
        id: json['id'] as String,
        code: (json['code'] as String?) ?? '',
        name: (json['name'] as String?) ?? '',
        defaultWarehouseId: json['defaultWarehouseId'] as String?,
        timezone: json['timezone'] as String?,
        countryCode: json['countryCode'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'code': code,
        'name': name,
        if (defaultWarehouseId != null)
          'defaultWarehouseId': defaultWarehouseId,
        if (timezone != null) 'timezone': timezone,
        if (countryCode != null) 'countryCode': countryCode,
      };
}

class TenantMembershipSummary {
  const TenantMembershipSummary({
    required this.tenantId,
    required this.businessName,
    required this.slug,
    required this.baseCurrency,
    this.countryCode,
    required this.status,
    required this.role,
    required this.roles,
    required this.permissions,
    required this.allLocationsAccess,
    this.allowedBranchIds,
    this.allowedWarehouseIds,
    this.timezone,
    required this.branches,
  });

  final String tenantId;
  final String businessName;
  final String slug;
  final String baseCurrency;
  final String? countryCode;
  final String status;
  final String role;
  final List<String> roles;
  final List<String> permissions;
  final bool allLocationsAccess;
  final List<String>? allowedBranchIds;
  final List<String>? allowedWarehouseIds;
  final String? timezone;
  final List<TenantBranchSummary> branches;

  factory TenantMembershipSummary.fromJson(Map<String, dynamic> json) {
    final rawRoles = (json['roles'] as List<dynamic>?)?.cast<String>();
    final singleRole = (json['role'] as String?) ?? '';
    return TenantMembershipSummary(
      tenantId: json['tenantId'] as String,
      businessName: (json['businessName'] as String?) ?? '',
      slug: (json['slug'] as String?) ?? '',
      baseCurrency: (json['baseCurrency'] as String?) ?? 'USD',
      countryCode: json['countryCode'] as String?,
      status: (json['status'] as String?) ?? 'ACTIVE',
      role: singleRole,
      roles: rawRoles ?? (singleRole.isNotEmpty ? [singleRole] : const []),
      permissions:
          (json['permissions'] as List<dynamic>? ?? const []).cast<String>(),
      allLocationsAccess: (json['allLocationsAccess'] as bool?) ?? false,
      allowedBranchIds:
          (json['allowedBranchIds'] as List<dynamic>?)?.cast<String>(),
      allowedWarehouseIds:
          (json['allowedWarehouseIds'] as List<dynamic>?)?.cast<String>(),
      timezone: json['timezone'] as String?,
      branches: (json['branches'] as List<dynamic>? ?? const [])
          .cast<Map<String, dynamic>>()
          .map(TenantBranchSummary.fromJson)
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'tenantId': tenantId,
        'businessName': businessName,
        'slug': slug,
        'baseCurrency': baseCurrency,
        if (countryCode != null) 'countryCode': countryCode,
        'status': status,
        'role': role,
        'roles': roles,
        'permissions': permissions,
        'allLocationsAccess': allLocationsAccess,
        if (allowedBranchIds != null) 'allowedBranchIds': allowedBranchIds,
        if (allowedWarehouseIds != null)
          'allowedWarehouseIds': allowedWarehouseIds,
        if (timezone != null) 'timezone': timezone,
        'branches': branches.map((b) => b.toJson()).toList(),
      };
}

class PosRegisterSummary {
  const PosRegisterSummary({
    required this.id,
    required this.branchId,
    required this.warehouseId,
    required this.code,
    required this.name,
    required this.isActive,
  });

  final String id;
  final String branchId;
  final String warehouseId;
  final String code;
  final String name;
  final bool isActive;

  factory PosRegisterSummary.fromJson(Map<String, dynamic> json) =>
      PosRegisterSummary(
        id: json['id'] as String,
        branchId: json['branchId'] as String,
        warehouseId: json['warehouseId'] as String,
        code: (json['code'] as String?) ?? '',
        name: (json['name'] as String?) ?? '',
        isActive: (json['isActive'] as bool?) ?? true,
      );
}

class DashboardKpiSummary {
  const DashboardKpiSummary({
    required this.currencyCode,
    required this.selectedBranchName,
    required this.totalSales,
    required this.totalOrders,
    required this.averageOrderValue,
    required this.totalInventoryValue,
    required this.totalProducts,
    required this.lowStockAlerts,
    required this.outOfStockAlerts,
    required this.grossMarginPct,
  });

  final String currencyCode;
  final String selectedBranchName;
  final String totalSales;
  final int totalOrders;
  final String averageOrderValue;
  final String totalInventoryValue;
  final int totalProducts;
  final int lowStockAlerts;
  final int outOfStockAlerts;
  final double grossMarginPct;

  factory DashboardKpiSummary.fromJson(Map<String, dynamic> json) {
    final kpis = (json['kpis'] as Map<String, dynamic>?) ?? const {};
    return DashboardKpiSummary(
      currencyCode: (json['currencyCode'] as String?) ?? 'USD',
      selectedBranchName: (json['selectedBranchName'] as String?) ?? '',
      totalSales: (kpis['totalSales'] as String?) ?? '0.00',
      totalOrders: (kpis['totalOrders'] as num?)?.toInt() ?? 0,
      averageOrderValue: (kpis['averageOrderValue'] as String?) ?? '0.00',
      totalInventoryValue: (kpis['totalInventoryValue'] as String?) ?? '0.00',
      totalProducts: (kpis['totalProducts'] as num?)?.toInt() ?? 0,
      lowStockAlerts: (kpis['lowStockAlerts'] as num?)?.toInt() ?? 0,
      outOfStockAlerts: (kpis['outOfStockAlerts'] as num?)?.toInt() ?? 0,
      grossMarginPct: (kpis['grossMarginPct'] as num?)?.toDouble() ?? 0.0,
    );
  }
}
