import 'package:flutter_test/flutter_test.dart';
import 'package:alderbrook_mobile/main.dart';

void main() {
  testWidgets('Alderbrook launcher renders primary actions', (WidgetTester tester) async {
    await tester.pumpWidget(const AlderbrookApp());
    expect(find.text('Alderbrook'), findsOneWidget);
    expect(find.text('Play Alderbrook'), findsOneWidget);
    expect(find.text('Open World Dossier'), findsOneWidget);
  });
}
