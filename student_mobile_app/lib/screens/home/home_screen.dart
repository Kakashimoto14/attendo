import 'package:flutter/material.dart';

import '../../models/class_record.dart';
import '../../services/student_class_api.dart';
import '../../theme/class_color_accessibility.dart';
import '../../widgets/app_widgets.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.studentProfile,
    required this.classes,
    required this.isLoadingClasses,
    required this.classLoadError,
    required this.onRefreshClasses,
    required this.onRetryClasses,
    required this.onJoinClass,
    required this.onOpenClass,
    required this.onOpenSettings,
    required this.onRemoveClass,
  });

  final StudentProfile studentProfile;
  final List<ClassRecord> classes;
  final bool isLoadingClasses;
  final String? classLoadError;
  final Future<void> Function() onRefreshClasses;
  final VoidCallback onRetryClasses;
  final VoidCallback onJoinClass;
  final ValueChanged<ClassRecord> onOpenClass;
  final VoidCallback onOpenSettings;
  final Future<void> Function(ClassRecord) onRemoveClass;

  @override
  Widget build(BuildContext context) {
    final firstName = studentProfile.fullName.trim().split(' ').first;

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: onRefreshClasses,
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
              sliver: SliverList(
                delegate: SliverChildListDelegate([
                  Row(
                    children: [
                      const BrandLogo(size: 43),
                      const SizedBox(width: 9),
                      Text(
                        'Attendo',
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                              color: Theme.of(context).colorScheme.primary,
                              fontWeight: FontWeight.w800,
                            ),
                      ),
                      const Spacer(),
                      InkWell(
                        onTap: onOpenSettings,
                        customBorder: const CircleBorder(),
                        child: InitialAvatar(
                          name: studentProfile.fullName,
                          size: 40,
                          pictureKey: studentProfile.profilePictureKey,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 27),
                  Text(
                    'Hi, $firstName!',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: 5),
                  Text(
                    'Ready to learn something new today?',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 23),
                  _WelcomeCard(studentProfile: studentProfile),
                  const SizedBox(height: 27),
                  ScreenHeading(
                    title: 'My classes',
                    subtitle: '${classes.length} classes this semester',
                  ),
                  const SizedBox(height: 15),
                  if (isLoadingClasses && classes.isEmpty)
                    const _ClassListSkeleton()
                  else if (classLoadError != null && classes.isEmpty)
                    Column(
                      children: [
                        EmptyState(
                          icon: Icons.cloud_off_outlined,
                          title: 'Classes unavailable',
                          message: classLoadError!,
                        ),
                        TextButton.icon(
                          onPressed: onRetryClasses,
                          icon: const Icon(Icons.refresh_rounded),
                          label: const Text('Try again'),
                        ),
                      ],
                    )
                  else if (classes.isEmpty)
                    const EmptyState(
                      icon: Icons.school_outlined,
                      title: 'No classes here yet',
                      message:
                          'Your classes will appear here once they are added.',
                    )
                  else ...[
                    if (isLoadingClasses)
                      const Padding(
                        padding: EdgeInsets.only(bottom: 12),
                        child: LinearProgressIndicator(),
                      ),
                    if (classLoadError != null)
                      Column(
                        children: [
                          EmptyState(
                            icon: Icons.cloud_off_outlined,
                            title: 'Could not refresh classes',
                            message: classLoadError!,
                          ),
                          TextButton.icon(
                            onPressed: onRetryClasses,
                            icon: const Icon(Icons.refresh_rounded),
                            label: const Text('Try again'),
                          ),
                        ],
                      ),
                    ...classes.map(
                      (item) => Padding(
                        padding: const EdgeInsets.only(bottom: 13),
                        child: _ClassCard(
                          item: item,
                          onTap: () => onOpenClass(item),
                          onRemove: () => _confirmRemoveClass(
                            context,
                            item,
                            onRemoveClass,
                          ),
                        ),
                      ),
                    ),
                  ],
                ]),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ClassListSkeleton extends StatefulWidget {
  const _ClassListSkeleton();

  @override
  State<_ClassListSkeleton> createState() => _ClassListSkeletonState();
}

class _ClassListSkeletonState extends State<_ClassListSkeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _shimmer = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  )..repeat();

  @override
  void dispose() {
    _shimmer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      key: const ValueKey('class-list-skeleton'),
      label: 'Loading your classes',
      liveRegion: true,
      child: ExcludeSemantics(
        child: AnimatedBuilder(
          animation: _shimmer,
          builder: (context, _) {
            final shift = -1.5 + (_shimmer.value * 3);
            return ShaderMask(
              blendMode: BlendMode.srcATop,
              shaderCallback: (bounds) => LinearGradient(
                begin: Alignment(shift, -0.35),
                end: Alignment(shift + 1.2, 0.35),
                colors: [
                  colors.surfaceContainerHighest,
                  colors.surface,
                  colors.surfaceContainerHighest,
                ],
                stops: const [0.35, 0.5, 0.65],
              ).createShader(bounds),
              child: Column(
                children: List.generate(
                  3,
                  (index) => const Padding(
                    padding: EdgeInsets.only(bottom: 13),
                    child: _ClassCardSkeleton(),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _ClassCardSkeleton extends StatelessWidget {
  const _ClassCardSkeleton();

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    Widget block({double? width, required double height, double radius = 5}) =>
        Container(
          width: width,
          height: height,
          decoration: BoxDecoration(
            color: colors.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(radius),
          ),
        );

    Widget detailRow({required double width}) => Row(
          children: [
            block(width: 16, height: 16, radius: 8),
            const SizedBox(width: 7),
            Expanded(child: block(height: 12, width: width)),
          ],
        );

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                block(width: 43, height: 43, radius: 13),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      block(width: 150, height: 16),
                      const SizedBox(height: 5),
                      block(width: 180, height: 12),
                    ],
                  ),
                ),
                block(width: 28, height: 28, radius: 14),
              ],
            ),
            const SizedBox(height: 14),
            Divider(height: 1, color: colors.outlineVariant),
            const SizedBox(height: 12),
            detailRow(width: 145),
            const SizedBox(height: 8),
            detailRow(width: 180),
          ],
        ),
      ),
    );
  }
}

Future<void> _confirmRemoveClass(
  BuildContext context,
  ClassRecord item,
  Future<void> Function(ClassRecord) onRemoveClass,
) async {
  await showDialog<void>(
    context: context,
    builder: (dialogContext) {
      var isRemoving = false;
      String? errorMessage;
      return StatefulBuilder(
        builder: (context, setDialogState) => PopScope(
          canPop: !isRemoving,
          child: AlertDialog(
            title: const Text('Remove yourself from this class?'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Are you sure you want to leave this class? You will no longer have access to its class details and attendance records.',
                ),
                if (errorMessage != null) ...[
                  const SizedBox(height: 12),
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      errorMessage!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed:
                    isRemoving ? null : () => Navigator.of(dialogContext).pop(),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: isRemoving
                    ? null
                    : () async {
                        setDialogState(() {
                          isRemoving = true;
                          errorMessage = null;
                        });
                        try {
                          await onRemoveClass(item);
                          if (dialogContext.mounted) {
                            Navigator.of(dialogContext).pop();
                          }
                        } on StudentClassApiException catch (error) {
                          if (dialogContext.mounted) {
                            setDialogState(() => errorMessage = error.message);
                          }
                        } on Exception {
                          if (dialogContext.mounted) {
                            setDialogState(() {
                              errorMessage =
                                  'Unable to leave this class. Check your connection and try again.';
                            });
                          }
                        } finally {
                          if (dialogContext.mounted) {
                            setDialogState(() => isRemoving = false);
                          }
                        }
                      },
                child: Text(isRemoving ? 'Removing...' : 'Leave Class'),
              ),
            ],
          ),
        ),
      );
    },
  );
}

