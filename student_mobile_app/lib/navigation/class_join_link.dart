import '../models/class_code.dart';

const _configuredInviteHost = String.fromEnvironment('ATTENDO_INVITE_HOST');

String? classCodeFromLink(
  String link, {
  String allowedHttpsHost = _configuredInviteHost,
}) {
  final uri = Uri.tryParse(link.trim());
  if (uri == null) return null;

  String? code;
  if (uri.scheme == 'attendo' &&
      uri.host == 'join' &&
      uri.pathSegments.length == 1) {
    code = uri.pathSegments.single;
  } else if (uri.scheme == 'https' &&
      uri.host.isNotEmpty &&
      allowedHttpsHost.trim().isNotEmpty &&
      uri.host.toLowerCase() == allowedHttpsHost.trim().toLowerCase() &&
      uri.pathSegments.length == 2 &&
      uri.pathSegments.first == 'join') {
    code = uri.pathSegments.last;
  }

  return code == null ? null : normalizeClassCode(code);
}

bool isStudentEmailVerificationLink(String link) {
  final uri = Uri.tryParse(link.trim());
  return uri != null &&
      uri.scheme == 'attendo' &&
      uri.host == 'verify-email' &&
      uri.path.isEmpty;
}
