"""Audit the installed app's requested fields against an external SOME/IP catalog."""
import json
import sys
from pathlib import Path

catalog = json.loads(Path(sys.argv[1]).read_text())
manifest = json.loads(Path(sys.argv[2]).read_text())
spec = json.loads(Path('apps/jitters_cruise/app.json').read_text())
expected = {
    'DisplayDataServer2': (45222, {'functionalLibraryData': (1,32769)}),
    'DisplayDataServer': (45164, {'functionalLibraryData': (1,32769)}),
    'TrafficSignDisplayControl': (13301, {'displayDriverAssistanceLongitudinal': (None,32772)}),
    'FASuS': (46350, {'displayDriverAssistenceSystemLongitudinalGuidance': (None,32770)}),
    'MultimodalControlDriverAssistance': (13203, {'functionAvailabilityDriverAssistance': (2,32769)}),
    'StatusDisplayXADAndSpeed': (12643, {'statusDisplaySpeed': (None,32769), 'statusDisplayXAD': (None,32770)}),
    'Vehicle2': (46361, {'statusCarSpeed2': (8,32776)})
}
for name in spec['signals']:
    short = name.split('.')[-1]
    code, fields = expected.pop(short)
    proxy = manifest['proxies'][name]
    iface = catalog['interfaces'][name]
    assert iface['serviceId'] == code
    assert proxy['instances'] == '1' and catalog['instanceIDs'][name]['1'] == 1
    assert set(proxy['attributes']) == set(fields)
    for field, (getter, event) in fields.items():
        cfg = iface['fields'][field]
        assert cfg.get('getter', {}).get('id') == getter
        assert cfg['notifier']['id'] == event
        assert proxy['attributes'][field] == ('rs' if getter else 's')
        print(short, field, code, getter, event)
assert not expected