class _WelcomeCard extends StatelessWidget {
  const _WelcomeCard({required this.studentProfile});

  final StudentProfile studentProfile;

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.all(17),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: LinearGradient(
          colors: [
            Color.alphaBlend(Colors.black.withValues(alpha: .2), accent),
            accent,
            Color.alphaBlend(Colors.white.withValues(alpha: .15), accent),
          ],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'STUDENT PROFILE',
                  style: TextStyle(
                    color: Colors.white70,
                    fontSize: 10,
                    letterSpacing: 1.1,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  studentProfile.fullName,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 17,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '${studentProfile.course} · ${studentProfile.section}',
                  style: TextStyle(color: Colors.white70, fontSize: 11),
                ),
              ],
            ),
          ),
          const Icon(Icons.auto_stories_rounded, color: Colors.white, size: 34),
        ],
      ),
    );
  }
}

class _ClassCard extends StatelessWidget {
  const _ClassCard({
    required this.item,
    required this.onTap,
    required this.onRemove,
  });

  final ClassRecord item;
  final VoidCallback onTap;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final classColor = item.color;
    final iconBackground = classColor == null
        ? colors.primaryContainer
        : Color.alphaBlend(classColor, colors.surface);
    final iconForeground = classColor == null
        ? colors.primary
        : ClassColorAccessibility.onClassColor(classColor, colors.surface);
    final iconOutline = classColor == null
        ? colors.outlineVariant
        : ClassColorAccessibility.accentBetweenSurfaces(
            classColor,
            iconBackground,
            colors.surface,
          );
    return Card(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(18),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 43,
                    height: 43,
                    decoration: BoxDecoration(
                      color: iconBackground,
                      borderRadius: BorderRadius.circular(13),
                      border: classColor == null
                          ? null
                          : Border.all(color: iconOutline, width: 1.5),
                    ),
                    child: Icon(
                      Icons.menu_book_rounded,
                      color: iconForeground,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(item.name,
                            style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: 2),
                        Text(
                            item.subject.isEmpty
                                ? item.section
                                : '${item.section}  ·  ${item.subject}',
                            style: Theme.of(context).textTheme.bodySmall),
                      ],
                    ),
                  ),
                  PopupMenuButton<String>(
                    tooltip: 'Class options',
                    position: PopupMenuPosition.under,
                    offset: const Offset(0, 4),
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(
                      minWidth: 48,
                      minHeight: 48,
                    ),
                    icon: Icon(
                      Icons.more_vert_rounded,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                    onSelected: (value) {
                      if (value == 'leave') onRemove();
                    },
                    itemBuilder: (context) => const [
                      PopupMenuItem(
                        value: 'leave',
                        child: Text('Remove yourself from this class'),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 14),
              const Divider(height: 1),
              const SizedBox(height: 12),
              Row(
                children: [
                  Icon(
                    Icons.person_outline_rounded,
                    size: 16,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 7),
                  Expanded(
                    child: Text(
                      item.instructor,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(
                    Icons.schedule_rounded,
                    size: 15,
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
                  const SizedBox(width: 7),
                  Expanded(
                    child: Text(item.scheduleLabel,
                        style: Theme.of(context).textTheme.bodySmall),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
