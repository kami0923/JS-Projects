// The catalogue, and the drawing of each lamp.
// Ids and prices are the same as in the first version of this project.
const products = [
    { id: 1, name: "Bell",    price: 29.99, colour: "#f2b233", shape: "bell",    cord: 62, note: "Marigold, flared at the rim" },
    { id: 2, name: "Bud",     price: 19.99, colour: "#7fb8b6", shape: "bud",     cord: 108, note: "Sea green, the smallest one" },
    { id: 3, name: "Dome",    price: 59.99, colour: "#e8573f", shape: "dome",    cord: 84, note: "Poppy red, wide and low" },
    { id: 4, name: "Globe",   price: 79.99, colour: "#e9e2d0", shape: "globe",   cord: 48, note: "Chalk white, fully round" },
    { id: 5, name: "Trio",    price: 89.99, colour: "#f08a7b", shape: "trio",    cord: 40, note: "Three shades on one ceiling plate", wide: true },
    { id: 6, name: "Cone",    price: 39.99, colour: "#9fb04a", shape: "cone",    cord: 74, note: "Moss green, narrow at the neck" },
    { id: 7, name: "Drum",    price: 49.99, colour: "#8f7fc4", shape: "drum",    cord: 92, note: "Violet, straight sides" },
];

// Each shape returns its outline, its height, and the opening the light falls from.
// x is the centre line and t the top of the shade.
const shapes = {
    bell: (x, t) => ({
        d: `M${x - 16} ${t + 6}Q${x - 14} ${t} ${x} ${t}T${x + 16} ${t + 6}C${x + 22} ${t + 40} ${x + 42} ${t + 52} ${x + 46} ${t + 90}H${x - 46}C${x - 42} ${t + 52} ${x - 22} ${t + 40} ${x - 16} ${t + 6}Z`,
        h: 90, rim: 46,
    }),
    bud: (x, t) => ({
        d: `M${x} ${t}C${x + 12} ${t + 14} ${x + 28} ${t + 24} ${x + 28} ${t + 44}A28 26 0 0 1 ${x - 28} ${t + 44}C${x - 28} ${t + 24} ${x - 12} ${t + 14} ${x} ${t}Z`,
        h: 70, rim: 0,
    }),
    dome: (x, t) => ({ d: `M${x - 60} ${t + 62}A60 62 0 0 1 ${x + 60} ${t + 62}Z`, h: 62, rim: 60 }),
    globe: (x, t, r = 54) => ({
        d: `M${x} ${t}A${r} ${r} 0 0 1 ${x} ${t + r * 2}A${r} ${r} 0 0 1 ${x} ${t}Z`, h: r * 2, rim: 0,
    }),
    cone: (x, t) => ({ d: `M${x - 9} ${t}H${x + 9}L${x + 52} ${t + 84}H${x - 52}Z`, h: 84, rim: 52 }),
    drum: (x, t) => ({ d: `M${x - 48} ${t}H${x + 48}V${t + 66}H${x - 48}Z`, h: 66, rim: 48 }),
};

let drawingCount = 0;

function drawShade(shape, x, cord, colour) {
    const id = `lamp-${++drawingCount}`;
    const { d, h, rim } = shapes[shape](x, cord);
    const middle = cord + h * 0.6;
    // Thread lines that follow the form, like the wound cotton shades in a lamp shop.
    const threads = [-3, -2, -1, 0, 1, 2, 3].map(i =>
        `<path d="M${x + i * (shape === "drum" ? 14 : 3)} ${cord}Q${x + i * (shape === "drum" ? 14 : 21)} ${cord + h / 2} ${x + i * (rim ? 14 : 3)} ${cord + h}"/>`).join("");

    return `
        <defs>
            <clipPath id="${id}-clip"><path d="${d}"/></clipPath>
            <radialGradient id="${id}-glow"><stop offset="0" stop-color="${colour}" stop-opacity=".6"/><stop offset=".45" stop-color="${colour}" stop-opacity=".2"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>
            <radialGradient id="${id}-core"><stop offset="0" stop-color="#fffbe9"/><stop offset=".5" stop-color="#fff0bd" stop-opacity=".6"/><stop offset="1" stop-color="#fff0bd" stop-opacity="0"/></radialGradient>
            <linearGradient id="${id}-shade"><stop offset="0" stop-opacity=".18"/><stop offset=".4" stop-opacity="0"/><stop offset="1" stop-opacity=".45"/></linearGradient>
        </defs>
        <g class="swing" style="transform-origin:${x}px 0">
            <circle class="lit" cx="${x}" cy="${middle}" r="125" fill="url(#${id}-glow)"/>
            <path class="cord" d="M${x} 0V${cord + 1}"/>
            <path d="${d}" fill="${colour}"/>
            <g clip-path="url(#${id}-clip)">
                <g class="threads">${threads}</g>
                <path class="unlit" d="${d}" fill="url(#${id}-shade)"/>
                <circle class="lit" cx="${x}" cy="${middle}" r="58" fill="url(#${id}-core)"/>
            </g>
            ${rim ? `<ellipse cx="${x}" cy="${cord + h}" rx="${rim}" ry="${rim / 6}" fill="${colour}"/>
            <ellipse class="unlit" cx="${x}" cy="${cord + h}" rx="${rim}" ry="${rim / 6}" fill="#000" fill-opacity=".55"/>
            <ellipse class="lit" cx="${x}" cy="${cord + h}" rx="${rim}" ry="${rim / 6}" fill="#fff6d8"/>` : ""}
        </g>`;
}

// The lamp hanging in its window pane.
function drawLamp(product) {
    if (product.shape === "trio") {
        return `<svg class="lamp" viewBox="0 0 400 240" aria-hidden="true">
            ${drawShade("cone", 92, 96, "#e9e2d0")}
            ${drawShade("globe", 200, 40, product.colour)}
            ${drawShade("bell", 312, 74, "#f2b233")}
        </svg>`;
    }
    return `<svg class="lamp" viewBox="0 0 200 240" aria-hidden="true">${drawShade(product.shape, 100, product.cord, product.colour)}</svg>`;
}

// The small picture beside a cart line.
function drawThumb(product) {
    const shape = product.shape === "trio" ? "globe" : product.shape;
    return `<svg class="lamp thumb" viewBox="30 0 140 140" aria-hidden="true">${drawShade(shape, 100, 16, product.colour)}</svg>`;
}
