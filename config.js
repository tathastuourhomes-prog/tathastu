/*
 * TATHASTU — app settings. Fill these in during setup (see the setup guide).
 * This file is used by both the app and its notification worker, so keep the "self." at the start.
 */
self.TATHASTU_CONFIG = {
  // Step 3 of the guide: the Web app URL from Apps Script (ends with /exec)
  API_URL: 'PASTE_YOUR_APPS_SCRIPT_WEB_APP_URL_HERE',

  // Step 5 of the guide (phone notifications). Leave as null to run without push notifications.
  // Paste the "firebaseConfig" object from Firebase → Project settings → Your apps → Web app.
  FIREBASE: null,
  // Firebase → Project settings → Cloud Messaging → Web Push certificates → Key pair
  VAPID_KEY: ''
};
