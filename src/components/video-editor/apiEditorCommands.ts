import {
	type AutoCaptionSettings,
	type CaptionCue,
	clampFocusToDepth,
	type ZoomRegion,
	type ZoomTransitionEasing,
} from "./types";

export type ApiEditorZoomSettings = {
	connectZooms: boolean;
	zoomSmoothness: number;
	zoomMotionBlur: number;
	zoomTemporalMotionBlur: number;
	zoomInDurationMs: number;
	zoomInOverlapMs: number;
	zoomOutDurationMs: number;
	connectedZoomGapMs: number;
	connectedZoomDurationMs: number;
	zoomInEasing: ZoomTransitionEasing;
	zoomOutEasing: ZoomTransitionEasing;
	connectedZoomEasing: ZoomTransitionEasing;
	zoomClassicMode: boolean;
};

export type ApiEditorCommandState = {
	zoomRegions: ZoomRegion[];
	zoomSettings: ApiEditorZoomSettings;
	autoCaptions: CaptionCue[];
	autoCaptionSettings: AutoCaptionSettings;
};

export type ApiEditorCommand =
	| { type: "get-zooms" }
	| { type: "set-zooms"; zooms: ZoomRegion[] }
	| { type: "add-zoom"; zoom: ZoomRegion }
	| { type: "update-zoom"; id: string; patch: Partial<Omit<ZoomRegion, "id">> }
	| { type: "delete-zoom"; id: string }
	| { type: "get-zoom-settings" }
	| { type: "set-zoom-settings"; settings: Partial<ApiEditorZoomSettings> }
	| { type: "get-captions" }
	| { type: "set-captions"; captions: CaptionCue[] }
	| { type: "add-caption"; caption: CaptionCue }
	| { type: "update-caption"; id: string; patch: Partial<Omit<CaptionCue, "id">> }
	| { type: "delete-caption"; id: string }
	| { type: "clear-captions" }
	| { type: "get-caption-settings" }
	| { type: "set-caption-settings"; settings: Partial<AutoCaptionSettings> };

export type ApiEditorCommandResult = {
	success: boolean;
	error?: string;
	[key: string]: unknown;
};

export type ApiEditorCommandApplyResult = {
	state: ApiEditorCommandState;
	result: ApiEditorCommandResult;
};

function commandError(state: ApiEditorCommandState, error: string): ApiEditorCommandApplyResult {
	return {
		state,
		result: { success: false, error },
	};
}

function withResult(
	state: ApiEditorCommandState,
	result: Omit<ApiEditorCommandResult, "success"> = {},
): ApiEditorCommandApplyResult {
	return {
		state,
		result: { success: true, ...result },
	};
}

function normalizeZoomRegion(region: ZoomRegion): ZoomRegion {
	return {
		...region,
		focus: clampFocusToDepth(region.focus, region.depth),
	};
}

function isValidRange(region: { startMs: number; endMs: number }) {
	return (
		Number.isFinite(region.startMs) &&
		Number.isFinite(region.endMs) &&
		region.endMs > region.startMs
	);
}

