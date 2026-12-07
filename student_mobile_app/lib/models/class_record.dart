import 'package:flutter/material.dart';

class ClassRecord {
  const ClassRecord({
    required this.id,
    required this.name,
    required this.section,
    required this.subject,
    required this.instructor,
    required this.schedule,
    this.legacyScheduleLabel,
    required this.code,
    this.room,
    this.color,
    this.classmates = const [],
    this.archived = false,
  });

  final String id;
  final String name;
  final String section;
  final String subject;
  final String instructor;
  final List<ClassMeeting> schedule;
  final String? legacyScheduleLabel;
  final String code;
  final String? room;
  final Color? color;
  final List<String> classmates;
  final bool archived;

  factory ClassRecord.fromJson(Map<String, dynamic> json) {
    final id = json['classId'] ?? json['id'];
    if (id is! String || id.isEmpty) {
      throw const FormatException('Class data is missing its ID.');
    }

    return ClassRecord(
      id: id,
      name: _requiredClassString(json, 'name'),
      section: _requiredClassString(json, 'section'),
      subject: json['subject'] is String ? json['subject'] as String : '',
      instructor:
          json['instructor'] is String ? json['instructor'] as String : '',
      schedule: _parseClassSchedule(json['schedule']),
      legacyScheduleLabel:
          json['schedule'] is String ? json['schedule'] as String : null,
      code: _requiredClassString(json, 'code'),
      room: json['room'] is String ? json['room'] as String : null,
      color: _parseClassColor(json['color']),
      archived: json['archived'] == true,
    );
  }

  String get scheduleLabel =>
      legacyScheduleLabel ?? _formatClassSchedule(schedule);

  ClassRecord copyWith({bool? archived}) => ClassRecord(
        id: id,
        name: name,
        section: section,
        subject: subject,
        instructor: instructor,
        schedule: schedule,
        legacyScheduleLabel: legacyScheduleLabel,
        code: code,
        room: room,
        color: color,
        classmates: classmates,
        archived: archived ?? this.archived,
      );
}

class ClassMeeting {
  const ClassMeeting({
    required this.day,
    required this.start,
    required this.end,
  });

  final String day;
  final String start;
  final String end;

  int get weekday => _weekdayNumber(day)!;
  int get startMinute => _timeToMinutes(start)!;
  int get endMinute => _timeToMinutes(end)!;

  factory ClassMeeting.fromJson(Map<dynamic, dynamic> json) {
    final day = json['day'];
    final start = json['start'];
    final end = json['end'];
    if (day is! String || start is! String || end is! String) {
      throw const FormatException('Class data has an invalid schedule.');
    }

    final normalizedDay = _fullWeekday(day);
    final startMinute = _timeToMinutes(start);
    final endMinute = _timeToMinutes(end);
    if (normalizedDay == null ||
        startMinute == null ||
        endMinute == null ||
        endMinute <= startMinute) {
      throw const FormatException('Class data has an invalid schedule.');
    }
    return ClassMeeting(day: normalizedDay, start: start, end: end);
  }
}

Color? _parseClassColor(Object? value) {
  if (value is! String) return null;
  final match = RegExp(
    r'^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\)$',
  ).firstMatch(value);
  if (match == null) return null;

  final red = int.parse(match[1]!);
  final green = int.parse(match[2]!);
  final blue = int.parse(match[3]!);
  final alpha = double.parse(match[4]!);
  if ([red, green, blue].any((channel) => channel > 255)) return null;
  return Color.fromARGB(
    (alpha * 255).round(),
    red,
    green,
    blue,
  );
}

String _requiredClassString(Map<String, dynamic> data, String field) {
  final value = data[field];
  if (value is! String || value.trim().isEmpty) {
    throw FormatException('Class data is missing $field.');
  }
  return value.trim();
}

List<ClassMeeting> _parseClassSchedule(Object? value) {
  if (value is List) {
    return value.map((item) {
      if (item is! Map) {
        throw const FormatException('Class data has an invalid schedule.');
      }
      return ClassMeeting.fromJson(item);
    }).toList();
  }
  if (value is String) return _parseLegacySchedule(value);
  throw const FormatException('Class data has an invalid schedule.');
}

List<ClassMeeting> _parseLegacySchedule(String value) {
  if (value.trim().isEmpty) return const [];
  final meetings = <ClassMeeting>[];
  for (final group in value.split(RegExp(r'\s+/\s+'))) {
    final parts = group.split('·');
    if (parts.length != 2) return const [];
    final days = parts.first
        .split(RegExp(r'[,/&]|\band\b', caseSensitive: false))
        .map((day) => day.trim())
        .where((day) => day.isNotEmpty)
        .map(_fullWeekday)
        .toList();
    if (days.isEmpty || days.any((day) => day == null)) return const [];

    final timeMatches = RegExp(
      r'(\d{1,2}:\d{2}\s*(?:AM|PM))',
      caseSensitive: false,
    ).allMatches(parts.last).toList();
    if (timeMatches.isEmpty || timeMatches.length > 2) return const [];
    final start = _legacyTimeToMinutes(timeMatches.first.group(1)!);
    final end = timeMatches.length == 2
        ? _legacyTimeToMinutes(timeMatches[1].group(1)!)
        : start == null
            ? null
            : start + 60;
    if (start == null || end == null || end <= start || end >= 24 * 60) {
      return const [];
    }

    for (final day in days.cast<String>()) {
      meetings.add(ClassMeeting(
        day: day,
        start: _minutesToTime(start),
        end: _minutesToTime(end),
      ));
    }
  }
  return meetings;
}

