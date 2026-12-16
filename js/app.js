/* App controller: instant UID lookup, All-Groups Explorer, autocomplete, tab state, filters, and deep-linking. */

(function () {
  const data = window.__WINTER_CAMP_DATA__;
  if (!data) {
    document.body.innerHTML = `<div style="padding:40px;font-family:sans-serif;"><h2>Dataset failed to load</h2><p>Ensure <code>data/camp_data.js</code> exists.</p></div>`;
    return;
  }

  function esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const R = window.CampRenderers;
  const students = data.students;

  const searchList = Object.values(students).map((s) => ({
    type: "uid",
    uid: s.uid,
    name: s.name,
    branch: s.branch,
    group: s.dcpd ? s.dcpd.group : s.technical ? s.technical.section : "",
    slot: s.campSlot,
    haystack: `${s.uid} ${s.name} ${s.branch} ${s.dcpd ? s.dcpd.group : ""} ${s.technical ? s.technical.masterName + " " + s.technical.section : ""}`.toLowerCase(),
  }));

  function numExtract(s) {
    const m = String(s || "").match(/\d+/);
    return m ? parseInt(m[0], 10) : 9999;
  }

  const groupSearchList = (function buildGroupSearchList() {
    const list = [];
    Object.keys(data.dcpdGroupsIndex || {})
      .sort((a, b) => numExtract(a) - numExtract(b))
      .forEach((grp) => {
        const uids = data.dcpdGroupsIndex[grp];
        const b1 = data.b1Groups && data.b1Groups[grp];
        const rooms = b1 ? `${b1.morning.venue} ${b1.afternoon.venue}` : "";
        const sub = b1
          ? `${b1.category} · ${b1.branchCluster} · AM ${b1.morning.venue} · ${uids.length} students`
          : `WWC-C · BE-CSE/IT · ${uids.length} students`;
        list.push({
          type: "group",
          kind: "dcpd",
          id: grp,
          title: `Group ${grp}`,
          meta: sub,
          exactKeys: [grp.toLowerCase(), `group ${grp.toLowerCase()}`, `group${grp.toLowerCase()}`],
          haystack: `${grp} group ${grp} ${b1 ? b1.category + " " + b1.branchCluster + " " + rooms : "wwc-c cse"}`.toLowerCase(),
        });
      });

    Object.keys(data.gdGroups || {}).forEach((key) => {
      const g = data.gdGroups[key];
      list.push({
        type: "group",
        kind: "gd",
        id: key,
        title: `${g.gdGroup} (${g.date})`,
        meta: `Venue ${g.venue} · ${g.time} · ${g.seats.length} seats`,
        exactKeys: [g.gdGroup.toLowerCase(), g.gdGroup.toLowerCase().replace(/\s+/g, "")],
        haystack: `${g.gdGroup} ${g.date} ${g.venue} ${g.time}`.toLowerCase(),
      });
    });

    Object.keys(data.techSectionsIndex || {})
      .sort((a, b) => numExtract(a.replace("26_WWC_", "")) - numExtract(b.replace("26_WWC_", "")))
      .forEach((sec) => {
        const uids = data.techSectionsIndex[sec];
        const first = students[uids[0]];
        const subj = first && first.technical ? first.technical.subject : "Technical Course";
        const room = first && first.technical ? first.technical.roomBlock : "";
        list.push({
          type: "group",
          kind: "tech",
          id: sec,
          title: sec,
          meta: `${subj}${room ? " · " + room : ""} · ${uids.length} students`,
          exactKeys: [sec.toLowerCase()],
          haystack: `${sec} ${subj} ${room}`.toLowerCase(),
        });
      });

    Object.keys(data.ceaRoomsIndex || {})
      .sort()
      .forEach((rkey) => {
        const uids = data.ceaRoomsIndex[rkey];
        const first = students[uids[0]];
        const cea = first && first.cea;
        const [dateIso, blockRoom] = rkey.split("|");
        list.push({
          type: "group",
          kind: "cea",
          id: rkey,
          title: `CEA ${blockRoom} (${cea ? cea.date : dateIso})`,
          meta: `${cea ? cea.roomType + " · " + cea.laptopStatus : ""} · ${uids.length} examinees`,
          exactKeys: [`cea ${blockRoom.toLowerCase()}`],
          haystack: `cea ${blockRoom} ${dateIso} ${cea ? cea.date + " " + cea.roomType : ""}`.toLowerCase(),
        });
      });

    return list;
  })();

  const els = {
    brandHomeBtn: document.getElementById("brandHomeBtn"),
    modeLookupBtn: document.getElementById("modeLookupBtn"),
    modeGroupsBtn: document.getElementById("modeGroupsBtn"),
    openExplorerCta: document.getElementById("openExplorerCta"),
    groupsExplorerView: document.getElementById("groupsExplorerView"),
    input: document.getElementById("uidInput"),
    clearBtn: document.getElementById("clearBtn"),
    lookupBtn: document.getElementById("lookupBtn"),
    acMenu: document.getElementById("autocompleteMenu"),
    themeToggle: document.getElementById("themeToggle"),
    printBtn: document.getElementById("printBtn"),
    welcomeState: document.getElementById("welcomeState"),
    notFoundState: document.getElementById("notFoundState"),
    notFoundQuery: document.getElementById("notFoundQuery"),
    fuzzySuggestions: document.getElementById("fuzzySuggestions"),
    dossierView: document.getElementById("dossierView"),
    identityBanner: document.getElementById("identityBanner"),
    alertsStrip: document.getElementById("alertsStrip"),
    tabsList: document.getElementById("tabsList"),
    tabPanels: document.getElementById("tabPanels"),
    expandAllBtn: document.getElementById("expandAllBtn"),
    sampleChips: document.getElementById("sampleChips"),
    campStatsGrid: document.getElementById("campStatsGrid"),
    footerMeta: document.getElementById("footerMeta"),
  };

  let state = {
    mode: "lookup",
    activeUid: null,
    activeTab: "overview",
    showAll: false,
    acIndex: -1,
    acMatches: [],
    aptSheetOverride: null,
    aptFilter: "",
    ssSheetOverride: null,
    ssFilter: "",
    cohortFilter: "",
    explorer: {
      kind: "dcpd",
      query: "",
      slot: "",
      tier: "",
      cluster: "",
      gdDate: "",
      gdVenue: "",
      techSubject: "",
      ceaDate: "",
      ceaType: "",
      selectedId: null,
    },
  };

  // Theme initialization
  const savedTheme = localStorage.getItem("wwc_theme");
  if (savedTheme === "dark") {
    document.documentElement.classList.add("dark");
    els.themeToggle.textContent = "☀️";
  }
  els.themeToggle.addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("wwc_theme", isDark ? "dark" : "light");
    els.themeToggle.textContent = isDark ? "☀️" : "🌙";
  });

  els.printBtn.addEventListener("click", () => window.print());

  // Render Welcome Stats & Sample UIDs across every camp track
  function initWelcome() {
    const samples = [
      { uid: "24BDA70095", label: "BE-AIT Gold (G1 · MPR Laptop)" },
      { uid: "24BAI70347", label: "BE-AIT Silver (G2 · Shared AM)" },
      { uid: "24BDA70200", label: "Split GD Page (GD G39 · D2-301)" },
      { uid: "24BAM10003", label: "Non-CSE Lab (ME/MTC/AME)" },
      { uid: "24BAS10004", label: "Non-CSE (CE/AE/CHE/BT/FT)" },
      { uid: "24BCS10430", label: "BE-CSE/IT (WWC-C · G113)" },
      { uid: "24BAI70160", label: "Master-Only (EXEMPTED)" },
    ].filter((s) => students[s.uid]);

    els.sampleChips.innerHTML = samples
      .map(
        (s) =>
          `<button type="button" class="sample-chip" data-sample-uid="${s.uid}"><code>${s.uid}</code><span>${s.label}</span></button>`
      )
      .join("");

    const m = data.meta;
    const stats = [
      { val: m.totalUIDs.toLocaleString(), lbl: "Total Indexed UIDs", sub: "100% audited cross-document lookup" },
      { val: m.wwcBCount.toLocaleString(), lbl: "WWC-B Students (G1–G48)", sub: "15–21 Dec 2026 · 1,306 AIT + 299 Non-CSE" },
      { val: m.wwcCCount.toLocaleString(), lbl: "WWC-C Students (G49–G113)", sub: "22–29 Dec 2026 · BE-CSE/IT" },
      { val: `${(m.gd15Count + m.gd16Count).toLocaleString()}`, lbl: "Inter-Branch GD Groups", sub: `${m.gd15Count} on 15th Dec + ${m.gd16Count} on 16th Dec` },
      { val: `${(m.cea15Count + m.cea16Count).toLocaleString()}`, lbl: "CEA Seating Rows", sub: `${m.cea15Count} on 15th Dec + ${m.cea16Count} on 16th Dec` },
      { val: m.masterCount.toLocaleString(), lbl: "Technical Course Allocations", sub: "22 Sections · 6 Advanced CS Subjects" },
    ];
    els.campStatsGrid.innerHTML = stats
      .map(
        (s) => `
        <div class="stat-card">
          <div class="stat-val">${s.val}</div>
          <div class="stat-lbl">${s.lbl}</div>
          <div class="stat-sub">${s.sub}</div>
        </div>
      `
      )
      .join("");

    els.footerMeta.textContent = `${m.totalUIDs.toLocaleString()} UIDs · Built ${m.generatedAt}`;
  }

  // Search & Autocomplete (UIDs, Names & Camp Groups)
  function findMatches(raw) {
    const q = raw.trim().toLowerCase();
    const qNoSpace = q.replace(/\s+/g, "");
    if (!q) return [];

    const groupExact = [];
    const groupContains = [];
    if (q.length >= 2) {
      for (const g of groupSearchList) {
        if (g.exactKeys.some((k) => k === q || k.replace(/\s+/g, "") === qNoSpace)) {
          groupExact.push(g);
        } else if (g.haystack.includes(q)) {
          groupContains.push(g);
        }
      }
    }

    const uidPrefix = [];
    const uidContains = [];
    for (const item of searchList) {
      if (item.uid.toLowerCase().startsWith(q)) {
        uidPrefix.push(item);
      } else if (item.haystack.includes(q)) {
        uidContains.push(item);
      }
      if (uidPrefix.length + uidContains.length >= 25 && uidPrefix.length >= 12) break;
    }

    const groupHits = groupExact.concat(groupContains).slice(0, 4);
    const uidHits = uidPrefix.concat(uidContains).slice(0, 18 - groupHits.length);
    return groupExact.concat(uidPrefix.length ? uidHits : groupContains.slice(0, Math.max(0, 4 - groupExact.length)).concat(uidHits)).slice(0, 18);
  }

  function renderAutocomplete(matches) {
    state.acMatches = matches;
    state.acIndex = -1;
    if (!matches.length) {
      els.acMenu.classList.add("hidden");
      return;
    }
    els.acMenu.innerHTML = matches
      .map((m, idx) => {
        if (m.type === "group") {
          return `
            <div class="ac-item" data-ac-group="${esc(m.kind)}:${esc(m.id)}" data-ac-idx="${idx}" role="option">
              <div>
                <span class="badge badge-blue">Group Roster</span>
                <span class="ac-name"> ${esc(m.title)}</span>
              </div>
              <div class="ac-meta">${esc(m.meta)}</div>
            </div>
          `;
        }
        return `
          <div class="ac-item" data-ac-uid="${esc(m.uid)}" data-ac-idx="${idx}" role="option">
            <div>
              <span class="ac-uid">${esc(m.uid)}</span>
              <span class="ac-name"> · ${esc(m.name)}</span>
            </div>
            <div class="ac-meta">${esc(m.branch)}${m.group ? ` · ${esc(m.group)}` : ""} · ${esc(m.slot.split(" ")[0])}</div>
          </div>
        `;
      })
      .join("");
    els.acMenu.classList.remove("hidden");
  }

  function hideAutocomplete() {
    els.acMenu.classList.add("hidden");
    state.acIndex = -1;
  }

  function resolveDirectGroupQuery(norm) {
    const dcpdM = norm.match(/^(?:GROUP\s+)?(G\d{1,3})$/i);
    if (dcpdM) {
      const grp = dcpdM[1].toUpperCase();
      if (data.dcpdGroupsIndex && data.dcpdGroupsIndex[grp]) {
        return { kind: "dcpd", selectedId: grp, query: "" };
      }
    }
    if (data.techSectionsIndex && data.techSectionsIndex[norm]) {
      return { kind: "tech", selectedId: norm, query: "" };
    }
    const gdM = norm.match(/^GD\s*G?\s*(\d{1,3})$/i);
    if (gdM) {
      const target = `GD G${parseInt(gdM[1], 10)}`;
      const matchingKeys = Object.keys(data.gdGroups || {}).filter(
        (k) => data.gdGroups[k].gdGroup.toUpperCase() === target
      );
      if (matchingKeys.length) {
        return { kind: "gd", selectedId: matchingKeys[0], query: target };
      }
    }
    return null;
  }

  function syncModeButtons() {
    if (els.modeLookupBtn) els.modeLookupBtn.classList.toggle("active", state.mode === "lookup");
    if (els.modeGroupsBtn) els.modeGroupsBtn.classList.toggle("active", state.mode === "groups");
  }

  function syncExplorerHash() {
    const parts = [`view=groups`, `kind=${encodeURIComponent(state.explorer.kind)}`];
    if (state.explorer.selectedId) {
      parts.push(`group=${encodeURIComponent(state.explorer.selectedId)}`);
    }
    history.replaceState(null, "", `#${parts.join("&")}`);
  }

  function renderGroupsExplorer(opts = {}) {
    if (!window.GroupExplorer || !els.groupsExplorerView) return;
    const prevPane = document.getElementById("expGroupListPane");
    const prevScroll = prevPane ? prevPane.scrollTop : 0;
    window.GroupExplorer.render(els.groupsExplorerView, data, state.explorer);
    const nextPane = document.getElementById("expGroupListPane");
    if (nextPane) {
      if (opts.scrollToCard) {
        const sel = nextPane.querySelector(".group-card-btn.selected");
        if (sel) sel.scrollIntoView({ block: "nearest" });
      } else if (prevScroll) {
        nextPane.scrollTop = prevScroll;
      }
    }
  }

  function setMode(mode, opts = {}) {
    state.mode = mode;
    syncModeButtons();
    if (mode === "groups") {
      els.welcomeState.classList.add("hidden");
      els.notFoundState.classList.add("hidden");
      els.dossierView.classList.add("hidden");
      els.printBtn.classList.add("hidden");
      els.groupsExplorerView.classList.remove("hidden");
      renderGroupsExplorer({ scrollToCard: Boolean(opts.scrollToCard) });
      if (!opts.skipHash) {
        syncExplorerHash();
      }
      return;
    }

    els.groupsExplorerView.classList.add("hidden");
    if (state.activeUid && students[state.activeUid]) {
      els.welcomeState.classList.add("hidden");
      els.notFoundState.classList.add("hidden");
      els.dossierView.classList.remove("hidden");
      els.printBtn.classList.remove("hidden");
      if (!opts.skipHash) {
        history.replaceState(null, "", `#uid=${encodeURIComponent(state.activeUid)}`);
      }
    } else {
      els.dossierView.classList.add("hidden");
      els.notFoundState.classList.add("hidden");
      els.printBtn.classList.add("hidden");
      els.welcomeState.classList.remove("hidden");
      if (!opts.skipHash) {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      }
    }
  }

  function openGroupsExplorer(opts = {}) {
    hideAutocomplete();
    if (opts.resetFilters) {
      state.explorer.query = "";
      state.explorer.slot = "";
      state.explorer.tier = "";
      state.explorer.cluster = "";
      state.explorer.gdDate = "";
      state.explorer.gdVenue = "";
      state.explorer.techSubject = "";
      state.explorer.ceaDate = "";
      state.explorer.ceaType = "";
    }
    if (opts.kind && ["dcpd", "gd", "tech", "cea"].includes(opts.kind)) {
      state.explorer.kind = opts.kind;
    }
    if (opts.query !== undefined) state.explorer.query = opts.query;
    if (opts.selectedId !== undefined) state.explorer.selectedId = opts.selectedId;

    setMode("groups", { skipHash: opts.skipHash, scrollToCard: true });
    if (!opts.noScroll) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // Open UID Dossier
  function loadUid(rawUid, updateHash = true) {
    const norm = rawUid.trim().toUpperCase();
    if (!norm) {
      showWelcome();
      return;
    }
    hideAutocomplete();
    els.input.value = norm;
    els.clearBtn.classList.remove("hidden");

    const st = students[norm];
    if (!st) {
      const directGroup = resolveDirectGroupQuery(norm);
      if (directGroup) {
        openGroupsExplorer({
          kind: directGroup.kind,
          selectedId: directGroup.selectedId,
          query: directGroup.query,
          resetFilters: true,
          skipHash: !updateHash,
        });
        return;
      }

      // Check if user searched by name or group and hit Enter -> pick top single UID match or show suggestions
      const matches = findMatches(norm);
      if (matches.length === 1 && matches[0].type === "uid") {
        loadUid(matches[0].uid, updateHash);
        return;
      }
      if (matches.length === 1 && matches[0].type === "group") {
        openGroupsExplorer({
          kind: matches[0].kind,
          selectedId: matches[0].id,
          resetFilters: true,
          skipHash: !updateHash,
        });
        return;
      }

      state.mode = "lookup";
      syncModeButtons();
      state.activeUid = null;
      els.groupsExplorerView.classList.add("hidden");
      els.welcomeState.classList.add("hidden");
      els.dossierView.classList.add("hidden");
      els.printBtn.classList.add("hidden");
      els.notFoundState.classList.remove("hidden");
      els.notFoundQuery.textContent = norm;
      els.fuzzySuggestions.innerHTML = matches.length
        ? matches
            .slice(0, 8)
            .map((m) =>
              m.type === "group"
                ? `<button type="button" class="sample-chip" data-open-group="${esc(m.kind)}:${esc(m.id)}"><code>${esc(m.title)}</code><span>${esc(m.meta)}</span></button>`
                : `<button type="button" class="sample-chip" data-sample-uid="${esc(m.uid)}"><code>${esc(m.uid)}</code><span>${esc(m.name)} (${esc(m.group || m.branch)})</span></button>`
            )
            .join("")
        : `<span style="color:var(--text-soft);font-size:13px;">No close UID, name, or group matches found.</span>`;
      return;
    }

    state.mode = "lookup";
    syncModeButtons();
    state.activeUid = st.uid;
    state.aptSheetOverride = null;
    state.aptFilter = "";
    state.ssSheetOverride = null;
    state.ssFilter = "";
    state.cohortFilter = "";

    if (updateHash) {
      history.replaceState(null, "", `#uid=${encodeURIComponent(st.uid)}`);
    }

    els.groupsExplorerView.classList.add("hidden");
    els.welcomeState.classList.add("hidden");
    els.notFoundState.classList.add("hidden");
    els.dossierView.classList.remove("hidden");
    els.printBtn.classList.remove("hidden");

    renderAllPanels(st);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showWelcome() {
    state.mode = "lookup";
    syncModeButtons();
    state.activeUid = null;
    els.groupsExplorerView.classList.add("hidden");
    els.dossierView.classList.add("hidden");
    els.notFoundState.classList.add("hidden");
    els.printBtn.classList.add("hidden");
    els.welcomeState.classList.remove("hidden");
    els.clearBtn.classList.add("hidden");
    history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  function renderPanel(tabName, st) {
    const panel = document.getElementById(`panel-${tabName}`);
    if (!panel) return;
    const titles = {
      overview: "1. Overview, AMCAT-2 & Day-by-Day Planner",
      gd: "2. Inter-Branch Mock Group Discussion (GD)",
      cea: "3. Mandatory CEA-AON Assessment & SAB Guide",
      aptitude: "4. Aptitude Lecture Plan (Minute-by-Minute)",
      softskills: "5. Soft Skills Lecture Plan & Daily Books",
      cucat: "6. Evening CUCAT, Remedial & Quotient Quest",
      cohort: "7. Cohort Roster & Technical Master Section",
      policies: "8. Policies, Code of Conduct & Dress Code",
    };
    const heading = `<h2 class="panel-section-heading">${titles[tabName]}</h2>`;
    let content = "";
    switch (tabName) {
      case "overview":
        content = R.renderOverviewPanel(st, data);
        break;
      case "gd":
        content = R.renderGdPanel(st, data);
        break;
      case "cea":
        content = R.renderCeaPanel(st, data);
        break;
      case "aptitude":
        content = R.renderAptitudePanel(st, data, state.aptSheetOverride, state.aptFilter);
        break;
      case "softskills":
        content = R.renderSoftSkillsPanel(st, data, state.ssSheetOverride, state.ssFilter);
        break;
      case "cucat":
        content = R.renderCucatPanel(st, data);
        break;
      case "cohort":
        content = R.renderCohortPanel(st, data, state.cohortFilter);
        break;
      case "policies":
        content = R.renderPoliciesPanel(st, data);
        break;
    }
    panel.innerHTML = heading + content;
  }

  function renderAllPanels(st) {
    els.identityBanner.innerHTML = R.renderIdentityBanner(st);
    els.alertsStrip.innerHTML = R.renderAlertsStrip(st);
    ["overview", "gd", "cea", "aptitude", "softskills", "cucat", "cohort", "policies"].forEach((t) =>
      renderPanel(t, st)
    );
  }

  function setActiveTab(tabName) {
    state.activeTab = tabName;
    if (state.showAll) {
      toggleShowAll(false);
    }
    document.querySelectorAll(".tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("active", p.id === `panel-${tabName}`);
    });
  }

  function toggleShowAll(forceVal) {
    state.showAll = typeof forceVal === "boolean" ? forceVal : !state.showAll;
    els.tabPanels.classList.toggle("show-all", state.showAll);
    els.expandAllBtn.classList.toggle("active", state.showAll);
    els.expandAllBtn.textContent = state.showAll ? "▤ Tabbed View" : "▤ Show All Sections";
  }

  // Event Listeners
  els.input.addEventListener("input", () => {
    const val = els.input.value;
    els.clearBtn.classList.toggle("hidden", !val);
    if (!val.trim()) {
      hideAutocomplete();
      return;
    }
    renderAutocomplete(findMatches(val));
  });

  els.input.addEventListener("keydown", (e) => {
    const items = els.acMenu.querySelectorAll(".ac-item");
    if (e.key === "ArrowDown" && !els.acMenu.classList.contains("hidden") && items.length) {
      e.preventDefault();
      state.acIndex = (state.acIndex + 1) % items.length;
      items.forEach((el, i) => el.classList.toggle("selected", i === state.acIndex));
      items[state.acIndex].scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp" && !els.acMenu.classList.contains("hidden") && items.length) {
      e.preventDefault();
      state.acIndex = (state.acIndex - 1 + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle("selected", i === state.acIndex));
      items[state.acIndex].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (state.acIndex >= 0 && state.acMatches[state.acIndex]) {
        const picked = state.acMatches[state.acIndex];
        if (picked.type === "group") {
          openGroupsExplorer({ kind: picked.kind, selectedId: picked.id, resetFilters: true });
        } else {
          loadUid(picked.uid);
        }
      } else {
        loadUid(els.input.value);
      }
    } else if (e.key === "Escape") {
      hideAutocomplete();
    }
  });

  if (els.brandHomeBtn) {
    els.brandHomeBtn.addEventListener("click", () => {
      els.input.value = "";
      hideAutocomplete();
      showWelcome();
    });
  }
  if (els.modeLookupBtn) {
    els.modeLookupBtn.addEventListener("click", () => setMode("lookup"));
  }
  if (els.modeGroupsBtn) {
    els.modeGroupsBtn.addEventListener("click", () => openGroupsExplorer());
  }
  if (els.openExplorerCta) {
    els.openExplorerCta.addEventListener("click", () => openGroupsExplorer());
  }

  els.lookupBtn.addEventListener("click", () => loadUid(els.input.value));
  els.clearBtn.addEventListener("click", () => {
    els.input.value = "";
    hideAutocomplete();
    showWelcome();
    els.input.focus();
  });

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (e.key === "/" && document.activeElement !== els.input && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      e.preventDefault();
      els.input.focus();
      els.input.select();
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) {
      hideAutocomplete();
    }

    const acGroup = e.target.closest("[data-ac-group]");
    if (acGroup) {
      const spec = acGroup.dataset.acGroup;
      const idx = spec.indexOf(":");
      openGroupsExplorer({
        kind: spec.slice(0, idx),
        selectedId: spec.slice(idx + 1),
        resetFilters: true,
      });
      return;
    }

    const acItem = e.target.closest("[data-ac-uid]");
    if (acItem) {
      loadUid(acItem.dataset.acUid);
      return;
    }

    const openGroupBtn = e.target.closest("[data-open-group]");
    if (openGroupBtn) {
      const spec = openGroupBtn.dataset.openGroup;
      const idx = spec.indexOf(":");
      openGroupsExplorer({
        kind: spec.slice(0, idx),
        selectedId: spec.slice(idx + 1),
        resetFilters: true,
      });
      return;
    }

    const sampleBtn = e.target.closest("[data-sample-uid]");
    if (sampleBtn) {
      loadUid(sampleBtn.dataset.sampleUid);
      return;
    }

    const jumpBtn = e.target.closest("[data-jump-uid]");
    if (jumpBtn) {
      loadUid(jumpBtn.dataset.jumpUid);
      return;
    }

    const tabBtn = e.target.closest(".tab-btn");
    if (tabBtn && tabBtn.dataset.tab) {
      setActiveTab(tabBtn.dataset.tab);
      return;
    }

    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      const txt = copyBtn.dataset.copy;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(txt).then(() => {
          const prev = copyBtn.textContent;
          copyBtn.textContent = "✓ Copied";
          setTimeout(() => (copyBtn.textContent = prev), 1200);
        });
      }
    }
  });

  els.expandAllBtn.addEventListener("click", () => toggleShowAll());

  // Delegated handlers inside All-Groups Explorer
  if (els.groupsExplorerView) {
    els.groupsExplorerView.addEventListener("click", (e) => {
      const kindBtn = e.target.closest("[data-exp-kind]");
      if (kindBtn) {
        state.explorer.kind = kindBtn.dataset.expKind;
        state.explorer.selectedId = null;
        renderGroupsExplorer();
        syncExplorerHash();
        return;
      }

      const cardBtn = e.target.closest("[data-select-group]");
      if (cardBtn) {
        state.explorer.selectedId = cardBtn.dataset.selectGroup;
        renderGroupsExplorer();
        syncExplorerHash();
        return;
      }

      if (e.target.closest("#expResetBtn")) {
        state.explorer.query = "";
        state.explorer.slot = "";
        state.explorer.tier = "";
        state.explorer.cluster = "";
        state.explorer.gdDate = "";
        state.explorer.gdVenue = "";
        state.explorer.techSubject = "";
        state.explorer.ceaDate = "";
        state.explorer.ceaType = "";
        state.explorer.selectedId = null;
        renderGroupsExplorer();
        syncExplorerHash();
      }
    });

    els.groupsExplorerView.addEventListener("change", (e) => {
      const id = e.target.id;
      const val = e.target.value;
      if (id === "expSlotFilter") state.explorer.slot = val;
      else if (id === "expTierFilter") state.explorer.tier = val;
      else if (id === "expClusterFilter") state.explorer.cluster = val;
      else if (id === "expGdDateFilter") state.explorer.gdDate = val;
      else if (id === "expGdVenueFilter") state.explorer.gdVenue = val;
      else if (id === "expTechSubjFilter") state.explorer.techSubject = val;
      else if (id === "expCeaDateFilter") state.explorer.ceaDate = val;
      else if (id === "expCeaTypeFilter") state.explorer.ceaType = val;
      else return;

      state.explorer.selectedId = null;
      renderGroupsExplorer();
      syncExplorerHash();
    });

    els.groupsExplorerView.addEventListener("input", (e) => {
      if (e.target.id !== "expSearchInput") return;
      const val = e.target.value;
      const pos = e.target.selectionStart;
      state.explorer.query = val;
      renderGroupsExplorer();
      const reEl = document.getElementById("expSearchInput");
      if (reEl) {
        reEl.focus();
        if (typeof pos === "number") {
          try {
            reEl.setSelectionRange(pos, pos);
          } catch (_) {}
        }
      }
    });
  }

  // Delegated handlers for interactive plan sheet switchers & filters
  els.tabPanels.addEventListener("change", (e) => {
    if (!state.activeUid) return;
    const st = students[state.activeUid];
    if (e.target.id === "aptSheetSelect") {
      state.aptSheetOverride = e.target.value;
      renderPanel("aptitude", st);
    } else if (e.target.id === "ssSheetSelect") {
      state.ssSheetOverride = e.target.value;
      renderPanel("softskills", st);
    }
  });

  els.tabPanels.addEventListener("input", (e) => {
    if (!state.activeUid) return;
    const st = students[state.activeUid];
    const id = e.target.id;
    const val = e.target.value;
    const pos = e.target.selectionStart;
    if (id === "aptFilterInput") {
      state.aptFilter = val;
      renderPanel("aptitude", st);
    } else if (id === "ssFilterInput") {
      state.ssFilter = val;
      renderPanel("softskills", st);
    } else if (id === "cohortFilterInput") {
      state.cohortFilter = val;
      renderPanel("cohort", st);
    } else {
      return;
    }
    const reEl = document.getElementById(id);
    if (reEl) {
      reEl.focus();
      if (typeof pos === "number") {
        try {
          reEl.setSelectionRange(pos, pos);
        } catch (_) {}
      }
    }
  });

  function applyHashRoute() {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) return;
    const params = new URLSearchParams(raw);
    const uid = params.get("uid");
    const view = params.get("view");
    if (uid) {
      loadUid(uid, false);
    } else if (view === "groups") {
      openGroupsExplorer({
        kind: params.get("kind") || "dcpd",
        selectedId: params.get("group") || null,
        resetFilters: true,
        skipHash: true,
        noScroll: true,
      });
    }
  }

  // Boot from URL hash if present
  initWelcome();
  applyHashRoute();
  window.addEventListener("hashchange", applyHashRoute);
})();
