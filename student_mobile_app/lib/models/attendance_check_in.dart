class AttendanceCheckInResponse {
  const AttendanceCheckInResponse({
    required this.id,
    required this.classId,
    required this.sessionId,
    required this.studentId,
    required this.status,
    required this.recordedAt,
  });

  final String id;
  final String classId;
  final String sessionId;
  final String studentId;
  final String status;
  final DateTime recordedAt;

  factory AttendanceCheckInResponse.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    final classId = json['classId'];
    final sessionId = json['sessionId'];
    final studentId = json['studentId'];
    final status = json['status'];
    final recordedAt = json['recordedAt'];

    if (id is! String ||
        id.isEmpty ||
        classId is! String ||
        classId.isEmpty ||
        sessionId is! String ||
        sessionId.isEmpty ||
        studentId is! String ||
        studentId.isEmpty ||
        status is! String ||
        !{'Present', 'Absent'}.contains(status) ||
        recordedAt is! String) {
      throw const FormatException(
        'The attendance service returned an invalid check-in record.',
      );
    }

    final parsedRecordedAt = DateTime.tryParse(recordedAt);
    if (parsedRecordedAt == null) {
      throw const FormatException(
        'The attendance service returned an invalid check-in time.',
      );
    }

    return AttendanceCheckInResponse(
      id: id,
      classId: classId,
      sessionId: sessionId,
      studentId: studentId,
      status: status,
      recordedAt: parsedRecordedAt,
    );
  }
}
