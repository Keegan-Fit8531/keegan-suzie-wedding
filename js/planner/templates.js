// Ready-made lists to start each section from. They're added like anything else, so edit or delete freely.
// Times follow the guest site: ceremony 3:00 pm (seated 2:50), reception 5:00 pm, bar closes 11:00 pm, cabins
// out by 10:00 am the next morning.

const task = (title, due, area, notes) => ({ kind: 'task', data: { title, due, area, notes } });

export const STARTER_TASKS = [
  task('Check every booking is confirmed in writing', '2026-12-18', 'Admin', 'Venue, celebrant, photographer, catering, drinks, hire, music.'),
  task('Check the venue rules', '2026-12-18', 'Venue', 'Noise curfew, candles and open flames, what can be stuck to walls, cleaning, rubbish, when we can get in to set up.'),
  task('Order the wedding rings', '2026-12-20', 'Attire'),
  task('Confirm the cake', '2027-01-15', 'Food & drink'),
  task('Apply for the marriage licence', '2027-01-15', 'Admin', 'Give notice to Births, Deaths and Marriages at least 3 working days before; the licence lasts 3 months.'),
  task('Sort the groom’s outfit', '2027-01-15', 'Attire'),
  task('Sort the wedding party’s outfits', '2027-01-15', 'Attire'),
  task('Chase anyone who hasn’t replied', '2027-01-10', 'Guests'),
  task('Plan the ceremony with the celebrant', '2027-01-20', 'Ceremony', 'Order of service, readings, who signs as witnesses.'),
  task('Confirm the flowers', '2027-01-20', 'Decor'),
  task('Confirm the hire order', '2027-01-20', 'Decor', 'Tables, chairs, linen, glassware, lighting: numbers and delivery and pick-up times.'),
  task('Hair and makeup trial', '2027-01-23', 'Attire'),
  task('Choose the ceremony music', '2027-01-25', 'Music', 'Walking in, signing, walking out.'),
  task('Plan and order the drinks', '2027-01-31', 'Food & drink', 'Drinks are on us (camp licence), service 5–11 pm. Soft drinks, water and ice too.'),
  task('Agree a wet-weather plan with the venue', '2027-01-31', 'Venue'),
  task('Ask who’s speaking, and the MC', '2027-01-31', 'Reception'),
  task('Buy or make the rest of the decor', '2027-01-31', 'Decor', 'See Shopping and Decor.'),
  task('Final dress fitting', '2027-01-30', 'Attire'),
  task('Pay the final balances', '2027-02-06', 'Admin', 'See Budget and Bookings for what’s due.'),
  task('Send final numbers and dietary needs to the caterer', '2027-02-06', 'Food & drink', 'The RSVPs’ dietary notes show on the Seating page.'),
  task('Photo shot list for the photographer', '2027-02-06', 'Photos', 'Family groups and the must-have shots.'),
  task('Playlist and must-plays to the DJ', '2027-02-06', 'Music', 'First dance, last song, and anything not to play.'),
  task('Write the vows', '2027-02-06', 'Ceremony'),
  task('Make the signs', '2027-02-06', 'Decor', 'Welcome, directions and parking, bar menu, seating chart.'),
  task('Send guests the finer details', '2027-02-06', 'Guests', 'The site says these come closer to the day: parking and carpooling, what to bring for cabins, timings.'),
  task('Work out who’s in which cabin', '2027-02-06', 'Stay'),
  task('Finish the seating plan', '2027-02-10', 'Guests'),
  task('Make place cards and table names', '2027-02-13', 'Decor'),
  task('Send the run sheet to suppliers and helpers', '2027-02-13', 'Admin', 'See Run sheet and Helpers.'),
  task('Confirm arrival times with every supplier', '2027-02-13', 'Admin'),
  task('Gifts for the wedding party and parents', '2027-02-13', 'Other'),
  task('Pack an emergency kit', '2027-02-17', 'Other', 'Safety pins, sewing kit, plasters, painkillers, sunscreen, insect repellent, tissues, phone chargers, tape, scissors, cable ties.'),
  task('Pack for the wedding weekend', '2027-02-18', 'Other'),
  task('Give the marriage licence to the celebrant', '2027-02-19', 'Admin'),
  task('Return the hire items', '2027-02-22', 'Decor'),
  task('Write thank-you cards', '2027-03-20', 'Guests'),
];

