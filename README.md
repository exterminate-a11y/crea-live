# Crea-live

A building game for a phone. You make a house with your fingers: add rooms, paint them, put furniture and pets in, and then walk through it in 3D. There is no account, no advertising, nothing to buy and no chat.

## Put it on the phone

Do this **before** the first house is built. On an iPhone, a house built in Safari does not move along to the app on the home screen by itself. In Safari, **My houses** has a reminder of this. A house that is already built can be moved [as a file](#save-a-copy-of-a-house).

**iPhone**

1. Open the app's address in Safari.
2. Tap Share (on newer iPhones it is behind the three dots), then **Add to Home Screen**.
3. If you see **Open as Web App**, leave it on. Tap **Add**.
4. Open Crea-live once from its new icon while the phone is online, and give it a minute.

**Android**

1. Open the app's address in Chrome.
2. Tap the three dots, then **Add to Home screen** or **Install**, and confirm.
3. Open Crea-live once from its new icon while the phone is online, and give it a minute.

After that it also works without internet. The first visit downloads about 1 MB.

## Where the houses are

Houses are saved only on the phone, in the place where they were built. The app sends them nowhere, collects nothing and keeps no copy anywhere else, so nobody can bring a lost house back unless you saved a copy. The website that hosts the app does see that a phone downloads it, like every website does.

A house is gone when:

- somebody removes it in the app and it can no longer be put back;
- the app is deleted from the home screen (on Android the houses may still be in Chrome, but do not count on it);
- the website data of Safari or Chrome is cleared;
- the phone is lost or reset.

Without the icon on the home screen there is one more way: Safari deletes what a website has saved after seven days of using Safari without touching that website. Apps on the home screen are not affected by that rule.

## Save a copy of a house

A copy is a small file with one house in it. It stays when the houses in the app are gone, as long as you keep the file.

**Save:** tap 🏘️, press **For grown-ups** at the bottom and hold it for 2 seconds, then tap **Save a copy of** the house. The phone puts the file where it keeps downloads, or asks what to do with it. Look in Files or Downloads whether it is there: the app cannot see that, and some phones keep no file from an app on the home screen. The copy does not change along with the house, so save a new one now and then.

**Open:** tap 🏘️, hold **For grown-ups** for 2 seconds, tap **Open a copy**, and pick the file. The house comes into the list as one more house. It never replaces another one, so opening a copy twice gives two houses.

An earlier version of the app could put a house aside, for example when the app was open twice. If there are such houses on the phone, they are on the same page under **Older copies**, and a tap opens one as one more house.

To move a house from Safari to the app on the home screen, save a copy in Safari and open it in the app.

## Updates

They arrive by themselves. While the app is open it downloads a new version in the background. The new version is used the next time the app starts. To start it again, close the app completely: swipe it away from the list of open apps and tap the icon. In a browser, close all tabs with the app; reloading is not enough. When a download fails, the old version keeps working and the app tries again later. Houses stay when the app is updated. The version is at the bottom of the page **For grown-ups**.

## For the curious

Plain JavaScript without a build step. The only library is [three.js](https://threejs.org), which is included. You need Node 26 or newer.

```
npm run serve                  # try it on http://127.0.0.1:8080
npm run serve -- --offline     # the same on port 8081, with the offline copy
npm test                       # run the tests
node tools/make-sw.mjs         # after every change to the app: update the file list in sw.js
node tools/make-icons.mjs      # draw the icons again
node tools/check-live.mjs <address>/   # does the website send the app as it is in this folder?
```

Commit `sw.js` together with the change it was made for. How the code fits together is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
