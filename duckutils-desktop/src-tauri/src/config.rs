//! What is fixed when the app is built.

/// Where the API lives (`VITE_API_URL` of the build, see `build.rs`).
pub const API_URL: &str = env!("DUCK_API_URL");

/// The Keychain service everything of the app is stored under.
pub const KEYCHAIN_SERVICE: &str = "com.duckai.desktop";

/// The port of the browser bridge, on 127.0.0.1 only.
pub const BRIDGE_PORT: u16 = 47821;

/// The extension ids that may connect to the bridge: the Web Store's, then the unpacked development build's.
pub const EXTENSION_IDS: [&str; 2] = ["fmpphmckdpfcaiomopjdollfbfcedcep", "klggplicefmehhpbaclogmkejbhompjb"];
