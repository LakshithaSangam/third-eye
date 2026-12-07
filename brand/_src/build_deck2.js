/* Third Eye PowerPoint template: theme + layouts + 13 sample slides.
 * Palette sampled from the Third Eye logo: Ink 1A232A, Road 374149, Paper F2EEEB, Sun F8D3A0,
 * Grey 7A8183, Taupe C3B5A8, Deep apricot C58A4A (derived), Pale sky F7E6D3. */
const path = require("path");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");
const QRCode = require("qrcode");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const fi = require("react-icons/fi");
const { applyTheme } = require(
  "C:/Users/tolak/AppData/Roaming/Claude/local-agent-mode-sessions/skills-plugin/ac69415c-e36b-4d03-9f45-f64ae89c4521/99f7be50-9378-4ee8-a838-511aeb3fd201/skills/pptx/scripts/apply_theme.js"
);

const OUT = process.argv[2] || "Third-Eye-Template.pptx";
const LIVE_URL = "https://third-eye-eight.vercel.app";
const REPO = "github.com/LakshithaSangam/third-eye";

const THEME = {
  name: "Third Eye",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1A232A", lt1: "F2EEEB", dk2: "374149", lt2: "E9E2D9",
    accent1: "F8D3A0", accent2: "2A333A", accent3: "7A8183", accent4: "C58A4A",
    accent5: "C3B5A8", accent6: "F7E6D3", hlink: "C58A4A", folHlink: "7A8183",
  },
};

const pres = new pptxgen();
const C = pres.SchemeColor;
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "Third Eye presentation template";
pres.author = "Team CityEyes";
pres.company = "CityEyes";

const IMG = (f) => path.join(__dirname, f);
const shadow = () => ({ type: "outer", color: "1A232A", blur: 10, offset: 2, angle: 90, opacity: 0.1 });

async function icon(Comp, hex, px = 256) {
  let svg = renderToStaticMarkup(React.createElement(Comp, { size: px, color: "#" + hex, strokeWidth: 2 }));
  svg = svg.replace(/currentColor/g, "#" + hex);
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + buf.toString("base64");
}

/* --------------------------------------------------------------- layouts */
const PANEL_X = 7.0;
const LOGO_PW = 6.3;               // logo-full.png width on the paper panel
const LOGO_PH = (LOGO_PW * 1100) / 1700;
const logoX = PANEL_X + (13.333 - PANEL_X - LOGO_PW) / 2;
const logoY = (7.5 - LOGO_PH) / 2;

function logoPanel() {
  return [
    { rect: { x: PANEL_X, y: 0, w: 13.333 - PANEL_X, h: 7.5, fill: { color: C.background1 } } },
    { image: { x: logoX, y: logoY, w: LOGO_PW, h: LOGO_PH, path: IMG("logo-full.png") } },
  ];
}

pres.defineSlideMaster({
  title: "TE_TITLE",
  background: { color: C.text1 },
  objects: [
    ...logoPanel(),
    { placeholder: { options: { name: "eyebrow", type: "body", x: 0.9, y: 1.4, w: 5.7, h: 0.4, fontSize: 14, bold: true, color: C.accent1, charSpacing: 3, margin: 0, valign: "top" }, text: "NEXHACK 2.0 · IDEA SUBMISSION" } },
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.9, y: 1.95, w: 5.7, h: 2.6, fontSize: 44, bold: true, color: C.background1, margin: 0, valign: "top" }, text: "Idea title goes here" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: 0.9, y: 4.7, w: 5.7, h: 1.1, fontSize: 18, color: C.background2, margin: 0, valign: "top" }, text: "One line that says what it does" } },
    { placeholder: { options: { name: "team", type: "body", x: 0.9, y: 6.1, w: 2.4, h: 0.6, fontSize: 14, color: C.background1, margin: 0, valign: "top" }, text: "Team name" } },
    { placeholder: { options: { name: "psid", type: "body", x: 3.5, y: 6.1, w: 3.1, h: 0.6, fontSize: 14, color: C.background1, margin: 0, valign: "top" }, text: "Problem statement ID and title" } },
  ],
});

pres.defineSlideMaster({
  title: "TE_SECTION",
  background: { color: C.text1 },
  objects: [
    { image: { x: 11.4, y: 6.3, w: 1.3, h: 0.68, path: IMG("badge.png") } },
    { placeholder: { options: { name: "eyebrow", type: "body", x: 0.9, y: 2.5, w: 8, h: 0.4, fontSize: 14, bold: true, color: C.accent1, charSpacing: 3, margin: 0, valign: "top" }, text: "SECTION" } },
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.9, y: 3.0, w: 9.5, h: 1.2, fontSize: 48, bold: true, color: C.background1, margin: 0, valign: "top" }, text: "Section title" } },
    { placeholder: { options: { name: "desc", type: "body", x: 0.9, y: 4.3, w: 8.2, h: 1.0, fontSize: 20, color: C.background2, margin: 0, valign: "top" }, text: "One sentence that frames what follows" } },
  ],
});

