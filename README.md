# flippercast-sdk

Versioned contracts, validator, packager and simulator for declarative TV apps

Part of [FlipperCast](https://github.com/gl0wa/flippercast), a local-first TV launcher for Flipper Zero. Experimental development, no supported hardware release yet.

## Build plan

1. Pin dependencies and publish reproducible build and validation commands in CI.
2. Exercise bounded declarative packages and input across offline and hybrid modes.
3. Publish sanitized physical results and checksums before claiming device support.

No project backend or telemetry. Keep credentials, captures, personal media and device configuration outside source control. Hybrid uses proprietary Google Cast services. Offline builds must ship local resources.

[Core](https://github.com/gl0wa/flippercast) · [Receiver](https://github.com/gl0wa/flippercast-receiver) · [SDK](https://github.com/gl0wa/flippercast-sdk) · [Apps](https://github.com/gl0wa/flippercast-apps) · [Catalogue](https://github.com/gl0wa/flippercast-catalog) · [Dice](https://github.com/gl0wa/flippercast-dice)

MIT licensed. Third-party components retain their own terms.
