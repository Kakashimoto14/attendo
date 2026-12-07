import 'package:flutter/material.dart';

import '../../models/class_record.dart';
import '../../theme/class_color_accessibility.dart';
import '../../widgets/app_widgets.dart';

enum _CalendarView { week, month }

class CalendarScreen extends StatefulWidget {
  const CalendarScreen({
    super.key,
    required this.classes,
  });

  final List<ClassRecord> classes;

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  static const _firstHour = 7;
  static const _lastHour = 20;
  static const _hourHeight = 72.0;
  static const _dayWidth = 136.0;
  static const _timeColumnWidth = 58.0;

  DateTime _selectedDate = DateUtils.dateOnly(DateTime.now());
  _CalendarView _view = _CalendarView.week;

  DateTime get _weekStart =>
      _selectedDate.subtract(Duration(days: _selectedDate.weekday - 1));

  void _movePeriod(int offset) {
    setState(() {
      if (_view == _CalendarView.week) {
        _selectedDate = _selectedDate.add(Duration(days: offset * 7));
      } else {
        _selectedDate = DateTime(
          _selectedDate.year,
          _selectedDate.month + offset,
          1,
        );
      }
    });
  }

  void _goToToday() {
    setState(() => _selectedDate = DateUtils.dateOnly(DateTime.now()));
  }

  List<_ScheduledClass> _classesOn(DateTime date) => [
        for (final item in widget.classes)
          if (!item.archived)
            ..._scheduleFor(item)
                .where((schedule) => schedule.weekdays.contains(date.weekday))
                .map((schedule) => schedule.toScheduledClass(item)),
      ]..sort((a, b) => a.startMinute.compareTo(b.startMinute));

