// An invented section. `hand` picks the handwriting; Carlo signed twice.
export const roster = [
  { name: 'Andrei Cruz', hand: 'nanum' },
  { name: 'Bianca Ramos', hand: 'apple' },
  { name: 'Carlo Abad', hand: 'grace', caught: true },
  { name: 'Danica Yap', hand: 'reenie' },
  { name: 'Emil Garcia', hand: 'gochi' },
  { name: 'Hazel Navarro', hand: 'salt' },
  { name: 'Ivan Pineda', hand: 'reenie' },
  { name: 'Marco Dizon', hand: 'grace', caught: true }
];

export const ABSENTEE = 'Marco Dizon';

// Five class meetings on the exported report; P is present, A is absent.
export const report = [
  ['24-00101', 'Abad, Carlo', 'PPPPP'],
  ['24-00114', 'Cruz, Andrei', 'PPPAP'],
  ['24-00127', 'Dizon, Marco', 'AAPAA'],
  ['24-00140', 'Garcia, Emil', 'PPPPP'],
  ['24-00153', 'Navarro, Hazel', 'PAPPP'],
  ['24-00166', 'Pineda, Ivan', 'PPPPP'],
  ['24-00179', 'Ramos, Bianca', 'PPPPP'],
  ['24-00192', 'Yap, Danica', 'PPAPP']
];
export const reportDates = ['Nov 23', 'Nov 25', 'Nov 27', 'Dec 2', 'Dec 4'];

// Marco's options in the group chat. `result` is the message the student portal
// shows for that server response.
export const moves = [
  {
    id: 'photo',
    label: 'Ask for a photo of the code',
    chat: [
      ['Marco', 'send me a pic of the QR'],
      ['Carlo', 'took this when class started', 'photo']
    ],
    result: 'This QR code is invalid or has expired. Scan the code currently shown by your instructor.',
    after: ['Marco', 'expired??']
  },
  {
    id: 'twice',
    label: 'Ask Carlo to scan twice',
    chat: [
      ['Marco', 'scan it again, one for me'],
      ['Carlo', 'ok wait']
    ],
    result: 'Your attendance for this session is already recorded.',
    after: ['Carlo', 'it’s my account. it only counts me']
  },
  {
    id: 'outsider',
    label: 'Send a friend from another section',
    chat: [
      ['Marco', 'my friend from 3-C is near the room, he’ll scan'],
      ['Bianca', 'lol']
    ],
    result: 'You are not enrolled in this class.',
    after: ['Bianca', 'told you']
  },
  {
    id: 'attend',
    label: 'Get up and go to class',
    chat: [['Marco', 'fine. on my way']],
    result: 'Attendance recorded: Present.',
    accepted: true,
    after: ['Marco', 'made it']
  }
];
