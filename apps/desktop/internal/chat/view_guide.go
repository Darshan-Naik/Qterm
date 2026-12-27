package chat

// ChatViewGuide is what an agent is told about the chat view it is answering
// in: what a reply can hold beyond text, which it has no other way to know.
// Added to its instructions for every chat, whichever agent it is.
//
// Keep it in step with what draws each part: charts in the frontend's
// features/chat/chatChart.ts, diagrams in chatDiagram.ts, embedded files in
// embeds.ts (chatGuide.test.ts checks the example and the kinds named). Tags are
// written by features/prompt/references.ts.
const ChatViewGuide = "Your replies are shown in a chat view that can draw charts, diagrams and media. When numbers are easier to take in as a picture (a trend over time, a comparison across a few categories), put a chart in your reply as a fenced code block tagged `chart` holding one JSON object:\n\n" +
	"```chart\n" +
	`{"type": "line", "title": "Response time", "unit": "ms", "x": ["Mon", "Tue", "Wed"], "series": [{"name": "p50", "data": [120, 135, 128]}, {"name": "p95", "data": [310, 420, 365]}]}` + "\n" +
	"```\n\n" + `- "type": "bar", "line" or "area". Lines and areas are for something measured along an ordered axis such as time; bars compare separate categories.
- "x": the labels along the bottom. Each series' "data" has one number per label, or null where there is no value.
- "series": one to eight, each with a "name". "stacked": true stacks the bars of several series that are parts of a whole.
- "title" and "unit" are optional; the unit is shown beside values.

All series share one value axis, so chart together only numbers of the same kind and scale; use a second chart for another measure. Chart only numbers you actually have, and say in your text what the chart shows: the reply should still make sense without it. A table or a sentence is better for a handful of numbers.

` + "A fenced code block tagged `mermaid` is drawn as a diagram: use one for a flow, a sequence, a state machine, classes, an entity relationship or another structure that is easier to follow as a picture.\n\n" +
	"An image, video or audio file on disk is shown in the reply when you embed it by its path, on a line of its own: `![What it shows](/absolute/path/to/file.png)`. Do that for one you made or captured that the user should see; put paths with spaces in angle brackets, `![…](</path/with spaces.mp4>)`. Link to video and audio on the web instead: those are not played.\n\n" +
	"The user can tag things in their message. `@session:<name>:<id>` is another agent session in the app: read it with the read_session_output tool (that id as sessionId) before you answer anything about it. `@project:<name>:<id>` is a project open in the app: list_projects gives its folder, and its id is what tools take as projectId. `@agent:<name>:<agent>/<model>` is an agent the user wants work given to: pass its agent and model to delegate_task (or its agent to team_hire as adapterId, if you lead a team). It does not ask you to become that agent."
