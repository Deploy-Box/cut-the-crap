const fs = require("fs");
const path = require("path");
const {
  withDangerousMod,
  withInfoPlist,
  withXcodeProject,
} = require("expo/config-plugins");

const withSceneLifecycle = (config) => {
  config = withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      },
    };
    return config;
  });

  config = withDangerousMod(config, ["ios", async (config) => {
    const appDirectory = path.join(config.modRequest.platformProjectRoot, "CutTheCrap");
    const appDelegatePath = path.join(appDirectory, "AppDelegate.swift");
    let appDelegate = fs.readFileSync(appDelegatePath, "utf8");
    const legacyWindowSetup = `    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)`;
    if (appDelegate.includes(legacyWindowSetup)) {
      appDelegate = appDelegate.replace(legacyWindowSetup, "    // The scene delegate creates the window after UIKit connects the scene.");
      fs.writeFileSync(appDelegatePath, appDelegate);
    }

    fs.writeFileSync(path.join(appDirectory, "SceneDelegate.swift"), `import UIKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard
      let windowScene = scene as? UIWindowScene,
      let appDelegate = UIApplication.shared.delegate as? AppDelegate,
      let factory = appDelegate.reactNativeFactory
    else {
      return
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    factory.startReactNative(withModuleName: "main", in: window, launchOptions: nil)
    window.makeKeyAndVisible()
  }
}
`);
    return config;
  }]);

  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    const appTargetEntry = Object.entries(project.pbxNativeTargetSection()).find(
      ([, target]) => target.name === "CutTheCrap"
    );
    const appGroup = project.pbxGroupByName("CutTheCrap");
    const hasSceneDelegate = appGroup?.children?.some((child) => child.comment === "SceneDelegate.swift");
    if (appTargetEntry && appGroup && !hasSceneDelegate) {
      const groupKey = Object.keys(project.hash.project.objects.PBXGroup).find(
        (key) => project.hash.project.objects.PBXGroup[key]?.name === "CutTheCrap"
      );
      const sceneFile = project.addSourceFile("SceneDelegate.swift", { target: appTargetEntry[0] }, groupKey);
      if (sceneFile) {
        const fileReference = project.hash.project.objects.PBXFileReference[sceneFile.fileRef];
        fileReference.path = "CutTheCrap/SceneDelegate.swift";
      }
    }
    return config;
  });
};

module.exports = withSceneLifecycle;
