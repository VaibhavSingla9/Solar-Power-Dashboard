
const express = require("express");
const path = require("path");
const fs = require("fs");
const ExcelJS = require("exceljs");

const app = express();
const PORT = 3000;

const excelFilePath = path.join(
    __dirname,
    "data",
    "solar-plant-data.xlsx"
);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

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

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        status: "OK",
        message: "Solar Dashboard backend is running"
    });
});

// Excel API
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

app.listen(PORT, () => {
    console.log(
        `Solar Dashboard running at http://localhost:${PORT}`
    );
});
