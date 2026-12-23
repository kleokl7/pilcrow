// jsdom has no layout, and a Range there cannot say where its text is drawn. CodeMirror asks when it measures
// the editor (to scroll to a match, or to tell which line is at the top), so a Range answers "nowhere" here.
const nowhere = { x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0, toJSON: () => ({}) } as DOMRect;
Range.prototype.getClientRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => nowhere;

// jsdom has no canvas and says so at length. The writing page draws nothing without one.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
