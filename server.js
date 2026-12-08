
const express = require("express");
const path = require("path");
const fs = require("fs");
const ExcelJS = require("exceljs");
const client = require("prom-client");

const app = express();
const PORT = 3000;

const excelFilePath = path.join(
    __dirname,
    "data",
    "solar-plant-data.xlsx"
);

// =====================================
// PROMETHEUS CONFIGURATION
// =====================================

// Create metrics registry
const register = new client.Registry();

// Collect default Node.js metrics
client.collectDefaultMetrics({
    register: register
});

// Count HTTP requests
const httpRequestsTotal = new client.Counter({
    name: "http_requests_total",
    help: "Total number of HTTP requests",
    labelNames: ["method", "route", "status_code"],
    registers: [register]
});

// Measure HTTP response time
const httpRequestDuration = new client.Histogram({
    name: "http_request_duration_seconds",
    help: "Duration of HTTP requests in seconds",
    labelNames: ["method", "route", "status_code"],
    registers: [register],
    buckets: [0.1, 0.5, 1, 2, 5]
});

// =====================================
// EXPRESS MIDDLEWARE
// =====================================

app.use(express.json());

// Collect HTTP request metrics
app.use((req, res, next) => {
    const start = process.hrtime.bigint();

    res.on("finish", () => {

        // Don't count Prometheus scrapes as normal app requests
        if (req.path === "/metrics") return;

        const duration =
            Number(process.hrtime.bigint() - start) / 1e9;

        const route = req.route
            ? req.baseUrl + req.route.path
            : (req.path.startsWith("/api/") ? req.path : "/static");

        const labels = {
            method: req.method,
            route: route,
            status_code: res.statusCode
        };

        httpRequestsTotal.inc(labels);
        httpRequestDuration.observe(labels, duration);
    });

    next();
});

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// =====================================
// PROMETHEUS METRICS ENDPOINT
// =====================================

app.get("/metrics", async (req, res) => {
    try {
        res.set("Content-Type", register.contentType);
        res.end(await register.metrics());
    } catch (error) {
        console.error("Metrics error:", error);
        res.status(500).end("Unable to generate metrics");
    }
});

// =====================================
// EXCEL CONFIGURATION
// =====================================

const sheetNames = {
    PLANT_MASTER: "Plant_Master",
    DAILY_GENERATION: "Daily_Generation",
    PLANT_PERFORMANCE: "Plant_Performance",
    GENERATION_LOSSES: "Generation_Losses"
};

// Convert Excel values into JavaScript values
function getCellValue(cell) {
    if (!cell || cell.value === null || cell.value === undefined) {
        return null;
    }

    let value = cell.value;

    // Extract cached formula results
    while (
        value &&
        typeof value === "object" &&
        !(value instanceof Date)
    ) {
        if (Object.prototype.hasOwnProperty.call(value, "result")) {
            value = value.result;
        } else {
            break;
        }
    }

    if (value instanceof Date) {
        return value.toISOString();
    }

    return value;
}

// Read worksheet data
function readWorksheet(worksheet) {
    const headers = [];

    worksheet.getRow(1).eachCell(
        { includeEmpty: true },
        (cell, columnNumber) => {
            headers[columnNumber] = String(
                getCellValue(cell) ?? ""
            ).trim();
        }
    );

    const rows = [];

    worksheet.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;

        const rowData = {};
        let hasData = false;

        headers.forEach((header, columnNumber) => {
            if (!header) return;

            const value = getCellValue(
                row.getCell(columnNumber)
            );

            rowData[header] = value;

            if (value !== null && value !== "") {
                hasData = true;
            }
        });

        if (hasData) {
            rows.push(rowData);
        }
    });

    return rows;
}

// =====================================
// HEALTH CHECK
// =====================================

app.get("/api/health", (req, res) => {
    res.json({
        status: "OK",
        message: "Solar Dashboard backend is running"
    });
});

// =====================================
// EXCEL API
// =====================================

app.get("/api/excel-data", async (req, res) => {
    try {
        if (!fs.existsSync(excelFilePath)) {
            return res.status(404).json({
                status: "ERROR",
                message: "Excel workbook not found."
            });
        }

        const workbook = new ExcelJS.Workbook();

        await workbook.xlsx.readFile(excelFilePath);

        const sheets = {};

        for (const [excelName, frontendName] of Object.entries(sheetNames)) {
            const worksheet = workbook.getWorksheet(excelName);

            if (!worksheet) {
                return res.status(400).json({
                    status: "ERROR",
                    message: `Missing worksheet: ${excelName}`
                });
            }

            sheets[frontendName] = readWorksheet(worksheet);
        }

        res.json({
            status: "OK",
            message: "Excel workbook loaded successfully",
            sheets
        });

    } catch (error) {
        console.error("Excel reading error:", error);

        res.status(500).json({
            status: "ERROR",
            message: "Unable to read Excel workbook",
            details: error.message
        });
    }
});

// =====================================
// START SERVER
// =====================================

app.listen(PORT, () => {
    console.log(
        `Solar Dashboard running at http://localhost:${PORT}`
    );
});
