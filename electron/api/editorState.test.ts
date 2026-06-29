import { describe, expect, it } from "vitest";

import {
	normalizeApiCaptionCueListPayload,
	normalizeApiCaptionCuePatchPayload,
	normalizeApiCaptionSettingsPayload,
	normalizeApiZoomRegionListPayload,
	normalizeApiZoomRegionPatchPayload,
	normalizeApiZoomSettingsPayload,
} from "./editorState";

describe("editor state API payload normalization", () => {
	it("normalizes zoom region list payloads", () => {
		expect(
			normalizeApiZoomRegionListPayload({
				zooms: [
					{
						id: "intro",
						startMs: 250,
						endMs: 1250,
						depth: 3,
						focus: { cx: 0.25, cy: 0.75 },
						mode: "manual",
					},
				],
			}),
		).toEqual({
			success: true,
			config: {
				zooms: [
					{
						id: "intro",
						startMs: 250,
						endMs: 1250,
						depth: 3,
						focus: { cx: 0.25, cy: 0.75 },
						mode: "manual",
					},
				],
			},
		});
	});

	it("rejects invalid zooms before they reach the renderer", () => {
		expect(
			normalizeApiZoomRegionListPayload({
				zooms: [
					{
						id: "zoom-1",
						startMs: 0,
						endMs: 1000,
						depth: 2,
						focus: { cx: 0.5, cy: 0.5 },
					},
					{
						id: "zoom-1",
						startMs: 1200,
						endMs: 1800,
						depth: 2,
						focus: { cx: 0.5, cy: 0.5 },
					},
				],
			}),
		).toMatchObject({
			success: false,
			status: 400,
			error: "zooms contains duplicate id zoom-1",
		});

		expect(
			normalizeApiZoomRegionPatchPayload({
				focus: { cx: 1.1, cy: 0.5 },
			}),
		).toMatchObject({
			success: false,
			status: 400,
			error: "focus.cx must be a number from 0 to 1",
		});
	});

	it("normalizes zoom settings patches", () => {
		expect(
			normalizeApiZoomSettingsPayload({
				connectZooms: true,
				zoomSmoothness: 0.75,
				zoomInDurationMs: 500,
				zoomOutDurationMs: 650,
				zoomInEasing: "smooth",
				zoomOutEasing: "glide",
			}),
		).toEqual({
			success: true,
			config: {
				connectZooms: true,
				zoomSmoothness: 0.75,
				zoomInDurationMs: 500,
				zoomOutDurationMs: 650,
				zoomInEasing: "smooth",
				zoomOutEasing: "glide",
			},
		});
	});

	it("normalizes caption cue list and patch payloads", () => {
		expect(
			normalizeApiCaptionCueListPayload({
				captions: [
					{
						id: "caption-1",
						startMs: 0,
						endMs: 900,
						text: "Hello",
						words: [{ text: "Hello", startMs: 0, endMs: 900, leadingSpace: false }],
					},
				],
			}),
		).toMatchObject({
			success: true,
			config: {
				captions: [
					{
						id: "caption-1",
						startMs: 0,
						endMs: 900,
						text: "Hello",
					},
				],
			},
		});

		expect(normalizeApiCaptionCuePatchPayload({ text: "Updated" })).toEqual({
			success: true,
			config: { text: "Updated" },
		});
	});

	it("normalizes caption settings patches", () => {
		expect(
			normalizeApiCaptionSettingsPayload({
				enabled: true,
				language: "en",
				fontSize: 36,
				bottomOffset: 5,
				maxWidth: 70,
				maxRows: 2,
				animationStyle: "rise",
				boxRadius: 12,
				textColor: "#FFFFFF",
				inactiveTextColor: "#AAAAAA",
				backgroundOpacity: 0.5,
			}),
		).toEqual({
			success: true,
			config: {
				enabled: true,
				language: "en",
				fontSize: 36,
				bottomOffset: 5,
				maxWidth: 70,
				maxRows: 2,
				animationStyle: "rise",
				boxRadius: 12,
				textColor: "#FFFFFF",
				inactiveTextColor: "#AAAAAA",
				backgroundOpacity: 0.5,
			},
		});
	});
});
