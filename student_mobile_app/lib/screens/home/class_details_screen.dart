import 'package:flutter/material.dart';

import '../../data/mock_student_store.dart';
import '../../models/attendance_check_in.dart';
import '../../services/student_class_api.dart';
import '../../theme/app_theme.dart';
import '../../theme/class_color_accessibility.dart';
import '../../widgets/app_widgets.dart';
import '../qr/qr_scanner_screen.dart';

class ClassDetailsScreen extends StatelessWidget {
  const ClassDetailsScreen({
    super.key,
    required this.store,
    required this.api,
    required this.classId,
  });

  final MockStudentStore store;
  final StudentClassApi api;
  final String classId;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 2,
      child: AnimatedBuilder(
        animation: store,
        builder: (context, _) {
          final item = store.classById(classId);
          final colors = Theme.of(context).colorScheme;
          if (item == null) {
            return const Scaffold(
              body: EmptyState(
                icon: Icons.school_outlined,
                title: 'Class unavailable',
                message: 'This class is no longer in your class list.',
              ),
            );
          }

          final classColor = item.color ?? colors.primary;
          final headerBackground = Color.alphaBlend(classColor, colors.surface);
          final headerForeground = ClassColorAccessibility.onClassColor(
            classColor,
            colors.surface,
          );
          final headerOutline = ClassColorAccessibility.accentBetweenSurfaces(
            classColor,
            headerBackground,
            colors.surface,
          );

          return Scaffold(
            appBar: AppBar(title: const Text('Class details')),
            body: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 17),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(19),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(18),
                      color: headerBackground,
                      border: Border.all(color: headerOutline, width: 1.5),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.subject.isEmpty
                              ? item.section
                              : '${item.section}  ·  ${item.subject}',
                          style: TextStyle(
                            color: headerForeground,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          item.name,
                          style: TextStyle(
                            color: headerForeground,
                            fontWeight: FontWeight.w800,
                            fontSize: 21,
                          ),
                        ),
                        const SizedBox(height: 7),
                        Text('Instructor: ${item.instructor}',
                            style: TextStyle(
                                color: headerForeground, fontSize: 12)),
                        if (item.scheduleLabel.isNotEmpty) ...[
                          const SizedBox(height: 5),
                          Text(
                            'Schedule: ${item.scheduleLabel}',
                            style: TextStyle(
                                color: headerForeground, fontSize: 12),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 20),
                  child: SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => QrScannerScreen(
                            className: item.name,
                            classId: item.id,
                            onCheckIn: api.checkIn,
                          ),
                        ),
                      ),
                      icon: const Icon(Icons.qr_code_scanner_rounded),
                      label: const Text('Scan QR code for attendance'),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                const TabBar(
                  tabs: [
                    Tab(text: 'People'),
                    Tab(text: 'Attendance'),
                  ],
                ),
                Expanded(
                  child: TabBarView(
                    children: [
                      _PeopleTab(
                        instructor: item.instructor,
                        classId: item.id,
                        api: api,
                      ),
                      _AttendanceTab(
                          className: item.name, classId: item.id, api: api),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _PeopleTab extends StatefulWidget {
  const _PeopleTab({
    required this.instructor,
    required this.classId,
    required this.api,
  });

  final String instructor;
  final String classId;
  final StudentClassApi api;

  @override
  State<_PeopleTab> createState() => _PeopleTabState();
}

class _PeopleTabState extends State<_PeopleTab> {
  List<String> _classmates = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadClassmates();
  }

  @override
  void didUpdateWidget(covariant _PeopleTab oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.classId != widget.classId) _loadClassmates();
  }

  Future<void> _loadClassmates() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final classmates = await widget.api.listClassmates(widget.classId);
      if (!mounted) return;
      setState(() {
        _classmates = classmates;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Classmates could not be loaded.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        SectionLabel('Instructor'),
        const SizedBox(height: 11),
        _PersonRow(
            name: widget.instructor,
            detail: 'Class instructor',
            icon: Icons.school_outlined),
        const SizedBox(height: 22),
        const SectionLabel('Classmates'),
        const SizedBox(height: 11),
        if (_loading)
          Semantics(
            liveRegion: true,
            label: 'Loading classmates',
            child: Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Center(
                child: CircularProgressIndicator(
                  key: ValueKey('classmates-loading'),
                ),
              ),
            ),
          )
        else if (_error != null)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                _error!,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              TextButton(
                key: const ValueKey('classmates-retry'),
                onPressed: _loadClassmates,
                child: const Text('Retry'),
              ),
            ],
          )
        else if (_classmates.isEmpty)
          Text(
            'Classmate information is not available.',
            style: Theme.of(context).textTheme.bodySmall,
          )
        else
          ..._classmates.map(
            (name) => Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _PersonRow(name: name, detail: 'Student'),
            ),
          ),
      ],
    );
  }
}

