"""Local Driver AAB regression check. Run python verify_r8.py path/to/app.aab."""
import argparse
import hashlib
import json
import re
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def verify(path):
    with ZipFile(path) as bundle:
        metadata = 'BUNDLE-METADATA/com.android.tools/r8.json'
        mapping = 'BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map'
        require(metadata in bundle.namelist(), 'Missing r8.json')
        require(mapping in bundle.namelist(), 'Missing R8 mapping')
        report = json.loads(bundle.read(metadata))
        dex = [n for n in bundle.namelist() if re.fullmatch(r'base/dex/classes\d*\.dex', n)]
        require(dex, 'Missing base DEX')
        digests = sorted(hashlib.sha256(bundle.read(n)).hexdigest() for n in dex)
        require(digests == sorted(d['checksum'] for d in report['dexFiles']),
                'DEX checksums differ from R8 metadata')
        print('Uncompressed base DEX bytes', sum(bundle.getinfo(n).file_size for n in dex))
        for metric in ('Shrinking', 'Optimization', 'Obfuscation'):
            score = 100 - report['stats']['no' + metric + 'Percentage']
            print(metric, f'{score:.2f}%')
            require(25 <= score <= 100, 'Check ' + metric + ' coverage')
        require(report['resourceOptimization']['isOptimizedShrinkingEnabled'],
                'Resource shrinking disabled')

        # Fragment factory recognizes restored screens by their original package.
        # react-native-config also loads BuildConfig by its original class name.
        pending = {'com.multipleride.driver.BuildConfig',
                   'com.swmansion.rnscreens.ScreenStackFragment'}
        with bundle.open(mapping) as lines:
            for raw in lines:
                if not raw.startswith((b'com.multipleride.driver.BuildConfig ',
                                       b'com.swmansion.rnscreens.')):
                    continue
                name, sep, target = raw.decode().strip().partition(' -> ')
                if sep and (name in pending or name.endswith('Fragment')):
                    require(target == name + ':', 'Unexpected rename of ' + name)
                    pending.discard(name)
        require(not pending, f'Missing mapped classes: {sorted(pending)}')
        print('Driver R8 checks passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('aab')
    verify(parser.parse_args().aab)
