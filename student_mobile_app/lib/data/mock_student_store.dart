import 'package:flutter/foundation.dart';

import '../models/class_record.dart';
import 'sample_data.dart';

enum EnrollmentStatus {
  joined,
  duplicate,
  invalidCode,
}

class EnrollmentResult {
  const EnrollmentResult(this.status, {this.classRecord});

  final EnrollmentStatus status;
  final ClassRecord? classRecord;
}

class SavedAttendance {
  const SavedAttendance(this.record, {required this.created});

  final AttendanceRecord record;
  final bool created;
}

class MockStudentStore extends ChangeNotifier {
  MockStudentStore()
      : _profile = const StudentProfile(
          fullName: 'Jordan Rivera',
          email: 'jordan.rivera@cm.edu.ph',
          studentNumber: '2026-00123',
          course: 'BS Information Technology',
          section: 'BSIT 3-A',
          profilePictureKey: 'google-sample-profile',
        ),
        _classes = sampleClasses.where((item) => !item.archived).toList(),
        _attendance = List<AttendanceRecord>.of(sampleAttendance);

  StudentProfile _profile;
  List<ClassRecord> _classes;
  final List<AttendanceRecord> _attendance;

  StudentProfile get profile => _profile;
  List<ClassRecord> get classes => List.unmodifiable(_classes);
  List<AttendanceRecord> get attendance => List.unmodifiable(_attendance);

  ClassRecord? classById(String id) {
    for (final item in _classes) {
      if (item.id == id) return item;
    }
    return null;
  }

  ClassRecord? _classInCatalog(String id) {
    for (final item in sampleJoinableClasses) {
      if (item.id == id) return item;
    }
    return null;
  }

  ClassRecord? classByCode(String code) {
    final normalized = code.trim().toUpperCase();
    for (final item in sampleJoinableClasses) {
      if (item.code == normalized) {
        return classById(item.id) ?? _classInCatalog(item.id);
      }
    }
    return null;
  }

  EnrollmentResult previewCode(String code) {
    final item = classByCode(code);
    if (item == null)
      return const EnrollmentResult(EnrollmentStatus.invalidCode);
    if (isEnrolled(item.id)) {
      return EnrollmentResult(EnrollmentStatus.duplicate, classRecord: item);
    }
    return EnrollmentResult(EnrollmentStatus.joined, classRecord: item);
  }

  EnrollmentResult joinByCode(String code) {
    final preview = previewCode(code);
    if (preview.status != EnrollmentStatus.joined ||
        preview.classRecord == null) {
      return preview;
    }
    return enroll(preview.classRecord!);
  }

  EnrollmentResult enroll(ClassRecord item) {
    if (isEnrolled(item.id)) {
      return EnrollmentResult(EnrollmentStatus.duplicate, classRecord: item);
    }
    final existing = classById(item.id);
    final joined = (existing ?? item).copyWith(archived: false);
    _classes = [
      ..._classes.where((record) => record.id != joined.id),
      joined,
    ];
    notifyListeners();
    return EnrollmentResult(EnrollmentStatus.joined, classRecord: joined);
  }

  bool isEnrolled(String classId) =>
      _classes.any((item) => item.id == classId && !item.archived);

  void removeClass(String classId) {
    _classes = _classes.where((item) => item.id != classId).toList();
    notifyListeners();
  }

  SavedAttendance? recordAttendance(String classId, {DateTime? at}) {
    final item = classById(classId);
    if (item == null || item.archived) return null;
    final timestamp = at ?? DateTime.now();
    final date = StudentDateFormat.format(timestamp);
    for (final record in _attendance) {
      if (record.classId == classId &&
          record.status == 'Present' &&
          record.date == date) {
        return SavedAttendance(record, created: false);
      }
    }
    final record = AttendanceRecord(
      date: date,
      time: StudentDateFormat.time(timestamp),
      className: item.name,
      status: 'Present',
      classId: classId,
    );
    _attendance.insert(0, record);
    notifyListeners();
    return SavedAttendance(record, created: true);
  }

  void updateProfile(StudentProfile profile) {
    _profile = profile;
    notifyListeners();
  }

  void replaceClasses(
    List<ClassRecord> classes, {
    bool clearAttendance = false,
  }) {
    _classes = List<ClassRecord>.of(classes);
    if (clearAttendance) _attendance.clear();
    notifyListeners();
  }

  void replaceEnrolledClasses(List<ClassRecord> classes) {
    _classes = List<ClassRecord>.of(classes);
    notifyListeners();
  }

  void resetAccount() {
    _profile = const StudentProfile(
      fullName: 'Jordan Rivera',
      email: 'jordan.rivera@cm.edu.ph',
      studentNumber: '2026-00123',
      course: 'BS Information Technology',
      section: 'BSIT 3-A',
      profilePictureKey: 'google-sample-profile',
    );
    _classes = sampleClasses.where((item) => !item.archived).toList();
    _attendance
      ..clear()
      ..addAll(sampleAttendance);
    notifyListeners();
  }

  void clearDeletedAccount() {
    _profile = const StudentProfile(
      fullName: '',
      email: '',
      studentNumber: '',
      course: '',
      section: '',
    );
    _classes = [];
    _attendance.clear();
    notifyListeners();
  }
}

class StudentDateFormat {
  static String format(DateTime date) {
    const weekdays = [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ];
    const months = [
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
    ];
    return '${weekdays[date.weekday - 1]}, ${months[date.month - 1]} ${date.day}';
  }

  static String time(DateTime date) {
    final hour = date.hour % 12 == 0 ? 12 : date.hour % 12;
    final minute = date.minute.toString().padLeft(2, '0');
    final period = date.hour < 12 ? 'AM' : 'PM';
    return '$hour:$minute $period';
  }
}
