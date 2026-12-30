"""Validate production inputs before prebuild or signing. Run from apps/mobile."""
import json
import os
import plistlib
import re
import sys
from pathlib import Path

PROJECT = 'comradia-prod'
APP = 'com.edufelip.comradia'


def configure(platform, number, dotenv, native):
    if not re.fullmatch(r'[1-9][0-9]{0,9}', number) or int(number) > 2100000000:
        raise ValueError('Expected a positive Play-compatible build number')
    values = {}
    for line in dotenv.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        key, sep, value = line.partition('=')
        key = key.strip()
        if not sep or not re.fullmatch(r'EXPO_PUBLIC_[A-Z0-9_]+', key) or key in values:
            raise ValueError('Use one EXPO_PUBLIC_ assignment per line')
        values[key] = value.strip().strip('"').strip("'")
    if (values.get('EXPO_PUBLIC_FIREBASE_PROJECT_ID') != PROJECT
            or values.get('EXPO_PUBLIC_FIREBASE_EMULATOR_HOST')
            or values.get('EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN')
            or not values.get('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID')
            or 'comradia-dev' in dotenv):
        raise ValueError('Expected production Firebase and Google configuration')
    if platform == 'android':
        config = json.loads(native)
        project = config['project_info']['project_id']
        apps = [c['client_info']['android_client_info']['package_name'] for c in config['client']]
        filename = 'google-services.json'
    elif platform == 'ios':
        config = plistlib.loads(native.encode())
        project, apps = config['PROJECT_ID'], [config['BUNDLE_ID']]
        filename = 'GoogleService-Info.plist'
    else:
        raise ValueError('Unknown platform')
    if project != PROJECT or APP not in apps:
        raise ValueError('Wrong native Firebase project or app')
    return filename


def export_options(profile, team):
    ent = profile['Entitlements']
    if (not team or team not in profile['TeamIdentifier']
            or ent['application-identifier'] != f'{team}.{APP}'
            or ent.get('get-task-allow') is not False
            or 'ProvisionedDevices' in profile or profile.get('ProvisionsAllDevices')
            or ent.get('aps-environment') != 'production'
            or 'Default' not in ent.get('com.apple.developer.applesignin', [])):
        raise ValueError('Expected an App Store profile for Comradia')
    return dict(method='app-store-connect', destination='upload', teamID=team,
                signingStyle='manual', manageAppVersionAndBuildNumber=False,
                provisioningProfiles={APP: profile['UUID']})


if __name__ == '__main__':
    os.umask(0o077)
    if sys.argv[1] == 'profile':
        tmp = Path(os.environ['RUNNER_TEMP'])
        profile = plistlib.loads((tmp / 'profile.plist').read_bytes())
        options = export_options(profile, os.environ['IOS_TEAM_ID'])
        (tmp / 'ExportOptions.plist').write_bytes(plistlib.dumps(options))
    else:
        dotenv, native = os.environ['PROD_ENV_FILE'], os.environ['NATIVE_CONFIG']
        name = configure(sys.argv[1], os.environ['BUILD_NUMBER'], dotenv, native)
        folder = Path('firebase/prod')
        folder.mkdir(parents=True, exist_ok=True)
        (folder / name).write_text(native)
        Path('.env').write_text(dotenv)
