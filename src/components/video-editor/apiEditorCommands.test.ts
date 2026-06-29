import { describe, expect, it } from "vitest";

import { type ApiEditorCommandState, applyApiEditorCommand } from "./apiEditorCommands";
import { DEFAULT_AUTO_CAPTION_SETTINGS } from "./types";

function createState(): ApiEditorCommandState {
	return {
		zoomRegions: [
			{
				id: "zoom-1",
				startMs: 0,
				endMs: 1000,
				depth: 2,
				focus: { cx: 0.5, cy: 0.5 },
				mode: "auto",
			},
		],
		zoomSettings: {
			connectZooms: true,
			zoomSmoothness: 0.5,
			zoomMotionBlur: 0.35,
			zoomTemporalMotionBlur: 0.35,
			zoomInDurationMs: 500,
			zoomInOverlapMs: 100,
			zoomOutDurationMs: 500,
			connectedZoomGapMs: 1500,
			connectedZoomDurationMs: 1000,
			zoomInEasing: "recordly",
			zoomOutEasing: "recordly",
			connectedZoomEasing: "glide",
			zoomClassicMode: false,
		},
		autoCaptions: [{ id: "caption-1", startMs: 0, endMs: 800, text: "Hello" }],
		autoCaptionSettings: DEFAULT_AUTO_CAPTION_SETTINGS,
	};
}

describe("applyApiEditorCommand", () => {
	it("returns current zoom and caption state", () => {
		const state = createState();

		expect(applyApiEditorCommand({ type: "get-zooms" }, state).result).toMatchObject({
			success: true,
			zooms: [{ id: "zoom-1" }],
		});
		expect(applyApiEditorCommand({ type: "get-captions" }, state).result).toMatchObject({
			success: true,
			captions: [{ id: "caption-1", text: "Hello" }],
		});
	});

	it("sets, adds, updates, and deletes zoom regions", () => {
		let result = applyApiEditorCommand(
			{
				type: "set-zooms",
				zooms: [
					{
						id: "zoom-2",
						startMs: 100,
						endMs: 1100,
						depth: 3,
						focus: { cx: 0.25, cy: 0.75 },
					},
				],
			},
			createState(),
		);
		expect(result.state.zoomRegions).toHaveLength(1);
		expect(result.state.zoomRegions[0].id).toBe("zoom-2");

		result = applyApiEditorCommand(
			{ type: "update-zoom", id: "zoom-2", patch: { depth: 5 } },
			result.state,
		);
		expect(result.state.zoomRegions[0].depth).toBe(5);

		result = applyApiEditorCommand({ type: "delete-zoom", id: "zoom-2" }, result.state);
		expect(result.state.zoomRegions).toHaveLength(0);
	});

	it("returns a command error when updating missing state", () => {
		const result = applyApiEditorCommand(
			{ type: "update-caption", id: "missing", patch: { text: "Updated" } },
			createState(),
		);

		expect(result.result).toMatchObject({
			success: false,
			error: "Caption not found",
		});
	});

	it("rejects partial timing patches that would invert zoom or caption ranges", () => {
		const state = createState();

		const zoomResult = applyApiEditorCommand(
			{ type: "update-zoom", id: "zoom-1", patch: { startMs: 1200 } },
			state,
		);
		expect(zoomResult.result).toMatchObject({
			success: false,
			error: "Zoom endMs must be greater than startMs",
		});
		expect(zoomResult.state.zoomRegions[0]).toEqual(state.zoomRegions[0]);

		const captionResult = applyApiEditorCommand(
			{ type: "update-caption", id: "caption-1", patch: { endMs: 0 } },
			state,
		);
		expect(captionResult.result).toMatchObject({
			success: false,
			error: "Caption endMs must be greater than startMs",
		});
		expect(captionResult.state.autoCaptions[0]).toEqual(state.autoCaptions[0]);
	});

	it("updates captions and settings", () => {
		let result = applyApiEditorCommand(
			{ type: "update-caption", id: "caption-1", patch: { text: "Updated" } },
			createState(),
		);
		expect(result.state.autoCaptions[0].text).toBe("Updated");

		result = applyApiEditorCommand(
			{ type: "set-caption-settings", settings: { enabled: true, fontSize: 36 } },
			result.state,
		);
		expect(result.state.autoCaptionSettings.enabled).toBe(true);
		expect(result.state.autoCaptionSettings.fontSize).toBe(36);

		result = applyApiEditorCommand({ type: "clear-captions" }, result.state);
		expect(result.state.autoCaptions).toEqual([]);
		expect(result.state.autoCaptionSettings.enabled).toBe(false);
	});

	it("adds a single caption cue", () => {
		const result = applyApiEditorCommand(
			{
				type: "add-caption",
				caption: { id: "caption-2", startMs: 900, endMs: 1500, text: "There" },
			},
			createState(),
		);

		expect(result.state.autoCaptions).toHaveLength(2);
		expect(result.state.autoCaptions[1]).toMatchObject({ id: "caption-2", text: "There" });
	});
});
