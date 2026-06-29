import { describe, expect, it } from "vitest";

import { getApiSmokeExportResult } from "./exportResult";

describe("getApiSmokeExportResult", () => {
	it("returns the API export result when the report confirms success", async () => {
		await expect(
			getApiSmokeExportResult({
				outputPath: "/tmp/export.mp4",
				readReport: async () => ({
					success: true,
					outputPath: "/tmp/export.mp4",
					phase: "saved",
				}),
			}),
		).resolves.toEqual({
			success: true,
			outputPath: "/tmp/export.mp4",
			report: {
				success: true,
				outputPath: "/tmp/export.mp4",
				phase: "saved",
			},
		});
	});

	it("rejects failed smoke export reports", async () => {
		await expect(
			getApiSmokeExportResult({
				outputPath: "/tmp/export.mp4",
				readReport: async () => ({
					success: false,
					error: "disk full",
				}),
			}),
		).rejects.toThrow("disk full");
	});

	it("rejects missing smoke export reports", async () => {
		await expect(
			getApiSmokeExportResult({
				outputPath: "/tmp/export.mp4",
				readReport: async () => null,
			}),
		).rejects.toThrow(/did not write a success report/);
	});

	it("rejects reports that do not explicitly indicate success", async () => {
		await expect(
			getApiSmokeExportResult({
				outputPath: "/tmp/export.mp4",
				readReport: async () => ({ phase: "saved" }),
			}),
		).rejects.toThrow(/did not write a success report/);
	});
});
