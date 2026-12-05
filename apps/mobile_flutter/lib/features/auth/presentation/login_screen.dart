import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/providers.dart';
import '../../../app/theme/nexstock_theme.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../../core/config/env_config.dart';
import '../application/auth_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    await ref.read(authControllerProvider.notifier).login(
          email: _emailController.text,
          password: _passwordController.text,
        );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final envConfig = ref.watch(envConfigProvider);
    final themeMode = ref.watch(themeModeProvider);
    final nx = context.nx;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const NexStockBrandLogo(iconSize: 28, fontSize: 21),
                            IconButton(
                              tooltip: themeMode == ThemeMode.dark
                                  ? 'Switch to Light Mode'
                                  : 'Switch to Dark Mode',
                              onPressed: () => ref
                                  .read(themeModeProvider.notifier)
                                  .toggleTheme(),
                              icon: Icon(
                                themeMode == ThemeMode.dark
                                    ? Icons.light_mode_outlined
                                    : Icons.dark_mode_outlined,
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 16),
                        Text(
                          'Sign in to NexStock',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w700,
                            color: nx.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Enterprise ERP, Inventory & Offline POS',
                          style: TextStyle(
                            fontSize: 13,
                            color: nx.textSecondary,
                          ),
                        ),
                        const SizedBox(height: 20),
                        if (authState.coldStartWaking) ...[
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: nx.accentLight,
                              borderRadius: BorderRadius.circular(
                                NexStockSpacing.radiusMd,
                              ),
                              border: Border.all(
                                color: nx.accentPrimary.withValues(alpha: 0.35),
                              ),
                            ),
                            child: Row(
                              children: [
                                SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: nx.accentPrimary,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    'Waking NexStock cloud API... cold start may take a few seconds.',
                                    style: TextStyle(
                                      fontSize: 12,
                                      color: nx.textPrimary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],
                        if (authState.errorMessage != null) ...[
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: nx.statusDanger.withValues(alpha: 0.1),
                              borderRadius: BorderRadius.circular(
                                NexStockSpacing.radiusMd,
                              ),
                              border: Border.all(
                                color: nx.statusDanger.withValues(alpha: 0.4),
                              ),
                            ),
                            child: Text(
                              authState.errorMessage!,
                              style: TextStyle(
                                color: nx.statusDanger,
                                fontSize: 13,
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],
                        TextFormField(
                          key: const Key('login_email_field'),
                          controller: _emailController,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          autofillHints: const [AutofillHints.email],
                          decoration: const InputDecoration(
                            labelText: 'Work Email',
                            hintText: 'cashier@company.com',
                            prefixIcon: Icon(Icons.mail_outline),
                          ),
                          validator: (v) {
                            if (v == null || v.trim().isEmpty || !v.contains('@')) {
                              return 'Enter a valid email address';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: 14),
                        TextFormField(
                          key: const Key('login_password_field'),
                          controller: _passwordController,
                          obscureText: _obscurePassword,
                          textInputAction: TextInputAction.done,
                          autofillHints: const [AutofillHints.password],
                          onFieldSubmitted: (_) => _submit(),
                          decoration: InputDecoration(
                            labelText: 'Password',
                            prefixIcon: const Icon(Icons.lock_outline),
                            suffixIcon: IconButton(
                              onPressed: () => setState(
                                () => _obscurePassword = !_obscurePassword,
                              ),
                              icon: Icon(
                                _obscurePassword
                                    ? Icons.visibility_outlined
                                    : Icons.visibility_off_outlined,
                              ),
                            ),
                          ),
                          validator: (v) {
                            if (v == null || v.isEmpty) {
                              return 'Enter your password';
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: authState.isBusy
                                ? null
                                : () => context.push('/forgot-password'),
                            child: const Text('Forgot password?'),
                          ),
                        ),
                        const SizedBox(height: 8),
                        ElevatedButton(
                          key: const Key('login_submit_button'),
                          onPressed: authState.isBusy ? null : _submit,
                          child: authState.isBusy
                              ? const SizedBox(
                                  width: 20,
                                  height: 20,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                )
                              : const Text('Sign In'),
                        ),
                        const SizedBox(height: 16),
                        Wrap(
                          alignment: WrapAlignment.center,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            Text(
                              'New business?',
                              style: TextStyle(color: nx.textSecondary),
                            ),
                            TextButton(
                              onPressed: authState.isBusy
                                  ? null
                                  : () => context.push('/signup'),
                              child: const Text('Create account'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'API: ${envConfig.apiBaseUrl} (${envConfig.environment == AppEnvironment.prod ? 'PROD' : 'DEV'})',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 11, color: nx.textMuted),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
