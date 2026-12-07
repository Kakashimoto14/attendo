import 'dart:async';

import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../models/attendance_check_in.dart';
import '../../services/student_class_api.dart';

typedef AttendanceQrScannerBuilder = Widget Function(
  ValueChanged<String> onTokenDetected,
);

class QrScannerScreen extends StatefulWidget {
  const QrScannerScreen({
    super.key,
    required this.className,
    required this.classId,
    required this.onCheckIn,
    this.scannerBuilder,
    this.scannerController,
  });

  final String className;
  final String classId;
  final Future<AttendanceCheckInResponse> Function(
    String classId,
    String token,
  ) onCheckIn;
  final AttendanceQrScannerBuilder? scannerBuilder;
  final MobileScannerController? scannerController;

  @override
  State<QrScannerScreen> createState() => _QrScannerScreenState();
}

class _QrScannerScreenState extends State<QrScannerScreen>
    with WidgetsBindingObserver {
  static final _tokenPattern = RegExp(r'^[A-Za-z0-9_-]{43}$');

  late final MobileScannerController? _controller;
  AttendanceCheckInResponse? _attendanceRecord;
  String? _errorMessage;
  bool _isSubmitting = false;
  bool _hasProcessedScan = false;
  bool _shouldRunCamera = true;
  bool _isAppForeground = true;
  bool _isCameraStarting = false;
  Future<void> _cameraOperation = Future<void>.value();

  @override
  void initState() {
    super.initState();
    _controller =
        widget.scannerBuilder == null || widget.scannerController != null
            ? widget.scannerController ??
                MobileScannerController(
                  autoStart: false,
                  detectionSpeed: DetectionSpeed.noDuplicates,
                  formats: const [BarcodeFormat.qrCode],
                )
            : null;
    if (_controller != null) {
      WidgetsBinding.instance.addObserver(this);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        unawaited(_startCamera(requestPermission: true));
      });
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _shouldRunCamera = false;
    _isAppForeground = false;
    final controller = _controller;
    if (controller != null) {
      unawaited(_queueCameraOperation(() async {
        try {
          if (controller.value.isRunning || controller.value.isStarting) {
            await controller.stop();
          }
        } finally {
          await controller.dispose();
        }
      }));
    }
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Android can mark the app inactive while its camera permission dialog is
    // visible. Stopping the scanner here queues a stop behind the pending
    // permission request and can immediately close the camera after approval.
    if (state == AppLifecycleState.inactive) return;

    _isAppForeground = state == AppLifecycleState.resumed;
    if (!_isAppForeground) {
      unawaited(_stopCamera());
      return;
    }

    if (_shouldRunCamera) {
      // Queue behind an in-flight permission request or camera start. The
      // queued operation checks permission before starting, so a denied
      // request is not prompted again just because the app resumed.
      unawaited(_startCamera(requestPermission: false));
    }
  }

  Future<void> _queueCameraOperation(
    Future<void> Function() operation,
  ) {
    final queued = _cameraOperation.then((_) async {
      try {
        await operation();
      } on MobileScannerException catch (error) {
        if (mounted) setState(() => _errorMessage = _cameraErrorMessage(error));
      } on Object {
        if (mounted) {
          setState(() {
            _errorMessage =
                'The camera could not be started. Check camera access and try again.';
          });
        }
      }
    });
    _cameraOperation = queued;
    return queued;
  }

  Future<void> _startCamera({required bool requestPermission}) {
    final controller = _controller;
    if (controller == null) return Future<void>.value();

    return _queueCameraOperation(() async {
      if (!mounted || !_shouldRunCamera || !_isAppForeground) return;
      if (controller.value.isRunning || controller.value.isStarting) return;
      if (!requestPermission && !controller.value.hasCameraPermission) return;
      setState(() => _isCameraStarting = true);
      try {
        // MobileScannerController.start awaits its native permission request.
        // Do not start a second controller/session until this completes.
        await controller.start();
        if (!mounted) return;
        final error = controller.value.error;
        if (error != null) {
          setState(() => _errorMessage = _cameraErrorMessage(error));
        } else {
          setState(() => _errorMessage = null);
        }
      } finally {
        if (mounted) setState(() => _isCameraStarting = false);
      }
    });
  }

  Future<void> _stopCamera() {
    final controller = _controller;
    if (controller == null) return Future<void>.value();

    return _queueCameraOperation(() async {
      if (controller.value.isRunning || controller.value.isStarting) {
        await controller.stop();
      }
    });
  }

  void _onBarcodeDetected(BarcodeCapture capture) {
    for (final barcode in capture.barcodes) {
      final token = barcode.rawValue;
      if (token != null) {
        _onTokenDetected(token);
        return;
      }
    }
  }

  Future<void> _onTokenDetected(String token) async {
    if (!mounted || _hasProcessedScan || _isSubmitting) return;
    _hasProcessedScan = true;
    _shouldRunCamera = false;
    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });

    try {
      await _stopCamera();
      if (!_tokenPattern.hasMatch(token)) {
        if (mounted) {
          setState(() {
            _errorMessage =
                'This QR code is not an attendance code. Scan the current code displayed by your instructor.';
          });
        }
        return;
      }

      final record = await widget.onCheckIn(widget.classId, token);
      if (mounted) setState(() => _attendanceRecord = record);
    } on StudentClassApiException catch (error) {
      if (mounted) setState(() => _errorMessage = error.message);
    } on MobileScannerException catch (error) {
      if (mounted) setState(() => _errorMessage = _cameraErrorMessage(error));
    } on Exception {
      if (mounted) {
        setState(() {
          _errorMessage =
              'The attendance service could not complete the check-in. Try again.';
        });
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  void _resumeScanning() {
    _shouldRunCamera = true;
    setState(() {
      _attendanceRecord = null;
      _errorMessage = null;
      _hasProcessedScan = false;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(_startCamera(requestPermission: true));
    });
  }

  void _retryCameraFromError() {
    _shouldRunCamera = true;
    setState(() => _errorMessage = null);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(_startCamera(requestPermission: true));
    });
  }

  String _cameraErrorMessage(MobileScannerException error) {
    if (error.errorCode == MobileScannerErrorCode.permissionDenied) {
      return 'Camera access is required to scan. Allow camera access in your device settings, then try again.';
    }
    return 'The camera could not be started. Check camera access and try again.';
  }

  Widget _cameraErrorBuilder(
    BuildContext context,
    MobileScannerException error,
  ) {
    return Container(
      color: const Color(0xFF1D2835),
      padding: const EdgeInsets.all(20),
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.camera_alt_outlined,
                color: Colors.white70, size: 38),
            const SizedBox(height: 12),
            Text(
              _cameraErrorMessage(error),
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white70, fontSize: 12),
            ),
            const SizedBox(height: 12),
            TextButton(
              onPressed: _retryCameraFromError,
              child: const Text('Try camera again'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF101722),
      appBar: AppBar(
        backgroundColor: const Color(0xFF101722),
        foregroundColor: Colors.white,
        title: const Text('Scan attendance QR'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Cancel', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
      body: SafeArea(
        child: _isSubmitting
            ? _loadingView()
            : _attendanceRecord != null || _errorMessage != null
                ? _resultView()
                : _scannerView(),
      ),
    );
  }

  Widget _scannerView() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 22, 24, 24),
      child: Column(
        children: [
          Text(
            widget.className,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 18,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Scan the current class QR to check in.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white70, fontSize: 13, height: 1.4),
          ),
          const SizedBox(height: 7),
          const Text(
            'The server verifies the QR token when you scan.',
            style: TextStyle(color: Colors.white60, fontSize: 11),
          ),
          const SizedBox(height: 27),
          Expanded(
            child: Center(
              child: AspectRatio(
                aspectRatio: 1,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 310),
                  decoration: BoxDecoration(
                    color: const Color(0xFF1D2835),
                    borderRadius: BorderRadius.circular(26),
                    border: Border.all(color: const Color(0xFF344354)),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(25),
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        if (widget.scannerBuilder != null)
                          widget.scannerBuilder!(_onTokenDetected)
                        else
                          MobileScanner(
                            controller: _controller,
                            onDetect: _onBarcodeDetected,
                            errorBuilder: _cameraErrorBuilder,
                            useAppLifecycleState: false,
                          ),
                        if (_isCameraStarting)
                          Positioned.fill(
                            child: ColoredBox(
                              color: Color(0xCC1D2835),
                              child: Center(
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    CircularProgressIndicator(),
                                    SizedBox(height: 12),
                                    Text(
                                      'Opening camera...',
                                      style: TextStyle(color: Colors.white70),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        IgnorePointer(
                          child: Center(
                            child: Container(
                              width: 220,
                              height: 220,
                              decoration: BoxDecoration(
                                border: Border.all(
                                  color: Theme.of(context).colorScheme.primary,
                                  width: 3,
                                ),
                                borderRadius: BorderRadius.circular(22),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(height: 20),
          const Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.lightbulb_outline_rounded,
                  color: Colors.white70, size: 18),
              SizedBox(width: 8),
              Flexible(
                child: Text(
                  'Make sure the code is well lit and fully visible.',
                  style: TextStyle(color: Colors.white70, fontSize: 12),
                  textAlign: TextAlign.center,
                ),
              ),
            ],
          ),
          const SizedBox(height: 19),
          const Text(
            'Camera access is used only to scan attendance QR codes.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Colors.white54, fontSize: 11),
          ),
        ],
      ),
    );
  }

  Widget _loadingView() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(),
            const SizedBox(height: 20),
            Text(
              'Checking attendance for ${widget.className}...',
              textAlign: TextAlign.center,
              style: const TextStyle(color: Colors.white70, fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }

  Widget _resultView() {
    final success = _attendanceRecord != null;
    final color = success ? const Color(0xFF71D9A0) : const Color(0xFFFF8296);

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              success ? Icons.check_circle_rounded : Icons.cancel_rounded,
              size: 72,
              color: color,
            ),
            const SizedBox(height: 21),
            Text(
              success ? 'You’re checked in!' : 'Unable to check in',
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 23,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 10),
            Text(
              success
                  ? 'Your attendance for ${widget.className} was recorded by the server.'
                  : _errorMessage!,
              textAlign: TextAlign.center,
              style: const TextStyle(
                  color: Colors.white70, fontSize: 13, height: 1.45),
            ),
            if (success) ...[
              const SizedBox(height: 18),
              Text(
                'Attendance status: ${_attendanceRecord!.status}',
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                  fontSize: 14,
                ),
              ),
            ],
            const SizedBox(height: 28),
            if (success)
              ElevatedButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Done'),
              )
            else ...[
              ElevatedButton(
                onPressed: _resumeScanning,
                child: const Text('Scan again'),
              ),
              const SizedBox(height: 8),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: const Text('Cancel',
                    style: TextStyle(color: Colors.white70)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
