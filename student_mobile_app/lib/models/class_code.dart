String? normalizeClassCode(String value) {
  final normalized = value.trim().toUpperCase();
  if (!RegExp(r'^[A-Z0-9-]{4,24}$').hasMatch(normalized)) return null;
  return normalized;
}
