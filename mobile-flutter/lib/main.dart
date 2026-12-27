import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'dossier_screen.dart';
import 'local_asset_server.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const AlderbrookApp());
}

class AlderbrookApp extends StatelessWidget {
  const AlderbrookApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Alderbrook',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark(useMaterial3: true).copyWith(
        scaffoldBackgroundColor: const Color(0xFF0D1520),
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFF0B85F),
          brightness: Brightness.dark,
        ),
      ),
      home: const LauncherScreen(),
    );
  }
}

class LauncherScreen extends StatelessWidget {
  const LauncherScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF162738), Color(0xFF0D1520), Color(0xFF1A2229)],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: Padding(
              padding: const EdgeInsets.all(28),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 480),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(99),
                        border: Border.all(color: const Color(0x88F0B85F)),
                        color: const Color(0x88101B29),
                      ),
                      child: const Text(
                        'LIVING OPEN-WORLD 3D · MOBILE',
                        style: TextStyle(
                          fontSize: 11,
                          letterSpacing: 2.0,
                          color: Color(0xFFF0B85F),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Alderbrook',
                      style: TextStyle(
                        fontSize: 48,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFFF5F0E6),
                        letterSpacing: -0.8,
                      ),
                    ),
                    const SizedBox(height: 10),
                    const Text(
                      '24 handcrafted citizens with personalities, memories, gossip, dynamic weather, vehicles, and a branching story — running fully offline on-device.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 14, color: Color(0xFFC8D3DD), height: 1.45),
                    ),
                    const SizedBox(height: 30),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFFF0B85F),
                          foregroundColor: const Color(0xFF14181D),
                          padding: const EdgeInsets.symmetric(vertical: 16),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        onPressed: () {
                          Navigator.of(context).push(MaterialPageRoute(builder: (_) => const GameWebViewScreen()));
                        },
                        child: const Text('Play Alderbrook', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                      ),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFF5F0E6),
                          side: const BorderSide(color: Color(0x55F5F0E6)),
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        onPressed: () {
                          Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DossierScreen()));
                        },
                        child: const Text('Open World Dossier', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class GameWebViewScreen extends StatefulWidget {
  const GameWebViewScreen({super.key});

  @override
  State<GameWebViewScreen> createState() => _GameWebViewScreenState();
}

class _GameWebViewScreenState extends State<GameWebViewScreen> with WidgetsBindingObserver {
  final LocalAssetServer _server = LocalAssetServer();
  WebViewController? _controller;
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
    _boot();
  }

  Future<void> _boot() async {
    final url = await _server.start();
    final ctrl = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xFF0D1520))
      ..addJavaScriptChannel(
        'AlderbrookBridge',
        onMessageReceived: (msg) async {
          try {
            final payload = jsonDecode(msg.message) as Map<String, dynamic>;
            if (payload['type'] == 'haptic') {
              if (payload['kind'] == 'medium') {
                HapticFeedback.mediumImpact();
              } else {
                HapticFeedback.lightImpact();
              }
            } else if (payload['type'] == 'save_backup' && payload['json'] is String) {
              final dir = await getApplicationDocumentsDirectory();
              final file = File('${dir.path}/alderbrook_${payload['slotId'] ?? 'autosave'}.json');
              await file.writeAsString(payload['json'] as String);
            }
          } catch (_) {}
        },
      )
      ..loadRequest(Uri.parse(url));

    if (mounted) {
      setState(() {
        _controller = ctrl;
        _ready = true;
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused) {
      _controller?.runJavaScript('window.__alderbrook && window.__alderbrook.saveNow();');
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
    _server.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0D1520),
      body: Stack(
        children: [
          if (_ready && _controller != null)
            WebViewWidget(controller: _controller!)
          else
            const Center(child: CircularProgressIndicator(color: Color(0xFFF0B85F))),
          Positioned(
            top: 8,
            left: 8,
            child: SafeArea(
              child: IconButton(
                style: IconButton.styleFrom(backgroundColor: const Color(0xAA0D1520)),
                icon: const Icon(Icons.arrow_back, color: Color(0xFFF5F0E6), size: 18),
                tooltip: 'Back to Launcher',
                onPressed: () {
                  _controller?.runJavaScript('window.__alderbrook && window.__alderbrook.saveNow();');
                  Navigator.of(context).pop();
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}
