import 'dart:io';
import 'package:flutter/services.dart';

/// Serves bundled offline game files from Flutter assets over 127.0.0.1 loopback
/// so WebGL ES modules, JSON data, and shaders load cleanly with zero internet.
class LocalAssetServer {
  HttpServer? _server;
  int get port => _server?.port ?? 0;

  static String _mimeFor(String path) {
    final lower = path.toLowerCase();
    if (lower.endsWith('.html')) return 'text/html; charset=utf-8';
    if (lower.endsWith('.js')) return 'application/javascript; charset=utf-8';
    if (lower.endsWith('.css')) return 'text/css; charset=utf-8';
    if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    return 'application/octet-stream';
  }

  Future<String> start() async {
    _server ??= await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    _server!.listen((req) async {
      final rawPath = req.uri.path == '/' ? '/index.html' : req.uri.path;
      final safePath = rawPath.replaceAll('..', '');
      final assetKey = 'assets/web$safePath';
      try {
        final data = await rootBundle.load(assetKey);
        final bytes = data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
        req.response.headers.set('Content-Type', _mimeFor(safePath));
        req.response.headers.set('Cache-Control', 'no-cache');
        req.response.add(bytes);
      } catch (_) {
        req.response.statusCode = HttpStatus.notFound;
        req.response.write('Not found: $safePath');
      }
      await req.response.close();
    });
    return 'http://127.0.0.1:${_server!.port}/index.html';
  }

  Future<void> stop() async {
    await _server?.close(force: true);
    _server = null;
  }
}
