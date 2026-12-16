const fs = require("fs");
const path = require("path");
const vm = require("vm");

const rootDir = path.resolve(__dirname, "..");
const dataJs = fs.readFileSync(path.join(rootDir, "data", "camp_data.js"), "utf8");
const renderersJs = fs.readFileSync(path.join(rootDir, "js", "renderers.js"), "utf8");
const explorerJs = fs.readFileSync(path.join(rootDir, "js", "group_explorer.js"), "utf8");

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(dataJs, sandbox);
vm.runInContext(renderersJs, sandbox);
vm.runInContext(explorerJs, sandbox);

const data = sandbox.window.__WINTER_CAMP_DATA__;
const R = sandbox.window.CampRenderers;
const GE = sandbox.window.GroupExplorer;
const uids = Object.keys(data.students);

console.log(`Loaded ${uids.length} UIDs into VM.`);

let checked = 0;
for (const uid of uids) {
  const st = data.students[uid];
  const outputs = [
    R.renderIdentityBanner(st),
    R.renderAlertsStrip(st),
    R.renderOverviewPanel(st, data),
    R.renderGdPanel(st, data),
    R.renderCeaPanel(st, data),
    R.renderCucatPanel(st, data),
    R.renderCohortPanel(st, data, ""),
  ];
  for (const html of outputs) {
    if (!html || typeof html !== "string") {
      throw new Error(`Empty HTML for ${uid}`);
    }
    if (html.includes("undefined") || html.includes(">NaN<")) {
      throw new Error(`Found undefined/NaN in rendered HTML for ${uid}`);
    }
  }
  checked++;
}

// Also render Aptitude, SoftSkills, Policies across representative archetypes
const reps = ["24BDA70095", "24BAI70347", "24BDA70200", "24BAM10003", "24BAS10004", "24BCS10430", "24BAI70160"];
for (const uid of reps) {
  const st = data.students[uid];
  const aHtml = R.renderAptitudePanel(st, data, null, "");
  const sHtml = R.renderSoftSkillsPanel(st, data, null, "");
  const pHtml = R.renderPoliciesPanel(st, data);
  for (const h of [aHtml, sHtml, pHtml]) {
    if (!h || h.includes("undefined") || h.includes(">NaN<")) {
      throw new Error(`Bad plan/policy HTML for ${uid}`);
    }
  }
}

// Verify specific critical ground-truth facts on sample UIDs:
const checkFacts = [
  { uid: "24BDA70095", mustContain: ["MADHAV GARG", "G1", "Gold", "D2-309", "D2-201", "GD G1", "9:30-9:55", "16-Dec-2026", "24BDA70095@cuchd.in", "Kindly bring your Laptop with you", "26_WWC_G10", "401 D2", "D2-505"] },
  { uid: "23BAI70067", mustContain: ["TANVEER MEHRA", "26_WWC_G1", "101 D2", "B4-614", "Laptop Not Required", "BE-AIT (AIML)"] },
  { uid: "24BDA70200", mustContain: ["DIPANJAN SAHA", "GD G39", "D2-301", "10:30-10:55", "15th Dec&#39;26", "16-Dec-2026"] },
  { uid: "24BAM10003", mustContain: ["Harmanpreet Singh", "BE-Automobile Engineering", "B4-308", "Laptop Not Required", "15-Dec-2026", "GD G71", "D2-305", "03:30-03:55", "S10", "G48", "Bronze"] },
  { uid: "24BCS10430", mustContain: ["Divyansh banjare", "G113", "WWC-C", "22–29 Dec 2026", "BE-CSE/IT"] },
  { uid: "24BAI70160", mustContain: ["Nalam Srinivasa Moorty", "EXEMPTED", "26_WWC_G2", "Advanced DSA and Competitive Coding"] },
];

for (const cf of checkFacts) {
  const st = data.students[cf.uid];
  const combined = [
    R.renderIdentityBanner(st),
    R.renderAlertsStrip(st),
    R.renderOverviewPanel(st, data),
    R.renderGdPanel(st, data),
    R.renderCeaPanel(st, data),
    R.renderCohortPanel(st, data, ""),
  ].join("\n");
  for (const needle of cf.mustContain) {
    if (!combined.includes(needle)) {
      throw new Error(`Fact check failed for ${cf.uid}: missing "${needle}"`);
    }
  }
}

console.log(`ALL ${checked} UIDs rendered cleanly with ZERO undefined/NaN leaks and ALL spot-checked source facts matched!`);

// Test All-Groups Explorer across all 4 tabs and filters
const container = { innerHTML: "" };
const kindsToTest = [
  { kind: "dcpd", selectedId: "G14", query: "" },
  { kind: "dcpd", selectedId: null, query: "MADHAV", slot: "WWC-B", tier: "Gold" },
  { kind: "gd", selectedId: null, query: "GD G39" },
  { kind: "tech", selectedId: "26_WWC_G10", query: "" },
  { kind: "cea", selectedId: null, query: "C1-101", ceaType: "Lab" },
  { kind: "cea", selectedId: null, query: "nonexistent_group_xyz_999" },
];
for (const cfg of kindsToTest) {
  const st = Object.assign(
    { kind: "dcpd", query: "", slot: "", tier: "", cluster: "", gdDate: "", gdVenue: "", techSubject: "", ceaDate: "", ceaType: "", selectedId: null },
    cfg
  );
  container.innerHTML = "";
  GE.render(container, data, st);
  if (!container.innerHTML || container.innerHTML.includes("undefined") || container.innerHTML.includes(">NaN<")) {
    throw new Error(`GroupExplorer bad output for ${JSON.stringify(cfg)}`);
  }
}
if (!container._catalog || container._catalog.dcpdList.length !== 113 || container._catalog.gdList.length !== 162 || container._catalog.techList.length !== 22) {
  throw new Error(`Unexpected GroupExplorer catalog counts: dcpd=${container._catalog?.dcpdList?.length}, gd=${container._catalog?.gdList?.length}, tech=${container._catalog?.techList?.length}`);
}
console.log(`GroupExplorer verified: ${container._catalog.dcpdList.length} DCPD groups, ${container._catalog.gdList.length} GD groups, ${container._catalog.techList.length} Tech sections, ${container._catalog.ceaList.length} CEA rooms!`);
