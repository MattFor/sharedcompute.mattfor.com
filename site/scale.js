// Draws the machines of floor.js on a canvas, and changes them: sliders, and clicks that cut the power.
import { floor, tiles } from './floor.js';

const TRIP = 0.7; // seconds that a line needs
const STEPS = {
    cpus: [2, 4, 8, 16, 32, 64, 128],
    memory: [4, 8, 16, 32, 64, 128, 256, 512, 1024],
    gpus: [0, 1, 2, 4, 8]
};
const $ = (id) => document.getElementById(id);
const canvas = $('floor');
const [teams, size, failure, power, every] = ['teams-count', 'group-size', 'failure', 'power', 'every'].map($);
const parts = Object.keys(STEPS).map((key) => ({ key, input: $(`part-${key}`), touched: false }));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pen = canvas.getContext('2d');
const model = floor();
const shapes = new Map(); // machine -> what is drawn now: { x, y, s, flash, levels, hues }
const shown = {}; // the numbers as shown now
let lines = [];
let colours = [];
let [ink, ground] = ['', ''];
let [width, height] = [0, 0];
let [picked, hovered] = [null, null];

const gigabytes = (value) => (value >= 1000 ? `${(value / 1024).toFixed(1)} TB` : `${Math.round(value)} GB`);
const nameOf = ({ name, group, at }) => `${name} ${at + 1}, ${group ? `Team ${group}` : 'own mesh'}`;

