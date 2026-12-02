import { AuthenticationError, fetchUser, signIn, fetchTotalXP, fetchXPTransactions } from "./api.js";
import { clearSession, readSession, saveSession, tokenExpiry } from "./session.js";

const loginForm = document.querySelector("#login-form");
const identifier = document.querySelector("#identifier");
const password = document.querySelector("#password");
const loginButton = loginForm.querySelector("button");
const loginStatus = document.querySelector("#login-status");
const loginView = document.querySelector("#login-view");
const profileView = document.querySelector("#profile-view");
const profileStatus = document.querySelector("#profile-status");
const userSummary = document.querySelector("#user-summary");
const xpSummary = document.querySelector("#xp-summary");
const auditSummary = document.querySelector("#audit-summary");
const retryButton = document.querySelector("#retry-profile");
const progressChart = document.querySelector("#xp-progress-chart");
const projectChart = document.querySelector("#xp-project-chart");
let expiryTimer;
let revision = 0;

const SVG_NS = "http://www.w3.org/2000/svg";

function svgElement(name, attributes = {}, label) {
  const element = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (label) element.textContent = label;
  return element;
}

function showEmptyChart(container, message) {
  container.replaceChildren();
  const note = document.createElement("p");
  note.textContent = message;
  container.append(note);
}

function renderProgressChart(dailyXP) {
  if (!dailyXP.length) return showEmptyChart(progressChart, "No XP transactions to chart yet.");

  const width = 640;
  const height = 280;
  const pad = { top: 24, right: 24, bottom: 48, left: 64 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  let runningTotal = 0;
  const points = dailyXP.map((entry) => {
    runningTotal += entry.amount;
    return { ...entry, total: runningTotal };
  });
  const maximum = points.at(-1).total || 1;
  const x = (index) => pad.left + (points.length === 1 ? plotWidth / 2 : index * plotWidth / (points.length - 1));
  const y = (value) => pad.top + plotHeight - value / maximum * plotHeight;
  const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "Cumulative XP earned over time" });
  svg.append(svgElement("line", { x1: pad.left, y1: pad.top + plotHeight, x2: width - pad.right, y2: pad.top + plotHeight, class: "chart-axis" }));
  const path = points.map((point, index) => `${index ? "L" : "M"} ${x(index)} ${y(point.total)}`).join(" ");
  svg.append(svgElement("path", { d: path, class: "chart-line" }));
  points.forEach((point, index) => {
    const circle = svgElement("circle", { cx: x(index), cy: y(point.total), r: 4, class: "chart-point" });
    circle.append(svgElement("title", {}, `${point.date}: ${point.total.toLocaleString()} total XP`));
    svg.append(circle);
  });
  svg.append(svgElement("text", { x: pad.left, y: height - 12, class: "chart-label" }, points[0].date));
  svg.append(svgElement("text", { x: width - pad.right, y: height - 12, "text-anchor": "end", class: "chart-label" }, points.at(-1).date));
  svg.append(svgElement("text", { x: pad.left, y: 16, class: "chart-label" }, `${maximum.toLocaleString()} XP`));
  progressChart.replaceChildren(svg);
}

