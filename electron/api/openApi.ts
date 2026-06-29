import { API_PROFILE_SCHEMA_VERSION, getApiProfileSchema } from "./profiles";

type Schema = Record<string, unknown>;

const errorResponse = {
	description: "Error response",
	content: {
		"application/json": {
			schema: { $ref: "#/components/schemas/ErrorResponse" },
		},
	},
};

const okResponse = (description = "Successful response") => ({
	description,
	content: {
		"application/json": {
			schema: { type: "object", additionalProperties: true },
		},
	},
});

const acceptedJobResponse = (kind: string) => ({
	description: "Job accepted",
	content: {
		"application/json": {
			schema: {
				type: "object",
				required: ["job"],
				properties: {
					job: {
						allOf: [{ $ref: "#/components/schemas/ApiJob" }],
						properties: { kind: { const: kind } },
					},
				},
			},
		},
	},
});

const jsonRequest = (schema: Schema) => ({
	required: false,
	content: {
		"application/json": { schema },
	},
});

const idParameter = (name: string, description: string) => ({
	name,
	in: "path",
	required: true,
	description,
	schema: { type: "string", minLength: 1 },
});

const captionFormatParameter = {
	name: "format",
	in: "query",
	required: false,
	description: "Caption sidecar text format. Defaults to srt.",
	schema: { type: "string", enum: ["srt", "vtt"], default: "srt" },
};

