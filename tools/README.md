# Tools

## Try a planner change on your computer first

A change to the Planner tab (host dashboard → Planner) can be tried on your own computer before it goes live. You
need [Node.js](https://nodejs.org) 18 or newer. Nothing on the live site changes.

```bash
node tools/preview.mjs --sample
```

Then open http://localhost:8787/host.html and enter the PIN **1234**. This uses made-up guests, and the planner
saves to `.preview/planner-sample.json`.

```bash
node tools/preview.mjs
```

This uses your real guest list, read from the live site but never changed, and your usual host PIN. The planner
saves to `.preview/planner.json`.

- The preview only runs while that command does, and only on that computer: "localhost refused to connect" means
  it isn't running there.
- `--port 8790` picks another port.
- `--lan` lets your phone on the same Wi-Fi open the preview too. It prints the address to use.
- To start again, stop the preview (Ctrl+C), delete the `.preview` folder, and start it again. The preview keeps
  its data in memory while it runs.
- Guest changes (editing an RSVP) are refused in the preview. Make those on the live dashboard.
- `.preview/` is never committed.

Everything you add in the preview stays on your computer, apart from the live planner.

## Try the Paydays connection on your computer

The planner's Budget page and your Paydays wedding goal stay the same. Paydays owns the money: changes made in
the planner wait until Paydays next opens, and Paydays makes them by its own rules. To try a change to either side
on your computer:

1. In the budget-app repo, run `npm install` (once) and `npm run dev`. Paydays runs at http://localhost:5173.
2. Give the local Paydays a copy of your budget. In your live Paydays, go to Settings → Your data → Download
   backup. Then in the local Paydays, go to Settings → Your data → Restore backup. (Or just add a savings goal
   with a few made-up costs.)
   **Don't turn on Sync across browsers in the local Paydays**: test changes would then save to your real budget.
3. Start the preview (above). Go to Planner → Budget → Connect Paydays. The preview's Paydays address is already
   http://localhost:5173/.
4. Click **Open Paydays**, choose your wedding goal, and click Connect. Its costs appear in the planner.
5. Change a cost in the planner, then click Sync now in Paydays (Settings → Wedding planner), or switch back to
   its tab. Change one in Paydays and refresh the planner.

## The live planner

The planner's tables and functions are in the wedding project's database: `supabase/planner.sql`, applied as the
migration `wedding_planner`. They're the planner's own: the guest list and RSVPs aren't touched.

- **Connect Paydays.** On the live host dashboard, go to Planner → Budget → Connect Paydays. Open the link on the
  phone or computer where you use Paydays, choose the wedding goal, and Connect. If Paydays is an app on your
  phone's home screen, copy the code instead and paste it in Paydays → Settings → Wedding planner.
- **Change the planner's database.** Change `supabase/planner.sql` and `tools/preview/backend.mjs` together, try
  it in the preview, then paste the whole of `supabase/planner.sql` into the Supabase SQL editor and click Run.
  Running it again is safe.
- **Change the host PIN.** The planner checks a fingerprint of the PIN (SHA-256), so the PIN itself is never saved
  in the database or in this repo, which is public. In the SQL editor, run this with the new PIN in place of
  `0000`:

  ```sql
  insert into private.host_secrets values ('pin_sha256', encode(sha256(convert_to('0000', 'UTF8')), 'hex'))
  on conflict (name) do update set value = excluded.value;
  ```

  The guest functions check the PIN themselves, so change it there too.

If the Planner tab says "The planner isn't switched on yet", run `supabase/planner.sql` in the SQL editor. If it
says "The planner doesn't know your PIN yet", set the PIN's fingerprint as above.