function renderProjectChart(projectXP) {
  if (!projectXP.length) return showEmptyChart(projectChart, "No project XP transactions found.");

  const entries = [...projectXP].sort((a, b) => b.amount - a.amount).slice(0, 8);
  const width = 640;
  const rowHeight = 38;
  const height = Math.max(100, entries.length * rowHeight + 20);
  const labelWidth = 190;
  const barWidth = width - labelWidth - 80;
  const maximum = entries[0].amount || 1;
  const svg = svgElement("svg", { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": "XP earned by project, top eight projects" });

  entries.forEach((entry, index) => {
    const y = index * rowHeight + 8;
    const label = entry.name.length > 26 ? `${entry.name.slice(0, 23)}…` : entry.name;
    svg.append(svgElement("text", { x: labelWidth - 12, y: y + 18, "text-anchor": "end", class: "chart-label" }, label));
    const bar = svgElement("rect", { x: labelWidth, y, width: Math.max(2, entry.amount / maximum * barWidth), height: 22, rx: 5, class: "chart-bar" });
    bar.append(svgElement("title", {}, `${entry.name}: ${entry.amount.toLocaleString()} XP`));
    svg.append(bar);
    svg.append(svgElement("text", { x: labelWidth + barWidth + 10, y: y + 17, class: "chart-label" }, entry.amount.toLocaleString()));
  });
  projectChart.replaceChildren(svg);
}

function setBusy(busy) {
  loginForm.setAttribute("aria-busy", String(busy));
  loginButton.disabled = busy;
  identifier.disabled = busy;
  password.disabled = busy;
  loginButton.textContent = busy ? "Signing in…" : "Sign in";
}

function clearProfileContent() {
  userSummary.textContent = "Not loaded";
  xpSummary.textContent = "Not loaded";
  auditSummary.textContent = "Not loaded";
  showEmptyChart(progressChart, "Your progress chart will appear here.");
  showEmptyChart(projectChart, "Your project chart will appear here.");
}

function endSession(message = "You have been logged out.") {
  revision += 1;
  clearTimeout(expiryTimer);
  clearSession();
  loginForm.reset();
  setBusy(false);
  profileView.hidden = true;
  loginView.hidden = false;
  clearProfileContent();
  profileStatus.textContent = "";
  retryButton.hidden = true;
  loginStatus.textContent = message;
  identifier.focus();
}

function watchExpiry(token) {
  clearTimeout(expiryTimer);
  const remaining = tokenExpiry(token) - Date.now();
  if (remaining <= 0) {
    endSession("Your session has expired. Please sign in again.");
    return false;
  }
  expiryTimer = setTimeout(() => watchExpiry(token), Math.min(remaining, 2147483647));
  return true;
}

function groupXPByDate(transactions) {
  const totals = new Map();

  for (const transaction of transactions) {
    const date = new Date(transaction.createdAt).toISOString().slice(0, 10);
    totals.set(date, (totals.get(date) ?? 0) + transaction.amount);
  }

  return [...totals].map(([date, amount]) => ({ date, amount }));
}

function groupProjectXP(transactions) {
  const totals = new Map();

  for (const transaction of transactions) {
    if (transaction.object?.type !== "project") continue;

    const name = transaction.object.name ?? "Unknown project";
    totals.set(name, (totals.get(name) ?? 0) + transaction.amount);
  }

  return [...totals].map(([name, amount]) => ({ name, amount }));
}

async function showProfile(token) {
  if (!watchExpiry(token)) return;
  const currentRevision = ++revision;
  clearProfileContent();
  loginView.hidden = true;
  profileView.hidden = false;
  profileStatus.textContent = "Loading your profile…";
  retryButton.hidden = true;
  document.querySelector("#profile-title").focus();
  try {
    const user = await fetchUser(token);
    const totalXP = await fetchTotalXP(token, user.id);
    const transactions = await fetchXPTransactions(token, user.id);
    const dailyXP = groupXPByDate(transactions);
    const projectXP = groupProjectXP(transactions);
    if (currentRevision !== revision) return;
    renderProgressChart(dailyXP);
    renderProjectChart(projectXP);
    userSummary.textContent = `${user.login} · ID: ${user.id}`;
    xpSummary.textContent = totalXP.toLocaleString();
    const auditRatio = user.auditRatio.toLocaleString("en-US", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
      useGrouping: false,
    });
    auditSummary.textContent =
      `Ratio: ${auditRatio} · Given: ${user.totalUp.toLocaleString()} · Received: ${user.totalDown.toLocaleString()}`;
    profileStatus.textContent = "";
  } catch (error) {
    if (currentRevision !== revision) return;
    if (error instanceof AuthenticationError) endSession(error.message);
    else {
      profileStatus.textContent = error.message;
      retryButton.hidden = false;
    }
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (loginButton.disabled) return;
  const login = identifier.value.trim();
  if (!login || login.includes(":")) {
    loginStatus.textContent = "Enter a valid username or email without a colon.";
    identifier.focus();
    return;
  }
  setBusy(true);
  loginStatus.textContent = "Signing in…";
  try {
    const token = await signIn(login, password.value);
    password.value = "";
    if (!watchExpiry(token)) return;
    saveSession(token);
    await showProfile(token);
  } catch (error) {
    password.value = "";
    loginStatus.textContent = error.message;
  } finally {
    setBusy(false);
  }
});

document.querySelector("#logout-button").addEventListener("click", () => endSession());
retryButton.addEventListener("click", () => {
  const token = readSession();
  if (token) showProfile(token);
  else endSession("Please sign in again.");
});

setBusy(false);
const token = readSession();
if (token) showProfile(token);
