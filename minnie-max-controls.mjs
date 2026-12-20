// The control bar as an ES module: import "minnie-max/controls" defines <minnie-max-controls>.
import "./minnie-max.mjs";
import "./minnie-max-controls.js";

const MinnieMax = globalThis.MinnieMax;
const MinnieMaxControls = globalThis.MinnieMaxControls;
const mount = MinnieMax.mount;
const bindSeats = MinnieMax.bindSeats;
export default MinnieMaxControls;
export { MinnieMaxControls, mount, bindSeats };
