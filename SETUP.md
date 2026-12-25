# Turning on shared saves

Do this once, in a browser, at https://console.firebase.google.com (a computer is easier than a phone).
Button names in Firebase change from time to time, so they may differ slightly.

1. **Create a project.** Any name. Google Analytics is not needed. Stay on the free Spark plan.
2. **Create the login.** Open Authentication, choose Get started, then the Sign-in method tab.
   Turn on Email/Password and save. On the Users tab, add one user: this is the household
   login that both phones use. The email can be made up, such as `homestead@example.com`, but then
   a forgotten password cannot be reset by email, so keep it somewhere safe. Use a new, strong password.
   Copy the **User UID** shown next to it.
3. **Create the database.** Open Firestore and create a database: Standard edition, location `europe-west2` (London)
   (it cannot be changed later), production mode.
4. **Set the rules.** On the Firestore Rules tab, replace everything with `firestore.rules`
   from this repository, swap `PASTE-USER-UID-HERE` for the User UID, and publish.
5. **Get the settings.** In Project settings, General, Your apps, add a Web app (no Hosting needed).
   Copy the `firebaseConfig` values into `config.js`:

       window.HOMESTEAD_FIREBASE = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." };

6. **Join the phones.** First, on the phone with the progress to keep: open the game, then Settings, sign in,
   "Share this phone's homestead". Then sign in on the other phone and choose who is playing.

Never put the password in this repository or in a chat.

## Installing it like an app
Android: open the game in Chrome, menu, "Add to Home screen" or "Install".
iPhone: open it in Safari, Share, "Add to Home Screen", then sign in inside the installed app.
