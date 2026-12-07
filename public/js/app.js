
/* ==========================================================
   AZURE POWER - SOLAR PLANT MONITORING DASHBOARD
   Phase 1 | Substage 1.5
   Data source: /api/excel-data
========================================================== */

"use strict";

/* ==========================================================
   1. APPLICATION STATE
========================================================== */

const API_URL = "/api/excel-data";

let plantMasterData = [];
let dailyGenerationData = [];
let performanceData = [];
let generationLossData = [];

let selectedPage = "overview";
let selectedStartDate = "";
let selectedEndDate = "";
let selectedPlant = "all";
let selectedRegion = "all";
let selectedState = "all";
let searchText = "";

let charts = {};
let lastLoadedAt = null;


/* ==========================================================
   2. DOM HELPERS
========================================================== */

const $ = (selector) => document.querySelector(selector);

const $$ = (selector) => [...document.querySelectorAll(selector)];

function getElement(...ids) {
    for (const id of ids) {
        const element = document.getElementById(id);
        if (element) return element;
    }
    return null;
}

function setText(ids, value) {
    const element = Array.isArray(ids)
        ? getElement(...ids)
        : getElement(ids);

    if (element) element.textContent = value;
}

function setHTML(ids, value) {
    const element = Array.isArray(ids)
        ? getElement(...ids)
        : getElement(ids);

    if (element) element.innerHTML = value;
}