const schemas = {
	ErrorResponse: {
		type: "object",
		required: ["error"],
		properties: {
			error: { type: "string" },
		},
		additionalProperties: true,
	},
	ApiJob: {
		type: "object",
		required: ["id", "kind", "status", "createdAt", "updatedAt"],
		properties: {
			id: { type: "string" },
			kind: { type: "string" },
			status: { type: "string", enum: ["queued", "running", "succeeded", "failed"] },
			createdAt: { type: "string", format: "date-time" },
			updatedAt: { type: "string", format: "date-time" },
			result: {},
			error: { type: "string" },
		},
		additionalProperties: true,
	},
	SourceSelector: {
		type: "object",
		properties: {
			id: { type: "string", minLength: 1 },
			name: { type: "string", minLength: 1 },
			displayId: { type: "string", minLength: 1 },
			type: { type: "string", enum: ["screen", "window"] },
		},
		additionalProperties: false,
		anyOf: [{ required: ["id"] }, { required: ["name"] }, { required: ["displayId"] }],
	},
	RecordingConfig: {
		type: "object",
		properties: {
			microphoneEnabled: { type: "boolean" },
			microphoneDeviceId: { oneOf: [{ type: "string", minLength: 1 }, { type: "null" }] },
			systemAudioEnabled: { type: "boolean" },
			countdownDelay: { type: "integer", minimum: 0, maximum: 60 },
			recordingsDirectory: { type: "string", minLength: 1 },
		},
		additionalProperties: false,
	},
	ExportConfig: {
		type: "object",
		properties: {
			outputPath: { type: "string", minLength: 1 },
			encodingMode: { type: "string", enum: ["fast", "balanced", "quality"] },
			quality: { type: "string", enum: ["medium", "good", "high", "source"] },
			fps: { type: "integer", enum: [24, 30, 60] },
			includeCaptionSidecar: { type: "boolean" },
		},
		additionalProperties: false,
	},
	ApiConfig: {
		type: "object",
		properties: {
			source: { $ref: "#/components/schemas/SourceSelector" },
			recording: { $ref: "#/components/schemas/RecordingConfig" },
			export: { $ref: "#/components/schemas/ExportConfig" },
		},
		additionalProperties: false,
	},
	ExportRequest: {
		type: "object",
		properties: {
			outputPath: { type: "string", minLength: 1 },
			encodingMode: { type: "string", enum: ["fast", "balanced", "quality"] },
			quality: { type: "string", enum: ["medium", "good", "high", "source"] },
			fps: { type: "integer", enum: [24, 30, 60] },
			includeCaptionSidecar: { type: "boolean" },
			inputPath: { type: "string", minLength: 1 },
			projectPath: { type: "string", minLength: 1 },
			webcamInputPath: { type: "string", minLength: 1 },
		},
		required: ["outputPath"],
		anyOf: [{ required: ["inputPath"] }, { required: ["projectPath"] }],
		additionalProperties: false,
	},
	ProjectSaveRequest: {
		type: "object",
		properties: {
			path: { type: "string", minLength: 1 },
			project: { type: "object", additionalProperties: true },
			thumbnailDataUrl: {
				oneOf: [{ type: "string", pattern: "^data:image/png;base64," }, { type: "null" }],
			},
		},
		additionalProperties: false,
	},
	ProjectLoadRequest: {
		type: "object",
		required: ["path"],
		properties: {
			path: { type: "string", minLength: 1 },
		},
		additionalProperties: false,
	},
	ProfileCreateRequest: {
		type: "object",
		required: ["name", "config"],
		properties: {
			id: { type: "string", minLength: 1 },
			name: { type: "string", minLength: 1 },
			config: { $ref: "#/components/schemas/ApiConfig" },
		},
		additionalProperties: false,
	},
	ZoomFocus: {
		type: "object",
		required: ["cx", "cy"],
		properties: {
			cx: { type: "number", minimum: 0, maximum: 1 },
			cy: { type: "number", minimum: 0, maximum: 1 },
		},
		additionalProperties: false,
	},
	ZoomRegion: {
		type: "object",
		required: ["id", "startMs", "endMs", "depth", "focus"],
		properties: {
			id: { type: "string", minLength: 1 },
			startMs: { type: "number", minimum: 0 },
			endMs: { type: "number", minimum: 0 },
			depth: { type: "integer", minimum: 1, maximum: 6 },
			focus: { $ref: "#/components/schemas/ZoomFocus" },
			mode: { type: "string", enum: ["auto", "manual"] },
		},
		additionalProperties: false,
	},
	ZoomRegionPatch: {
		type: "object",
		properties: {
			startMs: { type: "number", minimum: 0 },
			endMs: { type: "number", minimum: 0 },
			depth: { type: "integer", minimum: 1, maximum: 6 },
			focus: { $ref: "#/components/schemas/ZoomFocus" },
			mode: { type: "string", enum: ["auto", "manual"] },
		},
		additionalProperties: false,
	},
	ZoomSettings: {
		type: "object",
		properties: {
			connectZooms: { type: "boolean" },
			zoomSmoothness: { type: "number" },
			zoomMotionBlur: { type: "number" },
			zoomTemporalMotionBlur: { type: "number" },
			zoomInDurationMs: { type: "number" },
			zoomInOverlapMs: { type: "number" },
			zoomOutDurationMs: { type: "number" },
			connectedZoomGapMs: { type: "number" },
			connectedZoomDurationMs: { type: "number" },
			zoomInEasing: {
				type: "string",
				enum: ["recordly", "glide", "smooth", "snappy", "linear"],
			},
			zoomOutEasing: {
				type: "string",
				enum: ["recordly", "glide", "smooth", "snappy", "linear"],
			},
			connectedZoomEasing: {
				type: "string",
				enum: ["recordly", "glide", "smooth", "snappy", "linear"],
			},
			zoomClassicMode: { type: "boolean" },
		},
		additionalProperties: false,
	},
	CaptionWord: {
		type: "object",
		required: ["text", "startMs", "endMs"],
		properties: {
			text: { type: "string" },
			startMs: { type: "number", minimum: 0 },
			endMs: { type: "number", minimum: 0 },
			leadingSpace: { type: "boolean" },
		},
		additionalProperties: false,
	},
	CaptionCue: {
		type: "object",
		required: ["id", "startMs", "endMs", "text"],
		properties: {
			id: { type: "string", minLength: 1 },
			startMs: { type: "number", minimum: 0 },
			endMs: { type: "number", minimum: 0 },
			text: { type: "string" },
			words: {
				type: "array",
				items: { $ref: "#/components/schemas/CaptionWord" },
			},
		},
		additionalProperties: false,
	},
	CaptionCuePatch: {
		type: "object",
		properties: {
			startMs: { type: "number", minimum: 0 },
			endMs: { type: "number", minimum: 0 },
			text: { type: "string" },
			words: {
				type: "array",
				items: { $ref: "#/components/schemas/CaptionWord" },
			},
		},
		additionalProperties: false,
	},
	CaptionSettings: {
		type: "object",
		properties: {
			enabled: { type: "boolean" },
			language: { type: "string", minLength: 1 },
			fontFamily: { type: "string", minLength: 1 },
			fontSize: { type: "number" },
			bottomOffset: { type: "number" },
			maxWidth: { type: "number" },
			maxRows: { type: "integer" },
			animationStyle: { type: "string", enum: ["none", "fade", "rise", "pop"] },
			boxRadius: { type: "number" },
			textColor: { type: "string" },
			inactiveTextColor: { type: "string" },
			backgroundOpacity: { type: "number" },
		},
		additionalProperties: false,
	},
	CaptionImportRequest: {
		type: "object",
		required: ["content"],
		properties: {
			content: { type: "string", minLength: 1 },
			format: { type: "string", enum: ["srt", "vtt"] },
		},
		additionalProperties: false,
	},
	CaptionGenerateRequest: {
		type: "object",
		required: ["videoPath", "whisperModelPath"],
		properties: {
			videoPath: { type: "string", minLength: 1 },
			whisperExecutablePath: { type: "string", minLength: 1 },
			whisperModelPath: { type: "string", minLength: 1 },
			language: { type: "string", minLength: 1 },
			applyToEditor: { type: "boolean" },
		},
		additionalProperties: false,
	},
};

