// Draws the machines of floor.js on a canvas and reads the two sliders.
import { floor, tiles } from './floor.js';

const TRIP = 0.7; // seconds that a line needs
const columns = 4; // CPUs in a row of a machine
const canvas = document.getElementById('floor');
const teams = document.getElementById('teams-count');
const size = document.getElementById('group-size');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pen = canvas.getContext('2d');
const model = floor();
const shapes = new Map(); // machine -> { x, y, s, levels, colours } as drawn now
const shown = {}; // the numbers as shown now
let lines = [];
let colours = [];
let [width, height] = [0, 0];

function paint() {
    const probe = document.createElement('i');
    canvas.parentElement.append(probe);
    colours = Array.from({ length: 9 }, (_, at) => {
        probe.style.color = `var(--group-${at})`;
        return getComputedStyle(probe).color;
    });
    probe.remove();
}

function fit() {
    const sharp = Math.min(2, devicePixelRatio);
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    [canvas.width, canvas.height] = [width * sharp, height * sharp];
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
}

/** Where each group and each machine belongs */
function places() {
    const { groups } = model;
    const [gap, label] = [width < 600 ? 12 : 22, 24];
    let best = null;
    for (let columns = 1; columns <= groups.length; columns++) {
        const rows = Math.ceil(groups.length / columns);
        const box = [(width - gap * (columns - 1)) / columns, (height - gap * (rows - 1)) / rows - label];
        const tile = tiles(groups[0].length, ...box);
        if (!best || tile.size > best.tile.size) best = { columns, box, tile };
    }
    const { columns, box, tile } = best;
    tile.size = Math.min(tile.size, 110);
    return groups.map((machines, at) => {
        const x = (at % columns) * (box[0] + gap);
        const y = Math.floor(at / columns) * (box[1] + label + gap);
        return {
            x,
            y,
            machines: machines.map((machine, n) => ({
                machine,
                x: x + ((n % tile.columns) + 0.5) * tile.size,
                y: y + label + (Math.floor(n / tile.columns) + 0.5) * tile.size,
                s: tile.size * 0.86
            }))
        };
    });
}

function draw(seconds) {
    const near = calm ? 1 : 1 - Math.exp(-seconds * 6);
    const layout = places();
    pen.clearRect(0, 0, width, height);
    pen.font = `800 ${width < 600 ? 13 : 16}px Overpass, sans-serif`;
    pen.textBaseline = 'top';
    layout.forEach(({ x, y }, at) => {
        pen.fillStyle = colours[at];
        pen.fillText(at ? `Team ${at}` : 'Own mesh', x, y + 2);
    });

    const goals = new Map(layout.flatMap((group) => group.machines.map((one) => [one.machine, one])));
    for (const [machine, goal] of goals)
        if (!shapes.has(machine)) {
            const cells = machine.cpus;
            shapes.set(machine, {
                x: goal.x,
                y: goal.y,
                s: 0,
                levels: new Float32Array(cells),
                hues: new Uint8Array(cells)
            });
        }
    const filled = Map.groupBy(model.jobs, (job) => job.to);

    for (const [machine, shape] of shapes) {
        const goal = goals.get(machine) ?? { x: shape.x, y: shape.y, s: 0 };
        for (const key of ['x', 'y', 's']) shape[key] += (goal[key] - shape[key]) * near;
        if (shape.s < 0.5 && !goals.has(machine)) {
            shapes.delete(machine);
            continue;
        }
        // Each cell is a CPU, in the colour of the group that uses it
        const { levels, hues, s } = shape;
        const rows = machine.cpus / columns;
        const [w, h] = [s / columns, s / rows];
        const gap = Math.max(0.6, Math.min(3, w * 0.16));
        const used = (filled.get(machine) ?? []).flatMap((job) => Array(job.cpus).fill(job.group));
        for (let at = 0; at < machine.cpus; at++) {
            const busy = at < used.length;
            if (busy) hues[at] = used[at];
            levels[at] += ((busy ? 1 : 0) - levels[at]) * near;
            pen.globalAlpha = 0.2 + 0.8 * levels[at];
            pen.fillStyle = colours[levels[at] > 0.02 ? hues[at] : machine.group];
            pen.fillRect(
                shape.x - s / 2 + (at % columns) * w,
                shape.y - s / 2 + Math.floor(at / columns) * h,
                w - gap,
                h - gap
            );
        }
    }

    lines.push(...model.sent.splice(0).filter((job) => job.from !== job.to));
    lines = lines.filter((job) => model.time - job.at < TRIP * 2);
    pen.lineWidth = 1.5;
    for (const { from, to, group, at } of lines) {
        const [a, b] = [shapes.get(from), shapes.get(to)];
        if (!a || !b) continue;
        const head = Math.min(1, (model.time - at) / TRIP);
        const tail = Math.max(0, (model.time - at) / TRIP - 1);
        const on = (part) => [a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part];
        pen.globalAlpha = 0.85 * (1 - tail);
        pen.strokeStyle = colours[group];
        pen.beginPath();
        pen.moveTo(...on(tail));
        pen.lineTo(...on(head));
        pen.stroke();
    }
    pen.globalAlpha = 1;
    count(near);
}

