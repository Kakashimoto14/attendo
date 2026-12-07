import 'package:flutter/material.dart';

import '../../data/mock_student_store.dart';
import '../../models/class_record.dart';
import '../../theme/app_theme.dart';
import '../../widgets/app_widgets.dart';
import 'edit_profile_screen.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({
    super.key,
    required this.store,
    required this.pushNotificationsEnabled,
    required this.isPushNotificationSettingBusy,
    required this.onPushNotificationsChanged,
    required this.onProfileSaved,
    required this.themeMode,
    required this.onThemeModeChanged,
    required this.accentColor,
    required this.onAccentColorChanged,
    required this.onSignOut,
    required this.onDeleteAccount,
    required this.supportsPasswordReauthentication,
    required this.supportsGoogleReauthentication,
    required this.isDeletingAccount,
    this.accountDeletionError,
  });

  final MockStudentStore store;
  final bool pushNotificationsEnabled;
  final bool isPushNotificationSettingBusy;
  final Future<void> Function(bool) onPushNotificationsChanged;
  final Future<StudentProfile> Function(StudentProfile) onProfileSaved;
  final ThemeMode themeMode;
  final ValueChanged<ThemeMode> onThemeModeChanged;
  final AccentColor accentColor;
  final ValueChanged<AccentColor> onAccentColorChanged;
  final VoidCallback onSignOut;
  final Future<void> Function({String? password}) onDeleteAccount;
  final bool supportsPasswordReauthentication;
  final bool supportsGoogleReauthentication;
  final bool isDeletingAccount;
  final String? accountDeletionError;

  @override
  Widget build(BuildContext context) {
    final profile = store.profile;
    return SafeArea(
      child: ListView(
        key: const ValueKey('profile-settings-list'),
        padding: const EdgeInsets.fromLTRB(20, 18, 20, 28),
        children: [
          ScreenHeading(
            title: 'Profile',
            subtitle: 'Manage your student account',
          ),
          const SizedBox(height: 22),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  InitialAvatar(
                    name: profile.fullName,
                    size: 54,
                    pictureKey: profile.profilePictureKey,
                  ),
                  const SizedBox(width: 13),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(profile.fullName,
                            style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: 3),
                        Text(profile.email,
                            style: Theme.of(context).textTheme.bodySmall),
                        const SizedBox(height: 4),
                        Text(
                          [
                            profile.studentNumber,
                            profile.course,
                            profile.section,
                            profile.yearLevel,
                          ].where((value) => value.isNotEmpty).join(' · '),
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.primary,
                            fontSize: 11,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 22),
          const SectionLabel('Account'),
          const SizedBox(height: 9),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.person_outline_rounded),
                  title: const Text('Edit profile'),
                  subtitle: const Text('Update your student information'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => EditProfileScreen(
                        profile: profile,
                        onSaved: onProfileSaved,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 22),
          const SectionLabel('Appearance'),
          const SizedBox(height: 9),
          Card(
            child: SwitchListTile(
              secondary: const Icon(Icons.dark_mode_outlined),
              title: const Text('Dark Mode'),
              value: themeMode == ThemeMode.dark,
              onChanged: (enabled) => onThemeModeChanged(
                enabled ? ThemeMode.dark : ThemeMode.light,
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Accent Color',
                      style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 4),
                  Text(
                    'Personalize buttons and navigation',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 4,
                    children: [
                      for (final color in AccentColor.values)
                        ChoiceChip(
                          key: ValueKey('accent-color-${color.name}'),
                          label: Text(color.label),
                          avatar: CircleAvatar(
                            radius: 8,
                            backgroundColor: color.color,
                          ),
                          selected: accentColor == color,
                          onSelected: (_) => onAccentColorChanged(color),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 22),
          const SectionLabel('Notifications'),
          const SizedBox(height: 9),
          Card(
            child: SwitchListTile(
              key: const ValueKey('push-notifications-toggle'),
              secondary: Icon(
                Icons.notifications_active_outlined,
                color: Theme.of(context).colorScheme.primary,
              ),
              title: const Text('Push notifications'),
              subtitle: const Text(
                'QR attendance session alerts',
              ),
              value: pushNotificationsEnabled,
              onChanged: isPushNotificationSettingBusy
                  ? null
                  : onPushNotificationsChanged,
            ),
          ),
          const SizedBox(height: 22),
          OutlinedButton.icon(
            onPressed: onSignOut,
            icon: const Icon(Icons.logout_rounded),
            label: const Text('Log out'),
            style: OutlinedButton.styleFrom(
              foregroundColor: Theme.of(context).colorScheme.primary,
              side: BorderSide(
                color: Theme.of(context).colorScheme.outlineVariant,
              ),
              minimumSize: const Size.fromHeight(52),
            ),
          ),
          const SizedBox(height: 18),
          if (accountDeletionError != null) ...[
            const SizedBox(height: 8),
            Semantics(
              liveRegion: true,
              child: Text(
                accountDeletionError!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
          ],
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: isDeletingAccount
                  ? null
                  : () => _confirmDeleteAccount(context),
              icon: Icon(Icons.delete_outline_rounded,
                  color: Theme.of(context).colorScheme.error),
              label: Text(
                isDeletingAccount ? 'Deleting account...' : 'Delete account',
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
                foregroundColor: Theme.of(context).colorScheme.error,
                side: BorderSide(
                  color: Theme.of(context)
                      .colorScheme
                      .error
                      .withValues(alpha: .55),
                ),
                backgroundColor:
                    Theme.of(context).colorScheme.error.withValues(alpha: .06),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmDeleteAccount(BuildContext context) async {
    var enteredPassword = '';
    final password = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete Account?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Are you sure you want to delete your account?',
            ),
            if (supportsPasswordReauthentication) ...[
              const SizedBox(height: 16),
              TextField(
                obscureText: true,
                autofocus: true,
                onChanged: (value) => enteredPassword = value,
                decoration:
                    const InputDecoration(labelText: 'Current password'),
              ),
            ],
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(
              supportsPasswordReauthentication ? enteredPassword : '',
            ),
            child: const Text('Delete Account'),
          ),
        ],
      ),
    );
    if (password == null || !context.mounted) return;
    if (!supportsPasswordReauthentication && !supportsGoogleReauthentication) {
      await onDeleteAccount();
      return;
    }
    await onDeleteAccount(
      password: supportsPasswordReauthentication ? password : null,
    );
  }
}
