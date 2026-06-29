import fs from "node:fs/promises";

type SmokeExportReport = Record<string, unknown> & {
	success?: unknown;
	error?: unknown;
};

export async function readApiExportReport(outputPath: string): Promise<SmokeExportReport | null> {
	const reportPath = `${outputPath}.report.json`;
	const content = await fs.readFile(reportPath, "utf-8").catch(() => null);
	if (!content) {
		return null;
	}

	try {
		const parsed = JSON.parse(content) as unknown;
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return null;
		}
		return parsed as SmokeExportReport;
	} catch {
		return null;
	}
}

export async function getApiSmokeExportResult({
	outputPath,
	readReport = readApiExportReport,
}: {
	outputPath: string;
	readReport?: (outputPath: string) => Promise<SmokeExportReport | null>;
}) {
	const report = await readReport(outputPath);
	if (report?.success === false) {
		throw new Error(typeof report.error === "string" ? report.error : "API export failed");
	}
	if (report?.success !== true) {
		throw new Error("API export did not write a success report");
	}

	return {
		success: true,
		outputPath: typeof report.outputPath === "string" ? report.outputPath : outputPath,
		report,
	};
}
