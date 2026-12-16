/* Renderers for every UID dossier section — exact source-backed data, zero guesswork. */

window.CampRenderers = (function () {
  function esc(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function nl2br(val) {
    return esc(val).replace(/\n/g, "<br>");
  }

  function tierBadge(category) {
    if (!category) return `<span class="badge badge-neutral">Tier N/A</span>`;
    const cls =
      category === "Gold" ? "badge-gold" : category === "Silver" ? "badge-silver" : "badge-bronze";
    return `<span class="badge ${cls}">${esc(category)} Tier</span>`;
  }

  function slotBadge(slot) {
    if (slot === "WWC-B") return `<span class="badge badge-blue">WWC-B · 15–21 Dec 2026</span>`;
    if (slot === "WWC-C") return `<span class="badge badge-amber">WWC-C · 22–29 Dec 2026</span>`;
    return `<span class="badge badge-neutral">${esc(slot)}</span>`;
  }

  function uidButton(uid) {
    return `<button type="button" class="uid-link" data-jump-uid="${esc(uid)}">${esc(uid)}</button>`;
  }

  function copyButton(text, label) {
    return `<button type="button" class="copy-btn" data-copy="${esc(text)}">📋 ${esc(label)}</button>`;
  }

  function inferCseTier(avg1) {
    const n = Number(avg1);
    if (!Number.isFinite(n)) return "Bronze";
    if (n >= 600) return "Gold";
    if (n >= 351) return "Silver";
    return "Bronze";
  }

  function getHalfForStudent(st) {
    if (!st.dcpd) return null;
    const g = st.dcpd.groupNum;
    if (st.campSlot === "WWC-B") {
      // Half 1: G1-G19 & G39-G42; Half 2: G20-G38 & G43-G48
      return (g >= 1 && g <= 19) || (g >= 39 && g <= 42) ? "WWC-B_Half1" : "WWC-B_Half2";
    }
    if (st.campSlot === "WWC-C") {
      return g <= 81 ? "WWC-C_Half1" : "WWC-C_Half2";
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 1. Identity Banner + Critical Alerts Strip
  // ---------------------------------------------------------------------------
  function renderIdentityBanner(st) {
    const d = st.dcpd;
    const cea = st.cea;
    const tech = st.technical;

    const nameDiffNote =
      tech && tech.masterName && tech.masterName.toUpperCase() !== st.name.toUpperCase()
        ? `<span class="badge badge-neutral" title="Name variant in WWC-2026-Student Master.xlsx">Master XLSX Name: ${esc(tech.masterName)}</span>`
        : "";

    const ceaBranchNote =
      cea && cea.ceaBranch && cea.ceaBranch !== st.branch
        ? `<span class="badge badge-neutral">CEA Exact Branch: ${esc(cea.ceaBranch)}</span>`
        : "";

    const avg1 = d ? d.amcat.avg1_EQL : "—";
    const avg2 = d && d.amcat.avg2_QL !== "" ? d.amcat.avg2_QL : "—";
    const grpVal = d ? d.group : "—";
    const rankVal = d ? `#${d.rankInGroup} / ${d.actualGroupCount}` : "—";

    return `
      <div class="id-top-row">
        <div>
          <h2 class="id-name">
            <span>${esc(st.name)}</span>
            <span class="badge badge-uid">${esc(st.uid)}</span>
            ${copyButton(st.uid, "Copy UID")}
            ${copyButton(st.uid + "@cuchd.in", "Copy Email")}
          </h2>
          <div class="id-sub-row">
            ${slotBadge(st.campSlot)}
            ${d ? tierBadge(d.category) : ""}
            <span class="badge badge-neutral">${esc(st.branch)}</span>
            ${d ? `<button type="button" class="badge badge-blue badge-clickable" data-open-group="dcpd:${esc(d.group)}" title="See everyone sorted into ${esc(d.group)}">Group ${esc(d.group)} Roster ↗</button>` : ""}
            ${st.technical ? `<button type="button" class="badge badge-blue badge-clickable" data-open-group="tech:${esc(st.technical.section)}" title="See everyone in ${esc(st.technical.section)}">${esc(st.technical.section)} ↗</button>` : ""}
            ${ceaBranchNote}
            ${nameDiffNote}
            ${d ? `<span class="badge badge-neutral">WWC-B2 Sr. #${d.srNo} (Page ${d.listPage})</span>` : ""}
            ${d && d.branchCluster ? `<span class="badge badge-neutral">Cluster: ${esc(d.branchCluster)}</span>` : ""}
          </div>
        </div>

        <div class="id-metrics">
          <div class="mini-kpi">
            <div class="mini-kpi-label">DCPD Group</div>
            <div class="mini-kpi-val">${esc(grpVal)}</div>
          </div>
          <div class="mini-kpi">
            <div class="mini-kpi-label">Group Rank</div>
            <div class="mini-kpi-val">${esc(rankVal)}</div>
          </div>
          <div class="mini-kpi">
            <div class="mini-kpi-label">ELQ Avg-1</div>
            <div class="mini-kpi-val">${esc(avg1)}</div>
          </div>
          <div class="mini-kpi">
            <div class="mini-kpi-label">Q+L Avg-2</div>
            <div class="mini-kpi-val">${esc(avg2)}</div>
          </div>
        </div>
      </div>
    `;
  }

  function renderAlertsStrip(st) {
    const cards = [];

    // 1. CEA Alert
    if (st.cea) {
      const c = st.cea;
      cards.push(`
        <div class="alert-pill ${c.laptopRequired ? "warn" : "ok"}">
          <div class="alert-title">CEA-AON Assessment · ${esc(c.date)}</div>
          <div class="alert-body">${esc(c.block)}-${esc(c.roomNo)} (${esc(c.roomType)}) · Report ${esc(c.reportingTime)}</div>
          <div class="alert-sub">
            <strong>${c.laptopRequired ? "⚠ LAPTOP REQUIRED (Bring functional laptop + SAB tool)" : "✓ Laptop Not Required (University Computer Lab)"}</strong> · Sr. #${c.srNo}
          </div>
        </div>
      `);
    } else if (st.campSlot === "WWC-C") {
      const half = getHalfForStudent(st);
      const ceaDay = half === "WWC-C_Half1" ? "Day-2: 23-Dec-2026 (Wed)" : "Day-1: 22-Dec-2026 (Tue)";
      cards.push(`
        <div class="alert-pill amber">
          <div class="alert-title">CEA-AON Schedule (WWC-C)</div>
          <div class="alert-body">${esc(ceaDay)}</div>
          <div class="alert-sub">WWC-C CEA room seating plan is not in the WWC-B files shared; check CUIMS notices closer to Dec 22.</div>
        </div>
      `);
    }

    // 2. GD Alert
    if (st.gd) {
      const g = st.gd;
      cards.push(`
        <div class="alert-pill">
          <div class="alert-title">Mock Inter-Branch GD · ${esc(g.date)}</div>
          <div class="alert-body">${esc(g.time)} · Venue ${esc(g.venue)} · ${esc(g.gdGroup)} (Seat ${esc(g.seat)})</div>
          <div class="alert-sub">Mandatory attendance · Formals/CU Uniform · Zero slot changes allowed</div>
        </div>
      `);
    } else if (st.campSlot === "WWC-C") {
      const half = getHalfForStudent(st);
      const gdDay = half === "WWC-C_Half1" ? "Day-1: 22-Dec-2026 (Tue)" : "Day-2: 23-Dec-2026 (Wed)";
      cards.push(`
        <div class="alert-pill">
          <div class="alert-title">Mock Inter-Branch GD (WWC-C)</div>
          <div class="alert-body">${esc(gdDay)}</div>
          <div class="alert-sub">Exact WWC-C GD room/time slot plan is published separately by DCPD.</div>
        </div>
      `);
    }

    // 3. Classroom Sessions (B1)
    if (st.dcpd && st.dcpd.morningSession && st.dcpd.afternoonSession) {
      const am = st.dcpd.morningSession;
      const pm = st.dcpd.afternoonSession;
      cards.push(`
        <div class="alert-pill ok">
          <div class="alert-title">Classroom Venues (17–21 Dec)</div>
          <div class="alert-body">AM: ${esc(am.venue)} (${esc(am.subject)}) · PM: ${esc(pm.venue)} (${esc(pm.subject)})</div>
          <div class="alert-sub">9:30 AM – 12:35 PM &amp; 1:25 PM – 4:30 PM · Bring daily DCPD book (else marked Absent)</div>
        </div>
      `);
    }

    // 4. Technical Master Course
    if (st.technical) {
      const t = st.technical;
      const isEx = t.roomBlock.toUpperCase() === "EXEMPTED";
      cards.push(`
        <div class="alert-pill ${isEx ? "amber" : ""}">
          <div class="alert-title">Technical Course (Student Master)</div>
          <div class="alert-body">${esc(t.subject)}</div>
          <div class="alert-sub">Section: <strong>${esc(t.section)}</strong> · Room/Block: <strong>${esc(t.roomBlock)}</strong> · Master S.No. ${esc(t.masterSrNo)}</div>
        </div>
      `);
    }

    return cards.join("");
  }

  // ---------------------------------------------------------------------------
  // 2. Panel: Overview & Day-by-Day Planner
  // ---------------------------------------------------------------------------
  function renderOverviewPanel(st, data) {
    const ref = data.reference;
    const d = st.dcpd;
    const halfKey = getHalfForStudent(st);
    const planner = halfKey ? ref.dayWisePlanners[halfKey] : [];
    const bookRows = st.curriculumKeys.books ? data.booksDetails[st.curriculumKeys.books] || [] : [];

    // Resolve lecture plans for day-by-day summary
    const aptPlan = st.curriculumKeys.aptitude ? data.aptitudePlans[st.curriculumKeys.aptitude] : null;
    const ssPlan = st.curriculumKeys.softSkills ? data.softSkillsPlans[st.curriculumKeys.softSkills] : null;

    // 1. AMCAT-2 Breakdown
    let amcatHtml = "";
    if (d) {
      const a = d.amcat;
      const scoreBox = (label, val) => {
        const num = typeof val === "number" ? val : 0;
        const pct = Math.min(100, Math.max(0, (num / 900) * 100));
        return `
          <div class="score-box">
            <div class="kv-k">${esc(label)}</div>
            <div class="score-num">${esc(val === "" ? "—" : val)}</div>
            <div class="score-bar-track"><div class="score-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
          </div>
        `;
      };
      amcatHtml = `
        <div class="card">
          <h3>
            <span>AMCAT-2 Scores &amp; Group Placement</span>
            <span class="badge badge-neutral">Out of 900</span>
          </h3>
          <div class="score-cards">
            ${scoreBox("English (E)", a.E)}
            ${scoreBox("Quantitative (Q)", a.Q)}
            ${scoreBox("Logical (L)", a.L)}
            ${scoreBox("Average-1 (E,Q,L)", a.avg1_EQL)}
            ${scoreBox("Average-2 (Q,L) Tiebreaker", a.avg2_QL)}
          </div>
          <div class="callout info" style="margin-top:12px;">
            <strong>Group Formation Rule (Handbook Section F1):</strong>
            Groups are formed outside regular Sem-5 academic sections based on AMCAT-2 ELQ average (${d.scoreRangeELQ ? `Group ${d.group} ELQ range: <code>${esc(d.scoreRangeELQ)}</code>` : `Group ${d.group}`}), with Average-2 (Q,L) used as tiebreaker.
            Rank in ${esc(d.group)}: <strong>#${d.rankInGroup} of ${d.actualGroupCount}</strong> (WWC-B2 Master Sr. No. <strong>#${d.srNo}</strong>, PDF Page <strong>${d.listPage}</strong>).
          </div>
        </div>
      `;
    } else {
      amcatHtml = `
        <div class="card">
          <h3>Master-Only Record (Not Listed in WWC-B2 Non-Kargil List)</h3>
          <div class="callout amber">
            UID <strong>${esc(st.uid)}</strong> appears in <code>WWC-2026-Student Master.xlsx</code> (Technical course allocation) and is not present in <code>WWC-B2_Students' List_ BE- AIT &amp; Non-CSE.pdf</code>
            (typical for Kargil batch students who follow WWC-A 15–26 Dec, or students exempted from DCPD WWC-B).
          </div>
        </div>
      `;
    }

    // 2. Classroom Schedule & Exact Session Timings
    let classroomHtml = "";
    if (d && d.morningSession && d.afternoonSession) {
      const am = d.morningSession;
      const pm = d.afternoonSession;
      const amShared = am.sharedWith && am.sharedWith.length ? `<span class="badge badge-amber">Shared with ${esc(am.sharedWith.join(", "))}</span>` : `<span class="badge badge-green">Dedicated Room</span>`;
      const pmShared = pm.sharedWith && pm.sharedWith.length ? `<span class="badge badge-amber">Shared with ${esc(pm.sharedWith.join(", "))}</span>` : `<span class="badge badge-green">Dedicated Room</span>`;
      const tm = ref.sessionTimings;

      classroomHtml = `
        <div class="card">
          <h3>
            <span>Classroom Venue &amp; Sub-Session Timings (WWC-B1)</span>
            ${tierBadge(d.category)}
          </h3>
          <div class="grid-2" style="margin-bottom:0;">
            <div class="kv-box">
              <div class="kv-k">Morning Slot · ${esc(tm.morning.fullWindow)}</div>
              <div class="kv-v">${esc(am.subject)} — Venue <code>${esc(am.venue)}</code></div>
              <div style="margin-top:6px;font-size:12px;color:var(--text-muted);">
                Part 1: ${esc(tm.morning.part1)}<br>
                Break: ${esc(tm.morning.shortBreak)}<br>
                Part 2: ${esc(tm.morning.part2)}
              </div>
              <div style="margin-top:8px;">${amShared}</div>
            </div>
            <div class="kv-box">
              <div class="kv-k">Afternoon Slot · ${esc(tm.afternoon.fullWindow)}</div>
              <div class="kv-v">${esc(pm.subject)} — Venue <code>${esc(pm.venue)}</code></div>
              <div style="margin-top:6px;font-size:12px;color:var(--text-muted);">
                Part 1: ${esc(tm.afternoon.part1)}<br>
                Break: ${esc(tm.afternoon.shortBreak)}<br>
                Part 2: ${esc(tm.afternoon.part2)}
              </div>
              <div style="margin-top:8px;">${pmShared}</div>
            </div>
          </div>
          <div class="callout" style="margin-top:12px;">
            <strong>Lunch Break:</strong> ${esc(tm.lunchBreak)} &nbsp;|&nbsp;
            <strong>Optional Evening Remedial/Doubt:</strong> ${esc(tm.eveningRemedial)}
          </div>
        </div>
      `;
    }

    // 3. Day-by-Day Chronological Planner
    let plannerHtml = "";
    if (planner.length) {
      const cucats = ref.eveningCucat[st.campSlot] || [];
      const rowsHtml = planner.map((dayObj) => {
        const lRef = dayObj.lectureRef;
        let detail = "";
        let bookTxt = "—";
        let eveningTxt = "";

        if (dayObj.activity.includes("Mock Inter-Branch GD")) {
          if (st.gd) {
            detail = `<strong>GD Slot:</strong> ${esc(st.gd.time)} | Venue <code>${esc(st.gd.venue)}</code> | <strong>${esc(st.gd.gdGroup)} (Seat ${esc(st.gd.seat)})</strong>`;
          } else {
            detail = "Mandatory Mock Inter-Branch GD (see WWC-C notice for room/slot)";
          }
        } else if (dayObj.activity.includes("CEA-AON")) {
          if (st.cea) {
            detail = `<strong>Reporting:</strong> ${esc(st.cea.reportingTime)} | <code>${esc(st.cea.block)}-${esc(st.cea.roomNo)}</code> (${esc(st.cea.roomType)}) | <strong>${esc(st.cea.laptopStatus)}</strong>`;
          } else {
            detail = "Mandatory CEA-AON Assessment (Reporting 09:30 AM)";
          }
        } else if (lRef) {
          const aptLec = aptPlan && aptPlan.lectures[lRef - 1];
          const ssLec = ssPlan && ssPlan.lectures[lRef - 1];
          const aptTopics = aptLec ? aptLec.topics.map((t) => t.topic).join(", ") : "";
          const ssTopic = ssLec ? ssLec.topic : "";
          const bItem = bookRows[lRef - 1];
          bookTxt = bItem ? `${bItem.book} (${bItem.day} of classes)` : "See Lecture Plan";

          if (d && d.morningSession && d.afternoonSession) {
            const amTopics = d.morningSession.subject === "Aptitude" ? aptTopics : ssTopic;
            const pmTopics = d.afternoonSession.subject === "Aptitude" ? aptTopics : ssTopic;
            detail = `
              <div><strong>AM (${esc(d.morningSession.venue)} · ${esc(d.morningSession.subject)}):</strong> ${esc(amTopics || "As per LPS")}</div>
              <div><strong>PM (${esc(d.afternoonSession.venue)} · ${esc(d.afternoonSession.subject)}):</strong> ${esc(pmTopics || "As per LPS")}</div>
            `;
          } else {
            detail = `Lecture ${lRef} — Aptitude &amp; Soft Skills Sessions`;
          }
          if (dayObj.activity.includes("Quotient Quest")) {
            const comp = ref.competitions[st.campSlot];
            detail += `<div class="badge badge-amber" style="margin-top:4px;">🏆 ${esc(comp ? comp.name : "Quotient Quest")} · ${esc(comp ? comp.venue : "")}</div>`;
          }
        }

        // Match Evening CUCAT starting on this date
        const dateDot = dayObj.date
          .replace("-Dec-2026", ".12.2026")
          .replace(/^(\d)\./, "0$1.");
        const cucatMatch = cucats.find((c) => c.from === dateDot);
        if (cucatMatch) {
          eveningTxt = `CUCAT Day-${cucatMatch.day} (${cucatMatch.from} → ${cucatMatch.to}): <strong>${esc(cucatMatch.aptTopic)}</strong> + SS`;
        } else {
          eveningTxt = "Optional Remedial (4:45–5:30 PM, Block C1)";
        }

        return `
          <tr>
            <td><strong>${esc(dayObj.day)}</strong><br><span class="mono" style="font-size:11.5px;">${esc(dayObj.date)}</span><br><span style="color:var(--text-soft);font-size:11.5px;">${esc(dayObj.weekday)}</span></td>
            <td>${esc(dayObj.activity)}</td>
            <td>${detail}</td>
            <td><strong>${esc(bookTxt)}</strong></td>
            <td style="font-size:12px;">${eveningTxt}</td>
          </tr>
        `;
      }).join("");

      plannerHtml = `
        <div class="card">
          <h3>
            <span>Complete 6-Day Chronological Schedule (${esc(st.campSlot)})</span>
            <span class="badge badge-neutral">${halfKey.includes("Half1") ? "1st Half of Groups" : "2nd Half of Groups"}</span>
          </h3>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Day &amp; Date</th>
                  <th>Day Plan</th>
                  <th>Exact Venues, Slots &amp; Topics</th>
                  <th>Mandatory Book</th>
                  <th>Evening Remedial / CUCAT</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    return `${amcatHtml}${classroomHtml}${plannerHtml}`;
  }

  // ---------------------------------------------------------------------------
  // 3. Panel: Mock GD & Co-Participants
  // ---------------------------------------------------------------------------
  function renderGdPanel(st, data) {
    const ref = data.reference;
    if (!st.gd) {
      return `
        <div class="card">
          <h3>Mock Inter-Branch Group Discussion (GD)</h3>
          <div class="callout amber">
            No individual WWC-B GD seating record exists for <strong>${esc(st.uid)}</strong> in <code>WWC-B3</code> (15th Dec) or <code>WWC-B4</code> (16th Dec).
            ${st.campSlot === "WWC-C" ? `As a <strong>WWC-C (${esc(st.dcpd ? st.dcpd.group : "")})</strong> student, your GD falls on <strong>${getHalfForStudent(st) === "WWC-C_Half1" ? "22-Dec-2026 (Day-1)" : "23-Dec-2026 (Day-2)"}</strong> per the TPP Student Handbook.` : ""}
          </div>
          <h4>General GD &amp; Career Launchpad Guidelines</h4>
          <ul class="rules-list">${ref.gdGuidelines.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
        </div>
      `;
    }

    const g = st.gd;
    const gdGroupObj = data.gdGroups[g.lookupKey];
    const rows = (gdGroupObj ? gdGroupObj.seats : []).map((s) => {
      const peer = data.students[s.uid];
      const isMe = s.uid === st.uid;
      return `
        <tr class="${isMe ? "highlight-row" : ""}">
          <td class="mono"><strong>${esc(s.seat)}</strong> ${isMe ? `<span class="badge badge-red">YOU</span>` : ""}</td>
          <td>${uidButton(s.uid)}</td>
          <td>${esc(peer ? peer.name : "—")}</td>
          <td>${esc(peer ? peer.branch : "—")}</td>
          <td class="mono">${esc(peer && peer.dcpd ? peer.dcpd.group : "—")}</td>
          <td>${peer && peer.dcpd && peer.dcpd.category ? tierBadge(peer.dcpd.category) : "—"}</td>
        </tr>
      `;
    }).join("");

    return `
      <div class="card">
        <h3>
          <span>Your Inter-Branch Mock GD Slot</span>
          <button type="button" class="badge badge-blue badge-clickable" data-open-group="gd:${esc(g.lookupKey)}" title="Browse ${esc(g.gdGroup)} in All Groups Explorer">${esc(g.gdGroup)} · Seat ${esc(g.seat)} ↗</button>
        </h3>
        <div class="kv-grid">
          <div class="kv-box"><div class="kv-k">Date &amp; Day</div><div class="kv-v">${esc(g.date)} (${esc(g.dayLabel)})</div></div>
          <div class="kv-box"><div class="kv-k">Time Window</div><div class="kv-v mono">${esc(g.time)}</div></div>
          <div class="kv-box"><div class="kv-k">Venue</div><div class="kv-v mono">${esc(g.venue)}</div></div>
          <div class="kv-box"><div class="kv-k">GD Group &amp; Seat</div><div class="kv-v">${esc(g.gdGroup)} · Position ${esc(g.seat)} of ${gdGroupObj ? gdGroupObj.seats.length : 10}</div></div>
        </div>
      </div>

      <div class="card">
        <h3>Co-Participants in ${esc(g.gdGroup)} (${esc(g.date)}, ${esc(g.time)}, Venue ${esc(g.venue)})</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Seat</th><th>UID</th><th>Student Name</th><th>Branch</th><th>DCPD Group</th><th>Tier</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3>GD Rules &amp; Career Launchpad Progression (${esc(ref.gdGuidelines.duration)})</h3>
        <ul class="rules-list">${ref.gdGuidelines.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // 4. Panel: CEA-AON & SAB Tool Guide
  // ---------------------------------------------------------------------------
  function renderCeaPanel(st, data) {
    const cea = st.cea;
    const info = data.reference.ceaDetails;
    let seatingCard = "";

    if (cea) {
      const roomUids = data.ceaRoomsIndex[cea.roomKey] || [];
      const roomRows = roomUids.map((u) => {
        const p = data.students[u];
        const isMe = u === st.uid;
        return `
          <tr class="${isMe ? "highlight-row" : ""}">
            <td class="mono">${esc(p && p.cea ? p.cea.srNo : "—")}</td>
            <td>${uidButton(u)} ${isMe ? `<span class="badge badge-red">YOU</span>` : ""}</td>
            <td>${esc(p ? p.name : "—")}</td>
            <td>${esc(p && p.cea ? p.cea.ceaBranch : p ? p.branch : "—")}</td>
            <td class="mono">${esc(p && p.dcpd ? p.dcpd.group : "—")}</td>
          </tr>
        `;
      }).join("");

      seatingCard = `
        <div class="card">
          <h3>
            <span>Your Mandatory CEA-AON Seating Allocation</span>
            <span class="badge ${cea.laptopRequired ? "badge-red" : "badge-green"}">${esc(cea.laptopStatus)}</span>
          </h3>
          <div class="kv-grid">
            <div class="kv-box"><div class="kv-k">Exam Date</div><div class="kv-v">${esc(cea.date)}</div></div>
            <div class="kv-box"><div class="kv-k">Reporting Time</div><div class="kv-v">${esc(cea.reportingTime)} (Sharp)</div></div>
            <div class="kv-box"><div class="kv-k">Block &amp; Lab/MPR</div><div class="kv-v mono">${esc(cea.block)}-${esc(cea.roomNo)} (${esc(cea.roomType)})</div></div>
            <div class="kv-box"><div class="kv-k">Seating Plan Sr. No.</div><div class="kv-v mono">#${esc(cea.srNo)} (Page ${esc(cea.page)})</div></div>
            <div class="kv-box"><div class="kv-k">Exact Branch (CEA)</div><div class="kv-v">${esc(cea.ceaBranch)}</div></div>
            <div class="kv-box"><div class="kv-k">CEA Login Email ID</div><div class="kv-v mono">${esc(st.uid)}@cuchd.in ${copyButton(st.uid + "@cuchd.in", "Copy")}</div></div>
          </div>
          ${cea.laptopRequired ? `
            <div class="callout warn" style="margin-top:12px;">
              <strong>Mandatory Laptop Notice (Multi-Purpose Room):</strong> Because you are allotted an <strong>MPR</strong> (<code>${esc(cea.block)}-${esc(cea.roomNo)}</code>), you MUST bring your own functional, charged laptop with the Safe Assessment Browser (SAB) tool / Sentiqron pre-installed. Failure to bring a functional laptop will mark you <strong>ABSENT</strong> in CEA.
            </div>
          ` : `
            <div class="callout info" style="margin-top:12px;">
              <strong>Computer Lab Allocation:</strong> You are allotted a university computer lab (<code>${esc(cea.block)}-${esc(cea.roomNo)}</code>). Personal laptop is NOT required.
            </div>
          `}
        </div>

        <div class="card">
          <h3>
            <span>Students Allotted to ${esc(cea.block)}-${esc(cea.roomNo)} (${esc(cea.roomType)}) on ${esc(cea.date)}</span>
            <button type="button" class="badge badge-blue badge-clickable" data-open-group="cea:${esc(cea.roomKey)}" title="Browse CEA room in All Groups Explorer">${roomUids.length} Students ↗</button>
          </h3>
          <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
            <table>
              <thead><tr><th>Sr. No.</th><th>UID</th><th>Name</th><th>CEA Branch</th><th>DCPD Group</th></tr></thead>
              <tbody>${roomRows}</tbody>
            </table>
          </div>
        </div>
      `;
    } else {
      seatingCard = `
        <div class="card">
          <h3>CEA-AON Seating Allocation</h3>
          <div class="callout amber">
            No individual seating record found for <strong>${esc(st.uid)}</strong> in the WWC-B CEA seating plans (15-Dec &amp; 16-Dec-2026). Below are the complete official CEA modules, SAB setup instructions, and rules from <strong>${esc(info.noticeRef)}</strong>.
          </div>
        </div>
      `;
    }

    const modRows = info.modules.map((m) => `
      <tr>
        <td class="mono">${m.sr}</td>
        <td>${esc(m.test)}</td>
        <td><strong>${esc(m.module)}</strong></td>
        <td class="mono">${m.questions}</td>
        <td class="mono">${esc(m.time)}</td>
      </tr>
    `).join("");

    const linksHtml = info.sabDownloadLinks.map((l) => `
      <div class="kv-box">
        <div class="kv-k">${esc(l.os)}</div>
        <div class="kv-v" style="font-size:12px;word-break:break-all;">
          <a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.url)}</a>
          ${copyButton(l.url, "Copy")}
        </div>
      </div>
    `).join("");

    return `
      ${seatingCard}
      <div class="card">
        <h3>
          <span>13 Mandatory CEA Modules</span>
          <span class="badge badge-blue">Total: 259 Questions · 287 Mins (~4h 30m)</span>
        </h3>
        <p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">${esc(info.noticeRef)} · ${esc(info.cameraMicNote)}</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Sr.</th><th>Platform</th><th>Module Name</th><th>Questions</th><th>Duration</th></tr></thead>
            <tbody>
              ${modRows}
              <tr style="font-weight:700;background:var(--surface-alt);">
                <td colspan="3">TOTAL (All 13 Modules)</td>
                <td class="mono">259</td>
                <td class="mono">287 MINS</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="callout amber">${esc(info.listeningSpeakingNote)}</div>
      </div>

      <div class="card">
        <h3>Safe Assessment Browser (SAB V180715) &amp; macOS Sentiqron Setup</h3>
        <div class="kv-grid" style="margin-bottom:14px;">
          <div class="kv-box"><div class="kv-k">Processor</div><div class="kv-v">${esc(info.systemRequirements.processor)}</div></div>
          <div class="kv-box"><div class="kv-k">OS</div><div class="kv-v">${esc(info.systemRequirements.os)}</div></div>
          <div class="kv-box"><div class="kv-k">Browser</div><div class="kv-v">${esc(info.systemRequirements.browser)}</div></div>
          <div class="kv-box"><div class="kv-k">Network</div><div class="kv-v">${esc(info.systemRequirements.minBandwidth)}</div></div>
        </div>
        <div class="kv-grid">${linksHtml}</div>
        <div class="grid-2" style="margin-top:14px;margin-bottom:0;">
          <div class="kv-box">
            <div class="kv-k">Login Credentials Required Inside SAB</div>
            <ul class="rules-list">${info.loginFields.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
            <div class="kv-k" style="margin-top:10px;">Windows Troubleshooting (WWC-B8)</div>
            <ul class="rules-list">${info.windowsTroubleshooting.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="kv-box">
            <div class="kv-k">macOS Sentiqron Checklist (WWC-B8)</div>
            <ul class="rules-list">${info.macInstructions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="card">
        <h3>Official CEA Lab &amp; MPR Rules (Notice No. 234)</h3>
        <ul class="rules-list">${info.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // 5. Panel: Aptitude Lecture Plan (WWC-B9)
  // ---------------------------------------------------------------------------
  function renderAptitudePanel(st, data, overrideKey, filterText) {
    const allKeys = Object.keys(data.aptitudePlans);
    let defaultKey = st.curriculumKeys.aptitude;
    let isInferred = false;
    if (!defaultKey) {
      const inferredTier = st.dcpd ? inferCseTier(st.dcpd.amcat.avg1_EQL) : "GOLD";
      defaultKey = `WWC_BE_CSE_${inferredTier.toUpperCase()}`;
      isInferred = true;
    }
    const activeKey = overrideKey && data.aptitudePlans[overrideKey] ? overrideKey : defaultKey;
    const plan = data.aptitudePlans[activeKey];
    const q = (filterText || "").trim().toLowerCase();

    const optionsHtml = allKeys
      .map((k) => `<option value="${esc(k)}" ${k === activeKey ? "selected" : ""}>${esc(k)}${k === defaultKey && !isInferred ? " (Your Exact Plan)" : ""}</option>`)
      .join("");

    let bodyHtml = "";
    if (plan) {
      bodyHtml = plan.lectures.map((lec) => {
        const topicCards = lec.topics.map((tp) => {
          const subsHtml = tp.subTopics.map((sub) => {
            const filteredEntries = q
              ? sub.entries.filter(
                  (e) =>
                    e.company.toLowerCase().includes(q) ||
                    e.mppCode.toLowerCase().includes(q) ||
                    e.bookName.toLowerCase().includes(q) ||
                    tp.topic.toLowerCase().includes(q) ||
                    sub.subTopic.toLowerCase().includes(q)
                )
              : sub.entries;
            if (q && !filteredEntries.length && !tp.topic.toLowerCase().includes(q) && !sub.subTopic.toLowerCase().includes(q)) {
              return "";
            }
            const entryRows = filteredEntries
              .map(
                (e) => `
                  <tr>
                    <td><strong>${esc(e.company || "—")}</strong></td>
                    <td class="mono">${esc(e.mppCode || "—")}</td>
                    <td class="mono">${esc(e.questionNo || "—")}</td>
                    <td style="font-size:12px;">${esc(e.bookName || "—")}</td>
                  </tr>
                `
              )
              .join("");

            return `
              <div style="margin-top:10px;">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:6px;">
                  <span class="badge badge-blue">${esc(sub.subTopic)}</span>
                  ${sub.durationMins ? `<span class="badge badge-neutral">⏱ ${esc(sub.durationMins)} mins</span>` : ""}
                  ${sub.noOfQuestions ? `<span class="badge badge-neutral">${esc(sub.noOfQuestions)} Qs</span>` : ""}
                </div>
                ${
                  entryRows
                    ? `<div class="table-wrap"><table><thead><tr><th>Company Name</th><th>MPP Code</th><th>Question No.</th><th>Book Name</th></tr></thead><tbody>${entryRows}</tbody></table></div>`
                    : `<div style="font-size:12px;color:var(--text-soft);">Concept / activity block (no separate MPP question rows).</div>`
                }
              </div>
            `;
          }).join("");

          if (!subsHtml.trim()) return "";
          return `
            <div style="padding:10px 0;border-bottom:1px dashed var(--border);">
              <div style="font-weight:700;font-size:14px;">
                ${esc(tp.topic)}
                ${tp.questionCount ? `<span class="badge badge-neutral" style="margin-left:6px;">${esc(tp.questionCount)} Qs</span>` : ""}
              </div>
              ${subsHtml}
            </div>
          `;
        }).join("");

        if (!topicCards.trim()) return "";
        return `
          <div class="lecture-block">
            <div class="lecture-header">
              <div class="lecture-title">Aptitude Lecture ${esc(lec.lectureNo)} <span style="font-weight:500;color:var(--text-soft);font-size:12.5px;">(${lec.topics.map((t) => esc(t.topic)).join(" · ")})</span></div>
              <span class="badge badge-neutral">${lec.topics.length} Topic Block(s)</span>
            </div>
            <div class="lecture-body">${topicCards}</div>
          </div>
        `;
      }).join("");
    }

    return `
      <div class="card">
        <h3>
          <span>Aptitude Lecture Plan Summary (WWC-B9)</span>
          <span class="badge badge-blue">${esc(activeKey)}</span>
        </h3>
        ${isInferred ? `<div class="callout amber">WWC-C / Master-Only student: showing score-aligned CSE track (<strong>${esc(activeKey)}</strong>). You can switch to any sheet below.</div>` : ""}
        <div class="plan-toolbar">
          <label style="font-size:12.5px;font-weight:600;">Sheet:
            <select id="aptSheetSelect" class="plan-input" style="min-width:260px;">${optionsHtml}</select>
          </label>
          <input id="aptFilterInput" class="plan-input" type="search" placeholder="Filter by topic, company, MPP code, or book..." value="${esc(filterText || "")}" />
        </div>
        <div style="font-size:12px;color:var(--text-soft);margin-bottom:12px;">Source Sheet Title: <code>${esc(plan ? plan.title : "")}</code></div>
        ${bodyHtml || `<div class="callout">No matching Aptitude rows for filter "${esc(filterText)}".</div>`}
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // 6. Panel: Soft Skills Lecture Plan (WWC-B10) & Books Schedule
  // ---------------------------------------------------------------------------
  function renderSoftSkillsPanel(st, data, overrideKey, filterText) {
    const allKeys = Object.keys(data.softSkillsPlans);
    let defaultKey = st.curriculumKeys.softSkills;
    let isInferred = false;
    if (!defaultKey) {
      const inferredTier = st.dcpd ? inferCseTier(st.dcpd.amcat.avg1_EQL) : "Gold";
      defaultKey = `WWC_${inferredTier} of BE-CSE, AIT, IT`;
      isInferred = true;
    }
    const activeKey = overrideKey && data.softSkillsPlans[overrideKey] ? overrideKey : defaultKey;
    const plan = data.softSkillsPlans[activeKey];
    const q = (filterText || "").trim().toLowerCase();

    const optionsHtml = allKeys
      .map((k) => `<option value="${esc(k)}" ${k === activeKey ? "selected" : ""}>${esc(k)}${k === defaultKey && !isInferred ? " (Your Exact Plan)" : ""}</option>`)
      .join("");

    // Books schedule for student's cluster
    const bookRows = st.curriculumKeys.books ? data.booksDetails[st.curriculumKeys.books] || [] : [];
    const booksHtml = bookRows.length
      ? `
        <div class="card">
          <h3>Daily Book Requirement (WWC_Books Details · ${esc(st.curriculumKeys.books)})</h3>
          <div class="kv-grid">
            ${bookRows.map((b) => `<div class="kv-box"><div class="kv-k">Class ${esc(b.day)}</div><div class="kv-v">${esc(b.book)}</div></div>`).join("")}
          </div>
          <div class="callout warn" style="margin-top:10px;">
            <strong>Mandatory Rule (Handbook C6 / F6):</strong> Carrying the designated DCPD book is compulsory — students without the required book are marked <strong>ABSENT</strong>.
          </div>
        </div>
      `
      : "";

    let lecturesHtml = "";
    if (plan) {
      lecturesHtml = plan.lectures.map((lec) => {
        const acts = lec.activities.filter((a) => {
          if (!q) return true;
          if (lec.topic.toLowerCase().includes(q) || a.activity.toLowerCase().includes(q)) return true;
          return a.mappings.some((m) => m.company.toLowerCase().includes(q) || m.companyCode.toLowerCase().includes(q));
        });
        if (!acts.length && q && !lec.topic.toLowerCase().includes(q)) return "";

        const actRows = acts.map((a) => {
          const mapHtml = a.mappings.length
            ? a.mappings
                .map(
                  (m) => `
                  <div style="padding:4px 0;border-bottom:1px dotted var(--border);">
                    <strong>${esc(m.company || "—")}</strong>
                    ${m.companyCode ? ` · Code <code>${esc(m.companyCode)}</code>` : ""}
                    ${m.totalQuestions ? ` · <strong>${esc(m.totalQuestions)} Qs</strong>` : ""}
                    ${m.difficulty ? ` · Diff: <code>${esc(m.difficulty)}</code>` : ""}
                    ${m.questionNumbers ? `<br><span class="mono" style="font-size:11.5px;color:var(--text-muted);">Q.No: ${esc(m.questionNumbers)}</span>` : ""}
                  </div>
                `
                )
                .join("")
            : `<span style="color:var(--text-soft);">—</span>`;

          return `
            <tr>
              <td><strong>${esc(a.activity)}</strong></td>
              <td class="mono">${esc(a.durationMins || "—")}</td>
              <td>${mapHtml}</td>
            </tr>
          `;
        }).join("");

        return `
          <div class="lecture-block">
            <div class="lecture-header">
              <div class="lecture-title">Soft Skills Lecture ${esc(lec.srNo)}: ${esc(lec.topic)}</div>
              <span class="badge badge-neutral">${lec.activities.length} Activities</span>
            </div>
            <div class="lecture-body">
              <div class="grid-2" style="margin-bottom:10px;">
                <div class="kv-box"><div class="kv-k">Session Objectives</div><div style="font-size:12.5px;margin-top:4px;">${nl2br(lec.objectives)}</div></div>
                <div class="kv-box"><div class="kv-k">Focused Skills &amp; Evaluation Parameters</div><div style="font-size:12.5px;margin-top:4px;"><strong>Skills:</strong><br>${nl2br(lec.focusedSkills)}<br><br><strong>Evaluation:</strong><br>${nl2br(lec.evaluationParameters)}</div></div>
              </div>
              <div class="grid-2" style="margin-bottom:12px;">
                <div class="kv-box"><div class="kv-k">Desired Outputs</div><div style="font-size:12.5px;margin-top:4px;">${nl2br(lec.desiredOutputs)}</div></div>
                <div class="kv-box">
                  <div class="kv-k">Home Task &amp; Trainer Announcements</div>
                  <div style="font-size:12.5px;margin-top:4px;">
                    <strong>Home Task:</strong> ${nl2br(lec.homeTask || "—")}
                    ${lec.announcement ? `<br><br><strong>Announcement:</strong> ${nl2br(lec.announcement)}` : ""}
                  </div>
                </div>
              </div>
              <div class="table-wrap">
                <table>
                  <thead><tr><th style="width:28%;">Activity / Book Exercise</th><th style="width:90px;">Mins</th><th>Mapped Companies, Codes, Difficulty &amp; Question Nos.</th></tr></thead>
                  <tbody>${actRows}</tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      }).join("");
    }

    const goldNote =
      activeKey === "WWC_Gold of BE-CSE, AIT, IT"
        ? `<div class="callout info">Note: In the official <code>WWC-B_10</code> Excel workbook, sheet <code>WWC_Gold of BE-CSE, AIT, IT</code> contains Lectures 1–3; you can switch to <code>BE-CSE, AIT, IT</code> or <code>WWC_Silver of BE-CSE, AIT, IT</code> above to view Lecture 4 (Thematic Apperception Test).</div>`
        : "";

    return `
      ${booksHtml}
      <div class="card">
        <h3>
          <span>Soft Skills Lecture Plan Summary (WWC-B10)</span>
          <span class="badge badge-blue">${esc(activeKey)}</span>
        </h3>
        ${isInferred ? `<div class="callout amber">WWC-C / Master-Only student: showing score-aligned CSE track (<strong>${esc(activeKey)}</strong>). You can switch to any sheet below.</div>` : ""}
        ${goldNote}
        <div class="plan-toolbar">
          <label style="font-size:12.5px;font-weight:600;">Sheet:
            <select id="ssSheetSelect" class="plan-input" style="min-width:260px;">${optionsHtml}</select>
          </label>
          <input id="ssFilterInput" class="plan-input" type="search" placeholder="Filter by topic, activity, company, or code..." value="${esc(filterText || "")}" />
        </div>
        <div style="font-size:12px;color:var(--text-soft);margin-bottom:12px;">Source Sheet Title: <code>${esc(plan ? plan.title : "")}</code></div>
        ${lecturesHtml || `<div class="callout">No matching Soft Skills rows for filter "${esc(filterText)}".</div>`}
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // 7. Panel: Evening CUCAT, Remedial & Quotient Quest Events
  // ---------------------------------------------------------------------------
  function renderCucatPanel(st, data) {
    const ref = data.reference;
    const slot = st.campSlot === "WWC-C" ? "WWC-C" : "WWC-B";
    const cucatRows = ref.eveningCucat[slot];
    const rem = ref.eveningRemedial[slot];
    const comp = ref.competitions[slot];
    const tier = st.dcpd ? st.dcpd.category : "";

    const cucatTable = cucatRows
      .map(
        (c) => `
        <tr>
          <td class="mono"><strong>Day ${c.day}</strong></td>
          <td class="mono">${esc(c.from)} → ${esc(c.to)}</td>
          <td>${esc(c.ssTopics)}</td>
          <td class="mono">${c.ssQ} Qs / ${c.ssTime}m</td>
          <td><strong>${esc(c.aptTopic)}</strong></td>
          <td class="mono">${c.aptQ} Qs / ${c.aptTime}m</td>
        </tr>
      `
      )
      .join("");

    const remRows = rem.sessions
      .map((s) => {
        const isPreferred =
          (tier === "Bronze" && s.track === "Slow Learners") ||
          (tier === "Gold" && s.track === "Fast Learners");
        return `
          <tr class="${isPreferred ? "highlight-row" : ""}">
            <td><span class="badge ${s.track === "Fast Learners" ? "badge-blue" : "badge-amber"}">${esc(s.track)}</span></td>
            <td><strong>${esc(s.subject)}</strong></td>
            <td class="mono"><strong>${esc(s.block)}-${esc(s.room)}</strong></td>
            <td style="font-size:12px;">${esc(rem.dates.join(" · "))}</td>
          </tr>
        `;
      })
      .join("");

    return `
      <div class="card">
        <h3>
          <span>Evening CUCAT Calendar (${esc(slot)})</span>
          <span class="badge badge-blue">Online · CUIMS</span>
        </h3>
        <div class="kv-grid" style="margin-bottom:12px;">
          <div class="kv-box"><div class="kv-k">Attempt Navigation</div><div class="kv-v" style="font-size:12.5px;">${esc(ref.eveningCucat.navigation)}</div></div>
          <div class="kv-box"><div class="kv-k">Direct Portal URL</div><div class="kv-v mono" style="font-size:12.5px;">${esc(ref.eveningCucat.url)}</div></div>
          <div class="kv-box"><div class="kv-k">Solutions Window</div><div class="kv-v" style="font-size:12.5px;">${esc(ref.eveningCucat.solutionsNavigation)}</div></div>
          <div class="kv-box"><div class="kv-k">Student Helpline</div><div class="kv-v" style="font-size:12.5px;">${esc(ref.eveningCucat.helpline)}</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Day</th><th>Window (From → To)</th><th>Soft Skills Topics</th><th>SS Spec</th><th>Aptitude Topic</th><th>Apt Spec</th></tr></thead>
            <tbody>${cucatTable}</tbody>
          </table>
        </div>
        <h4>Step-by-Step Rules &amp; Anti-Cheating Policy (WWC-B11 Manual)</h4>
        <ul class="rules-list">${ref.eveningCucat.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>

      <div class="card">
        <h3>
          <span>Evening Remedial &amp; Doubt Sessions (${esc(slot)})</span>
          <span class="badge badge-neutral">${esc(ref.eveningRemedial.timing)}</span>
        </h3>
        ${tier ? `<p style="font-size:12.5px;color:var(--text-muted);margin-top:0;">Your tier is <strong>${esc(tier)}</strong>${tier === "Bronze" ? " — Slow Learners sessions highlighted." : tier === "Gold" ? " — Fast Learners doubt sessions highlighted." : " — all Slow &amp; Fast Learner remedial rooms shown."}</p>` : ""}
        <div class="table-wrap">
          <table>
            <thead><tr><th>Target Track</th><th>Session Focus (Physical Mode Only)</th><th>Venue (Block-Room)</th><th>Dates</th></tr></thead>
            <tbody>${remRows}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h3>
          <span>${esc(comp.name)}</span>
          <span class="badge badge-amber">Optional Competition · DL Provided</span>
        </h3>
        <div class="kv-grid">
          <div class="kv-box"><div class="kv-k">Event Date</div><div class="kv-v">${esc(comp.date)}</div></div>
          <div class="kv-box"><div class="kv-k">Venue</div><div class="kv-v">${esc(comp.venue)}</div></div>
          <div class="kv-box"><div class="kv-k">Registration Deadline</div><div class="kv-v">${esc(comp.registrationDeadline)}</div></div>
          <div class="kv-box"><div class="kv-k">Coordinator</div><div class="kv-v">${esc(comp.coordinator)}</div></div>
        </div>
        <div class="callout info" style="margin-top:12px;">
          <strong>Notice Ref:</strong> ${esc(comp.noticeRef)} · <strong>Time Note:</strong> ${esc(comp.posterTimeNote)}<br>
          <strong>Eligibility:</strong> ${esc(comp.eligibility)}<br>
          <strong>Rounds:</strong> ${comp.rounds.map(esc).join(" → ")}<br>
          <strong>Prizes:</strong> ${comp.prizes.map(esc).join(" | ")}<br>
          <strong>Note:</strong> ${esc(comp.notes)}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // 8. Panel: Cohort & Technical Master
  // ---------------------------------------------------------------------------
  function renderCohortPanel(st, data, cohortFilter) {
    const q = (cohortFilter || "").trim().toLowerCase();
    let techHtml = "";
    if (st.technical) {
      const t = st.technical;
      const secUids = data.techSectionsIndex[t.section] || [];
      const secRows = secUids
        .filter((u) => {
          if (!q) return true;
          const p = data.students[u];
          return u.toLowerCase().includes(q) || (p && p.name.toLowerCase().includes(q));
        })
        .map((u) => {
          const p = data.students[u];
          const isMe = u === st.uid;
          return `
            <tr class="${isMe ? "highlight-row" : ""}">
              <td class="mono">${esc(p && p.technical ? p.technical.masterSrNo : "—")}</td>
              <td>${uidButton(u)} ${isMe ? `<span class="badge badge-red">YOU</span>` : ""}</td>
              <td>${esc(p && p.technical ? p.technical.masterName : p ? p.name : "—")}</td>
              <td class="mono">${esc(p && p.technical ? p.technical.roomBlock : "—")}</td>
              <td class="mono">${esc(p && p.dcpd ? p.dcpd.group : "—")}</td>
            </tr>
          `;
        })
        .join("");

      techHtml = `
        <div class="card">
          <h3>
            <span>Technical / Coding Course Allocation (WWC-2026-Student Master.xlsx)</span>
            <button type="button" class="badge badge-blue badge-clickable" data-open-group="tech:${esc(t.section)}" title="Browse ${esc(t.section)} in All Groups Explorer">${esc(t.section)} Roster ↗</button>
          </h3>
          <div class="kv-grid" style="margin-bottom:14px;">
            <div class="kv-box"><div class="kv-k">Technical Subject</div><div class="kv-v">${esc(t.subject)}</div></div>
            <div class="kv-box"><div class="kv-k">Technical Section</div><div class="kv-v mono">${esc(t.section)}</div></div>
            <div class="kv-box"><div class="kv-k">Room / Block</div><div class="kv-v mono">${esc(t.roomBlock)}</div></div>
            <div class="kv-box"><div class="kv-k">Master Sheet Name &amp; S.No.</div><div class="kv-v">${esc(t.masterName)} (#${esc(t.masterSrNo)})</div></div>
          </div>
          <h4>Classmates in ${esc(t.section)} (${secUids.length} Students)</h4>
          <div class="table-wrap" style="max-height:320px;overflow-y:auto;">
            <table>
              <thead><tr><th>S.No.</th><th>UID</th><th>Master Name</th><th>Room/Block</th><th>DCPD Group</th></tr></thead>
              <tbody>${secRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    let dcpdHtml = "";
    if (st.dcpd) {
      const grp = st.dcpd.group;
      const gUids = data.dcpdGroupsIndex[grp] || [];
      const gRows = gUids
        .filter((u) => {
          if (!q) return true;
          const p = data.students[u];
          return u.toLowerCase().includes(q) || (p && p.name.toLowerCase().includes(q)) || (p && p.branch.toLowerCase().includes(q));
        })
        .map((u, idx) => {
          const p = data.students[u];
          const isMe = u === st.uid;
          const a = p.dcpd.amcat;
          return `
            <tr class="${isMe ? "highlight-row" : ""}">
              <td class="mono">#${p.dcpd.rankInGroup}</td>
              <td class="mono">${p.dcpd.srNo}</td>
              <td>${uidButton(u)} ${isMe ? `<span class="badge badge-red">YOU</span>` : ""}</td>
              <td>${esc(p.name)}</td>
              <td>${esc(p.branch)}</td>
              <td class="mono">${esc(a.E)}</td>
              <td class="mono">${esc(a.Q)}</td>
              <td class="mono">${esc(a.L)}</td>
              <td class="mono"><strong>${esc(a.avg1_EQL)}</strong></td>
              <td class="mono">${esc(a.avg2_QL === "" ? "—" : a.avg2_QL)}</td>
            </tr>
          `;
        })
        .join("");

      dcpdHtml = `
        <div class="card">
          <h3>
            <span>DCPD Group Cohort: ${esc(grp)} (${gUids.length} Students)</span>
            <span style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              ${st.dcpd.category ? tierBadge(st.dcpd.category) : ""}
              <button type="button" class="badge badge-blue badge-clickable" data-open-group="dcpd:${esc(grp)}" title="Open ${esc(grp)} in All Groups Explorer">Explore ${esc(grp)} ↗</button>
            </span>
          </h3>
          <div class="plan-toolbar">
            <input id="cohortFilterInput" class="plan-input" type="search" placeholder="Filter groupmates by UID, name, or branch..." value="${esc(cohortFilter || "")}" />
          </div>
          <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
            <table>
              <thead><tr><th>Rank</th><th>Sr.</th><th>UID</th><th>Name</th><th>Branch</th><th>E</th><th>Q</th><th>L</th><th>Avg-1</th><th>Avg-2</th></tr></thead>
              <tbody>${gRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    return `${techHtml}${dcpdHtml}`;
  }

  // ---------------------------------------------------------------------------
  // 9. Panel: Policies, Code of Conduct & Dress Code
  // ---------------------------------------------------------------------------
  function renderPoliciesPanel(st, data) {
    const pol = data.reference.conductAndPolicies;
    const dc = pol.dressCode;
    const books = data.reference.dcpdBooksSummary;

    const dressRows = dc.items
      .map(
        (it) => `
        <tr>
          <td><strong>${esc(it.item)}</strong></td>
          <td>${esc(it.maleAllowed)}</td>
          <td style="color:var(--accent);">${esc(it.maleNot)}</td>
          <td>${esc(it.femaleAllowed)}</td>
          <td style="color:var(--accent);">${esc(it.femaleNot)}</td>
        </tr>
      `
      )
      .join("");

    const booksRows = books
      .map(
        (b) => `
        <tr>
          <td><strong>${esc(b.bookCode)}</strong></td>
          <td>${esc(b.title)}</td>
          <td class="mono">${esc(b.papers)}</td>
        </tr>
      `
      )
      .join("");

    return `
      <div class="card">
        <h3>WWC Mandatory Attendance, Code of Conduct &amp; Debar Policy</h3>
        <ul class="rules-list">${pol.wwcRules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
      </div>

      <div class="card">
        <h3>
          <span>Official Formal Dress Code Policy (Mandatory for All WWC &amp; GD Sessions)</span>
          <span class="badge badge-neutral">${esc(dc.policyRef)}</span>
        </h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Category</th><th>Males — Allowed</th><th>Males — Not Allowed</th><th>Females — Allowed</th><th>Females — Not Allowed</th></tr>
            </thead>
            <tbody>${dressRows}</tbody>
          </table>
        </div>
        <div class="grid-2" style="margin-top:14px;margin-bottom:0;">
          <div class="kv-box">
            <div class="kv-k">Grooming Do's</div>
            <ul class="rules-list">${dc.groomingDos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
          <div class="kv-box">
            <div class="kv-k">Grooming Don'ts</div>
            <ul class="rules-list">${dc.groomingDonts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
          </div>
        </div>
      </div>

      <div class="card">
        <h3>DCPD Official Placement Prep Books Reference (TPP Handbook Section B4)</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Book Code</th><th>Official Book Title</th><th>Coverage</th></tr></thead>
            <tbody>${booksRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  return {
    renderIdentityBanner,
    renderAlertsStrip,
    renderOverviewPanel,
    renderGdPanel,
    renderCeaPanel,
    renderAptitudePanel,
    renderSoftSkillsPanel,
    renderCucatPanel,
    renderCohortPanel,
    renderPoliciesPanel,
  };
})();
