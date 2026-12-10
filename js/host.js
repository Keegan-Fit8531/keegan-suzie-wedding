(() => {
  // The local preview (tools/preview.mjs) serves its own copy of these functions, so nothing live changes.
  const SUPABASE_URL = window.WEDDING_PREVIEW?.api || "https://fwtkgtokyurntzzsqgwc.supabase.co";
  const SUPABASE_KEY = "sb_publishable_HZ9IEPcCW_2MjD-i5dVILA_1r-_w5FX";
  const login = document.querySelector("[data-host-login]");
  const app = document.querySelector("[data-host-app]");
  const pinForm = document.querySelector("[data-pin-form]");
  const partyDialog = document.querySelector("[data-party-dialog]");
  const briefDialog = document.querySelector("[data-brief-dialog]");
  const partyForm = document.querySelector("[data-party-form]");
  const briefForm = document.querySelector("[data-brief-form]");
  const partyList = document.querySelector("[data-party-list]");
  const stats = document.querySelector("[data-host-stats]");
  const filters = document.querySelector("[data-host-filters]");
  const filterSummary = document.querySelector("[data-filter-summary]");
  const filterClear = document.querySelector("[data-filter-clear]");
  const briefList = document.querySelector("[data-brief-list]");
  const contactList = document.querySelector("[data-contact-list]");
  // The PIN is remembered for this tab only. Browsers that block storage simply ask for it each visit.
  const PIN_KEY = "wedding-host-pin";
  const readStoredPin = () => {
    try { return sessionStorage.getItem(PIN_KEY) || ""; } catch (error) { return ""; }
  };
  const storePin = (value) => {
    try {
      if (value) sessionStorage.setItem(PIN_KEY, value);
      else sessionStorage.removeItem(PIN_KEY);
    } catch (error) { /* storage unavailable */ }
  };
  let pin = readStoredPin();
  let dashboard;
  let guestFieldId = 0;

  const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[character]));

  const rpc = async (name, params) => {
    let response;
    try {
      response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(params)
      });
    } catch (error) {
      throw new Error("Couldn’t reach the server. Check your connection and try again.");
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || body.error || "Something went wrong. Please try again.");
    return body;
  };

  // Run a dashboard change; if it fails, say so rather than leaving the button looking as if it worked.
  const runAction = async (button, action, fallbackMessage) => {
    if (button) button.disabled = true;
    try {
      dashboard = await action();
      render();
    } catch (error) {
      if (button) button.disabled = false;
      window.alert(error.message || fallbackMessage);
    }
  };

  const inviteUrl = (code) => {
    // Query links survive Messenger (and similar apps) that strip # fragments.
    // Hash invites still open via main.js for any older shared links.
    // The dashboard may be open as /host.html or /host; either way the invite lives at the site root beside it.
    const path = window.location.pathname.replace(/host(\.html)?\/?$/, "").replace(/\/?$/, "/");
    return `${window.location.origin}${path}?invite=${encodeURIComponent(code)}`;
  };

  const guestTypeLabel = (type) => {
    if (type === "maid_of_honor") return "Maid of Honor";
    if (type === "bridesmaid") return "Bridesmaid";
    if (type === "best_man") return "Best Man";
    if (type === "groomsman") return "Groomsman";
    if (type === "infant") return "Infant (0–3)";
    if (type === "child") return "Child (4–13)";
    return "Guest";
  };

  const guestDisplayName = (guest = {}) => {
    const nickname = (guest.name || "").trim();
    const legalName = (guest.legal_name || "").trim();
    if (nickname && legalName && legalName.toLowerCase() !== nickname.toLowerCase()) {
      return `${legalName} (${nickname})`;
    }
    return legalName || nickname;
  };

  const roleAvailability = (currentType = "guest") => {
    const taken = dashboard?.roles_taken || {};
    return {
      maid_of_honor: currentType === "maid_of_honor" || !taken.maid_of_honor,
      best_man: currentType === "best_man" || !taken.best_man
    };
  };

  const isKidSlot = (slot = {}) => slot.guest_type === "child";
  const plusOnesOf = (guest = {}) => (guest.plus_ones || []).filter((slot) => !isKidSlot(slot));
  const kidsOf = (guest = {}) => (guest.plus_ones || []).filter(isKidSlot);

  const guestField = (guest = {}) => {
    const id = `guest-type-${guestFieldId++}`;
    const type = guest.guest_type || "guest";
    const plusCount = plusOnesOf(guest).length;
    const kidCount = kidsOf(guest).length;
    const nickname = (guest.name || "").trim();
    const legalName = (guest.legal_name || "").trim();
    const realNameValue = legalName || (!legalName && nickname ? nickname : "");
    const nicknameValue = legalName && nickname && legalName.toLowerCase() !== nickname.toLowerCase()
      ? nickname
      : "";
    const roles = roleAvailability(type);
    return `
    <article class="guest-editor__block">
      <input type="hidden" data-guest-id value="${escapeHtml(guest.id || "")}" />
      <div class="guest-editor__header">
        <p class="guest-editor__eyebrow">Guest</p>
        <button type="button" class="guest-editor__remove" data-remove-guest aria-label="Remove guest">Remove</button>
      </div>
      <div class="guest-editor__names">
        <label class="form-field">
          <span class="form-field__heading">Real name</span>
          <input data-guest-legal-name value="${escapeHtml(realNameValue)}" placeholder="e.g. Mike Fitzgerald" maxlength="80" required />
        </label>
        <label class="form-field">
          <span class="form-field__heading">Nickname <span>Optional</span></span>
          <input data-guest-name value="${escapeHtml(nicknameValue)}" placeholder="e.g. Grandad" maxlength="40" />
        </label>
      </div>
      <div class="guest-editor__meta">
        <fieldset class="guest-type">
          <legend>Type</legend>
          <label><input type="radio" name="${id}" data-guest-type value="guest" ${type === "guest" ? "checked" : ""} /> Guest</label>
          <label><input type="radio" name="${id}" data-guest-type value="infant" ${type === "infant" ? "checked" : ""} /> Infant (0–3)</label>
          <label><input type="radio" name="${id}" data-guest-type value="child" ${type === "child" ? "checked" : ""} /> Child (4–13)</label>
          <label><input type="radio" name="${id}" data-guest-type value="groomsman" ${type === "groomsman" ? "checked" : ""} /> Groomsman</label>
          ${roles.best_man ? `<label><input type="radio" name="${id}" data-guest-type value="best_man" ${type === "best_man" ? "checked" : ""} /> Best Man</label>` : ""}
          <label><input type="radio" name="${id}" data-guest-type value="bridesmaid" ${type === "bridesmaid" ? "checked" : ""} /> Bridesmaid</label>
          ${roles.maid_of_honor ? `<label><input type="radio" name="${id}" data-guest-type value="maid_of_honor" ${type === "maid_of_honor" ? "checked" : ""} /> Maid of Honor</label>` : ""}
        </fieldset>
        <div class="plus-one-counts">
          <div class="plus-one-count" data-slot-count="plus">
            <span class="plus-one-count__label">Plus ones</span>
            <div class="plus-one-count__controls">
              <button type="button" data-plus-minus aria-label="Remove a plus one">−</button>
              <output data-plus-value>${plusCount}</output>
              <button type="button" data-plus-plus aria-label="Add a plus one">+</button>
            </div>
          </div>
          <div class="plus-one-count" data-slot-count="kids">
            <span class="plus-one-count__label">Kids</span>
            <div class="plus-one-count__controls">
              <button type="button" data-plus-minus aria-label="Remove a kid">−</button>
              <output data-plus-value>${kidCount}</output>
              <button type="button" data-plus-plus aria-label="Add a kid">+</button>
            </div>
          </div>
        </div>
      </div>
    </article>`;
  };

  const partyTitle = (party) => {
    if (party.label?.trim()) return party.label.trim();
    const names = party.guests.map((guest) => guestDisplayName(guest)).filter(Boolean);
    return names.join(", ") || "Untitled invitation";
  };

  const familyLabel = (side) => {
    if (side === "groom") return "Keegan’s family";
    if (side === "bride") return "Suzie’s family";
    return "Unassigned";
  };

  const partyHasPending = (party) => {
    if (!party.rsvp) return false;
    return party.guests.some((guest) => {
      const value = party.rsvp.guest_responses?.[guest.id] ?? party.rsvp.guest_responses?.[String(guest.id)];
      if (value == null) return true;
      return (guest.plus_ones || []).some((plusOne) => {
        const plusValue = party.rsvp.guest_responses?.[plusOne.id] ?? party.rsvp.guest_responses?.[String(plusOne.id)];
        return plusValue == null;
      });
    });
  };

  const responseIsDecided = (value) => value === true || value === false || value === "true" || value === "false";

  const partyHasAnyReply = (party) => {
    const responses = party.rsvp?.guest_responses || {};
    return Object.values(responses).some(responseIsDecided);
  };

  const partyHasAccepted = (party) => {
    const responses = party.rsvp?.guest_responses || {};
    return Object.values(responses).some((value) => value === true || value === "true");
  };

  const sortParties = (list) =>
    [...list].sort((a, b) => Number(partyHasAccepted(a)) - Number(partyHasAccepted(b)));

  const formatInviteSentAgo = (iso) => {
    const sent = new Date(iso);
    if (Number.isNaN(sent.getTime())) return "";
    const days = Math.max(0, Math.floor((Date.now() - sent.getTime()) / 86400000));
    const dateLabel = sent.toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });
    if (days <= 0) return `Invite sent ${dateLabel} · today`;
    if (days === 1) return `Invite sent ${dateLabel} · 1 day ago`;
    return `Invite sent ${dateLabel} · ${days} days ago`;
  };

  const partyHasRole = (party, roles) =>
    party.guests.some((guest) => roles.includes(guest.guest_type));

  const readFilters = () => ({
    search: (filters?.querySelector("[data-filter-search]")?.value || "").trim().toLowerCase(),
    side: filters?.querySelector("[name=filter-side]:checked")?.value || "all",
    rsvp: filters?.querySelector("[data-filter-rsvp]")?.value || "all",
    cabin: filters?.querySelector("[data-filter-cabin]")?.value || "all",
    guests: filters?.querySelector("[data-filter-guests]")?.value || "all"
  });

  const filtersActive = (state = readFilters()) =>
    Boolean(state.search || state.side !== "all" || state.rsvp !== "all" || state.cabin !== "all" || state.guests !== "all");

  const partyMatchesFilters = (party, state = readFilters()) => {
    if (state.side === "groom" && party.wedding_side !== "groom") return false;
    if (state.side === "bride" && party.wedding_side !== "bride") return false;

    if (state.rsvp === "submitted" && !party.rsvp) return false;
    if (state.rsvp === "none" && party.rsvp) return false;
    if (state.rsvp === "partial" && !partyHasPending(party)) return false;
    if (state.rsvp === "awaiting" && !(party.invite_sent_at && !partyHasAnyReply(party))) return false;
    if (state.rsvp === "unsent" && (party.invite_sent_at || partyHasAnyReply(party))) return false;

    if (state.cabin === "yes" && !party.rsvp?.cabin_requested) return false;
    if (state.cabin === "no" && party.rsvp?.cabin_requested) return false;

    if (state.guests === "party" && !partyHasRole(party, ["bridesmaid", "maid_of_honor", "groomsman", "best_man"])) return false;
    if (state.guests === "plus" && !party.guests.some((guest) => plusOnesOf(guest).length)) return false;
    const partyHasKids = partyHasRole(party, ["child", "infant"]) || party.guests.some((guest) => kidsOf(guest).length);
    if (state.guests === "child" && !partyHasKids) return false;
    if (state.guests === "adults" && partyHasKids) return false;
    const partyIsAllKids = party.guests.length > 0
      && party.guests.every((guest) => ["child", "infant"].includes(guest.guest_type) && !plusOnesOf(guest).length);
    if (state.guests === "kids" && !partyIsAllKids) return false;

    if (state.search) {
      const haystack = [
        party.label || "",
        ...(party.guests || []).flatMap((guest) => [
          guest.name || "",
          guest.legal_name || "",
          ...((guest.plus_ones || []).map((plusOne) => plusOne.name || ""))
        ])
      ].join(" ").toLowerCase();
      if (!haystack.includes(state.search)) return false;
    }

    return true;
  };

  const partyCardMarkup = (party) => {
    const rsvp = party.rsvp;
    const cabinIds = new Set((rsvp?.cabin_guests || []).map(String));
    const guestResponse = (id) => {
      const value = rsvp?.guest_responses?.[id] ?? rsvp?.guest_responses?.[String(id)];
      if (value === true || value === "true") return true;
      if (value === false || value === "false") return false;
      return null;
    };
    const statusMarkup = (text, overnight = false) => {
      const cabinMark = overnight ? `<span class="status status--cabin">Cabin</span>` : "";
      return `<span class="host-guest-list__statuses"><strong class="status status--${text.toLowerCase().replace(" ", "-")}">${text}</strong>${cabinMark}</span>`;
    };
    const guests = party.guests.flatMap((guest) => {
      const response = guestResponse(guest.id);
      const text = response === true ? "Coming" : response === false ? "Not coming" : "Pending";
      const overnight = cabinIds.has(String(guest.id));
      const type = guest.guest_type && guest.guest_type !== "guest" ? ` <small>${escapeHtml(guestTypeLabel(guest.guest_type))}</small>` : "";
      const rows = [`<li><span>${escapeHtml(guestDisplayName(guest))}${type}</span>${statusMarkup(text, overnight)}</li>`];
      [[plusOnesOf(guest), "Plus one"], [kidsOf(guest), "Kid"]].forEach(([slots, noun]) => {
        slots.forEach((slot, index) => {
          const slotResponse = guestResponse(slot.id);
          const slotText = slotResponse === true ? "Coming" : slotResponse === false ? "Not coming" : "Pending";
          const slotOvernight = cabinIds.has(String(slot.id));
          const slotLabel = slots.length > 1 ? `${noun} ${index + 1}` : noun;
          rows.push(`<li class="host-guest-list__plus"><span>${slotLabel}</span>${statusMarkup(slotText, slotOvernight)}</li>`);
        });
      });
      return rows;
    }).join("");
    const pendingGuests = party.guests.filter((guest) => guestResponse(guest.id) === null).length;
    const cabinLabel = !rsvp
      ? ""
      : !rsvp.cabin_requested
        ? "No"
        : (() => {
            const staying = party.guests.filter((guest) => cabinIds.has(String(guest.id))).map((guest) => {
              const plusCount = (guest.plus_ones || []).filter((plusOne) => cabinIds.has(String(plusOne.id))).length;
              const label = guestDisplayName(guest);
              return plusCount ? `${label} (+${plusCount})` : label;
            });
            return staying.length ? `Requested for ${staying.join(", ")}` : "Requested";
          })();
    const hasReply = partyHasAnyReply(party);
    const showInviteSent = !hasReply;
    const inviteSentNote = showInviteSent && party.invite_sent_at
      ? `<p class="host-invite-sent">${escapeHtml(formatInviteSentAgo(party.invite_sent_at))}${!rsvp ? " · no reply yet" : ""}</p>`
      : "";
    const rsvpNote = rsvp
      ? `<p class="host-rsvp-banner">RSVP submitted ${new Date(rsvp.submitted_at).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" })}.${pendingGuests ? ` ${pendingGuests} still deciding.` : ""} Guests can still edit until 1 January 2027.</p>`
      : `<p class="host-rsvp-pending">No RSVP yet.</p>`;
    const inviteSentAction = showInviteSent
      ? (party.invite_sent_at
        ? `<button type="button" class="host-action" data-invite-sent="${party.id}" data-sent="false">Clear sent</button>`
        : `<button type="button" class="host-action host-action--sent" data-invite-sent="${party.id}" data-sent="true">Mark invite sent</button>`)
      : "";
    return `<article class="host-party-card">
      <div class="host-party-card__top">
        <div>
          <h2>${escapeHtml(partyTitle(party))}</h2>
          ${rsvpNote}
          ${inviteSentNote}
        </div>
      </div>
      <div class="host-party-card__actions">
        <a class="host-action host-action--primary" href="${escapeHtml(inviteUrl(party.invite_code))}" target="_blank" rel="noopener noreferrer">View website</a>
        <button type="button" class="host-action" data-copy="${escapeHtml(party.invite_code)}">Copy invite</button>
        <button type="button" class="host-action" data-qr="${escapeHtml(party.invite_code)}" data-qr-name="${escapeHtml(partyTitle(party))}">Download QR</button>
        ${inviteSentAction}
        <button type="button" class="host-action" data-edit="${party.id}">Edit</button>
        <button type="button" class="host-action" data-reset="${party.id}" ${party.rsvp ? "" : "disabled"}>Reset RSVP</button>
        <button type="button" class="host-action host-action--danger" data-delete="${party.id}">Delete</button>
      </div>
      <ul class="host-guest-list">${guests}</ul>
      ${rsvp ? `<div class="host-rsvp-details"><p><strong>Cabin:</strong> ${escapeHtml(cabinLabel)}</p>${rsvp.contact_email ? `<p><strong>Email:</strong> ${escapeHtml(rsvp.contact_email)}</p>` : `<p><strong>Email:</strong> none given</p>`}${rsvp.contact_email_secondary ? `<p><strong>Second email:</strong> ${escapeHtml(rsvp.contact_email_secondary)}</p>` : ""}${rsvp.dietary_notes ? `<p><strong>Dietary:</strong> ${escapeHtml(rsvp.dietary_notes)}</p>` : ""}${rsvp.note ? `<p><strong>Questions or notes:</strong> ${escapeHtml(rsvp.note)}</p>` : ""}</div>` : ""}
    </article>`;
  };

  const render = () => {
    const allParties = dashboard.parties || [];
    const filterState = readFilters();
    const parties = sortParties(allParties.filter((party) => partyMatchesFilters(party, filterState)));
    const active = filtersActive(filterState);
    if (filterClear) filterClear.hidden = !active;
    if (filterSummary) {
      if (!allParties.length) {
        filterSummary.hidden = true;
        filterSummary.textContent = "";
      } else if (active) {
        filterSummary.hidden = false;
        filterSummary.textContent = `Showing ${parties.length} of ${allParties.length} invitation${allParties.length === 1 ? "" : "s"}.`;
      } else {
        filterSummary.hidden = true;
        filterSummary.textContent = "";
      }
    }

    const invited = parties.reduce((total, party) => total + party.guests.reduce((count, guest) => count + 1 + (guest.plus_ones?.length || 0), 0), 0);
    let coming = 0;
    let declined = 0;
    let pending = 0;
    let cabins = 0;
    const countResponse = (party, id) => {
      const response = party.rsvp?.guest_responses?.[id] ?? party.rsvp?.guest_responses?.[String(id)];
      if (response === true) coming += 1;
      else if (response === false) declined += 1;
      else pending += 1;
    };
    parties.forEach((party) => {
      if (party.rsvp?.cabin_requested) cabins += 1;
      party.guests.forEach((guest) => {
        countResponse(party, guest.id);
        (guest.plus_ones || []).forEach((plusOne) => countResponse(party, plusOne.id));
      });
    });
    stats.innerHTML = [
      ["Invited", invited], ["Coming", coming], ["Not coming", declined],
      ["Pending", pending], ["Cabins requested", cabins]
    ].map(([label, value]) => `<article><strong>${value}</strong><span>${label}</span></article>`).join("");

    if (!allParties.length) {
      partyList.innerHTML = `<p class="host-empty">No invitations yet. Create your first household invitation.</p>`;
    } else if (!parties.length) {
      partyList.innerHTML = `<p class="host-empty">No invitations match these filters.</p>`;
    } else {
      const sections = [
        { side: "groom", parties: parties.filter((party) => party.wedding_side === "groom") },
        { side: "bride", parties: parties.filter((party) => party.wedding_side === "bride") },
        { side: null, parties: parties.filter((party) => party.wedding_side !== "groom" && party.wedding_side !== "bride") }
      ].filter((section) => section.parties.length);
      partyList.innerHTML = sections.map((section) => `
        <section class="host-family-section" id="family-${section.side || "unassigned"}">
          <div class="host-family-section__heading">
            <p class="section__eyebrow section__eyebrow--caps">${escapeHtml(familyLabel(section.side))}</p>
            <h2 class="section__title">${section.parties.length} invitation${section.parties.length === 1 ? "" : "s"}</h2>
          </div>
          <div class="host-party-list">${section.parties.map(partyCardMarkup).join("")}</div>
        </section>
      `).join("");
    }

    const shownFamilies = new Set(parties.map((party) => (party.wedding_side === "groom" || party.wedding_side === "bride") ? party.wedding_side : "unassigned"));
    document.querySelectorAll("[data-jump-family]").forEach((link) => {
      link.hidden = !shownFamilies.has(link.dataset.jumpFamily);
    });
    const messageCount = document.querySelector("[data-jump-messages]");
    if (messageCount) {
      const total = (dashboard.contact_messages || []).length;
      messageCount.hidden = !total;
      messageCount.textContent = total ? String(total) : "";
    }

    if (contactList) {
      const messages = dashboard.contact_messages || [];
      contactList.innerHTML = messages.length
        ? messages.map((item) => `
          <article class="brief-card host-contact-card">
            <div class="host-contact-card__top">
              <p class="section__eyebrow section__eyebrow--caps">${escapeHtml(new Date(item.created_at).toLocaleString("en-NZ", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }))}</p>
              <button type="button" class="host-action host-action--danger" data-delete-contact="${escapeHtml(item.id)}">Delete</button>
            </div>
            <h3>${escapeHtml(item.name)}</h3>
            <p><a href="mailto:${escapeHtml(item.email)}">${escapeHtml(item.email)}</a></p>
            <p>${escapeHtml(item.message)}</p>
          </article>
        `).join("")
        : `<p class="host-empty">No messages yet.</p>`;
    }

    briefList.innerHTML = ["bride", "groom"].map((side) => {
      const brief = dashboard.briefs?.[side] || {};
      return `<article class="brief-card"><p class="section__eyebrow section__eyebrow--caps">${side === "bride" ? "Bridesmaids" : "Groomsmen"}</p><h3>${escapeHtml(brief.title || "")}</h3><p>${escapeHtml(brief.body || "")}</p><button type="button" class="text-link" data-edit-brief="${side}">Edit brief</button></article>`;
    }).join("");
    bindActions();
    // The Planner tab (js/planner/main.js) uses the same PIN and guest list.
    window.hostDashboard = { pin, dashboard };
    window.dispatchEvent(new CustomEvent("host:dashboard", { detail: window.hostDashboard }));
  };

  const bindActions = () => {
    partyList.querySelectorAll("[data-copy]").forEach((button) => button.addEventListener("click", async () => {
      const url = inviteUrl(button.dataset.copy);
      try {
        await navigator.clipboard.writeText(url);
        button.textContent = "Copied";
        setTimeout(() => { button.textContent = "Copy invite"; }, 1500);
      } catch (error) {
        // Some browsers refuse clipboard access; show the link so it can be copied by hand.
        window.prompt("Copy this invite link:", url);
      }
    }));
    partyList.querySelectorAll("[data-qr]").forEach((button) => button.addEventListener("click", async () => {
      const previous = button.textContent;
      button.textContent = "Preparing…";
      try {
        if (!window.QRCode?.toDataURL) throw new Error("QR library missing");
        const dataUrl = await window.QRCode.toDataURL(inviteUrl(button.dataset.qr), {
          margin: 2,
          width: 720,
          color: { dark: "#2f3b2c", light: "#fffaf3" }
        });
        const download = document.createElement("a");
        const slug = (button.dataset.qrName || "invite").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        download.href = dataUrl;
        download.download = `${slug || "invite"}-qr.png`;
        document.body.appendChild(download);
        download.click();
        download.remove();
        button.textContent = "Downloaded";
      } catch (error) {
        console.error(error);
        button.textContent = "QR unavailable";
      }
      setTimeout(() => { button.textContent = previous; }, 1500);
    }));
    partyList.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => openParty(button.dataset.edit)));
    partyList.querySelectorAll("[data-invite-sent]").forEach((button) => button.addEventListener("click", () => {
      const sent = button.dataset.sent === "true";
      runAction(button, () => rpc("host_mark_invite_sent", {
        p_pin: pin,
        p_party_id: button.dataset.inviteSent,
        p_sent: sent
      }), "Could not update invite sent status.");
    }));
    partyList.querySelectorAll("[data-reset]").forEach((button) => button.addEventListener("click", () => {
      const party = dashboard.parties.find((item) => item.id === button.dataset.reset);
      if (!party?.rsvp) return;
      if (!window.confirm(`Reset RSVP for ${partyTitle(party)}? Their answers will be cleared. The invite link stays the same.`)) return;
      runAction(button, () => rpc("host_reset_party_rsvp", { p_pin: pin, p_party_id: party.id }), "Could not reset this RSVP.");
    }));
    partyList.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => {
      const party = dashboard.parties.find((item) => item.id === button.dataset.delete);
      if (!party) return;
      if (!window.confirm(`Delete ${partyTitle(party)} and their RSVP?`)) return;
      runAction(button, () => rpc("host_delete_party", { p_pin: pin, p_party_id: party.id }), "Could not delete this invitation.");
    }));
    briefList.querySelectorAll("[data-edit-brief]").forEach((button) => button.addEventListener("click", () => openBrief(button.dataset.editBrief)));
    contactList?.querySelectorAll("[data-delete-contact]").forEach((button) => button.addEventListener("click", () => {
      const message = dashboard.contact_messages?.find((item) => item.id === button.dataset.deleteContact);
      const label = message?.name ? `message from ${message.name}` : "this message";
      if (!window.confirm(`Delete ${label}?`)) return;
      runAction(button, () => rpc("host_delete_contact_message", {
        p_pin: pin,
        p_message_id: button.dataset.deleteContact
      }), "Could not delete this message.");
    }));
  };

  const syncExclusiveRoles = (changedInput) => {
    const exclusive = ["maid_of_honor", "best_man"];
    if (!exclusive.includes(changedInput.value) || !changedInput.checked) return;
    partyForm.querySelectorAll(`[data-guest-type][value="${changedInput.value}"]`).forEach((input) => {
      if (input === changedInput || !input.checked) return;
      const guestRadio = input.closest(".guest-type")?.querySelector('[data-guest-type][value="guest"]');
      if (guestRadio) guestRadio.checked = true;
    });
  };

  let storedRolesTaken = null;

  // A dialog opens clean: no message left from the last save, and its Save button ready.
  const resetDialogForm = (form) => {
    form.querySelector(".form-status").textContent = "";
    form.querySelector('[type="submit"]').disabled = false;
  };

  // The brief's details box says how much room is left once it is nearly full.
  const briefBody = briefForm.querySelector("[name=body]");
  const briefCount = document.createElement("span");
  briefCount.className = "form-field__count";
  briefCount.hidden = true;
  briefBody.closest("label").append(briefCount);
  const updateBriefCount = () => {
    const limit = briefBody.maxLength;
    const left = limit - briefBody.value.length;
    briefCount.hidden = limit <= 0 || left > Math.round(limit * 0.15);
    briefCount.classList.toggle("is-full", left <= 0);
    briefCount.textContent = left <= 0
      ? `That’s the limit of ${limit} characters.`
      : `${left} ${left === 1 ? "character" : "characters"} left`;
  };
  briefBody.addEventListener("input", updateBriefCount);

  const openParty = (id) => {
    const party = id ? dashboard.parties.find((item) => item.id === id) : null;
    partyForm.reset();
    resetDialogForm(partyForm);
    partyForm.querySelector("[name=id]").value = party?.id || "";
    partyForm.querySelector("[name=label]").value = party?.label || "";
    const side = party?.wedding_side === "bride" || party?.wedding_side === "groom" ? party.wedding_side : "";
    partyForm.querySelectorAll("[name=wedding_side]").forEach((input) => {
      input.checked = input.value === side;
    });
    partyForm.querySelector("[data-party-form-title]").textContent = party ? `Edit ${partyTitle(party)}` : "New invitation";
    storedRolesTaken = dashboard.roles_taken;
    const partyOwns = (type) => Boolean(party?.guests?.some((guest) => guest.guest_type === type));
    dashboard.roles_taken = {
      maid_of_honor: Boolean(storedRolesTaken?.maid_of_honor) && !partyOwns("maid_of_honor"),
      best_man: Boolean(storedRolesTaken?.best_man) && !partyOwns("best_man")
    };
    const guests = party?.guests?.length ? party.guests : [{}];
    partyForm.querySelector("[data-guest-fields]").innerHTML = guests.map((guest) => guestField(guest)).join("");
    partyDialog.showModal();
  };

  const restoreRolesTaken = () => {
    if (storedRolesTaken && dashboard) dashboard.roles_taken = storedRolesTaken;
    storedRolesTaken = null;
  };

  const openBrief = (side) => {
    const brief = dashboard.briefs?.[side] || {};
    resetDialogForm(briefForm);
    briefForm.querySelector("[name=side]").value = side;
    briefForm.querySelector("[name=title]").value = brief.title || "";
    briefForm.querySelector("[name=body]").value = brief.body || "";
    updateBriefCount();
    briefDialog.showModal();
  };

  const loadDashboard = async () => {
    dashboard = await rpc("host_dashboard", { p_pin: pin });
    login.hidden = true;
    app.hidden = false;
    render();
  };

  pinForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    pin = String(new FormData(pinForm).get("pin") || "").trim();
    const status = pinForm.querySelector(".form-status");
    status.textContent = "Opening dashboard…";
    try {
      await loadDashboard();
      storePin(pin);
    } catch (error) {
      // Only blame the PIN when the server did; a dropped connection gets its own message.
      status.textContent = /incorrect pin/i.test(error.message || "")
        ? "Incorrect PIN. Please try again."
        : (error.message || "Could not open the dashboard. Please try again.");
    }
  });

  filters?.addEventListener("input", () => {
    if (!dashboard) return;
    render();
  });
  filters?.addEventListener("change", () => {
    if (!dashboard) return;
    render();
  });
  filterClear?.addEventListener("click", () => {
    if (!filters) return;
    const search = filters.querySelector("[data-filter-search]");
    if (search) search.value = "";
    filters.querySelectorAll("[name=filter-side]").forEach((input) => {
      input.checked = input.value === "all";
    });
    const rsvp = filters.querySelector("[data-filter-rsvp]");
    const cabin = filters.querySelector("[data-filter-cabin]");
    const guests = filters.querySelector("[data-filter-guests]");
    if (rsvp) rsvp.value = "all";
    if (cabin) cabin.value = "all";
    if (guests) guests.value = "all";
    if (dashboard) render();
  });

  document.querySelector("[data-new-party]").addEventListener("click", () => openParty());
  document.querySelector("[data-close-dialog]").addEventListener("click", () => partyDialog.close());
  document.querySelector("[data-cancel-dialog]").addEventListener("click", () => partyDialog.close());
  partyDialog.addEventListener("close", restoreRolesTaken);
  document.querySelector("[data-close-brief]").addEventListener("click", () => briefDialog.close());
  document.querySelector("[data-cancel-brief]").addEventListener("click", () => briefDialog.close());
  partyForm.querySelector("[data-add-guest]").addEventListener("click", () => {
    const selected = [...partyForm.querySelectorAll("[data-guest-type]:checked")].map((input) => input.value);
    const previous = dashboard.roles_taken;
    dashboard.roles_taken = {
      ...(previous || {}),
      maid_of_honor: Boolean(previous?.maid_of_honor) || selected.includes("maid_of_honor"),
      best_man: Boolean(previous?.best_man) || selected.includes("best_man")
    };
    try {
      partyForm.querySelector("[data-guest-fields]").insertAdjacentHTML("beforeend", guestField());
    } finally {
      dashboard.roles_taken = previous;
    }
  });
  partyForm.querySelector("[data-guest-fields]").addEventListener("click", (event) => {
    const output = event.target.closest(".plus-one-count")?.querySelector("[data-plus-value]");
    if (output && event.target.matches("[data-plus-plus]")) output.textContent = Math.min(10, Number(output.textContent) + 1);
    if (output && event.target.matches("[data-plus-minus]")) output.textContent = Math.max(0, Number(output.textContent) - 1);
    if (event.target.matches("[data-remove-guest]") && partyForm.querySelectorAll(".guest-editor__block").length > 1) {
      event.target.closest(".guest-editor__block").remove();
    }
  });
  partyForm.querySelector("[data-guest-fields]").addEventListener("change", (event) => {
    if (event.target.matches("[data-guest-type]")) syncExclusiveRoles(event.target);
  });

  partyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(partyForm);
    const guests = [...partyForm.querySelectorAll(".guest-editor__block")].map((block, sort_order) => {
      const realName = block.querySelector("[data-guest-legal-name]").value.trim();
      const nickname = block.querySelector("[data-guest-name]").value.trim();
      const hasDistinctNickname = Boolean(nickname && nickname.toLowerCase() !== realName.toLowerCase());
      return {
        id: block.querySelector("[data-guest-id]")?.value || "",
        name: hasDistinctNickname ? nickname : realName,
        legal_name: hasDistinctNickname ? realName : "",
        guest_type: block.querySelector("[data-guest-type]:checked")?.value || "guest",
        sort_order,
        plus_one_count: Number(block.querySelector('[data-slot-count="plus"] [data-plus-value]').textContent) || 0,
        kid_count: Number(block.querySelector('[data-slot-count="kids"] [data-plus-value]').textContent) || 0
      };
    }).filter((guest) => guest.name);
    const status = partyForm.querySelector(".form-status");
    const submit = partyForm.querySelector('[type="submit"]');
    // A second tap while the first save is still on its way would create the invitation twice.
    if (submit.disabled) return;
    if (!guests.length) {
      status.textContent = "Add at least one named guest.";
      return;
    }
    const weddingSide = data.get("wedding_side");
    if (weddingSide !== "bride" && weddingSide !== "groom") {
      status.textContent = "Choose whose family this invitation is for.";
      return;
    }
    status.textContent = "Saving…";
    submit.disabled = true;
    try {
      dashboard = await rpc("host_save_party", {
        p_pin: pin,
        p_payload: {
          id: data.get("id"),
          label: data.get("label"),
          wedding_side: weddingSide,
          guests
        }
      });
      storedRolesTaken = null;
      status.textContent = "";
      partyDialog.close();
      render();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  briefForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(briefForm);
    const status = briefForm.querySelector(".form-status");
    const submit = briefForm.querySelector('[type="submit"]');
    if (submit.disabled) return;
    status.textContent = "Saving…";
    submit.disabled = true;
    try {
      dashboard = await rpc("host_save_brief", {
        p_pin: pin,
        p_side: data.get("side"),
        p_title: data.get("title"),
        p_body: data.get("body")
      });
      status.textContent = "";
      briefDialog.close();
      render();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });

  if (pin) {
    loadDashboard().catch(() => {
      storePin("");
      pin = "";
    });
  }
})();