function contentLayout(name, dark) {
  const bg = dark ? C.text1 : C.background1;
  const titleColor = dark ? C.background1 : C.text1;
  const muted = dark ? C.background2 : C.text2;
  pres.defineSlideMaster({
    title: name,
    background: { color: bg },
    objects: [
      { image: { x: 0.6, y: 6.92, w: 0.84, h: 0.42, path: IMG(dark ? "badge.png" : "eye-mark.png") } },
      { text: { text: "Third Eye  ·  Team CityEyes  ·  NexHack 2.0", options: { x: 1.55, y: 6.98, w: 7, h: 0.36, fontSize: 10, color: muted, valign: "middle", margin: 0 } } },
      { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.6, y: 0.4, w: 12.1, h: 0.9, fontSize: 36, bold: true, color: titleColor, margin: 0, valign: "middle" }, text: "Slide title" } },
    ],
    slideNumber: { x: 12.1, y: 6.98, w: 0.6, h: 0.36, fontSize: 10, color: muted, align: "right" },
  });
}
contentLayout("TE_LIGHT", false);
contentLayout("TE_DARK", true);

pres.defineSlideMaster({
  title: "TE_CLOSING",
  background: { color: C.text1 },
  objects: [
    ...logoPanel(),
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.9, y: 1.9, w: 5.7, h: 1.3, fontSize: 54, bold: true, color: C.background1, margin: 0, valign: "top" }, text: "Thank you" } },
    { placeholder: { options: { name: "subtitle", type: "body", x: 0.9, y: 3.3, w: 5.7, h: 0.7, fontSize: 24, color: C.accent1, margin: 0, valign: "top" }, text: "Questions" } },
    { placeholder: { options: { name: "contact", type: "body", x: 0.9, y: 4.5, w: 5.7, h: 1.8, fontSize: 16, color: C.background2, margin: 0, valign: "top", paraSpaceAfter: 8 }, text: "Contact details" } },
  ],
});

/* -------------------------------------------------------------- helpers */
function card(slide, x, y, w, h, name, fill = "FBF9F6") {
  slide.addShape(pres.ShapeType.roundRect, {
    x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: C.background2, width: 0.75 },
    shadow: shadow(), objectName: name,
  });
}
function box(slide, text, x, y, w, h, o = {}) {
  slide.addText(text, {
    x, y, w, h, shape: o.shape || pres.ShapeType.roundRect, rectRadius: o.shape ? undefined : 0.08,
    fill: { color: o.fill || "FBF9F6" }, line: { color: o.line || C.accent3, width: o.lineW || 1, dashType: o.dash },
    fontSize: o.fontSize || 12, bold: !!o.bold, color: o.color || C.text1, align: o.align || "center", valign: "middle",
    margin: o.margin ?? 6, isTextBox: true, objectName: o.name,
  });
}
function arrow(slide, x1, y1, x2, y2, o = {}) {
  slide.addShape(pres.ShapeType.line, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    flipH: x2 < x1, flipV: y2 < y1,
    line: { color: o.color || C.text2, width: o.width || 1.5, endArrowType: o.noHead ? undefined : "triangle", dashType: o.dash },
    objectName: o.name,
  });
}

