# Tools

## Try the Planner on your computer first

The Planner tab (host dashboard → Planner) can be tried on your own computer before anything goes live. You need
[Node.js](https://nodejs.org) 18 or newer. Nothing on the live site changes.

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

- `--port 8790` picks another port.
- `--lan` lets your phone on the same Wi-Fi open the preview too. It prints the address to use.
- To start again, stop the preview (Ctrl+C), delete the `.preview` folder, and start it again. The preview keeps
  its data in memory while it runs.
- Guest changes (editing an RSVP) are refused in the preview. Make those on the live dashboard.
- `.preview/` is never committed.

Everything you add in the preview stays on your computer. The live planner starts empty.

## Try the Paydays connection on your computer

The planner's Budget page and your Paydays wedding goal stay the same. Paydays owns the money: changes made in
the planner wait until Paydays next opens, and Paydays makes them by its own rules. This can be tried locally
with the Paydays change ([budget-app#40](https://github.com/Keegan-Fit8531/budget-app/pull/40)) before either
goes live.

1. In the budget-app repo, check out that branch, then run `npm install` (once) and `npm run dev`. Paydays runs
   at http://localhost:5173.
2. Give the local Paydays a copy of your budget. In your live Paydays, go to Settings → Your data → Download
   backup. Then in the local Paydays, go to Settings → Your data → Restore backup. (Or just add a savings goal
   with a few made-up costs.)
   **Don't turn on Sync across browsers in the local Paydays**: test changes would then save to your real budget.
3. Start the preview (above). Go to Planner → Budget → Connect Paydays. The preview's Paydays address is already
   http://localhost:5173/.
4. Click **Open Paydays**, choose your wedding goal, and click Connect. Its costs appear in the planner.
5. Change a cost in the planner, then click Sync now in Paydays (Settings → Wedding planner), or switch back to
   its tab. Change one in Paydays and refresh the planner.

## Going live

When you're happy with the preview:

1. **Add the planner to the database.** In the Supabase dashboard for the wedding project, open the SQL editor,
   paste the whole of `supabase/planner.sql`, and click Run. It only adds the planner's own tables and
   functions. The guest list and RSVPs aren't touched, and running it again is safe.
2. **Set the planner's PIN.** It's checked against a fingerprint of the PIN (SHA-256), so the PIN itself is never
   saved in the database or in this repo, which is public. In the SQL editor, run this with your host PIN in
   place of `0000`:

   ```sql
   insert into private.host_secrets values ('pin_sha256', encode(sha256(convert_to('0000', 'UTF8')), 'hex'))
   on conflict (name) do update set value = excluded.value;
   ```

   If you ever change the host PIN, run this again. The guest functions check the PIN themselves, so change it
   there too.
3. **Merge the wedding site's pull request.** GitHub Pages publishes the Planner tab a minute or two later.
4. **Merge the Paydays pull request** ([budget-app#40](https://github.com/Keegan-Fit8531/budget-app/pull/40)).
5. **Connect Paydays.** On the live host dashboard, go to Planner → Budget → Connect Paydays. Open the link on
   the phone or computer where you use Paydays, choose the wedding goal, and Connect. If Paydays is an app on
   your phone's home screen, copy the code instead and paste it in Paydays → Settings → Wedding planner.

If the Planner tab says "The planner isn't switched on yet", do step 1. If it says "The planner doesn't know your
PIN yet", do step 2.