function paint() {
    const probe = document.createElement('i');
    canvas.parentElement.append(probe);
    const read = (name) => {
        probe.style.color = `var(--${name})`;
        return getComputedStyle(probe).color;
    };
    colours = Array.from({ length: 9 }, (_, at) => read(`group-${at}`));
    [ink, ground] = [read('ink'), read('ground')];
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

/** One machine: a cell for each CPU in the colour of the group that uses it, and a strip of GPUs below */
function tile(machine, shape, jobs, near) {
    const { s } = shape;
    const [left, top] = [shape.x - s / 2, shape.y - s / 2];
    const strip = machine.gpus ? Math.max(1.5, s * 0.13) : 0;
    const body = strip ? s - strip - Math.max(1, s * 0.05) : s;
    const { cpus } = machine;
    const columns = cpus > 64 ? 16 : cpus > 16 ? 8 : Math.min(4, cpus);
    const [w, h] = [s / columns, body / Math.ceil(cpus / columns)];
    const gap = Math.max(0.5, Math.min(3, w * 0.16));

    if (!machine.on) {
        shape.levels.fill(0);
        pen.globalAlpha = 0.55;
        pen.strokeStyle = ink;
        pen.lineWidth = Math.max(0.75, Math.min(2, s / 24));
        const inset = pen.lineWidth / 2;
        pen.strokeRect(left + inset, top + inset, s - gap - inset * 2, s - gap - inset * 2);
        pen.beginPath();
        pen.moveTo(left + s * 0.32, top + s * 0.32);
        pen.lineTo(left + s * 0.64, top + s * 0.64);
        pen.moveTo(left + s * 0.64, top + s * 0.32);
        pen.lineTo(left + s * 0.32, top + s * 0.64);
        pen.stroke();
    } else if (Math.min(w, h) < 1.8) {
        // Too small for cells: each job is a band
        pen.fillStyle = colours[machine.group];
        pen.globalAlpha = 0.2;
        pen.fillRect(left, top, s - gap, body - gap);
        pen.globalAlpha = 1;
        let y = top;
        for (const job of jobs) {
            const part = Math.min(top + body - gap - y, (body * job.cpus) / cpus);
            if (part <= 0) break;
            pen.fillStyle = colours[job.group];
            pen.fillRect(left, y, s - gap, part);
            y += part;
        }
    } else {
        if (shape.levels.length !== cpus) {
            shape.levels = new Float32Array(cpus);
            shape.hues = new Uint8Array(cpus);
        }
        const { levels, hues } = shape;
        let [job, rest] = [0, jobs[0]?.cpus ?? 0];
        for (let at = 0; at < cpus; at++) {
            while (!rest && job < jobs.length) rest = jobs[++job]?.cpus ?? 0;
            const busy = rest > 0;
            if (busy) [hues[at], rest] = [jobs[job].group, rest - 1];
            levels[at] += ((busy ? 1 : 0) - levels[at]) * near;
            pen.globalAlpha = 0.2 + 0.8 * levels[at];
            pen.fillStyle = colours[levels[at] > 0.02 ? hues[at] : machine.group];
            pen.fillRect(left + (at % columns) * w, top + Math.floor(at / columns) * h, w - gap, h - gap);
        }
    }
    if (strip && machine.on) {
        const busy = jobs.filter((one) => one.gpus);
        for (let at = 0; at < machine.gpus; at++) {
            pen.globalAlpha = busy[at] ? 1 : 0.22;
            pen.fillStyle = busy[at] ? colours[busy[at].group] : ink;
            pen.fillRect(left + (at * s) / machine.gpus, top + s - strip - gap, s / machine.gpus - gap, strip);
        }
    }
    // The light of a power cut fades in place
    if (shape.flash > 0.01) {
        pen.globalAlpha = shape.flash;
        pen.fillStyle = ink;
        pen.fillRect(left, top, s - gap, s - gap);
    }
    if (machine === picked || machine === hovered) {
        pen.globalAlpha = machine === picked ? 1 : 0.6;
        pen.strokeStyle = ink;
        pen.lineWidth = 2;
        pen.strokeRect(left - 3, top - 3, s - gap + 6, s - gap + 6);
    }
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
    for (const [machine, { x, y }] of goals)
        if (!shapes.has(machine))
            shapes.set(machine, { x, y, s: 0, flash: 0, levels: new Float32Array(0), hues: new Uint8Array(0) });
    const filled = Map.groupBy(model.jobs, (job) => job.to);
    for (const [machine, shape] of shapes) {
        const goal = goals.get(machine) ?? { x: shape.x, y: shape.y, s: 0 };
        for (const key of ['x', 'y', 's']) shape[key] += (goal[key] - shape[key]) * near;
        shape.flash = calm ? 0 : shape.flash * (1 - near);
        if (shape.s < 0.5 && !goals.has(machine)) shapes.delete(machine);
        else tile(machine, shape, filled.get(machine) ?? [], near);
    }

    lines.push(...model.sent.splice(0).filter((job) => job.from !== job.to));
    lines = lines.filter((job) => model.time - job.at < TRIP * 2);
    for (const { from, to, group, at } of lines) {
        const [a, b] = [shapes.get(from), shapes.get(to)];
        if (!a || !b) continue;
        const head = Math.min(1, (model.time - at) / TRIP);
        const tail = Math.max(0, (model.time - at) / TRIP - 1);
        const on = (part) => [a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part];
        pen.globalAlpha = 1 - tail;
        // An edge in the colour of the page keeps the line apart from the cells
        for (const [colour, wide] of [
            [ground, a.s < 30 ? 2.5 : 5],
            [colours[group], a.s < 30 ? 1 : 2]
        ]) {
            pen.strokeStyle = colour;
            pen.lineWidth = wide;
            pen.beginPath();
            pen.moveTo(...on(tail));
            pen.lineTo(...on(head));
            pen.stroke();
        }
    }
    pen.globalAlpha = 1;
    count(near);
}

function count(near) {
    const total = model.total();
    for (const [name, goal] of Object.entries({ ...total, servers: total.cpus / 128 })) {
        shown[name] = shown[name] === undefined ? goal : shown[name] + (goal - shown[name]) * near;
        const value = name !== 'servers' && Math.abs(goal - shown[name]) < 0.5 ? goal : shown[name];
        const text =
            name === 'memory'
                ? gigabytes(value)
                : name === 'servers'
                  ? value.toFixed(1)
                  : Math.round(value).toLocaleString('en');
        const el = $(`sum-${name}`);
        if (el.textContent !== text) el.textContent = text;
    }
}

function slide(input, text) {
    input.nextElementSibling.textContent = text;
    input.ariaValueText = text;
    input.style.setProperty('--part', `${(100 * (input.value - input.min)) / (input.max - input.min)}%`);
}
function change() {
    model.resize(+teams.value, +size.value);
    if (picked && !model.groups[picked.group]?.includes(picked)) picked = null;
    for (const input of [teams, size]) slide(input, input.value);
    panel();
}
/** The hardware sliders show the picked machine, or what every machine has */
function panel() {
    $('target').textContent = picked ? nameOf(picked) : 'Every machine';
    every.disabled = !picked;
    power.disabled = !picked;
    power.textContent = picked && !picked.on ? 'Power on' : 'Cut the power';
    for (const { key, input, touched } of parts) {
        const value = picked ? picked[key] : touched ? STEPS[key][input.dataset.all] : null;
        input.value = value === null ? STEPS[key].length >> 1 : STEPS[key].indexOf(value);
        slide(input, value === null ? 'mixed' : key === 'memory' ? gigabytes(value) : value);
    }
}
function toggle(machine) {
    tour = -1;
    picked = machine;
    const name = nameOf(machine);
    if (machine.on) {
        const lost = model.kill(machine);
        shapes.get(machine).flash = 1;
        const jobs =
            lost === 1 ? '1 job fails, and its agent sends it' : `${lost} jobs fail, and their agents send them`;
        $('event').textContent = `Power cut: ${name}. ${lost ? `${jobs} again.` : 'It ran no job.'}`;
    } else {
        model.start(machine);
        $('event').textContent = `Power on: ${name}. It takes jobs again.`;
    }
    panel();
    if (calm) settle();
}

// Until a visitor changes something, the mesh grows and shrinks by itself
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
    if (tour < 0 || hovered) return;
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
for (const part of parts)
    part.input.addEventListener('input', () => {
        tour = -1;
        if (!picked) [part.touched, part.input.dataset.all] = [true, part.input.value];
        model.set(picked, part.key, STEPS[part.key][part.input.value]);
        panel();
        if (calm) settle();
    });
const under = ({ offsetX, offsetY }) => {
    for (const group of model.groups)
        for (const machine of group) {
            const { x, y, s } = shapes.get(machine) ?? { s: 0 };
            // A finger needs more room than the smallest tiles have
            if (Math.max(Math.abs(offsetX - x), Math.abs(offsetY - y)) <= s / 0.86 / 2) return machine;
        }
    return null;
};
canvas.addEventListener('pointermove', (event) => {
    hovered = event.pointerType === 'mouse' ? under(event) : null;
    canvas.style.cursor = hovered ? 'pointer' : '';
});
canvas.addEventListener('pointerleave', () => (hovered = null));
canvas.addEventListener('click', (event) => {
    const machine = under(event);
    if (machine) toggle(machine);
});
power.addEventListener('click', () => toggle(picked));
every.addEventListener('click', () => {
    picked = null;
    panel();
});
failure.addEventListener('click', () => {
    const live = model.groups.flat().filter((one) => one.on);
    if (live.length) toggle(live[Math.floor(Math.random() * live.length)]);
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
change();
settle();
document.fonts.ready.then(() => draw(0));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    paint();
    draw(0);
});
new ResizeObserver(() => {
    fit();
    draw(1);
}).observe(canvas);
document.addEventListener('visibilitychange', drive);
new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    drive();
}).observe(canvas);
