import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';

class DossierScreen extends StatefulWidget {
  const DossierScreen({super.key});

  @override
  State<DossierScreen> createState() => _DossierScreenState();
}

class _DossierScreenState extends State<DossierScreen> {
  List<dynamic> _npcs = [];
  List<dynamic> _arcs = [];
  Map<String, dynamic>? _saveSnapshot;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    try {
      final npcStr = await rootBundle.loadString('assets/data/npcs-seed.json');
      final storyStr = await rootBundle.loadString('assets/data/story-seed.json');
      final npcJson = jsonDecode(npcStr) as Map<String, dynamic>;
      final storyJson = jsonDecode(storyStr) as Map<String, dynamic>;

      Map<String, dynamic>? latestSave;
      try {
        final dir = await getApplicationDocumentsDirectory();
        final file = File('${dir.path}/alderbrook_autosave.json');
        if (await file.exists()) {
          latestSave = jsonDecode(await file.readAsString()) as Map<String, dynamic>;
        }
      } catch (_) {}

      if (mounted) {
        setState(() {
          _npcs = (npcJson['npcs'] as List<dynamic>?) ?? [];
          _arcs = (storyJson['arcs'] as List<dynamic>?) ?? [];
          _saveSnapshot = latestSave;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final clock = _saveSnapshot?['clock'] as Map<String, dynamic>?;
    final player = _saveSnapshot?['player'] as Map<String, dynamic>?;
    final npcStates = (_saveSnapshot?['npcs'] as Map<String, dynamic>?) ?? {};
    final incidents = (_saveSnapshot?['incidents'] as List<dynamic>?) ?? [];

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        backgroundColor: const Color(0xFF0D1520),
        appBar: AppBar(
          backgroundColor: const Color(0xFF101B29),
          title: const Text('Alderbrook World Dossier'),
          bottom: const TabBar(
            indicatorColor: Color(0xFFF0B85F),
            tabs: [
              Tab(text: 'Citizens'),
              Tab(text: 'Story Arcs'),
              Tab(text: 'Save State'),
            ],
          ),
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : TabBarView(
                children: [
                  ListView.builder(
                    padding: const EdgeInsets.all(14),
                    itemCount: _npcs.length,
                    itemBuilder: (context, idx) {
                      final n = _npcs[idx] as Map<String, dynamic>;
                      final rt = npcStates[n['id']] as Map<String, dynamic>?;
                      final rel = rt?['playerRelation'] as Map<String, dynamic>?;
                      final memCount = ((rt?['memories'] as List<dynamic>?) ?? []).length;
                      return Card(
                        color: const Color(0xFF162333),
                        margin: const EdgeInsets.only(bottom: 10),
                        child: ListTile(
                          title: Text(
                            n['name'].toString(),
                            style: const TextStyle(color: Color(0xFFF5F0E6), fontWeight: FontWeight.w700),
                          ),
                          subtitle: Text(
                            '${n['occupation']} · ${n['voice']} voice'
                            '${rel != null ? '\nAff ${rel['affinity']} · Trust ${rel['trust']} · Grudge ${rel['grudge']} · $memCount memories' : '\nNo active save link yet'}',
                            style: const TextStyle(color: Color(0xFFA6B2BD), fontSize: 12),
                          ),
                          isThreeLine: true,
                        ),
                      );
                    },
                  ),
                  ListView.builder(
                    padding: const EdgeInsets.all(14),
                    itemCount: _arcs.length,
                    itemBuilder: (context, idx) {
                      final a = _arcs[idx] as Map<String, dynamic>;
                      return Card(
                        color: const Color(0xFF162333),
                        margin: const EdgeInsets.only(bottom: 10),
                        child: ListTile(
                          title: Text(
                            '${a['title']} (Day ${a['deadlineDay']})',
                            style: const TextStyle(color: Color(0xFFF0B85F), fontWeight: FontWeight.w700),
                          ),
                          subtitle: Text(
                            a['summary'].toString(),
                            style: const TextStyle(color: Color(0xFFD5DCE3), fontSize: 13),
                          ),
                        ),
                      );
                    },
                  ),
                  Padding(
                    padding: const EdgeInsets.all(18),
                    child: _saveSnapshot == null
                        ? const Text(
                            'No backed-up save yet. Enter Alderbrook and play or tap Save Slot 1 inside the game menu to mirror your persistent world state natively.',
                            style: TextStyle(color: Color(0xFFA6B2BD), fontSize: 14),
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Day ${clock?['day']} · ${clock?['hour']}:${(clock?['minute'] as num?)?.toInt().toString().padLeft(2, '0')}',
                                style: const TextStyle(color: Color(0xFFF5F0E6), fontSize: 20, fontWeight: FontWeight.bold),
                              ),
                              const SizedBox(height: 8),
                              Text('Cash: \$${player?['cash']}', style: const TextStyle(color: Color(0xFFF0B85F), fontSize: 15)),
                              Text('District: ${(player?['location'] as Map?)?['districtId']}', style: const TextStyle(color: Color(0xFFD5DCE3))),
                              Text('Recorded World Incidents: ${incidents.length}', style: const TextStyle(color: Color(0xFFD5DCE3))),
                              Text('Schema Version: ${_saveSnapshot?['schemaVersion']}', style: const TextStyle(color: Color(0xFF68B8D6))),
                            ],
                          ),
                  ),
                ],
              ),
      ),
    );
  }
}
