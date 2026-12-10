// Made-up invitations for `node tools/preview.mjs --sample`, shaped like host_dashboard's reply, so the
// dashboard and the Planner (seating, helpers) can be tried with no connection to the live guest list.

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let next = 1;

function party(side, label, guests, rsvp) {
  const p = { id: id(next++), label, invite_code: `preview-${next}-invite`, wedding_side: side, invite_sent_at: '2026-11-20T08:00:00Z', guests: [], rsvp: null };
  const responses = {};
  for (const [name, type = 'guest', answer, extras = {}] of guests) {
    const g = { id: id(next++), name, legal_name: null, guest_type: type, sort_order: p.guests.length, plus_ones: [] };
    if (answer !== undefined) responses[g.id] = answer;
    for (const [kind, slotAnswer] of extras.slots || []) {
      const slot = { id: id(next++), name: null, legal_name: null, guest_type: kind === 'kid' ? 'child' : 'guest' };
      g.plus_ones.push(slot);
      if (slotAnswer !== undefined) responses[slot.id] = slotAnswer;
    }
    p.guests.push(g);
  }
  if (rsvp) {
    p.rsvp = {
      cabin_requested: Boolean(rsvp.cabin), contact_email: 'someone@example.com', contact_email_secondary: null,
      dietary_notes: rsvp.dietary || null, note: null, submitted_at: '2026-11-28T09:30:00Z',
      guest_responses: responses, cabin_guests: rsvp.cabin ? Object.keys(responses).filter((k) => responses[k]) : [],
    };
  }
  return p;
}

export function sampleDashboard() {
  next = 1;
  const parties = [
    party('groom', 'Mum & Dad', [['Aroha Tane', 'guest', true], ['Rangi Tane', 'guest', true]], { dietary: 'Rangi: no seafood', cabin: true }),
    party('groom', null, [['Mikaere Tane', 'best_man', true, { slots: [['plus', true]] }]], { cabin: true }),
    party('groom', null, [['Sam Whitlock', 'groomsman', true], ['Jo Whitlock', 'guest', true, { slots: [['kid', true], ['kid', true]] }]], { dietary: 'Jo: vegetarian' }),
    party('groom', 'The Parkers', [['Lee Parker', 'guest', true], ['Dana Parker', 'guest', false]], {}),
    party('groom', null, [['Theo Grant', 'groomsman', true]], {}),
    party('groom', 'Nana', [['Mere Tane', 'guest', true]], { dietary: 'Soft foods please' }),
    party('groom', null, [['Ollie Brandt', 'guest'], ['Kate Brandt', 'guest']], null),
    party('bride', 'Mum', [['Helen Moore', 'guest', true, { slots: [['plus', true]] }]], { cabin: true }),
    party('bride', null, [['Priya Shah', 'maid_of_honor', true]], { dietary: 'Gluten free' }),
    party('bride', null, [['Ella Brooks', 'bridesmaid', true], ['Finn Brooks', 'guest', true]], {}),
    party('bride', 'The Moores', [['Grant Moore', 'guest', true], ['Lucy Moore', 'guest', true, { slots: [['kid', true]] }]], { cabin: true }),
    party('bride', null, [['Tess Kirk', 'bridesmaid', true, { slots: [['plus']] }]], {}),
    party('bride', null, [['Ana Silva', 'guest', false]], {}),
    party('bride', 'Uni friends', [['Ben Ito', 'guest', true], ['Mia Ito', 'guest', true]], { dietary: 'Mia: vegan' }),
    party('bride', null, [['Zac Hughes', 'guest']], null),
  ];
  return {
    parties,
    briefs: { bride: { title: 'Bridesmaids', body: 'Made-up brief for the preview.' }, groom: { title: 'Groomsmen', body: 'Made-up brief for the preview.' } },
    roles_taken: { maid_of_honor: true, best_man: true },
    contact_messages: [],
  };
}
