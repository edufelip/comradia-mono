# Mobile transitions

Read each row as a QA path. Paths omit Expo route groups. An ID stands for every matching row or option. The appendix lists the individual bindings, including forwarded controls. The paths come from source inspection. Use [the motion checks](../testing.md#transition-checks) to distinguish source coverage from runtime verification.

## Motion policy

- **Tab** — keep the tab bar fixed. Slide opaque pages edge to edge by one viewport width. Bring the incoming scene from the right for a higher index and from the left for a lower one. Discover (0) → Matches (1), Discover → Profile (2) and Matches → Profile move forward. All three inverses move back. Tapping any active tab stays put. The empty Matches shortcut follows the same rule.
- **Push** — slide forward. Back pops in reverse, including system back or a completed gesture where supported. A cancelled gesture restores the same screen. **Replace** removes the current entry. Use the direction of travel, including a reverse slide for a back fallback.
- **Modal** — present from below and dismiss downward. This applies to Match, Safety, full-screen Conquista and local sheets. Sheet close, backdrop and system close share the same handler. Inline confirmations stay in the page.
- **Local** — fade only changed content in either direction, including busy, validation, error, empty, recovery, selection, confirmation and banner changes. Preserve mounted inputs, focus, caret, keyboard and scroll anchor. Do not replay on refocus or animate an underlying page during navigation. A session change replaces the protected branch without leaving private history.
- **Still** — typing, formatting, counters, countdown ticks, focus, scroll, layout, disabled taps, existing selections, repeated requests rejected by guards and identical results cause no scene transition. Press feedback is separate. A final digit can submit a code. Only the resulting state changes transition.
- **External** — the OS, browser or provider owns its UI and return. Animate only a changed app result. Reduced motion makes every app transition immediate while retaining navigation, completion callbacks and accessibility feedback.

## Entry and authentication

| From and trigger | Destination, recovery and reverse |
| --- | --- |
| Launch, deep link or session change | Root waits for session and fonts (font error or 4 s releases font wait). Loading shows a spinner. Only the current protected group is available. Index / redirects signed-out → /welcome, incomplete → /vibe, ready → /discover. An allowed deep link can enter its own screen. +html is the web shell. |
| Session error | Retry resolves session again. Sign out → busy, both actions locked → signed-out branch or a visible error with both actions available again. |
| Restricted account | Navigator is replaced and notifications paused. Sign out or Delete → confirm → session exit on success. Cancel restores controls. Failure unlocks and collapses confirmation with sign-out, deletion or recent-login error. Legal links remain available. |
| /welcome | Start pushes /register, login pushes /register?mode=login. |
| /register | Back pops or replaces with /welcome. Switch toggles signup ↔ login via params and clears error. Phone edits format Brazilian digits and clear error. Valid send → busy → push /verify-phone?phone=… (E.164). Google or available Apple → external sign-in → session gate. Cancel stays, other failures show retryable error. |
| /verify-phone | Missing phone redirects /register. Back and Edit pop or replace /register. Complete code auto-submits or use Submit → busy → session gate. Failure clears code, cancellation suppresses error. Editing clears error. Countdown → Resend → new code field reset and timer restart on success, retryable failure otherwise. |
| Register, restricted view, Profile and Starter | Configured Terms, Privacy and Support links open a new web tab or native browser. Starter offers Privacy only. Without URLs, Terms or Privacy opens the corresponding draft sheet. Close slides the same document away and restores the form. Reopening cancels the previous exit. No draft Support action. |

## Onboarding

| From and trigger | Destination, recovery and reverse |
| --- | --- |
| /vibe | Name and birthday blur reveal validation. Choose vibe and intent, change either by selecting another. Union on reveals choices, selecting one satisfies membership, off clears it. Continue requires name (1–40 trimmed), valid birthday (18–99), both choices and union if applicable → push /values. |
| Add/change photo | External library → local preview on Vibe, immediate save on Profile. Cancel retains prior photo. Failure shows error. Remove clears draft or saves null on Profile. Pick again to replace. A failed save leaves the saved profile intact. |
| /values | Toggle each value on/off, update count, cap at five with selected items still removable. Minus/plus or accessibility decrement/increment changes shared passion by 10 within 0–100. With 3–5 values Continue pushes /starter. Back pops or replaces /vibe on direct entry. |
| /starter | Choosing another prompt changes question and retains answer. Type up to 280 characters. Toggle sensitive-data consent, open Privacy independently. Nonblank answer and consent enable Finish → saving (no app Back) → successful same-session save resets draft and enters /discover. Failure retains draft for retry. Back otherwise pops or replaces /values on direct entry. |

## Discovery, matches and chat

| From and trigger | Destination, recovery and reverse |
| --- | --- |
| /discover | Loading → error, first visible unblocked card or empty. Retry or unfiltered Refresh reloads and refreshes failed block data. Filtered empty resets defaults. |
| Filters | Open inline draft → edit age bounds and choose any/specific vibe. Apply rejects nondigits, reversed bounds or ages outside 18–99 in place. Valid Apply closes and recomputes cards. Reset applies defaults and closes. Cancel discards draft. Account change resets filters. |
| Pass / Like | Hold card while pending. Confirmed pass or unmatched like → next card or empty. Failure restores card and error for retry. Mutual like pushes modal /match/:id?celebrate=1. Ignore stale completions after blur/account change. No undo button. Report opens /safety/:uid?context=profile. |
| /matches | Loading → error (Retry reloads matches and failed block data), empty (navigate to Discover), or visible rows. New eligible matches fade in individually. A live block removes the row immediately and fades the remaining list without replaying on refocus. Tap any row → push /chat/:id. Streak and shared values are informational. |
| /match/:id | Load → unavailable (return), error (retry or return), or card. Celebration flag runs once after focus and navigation settle, then clears, also cleared on blur. Keep swiping pops or replaces /discover. Chat replaces modal with /chat/:id, so Back skips Match. |
| /chat/:id | Back pops or replaces /matches. Loading → missing, load failure (Retry including failed block data), open thread or closed thread. Closed clears draft and send error and hides composer. With visible peer, Safety opens /safety/:uid?context=chat&match=:id. |
| History and composer | Load earlier → prepend preserving anchor, exhausted hides action, failure allows retry. Scroll and content-size callbacks manage anchor/latest position. Incoming messages update list. Editing clears send error. Nonblank Send → pending → clear only unchanged draft on success. Failure keeps text for retry. |
| /safety/:uid | Close pops or replaces /matches from chat and /discover otherwise. Block opens confirmation, Cancel clears block error and restores button. Confirm or select/change report reason, optionally type details and Submit → busy. Missing target/user, missing report reason or concurrent write stops action. Failed write shows action-specific error for retry. Either success from chat dismisses to /matches, from discovery removes card and pops. Name lookup failure uses fallback. |

## Profile, account and rewards

| From and trigger | Destination, recovery and reverse |
| --- | --- |
| /profile | With profile, Edit opens inline draft. Edit name or answer, select vibe, intent, union or none, toggle values, select prompt. Cancel discards. Save → invalid or busy → failure with draft retained or updated profile and close. User change closes editor. Photo changes disabled while editing. |
| Notifications | Loading → unavailable, disabled (Enable → OS permission/registration), enabled (Disable), denied (system Settings or Disable), or error (repeat failed action). Refresh on foreground and after enable/disable. |
| Account | Sign out → session exit or retryable error. Delete opens confirmation, Cancel closes. Confirm → recent-login guidance or pending → session exit or deletion error, including reauthentication. Sign out and sign in again for fresh credentials. No undo after deletion. |
| Blocked people | Push /blocked → loading, failed (Retry), empty or list. Unblock selects one row for confirmation. Cancel restores row. Confirm → busy → remove row, possibly empty, or retain confirmation with retryable error. Back pops or replaces /profile on direct entry. |
| Program | Eligible Profile opt-out ↔ enable updates preferences and wallet availability. Wallet link pushes /cravos. Wallet pause one week ↔ resume uses the same busy/error/retry pattern. |
| /cravos | Disabled UI or missing UID redirects /profile. Back pops or replaces /profile. Offline banner can coexist with loading, error (Retry) or wallet. Balance including empty/negative, progress, streak and ledger are read-only. |
| Achievement | Any medal opens detail sheet. Only unlocked medals offer Replay → badge moment in same sheet, related events marked seen best effort. Close returns to wallet. Event row pushes modal /conquista/:id. |
| Redemption | Feature off leaves disabled placeholder. Otherwise live catalog/history or error. Insufficient balance or zero stock disables item. Select → confirmation sheet. Close cancels unless pending. Confirm → busy → result with optional code or retryable error. Ambiguous failure reuses request key. Close clears selection/result. History has no action. |
| /conquista/:id | Missing user/event redirects /matches. Close pops or replaces /matches and marks event seen best effort. |

## Interruptions

- Native push tap or foreground View checks recipient, ready session, match identity, peer card and blocks before pushing Match (without celebrate) or Chat. Loading/onboarding queues up to ten taps, dropping oldest. Signed-out/error resolution clears the queue. Invalid, denied, offline, missing or blocked targets do nothing. View closes the notice even if verification fails. Dismiss closes only. New notice replaces old, exit completion clears only its own ID. Web has no native bridge.
- In foreground Matches, Profile or Chat, eligible unseen rewards show a grouped points toast or notice. Close or timeout finishes dismissal and marks events seen best effort. On Matches only, a fresh eligible full-screen event after entry can push Conquista once when enabled and past the match quiet period. Older badges remain in wallet.
- Eligible native Matches focus with visible matches can show a rating banner, deferred by streak or celebration rules. Dismiss hides it. Review opens external store and records tap before closing. Failure allows retry. Blur clears the banner.
- Shared buttons, chips, rows, switch, step controls and empty actions forward to the owning row above. The switch inverts its value. Avatar load errors show fallback. Generic primitives in the appendix do not imply reachable screens.

## Block and account transitions

Both directions of a block must return server snapshots before a card can appear. Pending writes and initial cached lists cannot clear a block. A failed listener, loss of an established connection or an initial wait over 15 seconds shows the retry path. Mounted tabs continue listening while hidden. A blocked peer disappears from the deck, visible matches and match detail. An open chat retains history but drops the name, draft and composer. A late safety write after exit or an account change cannot pop the current page or modify the new deck.

## Measured paths

The [browser motion suite](../testing.md#frame-by-frame-browser-checks) covers the following paths with motion enabled and reduced. Each row runs in Chromium and WebKit. Paths elsewhere in this map describe behavior from the source and are not all separately frame-sampled.

| Starting point | Actions and expected movement |
| --- | --- |
| Discover | Open and cancel filters with a fade. Slide all six tab directions and reselect Profile without movement. Fade Profile edit and cancel. Slide to Blocked and back. |
| Welcome | Slide to Register, fade the mode switch with the formatted phone intact, slide the draft sheet in and out, slide back to Welcome. |
| Matches | Slide into Chat, open Safety vertically, fade the block confirmation, cancel, dismiss Safety and go back to Matches. |
| Discover card | Fade the next card after Pass. Present and dismiss Safety. Apply invalid age bounds and reset with fades. |
| Match direct link | Slide forward on replace with Chat. Back returns to Matches. |
| Restricted account | Fade the confirmation in and out. Never submit deletion. |
| Vibe | Blur the empty name field. The validation fade leaves focus on birthday. |
| Register direct link | Slide to Verify, edit the number, then slide back through the direct-entry fallback. |
| Values direct link | Fade three count changes, slide to Starter, fade a new prompt, reverse to Values then Vibe and toggle union membership in both directions. |

## Offline coverage

Run `node scripts/pilot/transition-map.mjs` from the repository root with mobile dependencies installed. Run `node --test scripts/pilot/transition-map.test.mjs` to include the isolated drift fixture. A mismatch prints added and removed source records and fails. Review the owning path above, update it, then run `node scripts/pilot/transition-map.mjs --write` and rerun the check. Review the diff before accepting it.

The TypeScript scan includes nested JSX, route entries, screen order, guards, callback bindings, state keys, shared motion wrappers, navigator animation options, router operations and selected external calls. Counts are source records, not unique journeys. It cannot prove runtime reachability, detect every change inside a named handler or infer arbitrary prop spreads. Review handler branches manually. For motion QA exercise both directions, direct entry without history, errors, double taps, focused inputs and reduced motion on each platform. Verify direct entry separately for Values, Starter, Blocked and Safety.

<details>
<summary>Source inventory relative to apps/mobile</summary>

<!-- generated transition inventory -->

```text
app/(auth)/_layout.tsx  Stack screenLayout={screenLayout}
app/(auth)/_layout.tsx  Stack.Screen#0 name="welcome"
app/(auth)/_layout.tsx  Stack.Screen#1 name="register"
app/(auth)/_layout.tsx  Stack.Screen#2 name="verify-phone"
app/(auth)/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_right'
app/(auth)/_layout.tsx  animationDuration: DS_MOTION.duration.standard
app/(auth)/_layout.tsx  animationTypeForReplace: 'pop'
app/(auth)/_layout.tsx  entry
app/(auth)/register.tsx  AppleAuthenticationButton testID="register-apple" onPress={() => void runProvider('apple')}
app/(auth)/register.tsx  DsBackButton testID="register-back" onPress={handleBack}
app/(auth)/register.tsx  DsMotionPressable testID="register-switch-mode" onPress={handleSwitchMode}
app/(auth)/register.tsx  DsPillButton disabled={!e164 || (busy !== null && busy !== 'phone')} loading={busy === 'phone'} testID="register-send-code" onPress={() => void handleSendCode()}
app/(auth)/register.tsx  DsPillButton disabled={busy !== null && busy !== 'google'} loading={busy === 'google'} testID="register-google" onPress={() => void runProvider('google')}
app/(auth)/register.tsx  DsStateFade enter
app/(auth)/register.tsx  DsStateFade enter stateKey={busy === 'apple'}
app/(auth)/register.tsx  DsStateFade enter testID="register-error-motion" stateKey={errorCode}
app/(auth)/register.tsx  DsStateFade stateKey={isLogin}
app/(auth)/register.tsx  DsStateFade testID="register-heading-motion" stateKey={isLogin}
app/(auth)/register.tsx  DsStateFade testID="register-send-code-motion" stateKey={Boolean(e164)}
app/(auth)/register.tsx  PhoneField testID="register-phone-input" onChangeText={(next) => { setErrorCode(null); setPhone(formatBR(next)); }}
app/(auth)/register.tsx  backend.signInWithApple()
app/(auth)/register.tsx  backend.signInWithGoogle()
app/(auth)/register.tsx  backend.startPhoneSignIn(e164)
app/(auth)/register.tsx  entry
app/(auth)/register.tsx  router.back()
app/(auth)/register.tsx  router.canGoBack()
app/(auth)/register.tsx  router.push({ pathname: '/verify-phone', params: { phone: e164 } })
app/(auth)/register.tsx  router.replace('/welcome')
app/(auth)/register.tsx  router.setParams({ mode: isLogin ? 'signup' : 'login' })
app/(auth)/verify-phone.tsx  CodeField testID="verify-code-input" onChangeText={handleChange}
app/(auth)/verify-phone.tsx  DsBackButton testID="verify-back" onPress={goBackToRegister}
app/(auth)/verify-phone.tsx  DsMotionPressable testID="verify-edit" onPress={goBackToRegister}
app/(auth)/verify-phone.tsx  DsPillButton disabled={code.length !== CODE_LENGTH} loading={busy === 'verify'} testID="verify-submit" onPress={() => void confirm(code)}
app/(auth)/verify-phone.tsx  DsPillButton loading={busy === 'resend'} testID="verify-resend" onPress={() => void handleResend()}
app/(auth)/verify-phone.tsx  DsStateFade enter testID="verify-error-motion" stateKey={errorCode}
app/(auth)/verify-phone.tsx  DsStateFade testID="verify-resend-motion" stateKey={countingDown}
app/(auth)/verify-phone.tsx  Redirect href="/register"
app/(auth)/verify-phone.tsx  backend.confirmPhoneCode(digits)
app/(auth)/verify-phone.tsx  backend.startPhoneSignIn(phone)
app/(auth)/verify-phone.tsx  entry
app/(auth)/verify-phone.tsx  router.back()
app/(auth)/verify-phone.tsx  router.canGoBack()
app/(auth)/verify-phone.tsx  router.replace('/register')
app/(auth)/welcome.tsx  DsMotionView testID="welcome-story-motion" variant="slide"
app/(auth)/welcome.tsx  DsPillButton testID="welcome-cta-login" onPress={handleLogin}
app/(auth)/welcome.tsx  DsPillButton testID="welcome-cta-start" onPress={handleStart}
app/(auth)/welcome.tsx  entry
app/(auth)/welcome.tsx  router.push('/register')
app/(auth)/welcome.tsx  router.push({ pathname: '/register', params: { mode: 'login' } })
app/(onboarding)/_layout.tsx  Stack screenLayout={screenLayout}
app/(onboarding)/_layout.tsx  Stack.Screen#0 name="vibe"
app/(onboarding)/_layout.tsx  Stack.Screen#1 name="values"
app/(onboarding)/_layout.tsx  Stack.Screen#2 name="starter"
app/(onboarding)/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_right'
app/(onboarding)/_layout.tsx  animationDuration: DS_MOTION.duration.standard
app/(onboarding)/_layout.tsx  animationTypeForReplace: 'pop'
app/(onboarding)/_layout.tsx  entry
app/(onboarding)/starter.tsx  DsChip disabled={saving} testID={`prompt-${id}`} onPress={() => draft.setPromptId(id)}
app/(onboarding)/starter.tsx  DsPillButton disabled={!canFinish(draft)} loading={saving} testID="starter-finish" onPress={() => { void handleFinish(); }}
app/(onboarding)/starter.tsx  DsStateFade enter testID="onboarding-error-motion" stateKey={failed}
app/(onboarding)/starter.tsx  DsStateFade testID="starter-prompt-motion" stateKey={draft.promptId}
app/(onboarding)/starter.tsx  DsSwitch disabled={saving} testID="starter-consent-toggle" onValueChange={draft.setSensitiveDataConsent}
app/(onboarding)/starter.tsx  ExternalLink testID="starter-consent-privacy" href={LEGAL_URLS.privacy}
app/(onboarding)/starter.tsx  OnboardingScreen testID="onboarding-starter" onBack={ saving ? undefined : () => (router.canGoBack() ? router.back() : router.replace('/values')) }
app/(onboarding)/starter.tsx  TextInput editable={!saving} testID="starter-answer" onChangeText={draft.setPromptAnswer}
app/(onboarding)/starter.tsx  entry
app/(onboarding)/starter.tsx  router.back()
app/(onboarding)/starter.tsx  router.canGoBack()
app/(onboarding)/starter.tsx  router.replace('/values')
app/(onboarding)/values.tsx  DsChip disabled={atMax && !draft.values.includes(id)} testID={`value-${id}`} onPress={() => draft.toggleValue(id)}
app/(onboarding)/values.tsx  DsPillButton disabled={!canContinue} testID="onboarding-continue" onPress={() => router.push('/starter')}
app/(onboarding)/values.tsx  DsStateFade enter stateKey={atMax}
app/(onboarding)/values.tsx  DsStateFade testID="values-count-motion" stateKey={count}
app/(onboarding)/values.tsx  OnboardingScreen testID="onboarding-values" onBack={() => (router.canGoBack() ? router.back() : router.replace('/vibe'))}
app/(onboarding)/values.tsx  OnboardingStepper onChange={draft.setSharedPassionWeight}
app/(onboarding)/values.tsx  entry
app/(onboarding)/values.tsx  router.back()
app/(onboarding)/values.tsx  router.canGoBack()
app/(onboarding)/values.tsx  router.push('/starter')
app/(onboarding)/values.tsx  router.replace('/vibe')
app/(onboarding)/vibe.tsx  DsChip testID={`looking-for-${option}`} onPress={() => draft.setLookingFor(option)}
app/(onboarding)/vibe.tsx  DsChip testID={`union-${union}`} onPress={() => draft.setUnion(union)}
app/(onboarding)/vibe.tsx  DsMotionPressable testID="onboarding-photo-remove" onPress={() => { setPhotoError(false); draft.setPhotoUri(null); }}
app/(onboarding)/vibe.tsx  DsPillButton disabled={!canContinue} testID="onboarding-continue" onPress={handleContinue}
app/(onboarding)/vibe.tsx  DsPillButton testID="onboarding-photo-pick" onPress={() => { void handlePickPhoto(); }}
app/(onboarding)/vibe.tsx  DsSelectCard testID={`vibe-${vibe}`} onPress={() => draft.setVibe(vibe)}
app/(onboarding)/vibe.tsx  DsStateFade enter
app/(onboarding)/vibe.tsx  DsStateFade enter stateKey={draft.unionMember}
app/(onboarding)/vibe.tsx  DsStateFade enter testID="onboarding-photo-error-motion" stateKey={photoError}
app/(onboarding)/vibe.tsx  DsStateFade testID="onboarding-photo-motion" stateKey={draft.photoUri}
app/(onboarding)/vibe.tsx  DsStateFade testID="union-row-motion" stateKey={draft.unionMember ? (unionHint ?? true) : false}
app/(onboarding)/vibe.tsx  DsSwitch testID="union-toggle" onValueChange={draft.setUnionMember}
app/(onboarding)/vibe.tsx  DsTextField testID="onboarding-birthday" onBlur={() => setBirthdayTouched(true)} onChangeText={draft.setBirthDateInput}
app/(onboarding)/vibe.tsx  DsTextField testID="onboarding-name" onBlur={() => setNameTouched(true)} onChangeText={draft.setDisplayName}
app/(onboarding)/vibe.tsx  entry
app/(onboarding)/vibe.tsx  router.push('/values')
app/(tabs)/_layout.tsx  Tabs screenLayout={tabContent}
app/(tabs)/_layout.tsx  Tabs.Screen#0 name="discover"
app/(tabs)/_layout.tsx  Tabs.Screen#1 name="matches"
app/(tabs)/_layout.tsx  Tabs.Screen#2 name="profile"
app/(tabs)/_layout.tsx  animation: 'timing'
app/(tabs)/_layout.tsx  animation: reduceMotion ? 'none' : 'shift'
app/(tabs)/_layout.tsx  entry
app/(tabs)/_layout.tsx  sceneStyleInterpolator: ({ current }) => ({ sceneStyle: { transform: [ { translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-width, 0, width], extrapolate: 'clamp', }), }, ], }, })
app/(tabs)/_layout.tsx  tabBarButton: HapticTab
app/(tabs)/_layout.tsx  transitionSpec: { animation: 'timing', config: { duration: reduceMotion ? 0 : DS_MOTION.duration.standard, easing: Easing.bezier(...DS_MOTION.easing.slide), }, }
app/(tabs)/discover.tsx  DiscoveryFilterPanel onApply={applyFilters} onCancel={() => setFiltersOpen(false)}
app/(tabs)/discover.tsx  DsEmptyState onAction={ hasFilteredEmpty ? () => applyFilters({ ...DEFAULT_DISCOVERY_FILTERS }) : reload }
app/(tabs)/discover.tsx  DsMotionPressable testID="discover-report" onPress={() => router.push(`/safety/${displayedCandidate.id}?context=profile`)}
app/(tabs)/discover.tsx  DsPillButton disabled={actionPending} testID="discover-filters-open" onPress={() => setFiltersOpen(true)}
app/(tabs)/discover.tsx  DsPillButton disabled={actionPending} testID="discover-like" onPress={() => void likeAndMaybeMatch(displayedCandidate)}
app/(tabs)/discover.tsx  DsPillButton disabled={actionPending} testID="discover-pass" onPress={() => void passCandidate(displayedCandidate)}
app/(tabs)/discover.tsx  DsPillButton testID="discover-retry" onPress={reload}
app/(tabs)/discover.tsx  DsScreen testID="discover-screen" scrollResetKey={filtersOpen ? 'filters' : displayedCandidate?.id} transitionKey={ filtersOpen ? 'filters' : isLoading ? 'loading' : status === 'error' ? 'error' : !displayedCandidate ? 'empty' : failedId ? 'failed' : 'deck' }
app/(tabs)/discover.tsx  entry
app/(tabs)/discover.tsx  router.push(`/match/${result.matchId}?celebrate=1`)
app/(tabs)/discover.tsx  router.push(`/safety/${displayedCandidate.id}?context=profile`)
app/(tabs)/matches.tsx  DsEmptyState testID="matches-empty" onAction={() => router.navigate('/discover')}
app/(tabs)/matches.tsx  DsMotionPressable testID={`match-row-${match.id}`} onPress={onPress}
app/(tabs)/matches.tsx  DsMotionView variant="fade" testID={`match-row-motion-${match.id}`}
app/(tabs)/matches.tsx  DsPillButton testID="matches-retry" onPress={() => { if (blockStatus === 'error') void refresh(); retry(); }}
app/(tabs)/matches.tsx  DsScreen testID="matches-screen" transitionKey={ status !== 'ready' ? status : visibleMatches.length ? JSON.stringify(hiddenRows) : 'empty' }
app/(tabs)/matches.tsx  MatchRow onPress={() => router.push(`/chat/${match.id}`)}
app/(tabs)/matches.tsx  entry
app/(tabs)/matches.tsx  router.navigate('/discover')
app/(tabs)/matches.tsx  router.push(`/chat/${match.id}`)
app/(tabs)/profile.tsx  DsMotionPressable disabled={photoBusy || editingUid === uid} testID="profile-photo-remove" onPress={() => void savePhoto(null)}
app/(tabs)/profile.tsx  DsPillButton disabled={deleting} loading={deleting} testID="profile-delete-confirm" onPress={() => void deleteAccount()}
app/(tabs)/profile.tsx  DsPillButton disabled={deleting} testID="profile-delete-cancel" onPress={cancelDelete}
app/(tabs)/profile.tsx  DsPillButton disabled={photoBusy || editingUid === uid} testID="profile-photo-change" onPress={() => void choosePhoto()}
app/(tabs)/profile.tsx  DsPillButton loading={signingOut} testID="profile-sign-out" onPress={() => void signOut()}
app/(tabs)/profile.tsx  DsPillButton testID="gam-wallet-link" onPress={() => router.push('/cravos')}
app/(tabs)/profile.tsx  DsPillButton testID="profile-blocked" onPress={() => router.push('/blocked')}
app/(tabs)/profile.tsx  DsPillButton testID="profile-delete-account" onPress={openDeletePanel}
app/(tabs)/profile.tsx  DsPillButton testID="profile-edit" disabled={photoBusy || deleting} onPress={() => setEditingUid(uid ?? null)}
app/(tabs)/profile.tsx  DsScreen testID="profile-screen" transitionKey={profile ? (editingUid === uid ? 'editing' : 'view') : 'missing'}
app/(tabs)/profile.tsx  DsStateFade active={isFocused} enter stateKey={signOutError}
app/(tabs)/profile.tsx  DsStateFade active={isFocused} stateKey={cravosMember?.balance}
app/(tabs)/profile.tsx  DsStateFade active={isFocused} testID="profile-photo-motion" stateKey={profile.photoPath}
app/(tabs)/profile.tsx  DsStateFade active={isFocused} testID={confirmingDelete ? 'profile-delete-motion' : undefined} stateKey={confirmingDelete}
app/(tabs)/profile.tsx  DsStateFade enter active={isFocused} stateKey={photoBusy}
app/(tabs)/profile.tsx  DsStateFade enter active={isFocused} testID="profile-delete-error-motion" stateKey={deleteError}
app/(tabs)/profile.tsx  DsStateFade enter active={isFocused} testID="profile-delete-reauth-motion" stateKey={needsReauth}
app/(tabs)/profile.tsx  DsStateFade enter active={isFocused} testID="profile-photo-error-motion" stateKey={photoError}
app/(tabs)/profile.tsx  ProfileEditor onClose={() => setEditingUid(null)}
app/(tabs)/profile.tsx  entry
app/(tabs)/profile.tsx  router.push('/blocked')
app/(tabs)/profile.tsx  router.push('/cravos')
app/+html.tsx  entry
app/_layout.tsx  DsStateFade enter
app/_layout.tsx  DsStateFade enter
app/_layout.tsx  DsStateFade enter
app/_layout.tsx  DsStateFade enter stateKey={status}
app/_layout.tsx  Stack screenLayout={screenLayout}
app/_layout.tsx  Stack.Protected guard={status === 'needsOnboarding'}
app/_layout.tsx  Stack.Protected guard={status === 'ready'}
app/_layout.tsx  Stack.Protected guard={status === 'signedOut'}
app/_layout.tsx  Stack.Screen#0 name="index"
app/_layout.tsx  Stack.Screen#1 name="(auth)"
app/_layout.tsx  Stack.Screen#2 name="(onboarding)"
app/_layout.tsx  Stack.Screen#3 name="(tabs)"
app/_layout.tsx  Stack.Screen#4 name="match/[id]"
app/_layout.tsx  Stack.Screen#5 name="chat/[id]"
app/_layout.tsx  Stack.Screen#6 name="cravos"
app/_layout.tsx  Stack.Screen#7 name="conquista/[id]"
app/_layout.tsx  Stack.Screen#8 name="blocked"
app/_layout.tsx  Stack.Screen#9 name="safety/[uid]"
app/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_bottom'
app/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_bottom'
app/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_bottom'
app/_layout.tsx  animation: reduceMotion ? 'none' : 'slide_from_right'
app/_layout.tsx  animationDuration: DS_MOTION.duration.standard
app/_layout.tsx  animationTypeForReplace: 'pop'
app/_layout.tsx  entry
app/_layout.tsx  presentation: 'fullScreenModal'
app/_layout.tsx  presentation: 'modal'
app/_layout.tsx  presentation: 'modal'
app/blocked.tsx  BlockedRow onCancel={() => { setErrorCode(null); setConfirmingId(null); }} onConfirm={() => void unblock(person.id)} onStart={() => { setErrorCode(null); setConfirmingId(person.id); }}
app/blocked.tsx  DsBackButton testID="blocked-back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
app/blocked.tsx  DsPillButton disabled={busy} loading={busy} testID={`blocked-unblock-confirm-${person.id}`} onPress={onConfirm}
app/blocked.tsx  DsPillButton disabled={busy} testID={`blocked-unblock-${person.id}`} onPress={onStart}
app/blocked.tsx  DsPillButton disabled={busy} testID={`blocked-unblock-cancel-${person.id}`} onPress={onCancel}
app/blocked.tsx  DsPillButton testID="blocked-retry" onPress={() => { setLoadFailed(false); setAttempt((value) => value + 1); }}
app/blocked.tsx  DsScreen testID="blocked-screen" transitionKey={loadFailed ? 'failed' : (people?.length ?? 'loading')}
app/blocked.tsx  DsStateFade testID={confirming ? `blocked-unblock-motion-${person.id}` : undefined} stateKey={confirming ? (errorCode ?? 'confirm') : 'idle'}
app/blocked.tsx  entry
app/blocked.tsx  router.back()
app/blocked.tsx  router.canGoBack()
app/blocked.tsx  router.replace('/profile')
app/chat/[id].tsx  DsBackButton testID="chat-back" onPress={() => router.canGoBack?.() === false ? router.replace('/matches') : router.back() }
app/chat/[id].tsx  DsMotionView variant="fade" testID={`chat-message-motion-${message.id}`}
app/chat/[id].tsx  DsPillButton disabled={!canSend} loading={sending} testID="chat-send" onPress={() => { void send(); }}
app/chat/[id].tsx  DsPillButton disabled={loadingEarlier} loading={loadingEarlier} testID="chat-load-earlier" onPress={() => void loadEarlier()}
app/chat/[id].tsx  DsPillButton testID="chat-retry" onPress={() => { if (blockStatus === 'error') void refresh(); retry(); }}
app/chat/[id].tsx  DsPillButton testID="chat-safety" onPress={() => router.push(`/safety/${other.id}?context=chat&match=${match.id}`)}
app/chat/[id].tsx  DsScreen testID="chat-screen" transitionKey={status === 'ready' ? (closed ? 'closed' : 'open') : status}
app/chat/[id].tsx  DsStateFade enter
app/chat/[id].tsx  DsStateFade enter
app/chat/[id].tsx  ScrollView testID="chat-messages" onContentSizeChange={(_width, height) => { const action = chatScrollAction({ height, intent: scrollIntent.current, offset: scrollOffset.current, previousHeight: contentHeight.current, }); // One change of the message list consumes one intent. scrollIntent.current = 'none'; contentHeight.current = height; if (action.kind === 'latest') { // Newest message visible on load, on arrival and after sending. scrollRef.current?.scrollToEnd({ animated: false }); } else if (action.kind === 'anchor') { // Older messages prepended above: keep what is on screen where it is. scrollRef.current?.scrollTo({ y: action.y, animated: false }); } }} onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
app/chat/[id].tsx  TextInput testID="chat-input" onChangeText={(value) => { setSendFailed(false); setDraft(value); }}
app/chat/[id].tsx  entry
app/chat/[id].tsx  router.back()
app/chat/[id].tsx  router.canGoBack?.()
app/chat/[id].tsx  router.push(`/safety/${other.id}?context=chat&match=${match.id}`)
app/chat/[id].tsx  router.replace('/matches')
app/conquista/[id].tsx  DsScreen testID="gam-celebration" transitionKey={event.id}
app/conquista/[id].tsx  Redirect href="/matches"
app/conquista/[id].tsx  entry
app/conquista/[id].tsx  router.back()
app/conquista/[id].tsx  router.canGoBack()
app/conquista/[id].tsx  router.replace('/matches')
app/cravos.tsx  DsMotionPressable testID={`gam-achievement-${definition.id}`} onPress={() => { setSelected(definition.id); setReplay(false); }}
app/cravos.tsx  DsPillButton disabled onPress={() => {}}
app/cravos.tsx  DsPillButton onPress={() => router.push({ pathname: '/conquista/[id]', params: { id: event.id } }) }
app/cravos.tsx  DsPillButton onPress={() => { setReplay(true); for (const event of celebrations) { if (event.achievementId === selected) void client.markSeen(uid, event.id).catch(() => {}); } }}
app/cravos.tsx  DsPillButton onPress={close}
app/cravos.tsx  DsPillButton onPress={retry}
app/cravos.tsx  DsScreen testID="gam-wallet" transitionKey={ loading ? 'loading' : error ? 'error' : [ offline, member === null, (member?.balance ?? 0) < 0, member?.levelId, member?.quest.questId, member?.quest.progress, member?.quest.target, celebrations .filter((event) => event.kind === 'fullscreen') .map((event) => event.id) .join(','), ledger.map((entry) => entry.id).join(','), flags.gam_redemption, achievements.map((badge) => badge.id + badge.status + badge.tier).join(','), ].join('|') }
app/cravos.tsx  DsSheet visible={selected !== null} testID="gam-achievement-detail" onClose={closeAchievement}
app/cravos.tsx  DsStateFade active={selected !== null} stateKey={replay}
app/cravos.tsx  Redirect href="/profile"
app/cravos.tsx  entry
app/cravos.tsx  router.back()
app/cravos.tsx  router.canGoBack()
app/cravos.tsx  router.push({ pathname: '/conquista/[id]', params: { id: event.id } })
app/cravos.tsx  router.replace('/profile')
app/index.tsx  Redirect href="/discover"
app/index.tsx  Redirect href="/vibe"
app/index.tsx  Redirect href="/welcome"
app/index.tsx  entry
app/match/[id].tsx  DsPillButton testID="match-keep-swiping" onPress={keepSwiping}
app/match/[id].tsx  DsPillButton testID="match-keep-swiping" onPress={keepSwiping}
app/match/[id].tsx  DsPillButton testID="match-keep-swiping" onPress={keepSwiping}
app/match/[id].tsx  DsPillButton testID="match-retry" onPress={() => { if (blockStatus === 'error') refresh(); setAttempt((value) => value + 1); }}
app/match/[id].tsx  DsPillButton testID="match-send-message" onPress={() => router.replace(`/chat/${match.id}`)}
app/match/[id].tsx  DsScreen testID="match-screen" transitionKey={ status === 'ready' && (celebrate === '1' || celebratingMatchId === id) ? 'loading' : status }
app/match/[id].tsx  entry
app/match/[id].tsx  navigation.addListener('transitionEnd', (event) => { if (!event.data.closing) setSettledMatchId(id); })
app/match/[id].tsx  navigation.getState()
app/match/[id].tsx  router.back()
app/match/[id].tsx  router.canGoBack()
app/match/[id].tsx  router.replace('/discover')
app/match/[id].tsx  router.replace(`/chat/${match.id}`)
app/match/[id].tsx  router.setParams({ celebrate: undefined })
app/match/[id].tsx  router.setParams({ celebrate: undefined })
app/safety/[uid].tsx  DsBackButton testID="safety-close" onPress={close}
app/safety/[uid].tsx  DsChip disabled={busy !== null} testID={`report-reason-${id}`} onPress={() => setReason(id)}
app/safety/[uid].tsx  DsPillButton disabled={!reason || busy !== null} loading={busy === 'report'} testID="report-submit" onPress={() => void report()}
app/safety/[uid].tsx  DsPillButton disabled={busy !== null} loading={busy === 'block'} testID="safety-block-confirm" onPress={() => void block()}
app/safety/[uid].tsx  DsPillButton disabled={busy !== null} testID="safety-block" onPress={() => setConfirmingBlock(true)}
app/safety/[uid].tsx  DsPillButton disabled={busy !== null} testID="safety-block-cancel" onPress={() => { setConfirmingBlock(false); if (failedAction === 'block') setErrorCode(null); }}
app/safety/[uid].tsx  DsStateFade active={isFocused} stateKey={name}
app/safety/[uid].tsx  DsStateFade active={isFocused} testID={confirmingBlock ? 'safety-block-confirm-motion' : undefined} stateKey={confirmingBlock}
app/safety/[uid].tsx  DsStateFade enter active={isFocused} testID="safety-error-motion" stateKey={errorCode}
app/safety/[uid].tsx  TextInput editable={busy === null} testID="report-details" onChangeText={setDetails}
app/safety/[uid].tsx  entry
app/safety/[uid].tsx  router.back()
app/safety/[uid].tsx  router.canGoBack()
app/safety/[uid].tsx  router.dismissTo('/matches')
app/safety/[uid].tsx  router.replace(context === 'chat' ? '/matches' : '/discover')
components/ds/motion/DsMotionPressable.tsx  AnimatedPressable disabled={disabled} onPressIn={handlePressIn} onPressOut={handlePressOut}
components/ds/motion/DsMotionPressable.tsx  useStateOpacity( [state?.selected, state?.busy, state?.checked, state?.expanded, Boolean(disabled)].join('/'), )
components/ds/motion/DsStateFade.tsx  useStateOpacity(stateKey, active, enter)
components/ds/motion/RouteMotion.tsx  navigation.getState()
components/ds/primitives/DsAvatar.tsx  Image testID={testID ? `${testID}-image` : undefined} onError={() => { if (currentIdentity.current !== photoIdentity) return; setFailedIdentity(photoIdentity); if (reduceMotion) { fallbackProgress.value = 1; } else { fallbackProgress.value = 0; fallbackProgress.value = withTiming(1, { duration: DS_MOTION.duration.fast, easing: Easing.out(Easing.cubic), }); } }}
components/ds/primitives/DsAvatar.tsx  View testID={testID} onLayout={(event) => setMeasuredWidth(event.nativeEvent.layout.width)}
components/ds/primitives/DsBackButton.tsx  DsMotionPressable testID={testID} onPress={onPress}
components/ds/primitives/DsChip.tsx  DsMotionPressable disabled={disabled} testID={testID} onPress={onPress}
components/ds/primitives/DsChip.tsx  DsMotionView testID={testID ? `${testID}-selected-motion` : undefined} variant="fade"
components/ds/primitives/DsConfetti.tsx  View testID={testID} onLayout={onLayout}
components/ds/primitives/DsEmptyState.tsx  DsPillButton testID={actionTestID} onPress={onAction}
components/ds/primitives/DsIconButton.tsx  DsMotionPressable testID={testID} onPress={onPress}
components/ds/primitives/DsListRow.tsx  DsMotionPressable disabled={disabled} testID={testID} onPress={onPress}
components/ds/primitives/DsListRow.tsx  View onLayout={(event) => setLeadingWidth(event.nativeEvent.layout.width)}
components/ds/primitives/DsNotice.tsx  DsMotionPressable testID={testID ? `${testID}-close` : undefined} onPress={() => { onClose(); setSelfClosing(true); }}
components/ds/primitives/DsNotice.tsx  DsMotionView testID={testID ? `${testID}-motion` : undefined} variant="fade"
components/ds/primitives/DsPillButton.tsx  DsMotionPressable disabled={disabled || loading} testID={testID} onPress={onPress}
components/ds/primitives/DsRewardToast.tsx  DsNotice testID={testID} onClose={onClose} onDismiss={onDismiss} onExitComplete={onExitComplete}
components/ds/primitives/DsScreen.tsx  DsStateFade testID={props.testID && props.testID + '.fade'} stateKey={transitionKey}
components/ds/primitives/DsScreen.tsx  View testID={testID ? `${testID}.keyboardSpacer` : undefined} onLayout={keyboard.onSpacerLayout}
components/ds/primitives/DsScreen.tsx  onLayout: scrollViewProps.onLayout
components/ds/primitives/DsScreen.tsx  onScroll: scrollViewProps.onScroll
components/ds/primitives/DsSectionHeader.tsx  DsMotionPressable testID={action.testID} onPress={action.onPress}
components/ds/primitives/DsSelectCard.tsx  DsMotionPressable disabled={disabled} testID={testID} onPress={onPress}
components/ds/primitives/DsSelectCard.tsx  DsMotionView testID={testID ? `${testID}-selected-motion` : undefined} variant="fade"
components/ds/primitives/DsSheet.tsx  DsIconButton testID={testID ? `${testID}-close` : undefined} onPress={requestClose}
components/ds/primitives/DsSheet.tsx  Modal testID={testID ? `${testID}-modal` : undefined} animationType="none" onRequestClose={requestClose}
components/ds/primitives/DsSheet.tsx  Pressable testID={testID ? `${testID}-scrim` : undefined} onPress={requestClose}
components/ds/primitives/DsStepProgress.tsx  DsBackButton testID={backTestID} onPress={onBack}
components/ds/primitives/DsSwitch.tsx  DsMotionPressable disabled={disabled} testID={testID} onPress={() => onValueChange(!value)}
components/ds/primitives/DsTextField.tsx  DsStateFade testID={testID && testID + '.fade'} stateKey={errorText}
components/ds/primitives/DsTextField.tsx  TextInput editable={editable} testID={testID} onBlur={(event) => { setFocus(false); onBlur?.(event); }} onChangeText={onChangeText} onFocus={(event) => { setFocus(true); onFocus?.(event); }}
components/ds/primitives/useDsKeyboard.ts  onLayout: handleLayout
components/ds/primitives/useDsKeyboard.ts  onScroll: handleScroll
components/ds/primitives/useDsKeyboard.ts  onSpacerLayout: revealPending
components/external-link.tsx  Link href={href} onPress={async (event) => { if (process.env.EXPO_OS !== 'web') { // Prevent the default behavior of linking to the default browser on native. event.preventDefault(); // Open the link in an in-app browser. await openBrowserAsync(href, { presentationStyle: WebBrowserPresentationStyle.AUTOMATIC, }); } }}
components/external-link.tsx  openBrowserAsync(href, { presentationStyle: WebBrowserPresentationStyle.AUTOMATIC, })
components/haptic-tab-button.tsx  AnimatedPlatformPressable disabled={disabled} onPressIn={(ev) => { if (!disabled && process.env.EXPO_OS === 'ios') { // Add a soft haptic feedback when pressing down on the tabs. void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } animateScale(0.96); props.onPressIn?.(ev); }} onPressOut={(ev) => { animateScale(1); props.onPressOut?.(ev); }}
features/auth/components/LegalDrafts.tsx  DsPillButton testID={'draft-' + doc} onPress={() => setSelected(doc)}
features/auth/components/LegalDrafts.tsx  DsSheet visible={selected !== null} testID="legal-sheet" onClose={() => setSelected(null)}
features/auth/components/LegalLinks.tsx  ExternalLink testID={`${screen}-${key}`} href={urls[key]}
features/auth/components/code-field.tsx  DsMotionView testID={testID ? `${testID}.complete-motion` : undefined} variant="fade"
features/auth/components/code-field.tsx  TextInput testID={testID} onBlur={() => updateFocus(false)} onChangeText={onChangeText} onFocus={() => updateFocus(true)}
features/auth/components/phone-field.tsx  DsTextField testID={testID} onChangeText={onChangeText}
features/auth/pilot-access-view.tsx  DsPillButton loading={pending === 'delete'} testID="pilot-delete-confirm" onPress={() => void run('delete')}
features/auth/pilot-access-view.tsx  DsPillButton loading={pending === 'signOut'} testID="pilot-sign-out" onPress={() => void run('signOut')}
features/auth/pilot-access-view.tsx  DsPillButton testID="pilot-delete" onPress={() => { setFailure(null); setConfirming(true); }}
features/auth/pilot-access-view.tsx  DsPillButton testID="pilot-delete-cancel" onPress={() => setConfirming(false)}
features/auth/pilot-access-view.tsx  DsStateFade enter stateKey={failure}
features/auth/pilot-access-view.tsx  DsStateFade testID="pilot-delete-motion" stateKey={confirming}
features/auth/session-error-view.tsx  DsPillButton disabled={exit === 'busy'} testID="session-error-retry" onPress={retry}
features/auth/session-error-view.tsx  DsPillButton loading={exit === 'busy'} testID="session-error-sign-out" onPress={() => void signOut()}
features/auth/session-error-view.tsx  DsScreen testID="session-error" transitionKey={retryCount + '/' + (exit === 'failed')}
features/discovery/DiscoveryFilterPanel.tsx  DsPillButton disabled={busy} testID="discover-filter-vibe-any" onPress={() => setVibe(null)}
features/discovery/DiscoveryFilterPanel.tsx  DsPillButton disabled={busy} testID="discover-filters-apply" onPress={apply}
features/discovery/DiscoveryFilterPanel.tsx  DsPillButton disabled={busy} testID="discover-filters-reset" onPress={() => onApply({ ...DEFAULT_DISCOVERY_FILTERS })}
features/discovery/DiscoveryFilterPanel.tsx  DsPillButton disabled={busy} testID={`discover-filter-vibe-${choice}`} onPress={() => setVibe(choice)}
features/discovery/DiscoveryFilterPanel.tsx  DsPillButton testID="discover-filters-cancel" onPress={onCancel}
features/discovery/DiscoveryFilterPanel.tsx  DsStateFade active={active} testID="discover-filters-panel" stateKey={invalid}
features/discovery/DiscoveryFilterPanel.tsx  TextInput editable={!busy} testID="discover-filter-max-age" onChangeText={setMaxAge}
features/discovery/DiscoveryFilterPanel.tsx  TextInput editable={!busy} testID="discover-filter-min-age" onChangeText={setMinAge}
features/gamification/BadgeMoment.tsx  DsPillButton onPress={close}
features/gamification/CelebrationBridge.tsx  DsNotice testID="gam-update-toast" onDismiss={close}
features/gamification/CelebrationBridge.tsx  DsRewardToast testID="gam-points-toast" onDismiss={close}
features/gamification/CelebrationBridge.tsx  onClose: close
features/gamification/CelebrationBridge.tsx  onExitComplete: finish
features/gamification/CelebrationBridge.tsx  router.push({ pathname: '/conquista/[id]', params: { id: full.id } })
features/gamification/ProgramSettings.tsx  DsPillButton disabled={busy} testID={pauseOnly ? 'gam-streak-pause' : 'gam-opt-out'} onPress={() => { void change(next); }}
features/gamification/ProgramSettings.tsx  DsStateFade stateKey={error ? 'error' : label}
features/gamification/RedemptionCatalog.tsx  DsPillButton disabled={balance < item.priceCravos || item.stock === 0} testID={`gam-redeem-${item.id}`} onPress={() => { setError(false); setSelected(item); }}
features/gamification/RedemptionCatalog.tsx  DsPillButton disabled={busy} testID="gam-redeem-confirm" onPress={() => { void redeem(); }}
features/gamification/RedemptionCatalog.tsx  DsPillButton onPress={close}
features/gamification/RedemptionCatalog.tsx  DsSheet visible={selected !== null} testID="gam-redeem-sheet" onClose={() => { if (!pending.current) close(); }}
features/gamification/RedemptionCatalog.tsx  DsStateFade active={selected !== null} stateKey={result ? 'result' : error ? 'error' : 'confirm'}
features/gamification/RedemptionCatalog.tsx  DsStateFade stateKey={ error && !selected ? 'error' : items.map((item) => item.id + ':' + item.stock).join(',') }
features/gamification/RedemptionCatalog.tsx  DsStateFade stateKey={claims.map((claim) => claim.id + ':' + claim.status).join(',')}
features/gamification/StreakCard.tsx  DsStateFade stateKey={progress + streak.currentWeeks}
features/notifications/ForegroundNotification.tsx  DsNotice testID="notifications-foreground" onExitComplete={onExitComplete ? () => onExitComplete(noticeId) : undefined}
features/notifications/ForegroundNotification.tsx  DsPillButton disabled={closing} testID="notifications-foreground-dismiss" onPress={onDismiss}
features/notifications/ForegroundNotification.tsx  DsPillButton disabled={closing} testID="notifications-foreground-view" onPress={onView}
features/notifications/NotificationSettings.tsx  DsPillButton disabled={busy} loading={busy} testID="notifications-disable" onPress={onDisable}
features/notifications/NotificationSettings.tsx  DsPillButton disabled={busy} loading={busy} testID="notifications-enable" onPress={onEnable}
features/notifications/NotificationSettings.tsx  DsPillButton disabled={busy} loading={busy} testID="notifications-open-settings" onPress={onOpenSettings}
features/notifications/NotificationSettings.tsx  DsPillButton disabled={busy} testID="notifications-disable" onPress={onDisable}
features/notifications/NotificationSettings.tsx  DsStateFade active={motionActive} testID="notifications-settings-motion" stateKey={status === 'error' ? errorAction : status}
features/notifications/PushNotificationBridge.native.tsx  ForegroundNotification onExitComplete={finishExit} onView={() => { if (closingNoticeId.current === notice.id) return; closingNoticeId.current = notice.id; setClosingId(notice.id); void tapRouter.handle(notice); }} onDismiss={() => { closingNoticeId.current = notice.id; setClosingId(notice.id); }}
features/notifications/PushNotificationBridge.native.tsx  router.push({ pathname: '/chat/[id]', params: { id: matchId } })
features/notifications/PushNotificationBridge.native.tsx  router.push({ pathname: '/match/[id]', params: { id: matchId } })
features/notifications/notifications.native.ts  Linking.openSettings()
features/notifications/notifications.native.ts  Notifications.requestPermissionsAsync()
features/notifications/notifications.native.ts  onReady: (uid) => lifecycle.onReady(uid)
features/notifications/notifications.native.ts  onUnavailable: () => lifecycle.onUnavailable()
features/notifications/use-notification-settings.ts  onDisable: disable
features/notifications/use-notification-settings.ts  onEnable: enable
features/notifications/use-notification-settings.ts  onOpenSettings: openSettings
features/onboarding/components/OnboardingScreen.tsx  DsStepProgress testID="onboarding-progress" onBack={onBack}
features/onboarding/components/OnboardingStepper.tsx  DsMotionPressable disabled={!canDecrease} testID="weight-decrease" onPress={() => step(-SHARED_PASSION_STEP)}
features/onboarding/components/OnboardingStepper.tsx  DsMotionPressable disabled={!canIncrease} testID="weight-increase" onPress={() => step(SHARED_PASSION_STEP)}
features/onboarding/components/OnboardingStepper.tsx  DsMotionView testID="weight-value-motion" variant="fade"
features/onboarding/components/OnboardingStepper.tsx  View testID="weight-value" onAccessibilityAction={(event) => { const action = event.nativeEvent.actionName; if (action === 'increment') step(SHARED_PASSION_STEP); if (action === 'decrement') step(-SHARED_PASSION_STEP); }}
features/profile/ProfileEditor.tsx  DsPillButton testID="profile-edit-cancel" disabled={busy} onPress={onClose}
features/profile/ProfileEditor.tsx  DsPillButton testID="profile-edit-save" disabled={busy} loading={busy} onPress={() => void save()}
features/profile/ProfileEditor.tsx  DsPillButton testID="profile-edit-union-none" disabled={busy} onPress={() => setDraft((d) => ({ ...d, unionMember: false, union: null }))}
features/profile/ProfileEditor.tsx  DsPillButton testID={`profile-edit-looking-${lookingFor}`} disabled={busy} onPress={() => setDraft((d) => ({ ...d, lookingFor }))}
features/profile/ProfileEditor.tsx  DsPillButton testID={`profile-edit-prompt-${promptId}`} disabled={busy} onPress={() => setDraft((d) => ({ ...d, promptId }))}
features/profile/ProfileEditor.tsx  DsPillButton testID={`profile-edit-union-${union}`} disabled={busy} onPress={() => setDraft((d) => ({ ...d, unionMember: true, union }))}
features/profile/ProfileEditor.tsx  DsPillButton testID={`profile-edit-value-${value}`} disabled={busy} onPress={() => setDraft((d) => ({ ...d, values: toggleValue(d.values, value) }))}
features/profile/ProfileEditor.tsx  DsPillButton testID={`profile-edit-vibe-${vibe}`} disabled={busy} onPress={() => setDraft((d) => ({ ...d, vibe }))}
features/profile/ProfileEditor.tsx  DsStateFade active={active} testID="profile-editor" stateKey={error}
features/profile/ProfileEditor.tsx  TextInput testID="profile-edit-answer" editable={!busy} onChangeText={(promptAnswer) => setDraft((d) => ({ ...d, promptAnswer }))}
features/profile/ProfileEditor.tsx  TextInput testID="profile-edit-name" editable={!busy} onChangeText={(displayName) => setDraft((d) => ({ ...d, displayName }))}
features/profile/pick-photo.ts  launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [3, 4], quality: 1, })
features/store-rating/RatingBanner.tsx  DsNotice testID="store-rating-banner" onExitComplete={rating.dismiss}
features/store-rating/RatingBanner.tsx  DsPillButton onPress={() => setClosing(true)}
features/store-rating/RatingBanner.tsx  DsPillButton onPress={() => { void review(); }}
features/store-rating/RatingBanner.tsx  Linking.openURL(rating.url)
services/backend/index.ts  onBlockedUids: (uid, listener, onError) => watchBlockLists( (next, fail) => onSnapshot( collection(db, 'users', uid, 'blocks'), { includeMetadataChanges: true }, next, fail, ), (next, fail) => onSnapshot( collection(db, 'blocks', uid, 'by'), { includeMetadataChanges: true }, next, fail, ), (ids) => { for (const id of ids) profiles.delete(id); listener(ids); }, onError, )
services/backend/index.ts  onMatches: (uid, listener, onError) => { // Each snapshot loads profiles; only the latest snapshot's result may reach the screen. let latest = 0; return onSnapshot( query(collection(db, 'matches'), where('users', 'array-contains', uid)), (snapshot: { docs: Snapshot[] }) => { trackMatchProfiles(uid, snapshot.docs); const seq = (latest += 1); void loadMatches(uid, snapshot.docs).then( (matches) => { if (seq === latest) listener(matches); }, () => { if (seq === latest) onError(); }, ); }, () => onError(), ); }
services/backend/index.ts  onMessages: (matchId, listener, onError) => onSnapshot( query( collection(db, 'matches', matchId, 'messages'), orderBy('createdAt', 'asc'), // The newest page, still oldest first. limitToLast(MESSAGE_PAGE_SIZE), ), (snapshot: { docs: Snapshot[] }) => { listener( snapshot.docs.map((message: Snapshot) => { const data = message.data(); return { id: message.id, from: String(data.from), text: String(data.text), // Null while my own server timestamp is pending. createdAt: data.createdAt ? epochMs(data.createdAt) : null, }; }), ); }, () => onError(), )
services/backend/index.web.ts  onBlockedUids: (uid, listener, onError) => watchBlockLists( (next, fail) => onSnapshot( collection(db, 'users', uid, 'blocks'), { includeMetadataChanges: true }, next, fail, ), (next, fail) => onSnapshot( collection(db, 'blocks', uid, 'by'), { includeMetadataChanges: true }, next, fail, ), (ids) => { for (const id of ids) profiles.delete(id); listener(ids); }, onError, )
services/backend/index.web.ts  onMatches: (uid, listener, onError) => { // Each snapshot loads profiles; only the latest snapshot's result may reach the screen. let latest = 0; return onSnapshot( query(collection(db, 'matches'), where('users', 'array-contains', uid)), (snapshot) => { trackMatchProfiles(uid, snapshot.docs); const seq = (latest += 1); void loadMatches(uid, snapshot.docs).then( (matches) => { if (seq === latest) listener(matches); }, () => { if (seq === latest) onError(); }, ); }, () => onError(), ); }
services/backend/index.web.ts  onMessages: (matchId, listener, onError) => onSnapshot( query( collection(db, 'matches', matchId, 'messages'), orderBy('createdAt', 'asc'), // The newest page, still oldest first. limitToLast(MESSAGE_PAGE_SIZE), ), (snapshot) => { listener( snapshot.docs.map((message) => { const data = message.data(); return { id: message.id, from: String(data.from), text: String(data.text), // Null while my own server timestamp is pending. createdAt: data.createdAt ? epochMs(data.createdAt) : null, }; }), ); }, () => onError(), )
services/gamification/index.ts  onUpdate: (next, error) => onConfigUpdate(config, { next, error, complete: error })
services/gamification/index.web.ts  onUpdate: (next, error) => onConfigUpdate(config, { next, error, complete: error })
```

</details>
