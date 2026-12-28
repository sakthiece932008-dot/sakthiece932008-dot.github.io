# Portfolio setup

## Google owner login

The separate `admin.html` page uses Firebase Google Authentication and Cloud Firestore. Configure a Firebase web app in `config.js`, enable Google in Authentication, and add `sakthiece932008-dot.github.io` to authorized domains. Create a Firestore database and publish the contents of `firestore.rules` in its Rules tab. The rules restrict writes to the verified Google account `sakthiece932008@gmail.com`.

Photo and certificate changes are saved to Firestore and appear on the portfolio after refresh. They are not commits to GitHub. GitHub Pages hosts the site code. Firebase configuration and rules must be enabled for the live login to work.

## Everyday use (no login needed)
- Photo: replace `assets/images/profile.jpg`
- Certificates: add files to `assets/certificates/` + a line in `certificates.json` (or use the admin panel)
- Resume: paste your Google Drive link in the admin panel (or `resumeDriveUrl` in `config.js`). Drive link must be "Anyone with the link → Viewer". Updating the file in Drive updates the site.

## One-time: enable Google-login admin (free Firebase plan)
1. console.firebase.google.com → Add project.
2. Build → Authentication → Get started → enable **Google**. Under Settings → Authorized domains add `sakthiece932008-dot.github.io`.
3. Build → Firestore Database → Create (production mode). Open **Rules** and paste:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /{document=**} {
      allow read: if true;
      allow write: if request.auth != null
        && request.auth.token.email == "sakthiece932008@gmail.com"
        && request.auth.token.email_verified == true;
    }
  }
}
```
4. Project settings → Your apps → Web (</>) → copy the config values into `config.js` (`apiKey`, `authDomain`, `projectId`, `appId`).
5. Commit. **Double-click (phone: double-tap) your profile picture** on the site. A Google sign-in popup appears; sign in with the owner account and the owner panel opens.

There is no login button or page for visitors. If anyone else double-clicks the picture and signs in with a different Google account, they are signed out immediately and nothing opens. Only the Google account in `adminEmail` (and in the rules above) can change anything.
