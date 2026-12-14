# Ashnazg Android smoke

The [workflow](../../.github/workflows/ashnazg-android.yml) runs on relevant pushes to `develop` and `ci/*ashnazg*` branches, plus manual dispatch. It uses a GitHub-hosted Linux runner with KVM and builds the x86_64 app from the checked-out commit. It does not distribute the APK or change release checks.

The test opens phone sign-in from Welcome and returns without requesting an SMS. Expo prebuild uses the synthetic demo-comradia configuration, with the SDK pointed at the emulator host. This journey stays signed out and does not require a running authentication service or Firebase credentials.

The pinned Ashnazg CLI installs and launches `com.edufelip.comradia.dev` on a fresh API 35 emulator. The agent reads the Android accessibility tree. Every tap requires the expected app in focus and exactly one enabled, clickable test ID. For the return journey the agent first verifies the visible back or close control, sends Android Back once and checks the destination in a fresh tree. This tests system navigation. Direct taps on the header control are outside this check. The test fails on a missing or ambiguous target, timeout, unsettled action or cleanup exception. Logs record the requested identifiers only.

Run `python3 -m unittest discover -s scripts/ashnazg` from the repository root for offline runner tests. The device test requires the Actions environment. Check the final PASS line and the job exit status. A skipped run provides no device evidence. To disable just this test, disable **Ashnazg Android smoke** in Actions.
