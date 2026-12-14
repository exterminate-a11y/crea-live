// Every message of the app once it runs; index.html has the one for before that. Short words, for readers of about eight and up.
export const WORDS = {
  start: 'Tap ➕ to add a room!',
  roomFirst: 'Add a room first!',
  full: 'Not enough space! Make the room bigger.',
  noFit: 'That does not fit there.',
  noTurn: 'No space to turn it.',
  pickPaint: 'Pick a color or a pattern first!',
  tapThenDrag: 'Tap a room first, then drag it.',
  apart: 'No door! Move the rooms together.',
  oops: 'Oops! Try that again.',
  saved: 'Saved!',
  isBack: 'Your house is back!',
  noName: 'Type a name first!',

  // My houses
  houseName: (n) => `House ${n}`,
  noNameHouse: 'A house',
  numbered: (name, n) => `${name} ${n}`,
  houses: 'My houses',
  newHouse: 'New house',
  openNow: 'You are here',
  bringBack: 'Bring back',
  naming: 'Name your house',
  removing: 'Remove this house?',
  keepIt: 'Keep it',
  remove: 'Remove',
  lastChance: (name) => `Then you can’t bring back ${name} any more.`,
  forGood: 'I need its space, so you can’t bring it back.',

  // For the parent, below the houses
  homeFirst: 'For grown-ups: add Crea-live to the home screen first. Houses you build here stay here.',
  grownUps: 'For grown-ups',
  holdIt: 'This button is for grown-ups. Press it and hold it for 2 seconds.',
  aboutCopies: 'Save a copy of a house as a file. If the house is ever lost here, open its copy.',
  openCopy: 'Open a copy',
  older: 'Older copies',
  aboutOlder: 'Crea-live kept these before. Open one, and it becomes one more house.',
  openOlder: (name) => `Open ${name}`,
  inHouse: (rooms, things) => `${rooms} ${rooms === 1 ? 'room' : 'rooms'}, ${things} ${things === 1 ? 'thing' : 'things'}`,
  saveCopy: (name) => `Save a copy of ${name}`,
  copyName: (name) => `Crea-live ${name || 'house'}`,
  // The app cannot see what becomes of the file, so a parent has to look.
  lookForCopy: 'Now look for the file in Files or Downloads. If it is not there, the copy was not saved.',
  noCopy: {
    'too-big': 'This house is too big to save a copy.',
    failed: 'I could not save the copy. Try again later.',
  },
  version: 'Crea-live 1.0.1', // the same number as in package.json

  card: {
    damaged: 'This house is broken. I can’t open it, but I keep it.',
    'newer-save': 'This house needs a newer Crea-live. It is safe!',
    missing: 'I can’t find this house.',
    full: 'I can’t open this house now.',
    unavailable: 'I can’t open this house now.',
  },
  list: {
    damaged: 'I can’t show all your houses. I keep the others.',
    'newer-save': 'I can’t show all your houses. Close Crea-live and open it again.',
    missing: 'I can’t show all your houses.',
    full: 'I can’t show all your houses now.',
    unavailable: 'I can’t look for your houses here.',
  },

  // Why the house on the screen got a place of its own in the list, by what was in its place. All are kept.
  twoTabs: {
    changed: 'Your house changed in two places, so I kept both! Tap 🏘️ to see them. Is Crea-live open twice? Close the other one.',
    removed: 'This house was removed, but you changed it here. So I saved it again. Is Crea-live open twice? Close the other one.',
    'newer-save': 'A newer Crea-live changed this house too. I kept both! Close Crea-live and open it again.',
  },

  // What went wrong, by the problem the store gives. These stay until they are dismissed.
  // `fullHelp` is for when there is another house to remove.
  load: {
    damaged: 'Your last house is broken. I keep it, but I can’t open it. Tap 🏘️ to see all your houses.',
    'newer-save': 'Your last house needs a newer Crea-live. It is safe! Close Crea-live and open it again.',
    missing: 'I can’t find your last house. Tap 🏘️ to see all your houses.',
    full: 'There is no space to save! What you build now will be gone when you close Crea-live.',
    unavailable: 'I can’t see your houses now, but they can still be here. What you build now will be gone when you close Crea-live.',
  },
  // After that, when the storage works again and something was built in the meantime.
  othersHere: 'I can see your other houses again! Tap 🏘️ to find them.',
  save: {
    damaged: 'I can’t save this house! What you build now will be gone when you close Crea-live.',
    'newer-save': 'A newer Crea-live changed this house, so I can’t save it here. Close Crea-live and open it again.',
    // ⚠️ is the button that does it.
    removed: 'This house was removed. Tap ⚠️ to bring it back, or 🏘️ for the others. Is Crea-live open twice? Close the other one.',
    missing: 'I can’t save this house! What you build now will be gone when you close Crea-live.',
    full: 'There is no space to save! What you build now will be gone when you close Crea-live.',
    fullHelp: 'There is no space to save! Tap 🏘️ and remove a house you don’t need, or what you build now will be gone.',
    unavailable: 'I can’t save here! What you build now will be gone when you close Crea-live.',
  },
  // The stored copy of the open house is gone or broken, and it could not be saved again.
  lost: {
    full: 'This house is not saved any more, and there is no space! It will be gone when you close Crea-live.',
    fullHelp: 'This house is not saved any more, and there is no space! Tap 🏘️ and remove another one, or this one will be gone.',
    unavailable: 'This house is not saved any more, and I can’t save it! It will be gone when you close Crea-live.',
  },
  // The open house could not be saved, so it stays open.
  stay: {
    full: 'There is no space to save this house, so I stay here. If I leave, your new changes will be gone.',
    fullHelp: 'There is no space to save this house, so I stay here. Remove a house you don’t need. Then try again.',
    unavailable: 'I can’t save this house, so I stay here. If I leave, your new changes will be gone.',
  },
  // The open house could not be saved, so it is not removed.
  keep: {
    full: 'There is no space to save this house, so I did not remove it. If I do, your new changes will be gone.',
    fullHelp: 'There is no space to save this house, so I did not remove it. Remove another one first.',
    unavailable: 'I can’t save this house, so I did not remove it. If I do, your new changes will be gone.',
  },
  open: {
    damaged: 'This house is broken, so I can’t open it. I keep it for you.',
    'newer-save': 'This house needs a newer Crea-live. It is safe! Close Crea-live and open it again.',
    missing: 'I can’t find this house any more.',
    full: 'I can’t open this house now. Try again later.',
    unavailable: 'I can’t open this house now. Try again later.',
  },
  // A file could not be opened as a house.
  copy: {
    'too-big': 'This file is too big to be a house from Crea-live.',
    unreadable: 'I can’t read this file. Try again, or pick another one.',
    damaged: 'This file is not a house from Crea-live, or it is broken.',
    'newer-save': 'This house needs a newer Crea-live. Close Crea-live, open it again, and then open the copy.',
    full: 'There is no space for another house, so I did not open the copy.',
    fullHelp: 'There is no space for another house, so I did not open the copy. Remove a house you don’t need. Then try again.',
    unavailable: 'I can’t save houses here now, so I did not open the copy.',
  },
  rename: {
    damaged: 'I can’t change the name. This house is broken, but I keep it.',
    'newer-save': 'I can’t change the name. This house needs a newer Crea-live.',
    missing: 'I can’t find this house any more.',
    full: 'There is no space to save the new name, so I keep the old one.',
    unavailable: 'I can’t save the new name, so I keep the old one.',
  },
  notRemoved: {
    damaged: 'I can’t remove this house. It is still here.',
    'newer-save': 'This house needs a newer Crea-live, so I did not remove it.',
    missing: 'I can’t find this house any more.',
    full: 'There is no space to do that now. Your house is still here.',
    unavailable: 'I can’t remove this house now. It is still here.',
  },
  restore: {
    damaged: 'That house is broken, so I can’t bring it back. I keep it for you.',
    'newer-save': 'That house needs a newer Crea-live. It is safe! Close Crea-live and open it again.',
    missing: 'I can’t find that house any more.',
    // Not "remove another one": only the last removed house can come back.
    full: 'There is no space to bring it back now. I keep it for you.',
    unavailable: 'I can’t bring it back now. Try again later.',
  },
  no3d: 'This phone or browser can’t show 3D. Try a different one.',
};
