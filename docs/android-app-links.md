# Android invitation App Links deployment checklist

The instructor website and Flutter app intentionally contain no production
domain or signing fingerprint. Before enabling verified links:

1. Choose the public HTTPS host and set that exact host in
   `VITE_PUBLIC_WEBSITE_URL`, backend `ATTENDO_PUBLIC_WEBSITE_URL`, Gradle
   property `attendoInviteHost` (or environment variable `ATTENDO_INVITE_HOST`),
   and Dart define `ATTENDO_INVITE_HOST`.
2. Publish `/.well-known/assetlinks.json` from that host with the released
   Android signing certificate fingerprint. Its statement has this shape:

   ```json
   [{
     "relation": ["delegate_permission/common.handle_all_urls"],
     "target": {
       "namespace": "android_app",
       "package_name": "com.attendo.student",
       "sha256_cert_fingerprints": ["<actual release SHA-256 certificate fingerprint>"]
     }
   }]
   ```

3. Use the Play App Signing fingerprint for Play releases, or the matching
   signing certificate for directly distributed APKs. Do not use a debug
   fingerprint for production.
4. Add the HTTPS website origin to backend `ATTENDO_CORS_ORIGINS` and set
   `VITE_ANDROID_APK_DOWNLOAD_URL` to the actual published APK URL.
5. Verify the association on a release-signed build and test both cold-start
   and already-running app links.

The APK download URL and App Links association are deployment inputs. They are
not configured or published by this code change.
