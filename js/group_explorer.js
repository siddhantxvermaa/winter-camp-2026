/* All Groups Directory & Search Explorer: DCPD G1-G113, Mock GD Groups, Technical Sections, and CEA Rooms */

window.GroupExplorer = (function () {
  function esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function tierBadge(category) {
    if (!category) return `<span class="badge badge-neutral">WWC-C</span>`;
    const cls =
      category === "Gold" ? "badge-gold" : category === "Silver" ? "badge-silver" : "badge-bronze";
    return `<span class="badge ${cls}">${esc(category)}</span>`;
  }

  function uidButton(uid) {
    return `<button type="button" class="uid-link" data-jump-uid="${esc(uid)}">${esc(uid)}</button>`;
  }

  function numExtract(s) {
    const m = String(s || "").match(/\d+/);
    return m ? parseInt(m[0], 10) : 9999;
  }

  function buildCatalog(data) {
    const students = data.students;

    // 1. DCPD Groups G1..G113
    const dcpdList = Object.keys(data.dcpdGroupsIndex)
      .sort((a, b) => numExtract(a) - numExtract(b))
      .map((grp) => {
        const uids = data.dcpdGroupsIndex[grp];
        const b1 = data.b1Groups[grp] || null;
        const members = uids.map((u) => students[u]).filter(Boolean);
        const branches = Array.from(new Set(members.map((m) => m.branch)));
        const nums = members.map((m) => Number(m.dcpd.amcat.avg1_EQL)).filter(Number.isFinite);
        const minScore = nums.length ? Math.min(...nums) : 0;
        const maxScore = nums.length ? Math.max(...nums) : 0;
        const slot = numExtract(grp) <= 48 ? "WWC-B" : "WWC-C";
        const cluster = b1 ? b1.branchCluster : "BE-CSE/IT";
        const category = b1 ? b1.category : "";
        const scoreRange = b1 ? b1.scoreRangeELQ : `${maxScore}-${minScore}`;
        const amRoom = b1 ? `${b1.morning.venue} (${b1.morning.subject})` : "See WWC-C Notice";
        const pmRoom = b1 ? `${b1.afternoon.venue} (${b1.afternoon.subject})` : "See WWC-C Notice";
        const memberHaystack = members.map((m) => `${m.uid} ${m.name} ${m.branch}`).join(" ").toLowerCase();
        const metaHaystack = `${grp} ${slot} ${category} ${cluster} ${branches.join(" ")} ${amRoom} ${pmRoom}`.toLowerCase();
        return {
          id: grp,
          slot,
          category,
          cluster,
          branches,
          count: members.length,
          scoreRange,
          b1,
          members,
          metaHaystack,
          memberHaystack,
        };
      });

    // 2. GD Groups (162)
    const gdList = Object.keys(data.gdGroups)
      .sort((a, b) => {
        const ga = data.gdGroups[a];
        const gb = data.gdGroups[b];
        if (ga.date !== gb.date) return ga.date.localeCompare(gb.date);
        return numExtract(ga.gdGroup) - numExtract(gb.gdGroup);
      })
      .map((key) => {
        const g = data.gdGroups[key];
        const members = g.seats.map((s) => ({
          seat: s.seat,
          uid: s.uid,
          student: students[s.uid] || null,
        }));
        const memberHaystack = members
          .map((m) => `${m.uid} ${m.student ? m.student.name + " " + m.student.branch + " " + (m.student.dcpd ? m.student.dcpd.group : "") : ""}`)
          .join(" ")
          .toLowerCase();
        const metaHaystack = `${g.gdGroup} ${g.date} ${g.time} ${g.venue}`.toLowerCase();
        return {
          id: key,
          gdGroup: g.gdGroup,
          date: g.date,
          time: g.time,
          venue: g.venue,
          members,
          count: members.length,
          metaHaystack,
          memberHaystack,
        };
      });

    // 3. Technical Sections (26_WWC_G1..G22)
    const techList = Object.keys(data.techSectionsIndex)
      .sort((a, b) => numExtract(a.replace("26_WWC_", "")) - numExtract(b.replace("26_WWC_", "")))
      .map((sec) => {
        const uids = data.techSectionsIndex[sec];
        const members = uids.map((u) => students[u]).filter(Boolean);
        const subjects = Array.from(new Set(members.map((m) => m.technical.subject).filter(Boolean)));
        const rooms = Array.from(new Set(members.map((m) => m.technical.roomBlock).filter(Boolean)));
        const memberHaystack = members
          .map((m) => `${m.uid} ${m.name} ${m.technical.masterName} ${m.technical.roomBlock}`)
          .join(" ")
          .toLowerCase();
        const metaHaystack = `${sec} ${subjects.join(" ")} ${rooms.join(" ")}`.toLowerCase();
        return {
          id: sec,
          section: sec,
          subject: subjects.join(" / "),
          rooms,
          count: members.length,
          members,
          metaHaystack,
          memberHaystack,
        };
      });

    // 4. CEA Exam Rooms
    const ceaList = Object.keys(data.ceaRoomsIndex)
      .sort()
      .map((rkey) => {
        const uids = data.ceaRoomsIndex[rkey];
        const members = uids.map((u) => students[u]).filter(Boolean);
        const sample = members[0] && members[0].cea ? members[0].cea : null;
        const [dateIso, blockRoom] = rkey.split("|");
        const memberHaystack = members
          .map((m) => `${m.uid} ${m.name} ${m.cea ? m.cea.ceaBranch : ""} ${m.dcpd ? m.dcpd.group : ""}`)
          .join(" ")
          .toLowerCase();
        const metaHaystack = `${blockRoom} ${dateIso} ${sample ? sample.date + " " + sample.roomType + " " + sample.laptopStatus : ""}`.toLowerCase();
        return {
          id: rkey,
          blockRoom,
          dateIso,
          dateDisplay: sample ? sample.date : dateIso,
          roomType: sample ? sample.roomType : "",
          laptopStatus: sample ? sample.laptopStatus : "",
          laptopRequired: sample ? sample.laptopRequired : false,
          count: members.length,
          members,
          metaHaystack,
          memberHaystack,
        };
      });

    return { dcpdList, gdList, techList, ceaList };
  }

  function render(container, data, state) {
    if (!container._catalog) {
      container._catalog = buildCatalog(data);
    }
    const cat = container._catalog;
    const q = (state.query || "").trim().toLowerCase();
    const kind = state.kind || "dcpd";

    const kindTabs = [
      { id: "dcpd", label: `DCPD Camp Groups (${cat.dcpdList.length})` },
      { id: "gd", label: `Mock GD Groups (${cat.gdList.length})` },
      { id: "tech", label: `Technical Sections (${cat.techList.length})` },
      { id: "cea", label: `CEA Exam Rooms (${cat.ceaList.length})` },
    ];

    let filtersHtml = "";
    let items = [];

    if (kind === "dcpd") {
      const clusters = Array.from(new Set(cat.dcpdList.map((x) => x.cluster)));
      filtersHtml = `
        <select id="expSlotFilter" class="plan-input" style="min-width:150px;">
          <option value="">All Slots (WWC-B &amp; C)</option>
          <option value="WWC-B" ${state.slot === "WWC-B" ? "selected" : ""}>WWC-B (G1–G48 · 15–21 Dec)</option>
          <option value="WWC-C" ${state.slot === "WWC-C" ? "selected" : ""}>WWC-C (G49–G113 · 22–29 Dec)</option>
        </select>
        <select id="expTierFilter" class="plan-input" style="min-width:130px;">
          <option value="">All Tiers</option>
          <option value="Gold" ${state.tier === "Gold" ? "selected" : ""}>Gold</option>
          <option value="Silver" ${state.tier === "Silver" ? "selected" : ""}>Silver</option>
          <option value="Bronze" ${state.tier === "Bronze" ? "selected" : ""}>Bronze</option>
          <option value="WWC-C" ${state.tier === "WWC-C" ? "selected" : ""}>WWC-C (CSE/IT)</option>
        </select>
        <select id="expClusterFilter" class="plan-input" style="min-width:165px;">
          <option value="">All Branch Clusters</option>
          ${clusters.map((c) => `<option value="${esc(c)}" ${state.cluster === c ? "selected" : ""}>${esc(c)}</option>`).join("")}
        </select>
      `;

      items = cat.dcpdList.filter((g) => {
        if (state.slot && g.slot !== state.slot) return false;
        if (state.tier) {
          if (state.tier === "WWC-C" && g.slot !== "WWC-C") return false;
          if (state.tier !== "WWC-C" && g.category !== state.tier) return false;
        }
        if (state.cluster && g.cluster !== state.cluster) return false;
        if (q) {
          return g.metaHaystack.includes(q) || g.memberHaystack.includes(q);
        }
        return true;
      });
    } else if (kind === "gd") {
      const venues = Array.from(new Set(cat.gdList.map((x) => x.venue))).sort();
      filtersHtml = `
        <select id="expGdDateFilter" class="plan-input" style="min-width:150px;">
          <option value="">All GD Dates</option>
          <option value="15th Dec'26" ${state.gdDate === "15th Dec'26" ? "selected" : ""}>15th Dec'26 (79 groups)</option>
          <option value="16th Dec'26" ${state.gdDate === "16th Dec'26" ? "selected" : ""}>16th Dec'26 (83 groups)</option>
        </select>
        <select id="expGdVenueFilter" class="plan-input" style="min-width:130px;">
          <option value="">All Venues</option>
          ${venues.map((v) => `<option value="${esc(v)}" ${state.gdVenue === v ? "selected" : ""}>${esc(v)}</option>`).join("")}
        </select>
      `;
      items = cat.gdList.filter((g) => {
        if (state.gdDate && g.date !== state.gdDate) return false;
        if (state.gdVenue && g.venue !== state.gdVenue) return false;
        if (q) return g.metaHaystack.includes(q) || g.memberHaystack.includes(q);
        return true;
      });
    } else if (kind === "tech") {
      const subjects = Array.from(new Set(cat.techList.map((x) => x.subject))).sort();
      filtersHtml = `
        <select id="expTechSubjFilter" class="plan-input" style="min-width:220px;">
          <option value="">All Technical Subjects</option>
          ${subjects.map((s) => `<option value="${esc(s)}" ${state.techSubject === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
        </select>
      `;
      items = cat.techList.filter((g) => {
        if (state.techSubject && g.subject !== state.techSubject) return false;
        if (q) return g.metaHaystack.includes(q) || g.memberHaystack.includes(q);
        return true;
      });
    } else if (kind === "cea") {
      filtersHtml = `
        <select id="expCeaDateFilter" class="plan-input" style="min-width:150px;">
          <option value="">All CEA Dates</option>
          <option value="2026-12-15" ${state.ceaDate === "2026-12-15" ? "selected" : ""}>15-Dec-2026 (Tue)</option>
          <option value="2026-12-16" ${state.ceaDate === "2026-12-16" ? "selected" : ""}>16-Dec-2026 (Wed)</option>
        </select>
        <select id="expCeaTypeFilter" class="plan-input" style="min-width:170px;">
          <option value="">All Room Types</option>
          <option value="Lab" ${state.ceaType === "Lab" ? "selected" : ""}>Lab (Laptop Not Req)</option>
          <option value="MPR" ${state.ceaType === "MPR" ? "selected" : ""}>MPR (Laptop Required)</option>
        </select>
      `;
      items = cat.ceaList.filter((g) => {
        if (state.ceaDate && g.dateIso !== state.ceaDate) return false;
        if (state.ceaType && g.roomType !== state.ceaType) return false;
        if (q) return g.metaHaystack.includes(q) || g.memberHaystack.includes(q);
        return true;
      });
    }

    // Ensure a valid selected group id
    if (!items.some((x) => x.id === state.selectedId)) {
      state.selectedId = items.length ? items[0].id : null;
    }
    const selectedItem = items.find((x) => x.id === state.selectedId) || null;

    // Render left group cards
    const cardsHtml = items.length
      ? items
          .map((item) => {
            const isSel = selectedItem && item.id === selectedItem.id;
            let title = "";
            let badgeHtml = "";
            let metaHtml = "";
            let matchHtml = "";

            if (kind === "dcpd") {
              title = `Group ${item.id}`;
              badgeHtml = `${tierBadge(item.category)} <span class="badge badge-neutral">${item.count} students</span>`;
              metaHtml = `
                <span>${esc(item.cluster)}</span> ·
                <span class="mono">ELQ ${esc(item.scoreRange)}</span>
                ${item.b1 ? `<br><span>AM: <code>${esc(item.b1.morning.venue)}</code> (${esc(item.b1.morning.subject)}) · PM: <code>${esc(item.b1.afternoon.venue)}</code></span>` : `<br><span>WWC-C · 22–29 Dec 2026</span>`}
              `;
              if (q && item.memberHaystack.includes(q)) {
                const hits = item.members.filter((m) => `${m.uid} ${m.name} ${m.branch}`.toLowerCase().includes(q));
                if (hits.length) {
                  matchHtml = `<div class="group-match-preview">Matches ${hits.length} member(s): ${hits.slice(0, 2).map((h) => `${esc(h.name)} (${esc(h.uid)})`).join(", ")}${hits.length > 2 ? ` +${hits.length - 2} more` : ""}</div>`;
                }
              }
            } else if (kind === "gd") {
              title = `${item.gdGroup} · ${item.date}`;
              badgeHtml = `<span class="badge badge-blue">${esc(item.venue)}</span> <span class="badge badge-neutral">${esc(item.time)}</span>`;
              metaHtml = `<span>${item.count} inter-branch participants</span>`;
              if (q && item.memberHaystack.includes(q)) {
                const hits = item.members.filter((m) => `${m.uid} ${m.student ? m.student.name : ""}`.toLowerCase().includes(q));
                if (hits.length) {
                  matchHtml = `<div class="group-match-preview">Matches: ${hits.slice(0, 2).map((h) => `${esc(h.seat)} ${esc(h.student ? h.student.name : h.uid)}`).join(", ")}</div>`;
                }
              }
            } else if (kind === "tech") {
              title = item.section;
              badgeHtml = `<span class="badge badge-neutral">${item.count} students</span>`;
              metaHtml = `<span>${esc(item.subject)}</span> · <span class="mono">${esc(item.rooms.join(", "))}</span>`;
              if (q && item.memberHaystack.includes(q)) {
                const hits = item.members.filter((m) => `${m.uid} ${m.name} ${m.technical.masterName}`.toLowerCase().includes(q));
                if (hits.length) {
                  matchHtml = `<div class="group-match-preview">Matches: ${hits.slice(0, 2).map((h) => `${esc(h.name)} (${esc(h.uid)})`).join(", ")}</div>`;
                }
              }
            } else if (kind === "cea") {
              title = `${item.blockRoom} (${item.roomType})`;
              badgeHtml = `<span class="badge ${item.laptopRequired ? "badge-red" : "badge-green"}">${item.laptopRequired ? "Laptop Req" : "Lab PC"}</span>`;
              metaHtml = `<span>${esc(item.dateDisplay)} · ${item.count} examinees</span>`;
              if (q && item.memberHaystack.includes(q)) {
                const hits = item.members.filter((m) => `${m.uid} ${m.name}`.toLowerCase().includes(q));
                if (hits.length) {
                  matchHtml = `<div class="group-match-preview">Matches: ${hits.slice(0, 2).map((h) => `${esc(h.name)} (${esc(h.uid)})`).join(", ")}</div>`;
                }
              }
            }

            return `
              <button type="button" class="group-card-btn ${isSel ? "selected" : ""}" data-select-group="${esc(item.id)}">
                <div class="group-card-top">
                  <span class="group-card-title">${esc(title)}</span>
                  <span style="display:flex;gap:5px;flex-wrap:wrap;">${badgeHtml}</span>
                </div>
                <div class="group-card-meta">${metaHtml}</div>
                ${matchHtml}
              </button>
            `;
          })
          .join("")
      : `<div class="card"><p style="margin:0;color:var(--text-soft);">No groups match your current search and filters.</p></div>`;

    // Render right detail pane for selectedItem
    let detailHtml = `<div class="card"><p style="margin:0;color:var(--text-soft);">Select any group on the left to see everyone sorted in it.</p></div>`;
    if (selectedItem) {
      if (kind === "dcpd") {
        const g = selectedItem;
        const b1 = g.b1;
        const rows = g.members
          .map((m) => {
            const isHit = q && `${m.uid} ${m.name} ${m.branch}`.toLowerCase().includes(q);
            const a = m.dcpd.amcat;
            return `
              <tr class="${isHit ? "highlight-row" : ""}">
                <td class="mono">#${m.dcpd.rankInGroup}</td>
                <td class="mono">${m.dcpd.srNo}</td>
                <td>${uidButton(m.uid)}</td>
                <td><strong>${esc(m.name)}</strong></td>
                <td>${esc(m.branch)}</td>
                <td class="mono">${esc(a.E)} / ${esc(a.Q)} / ${esc(a.L)}</td>
                <td class="mono"><strong>${esc(a.avg1_EQL)}</strong></td>
                <td class="mono">${m.gd ? `${esc(m.gd.date.split(" ")[0])} · ${esc(m.gd.venue)} (${esc(m.gd.gdGroup)})` : "—"}</td>
                <td class="mono">${m.cea ? `${esc(m.cea.dateIso.slice(5))} · ${esc(m.cea.block)}-${esc(m.cea.roomNo)}` : "—"}</td>
                <td class="mono">${m.technical ? esc(m.technical.section) : "—"}</td>
              </tr>
            `;
          })
          .join("");

        detailHtml = `
          <div class="card">
            <h3>
              <span>Group ${esc(g.id)} — ${esc(g.cluster)} (${g.count} Students)</span>
              <span style="display:flex;gap:6px;flex-wrap:wrap;">${tierBadge(g.category)} <span class="badge badge-blue">${esc(g.slot)}</span></span>
            </h3>
            <div class="kv-grid" style="margin-bottom:14px;">
              <div class="kv-box"><div class="kv-k">ELQ Score Range</div><div class="kv-v mono">${esc(g.scoreRange)}</div></div>
              <div class="kv-box"><div class="kv-k">Branches Present</div><div class="kv-v" style="font-size:12.5px;">${esc(g.branches.join(", "))}</div></div>
              ${
                b1
                  ? `<div class="kv-box"><div class="kv-k">Morning (9:30–12:35)</div><div class="kv-v">${esc(b1.morning.venue)} · ${esc(b1.morning.subject)} ${b1.morning.sharedWith.length ? `<span class="badge badge-amber" style="margin-left:4px;">Shared w/ ${esc(b1.morning.sharedWith.join(","))}</span>` : ""}</div></div>
                     <div class="kv-box"><div class="kv-k">Afternoon (1:25–4:30)</div><div class="kv-v">${esc(b1.afternoon.venue)} · ${esc(b1.afternoon.subject)} ${b1.afternoon.sharedWith.length ? `<span class="badge badge-amber" style="margin-left:4px;">Shared w/ ${esc(b1.afternoon.sharedWith.join(","))}</span>` : ""}</div></div>`
                  : `<div class="kv-box"><div class="kv-k">Camp Dates</div><div class="kv-v">22nd Dec – 29th Dec 2026 (WWC-C)</div></div>`
              }
            </div>
            <div class="table-wrap" style="max-height:60vh;overflow-y:auto;">
              <table>
                <thead>
                  <tr><th>Rank</th><th>Sr.</th><th>UID</th><th>Student Name</th><th>Branch</th><th>E / Q / L</th><th>Avg-1</th><th>Mock GD</th><th>CEA Room</th><th>Tech Sec</th></tr>
                </thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      } else if (kind === "gd") {
        const g = selectedItem;
        const rows = g.members
          .map((m) => {
            const p = m.student;
            const isHit = q && `${m.uid} ${p ? p.name + " " + p.branch : ""}`.toLowerCase().includes(q);
            return `
              <tr class="${isHit ? "highlight-row" : ""}">
                <td class="mono"><strong>${esc(m.seat)}</strong></td>
                <td>${uidButton(m.uid)}</td>
                <td><strong>${esc(p ? p.name : "—")}</strong></td>
                <td>${esc(p ? p.branch : "—")}</td>
                <td class="mono">${esc(p && p.dcpd ? p.dcpd.group : "—")}</td>
                <td>${p && p.dcpd ? tierBadge(p.dcpd.category) : "—"}</td>
              </tr>
            `;
          })
          .join("");
        detailHtml = `
          <div class="card">
            <h3>
              <span>${esc(g.gdGroup)} — ${esc(g.date)} (${esc(g.time)})</span>
              <span class="badge badge-blue">Venue ${esc(g.venue)}</span>
            </h3>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Seat</th><th>UID</th><th>Student Name</th><th>Branch</th><th>DCPD Group</th><th>Tier</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      } else if (kind === "tech") {
        const g = selectedItem;
        const rows = g.members
          .map((m) => {
            const isHit = q && `${m.uid} ${m.name} ${m.technical.masterName}`.toLowerCase().includes(q);
            return `
              <tr class="${isHit ? "highlight-row" : ""}">
                <td class="mono">${esc(m.technical.masterSrNo)}</td>
                <td>${uidButton(m.uid)}</td>
                <td><strong>${esc(m.name)}</strong>${m.technical.masterName.toUpperCase() !== m.name.toUpperCase() ? ` <span class="badge badge-neutral">Master: ${esc(m.technical.masterName)}</span>` : ""}</td>
                <td class="mono">${esc(m.technical.roomBlock)}</td>
                <td class="mono">${m.dcpd ? esc(m.dcpd.group) : "Master-Only"}</td>
                <td>${m.dcpd ? tierBadge(m.dcpd.category) : "—"}</td>
              </tr>
            `;
          })
          .join("");
        detailHtml = `
          <div class="card">
            <h3>
              <span>${esc(g.section)} — ${esc(g.subject)}</span>
              <span class="badge badge-neutral">${g.count} Students · Room ${esc(g.rooms.join(", "))}</span>
            </h3>
            <div class="table-wrap" style="max-height:64vh;overflow-y:auto;">
              <table>
                <thead><tr><th>S.No.</th><th>UID</th><th>Student Name</th><th>Room / Block</th><th>DCPD Group</th><th>Tier</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      } else if (kind === "cea") {
        const g = selectedItem;
        const rows = g.members
          .map((m) => {
            const isHit = q && `${m.uid} ${m.name}`.toLowerCase().includes(q);
            return `
              <tr class="${isHit ? "highlight-row" : ""}">
                <td class="mono">${esc(m.cea.srNo)}</td>
                <td>${uidButton(m.uid)}</td>
                <td><strong>${esc(m.name)}</strong></td>
                <td>${esc(m.cea.ceaBranch)}</td>
                <td class="mono">${m.dcpd ? esc(m.dcpd.group) : "—"}</td>
                <td>${m.dcpd ? tierBadge(m.dcpd.category) : "—"}</td>
              </tr>
            `;
          })
          .join("");
        detailHtml = `
          <div class="card">
            <h3>
              <span>CEA Room ${esc(g.blockRoom)} (${esc(g.roomType)}) · ${esc(g.dateDisplay)}</span>
              <span class="badge ${g.laptopRequired ? "badge-red" : "badge-green"}">${esc(g.laptopStatus)}</span>
            </h3>
            <div class="table-wrap" style="max-height:64vh;overflow-y:auto;">
              <table>
                <thead><tr><th>Sr. No.</th><th>UID</th><th>Student Name</th><th>CEA Exact Branch</th><th>DCPD Group</th><th>Tier</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </div>
        `;
      }
    }

    container.innerHTML = `
      <div class="card explorer-header-card">
        <div class="hero-eyebrow">All Groups Directory · Find Your Squad &amp; Roommates</div>
        <h2 style="margin:0 0 8px;font-size:24px;letter-spacing:-0.02em;">Browse &amp; Search All Winter Camp Groups</h2>
        <p style="margin:0 0 16px;color:var(--text-muted);font-size:13.5px;">
          Search by <strong>group number</strong> (<code>G14</code>, <code>GD G39</code>, <code>26_WWC_G10</code>), <strong>any student's name or UID</strong>, <strong>branch</strong>, or <strong>room</strong> to see everyone sorted into that group. Click any UID to open their complete dossier.
        </p>

        <div class="tabs-bar" style="margin-bottom:14px;">
          <div class="tabs-list">
            ${kindTabs
              .map(
                (t) => `<button type="button" class="tab-btn ${t.id === kind ? "active" : ""}" data-exp-kind="${t.id}">${esc(t.label)}</button>`
              )
              .join("")}
          </div>
          <span class="badge badge-blue">Showing ${items.length} matching group(s)</span>
        </div>

        <div class="plan-toolbar" style="margin-bottom:0;">
          <input
            id="expSearchInput"
            class="plan-input"
            type="search"
            style="flex:1 1 280px;"
            placeholder="Search by group (G14, GD G1, 26_WWC_G5), student name, UID, branch, or room..."
            value="${esc(state.query || "")}"
          />
          ${filtersHtml}
          <button id="expResetBtn" class="btn-outline-sm" type="button">Reset Filters</button>
        </div>
      </div>

      <div class="explorer-layout">
        <div class="group-list-pane" id="expGroupListPane">${cardsHtml}</div>
        <div class="group-detail-pane">${detailHtml}</div>
      </div>
    `;
  }

  return { render };
})();
