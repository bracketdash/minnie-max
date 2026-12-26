// The control bar as an ES module: import "minnie-max/controls" defines <minnie-max-controls>.
import "./minnie-max.mjs";
import "./minnie-max-controls.js";

const { MinnieMaxControls, mount, bindSeats, bindTools, plugin, version, labels } = globalThis.MinnieMax.controls;
export default MinnieMaxControls;
export { MinnieMaxControls, mount, bindSeats, bindTools, plugin, version, labels };
