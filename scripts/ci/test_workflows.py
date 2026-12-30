import json
import plistlib
import unittest
from pathlib import Path

import yaml

from store_config import APP, PROJECT, configure, export_options

WORKFLOWS = Path(__file__).resolve().parents[2] / '.github/workflows'
ENV = f'EXPO_PUBLIC_FIREBASE_PROJECT_ID={PROJECT}\nEXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=client'
IOS = plistlib.dumps(dict(PROJECT_ID=PROJECT, BUNDLE_ID=APP)).decode()


class Workflows(unittest.TestCase):
    def test_manual_only(self):
        files = [p for p in WORKFLOWS.iterdir() if p.suffix in ('.yaml', '.yml')]
        self.assertEqual(len(files), 5)
        for path in files:
            workflow = yaml.load(path.read_text(), Loader=yaml.BaseLoader)
            self.assertEqual(list(workflow['on']), ['workflow_dispatch'], path)

    def test_full_suite(self):
        workflow = yaml.load((WORKFLOWS / 'mobile-tests.yml').read_text(), Loader=yaml.BaseLoader)
        jobs = workflow['jobs']
        self.assertEqual(set(jobs), {'checks', 'admin', 'rules', 'tooling', 'e2e-web', 'e2e-gate'})
        web, wallet = jobs['e2e-web']['strategy']['matrix']['include']
        self.assertEqual(web['args'], '')
        self.assertEqual(wallet['gamification'], '1')
        self.assertIn('gamification.spec.ts', wallet['args'])
        self.assertEqual(jobs['e2e-gate']['needs'], 'e2e-web')

    def test_store_inputs(self):
        android = json.dumps(dict(project_info=dict(project_id=PROJECT), client=[
            dict(client_info=dict(android_client_info=dict(package_name=APP)))]))
        self.assertEqual(configure('android', '42', ENV, android), 'google-services.json')
        self.assertEqual(configure('ios', '42', ENV, IOS), 'GoogleService-Info.plist')
        for number in ('0', '01', '2100000001', '1; exit'):
            with self.assertRaises(ValueError):
                configure('ios', number, ENV, IOS)
        for bad in ('EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=localhost', 'EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN=x',
                    'EXPO_PUBLIC_FIREBASE_PROJECT_ID=comradia-dev'):
            with self.assertRaises(ValueError):
                configure('ios', '42', ENV + '\n' + bad, IOS)
        with self.assertRaises(ValueError):
            configure('android', '42', ENV, android.replace(APP, APP + '.dev'))
        with self.assertRaises(ValueError):
            configure('ios', '42', ENV, IOS.replace(PROJECT, 'comradia-dev'))

    def test_app_store_profile(self):
        profile = dict(UUID='id', TeamIdentifier=['TEAM'], Entitlements={
            'application-identifier': 'TEAM.' + APP, 'get-task-allow': False,
            'aps-environment': 'production', 'com.apple.developer.applesignin': ['Default']})
        options = export_options(profile, 'TEAM')
        self.assertEqual(options['destination'], 'upload')
        self.assertEqual(options['provisioningProfiles'], {APP: 'id'})
        for extra in (dict(ProvisionedDevices=['phone']), dict(ProvisionsAllDevices=True)):
            with self.assertRaises(ValueError):
                export_options({**profile, **extra}, 'TEAM')