(async () => {
  const I = {
    smartphone: await icon(fi.FiSmartphone, "F2EEEB"),
    shield: await icon(fi.FiShield, "F2EEEB"),
    users: await icon(fi.FiUsers, "F2EEEB"),
    userCheck: await icon(fi.FiUserCheck, "F2EEEB"),
    chart: await icon(fi.FiBarChart2, "F2EEEB"),
    file: await icon(fi.FiFileText, "F2EEEB"),
    camera: await icon(fi.FiCamera, "F2EEEB"),
    search: await icon(fi.FiSearch, "F2EEEB"),
    tool: await icon(fi.FiTool, "F2EEEB"),
    arrowNavy: await icon(fi.FiArrowRight, "1A232A"),
    checkWhite: await icon(fi.FiCheck, "F2EEEB"),
    clockNavy: await icon(fi.FiClock, "1A232A"),
    checkCircle: await icon(fi.FiCheckCircle, "F2EEEB"),
  };
  const qr = "image/png;base64," + (await QRCode.toBuffer(LIVE_URL, { width: 600, margin: 1, color: { dark: "#1A232A", light: "#FFFFFF" } })).toString("base64");

  /* 1 ─ Title */
  pres.addSection({ title: "Opening" });
  let s = pres.addSlide({ masterName: "TE_TITLE", sectionTitle: "Opening" });
  s.addText("NEXHACK 2.0 · IDEA SUBMISSION", { placeholder: "eyebrow" });
  s.addText("Civic reporting you can trust", { placeholder: "title" });
  s.addText("Citizens report, AI verifies, officers act, and every fix comes with proof.", { placeholder: "subtitle" });
  s.addText([{ text: "TEAM  ", options: { color: C.accent1, bold: true, fontSize: 12, breakLine: true } }, { text: "CityEyes" }], { placeholder: "team" });
  s.addText([{ text: "PROBLEM STATEMENT  ", options: { color: C.accent1, bold: true, fontSize: 12, breakLine: true } }, { text: "Add ID and title" }], { placeholder: "psid" });
  s.addNotes("Greet the judges, say your name and role, then state the problem statement ID and title before anything else.");

  /* 2 ─ Objective */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Opening" });
  s.addText("Objective of Third Eye", { placeholder: "title" });
  const objectives = [
    [I.smartphone, "Report in a few taps", "Civic issues and traffic violations, with location and time captured automatically."],
    [I.shield, "Score every photo", "An authenticity score shows how likely an image is real, AI-generated or copied from the web."],
    [I.users, "Involve the community", "Nearby citizens are notified, confirm an issue and its fix, and see what is wrong around them."],
    [I.userCheck, "Verify real people", "Phone OTP, then government ID, so every account is a genuine human and not a bot."],
    [I.chart, "Command view for officers", "Ward Analytics ranks areas by faults, resolution rate and response time."],
    [I.file, "Prove every fix", "Before and after evidence, plus an auto-generated evidence report for each issue."],
  ];
  objectives.forEach(([ic, head, body], i) => {
    const x = 0.6 + (i % 3) * 4.125, y = i < 3 ? 1.6 : 4.15;
    card(s, x, y, 3.85, 2.35, `Card: ${head}`);
    s.addShape(pres.ShapeType.ellipse, { x: x + 0.3, y: y + 0.3, w: 0.62, h: 0.62, fill: { color: C.text1 }, objectName: `Icon circle: ${head}` });
    s.addImage({ data: ic, x: x + 0.44, y: y + 0.44, w: 0.34, h: 0.34, altText: head });
    s.addText(head, { x: x + 0.3, y: y + 1.02, w: 3.25, h: 0.38, fontSize: 17, bold: true, color: C.text1, margin: 0, valign: "top", isTextBox: true, objectName: `Heading: ${head}` });
    s.addText(body, { x: x + 0.3, y: y + 1.42, w: 3.25, h: 0.85, fontSize: 14, color: C.text2, margin: 0, valign: "top", isTextBox: true, objectName: `Text: ${head}` });
  });
  s.addNotes("Six objectives, one breath each. Lead with trust: verification, real people, and proof of the fix.");

  /* 3 ─ Problem and solution */
  pres.addSection({ title: "Problem" });
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Problem" });
  s.addText("The problem and our answer", { placeholder: "title" });
  card(s, 0.6, 1.6, 5.7, 5.0, "Card: Problem");
  card(s, 7.0, 1.6, 5.7, 5.0, "Card: Solution", "1A232A");
  s.addText("THE PROBLEM", { x: 0.95, y: 1.85, w: 5.0, h: 0.3, fontSize: 12, bold: true, color: C.text2, charSpacing: 3, margin: 0, isTextBox: true });
  s.addText("OUR SOLUTION", { x: 7.35, y: 1.85, w: 5.0, h: 0.3, fontSize: 12, bold: true, color: C.accent1, charSpacing: 3, margin: 0, isTextBox: true });
  const prob = [
    ["Everyday failures are unsafe", "Potholes, garbage, flooding and dead streetlights cause accidents and damage, and worsen the longer they wait."],
    ["Reporting goes nowhere", "Complaints vanish, are never ranked, and closed tickets come with no proof."],
    ["Nothing can be trusted", "Fake or copied photos and anonymous accounts make reports hard to believe."],
  ];
  const sol = [
    ["Report in a few taps", "A phone captures the issue with its location and time."],
    ["Verify before it counts", "Detection first, then an independent authenticity score and officer review."],
    ["Track to proof", "Every issue is followed to resolution with before and after evidence."],
  ];
  prob.forEach(([h, t], i) => {
    const y = 2.4 + i * 1.4;
    s.addText(h, { x: 0.95, y, w: 5.0, h: 0.38, fontSize: 17, bold: true, color: C.text1, margin: 0, valign: "top", isTextBox: true });
    s.addText(t, { x: 0.95, y: y + 0.4, w: 5.0, h: 0.8, fontSize: 14, color: C.text2, margin: 0, valign: "top", isTextBox: true });
  });
  sol.forEach(([h, t], i) => {
    const y = 2.4 + i * 1.4;
    s.addText(h, { x: 7.35, y, w: 5.0, h: 0.38, fontSize: 17, bold: true, color: C.background1, margin: 0, valign: "top", isTextBox: true });
    s.addText(t, { x: 7.35, y: y + 0.4, w: 5.0, h: 0.8, fontSize: 14, color: C.background2, margin: 0, valign: "top", isTextBox: true });
  });
  s.addShape(pres.ShapeType.ellipse, { x: 6.35, y: 3.75, w: 0.6, h: 0.6, fill: { color: C.accent1 }, objectName: "Arrow circle" });
  s.addImage({ data: I.arrowNavy, x: 6.5, y: 3.9, w: 0.3, h: 0.3, altText: "leads to" });
  s.addNotes("Start with the civic problem, then the reporting problem, then the trust gap. Pause before the right-hand side.");

  /* 4 ─ Existing apps vs Third Eye */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Problem" });
  s.addText("Existing apps and the gaps we fill", { placeholder: "title" });
  const hdr = (t) => ({ text: t, options: { bold: true, color: C.background1, fill: { color: C.text1 }, fontSize: 13, valign: "middle" } });
  const rows = [
    ["Accepts any uploaded photo", "Fake, AI-made or web-copied evidence looks real", "Authenticity score out of 100, with reuse detection"],
    ["Anonymous or email-only accounts", "Cannot tell a human from a bot", "Phone OTP plus ID check, and a Civic Trust score"],
    ["Manual review or blind automation", "Confident wrong answers, like a grate called a pothole", "Two stages, with a human confirming where AI cannot decide"],
    ["Fixed cameras at a few junctions", "Most traffic violations go unrecorded", "Citizen reports with on-device vehicle detection"],
    ["Each citizen reports alone", "Duplicates and no shared view", "Nearby feed and live map, with neighbours verifying"],
    ["A flat list of tickets", "No view of which area is failing most", "Ward Analytics with hotspots and response time"],
    ["Closed with nothing shown", "No proof, so no accountability", "Before and after comparison plus an evidence report"],
  ];
  const tbl = [[hdr("Existing approach"), hdr("The gap it leaves"), hdr("What Third Eye does")]];
  rows.forEach((r, i) => tbl.push(r.map((t, c) => ({
    text: t,
    options: { fontSize: 12, color: c === 2 ? C.text1 : C.text2, bold: c === 2, fill: { color: i % 2 ? C.background1 : "FBF9F6" }, valign: "middle" },
  }))));
  s.addTable(tbl, { x: 0.6, y: 1.5, w: 12.1, colW: [3.3, 4.2, 4.6], rowH: [0.5, ...rows.map(() => 0.64)], border: { type: "solid", pt: 0.75, color: "E9E2D9" }, objectName: "Gap table" });
  s.addText("Typical gaps in current civic complaint apps. Check each claim against the apps you name.", { x: 0.6, y: 6.58, w: 12.1, h: 0.3, fontSize: 11, italic: true, color: C.text2, margin: 0, isTextBox: true });
  s.addNotes("Say commonly lacks, not does not have. Open each app you name before presenting and keep only the rows that truly apply.");

  /* 5 ─ Section divider */
  pres.addSection({ title: "Solution" });
  s = pres.addSlide({ masterName: "TE_SECTION", sectionTitle: "Solution" });
  s.addText("THE SOLUTION", { placeholder: "eyebrow" });
  s.addText("How Third Eye works", { placeholder: "title" });
  s.addText("From a phone photo to a verified, tracked and proven fix.", { placeholder: "desc" });

  /* 6 ─ Closing the loop */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Solution" });
  s.addText("How Third Eye closes the loop", { placeholder: "title" });
  const steps = [
    [I.camera, "Report", "Photo, GPS and time in a few taps"],
    [I.search, "Detect", "Issue located and severity graded"],
    [I.shield, "Verify", "Authenticity score and officer review"],
    [I.tool, "Resolve", "Crews act on ranked ward hotspots"],
    [I.file, "Prove", "Before and after check, evidence report"],
  ];
  steps.forEach(([ic, h, t], i) => {
    const xl = 0.6 + i * 2.42, cx = xl + 1.21;
    s.addShape(pres.ShapeType.ellipse, { x: cx - 0.5, y: 1.85, w: 1.0, h: 1.0, fill: { color: C.text1 }, objectName: `Step circle: ${h}` });
    s.addImage({ data: ic, x: cx - 0.24, y: 2.11, w: 0.48, h: 0.48, altText: h });
    s.addText(h, { x: xl + 0.1, y: 3.05, w: 2.22, h: 0.4, fontSize: 18, bold: true, color: C.text1, align: "center", margin: 0, isTextBox: true });
    s.addText(t, { x: xl + 0.1, y: 3.5, w: 2.22, h: 0.8, fontSize: 14, color: C.text2, align: "center", margin: 0, valign: "top", isTextBox: true });
    if (i < steps.length - 1) arrow(s, cx + 0.62, 2.35, cx + 2.42 - 0.62, 2.35, { color: C.accent5, width: 2, name: `Link ${i + 1}` });
  });
  const usps = [
    [I.smartphone, "Runs on any phone", "No special hardware, and it installs like an app."],
    [I.shield, "Two independent stages", "Detection first, authenticity second, and the second never edits the first."],
    [I.checkCircle, "Honest by design", "Anything uncertain goes to a human. Nothing checkable is invented."],
  ];
  usps.forEach(([ic, h, t], i) => {
    const x = 0.6 + i * 4.125;
    card(s, x, 4.75, 3.85, 1.85, `Card: ${h}`);
    s.addShape(pres.ShapeType.ellipse, { x: x + 0.3, y: 5.02, w: 0.5, h: 0.5, fill: { color: C.text2 }, objectName: `Icon circle: ${h}` });
    s.addImage({ data: ic, x: x + 0.41, y: 5.13, w: 0.28, h: 0.28, altText: h });
    s.addText(h, { x: x + 0.95, y: 5.02, w: 2.7, h: 0.5, fontSize: 16, bold: true, color: C.text1, margin: 0, valign: "middle", isTextBox: true });
    s.addText(t, { x: x + 0.3, y: 5.7, w: 3.3, h: 0.8, fontSize: 14, color: C.text2, margin: 0, valign: "top", isTextBox: true });
  });
  s.addNotes("Walk the five steps left to right. Everything shown is built and live in Phase 1, so use present tense.");

  /* 7 ─ Technical approach (native, editable flow) */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Solution" });
  s.addText("Technical approach", { placeholder: "title" });
  box(s, "Civic photo", 0.6, 1.95, 1.7, 0.9, { bold: true, name: "Input: civic photo" });
  box(s, "Traffic frame", 0.6, 3.55, 1.7, 0.9, { bold: true, name: "Input: traffic frame" });
  arrow(s, 2.3, 2.4, 2.6, 2.4, { name: "Arrow civic" });
  arrow(s, 2.3, 4.0, 2.6, 4.0, { name: "Arrow traffic" });
  card(s, 2.6, 1.5, 3.4, 3.9, "Stage 1 container");
  s.addText("STAGE 1 · DETECTION", { x: 2.8, y: 1.6, w: 3.0, h: 0.3, fontSize: 12, bold: true, color: C.accent3, charSpacing: 2, margin: 0, isTextBox: true });
  box(s, "Reporter taps the defect or confirms a suggested spot. Grates and manholes are rejected.", 2.8, 1.98, 3.0, 1.45, { fill: C.background1, line: C.background2, fontSize: 12, name: "Stage 1: civic" });
  box(s, "COCO-SSD on the device boxes vehicles and people, with real counts. The citizen tags the violation.", 2.8, 3.58, 3.0, 1.35, { fill: C.background1, line: C.background2, fontSize: 12, name: "Stage 1: traffic" });
  s.addText("Output: category, box, severity", { x: 2.8, y: 5.0, w: 3.0, h: 0.3, fontSize: 12, bold: true, color: C.text2, margin: 0, isTextBox: true });
  arrow(s, 6.0, 3.65, 6.45, 3.65, { name: "Arrow to stage 2" });
  arrow(s, 6.22, 1.5, 6.22, 5.4, { noHead: true, dash: "dash", color: C.accent3, width: 1.25, name: "Frozen boundary" });
  s.addText("Frozen: Stage 2 cannot edit Stage 1", { x: 4.2, y: 5.45, w: 4.0, h: 0.3, fontSize: 11, bold: true, color: C.accent3, align: "center", margin: 0, isTextBox: true });
  card(s, 6.45, 2.35, 2.5, 2.6, "Stage 2 container");
  s.addText("STAGE 2 · AUTHENTICITY", { x: 6.6, y: 2.45, w: 2.3, h: 0.3, fontSize: 11, bold: true, color: C.accent3, charSpacing: 1, margin: 0, isTextBox: true });
  s.addText(
    [
      ...["AI-image and duplicate check", "Perceptual-hash reuse match", "Image forensics", "GPS and capture metadata"].map((t) => ({ text: t, options: { bullet: { indent: 12 }, breakLine: true } })),
      { text: "Score out of 100", options: { bold: true } },
    ],
    { x: 6.6, y: 2.85, w: 2.25, h: 2.0, fontSize: 12, color: C.text1, margin: 0, valign: "top", paraSpaceAfter: 4, isTextBox: true, objectName: "Stage 2 checks" }
  );
  arrow(s, 8.95, 3.65, 9.25, 3.65, { name: "Arrow to gate" });
  s.addText("Score ≥ 70?", { x: 9.25, y: 3.0, w: 1.3, h: 1.3, shape: pres.ShapeType.diamond, fill: { color: "FFFFFF" }, line: { color: C.text1, width: 1.25 }, fontSize: 12, bold: true, color: C.text1, align: "center", valign: "middle", margin: 2, isTextBox: true, objectName: "Decision gate" });
  arrow(s, 9.9, 3.0, 9.9, 2.4, { noHead: true, name: "Yes branch up" });
  arrow(s, 9.9, 2.4, 10.85, 2.4, { name: "Yes branch" });
  arrow(s, 9.9, 4.3, 9.9, 4.5, { noHead: true, name: "No branch down" });
  arrow(s, 9.9, 4.5, 10.85, 4.5, { color: C.accent4, name: "No branch" });
  s.addText("yes", { x: 10.0, y: 2.1, w: 0.7, h: 0.28, fontSize: 11, bold: true, color: C.text1, margin: 0, isTextBox: true });
  s.addText("no", { x: 10.0, y: 4.18, w: 0.7, h: 0.28, fontSize: 11, bold: true, color: C.accent4, margin: 0, isTextBox: true });
  box(s, "Published: live map, analytics, alerts", 10.85, 1.75, 1.85, 1.3, { fill: C.text1, line: C.text1, color: C.background1, fontSize: 12, bold: true, name: "Outcome: published" });
  box(s, "Held: officer Review Queue approves or upholds", 10.85, 3.85, 1.85, 1.3, { fill: C.accent1, line: C.accent4, fontSize: 12, bold: true, name: "Outcome: held" });
  s.addText("STACK", { x: 0.6, y: 6.02, w: 0.8, h: 0.4, fontSize: 11, bold: true, color: C.text2, charSpacing: 2, margin: 0, valign: "middle", isTextBox: true });
  const chips = [["React 18 + TypeScript + Vite", 2.6], ["Tailwind CSS", 1.3], ["TensorFlow.js + COCO-SSD", 2.4], ["Firebase Auth + Firestore", 2.4], ["PWA", 0.7], ["Vercel", 0.9]];
  let cx = 1.45;
  chips.forEach(([t, w]) => { box(s, t, cx, 6.02, w, 0.4, { fill: C.background2, line: C.background2, fontSize: 12, margin: 4, name: `Stack: ${t}` }); cx += w + 0.12; });
  s.addNotes("Explain the frozen boundary: Stage 2 can hold a report for an officer but never changes what Stage 1 detected.");

  /* 8 ─ Working prototype */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Solution" });
  s.addText("Working prototype", { placeholder: "title" });
  ["Report flow", "Live map", "Ward analytics"].forEach((cap, i) => {
    const x = 0.6 + i * 2.35;
    s.addText("Replace with a screenshot", { x, y: 1.6, w: 2.05, h: 4.1, shape: pres.ShapeType.roundRect, rectRadius: 0.2, fill: { color: "FFFFFF" }, line: { color: C.text1, width: 2 }, fontSize: 12, color: C.accent3, align: "center", valign: "middle", margin: 8, isTextBox: true, objectName: `Screenshot slot: ${cap}` });
    s.addText(cap, { x, y: 5.85, w: 2.05, h: 0.4, fontSize: 14, bold: true, color: C.text1, align: "center", margin: 0, isTextBox: true });
  });
  card(s, 7.7, 1.6, 5.0, 4.65, "Card: Try it live", "1A232A");
  s.addShape(pres.ShapeType.roundRect, { x: 8.0, y: 1.9, w: 2.0, h: 2.0, rectRadius: 0.1, fill: { color: "FFFFFF" }, objectName: "QR tile" });
  s.addImage({ data: qr, x: 8.1, y: 2.0, w: 1.8, h: 1.8, altText: "QR code linking to the live Third Eye app" });
  s.addText("Try it live", { x: 10.25, y: 1.95, w: 2.2, h: 0.5, fontSize: 22, bold: true, color: C.background1, margin: 0, valign: "top", isTextBox: true });
  s.addText("Scan to open the installable app on your phone.", { x: 10.25, y: 2.5, w: 2.2, h: 1.2, fontSize: 14, color: C.background2, margin: 0, valign: "top", isTextBox: true });
  s.addText("LIVE APP", { x: 8.0, y: 4.25, w: 4.4, h: 0.28, fontSize: 11, bold: true, color: C.accent1, charSpacing: 3, margin: 0, isTextBox: true });
  s.addText(LIVE_URL.replace("https://", ""), { x: 8.0, y: 4.55, w: 4.4, h: 0.4, fontSize: 18, bold: true, color: C.background1, margin: 0, isTextBox: true, hyperlink: { url: LIVE_URL } });
  s.addText("SOURCE CODE", { x: 8.0, y: 5.15, w: 4.4, h: 0.28, fontSize: 11, bold: true, color: C.accent1, charSpacing: 3, margin: 0, isTextBox: true });
  s.addText(REPO, { x: 8.0, y: 5.45, w: 4.4, h: 0.4, fontSize: 16, color: C.background1, margin: 0, isTextBox: true, hyperlink: { url: "https://" + REPO } });
  s.addNotes("This is the proof slide. Add three real screenshots, and keep the demo video link or QR here if the portal allows it.");

  /* 9 ─ Feasibility and viability */
  pres.addSection({ title: "Outlook" });
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Outlook" });
  s.addText("Feasibility and viability", { placeholder: "title" });
  const fcols = [
    ["Feasibility", C.text2, ["Working MVP already deployed", "Runs on any smartphone, no hardware", "Free-tier cloud keeps pilot cost near zero", "Modular, so a trained model can be swapped in"]],
    ["Risks", C.accent1, ["No trained pothole or garbage model yet", "Scarce labelled data for Indian roads", "Citizen and officer adoption", "Spam, patchy data, ID privacy"]],
    ["Strategies", C.text1, ["Pilot one ward and train on real photos", "Human-confirmed detection bridges the gap", "Trust scores and authenticity gate spam", "Hashed ID references and a DPDP audit"]],
  ];
  fcols.forEach(([h, col, items], i) => {
    const x = 0.6 + i * 4.125;
    card(s, x, 1.5, 3.85, 4.65, `Card: ${h}`);
    s.addShape(pres.ShapeType.ellipse, { x: x + 0.3, y: 1.8, w: 0.22, h: 0.22, fill: { color: col }, objectName: `Dot: ${h}` });
    s.addText(h, { x: x + 0.65, y: 1.7, w: 2.9, h: 0.42, fontSize: 20, bold: true, color: C.text1, margin: 0, valign: "middle", isTextBox: true });
    s.addText(items.map((t, k) => ({ text: t, options: { bullet: true, breakLine: k < items.length - 1 } })), { x: x + 0.3, y: 2.4, w: 3.3, h: 3.5, fontSize: 16, color: C.text2, margin: 0, valign: "top", paraSpaceAfter: 14, isTextBox: true, objectName: `List: ${h}` });
  });
  box(s, "Future scope: more civic categories, helpline integration, an open data feed, a real backend and a municipal console", 0.6, 6.3, 12.1, 0.52, { fill: C.text1, line: C.text1, color: C.background1, fontSize: 14, bold: true, name: "Future scope" });
  s.addNotes("Present tense for what exists, future tense for Phase 2. Name the biggest risk yourself before a judge does.");

  /* 10 ─ Impact and benefits (dark) */
  s = pres.addSlide({ masterName: "TE_DARK", sectionTitle: "Outlook" });
  s.addText("Impact and benefits", { placeholder: "title" });
  s.addText("IMPACT ON THE AUDIENCE", { x: 0.6, y: 1.5, w: 6, h: 0.3, fontSize: 12, bold: true, color: C.accent1, charSpacing: 3, margin: 0, isTextBox: true });
  const impact = [
    ["Citizens", "A report tracked to resolution, with visible before and after proof."],
    ["Municipal officers", "A prioritised, verified queue and a ward view of where faults cluster."],
    ["Road users", "Safer junctions from citizen-witnessed violations, not only fixed cameras."],
  ];
  impact.forEach(([h, t], i) => {
    const x = 0.6 + i * 4.125;
    s.addShape(pres.ShapeType.roundRect, { x, y: 1.9, w: 3.85, h: 1.95, rectRadius: 0.12, fill: { color: C.text2 }, objectName: `Card: ${h}` });
    s.addText(h, { x: x + 0.3, y: 2.1, w: 3.25, h: 0.4, fontSize: 18, bold: true, color: C.background1, margin: 0, isTextBox: true });
    s.addText(t, { x: x + 0.3, y: 2.6, w: 3.25, h: 1.1, fontSize: 16, color: C.background2, margin: 0, valign: "top", isTextBox: true });
  });
  s.addText("BENEFITS", { x: 0.6, y: 4.2, w: 6, h: 0.3, fontSize: 12, bold: true, color: C.accent1, charSpacing: 3, margin: 0, isTextBox: true });
  const ben = [
    ["Social", "Builds trust between citizens and local government, and neighbours confirm fixes."],
    ["Economic", "Uses phones people own, cuts paperwork, and fixes issues before they get costly."],
    ["Environmental", "Faster action on waterlogging and drainage failures, with fewer repeat trips."],
    ["Governance", "Ward Analytics directs crews and budget by need, not by who complains loudest."],
  ];
  ben.forEach(([h, t], i) => {
    const x = 0.6 + i * 3.1;
    s.addShape(pres.ShapeType.roundRect, { x, y: 4.6, w: 2.8, h: 2.1, rectRadius: 0.12, fill: { color: C.text2 }, objectName: `Card: ${h}` });
    s.addText(h, { x: x + 0.25, y: 4.78, w: 2.3, h: 0.38, fontSize: 17, bold: true, color: C.accent1, margin: 0, isTextBox: true });
    s.addText(t, { x: x + 0.25, y: 5.2, w: 2.3, h: 1.4, fontSize: 15, color: C.background1, margin: 0, valign: "top", isTextBox: true });
  });
  s.addNotes("Keep claims qualitative unless you can cite a figure. Add one sourced number on the references slide if you have it.");

  /* 11 ─ Roadmap: Phase 1 / Phase 2 */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Outlook" });
  s.addText("Roadmap: delivered and planned", { placeholder: "title" });
  const phases = [
    ["Phase 1 · Delivered", C.text2, I.checkWhite, ["Two-stage detection and authenticity pipeline", "On-device vehicle detection with COCO-SSD", "Live map, Nearby feed and Ward Analytics", "Officer review queue and evidence reports", "Installable PWA, deployed on Vercel"]],
    ["Phase 2 · Planned", C.accent1, I.clockNavy, ["Train a pothole and garbage model on pilot data", "Real backend database and municipal console", "Queue-and-sync uploads for low connectivity", "DigiLocker identity verification", "Helpline integration and an open data feed"]],
  ];
  phases.forEach(([h, col, ic, items], i) => {
    const x = 0.6 + i * 6.2;
    card(s, x, 1.5, 5.9, 5.1, `Card: ${h}`);
    s.addText(h, { x: x + 0.35, y: 1.75, w: 5.2, h: 0.5, fontSize: 22, bold: true, color: C.text1, margin: 0, isTextBox: true });
    items.forEach((t, k) => {
      const y = 2.6 + k * 0.78;
      s.addShape(pres.ShapeType.ellipse, { x: x + 0.35, y, w: 0.42, h: 0.42, fill: { color: col }, objectName: `Marker ${h} ${k + 1}` });
      s.addImage({ data: ic, x: x + 0.45, y: y + 0.1, w: 0.22, h: 0.22, altText: i ? "planned" : "delivered" });
      s.addText(t, { x: x + 0.95, y: y - 0.04, w: 4.7, h: 0.5, fontSize: 15, color: C.text2, margin: 0, valign: "middle", isTextBox: true, objectName: `Item ${h} ${k + 1}` });
    });
  });
  s.addNotes("Green means done, amber means planned. This is where the present and future tense split lives.");

  /* 12 ─ Research and references */
  s = pres.addSlide({ masterName: "TE_LIGHT", sectionTitle: "Outlook" });
  s.addText("Research and references", { placeholder: "title" });
  card(s, 0.6, 1.5, 7.7, 4.7, "Card: References");
  const refs = [
    "Lin et al. (2014). Microsoft COCO: Common Objects in Context. ECCV.",
    "Liu et al. (2016). SSD: Single Shot MultiBox Detector. ECCV.",
    "TensorFlow.js and the COCO-SSD model. Google, tensorflow.org/js.",
    "Firebase Authentication and Cloud Firestore documentation. Google.",
    "Digital Personal Data Protection Act, 2023. Government of India.",
    "Ministry of Road Transport and Highways. Road Accidents in India (annual report).",
  ];
  s.addText(refs.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < refs.length - 1 } })), { x: 0.95, y: 1.85, w: 7.0, h: 4.1, fontSize: 16, color: C.text2, margin: 0, valign: "top", paraSpaceAfter: 16, isTextBox: true, objectName: "Reference list" });
  box(s, "Add one sourced statistic here, with its citation, for example a figure from the road accident report.", 8.6, 1.5, 4.1, 2.1, { fill: C.accent6, line: C.accent1, color: C.text1, fontSize: 14, bold: true, margin: 14, name: "Statistic slot" });
  s.addText("Cite every number you show. Judges check.", { x: 8.6, y: 3.85, w: 4.1, h: 0.8, fontSize: 14, italic: true, color: C.text2, margin: 0, valign: "top", isTextBox: true });

  /* 13 ─ Closing */
  s = pres.addSlide({ masterName: "TE_CLOSING", sectionTitle: "Outlook" });
  s.addText("Thank you", { placeholder: "title" });
  s.addText("Questions", { placeholder: "subtitle" });
  s.addText(
    [
      { text: "Team CityEyes", options: { bold: true, color: C.background1, breakLine: true } },
      { text: LIVE_URL.replace("https://", ""), options: { breakLine: true, hyperlink: { url: LIVE_URL } } },
      { text: REPO, options: { hyperlink: { url: "https://" + REPO } } },
    ],
    { placeholder: "contact" }
  );

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
