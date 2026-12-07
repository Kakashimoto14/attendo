import 'package:attendo_student/models/class_record.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('older student profiles default to an unset year level', () {
    const profile = StudentProfile(
      fullName: 'Rivera, Jordan',
      email: 'jordan@example.test',
      studentNumber: '24-67482',
      course: 'BSIT',
      section: '3-A',
    );

    expect(profile.yearLevel, '');
  });

  test('list schedules retain multiple meetings on all seven weekdays', () {
    final item = ClassRecord.fromJson({
      'id': 'class-1',
      'name': 'Weekly Class',
      'section': 'A',
      'code': 'ABCD-EFGH',
      'schedule': [
        {'day': 'Monday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Monday', 'start': '10:00', 'end': '11:00'},
        {'day': 'Tuesday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Wednesday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Thursday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Friday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Saturday', 'start': '08:00', 'end': '09:00'},
        {'day': 'Sunday', 'start': '08:00', 'end': '09:00'},
      ],
    });

    expect(item.schedule, hasLength(8));
    expect(item.schedule.map((meeting) => meeting.weekday), [
      DateTime.monday,
      DateTime.monday,
      DateTime.tuesday,
      DateTime.wednesday,
      DateTime.thursday,
      DateTime.friday,
      DateTime.saturday,
      DateTime.sunday,
    ]);
    expect(item.schedule.first.startMinute, 8 * 60);
    expect(item.schedule[1].startMinute, 10 * 60);
  });

  test('legacy string schedules are converted safely and keep their label', () {
    final item = ClassRecord.fromJson({
      'id': 'legacy-class',
      'name': 'Legacy Class',
      'section': 'A',
      'code': 'ABCD-EFGH',
      'schedule': 'Mon, Wed · 8:00 AM - 9:30 AM / Sunday · 2:00 PM',
    });

    expect(item.schedule, hasLength(3));
    expect(item.schedule.map((meeting) => meeting.day), [
      'Monday',
      'Wednesday',
      'Sunday',
    ]);
    expect(item.schedule.last.start, '14:00');
    expect(item.schedule.last.end, '15:00');
    expect(
      item.scheduleLabel,
      'Mon, Wed · 8:00 AM - 9:30 AM / Sunday · 2:00 PM',
    );
  });

  test('unrecognized legacy schedule remains displayable without calendar data',
      () {
    final item = ClassRecord.fromJson({
      'id': 'legacy-class',
      'name': 'Legacy Class',
      'section': 'A',
      'code': 'ABCD-EFGH',
      'schedule': 'Schedule details unavailable',
    });

    expect(item.schedule, isEmpty);
    expect(item.scheduleLabel, 'Schedule details unavailable');
  });
}