String _formatClassSchedule(List<ClassMeeting> schedule) {
  final meetings = List<ClassMeeting>.of(schedule)
    ..sort((a, b) {
      final weekdayOrder = a.weekday.compareTo(b.weekday);
      return weekdayOrder != 0
          ? weekdayOrder
          : a.startMinute.compareTo(b.startMinute);
    });
  final groups = <(String, String), List<String>>{};
  for (final meeting in meetings) {
    final key = (
      _formatClassTime(meeting.start),
      _formatClassTime(meeting.end),
    );
    groups.putIfAbsent(key, () => []).add(_shortWeekday(meeting.day));
  }
  return groups.entries
      .map((entry) =>
          '${entry.value.join(', ')} · ${entry.key.$1} - ${entry.key.$2}')
      .join(' / ');
}

String? _fullWeekday(String value) {
  const weekdays = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];
  final normalized = value.trim().toLowerCase();
  for (final day in weekdays) {
    if (day.toLowerCase() == normalized ||
        (normalized.length >= 3 &&
            day.toLowerCase().startsWith(normalized.substring(0, 3)))) {
      return day;
    }
  }
  return null;
}

int? _weekdayNumber(String value) {
  final day = _fullWeekday(value);
  if (day == null) return null;
  return const {
    'Monday': DateTime.monday,
    'Tuesday': DateTime.tuesday,
    'Wednesday': DateTime.wednesday,
    'Thursday': DateTime.thursday,
    'Friday': DateTime.friday,
    'Saturday': DateTime.saturday,
    'Sunday': DateTime.sunday,
  }[day];
}

String _shortWeekday(String value) => _fullWeekday(value)!.substring(0, 3);

int? _timeToMinutes(String value) {
  final match = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$').firstMatch(value);
  if (match == null) return null;
  return int.parse(match[1]!) * 60 + int.parse(match[2]!);
}

int? _legacyTimeToMinutes(String value) {
  final match = RegExp(
    r'^(\d{1,2}):([0-5]\d)\s*(AM|PM)$',
    caseSensitive: false,
  ).firstMatch(value.trim());
  if (match == null) return null;
  var hour = int.parse(match[1]!);
  if (hour < 1 || hour > 12) return null;
  final minute = int.parse(match[2]!);
  final period = match[3]!.toUpperCase();
  if (period == 'AM' && hour == 12) hour = 0;
  if (period == 'PM' && hour != 12) hour += 12;
  return hour * 60 + minute;
}

String _minutesToTime(int value) {
  final hour = value ~/ 60;
  final minute = value % 60;
  return '${hour.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')}';
}

String _formatClassTime(String value) {
  final minutes = _timeToMinutes(value)!;
  final hour = minutes ~/ 60;
  final minute = (minutes % 60).toString().padLeft(2, '0');
  final period = hour < 12 ? 'AM' : 'PM';
  final hour12 = hour % 12 == 0 ? 12 : hour % 12;
  return '$hour12:$minute $period';
}

class StudentProfile {
  const StudentProfile({
    required this.fullName,
    required this.email,
    required this.studentNumber,
    required this.course,
    required this.section,
    this.yearLevel = '',
    this.profilePictureKey,
  });

  final String fullName;
  final String email;
  final String studentNumber;
  final String course;
  final String section;
  final String yearLevel;
  final String? profilePictureKey;

  StudentProfile copyWith({
    String? fullName,
    String? email,
    String? studentNumber,
    String? course,
    String? section,
    String? yearLevel,
    String? profilePictureKey,
    bool clearProfilePicture = false,
  }) =>
      StudentProfile(
        fullName: fullName ?? this.fullName,
        email: email ?? this.email,
        studentNumber: studentNumber ?? this.studentNumber,
        course: course ?? this.course,
        section: section ?? this.section,
        yearLevel: yearLevel ?? this.yearLevel,
        profilePictureKey: clearProfilePicture
            ? null
            : profilePictureKey ?? this.profilePictureKey,
      );
}

class AttendanceRecord {
  const AttendanceRecord({
    required this.date,
    required this.className,
    required this.status,
    required this.time,
    required this.classId,
  });

  final String date;
  final String className;
  final String status;
  final String time;
  final String classId;
}