function count(near) {
    const total = model.total();
    const now = {
        machines: total.machines,
        cpus: total.cpus,
        gpus: total.gpus,
        memory: total.memory,
        jobs: total.jobs,
        servers: total.cpus / 128
    };
    for (const [name, goal] of Object.entries(now)) {
        shown[name] = shown[name] === undefined ? goal : shown[name] + (goal - shown[name]) * near;
        const value = Math.abs(goal - shown[name]) < 0.5 && name !== 'servers' ? goal : shown[name];
        const text =
            name === 'memory' && value >= 1000
                ? `${(value / 1000).toFixed(1)} TB`
                : name === 'memory'
                  ? `${Math.round(value)} GB`
                  : name === 'servers'
                    ? value.toFixed(1)
                    : Math.round(value).toLocaleString('en');
        const el = document.getElementById(`sum-${name}`);
        if (el.textContent !== text) el.textContent = text;
    }
}

function change() {
    model.resize(+teams.value, +size.value);
    for (const input of [teams, size]) {
        input.nextElementSibling.textContent = input.value;
        input.style.setProperty('--part', `${(100 * (input.value - input.min)) / (input.max - input.min)}%`);
    }
}

// Until a visitor moves a slider, the mesh grows and shrinks by itself
const TOUR = [
    [+teams.value, +size.value],
    [4, 24],
    [8, 60],
    [5, 30],
    [2, 12],
    [0, 4],
    [1, 8]
];
let tour = 0;
let turn = 3.5; // the first change comes soon
const eased = [...TOUR[0]];
function guide(seconds) {
    if (tour < 0) return;
    turn += seconds;
    if (turn > 6) [turn, tour] = [0, (tour + 1) % TOUR.length];
    const before = [teams.value, size.value].join();
    [teams, size].forEach((input, at) => {
        eased[at] += (TOUR[tour][at] - eased[at]) * (1 - Math.exp(-seconds * 1.8));
        input.value = Math.round(eased[at]);
    });
    if (before !== [teams.value, size.value].join()) change();
}

for (const input of [teams, size])
    input.addEventListener('input', () => {
        tour = -1;
        change();
        if (calm) settle();
    });

let last = 0;
let frame = 0;
let seen = false;
function tick(time) {
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    guide(seconds);
    model.step(seconds);
    draw(seconds);
    frame = requestAnimationFrame(tick);
}
function drive() {
    cancelAnimationFrame(frame);
    if (calm || !seen || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
}
/** A still picture of a mesh at work */
function settle() {
    for (let at = 0; at < 300; at++) model.step(1 / 30);
    model.sent.length = 0;
    draw(1);
}

paint();
fit();
if (calm) [teams.value, size.value] = [2, 15];
change();
settle();
document.fonts.ready.then(() => draw(0));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => (paint(), draw(0)));
new ResizeObserver(() => (fit(), draw(1))).observe(canvas);
document.addEventListener('visibilitychange', drive);
new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    drive();
}).observe(canvas);
