const fs = require('node:fs');
const path = require('node:path');

const sourcePath = path.join(
  process.cwd(),
  'node_modules',
  'expo-dev-launcher',
  'ios',
  'ReactDelegateHandler',
  'ExpoDevLauncherAppDelegateSubscriber.swift'
);

if (!fs.existsSync(sourcePath)) {
  process.exit(0);
}

const source = fs.readFileSync(sourcePath, 'utf8');
const crashingGuard = `    guard let window = UIApplication.shared.delegate?.window ?? UIApplication.shared.windows.filter { $0.isKeyWindow }.first else {
      fatalError("Cannot find the keyWindow. Make sure to call \`window.makeKeyAndVisible()\`.")
    }`;
const sceneSafeGuard = `    guard let window = UIApplication.shared.delegate?.window ?? UIApplication.shared.windows.filter { $0.isKeyWindow }.first else {
      // Under UIScene, the key window is created by SceneDelegate after this callback.
      return false
    }`;

if (source.includes(sceneSafeGuard)) {
  process.exit(0);
}
if (!source.includes(crashingGuard)) {
  throw new Error(`Unexpected expo-dev-launcher startup guard in ${sourcePath}`);
}

fs.writeFileSync(sourcePath, source.replace(crashingGuard, sceneSafeGuard));