class _PersonRow extends StatelessWidget {
  const _PersonRow({
    required this.name,
    required this.detail,
    this.icon,
  });

  final String name;
  final String detail;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 3),
        leading: icon == null
            ? InitialAvatar(name: name)
            : CircleAvatar(
                backgroundColor: Theme.of(context).colorScheme.primaryContainer,
                child: Icon(
                  icon,
                  color: Theme.of(context).colorScheme.primary,
                  size: 20,
                ),
              ),
        title: Text(name,
            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
        subtitle: Text(detail, style: Theme.of(context).textTheme.bodySmall),
      ),
    );
  }
}

class _AttendanceTab extends StatefulWidget {
  const _AttendanceTab(
      {required this.className, required this.classId, required this.api});

  final String className;
  final String classId;
  final StudentClassApi api;

  @override
  State<_AttendanceTab> createState() => _AttendanceTabState();
}

class _AttendanceTabState extends State<_AttendanceTab> {
  List<AttendanceCheckInResponse> _records = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final records = await widget.api.listClassAttendance(widget.classId);
      if (!mounted) return;
      setState(() {
        _records = records;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Attendance history could not be loaded.';
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            children: [
              const Expanded(child: SectionLabel('Attendance history')),
              IconButton(
                tooltip: 'Refresh attendance history',
                onPressed: _loading ? null : _load,
                icon: const Icon(Icons.refresh_rounded),
              ),
            ],
          ),
          if (_loading)
            const Padding(
              padding: EdgeInsets.all(32),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_error != null)
            EmptyState(
              icon: Icons.cloud_off_outlined,
              title: 'Attendance unavailable',
              message: _error!,
              action: TextButton(onPressed: _load, child: const Text('Retry')),
            )
          else if (_records.isEmpty)
            const EmptyState(
              icon: Icons.event_available_outlined,
              title: 'No attendance records',
              message: 'Your class attendance history will show here.',
            )
          else ...[
            const SizedBox(height: 12),
            ..._records.map(
              (record) => Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: _attendanceStatusBackground(
                        context,
                        record.status == 'Present',
                      ),
                      child: Icon(
                        record.status == 'Present'
                            ? Icons.check_rounded
                            : Icons.close_rounded,
                        color: record.status == 'Present'
                            ? AppTheme.green
                            : AppTheme.red,
                        size: 19,
                      ),
                    ),
                    title: Text(
                      MaterialLocalizations.of(context)
                          .formatMediumDate(record.recordedAt.toLocal()),
                      style: const TextStyle(
                          fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(
                      '${widget.className} · ${MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(record.recordedAt.toLocal()))}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    trailing: _StatusPill(status: record.status),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final present = status == 'Present';
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: _attendanceStatusBackground(context, present),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        status,
        style: TextStyle(
          color: _attendanceStatusForeground(context, present),
          fontWeight: FontWeight.w700,
          fontSize: 11,
        ),
      ),
    );
  }
}

Color _attendanceStatusBackground(BuildContext context, bool present) {
  if (Theme.of(context).brightness == Brightness.dark) {
    return present ? const Color(0xFF173D2B) : const Color(0xFF48232D);
  }
  return present ? const Color(0xFFE7F7ED) : const Color(0xFFFFE9EC);
}

Color _attendanceStatusForeground(BuildContext context, bool present) {
  if (Theme.of(context).brightness == Brightness.dark) {
    return present ? const Color(0xFF86EFAC) : const Color(0xFFFFA3B1);
  }
  return present ? AppTheme.green : AppTheme.red;
}
