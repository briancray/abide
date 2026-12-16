---
'@abide/abide': minor
---

`abide build --ios` writes an iOS app — a window on the web build's `APP_URL`, for iPhone and iPad — and `abide dev --ios` runs it in the iOS Simulator against the dev server, its page inspectable from Safari. `src/ios/lib/` holds its `Info.plist` and entitlements, and its icon is drawn from `/icon.png`. The iOS and visionOS apps now share one shell: a page in either has the badge, `print` and `Notification` it has in the Mac window, shows `alert`, `confirm` and `prompt` as the platform's alerts, and hands links to other schemes and other sites to the system. A device build is signed with the application identifier, team and debugging its provisioning profile grants, so it installs on the device.