const supplier = (service) => ({ kind: 'supplier', data: { service, status: 'idea' } });
export const STARTER_SUPPLIERS = ['Celebrant', 'Photographer', 'Catering', 'Bar & drinks', 'Cake', 'Flowers', 'Music / DJ', 'Hire', 'Hair', 'Makeup']
  .map(supplier);

const zone = (name, look) => ({ kind: 'zone', data: { name, look } });
export const STARTER_ZONES = [
  zone('Arrival and parking', 'Welcome sign, directions, parking signs (parking is limited).'),
  zone('Ceremony aisle and arch', 'Forest aisle with the wooden benches and the arch.'),
  zone('Lawn: drinks and games', 'Between the ceremony and reception.'),
  zone('Reception', 'Guest tables, centrepieces, lighting.'),
  zone('Head table'),
  zone('Cake and dessert table'),
  zone('Bar'),
  zone('Photo spot'),
  zone('Kids’ corner'),
  zone('Cabins'),
];

const event = (date, time, title, end) => ({ kind: 'event', data: { date, time, title, end } });
const DAY = '2027-02-20';
const AFTER = '2027-02-21';
export const STARTER_EVENTS = [
  event(DAY, '08:00', 'Setup crew arrives'),
  event(DAY, '08:30', 'Set up the ceremony aisle and arch', '10:30'),
  event(DAY, '09:00', 'Set up the reception: tables, decor, lighting', '12:30'),
  event(DAY, '11:00', 'Hair and makeup', '14:00'),
  event(DAY, '12:30', 'Lunch for the wedding party'),
  event(DAY, '13:30', 'Photographer arrives'),
  event(DAY, '14:15', 'Ushers in place, guests start arriving'),
  event(DAY, '14:50', 'Guests seated for the ceremony'),
  event(DAY, '15:00', 'Ceremony', '15:30'),
  event(DAY, '15:30', 'Congratulations and confetti'),
  event(DAY, '15:45', 'Drinks on the lawn, family photos', '16:45'),
  event(DAY, '16:15', 'Photos of the two of you', '16:45'),
  event(DAY, '16:50', 'Guests seated for the reception'),
  event(DAY, '17:00', 'Reception begins: the two of you arrive'),
  event(DAY, '17:30', 'Dinner'),
  event(DAY, '18:45', 'Speeches'),
  event(DAY, '19:30', 'Cake cutting'),
  event(DAY, '19:45', 'First dance, then dancing'),
  event(DAY, '21:30', 'Late-night snacks'),
  event(DAY, '23:00', 'Bar closes'),
  event(AFTER, '08:00', 'Pack down starts'),
  event(AFTER, '09:30', 'Last sweep: cabins, rubbish, lost property'),
  event(AFTER, '10:00', 'Everyone out: venue booking ends'),
];

const job = (phase, title, notes) => ({ kind: 'job', data: { phase, title, notes } });
export const STARTER_JOBS = [
  job('setup', 'Put up the welcome, direction and parking signs'),
  job('setup', 'Set out the ceremony seating and aisle decor'),
  job('setup', 'Dress the arch'),
  job('setup', 'Set the tables: cloths, centrepieces, place cards'),
  job('setup', 'Set up the bar: ice, drinks, glasses'),
  job('setup', 'Lights and candles'),
  job('setup', 'Set up the cake and dessert table'),
  job('setup', 'Set up the photo spot and guest book'),
  job('ceremony', 'Greet guests and show them to their seats'),
  job('ceremony', 'Look after the rings'),
  job('ceremony', 'Play the ceremony music on cue'),
  job('ceremony', 'Hand out confetti'),
  job('reception', 'MC'),
  job('reception', 'Run the bar and keep the ice topped up'),
  job('reception', 'Keep the music going'),
  job('reception', 'Keep an eye on the kids’ corner'),
  job('reception', 'Keep the cards and gifts safe'),
  job('packdown', 'Take down the decor and signs'),
  job('packdown', 'Rubbish and recycling'),
  job('packdown', 'Pack the hire items for pick-up'),
  job('packdown', 'Check the cabins are clean and empty by 10 am'),
  job('packdown', 'Take home leftover food and drinks'),
  job('packdown', 'Take the cards and gifts home'),
];