function number(value) {
    if (value === null || value === undefined || value === "") {
        return 0;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function sum(rows, field) {
    return rows.reduce((total, row) => total + number(row[field]), 0);
}

function average(rows, field) {
    if (!rows.length) return 0;
    return sum(rows, field) / rows.length;
}

function formatNumber(value, decimals = 2) {
    return number(value).toLocaleString("en-IN", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
}

function formatCompact(value) {
    return number(value).toLocaleString("en-IN", {
        maximumFractionDigits: 1
    });
}

function formatPercent(value) {
    const n = number(value);

    // Excel percentage values may be stored as 0.98 or 98.
    return `${formatNumber(n <= 1.5 ? n * 100 : n, 2)}%`;
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function getValue(row, ...possibleNames) {
    if (!row) return null;

    const keys = Object.keys(row);

    for (const name of possibleNames) {
        if (row[name] !== undefined && row[name] !== null) {
            return row[name];
        }

        const match = keys.find(
            key => key.trim().toLowerCase() === name.trim().toLowerCase()
        );

        if (match && row[match] !== undefined && row[match] !== null) {
            return row[match];
        }
    }

    return null;
}

function plantName(row) {
    return String(getValue(row, "Plant Name", "Plant_Name", "plantName") || "").trim();
}

function parseDate(value) {
    if (!value) return null;

    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value;
    }

    // Excel serial dates
    if (typeof value === "number" && value > 20000 && value < 80000) {
        const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function dateKey(value) {
    const date = parseDate(value);
    if (!date) return "";

    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0")
    ].join("-");
}

function displayDate(value) {
    const date = parseDate(value);
    if (!date) return "—";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function getPlantMaster(name) {
    return plantMasterData.find(row => plantName(row) === name) || {};
}

function getPerformance(name, date) {
    return performanceData.find(row =>
        plantName(row) === name &&
        (!date || dateKey(getValue(row, "Date")) === dateKey(date))
    ) || {};
}

function getLoss(name, date) {
    return generationLossData.find(row =>
        plantName(row) === name &&
        (!date || dateKey(getValue(row, "Date")) === dateKey(date))
    ) || {};
}

function percentageValue(value) {
    const n = number(value);
    return n <= 1.5 ? n * 100 : n;
}

function metricValue(row, ...fields) {
    return number(getValue(row, ...fields));
}


/* ==========================================================
   3. DATA FILTERING
========================================================== */

function isWithinDateRange(row) {
    const date = dateKey(getValue(row, "Date"));

    if (!date) return true;
    if (selectedStartDate && date < selectedStartDate) return false;
    if (selectedEndDate && date > selectedEndDate) return false;

    return true;
}

function getFilteredMaster() {
    return plantMasterData.filter(plant => {
        const name = plantName(plant);
        const region = String(getValue(plant, "Region") || "");
        const state = String(getValue(plant, "State") || "");

        if (selectedRegion !== "all" && region !== selectedRegion) return false;
        if (selectedState !== "all" && state !== selectedState) return false;
        if (selectedPlant !== "all" && name !== selectedPlant) return false;

        if (searchText && !name.toLowerCase().includes(searchText.toLowerCase())) {
            return false;
        }

        return true;
    });
}

function getFilteredGeneration() {
    const allowed = new Set(getFilteredMaster().map(plantName));

    return dailyGenerationData.filter(row =>
        allowed.has(plantName(row)) && isWithinDateRange(row)
    );
}

function getFilteredPerformance() {
    const allowed = new Set(getFilteredMaster().map(plantName));

    return performanceData.filter(row =>
        allowed.has(plantName(row)) && isWithinDateRange(row)
    );
}

function getFilteredLosses() {
    const allowed = new Set(getFilteredMaster().map(plantName));

    return generationLossData.filter(row =>
        allowed.has(plantName(row)) && isWithinDateRange(row)
    );
}

function getLatestDateRows(rows) {
    if (!rows.length) return [];

    const dates = rows
        .map(row => dateKey(getValue(row, "Date")))
        .filter(Boolean)
        .sort();

    if (!dates.length) return rows;

    const latest = dates[dates.length - 1];

    return rows.filter(row =>
        dateKey(getValue(row, "Date")) === latest
    );
}

function groupByPlant(rows) {
    const groups = {};

    rows.forEach(row => {
        const name = plantName(row);
        if (!name) return;

        if (!groups[name]) groups[name] = [];
        groups[name].push(row);
    });

    return groups;
}

function aggregateByPlant(rows, field) {
    const groups = groupByPlant(rows);

    return Object.entries(groups).map(([name, records]) => ({
        name,
        value: sum(records, field)
    }));
}

function aggregateByField(rows, groupField, valueField) {
    const groups = {};

    rows.forEach(row => {
        const key = getValue(row, groupField) || "Unknown";
        groups[key] = (groups[key] || 0) + number(getValue(row, valueField));
    });

    return groups;
}


/* ==========================================================
   4. CHART HELPERS
========================================================== */

function chartDefaults() {
    return {
        responsive: true,
        maintainAspectRatio: true,
        interaction: {
            intersect: false,
            mode: "index"
        },
        plugins: {
            legend: {
                labels: {
                    color: "#a9bdd3",
                    usePointStyle: true,
                    padding: 18,
                    font: {
                        family: "Inter",
                        size: 10
                    }
                }
            },
            tooltip: {
                backgroundColor: "#071525",
                titleColor: "#ffffff",
                bodyColor: "#d9e7f6",
                borderColor: "rgba(50,213,244,0.35)",
                borderWidth: 1,
                padding: 12
            }
        },
        scales: {
            x: {
                ticks: {
                    color: "#8da3bd",
                    font: { size: 10 }
                },
                grid: {
                    color: "rgba(148,177,207,0.07)"
                }
            },
            y: {
                beginAtZero: true,
                ticks: {
                    color: "#8da3bd",
                    font: { size: 10 }
                },
                grid: {
                    color: "rgba(148,177,207,0.09)"
                }
            }
        }
    };
}

function createChart(canvasId, type, data, options = {}) {
    const canvas = getElement(canvasId);

    if (!canvas || typeof Chart === "undefined") return;

    if (charts[canvasId]) {
        charts[canvasId].destroy();
    }

    const defaults = chartDefaults();

    charts[canvasId] = new Chart(canvas, {
        type,
        data,
        options: {
            ...defaults,
            ...options,
            plugins: {
                ...defaults.plugins,
                ...(options.plugins || {})
            },
            scales: options.scales === false
                ? undefined
                : {
                    ...defaults.scales,
                    ...(options.scales || {})
                }
        }
    });
}

function lineDataset(label, data, color, fill = false) {
    return {
        label,
        data,
        borderColor: color,
        backgroundColor: fill ? `${color}22` : color,
        borderWidth: 2,
        tension: 0.35,
        fill,
        pointRadius: 2,
        pointHoverRadius: 5
    };
}

function barDataset(label, data, color) {
    return {
        label,
        data,
        backgroundColor: color,
        borderRadius: 5,
        maxBarThickness: 35
    };
}

function doughnutOptions() {
    return {
        cutout: "67%",
        plugins: {
            legend: {
                position: "bottom"
            }
        }
    };
}


/* ==========================================================
   5. KPI ANIMATION
========================================================== */

function animateNumber(element, target, decimals = 2, suffix = "") {
    if (!element) return;

    const finalValue = number(target);
    const start = performance.now();
    const duration = 700;

    function frame(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = finalValue * eased;

        element.textContent =
            current.toLocaleString("en-IN", {
                minimumFractionDigits: decimals,
                maximumFractionDigits: decimals
            }) + suffix;

        if (progress < 1) requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

function updateKPI(id, value, decimals = 2, suffix = "") {
    const element = getElement(id);
    if (!element) return;

    animateNumber(element, value, decimals, suffix);
}


/* ==========================================================
   6. OVERVIEW PAGE
========================================================== */

function renderOverview() {
    const master = getFilteredMaster();
    const generation = getFilteredGeneration();
    const performance = getFilteredPerformance();

    const latestGeneration = getLatestDateRows(generation);
    const latestPerformance = getLatestDateRows(performance);

    const budget = sum(generation, "Bud Gen (MWh)");
    const actual = sum(generation, "Act Gen (MWh)");
    const net = sum(generation, "Net Generation (MWh)");
    const exportValue = sum(generation, "Grid Export (MWh)");

    const plantCapacity = sum(master, "Plant Capacity (MW)");
    const dcCapacity = sum(master, "DC Capacity (MWp)");
    const acCapacity = sum(master, "AC Capacity (MW)");

    const variance = actual - budget;

    const avgPA = average(latestPerformance, "PA (%)");
    const avgGA = average(latestPerformance, "GA (%)");
    const avgPR = average(latestPerformance, "PR (%)");
    const avgCUF = average(latestPerformance, "CUF (%)");

    // Overview KPI values
updateKPI("totalCapacity", plantCapacity);
updateKPI("totalGeneration", actual);

// Generation variance
setText(
    "generationVariance",
    `${variance >= 0 ? "+" : ""}${formatNumber(variance)} MWh`
);

// Performance KPIs
updateKPI("portfolioPA", percentageValue(avgPA), 2, "%");
updateKPI("portfolioGA", percentageValue(avgGA), 2, "%");
updateKPI("portfolioPR", percentageValue(avgPR), 2, "%");
updateKPI("portfolioCUF", percentageValue(avgCUF), 2, "%");

// Operational plants
const operationalCount = master.filter(plant =>
    String(getValue(plant, "Operational Status"))
        .trim()
        .toLowerCase() === "operational"
).length;

updateKPI("operationalPlants", operationalCount, 0);

// Variance percentage
setText(
    "overviewVariancePercent",
    budget ? `${formatNumber((variance / budget) * 100)}%` : "—"
);

    renderOverviewCharts(generation, performance, master);
    renderOverviewTable(master, generation, performance);
    renderPortfolio(master, generation, performance);
    renderPlantHeatmap(master, performance, generation);
}



function renderOverviewCharts(generation, performance, master) {
    const latestPerformance = getLatestDateRows(performance);
    const performanceGroups = groupByPlant(latestPerformance);

    // ==========================================
    // 1. GENERATION TREND: BUDGET VS ACTUAL
    // ==========================================

    const daily = {};

    generation.forEach(row => {
        const key = dateKey(getValue(row, "Date"));
        if (!key) return;

        if (!daily[key]) {
            daily[key] = { budget: 0, actual: 0 };
        }

        daily[key].budget += number(getValue(row, "Bud Gen (MWh)"));
        daily[key].actual += number(getValue(row, "Act Gen (MWh)"));
    });

    const dates = Object.keys(daily).sort();

    const dateLabels = dates.map(date => {
        const d = parseDate(date);

        return d
            ? d.toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short"
            })
            : date;
    });

    createChart("portfolioTrendChart", "line", {
        labels: dateLabels,
        datasets: [
            lineDataset(
                "Budget Generation (MWh)",
                dates.map(date => daily[date].budget),
                "#4285ff"
            ),
            lineDataset(
                "Actual Generation (MWh)",
                dates.map(date => daily[date].actual),
                "#32d5f4",
                true
            )
        ]
    });

    // ==========================================
    // 2. PLANT AND GRID AVAILABILITY
    // ==========================================

    const plantLabels = master.map(plant => plantName(plant));

    const plantAvailability = master.map(plant => {
        const name = plantName(plant);
        const row = performanceGroups[name]?.[0] || {};

        return percentageValue(getValue(row, "PA (%)"));
    });

    const gridAvailability = master.map(plant => {
        const name = plantName(plant);
        const row = performanceGroups[name]?.[0] || {};

        return percentageValue(getValue(row, "GA (%)"));
    });

    createChart("paGaChart", "bar", {
        labels: plantLabels,
        datasets: [
            {
                label: "Plant Availability (PA %)",
                data: plantAvailability,
                backgroundColor: "#31d69a",
                borderRadius: 5
            },
            {
                label: "Grid Availability (GA %)",
                data: gridAvailability,
                backgroundColor: "#32d5f4",
                borderRadius: 5
            }
        ]
    }, {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
            y: {
                beginAtZero: true,
                max: 100,
                ticks: {
                    callback: value => value + "%"
                }
            },
            x: {
                ticks: {
                    autoSkip: false,
                    maxRotation: 60,
                    minRotation: 45
                }
            }
        }
    });

    // ==========================================
    // 3. PLANT PERFORMANCE RANKING BY PR
    // ==========================================

    const performanceRanking = master.map(plant => {
        const name = plantName(plant);
        const row = performanceGroups[name]?.[0] || {};

        return {
            name,
            pr: percentageValue(getValue(row, "PR (%)"))
        };
    }).sort((a, b) => b.pr - a.pr);

    createChart("plantRankingChart", "bar", {
        labels: performanceRanking.map(item => item.name),
        datasets: [
            {
                label: "Performance Ratio (PR %)",
                data: performanceRanking.map(item => item.pr),
                backgroundColor: performanceRanking.map((item, index) =>
                    index < 5 ? "#31d69a" :
                    index >= performanceRanking.length - 5 ? "#ff6b78" :
                    "#4285ff"
                ),
                borderRadius: 5
            }
        ]
    }, {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                display: false
            }
        },
        scales: {
            x: {
                beginAtZero: true,
                max: 100,
                ticks: {
                    callback: value => value + "%"
                }
            }
        }
    });

    // ==========================================
    // 4. STATE GENERATION CONTRIBUTION
    // ==========================================

    const stateGroups = {};

    generation.forEach(row => {
        const state = getValue(
            getPlantMaster(plantName(row)),
            "State"
        ) || "Unknown";

        stateGroups[state] = (stateGroups[state] || 0) +
            number(getValue(row, "Act Gen (MWh)"));
    });

    createChart("stateGenerationChart", "doughnut", {
        labels: Object.keys(stateGroups),
        datasets: [{
            data: Object.values(stateGroups),
            backgroundColor: [
                "#32d5f4", "#4285ff", "#31d69a",
                "#f4c75e", "#a78bfa", "#ff7a90",
                "#43b9a7", "#e6a45b"
            ],
            borderWidth: 0
        }]
    }, doughnutOptions());

    // ==========================================
    // 5. REGIONAL GENERATION CONTRIBUTION
    // ==========================================

    const regionGroups = {};

    generation.forEach(row => {
        const region = getValue(
            getPlantMaster(plantName(row)),
            "Region"
        ) || "Unknown";

        regionGroups[region] = (regionGroups[region] || 0) +
            number(getValue(row, "Act Gen (MWh)"));
    });

    createChart("regionGenerationChart", "bar", {
        labels: Object.keys(regionGroups),
        datasets: [
            barDataset(
                "Actual Generation (MWh)",
                Object.values(regionGroups),
                "#32d5f4"
            )
        ]
    });

    // ==========================================
    // 6. PR VS CUF
    // ==========================================

    const avgPR = average(latestPerformance, "PR (%)");
    const avgCUF = average(latestPerformance, "CUF (%)");

    createChart("prCufChart", "bar", {
        labels: ["Performance Ratio (PR)", "Capacity Utilisation (CUF)"],
        datasets: [{
            label: "Performance (%)",
            data: [
                percentageValue(avgPR),
                percentageValue(avgCUF)
            ],
            backgroundColor: ["#4285ff", "#a78bfa"],
            borderRadius: 7
        }]
    });
}



function renderOverviewTable(master, generation, performance) {
    const body = getElement("plantTableBody");
    if (!body) return;

    const generationGroups = groupByPlant(generation);
    const performanceGroups = groupByPlant(getLatestDateRows(performance));

    body.innerHTML = master.map(plant => {
        const name = plantName(plant);
        const gen = generationGroups[name] || [];
        const perf = performanceGroups[name]?.[0] || {};

        const budget = sum(gen, "Bud Gen (MWh)");
        const actual = sum(gen, "Act Gen (MWh)");

        return `
            <tr>
                <td><strong>${escapeHTML(name)}</strong></td>
                <td>${escapeHTML(getValue(plant, "State") || "—")}</td>
                <td>${escapeHTML(getValue(plant, "Region") || "—")}</td>
                <td>${formatNumber(getValue(plant, "Plant Capacity (MW)"))}</td>
                <td>${formatNumber(budget)}</td>
                <td>${formatNumber(actual)}</td>
                <td>${formatNumber(sum(gen, "Net Generation (MWh)"))}</td>
                <td>${formatNumber(sum(gen, "Grid Export (MWh)"))}</td>
                <td>${formatPercent(getValue(perf, "PA (%)"))}</td>
                <td>${formatPercent(getValue(perf, "GA (%)"))}</td>
                <td>${formatPercent(getValue(perf, "PR (%)"))}</td>
                <td>${formatPercent(getValue(perf, "CUF (%)"))}</td>
                <td>${statusBadge(getValue(plant, "Operational Status"))}</td>
            </tr>
        `;
    }).join("");
}

function renderPortfolio(master, generation, performance) {
    const container = getElement("portfolioGrid", "plantPortfolio", "plantCards");
    if (!container) return;

    const generationGroups = groupByPlant(generation);
    const performanceGroups = groupByPlant(getLatestDateRows(performance));

    const cards = master.map(plant => {
        const name = plantName(plant);
        const gen = generationGroups[name] || [];
        const perf = performanceGroups[name]?.[0] || {};

        const budget = sum(gen, "Bud Gen (MWh)");
        const actual = sum(gen, "Act Gen (MWh)");
        const difference = actual - budget;
        const change = budget ? (difference / budget) * 100 : 0;

        const positive = difference >= 0;

        return {
            name,
            state: getValue(plant, "State") || "",
            capacity: number(getValue(plant, "Plant Capacity (MW)")),
            actual,
            change,
            pr: percentageValue(getValue(perf, "PR (%)")),
            pa: percentageValue(getValue(perf, "PA (%)")),
            positive
        };
    }).sort((a, b) => b.pr - a.pr);

    container.innerHTML = cards.map(card => `
        <article class="portfolio-card">
            <div style="display:flex;justify-content:space-between;gap:10px;align-items:center">
                <div>
                    <h3>${escapeHTML(card.name)}</h3>
                    <p>${escapeHTML(card.state)} · ${formatNumber(card.capacity)} MW</p>
                </div>
                <strong class="${card.positive ? "trend-positive" : "trend-negative"}">
                    ${card.positive ? "▲" : "▼"} ${formatNumber(Math.abs(card.change))}%
                </strong>
            </div>
            <div class="portfolio-metrics">
                <div>
                    <span>Actual Generation</span>
                    <strong>${formatCompact(card.actual)}</strong>
                    <span>MWh</span>
                </div>
                <div>
                    <span>PR</span>
                    <strong>${formatNumber(card.pr)}%</strong>
                </div>
                <div>
                    <span>PA</span>
                    <strong>${formatNumber(card.pa)}%</strong>
                </div>
            </div>
        </article>
    `).join("");
}

function renderPlantHeatmap(master, performance, generation) {
    const container = document.getElementById("plantHeatmap");
    if (!container) return;

    const latestPerformance = groupByPlant(
        getLatestDateRows(performance)
    );

    const generationGroups = groupByPlant(generation);

    const getStatus = (value, good, warning) => {
        if (value >= good) return "good";
        if (value >= warning) return "warning";
        return "poor";
    };

    const cell = (value, status, suffix = "%") => `
        <td>
            <span class="heatmap-cell ${status}">
                ${formatNumber(value)}${suffix}
            </span>
        </td>
    `;

    const rows = master.map(plant => {
        const name = plantName(plant);
        const perf = latestPerformance[name]?.[0] || {};
        const gen = generationGroups[name] || [];

        const pa = percentageValue(getValue(perf, "PA (%)"));
        const ga = percentageValue(getValue(perf, "GA (%)"));
        const pr = percentageValue(getValue(perf, "PR (%)"));
        const cuf = percentageValue(getValue(perf, "CUF (%)"));

        const budget = sum(gen, "Bud Gen (MWh)");
        const actual = sum(gen, "Act Gen (MWh)");
        const variance = budget
            ? ((actual - budget) / budget) * 100
            : 0;

        return {
            name,
            pa,
            ga,
            pr,
            cuf,
            variance
        };
    }).sort((a, b) => b.pr - a.pr);

    container.innerHTML = `
        <div class="heatmap-table-wrap">
            <table class="heatmap-table">
                <thead>
                    <tr>
                        <th>Plant</th>
                        <th>Plant Availability</th>
                        <th>Grid Availability</th>
                        <th>Performance Ratio</th>
                        <th>Capacity Utilisation</th>
                        <th>Generation Variance</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(row => `
                        <tr>
                            <td class="heatmap-plant">${row.name}</td>
                            ${cell(row.pa, getStatus(row.pa, 98, 95))}
                            ${cell(row.ga, getStatus(row.ga, 98, 95))}
                            ${cell(row.pr, getStatus(row.pr, 85, 75))}
                            ${cell(row.cuf, getStatus(row.cuf, 22, 18))}
                            ${cell(
                                row.variance,
                                row.variance >= 0 ? "good" :
                                row.variance >= -5 ? "warning" : "poor",
                                "%"
                            )}
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `;
}

function renderTicker(metrics) {
    const container = getElement("tickerTrack", "tickerContent");
    if (!container) return;

    const items = [
        ["PLANTS", metrics.plants],
        ["ACTUAL GENERATION", `${formatCompact(metrics.actual)} MWh`],
        ["BUDGET GENERATION", `${formatCompact(metrics.budget)} MWh`],
        ["VARIANCE", `${formatCompact(metrics.variance)} MWh`],
        ["GRID EXPORT", `${formatCompact(metrics.exportValue)} MWh`],
        ["AVERAGE PR", `${formatNumber(metrics.avgPR)}%`]
    ];

    const markup = items.map(([label, value]) =>
        `<span class="ticker-item">${label}<strong>${escapeHTML(value)}</strong></span>`
    ).join("");

    container.innerHTML = markup + markup;
}

function statusBadge(value) {
    const status = String(value || "Unknown");
    const lower = status.toLowerCase();

    let className = "status";

    if (lower.includes("maint")) className += " maintenance";
    else if (lower.includes("offline") || lower.includes("inactive")) className += " offline";

    return `<span class="${className}">${escapeHTML(status)}</span>`;
}


/* ==========================================================
   7. GENERATION & PERFORMANCE PAGE
========================================================== */



function renderGenerationPage() {
    const generation = getFilteredGeneration();
    const performance = getFilteredPerformance();

    const latestPerformance = getLatestDateRows(performance);

    const budget = sum(generation, "Bud Gen (MWh)");
    const actual = sum(generation, "Act Gen (MWh)");
    const net = sum(generation, "Net Generation (MWh)");
    const exportValue = sum(generation, "Grid Export (MWh)");
    const variance = actual - budget;

    // Generation KPIs
    updateKPI("genBudget", budget);
    updateKPI("genActual", actual);
    updateKPI("genNet", net);
    updateKPI("genExport", exportValue);
    updateKPI("genVariance", variance);

    updateKPI(
        "genYield",
        average(generation, "Specific Yield (kWh/kWp)")
    );

    updateKPI(
        "genIrradiation",
        average(generation, "Irradiation (kWh/m²)")
    );

    updateKPI(
        "genAmbient",
        average(generation, "Ambient Temperature (°C)")
    );

    updateKPI(
        "genModule",
        average(generation, "Module Temperature (°C)")
    );

    // Performance KPIs
    updateKPI(
        "genAvailability",
        percentageValue(average(latestPerformance, "PA (%)")),
        2, "%"
    );

    updateKPI(
        "genGA",
        percentageValue(average(latestPerformance, "GA (%)")),
        2, "%"
    );

    updateKPI(
        "genPR",
        percentageValue(average(latestPerformance, "PR (%)")),
        2, "%"
    );

    updateKPI(
        "genCUF",
        percentageValue(average(latestPerformance, "CUF (%)")),
        2, "%"
    );

    updateKPI(
        "genEP",
        average(latestPerformance, "EP")
    );

    updateKPI(
        "genInverter",
        percentageValue(average(latestPerformance, "Inverter Availability (%)")),
        2, "%"
    );

    updateKPI(
        "genDowntime",
        average(latestPerformance, "Downtime (Hours)")
    );

    renderGenerationCharts(generation, performance);
}



function renderGenerationCharts(generation, performance) {
    const daily = {};

    generation.forEach(row => {
        const date = dateKey(getValue(row, "Date"));
        if (!date) return;

        if (!daily[date]) daily[date] = {
            budget: 0,
            actual: 0,
            net: 0,
            exportValue: 0
        };

        daily[date].budget += number(getValue(row, "Bud Gen (MWh)"));
        daily[date].actual += number(getValue(row, "Act Gen (MWh)"));
        daily[date].net += number(getValue(row, "Net Generation (MWh)"));
        daily[date].exportValue += number(getValue(row, "Grid Export (MWh)"));
    });

    const dates = Object.keys(daily).sort();
    const labels = dates.map(date => displayDate(date));

    createChart("generationTrendChart", "line", {
        labels,
        datasets: [
            lineDataset("Budget", dates.map(d => daily[d].budget), "#4285ff"),
            lineDataset("Actual", dates.map(d => daily[d].actual), "#32d5f4", true)
        ]
    });

    const plantBudget = aggregateByPlant(generation, "Bud Gen (MWh)");
    const plantActual = aggregateByPlant(generation, "Act Gen (MWh)");

    const names = [...new Set([
        ...plantBudget.map(x => x.name),
        ...plantActual.map(x => x.name)
    ])];

    const budgetMap = Object.fromEntries(plantBudget.map(x => [x.name, x.value]));
    const actualMap = Object.fromEntries(plantActual.map(x => [x.name, x.value]));

    createChart("generationComparisonChart", "bar", {
        labels: names,
        datasets: [
            barDataset("Budget", names.map(name => budgetMap[name] || 0), "#4285ff"),
            barDataset("Actual", names.map(name => actualMap[name] || 0), "#32d5f4")
        ]
    }, {
        scales: {
            x: { ticks: { color: "#8da3bd", maxRotation: 65, minRotation: 30 } }
        }
    });

    createChart("netExportChart", "line", {
        labels,
        datasets: [
            lineDataset("Net Generation", dates.map(d => daily[d].net), "#31d69a"),
            lineDataset("Grid Export", dates.map(d => daily[d].exportValue), "#a78bfa")
        ]
    });

    createChart("yieldIrradiationChart", "scatter", {
        datasets: [{
            label: "Specific Yield vs Irradiation",
            data: generation.map(row => ({
                x: number(getValue(row, "Irradiation (kWh/m²)")),
                y: number(getValue(row, "Specific Yield (kWh/kWp)"))
            })),
            backgroundColor: "#32d5f4"
        }]
    }, {
        scales: {
            x: { title: { display: true, text: "Irradiation (kWh/m²)", color: "#8da3bd" } },
            y: { title: { display: true, text: "Specific Yield (kWh/kWp)", color: "#8da3bd" } }
        }
    });

    createChart("temperatureChart", "line", {
        labels,
        datasets: [
            lineDataset("Ambient Temperature", dates.map(d => {
                const rows = generation.filter(row => dateKey(getValue(row, "Date")) === d);
                return average(rows, "Ambient Temperature (°C)");
            }), "#4285ff"),
            lineDataset("Module Temperature", dates.map(d => {
                const rows = generation.filter(row => dateKey(getValue(row, "Date")) === d);
                return average(rows, "Module Temperature (°C)");
            }), "#ff9f43")
        ]
    });

    const latest = getLatestDateRows(performance);
    const plantRows = groupByPlant(latest);

    const performanceNames = Object.keys(plantRows);

    const ranking = latest.map(row => ({
        name: plantName(row),
        value: percentageValue(getValue(row, "PR (%)"))
    })).sort((a, b) => b.value - a.value);

    createChart("performanceRankingChart", "bar", {
        labels: ranking.map(x => x.name),
        datasets: [barDataset("PR (%)", ranking.map(x => x.value), "#31d69a")]
    }, {
        indexAxis: "y",
        plugins: { legend: { display: false } }
    });
}


function renderGenerationTable(generation, performance) {
    const body = getElement("performanceTableBody");
    if (!body) return;

    const performanceGroups = groupByPlant(performance);
    const generationGroups = groupByPlant(generation);

    // Get only the latest two dates for every plant
    const selectedRows = [];

    Object.keys(generationGroups).forEach(name => {
        const latestDates = [...new Set(
            generationGroups[name]
                .map(row => dateKey(getValue(row, "Date")))
                .filter(Boolean)
        )].sort().reverse().slice(0, 2);

        latestDates.forEach(date => {
            const row = generationGroups[name].find(
                item => dateKey(getValue(item, "Date")) === date
            );

            if (row) selectedRows.push(row);
        });
    });

    // Newest date first, then plant name
    selectedRows.sort((a, b) => {
        const dateCompare = dateKey(getValue(b, "Date"))
            .localeCompare(dateKey(getValue(a, "Date")));

        return dateCompare || plantName(a).localeCompare(plantName(b));
    });

    body.innerHTML = selectedRows.map(row => {
        const name = plantName(row);
        const date = dateKey(getValue(row, "Date"));

        const perf = (performanceGroups[name] || []).find(
            p => dateKey(getValue(p, "Date")) === date
        ) || {};

        return `
            <tr>
                <td>${escapeHTML(name)}</td>
                <td>${displayDate(getValue(row, "Date"))}</td>
                <td>${formatNumber(getValue(row, "Bud Gen (MWh)"))}</td>
                <td>${formatNumber(getValue(row, "Act Gen (MWh)"))}</td>
                <td>${formatNumber(getValue(row, "Net Generation (MWh)"))}</td>
                <td>${formatNumber(getValue(row, "Grid Export (MWh)"))}</td>
                <td>${formatNumber(getValue(row, "Specific Yield (kWh/kWp)"))}</td>
                <td>${formatNumber(getValue(row, "Irradiation (kWh/m²)"))}</td>
                <td>${formatNumber(getValue(row, "Ambient Temperature (°C)"))}</td>
                <td>${formatNumber(getValue(row, "Module Temperature (°C)"))}</td>
                <td>${formatPercent(getValue(perf, "PA (%)"))}</td>
                <td>${formatPercent(getValue(perf, "GA (%)"))}</td>
                <td>${formatPercent(getValue(perf, "PR (%)"))}</td>
                <td>${formatPercent(getValue(perf, "CUF (%)"))}</td>
                <td>${formatNumber(getValue(perf, "EP"))}</td>
                <td>${formatPercent(getValue(perf, "Inverter Availability (%)"))}</td>
                <td>${formatNumber(getValue(perf, "Downtime (Hours)"))}</td>
            </tr>
        `;
    }).join("");
}



/* ==========================================================
   8. PLANT OPERATIONS & LOSS ANALYSIS
========================================================== */

function renderOperationsPage() {
    const master = getFilteredMaster();
    const performance = getLatestDateRows(getFilteredPerformance());
    const losses = getFilteredLosses();

    const operational = master.filter(row =>
        String(getValue(row, "Operational Status") || "").toLowerCase().includes("operat")
    );

    const maintenance = master.filter(row =>
        String(getValue(row, "Operational Status") || "").toLowerCase().includes("maint")
    );

    updateKPI("opsTotalPlants", master.length, 0);
    updateKPI("opsOperational", operational.length, 0);
    updateKPI("opsMaintenance", maintenance.length, 0);
    // Plant Availability
updateKPI("opsPA", percentageValue(average(performance, "PA (%)")), 2, "%");

    updateKPI("opsDowntime", sum(getFilteredPerformance(), "Downtime (Hours)"));
    // Inverter Availability
updateKPI("opsInverter", percentageValue(average(performance, "Inverter Availability (%)")), 2, "%");
    updateKPI("opsGA", percentageValue(average(performance, "GA (%)")), 2, "%");

    const totalLoss = sum(losses, "Total Loss (MWh)");
const gridCurtailment = sum(losses, "Grid Curtailment (MWh)");

updateKPI("opsTotalLoss", totalLoss);
updateKPI("opsGridLoss", gridCurtailment);

    renderOperationsCharts(master, performance, losses);
    renderOperationsTable(master, performance, losses);
}

function renderOperationsCharts(master, performance, losses) {
    const lossFields = [
        ["Soiling Loss", "Soiling Loss (MWh)"],
        ["Temperature Loss", "Temperature Loss (MWh)"],
        ["Shading Loss", "Shading Loss (MWh)"],
        ["Inverter Loss", "Inverter Loss (MWh)"],
        ["Grid Curtailment", "Grid Curtailment (MWh)"],
        ["Equipment Failure", "Equipment Failure Loss (MWh)"]
    ];

    const lossValues = lossFields.map(([, field]) => sum(losses, field));

    createChart("lossBreakdownChart", "doughnut", {
        labels: lossFields.map(([label]) => label),
        datasets: [{
            data: lossValues,
            backgroundColor: [
                "#32d5f4", "#4285ff", "#a78bfa",
                "#f4c75e", "#ff8a65", "#ff6b78"
            ],
            borderWidth: 0
        }]
    }, doughnutOptions());

    const plantLosses = aggregateByPlant(losses, "Total Loss (MWh)")
        .sort((a, b) => b.value - a.value);

    createChart("plantLossChart", "bar", {
        labels: plantLosses.map(x => x.name),
        datasets: [barDataset("Total Loss (MWh)", plantLosses.map(x => x.value), "#ff8a65")]
    }, {
        indexAxis: "y",
        plugins: { legend: { display: false } }
    });

    
// LOSS CATEGORY BY COMPOSITION
createChart("lossCompositionChart", "doughnut", {
    labels: lossFields.map(([label]) => label),
    datasets: [{
        data: lossValues,
        backgroundColor: [
            "#32d5f4",
            "#4285ff",
            "#a78bfa",
            "#f4c75e",
            "#ff8a65",
            "#ff6b78"
        ],
        borderWidth: 0
    }]
}, doughnutOptions());

// LOSS CATEGORY BY PLANT
const lossGroups = groupByPlant(losses);
const lossPlantNames = Object.keys(lossGroups);

const lossColors = [
    "#32d5f4",
    "#4285ff",
    "#a78bfa",
    "#f4c75e",
    "#ff8a65",
    "#ff6b78"
];

createChart("lossCategoryPlantChart", "bar", {
    labels: lossPlantNames,
    datasets: lossFields.map(([label, field], index) =>
        barDataset(
            label,
            lossPlantNames.map(name =>
                sum(lossGroups[name], field)
            ),
            lossColors[index]
        )
    )
}, {
    indexAxis: "y",
    scales: {
        x: {
            stacked: true,
            title: {
                display: true,
                text: "Loss (MWh)"
            }
        },
        y: {
            stacked: true
        }
    },
    plugins: {
        legend: {
            display: true,
            position: "bottom"
        }
    }
});


    const performanceGroups = groupByPlant(performance);
    const names = Object.keys(performanceGroups);

    createChart("downtimeChart", "bar", {
        labels: names,
        datasets: [barDataset("Downtime (Hours)", names.map(name =>
            sum(performanceGroups[name], "Downtime (Hours)")
        ), "#ff6b78")]
    }, {
        indexAxis: "y",
        plugins: { legend: { display: false } }
    });

    createChart("inverterAvailabilityChart", "bar", {
        labels: names,
        datasets: [barDataset("Inverter Availability (%)", names.map(name =>
            percentageValue(getValue(performanceGroups[name][0], "Inverter Availability (%)"))
        ), "#31d69a")]
    }, {
        indexAxis: "y",
        plugins: { legend: { display: false } }
    });

    const statuses = {};

    master.forEach(plant => {
        const status = getValue(plant, "Operational Status") || "Unknown";
        statuses[status] = (statuses[status] || 0) + 1;
    });

    createChart("operationsStatusChart", "doughnut", {
        labels: Object.keys(statuses),
        datasets: [{
            data: Object.values(statuses),
            backgroundColor: ["#31d69a", "#f4c75e", "#ff6b78", "#4285ff"],
            borderWidth: 0
        }]
    }, doughnutOptions());
}

function renderOperationsTable(master, performance, losses) {
    const body = getElement("operationsTableBody");
    if (!body) return;

    const performanceGroups = groupByPlant(performance);
    const lossGroups = groupByPlant(losses);

    body.innerHTML = master.map(plant => {
        const name = plantName(plant);
        const perf = performanceGroups[name]?.[0] || {};
        const lossRows = lossGroups[name] || [];

        return `
            <tr>
                <td><strong>${escapeHTML(name)}</strong></td>
                <td>${escapeHTML(getValue(plant, "State") || "—")}</td>
                <td>${escapeHTML(getValue(plant, "Region") || "—")}</td>
                <td>${escapeHTML(getValue(plant, "Zone") || "—")}</td>
                <td>${formatNumber(getValue(plant, "Plant Capacity (MW)"))}</td>
                <td>${formatNumber(getValue(plant, "DC Capacity (MWp)"))}</td>
                <td>${formatNumber(getValue(plant, "AC Capacity (MW)"))}</td>
                <td>${displayDate(getValue(plant, "Commissioning Date"))}</td>
                <td>${escapeHTML(getValue(plant, "Plant Manager") || "—")}</td>
                <td>${statusBadge(getValue(plant, "Operational Status"))}</td>
                <td>${formatPercent(getValue(perf, "Inverter Availability (%)"))}</td>
                <td>${formatNumber(getValue(perf, "Downtime (Hours)"))}</td>
                <td>${formatPercent(getValue(perf, "PA (%)"))}</td>
                <td>${formatPercent(getValue(perf, "GA (%)"))}</td>
                <td>${formatNumber(sum(lossRows, "Soiling Loss (MWh)"))}</td>
                <td>${formatNumber(sum(lossRows, "Temperature Loss (MWh)"))}</td>
                <td>${formatNumber(sum(lossRows, "Shading Loss (MWh)"))}</td>
                <td>${formatNumber(sum(lossRows, "Inverter Loss (MWh)"))}</td>
                <td>${formatNumber(sum(lossRows, "Grid Curtailment"))}</td>
                <td>${formatNumber(sum(lossRows, "Equipment Failure Loss (MWh)"))}</td>
                <td>${formatNumber(sum(lossRows, "Total Loss (MWh)"))}</td>
            </tr>
        `;
    }).join("");
}


/* ==========================================================
   9. REPORTS PAGE
========================================================== */

function renderReports() {
    const body = getElement("reportTableBody");
    if (!body) return;

    const master = getFilteredMaster();
    const generation = getFilteredGeneration();
    const performance = getLatestDateRows(getFilteredPerformance());

    const generationGroups = groupByPlant(generation);
    const performanceGroups = groupByPlant(performance);

    body.innerHTML = master.map(plant => {
        const name = plantName(plant);
        const gen = generationGroups[name] || [];
        const perf = performanceGroups[name]?.[0] || {};

        return `
            <tr>
                <td>${escapeHTML(name)}</td>
                <td>${escapeHTML(getValue(plant, "State") || "—")}</td>
                <td>${formatNumber(getValue(plant, "Plant Capacity (MW)"))}</td>
                <td>${formatNumber(sum(gen, "Act Gen (MWh)"))}</td>
                <td>${formatNumber(sum(gen, "Bud Gen (MWh)"))}</td>
                <td>${formatPercent(getValue(perf, "PR (%)"))}</td>
                <td>${formatPercent(getValue(perf, "PA (%)"))}</td>
                <td>${escapeHTML(getValue(plant, "Operational Status") || "—")}</td>
            </tr>
        `;
    }).join("");
}

function exportPlantReport() {
    const master = getFilteredMaster();
    const generation = getFilteredGeneration();
    const performance = getLatestDateRows(getFilteredPerformance());
    const losses = getFilteredLosses();

    const generationGroups = groupByPlant(generation);
    const performanceGroups = groupByPlant(performance);
    const lossGroups = groupByPlant(losses);

    const headers = [
        "Plant Name", "State", "Region", "Zone",
        "Plant Capacity (MW)", "DC Capacity (MWp)", "AC Capacity (MW)",
        "Commissioning Date", "Plant Manager", "Operational Status",
        "Budget Generation (MWh)", "Actual Generation (MWh)",
        "Net Generation (MWh)", "Grid Export (MWh)",
        "PA (%)", "GA (%)", "PR (%)", "CUF (%)",
        "EP", "Inverter Availability (%)", "Downtime (Hours)",
        "Soiling Loss (MWh)", "Temperature Loss (MWh)",
        "Shading Loss (MWh)", "Inverter Loss (MWh)",
        "Grid Curtailment", "Equipment Failure Loss (MWh)",
        "Total Loss (MWh)"
    ];

    const rows = master.map(plant => {
        const name = plantName(plant);
        const gen = generationGroups[name] || [];
        const perf = performanceGroups[name]?.[0] || {};
        const loss = lossGroups[name] || [];

        return [
            name,
            getValue(plant, "State"),
            getValue(plant, "Region"),
            getValue(plant, "Zone"),
            getValue(plant, "Plant Capacity (MW)"),
            getValue(plant, "DC Capacity (MWp)"),
            getValue(plant, "AC Capacity (MW)"),
            displayDate(getValue(plant, "Commissioning Date")),
            getValue(plant, "Plant Manager"),
            getValue(plant, "Operational Status"),
            sum(gen, "Bud Gen (MWh)"),
            sum(gen, "Act Gen (MWh)"),
            sum(gen, "Net Generation (MWh)"),
            sum(gen, "Grid Export (MWh)"),
            percentageValue(getValue(perf, "PA (%)")),
            percentageValue(getValue(perf, "GA (%)")),
            percentageValue(getValue(perf, "PR (%)")),
            percentageValue(getValue(perf, "CUF (%)")),
            getValue(perf, "EP"),
            percentageValue(getValue(perf, "Inverter Availability (%)")),
            sum(perf ? [perf] : [], "Downtime (Hours)"),
            sum(loss, "Soiling Loss (MWh)"),
            sum(loss, "Temperature Loss (MWh)"),
            sum(loss, "Shading Loss (MWh)"),
            sum(loss, "Inverter Loss (MWh)"),
            sum(loss, "Grid Curtailment"),
            sum(loss, "Equipment Failure Loss (MWh)"),
            sum(loss, "Total Loss (MWh)")
        ];
    });

    const csv = [headers, ...rows].map(row =>
        row.map(value => {
            const safe = String(value ?? "").replace(/"/g, '""');
            return `"${safe}"`;
        }).join(",")
    ).join("\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "azure-power-solar-plant-report.csv";
    link.click();

    URL.revokeObjectURL(url);
}


/* ==========================================================
   10. FILTER CONTROLS
========================================================== */

function populateFilterOptions() {
    const regions = [...new Set(
        plantMasterData.map(row => getValue(row, "Region")).filter(Boolean)
    )].sort();

    const states = [...new Set(
        plantMasterData.map(row => getValue(row, "State")).filter(Boolean)
    )].sort();

    const plants = [...new Set(plantMasterData.map(plantName).filter(Boolean))].sort();

    fillSelect("regionSelector", regions, "All Regions");
    fillSelect("stateSelector", states, "All States");
    fillSelect("plantSelector", plants, "All Plants");
}

function fillSelect(id, values, firstLabel) {
    const select = getElement(id);
    if (!select) return;

    const currentValue = select.value || "all";

    select.innerHTML = `
        <option value="all">${firstLabel}</option>
        ${values.map(value =>
            `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`
        ).join("")}
    `;

    if (values.includes(currentValue)) {
        select.value = currentValue;
    }
}

function setupFilters() {
    const region = getElement("regionSelector");
    const state = getElement("stateSelector");
    const plant = getElement("plantSelector");
    const search = getElement("plantSearch");

    if (region) {
        region.addEventListener("change", event => {
            selectedRegion = event.target.value;
            renderCurrentPage();
        });
    }

    if (state) {
        state.addEventListener("change", event => {
            selectedState = event.target.value;
            renderCurrentPage();
        });
    }

    if (plant) {
        plant.addEventListener("change", event => {
            selectedPlant = event.target.value;
            renderCurrentPage();
        });
    }

    if (search) {
        search.addEventListener("input", event => {
            searchText = event.target.value.trim();
            renderCurrentPage();
        });
    }

    const clear = getElement("clearFilters");

    if (clear) {
        clear.addEventListener("click", () => {
            selectedRegion = "all";
            selectedState = "all";
            selectedPlant = "all";
            searchText = "";
            selectedStartDate = "";
            selectedEndDate = "";

            if (region) region.value = "all";
            if (state) state.value = "all";
            if (plant) plant.value = "all";
            if (search) search.value = "";

            const start = getElement("startDate");
            const end = getElement("endDate");

            if (start) start.value = "";
            if (end) end.value = "";

            renderCurrentPage();
        });
    }

    const applyDate = getElement("applyDateFilter");

    if (applyDate) {
        applyDate.addEventListener("click", () => {
            selectedStartDate = getElement("startDate")?.value || "";
            selectedEndDate = getElement("endDate")?.value || "";

            if (selectedStartDate && selectedEndDate &&
                selectedStartDate > selectedEndDate) {
                alert("Start date cannot be later than end date.");
                return;
            }

            renderCurrentPage();
        });
    }

    const exportButton = getElement("exportPlantReport");

    if (exportButton) {
        exportButton.addEventListener("click", exportPlantReport);
    }
}


/* ==========================================================
   11. PAGE NAVIGATION
========================================================== */

function setupNavigation() {
    const navLinks = $$("[data-page]");

    navLinks.forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();

            const page = link.dataset.page;
            if (!page) return;

            showPage(page);
        });
    });
}



function showPage(page) {
    selectedPage = page;

    // Hide all page sections
    $$(".content-page").forEach(section => {
        section.classList.remove("active");
    });

    // Activate the selected page section
    const target = document.getElementById(page);

    if (target) {
        target.classList.add("active");
    }

    // Update sidebar navigation
    $$("[data-page]").forEach(link => {
        link.classList.toggle("active", link.dataset.page === page);
    });

    // Render the selected page using already-loaded Excel data
    renderCurrentPage();
}



function renderCurrentPage() {
    if (selectedPage === "overview" || selectedPage === "dashboardContent") {
        renderOverview();
    } else if (selectedPage === "generation") {
        renderGenerationPage();
    } else if (selectedPage === "operations") {
        renderOperationsPage();
    } else if (selectedPage === "reports") {
        renderReports();
    }
}


/* ==========================================================
   12. DATA LOADING
========================================================== */

async function loadExcelData() {
    try {
        setText("dataStatus", "Loading Excel data...");

        const response = await fetch(API_URL, {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(`Server returned HTTP ${response.status}`);
        }

        const data = await response.json();

        const sheets = data.sheets || data;

plantMasterData = sheets.Plant_Master || [];
dailyGenerationData = sheets.Daily_Generation || [];
performanceData = sheets.Plant_Performance || [];
generationLossData = sheets.Generation_Losses || [];

console.log("EXCEL DATA MAPPED:", {
    plants: plantMasterData.length,
    generation: dailyGenerationData.length,
    performance: performanceData.length,
    losses: generationLossData.length
});

        if (data.status === "ERROR") {
            throw new Error(data.message || "Unable to read Excel workbook");
        }

        if (!plantMasterData.length) {
            throw new Error("Plant master worksheet contains no records.");
        }

        lastLoadedAt = new Date();

        populateFilterOptions();
        renderCurrentPage();
        updateLastLoaded();

        setText("dataStatus", "Excel data loaded successfully");

        console.log("SOLAR DASHBOARD DATA LOADED");
        console.log("Plant Master:", plantMasterData.length);
        console.log("Daily Generation:", dailyGenerationData.length);
        console.log("Plant Performance:", performanceData.length);
        console.log("Generation Losses:", generationLossData.length);

        // Useful for browser-console validation.
        window.dashboardDebug = {
            plants: plantMasterData,
            plantMasterData,
            dailyGenerationData,
            performanceData,
            generationLossData,
            getFilteredMaster,
            getFilteredGeneration,
            getFilteredPerformance,
            getFilteredLosses,
            renderCurrentPage
        };

    } catch (error) {
        console.error("Dashboard data loading error:", error);

        setText("dataStatus", "Data loading failed");

        const message = `
            <div class="error-message">
                <strong>Unable to load dashboard data.</strong>
                <p>${escapeHTML(error.message)}</p>
                <p>Check that the backend server is running and the Excel workbook is available.</p>
            </div>
        `;

        const container = getElement("dashboardContent");
        if (container) {
            const existing = getElement("dashboardError");
            if (existing) {
                existing.innerHTML = message;
            } else {
                const errorBox = document.createElement("div");
                errorBox.id = "dashboardError";
                errorBox.innerHTML = message;
                container.prepend(errorBox);
            }
        }
    }
}

function updateLastLoaded() {
    if (!lastLoadedAt) return;

    const time = lastLoadedAt.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });

    setText(
        ["lastUpdated", "lastLoaded", "lastRefreshTime", "lastDataLoad"],
        time
    );

    // Fallback: update the existing Waiting for data label.
    document.querySelectorAll("body *").forEach(element => {
        if (
            element.children.length === 0 &&
            element.textContent.trim() === "Waiting for data"
        ) {
            element.textContent = time;
        }
    });
}


/* ==========================================================
   13. REFRESH CONTROL
========================================================== */

function setupRefresh() {
    const refreshButton = getElement("refreshDashboard", "refreshData");

    if (refreshButton) {
        refreshButton.addEventListener("click", async () => {
            refreshButton.disabled = true;
            await loadExcelData();
            refreshButton.disabled = false;
        });
    }
}


/* ==========================================================
   14. INITIALIZATION
========================================================== */

document.addEventListener("DOMContentLoaded", async () => {
    setupNavigation();
    setupFilters();
    setupRefresh();

    await loadExcelData();

    console.log("Solar Plant Monitoring Dashboard initialized.");
});