  List<_ClassSchedule> _scheduleFor(ClassRecord item) {
    return [
      for (final entry in item.schedule.asMap().entries)
        _ClassSchedule(
          weekdays: {entry.value.weekday},
          startMinute: entry.value.startMinute,
          endMinute: entry.value.endMinute,
          meetingIndex: entry.key,
        ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Column(
        children: [
          _buildHeader(context),
          Expanded(
            child: Container(
              key: const ValueKey('calendar-body-container'),
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surface,
                borderRadius: const BorderRadius.vertical(
                  top: Radius.circular(14),
                ),
              ),
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 180),
                child: _view == _CalendarView.week
                    ? _buildWeekCalendar(context)
                    : _buildMonthCalendar(context),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHeader(BuildContext context) {
    final title = '${_monthName(_selectedDate.month)} ${_selectedDate.year}';
    return Container(
      key: const ValueKey('calendar-header'),
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(
        16,
        8,
        16,
        _view == _CalendarView.month ? 3 : 10,
      ),
      color: Theme.of(context).colorScheme.primary,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  title,
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                      ),
                ),
              ),
              _periodButton(
                icon: Icons.chevron_left_rounded,
                tooltip: 'Previous ${_view.name}',
                onPressed: () => _movePeriod(-1),
              ),
              const SizedBox(width: 8),
              _periodButton(
                icon: Icons.chevron_right_rounded,
                tooltip: 'Next ${_view.name}',
                onPressed: () => _movePeriod(1),
              ),
            ],
          ),
          Row(
            children: [
              _viewTab(_CalendarView.week, 'Week'),
              const SizedBox(width: 20),
              _viewTab(_CalendarView.month, 'Month'),
              const Spacer(),
              FilledButton(
                key: const ValueKey('calendar-today'),
                onPressed: _goToToday,
                style: FilledButton.styleFrom(
                  foregroundColor: Theme.of(context).colorScheme.primary,
                  backgroundColor: Colors.white,
                  minimumSize: const Size(76, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  shape: const StadiumBorder(),
                  textStyle: const TextStyle(fontWeight: FontWeight.w700),
                ),
                child: const Text('Today'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _periodButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback onPressed,
  }) =>
      IconButton(
        onPressed: onPressed,
        tooltip: tooltip,
        icon: Icon(icon),
        color: Colors.white,
        style: IconButton.styleFrom(
          backgroundColor: Colors.white24,
          foregroundColor: Colors.white,
          fixedSize: const Size(38, 38),
          padding: EdgeInsets.zero,
          shape: const CircleBorder(),
        ),
      );

  Widget _viewTab(_CalendarView view, String label) {
    final selected = _view == view;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        key: ValueKey('calendar-view-${view.name}'),
        borderRadius: BorderRadius.circular(4),
        onTap: () => setState(() => _view = view),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: TextStyle(
                  color: selected ? Colors.white : Colors.white70,
                  fontSize: 14,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
              const SizedBox(height: 4),
              AnimatedContainer(
                duration: const Duration(milliseconds: 160),
                height: 2,
                width: selected ? 28 : 0,
                color: Colors.white,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildWeekCalendar(BuildContext context) {
    final weekDates = List.generate(
      7,
      (index) => _weekStart.add(Duration(days: index)),
    );
    final days = weekDates
        .map((date) => _layoutDay(date, _classesOn(date)))
        .toList();
    final gridHeight = (_lastHour - _firstHour) * _hourHeight;
    final weekWidth = _timeColumnWidth +
        days.fold<double>(0, (width, day) => width + day.width);

    return SingleChildScrollView(
      key: const ValueKey('calendar-week-vertical-scroll'),
      child: SingleChildScrollView(
        key: const ValueKey('calendar-week-horizontal-scroll'),
        scrollDirection: Axis.horizontal,
        child: SizedBox(
          width: weekWidth,
          child: Column(
            children: [
              _buildWeekdayHeaders(context, days),
              SizedBox(
                height: gridHeight,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SizedBox(
                      width: _timeColumnWidth,
                      child: _buildTimeLabels(context),
                    ),
                    for (final day in days)
                      SizedBox(
                        key: ValueKey(
                          'calendar-week-date-${day.date.year}-${day.date.month}-${day.date.day}',
                        ),
                        width: day.width,
                        child: _buildDaySchedule(context, day, gridHeight),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildWeekdayHeaders(
    BuildContext context,
    List<_DaySchedule> days,
  ) {
    return SizedBox(
      height: 58,
      child: Row(
        children: [
          const SizedBox(width: _timeColumnWidth),
          for (final day in days)
            SizedBox(
              width: day.width,
              child: Center(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      _weekdayAbbreviation(day.date.weekday),
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    Text(
                      '${day.date.day}',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            color: DateUtils.isSameDay(day.date, DateTime.now())
                                ? Theme.of(context).colorScheme.primary
                                : Theme.of(context).colorScheme.onSurface,
                          ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildTimeLabels(BuildContext context) {
    return Column(
      children: [
        for (var hour = _firstHour; hour < _lastHour; hour++)
          SizedBox(
            height: _hourHeight,
            child: Align(
              alignment: Alignment.topCenter,
              child: Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  _formatMinute(hour * 60),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        fontSize: 10,
                      ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildDaySchedule(
    BuildContext context,
    _DaySchedule day,
    double gridHeight,
  ) {
    final gridColor = Theme.of(context).colorScheme.outlineVariant.withValues(
          alpha: Theme.of(context).brightness == Brightness.dark ? .42 : .5,
        );
    return SizedBox(
      height: gridHeight,
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(
            left: BorderSide(color: gridColor, width: .6),
          ),
        ),
        child: Stack(
          clipBehavior: Clip.hardEdge,
          children: [
            for (var hour = _firstHour; hour <= _lastHour; hour++)
              Positioned(
                top: (hour - _firstHour) * _hourHeight,
                left: 0,
                right: 0,
                child: Divider(
                  height: .6,
                  thickness: .6,
                  color: gridColor,
                ),
              ),
            for (final item in day.classes)
              _buildClassBlock(context, item, day.date),
          ],
        ),
      ),
    );
  }

  _DaySchedule _layoutDay(DateTime date, List<_ScheduledClass> classes) {
    final sortedClasses = List<_ScheduledClass>.of(classes)
      ..sort((a, b) {
        final startOrder = a.startMinute.compareTo(b.startMinute);
        if (startOrder != 0) return startOrder;
        final endOrder = a.endMinute.compareTo(b.endMinute);
        if (endOrder != 0) return endOrder;
        final classOrder = a.classId.compareTo(b.classId);
        return classOrder != 0
            ? classOrder
            : a.meetingIndex.compareTo(b.meetingIndex);
      });
    final laneEndMinutes = <int>[];
    final laneByClass = <_ScheduledClass, int>{};

    for (final item in sortedClasses) {
      final availableLane = laneEndMinutes.indexWhere(
        (endMinute) => endMinute <= item.startMinute,
      );
      final lane = availableLane == -1
          ? laneEndMinutes.length
          : availableLane;
      if (availableLane == -1) {
        laneEndMinutes.add(item.endMinute);
      } else {
        laneEndMinutes[lane] = item.endMinute;
      }
      laneByClass[item] = lane;
    }

    final laneCount = laneEndMinutes.isEmpty ? 1 : laneEndMinutes.length;
    return _DaySchedule(
      date: date,
      laneCount: laneCount,
      classes: [
        for (final item in classes) item.withLane(laneByClass[item]!),
      ],
    );
  }

  Widget _buildClassBlock(
    BuildContext context,
    _ScheduledClass item,
    DateTime date,
  ) {
    final start = item.startMinute.clamp(_firstHour * 60, _lastHour * 60);
    final end = item.endMinute.clamp(_firstHour * 60, _lastHour * 60);
    if (end <= start) return const SizedBox.shrink();
    final top = (start - _firstHour * 60) / 60 * _hourHeight;
    final height = (end - start) / 60 * _hourHeight;
    final theme = Theme.of(context);
    final surface = theme.colorScheme.surface;
    final classColor = item.color;
    final cardColor = classColor == null
        ? theme.colorScheme.surfaceContainerHighest.withValues(alpha: .45)
        : ClassColorAccessibility.tintOnSurface(
            classColor: classColor,
            surface: surface,
            foreground: theme.colorScheme.onSurface,
            brightness: theme.brightness,
          );
    final borderColor = classColor == null
        ? theme.colorScheme.outlineVariant
        : ClassColorAccessibility.accentBetweenSurfaces(
            classColor,
            cardColor,
            surface,
          );
    final eventDescription = [
      item.className,
      if (item.section.isNotEmpty) 'Section ${item.section}',
      if (item.subject.isNotEmpty) item.subject,
      item.classroom,
      '${_formatMinute(item.startMinute)} to ${_formatMinute(item.endMinute)}',
    ].join('. ');

    return Positioned(
      key: ValueKey(
        'calendar-class-${date.year}-${date.month}-${date.day}-${item.classId}-${item.meetingIndex}',
      ),
      top: top,
      left: item.laneIndex * _dayWidth + 4,
      width: _dayWidth - 8,
      height: height,
      child: Semantics(
        container: true,
        excludeSemantics: true,
        label: eventDescription,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          decoration: BoxDecoration(
            color: cardColor,
            borderRadius: BorderRadius.circular(9),
            border: Border(left: BorderSide(color: borderColor, width: 3)),
          ),
          child: LayoutBuilder(
            builder: (context, constraints) {
              final showSectionAndSubject = constraints.maxHeight >= 56;
              final showRoom = constraints.maxHeight >= 58;
              final textStyle = theme.textTheme.bodySmall!.copyWith(
                color: theme.colorScheme.onSurface,
                fontSize: 11,
                height: 1.1,
              );
              final sectionAndSubject = [
                if (item.section.isNotEmpty) 'Section ${item.section}',
                if (item.subject.isNotEmpty) item.subject,
              ].join(' · ');
              return DefaultTextStyle(
                style: textStyle,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      item.className,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textStyle.copyWith(fontWeight: FontWeight.w700),
                    ),
                    if (showSectionAndSubject &&
                        sectionAndSubject.isNotEmpty &&
                        item.section.isNotEmpty)
                      Text(
                        'Section ${item.section}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    if (showSectionAndSubject &&
                        sectionAndSubject.isNotEmpty &&
                        item.subject.isNotEmpty)
                      Text(
                        item.subject,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    if (showRoom)
                      Text(
                        item.classroom,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    Text(
                      '${_formatMinute(item.startMinute)} - ${_formatMinute(item.endMinute)}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textStyle.copyWith(fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _buildMonthCalendar(BuildContext context) {
    final firstOfMonth = DateTime(_selectedDate.year, _selectedDate.month);
    final daysInMonth =
        DateTime(_selectedDate.year, _selectedDate.month + 1, 0).day;
    final leadingDays = firstOfMonth.weekday - 1;
    final cellCount = ((leadingDays + daysInMonth + 6) ~/ 7) * 7;

    return SingleChildScrollView(
      key: const ValueKey('calendar-month-view'),
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: const [
              'Mon',
              'Tue',
              'Wed',
              'Thu',
              'Fri',
              'Sat',
              'Sun',
            ]
                .map(
                  (day) => Expanded(
                    child: Center(
                      child: Text(
                        day,
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 2),
          for (var row = 0; row < cellCount ~/ 7; row++)
            Row(
              children: [
                for (var column = 0; column < 7; column++)
                  Expanded(
                    child: _buildMonthDate(
                      context,
                      row * 7 + column - leadingDays + 1,
                      daysInMonth,
                    ),
                  ),
              ],
            ),
          const SizedBox(height: 12),
          Text(
            '${_weekdayName(_selectedDate.weekday)}, ${_monthName(_selectedDate.month)} ${_selectedDate.day}',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 10),
          ..._buildSelectedDayClasses(context),
        ],
      ),
    );
  }

  Widget _buildMonthDate(BuildContext context, int day, int daysInMonth) {
    if (day < 1 || day > daysInMonth) return const SizedBox(height: 44);

    final date = DateTime(_selectedDate.year, _selectedDate.month, day);
    final selected = DateUtils.isSameDay(date, _selectedDate);
    final isToday = DateUtils.isSameDay(date, DateTime.now());
    final classes = _classesOn(date);
    return SizedBox(
      height: 44,
      child: InkWell(
        key: ValueKey('calendar-date-$day'),
        borderRadius: BorderRadius.circular(12),
        onTap: () => setState(() => _selectedDate = date),
        child: Stack(
          alignment: Alignment.center,
          children: [
            Container(
              key: ValueKey(
                'calendar-date-indicator-${date.year}-${date.month}-$day',
              ),
              width: 32,
              height: 32,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected
                    ? Theme.of(context).colorScheme.primary
                    : isToday
                        ? Theme.of(context).colorScheme.primaryContainer
                        : Colors.transparent,
                shape: BoxShape.circle,
                border: isToday
                    ? Border.all(
                        color: selected
                            ? Theme.of(context).colorScheme.surface
                            : Theme.of(context).colorScheme.primary,
                        width: 1.5,
                      )
                    : null,
              ),
              child: classes.isEmpty
                  ? Text(
                      '$day',
                      style: TextStyle(
                        color: selected
                            ? Theme.of(context).colorScheme.onPrimary
                            : isToday
                                ? Theme.of(context)
                                    .colorScheme
                                    .onPrimaryContainer
                                : Theme.of(context).colorScheme.onSurface,
                        fontSize: 13,
                        fontWeight: selected || isToday
                            ? FontWeight.w700
                            : FontWeight.w500,
                      ),
                    )
                  : Column(
                      mainAxisSize: MainAxisSize.min,
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          '$day',
                          style: TextStyle(
                            color: selected
                                ? Theme.of(context).colorScheme.onPrimary
                                : isToday
                                    ? Theme.of(context)
                                        .colorScheme
                                        .onPrimaryContainer
                                    : Theme.of(context).colorScheme.onSurface,
                            fontSize: 13,
                            fontWeight: selected || isToday
                                ? FontWeight.w700
                                : FontWeight.w500,
                          ),
                        ),
                        const SizedBox(height: 1),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            for (final item in classes.take(3))
                              Semantics(
                                label: item.section.isEmpty
                                    ? item.className
                                    : '${item.className}, section ${item.section}',
                                child: Container(
                                  key: ValueKey(
                                    'calendar-date-class-${date.year}-${date.month}-$day-${item.classId}-${item.meetingIndex}',
                                  ),
                                  width: 4,
                                  height: 4,
                                  margin: const EdgeInsets.symmetric(
                                    horizontal: 1,
                                  ),
                                  decoration: BoxDecoration(
                                    color: item.color ??
                                        Theme.of(context)
                                            .colorScheme
                                            .onSurfaceVariant,
                                    shape: BoxShape.circle,
                                    border: selected || isToday
                                        ? Border.all(
                                            color: selected
                                                ? Theme.of(context)
                                                    .colorScheme
                                                    .onPrimary
                                                : Theme.of(context)
                                                    .colorScheme
                                                    .onPrimaryContainer,
                                            width: .5,
                                          )
                                        : null,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _buildSelectedDayClasses(BuildContext context) {
    final classes = _classesOn(_selectedDate);
    if (classes.isEmpty) {
      return [
        EmptyState(
          icon: Icons.event_busy_outlined,
          title: 'No classes scheduled',
          message:
              'There are no classes on ${_monthName(_selectedDate.month)} ${_selectedDate.day}.',
        ),
      ];
    }
    return classes.map((item) => _buildClassDetails(context, item)).toList();
  }

  Widget _buildClassDetails(BuildContext context, _ScheduledClass item) {
    final theme = Theme.of(context);
    final classColor = item.color;
    final cardBackground = classColor == null
        ? null
        : ClassColorAccessibility.tintOnSurface(
            classColor: classColor,
            surface: theme.colorScheme.surface,
            foreground: theme.colorScheme.onSurface,
            brightness: theme.brightness,
          );
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Card(
        color: cardBackground,
        clipBehavior: Clip.antiAlias,
        child: Container(
          decoration: BoxDecoration(
            border: Border(
              left: BorderSide(
                color: classColor == null
                    ? theme.colorScheme.outlineVariant
                    : ClassColorAccessibility.accentBetweenSurfaces(
                        classColor,
                        cardBackground ?? theme.colorScheme.surface,
                        theme.colorScheme.surface,
                      ),
                width: 3,
              ),
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  Icons.schedule_rounded,
                  size: 16,
                  color: theme.colorScheme.onSurface,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        item.className,
                        style: theme.textTheme.bodyMedium,
                      ),
                      const SizedBox(height: 2),
                      if (item.section.isNotEmpty)
                        Text(
                          'Section ${item.section}',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      if (item.subject.isNotEmpty)
                        Text(
                          item.subject,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurface,
                          ),
                        ),
                      Text(
                        '${item.classroom} · ${_formatMinute(item.startMinute)} - ${_formatMinute(item.endMinute)}',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
                      Text(
                        item.instructor,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurface,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _formatMinute(int minuteOfDay) {
    final hour24 = minuteOfDay ~/ 60;
    final minute = (minuteOfDay % 60).toString().padLeft(2, '0');
    final hour12 = hour24 % 12 == 0 ? 12 : hour24 % 12;
    return '$hour12:$minute ${hour24 < 12 ? 'AM' : 'PM'}';
  }

  String _weekdayAbbreviation(int weekday) => const [
        'Mon',
        'Tue',
        'Wed',
        'Thu',
        'Fri',
        'Sat',
        'Sun',
      ][weekday - 1];

  String _monthName(int month) => const [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December',
      ][month - 1];

  String _weekdayName(int weekday) => const [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ][weekday - 1];
}

class _ClassSchedule {
  const _ClassSchedule({
    required this.weekdays,
    required this.startMinute,
    required this.endMinute,
    required this.meetingIndex,
  });

  final Set<int> weekdays;
  final int startMinute;
  final int endMinute;
  final int meetingIndex;

  _ScheduledClass toScheduledClass(ClassRecord item) => _ScheduledClass(
        classId: item.id,
        className: item.name,
        section: item.section,
        subject: item.subject,
        instructor: item.instructor,
        classroom: item.room ?? 'TBA',
        startMinute: startMinute,
        endMinute: endMinute,
        color: item.color,
        meetingIndex: meetingIndex,
        laneIndex: 0,
      );
}

class _DaySchedule {
  const _DaySchedule({
    required this.date,
    required this.classes,
    required this.laneCount,
  });

  final DateTime date;
  final List<_ScheduledClass> classes;
  final int laneCount;

  double get width => _CalendarScreenState._dayWidth * laneCount;
}

class _ScheduledClass {
  const _ScheduledClass({
    required this.classId,
    required this.className,
    required this.section,
    required this.subject,
    required this.instructor,
    required this.classroom,
    required this.startMinute,
    required this.endMinute,
    required this.color,
    required this.meetingIndex,
    required this.laneIndex,
  });

  final String classId;
  final String className;
  final String section;
  final String subject;
  final String instructor;
  final String classroom;
  final int startMinute;
  final int endMinute;
  final Color? color;
  final int meetingIndex;
  final int laneIndex;

  _ScheduledClass withLane(int value) => _ScheduledClass(
        classId: classId,
        className: className,
        section: section,
        subject: subject,
        instructor: instructor,
        classroom: classroom,
        startMinute: startMinute,
        endMinute: endMinute,
        color: color,
        meetingIndex: meetingIndex,
        laneIndex: value,
      );
}
