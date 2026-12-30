# Pin the profile on the app target only: passed on the xcodebuild command line it would
# also reach the CocoaPods targets, which reject provisioning profiles.
python3 - "ios/$IOS_PROJECT.xcodeproj/project.pbxproj" <<'PY'
import os, re, sys
path, profile = sys.argv[1], os.environ['IOS_PROFILE_NAME']
assert profile and '"' not in profile and '\n' not in profile, 'unsafe profile name'
source = open(path, encoding='utf-8').read()
pattern = re.compile(r'^(\t+)(CODE_SIGN_ENTITLEMENTS = [^;]+;)$', re.M)
patched, count = pattern.subn(lambda m: f'{m.group(1)}{m.group(2)}\n{m.group(1)}PROVISIONING_PROFILE_SPECIFIER = "{profile}";', source)
assert count >= 1, 'no app-target CODE_SIGN_ENTITLEMENTS line found'
open(path, 'w', encoding='utf-8').write(patched)
print(f'Pinned the profile on {count} app build configuration(s).')
PY
