// Fictional demo data only. Runs once, when the database is empty.
const svc = require('./service');

const FAMILIES = [
  { guardian: { full_name: 'Ana Demo-Petrovska', email: 'ana.demo@example.com', phone: '070 000 001', locale: 'mk' },
    children: [
      { first_name: 'Mila', last_name: 'Petrovska', birth_date: '2019-05-14', games: ['dobble'], consents: { participation: true, photos: true, data_use: true } },
      { first_name: 'Luka', last_name: 'Petrovski', birth_date: '2016-02-03', games: ['dobble', 'uno'], consents: { participation: true, photos: false, data_use: true } },
    ] },
  { guardian: { full_name: 'Marko Test-Iliev', email: 'marko.test@example.com', phone: '070 000 002', locale: 'mk' },
    children: [{ first_name: 'Sara', last_name: 'Ilieva', birth_date: '2014-09-21', games: ['halli-galli'], consents: { participation: true, photos: true, data_use: false } }] },
  { guardian: { full_name: 'Elena Sample-Nikolova', email: 'elena.sample@example.com', phone: '070 000 003', locale: 'en' },
    children: [
      { first_name: 'Teo', last_name: 'Nikolov', birth_date: '2017-11-30', games: ['uno'], consents: { participation: true, photos: false, data_use: false } },
      { first_name: 'Iva', last_name: 'Nikolova', birth_date: '2013-04-08', games: ['dobble', 'halli-galli'], consents: { participation: true, photos: true, data_use: true } },
    ] },
  { guardian: { full_name: 'Bojan Fictional-Stojanov', email: 'bojan.f@example.com', phone: '070 000 004', locale: 'mk' },
    children: [{ first_name: 'Nina', last_name: 'Stojanova', birth_date: '2018-07-19', games: ['dobble'], consents: { participation: true, photos: true, data_use: true } }] },
  { guardian: { full_name: 'Vesna Placeholder-Ristova', email: 'vesna.p@example.com', phone: '070 000 005', locale: 'mk' },
    children: [{ first_name: 'David', last_name: 'Ristov', birth_date: '2015-12-01', games: ['uno', 'halli-galli'], consents: { participation: true, photos: true, data_use: true } }] },
];

function seedIfEmpty(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM guardians').get().n > 0) return false;
  const ids = FAMILIES.map((f) => svc.registerFamily(db, f).childIds);
  // A realistic event-day state: some checked in, one participation withdrawn before the event,
  // one photo consent withdrawn after check-in (shows the alert), one family erased.
  svc.checkIn(db, ids[0][0], 'organizer');
  svc.checkIn(db, ids[0][1], 'organizer');
  svc.checkIn(db, ids[2][1], 'organizer');
  svc.setConsent(db, ids[2][1], 'photos', false, 'guardian');
  svc.setConsent(db, ids[3][0], 'participation', false, 'guardian');
  svc.eraseChild(db, ids[4][0], 'guardian');
  console.log('Seeded fictional demo data.');
  return true;
}

module.exports = { seedIfEmpty };
