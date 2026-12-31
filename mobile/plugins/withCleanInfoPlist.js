const { withInfoPlist } = require("expo/config-plugins");

/**
 * Expo config plugin that cleans up Info.plist for production builds:
 * - Removes LSMinimumSystemVersion (macOS key, not iOS)
 * - Strips exp+ URL schemes (Expo dev artifact) in production builds
 * - Allows local networking for development builds and disables it in production
 */
const withCleanInfoPlist = (config) => {
  return withInfoPlist(config, (config) => {
    const plist = config.modResults;

    // Remove LSMinimumSystemVersion (macOS key, not iOS)
    delete plist.LSMinimumSystemVersion;

    // Strip exp+ URL schemes in production builds
    const isProduction = process.env.EAS_BUILD_PROFILE === "production";
    if (isProduction && plist.CFBundleURLTypes) {
      plist.CFBundleURLTypes = plist.CFBundleURLTypes
        .map((urlType) => {
          if (urlType.CFBundleURLSchemes) {
            urlType.CFBundleURLSchemes = urlType.CFBundleURLSchemes.filter(
              (scheme) => !scheme.startsWith("exp+")
            );
          }
          return urlType;
        })
        .filter(
          (urlType) =>
            urlType.CFBundleURLSchemes && urlType.CFBundleURLSchemes.length > 0
        );
    }

    // Expo's development client loads the JS bundle from Metro over local HTTP.
    // Keep that available in dev builds while disabling it for production.
    if (plist.NSAppTransportSecurity) {
      plist.NSAppTransportSecurity.NSAllowsLocalNetworking =
        process.env.EAS_BUILD_PROFILE !== "production";
    }

    return config;
  });
};

module.exports = withCleanInfoPlist;
