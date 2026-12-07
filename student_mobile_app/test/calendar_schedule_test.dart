import 'package:attendo_student/models/class_record.dart';
import 'package:attendo_student/screens/calendar/calendar_screen.dart';
import 'package:attendo_student/theme/app_theme.dart';
import 'package:attendo_student/theme/class_color_accessibility.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('week calendar gives identical schedules separate lanes',
      (tester) async {
    final first = _scheduledClass(
      id: 'same-a',
      subject: 'Applied Mathematics',
      start: '08:00',
      end: '09:30',
    );
    final second = _scheduledClass(
      id: 'same-b',
      subject: 'Computer Networks',
      start: '08:00',
      end: '09:30',
    );
    await _showCalendar(tester, [first, second]);

    _expectWeekEvent(tester, first);
    _expectWeekEvent(tester, second);
    final firstRect = _weekEventRect(tester, first);
    final secondRect = _weekEventRect(tester, second);
    expect(firstRect.left, isNot(secondRect.left));
    expect(
      tester.getSize(_dayFinder(DateTime.now())).width,
      2 * 136,
    );
  });

  testWidgets('week calendar lays out three mutually overlapping classes',
      (tester) async {
    final classes = [
      _scheduledClass(
        id: 'overlap-a',
        subject: 'Organic Chemistry',
        start: '08:00',
        end: '10:00',
      ),
      _scheduledClass(
        id: 'overlap-b',
        subject: 'World History',
        start: '08:00',
        end: '10:00',
      ),
      _scheduledClass(
        id: 'overlap-c',
        subject: 'Literature',
        start: '08:00',
        end: '10:00',
      ),
    ];
    await _showCalendar(tester, classes);

    for (final item in classes) {
      _expectWeekEvent(tester, item);
    }
    final lefts = classes.map((item) => _weekEventRect(tester, item).left);
    expect(lefts.toSet(), hasLength(3));
    expect(
      tester.getSize(_dayFinder(DateTime.now())).width,
      3 * 136,
    );
  });

  testWidgets('week calendar assigns lanes for partial overlaps only',
      (tester) async {
    final first = _scheduledClass(
      id: 'partial-a',
      subject: 'Physics',
      start: '08:00',
      end: '10:00',
    );
    final second = _scheduledClass(
      id: 'partial-b',
      subject: 'Biology',
      start: '09:00',
      end: '11:00',
    );
    final third = _scheduledClass(
      id: 'partial-c',
      subject: 'Statistics',
      start: '10:00',
      end: '12:00',
    );
    await _showCalendar(tester, [first, second, third]);

    for (final item in [first, second, third]) {
      _expectWeekEvent(tester, item);
    }
    final firstRect = _weekEventRect(tester, first);
    final secondRect = _weekEventRect(tester, second);
    final thirdRect = _weekEventRect(tester, third);
    expect(firstRect.left, isNot(secondRect.left));
    expect(secondRect.left, isNot(thirdRect.left));
    expect(firstRect.left, thirdRect.left);
    expect(firstRect.overlaps(secondRect), isFalse);
    expect(secondRect.overlaps(thirdRect), isFalse);
    expect(tester.getSize(_dayFinder(DateTime.now())).width, 2 * 136);
  });

  testWidgets('non-overlapping classes retain the original day layout',
      (tester) async {
    final first = _scheduledClass(
      id: 'separate-a',
      subject: 'Economics',
      start: '08:00',
      end: '09:00',
    );
    final second = _scheduledClass(
      id: 'separate-b',
      subject: 'Geography',
      start: '09:00',
      end: '10:00',
    );
    await _showCalendar(tester, [first, second]);

    _expectWeekEvent(tester, first);
    _expectWeekEvent(tester, second);
    expect(
      _weekEventRect(tester, first).left,
      _weekEventRect(tester, second).left,
    );
    expect(tester.getSize(_dayFinder(DateTime.now())).width, 136);
  });

  testWidgets('month selected-day details still show every subject',
      (tester) async {
    final classes = [
      _scheduledClass(
        id: 'month-a',
        subject: 'Applied Mathematics',
        start: '08:00',
        end: '09:30',
      ),
      _scheduledClass(
        id: 'month-b',
        subject: 'Computer Networks',
        start: '08:00',
        end: '09:30',
      ),
    ];
    await _showCalendar(tester, classes);
    await tester.tap(find.byKey(const ValueKey('calendar-view-month')));
    await tester.pumpAndSettle();

    expect(find.textContaining('Applied Mathematics'), findsOneWidget);
    expect(find.textContaining('Computer Networks'), findsOneWidget);
    expect(find.text('Class month-a'), findsOneWidget);
    expect(find.text('Class month-b'), findsOneWidget);
  });

  testWidgets('calendar places every meeting on its weekday, including repeats',
      (tester) async {
    final item = ClassRecord.fromJson({
      'id': 'weekly-class',
      'name': 'Weekly Class',
      'section': 'A',
      'code': 'ABCD-EFGH',
      'schedule': [
        {'day': 'Monday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Tuesday', 'start': '09:00', 'end': '10:00'},
        {'day': 'Wednesday', 'start': '10:00', 'end': '11:00'},
        {'day': 'Thursday', 'start': '11:00', 'end': '12:00'},
        {'day': 'Friday', 'start': '12:00', 'end': '13:00'},
        {'day': 'Saturday', 'start': '13:00', 'end': '14:00'},
        {'day': 'Sunday', 'start': '14:00', 'end': '15:00'},
        {'day': 'Monday', 'start': '16:00', 'end': '17:00'},
      ],
    });

    await tester.pumpWidget(
      MaterialApp(home: Scaffold(body: CalendarScreen(classes: [item]))),
    );
    await tester.pumpAndSettle();

    final monday = DateTime.now().subtract(
      Duration(days: DateTime.now().weekday - DateTime.monday),
    );
    for (var index = 0; index < item.schedule.length; index++) {
      final date = monday.add(Duration(days: item.schedule[index].weekday - 1));
      expect(
        find.byKey(
          ValueKey(
            'calendar-class-${date.year}-${date.month}-${date.day}-weekly-class-$index',
          ),
        ),
        findsOneWidget,
      );
    }
    expect(find.text('4:00 PM - 5:00 PM'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('shared class color stays readable in light, dark, and system mode',
      (tester) async {
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final item = ClassRecord.fromJson({
      'id': 'contrast-class',
      'name': 'Readable Mathematics',
      'section': '3-A',
      'subject': 'Mathematics',
      'code': 'ABCD-EFGH',
      'color': 'rgba(105, 76, 41, 1)',
      'schedule': [
        {
          'day': _weekdayName(DateTime.now().weekday),
          'start': '08:00',
          'end': '09:00',
        },
      ],
    });
    final modes = [
      (ThemeMode.light, Brightness.light),
      (ThemeMode.dark, Brightness.dark),
      (ThemeMode.system, Brightness.light),
      (ThemeMode.system, Brightness.dark),
    ];

    for (final (mode, platformBrightness) in modes) {
      tester.platformDispatcher.platformBrightnessTestValue =
          platformBrightness;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          themeMode: mode,
          home: Scaffold(body: CalendarScreen(classes: [item])),
        ),
      );
      await tester.pumpAndSettle();

      final event = _weekClassFinder(item);
      expect(find.text('Readable Mathematics'), findsOneWidget);
      expect(find.textContaining('Section 3-A'), findsOneWidget);
      expect(find.text('8:00 AM - 9:00 AM'), findsOneWidget);
      final eventContainer = tester.widget<Container>(
        find.descendant(of: event, matching: find.byType(Container)).first,
      );
      final decoration = eventContainer.decoration! as BoxDecoration;
      final scheme = Theme.of(tester.element(event));
      expect(
        decoration.color,
        ClassColorAccessibility.tintOnSurface(
          classColor: item.color!,
          surface: scheme.colorScheme.surface,
          foreground: scheme.colorScheme.onSurface,
          brightness: scheme.brightness,
        ),
      );
      expect(
        ClassColorAccessibility.contrastRatio(
          scheme.colorScheme.onSurface,
          decoration.color!,
        ),
        greaterThanOrEqualTo(4.5),
      );
      final border = decoration.border! as Border;
      expect(
        ClassColorAccessibility.contrastRatio(
          border.left.color,
          decoration.color!,
        ),
        greaterThanOrEqualTo(3),
      );
      expect(
        ClassColorAccessibility.contrastRatio(
          border.left.color,
          scheme.colorScheme.surface,
        ),
        greaterThanOrEqualTo(3),
      );
      expect(tester.takeException(), isNull);
    }
  });
}

Future<void> _showCalendar(
  WidgetTester tester,
  List<ClassRecord> classes,
) async {
  await tester.pumpWidget(
    MaterialApp(home: Scaffold(body: CalendarScreen(classes: classes))),
  );
  await tester.pumpAndSettle();
}

ClassRecord _scheduledClass({
  required String id,
  required String subject,
  required String start,
  required String end,
}) {
  final weekday = const [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ][DateTime.now().weekday - 1];
  return ClassRecord.fromJson({
    'id': id,
    'name': 'Class $id',
    'section': 'A',
    'subject': subject,
    'instructor': 'Instructor $id',
    'code': 'CODE-$id',
    'schedule': [
      {'day': weekday, 'start': start, 'end': end},
    ],
  });
}

String _weekdayName(int weekday) => const [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ][weekday - 1];

Finder _dayFinder(DateTime date) => find.byKey(ValueKey(
      'calendar-week-date-${date.year}-${date.month}-${date.day}',
    ));

Finder _weekClassFinder(ClassRecord item) {
  final date = DateTime.now();
  return find.byKey(ValueKey(
    'calendar-class-${date.year}-${date.month}-${date.day}-${item.id}-0',
  ));
}

void _expectWeekEvent(WidgetTester tester, ClassRecord item) {
  expect(_weekClassFinder(item), findsOneWidget);
  expect(find.text(item.name), findsOneWidget);
  expect(find.textContaining(item.subject), findsOneWidget);
}

Rect _weekEventRect(WidgetTester tester, ClassRecord item) {
  final block = _weekClassFinder(item);
  return tester.getRect(
    find.descendant(of: block, matching: find.byType(Container)).first,
  );
}