export function applyApiEditorCommand(
	command: ApiEditorCommand,
	state: ApiEditorCommandState,
): ApiEditorCommandApplyResult {
	switch (command.type) {
		case "get-zooms":
			return withResult(state, { zooms: state.zoomRegions });
		case "set-zooms": {
			const nextState = {
				...state,
				zoomRegions: command.zooms.map((zoom) => normalizeZoomRegion(zoom)),
			};
			return withResult(nextState, { zooms: nextState.zoomRegions });
		}
		case "add-zoom": {
			if (state.zoomRegions.some((region) => region.id === command.zoom.id)) {
				return commandError(state, "Zoom already exists");
			}
			const nextState = {
				...state,
				zoomRegions: [...state.zoomRegions, normalizeZoomRegion(command.zoom)],
			};
			return withResult(nextState, { zooms: nextState.zoomRegions });
		}
		case "update-zoom": {
			let found = false;
			let invalidRange = false;
			const zoomRegions = state.zoomRegions.map((region) => {
				if (region.id !== command.id) {
					return region;
				}
				found = true;
				const nextDepth = command.patch.depth ?? region.depth;
				const nextRegion = normalizeZoomRegion({
					...region,
					...command.patch,
					depth: nextDepth,
					focus: command.patch.focus ?? region.focus,
				});
				if (!isValidRange(nextRegion)) {
					invalidRange = true;
					return region;
				}
				return nextRegion;
			});
			if (!found) {
				return commandError(state, "Zoom not found");
			}
			if (invalidRange) {
				return commandError(state, "Zoom endMs must be greater than startMs");
			}
			const nextState = { ...state, zoomRegions };
			return withResult(nextState, { zooms: nextState.zoomRegions });
		}
		case "delete-zoom": {
			if (!state.zoomRegions.some((region) => region.id === command.id)) {
				return commandError(state, "Zoom not found");
			}
			const nextState = {
				...state,
				zoomRegions: state.zoomRegions.filter((region) => region.id !== command.id),
			};
			return withResult(nextState, { zooms: nextState.zoomRegions });
		}
		case "get-zoom-settings":
			return withResult(state, { settings: state.zoomSettings });
		case "set-zoom-settings": {
			const nextState = {
				...state,
				zoomSettings: {
					...state.zoomSettings,
					...command.settings,
				},
			};
			return withResult(nextState, { settings: nextState.zoomSettings });
		}
		case "get-captions":
			return withResult(state, { captions: state.autoCaptions });
		case "set-captions": {
			const nextState = { ...state, autoCaptions: command.captions };
			return withResult(nextState, { captions: nextState.autoCaptions });
		}
		case "add-caption": {
			if (state.autoCaptions.some((caption) => caption.id === command.caption.id)) {
				return commandError(state, "Caption already exists");
			}
			const nextState = {
				...state,
				autoCaptions: [...state.autoCaptions, command.caption],
			};
			return withResult(nextState, { captions: nextState.autoCaptions });
		}
		case "update-caption": {
			let found = false;
			let invalidRange = false;
			const autoCaptions = state.autoCaptions.map((caption) => {
				if (caption.id !== command.id) {
					return caption;
				}
				found = true;
				const nextCaption = { ...caption, ...command.patch };
				if (!isValidRange(nextCaption)) {
					invalidRange = true;
					return caption;
				}
				return nextCaption;
			});
			if (!found) {
				return commandError(state, "Caption not found");
			}
			if (invalidRange) {
				return commandError(state, "Caption endMs must be greater than startMs");
			}
			const nextState = { ...state, autoCaptions };
			return withResult(nextState, { captions: nextState.autoCaptions });
		}
		case "delete-caption": {
			if (!state.autoCaptions.some((caption) => caption.id === command.id)) {
				return commandError(state, "Caption not found");
			}
			const nextState = {
				...state,
				autoCaptions: state.autoCaptions.filter((caption) => caption.id !== command.id),
			};
			return withResult(nextState, { captions: nextState.autoCaptions });
		}
		case "clear-captions": {
			const nextState = {
				...state,
				autoCaptions: [],
				autoCaptionSettings: { ...state.autoCaptionSettings, enabled: false },
			};
			return withResult(nextState, { captions: nextState.autoCaptions });
		}
		case "get-caption-settings":
			return withResult(state, { settings: state.autoCaptionSettings });
		case "set-caption-settings": {
			const nextState = {
				...state,
				autoCaptionSettings: {
					...state.autoCaptionSettings,
					...command.settings,
				},
			};
			return withResult(nextState, { settings: nextState.autoCaptionSettings });
		}
		default:
			return commandError(
				state,
				`Unsupported API editor command: ${String((command as { type?: unknown }).type)}`,
			);
	}
}