export function getRecordlyApiOpenApiDocument() {
	return {
		openapi: "3.1.0",
		info: {
			title: "Recordly Local API",
			version: "0.1.0",
			description:
				"Local automation API exposed by Recordly when API mode is enabled. The server binds to 127.0.0.1 by default and uses bearer token authentication when RECORDLY_API_TOKEN is configured.",
		},
		servers: [{ url: "http://127.0.0.1:{port}", variables: { port: { default: "49321" } } }],
		security: [{ bearerAuth: [] }],
		paths: {
			"/v1/openapi.json": {
				get: {
					operationId: "getOpenApiDocument",
					summary: "Get the machine-readable API description",
					responses: { 200: okResponse("OpenAPI document"), 401: errorResponse },
				},
			},
			"/v1/status": {
				get: {
					operationId: "getStatus",
					summary: "Get API and recording status",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/sources": {
				get: {
					operationId: "listSources",
					summary: "List available screen/window sources",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/config": {
				put: {
					operationId: "setConfig",
					summary: "Apply recording/export/source configuration",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ApiConfig" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/recordings/start": {
				post: {
					operationId: "startRecording",
					summary: "Start recording",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ApiConfig" }),
					responses: {
						202: acceptedJobResponse("recording.start"),
						400: errorResponse,
						401: errorResponse,
					},
				},
			},
			"/v1/recordings/stop": {
				post: {
					operationId: "stopRecording",
					summary: "Stop recording",
					responses: { 202: acceptedJobResponse("recording.stop"), 401: errorResponse },
				},
			},
			"/v1/exports": {
				post: {
					operationId: "exportRecording",
					summary: "Export a recording or project",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ExportRequest" }),
					responses: {
						202: acceptedJobResponse("export"),
						400: errorResponse,
						401: errorResponse,
					},
				},
			},
			"/v1/projects": {
				get: {
					operationId: "listProjects",
					summary: "List project library entries",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/projects/current": {
				get: {
					operationId: "getCurrentProject",
					summary: "Get the current editor project",
					responses: { 200: okResponse(), 401: errorResponse, 404: errorResponse },
				},
			},
			"/v1/projects/save": {
				post: {
					operationId: "saveProject",
					summary: "Save a project file",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ProjectSaveRequest" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/projects/load": {
				post: {
					operationId: "loadProject",
					summary: "Load a project file into the editor",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ProjectLoadRequest" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/profiles/schema": {
				get: {
					operationId: "getProfileSchema",
					summary: "Get the JSON Schema for API profiles",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/profiles": {
				get: {
					operationId: "listProfiles",
					summary: "List in-memory API config profiles",
					responses: { 200: okResponse(), 401: errorResponse },
				},
				post: {
					operationId: "createProfile",
					summary: "Create or replace an API config profile",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ProfileCreateRequest" }),
					responses: { 201: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/profiles/{id}": {
				get: {
					operationId: "getProfile",
					summary: "Get an API config profile",
					parameters: [idParameter("id", "Profile ID")],
					responses: { 200: okResponse(), 401: errorResponse, 404: errorResponse },
				},
				delete: {
					operationId: "deleteProfile",
					summary: "Delete an API config profile",
					parameters: [idParameter("id", "Profile ID")],
					responses: { 200: okResponse(), 401: errorResponse, 404: errorResponse },
				},
			},
			"/v1/profiles/{id}/apply": {
				post: {
					operationId: "applyProfile",
					summary: "Apply an API config profile",
					parameters: [idParameter("id", "Profile ID")],
					responses: { 200: okResponse(), 401: errorResponse, 404: errorResponse },
				},
			},
			"/v1/editor/zooms": {
				get: {
					operationId: "getEditorZooms",
					summary: "List zoom regions",
					responses: { 200: okResponse(), 401: errorResponse },
				},
				put: {
					operationId: "setEditorZooms",
					summary: "Replace zoom regions",
					requestBody: jsonRequest({
						type: "object",
						required: ["zooms"],
						properties: {
							zooms: {
								type: "array",
								items: { $ref: "#/components/schemas/ZoomRegion" },
							},
						},
					}),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
				post: {
					operationId: "addEditorZoom",
					summary: "Add a zoom region",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ZoomRegion" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/editor/zooms/suggest": {
				post: {
					operationId: "suggestEditorZooms",
					summary: "Run Recordly's automatic zoom suggestion",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/editor/zooms/{id}": {
				patch: {
					operationId: "updateEditorZoom",
					summary: "Patch a zoom region",
					parameters: [idParameter("id", "Zoom region ID")],
					requestBody: jsonRequest({ $ref: "#/components/schemas/ZoomRegionPatch" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
				delete: {
					operationId: "deleteEditorZoom",
					summary: "Delete a zoom region",
					parameters: [idParameter("id", "Zoom region ID")],
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/editor/zoom-settings": {
				get: {
					operationId: "getEditorZoomSettings",
					summary: "Get zoom settings",
					responses: { 200: okResponse(), 401: errorResponse },
				},
				put: {
					operationId: "setEditorZoomSettings",
					summary: "Patch zoom settings",
					requestBody: jsonRequest({ $ref: "#/components/schemas/ZoomSettings" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/editor/captions": {
				get: {
					operationId: "getEditorCaptions",
					summary: "List captions",
					responses: { 200: okResponse(), 401: errorResponse },
				},
				put: {
					operationId: "setEditorCaptions",
					summary: "Replace captions",
					requestBody: jsonRequest({
						type: "object",
						required: ["captions"],
						properties: {
							captions: {
								type: "array",
								items: { $ref: "#/components/schemas/CaptionCue" },
							},
						},
					}),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
				post: {
					operationId: "addEditorCaption",
					summary: "Add a caption cue",
					requestBody: jsonRequest({ $ref: "#/components/schemas/CaptionCue" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
				delete: {
					operationId: "clearEditorCaptions",
					summary: "Clear captions",
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/editor/captions/import": {
				post: {
					operationId: "importEditorCaptions",
					summary: "Import captions from SRT or VTT text",
					requestBody: jsonRequest({ $ref: "#/components/schemas/CaptionImportRequest" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/editor/captions/export": {
				get: {
					operationId: "exportEditorCaptions",
					summary: "Export captions as SRT or VTT text",
					parameters: [captionFormatParameter],
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/editor/captions/{id}": {
				patch: {
					operationId: "updateEditorCaption",
					summary: "Patch a caption cue",
					parameters: [idParameter("id", "Caption cue ID")],
					requestBody: jsonRequest({ $ref: "#/components/schemas/CaptionCuePatch" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
				delete: {
					operationId: "deleteEditorCaption",
					summary: "Delete a caption cue",
					parameters: [idParameter("id", "Caption cue ID")],
					responses: { 200: okResponse(), 401: errorResponse },
				},
			},
			"/v1/editor/caption-settings": {
				get: {
					operationId: "getEditorCaptionSettings",
					summary: "Get caption settings",
					responses: { 200: okResponse(), 401: errorResponse },
				},
				put: {
					operationId: "setEditorCaptionSettings",
					summary: "Patch caption settings",
					requestBody: jsonRequest({ $ref: "#/components/schemas/CaptionSettings" }),
					responses: { 200: okResponse(), 400: errorResponse, 401: errorResponse },
				},
			},
			"/v1/captions/generate": {
				post: {
					operationId: "generateCaptions",
					summary: "Generate captions with a local Whisper runtime",
					requestBody: jsonRequest({
						$ref: "#/components/schemas/CaptionGenerateRequest",
					}),
					responses: {
						202: acceptedJobResponse("captions.generate"),
						400: errorResponse,
						401: errorResponse,
					},
				},
			},
			"/v1/jobs/{id}": {
				get: {
					operationId: "getJob",
					summary: "Get async job status",
					parameters: [idParameter("id", "Job ID")],
					responses: { 200: okResponse(), 401: errorResponse, 404: errorResponse },
				},
			},
		},
		components: {
			securitySchemes: {
				bearerAuth: {
					type: "http",
					scheme: "bearer",
				},
			},
			schemas: {
				...schemas,
				ProfileSchemaResponse: {
					type: "object",
					required: ["schemaVersion", "schema"],
					properties: {
						schemaVersion: { const: API_PROFILE_SCHEMA_VERSION },
						schema: getApiProfileSchema(),
					},
				},
			},
		},
	};
}
