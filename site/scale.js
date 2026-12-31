// Draws the machines of floor.js on a canvas, and changes them: sliders, and clicks that cut the power.
import { PAST, floor, tiles } from './floor.js';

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
const shapes = new Map(); // machine -> what is drawn now: { x, y, w, h, flash, levels, hues }
const shown = {}; // the numbers as shown now
let lines = [];
let colours = [];
let [ink, dim, ground, raise, line] = ['', '', '', '', ''];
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
    [ink, dim, ground, raise, line] = ['ink', 'dim', 'ground', 'raise', 'line'].map(read);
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
    const space = Math.min(12, tile.size * 0.12);
    return groups.map((machines, at) => {
        const x = (at % columns) * (box[0] + gap);
        const y = Math.floor(at / columns) * (box[1] + label + gap);
        return {
            x,
            y,
            machines: machines.map((machine, n) => ({
                machine,
                // The outer tiles end at the edges of the group
                x:
                    x +
                    (n % tile.columns) * (tile.w + space / tile.columns) +
                    (tile.w + space / tile.columns - space) / 2,
                y: y + label + Math.floor(n / tile.columns) * tile.h + (tile.h - space) / 2,
                w: tile.w + space / tile.columns - space,
                h: tile.h - space
            }))
        };
    });
}

function write(text, x, y, { colour = dim, bold = false, right = false, size = 14, fade = 1 } = {}) {
    pen.globalAlpha = fade;
    pen.fillStyle = colour;
    pen.font = `${bold ? 800 : 400} ${size}px Overpass, sans-serif`;
    const wide = pen.measureText(text).width;
    pen.fillText(text, right ? x - wide : x, y);
    return wide;
}

/** One machine. What fits is drawn: cells for CPUs, then the name, then the jobs, memory and GPUs as text */
function tile(machine, shape, jobs, near) {
    const { w, h, named, full } = shape;
    const [left, top] = [shape.x - w / 2, shape.y - h / 2];
    const pad = (w < 170 ? 8 : 12) * full;
    const [x, wide] = [left + pad, w - 2 * pad];
    const colour = colours[machine.group];
    if (full) {
        pen.globalAlpha = full;
        pen.fillStyle = raise;
        pen.fillRect(left, top, w, h);
        pen.fillStyle = colour;
        pen.fillRect(left, top, w, 3);
    }

    // The area of the CPU cells: the whole tile, or a strip below the name
    const head = named * 20 + full * 14;
    const strip = machine.gpus ? Math.max(1.5, Math.min(8, h * 0.1)) * (1 - full) : 0;
    const whole = h - head - (strip ? strip + Math.max(1, h * 0.03) : 0);
    const area = whole + (Math.min(40, Math.max(18, h * 0.16)) - whole) * full;
    const y = top + head;
    if (named)
        write(`${machine.name} ${machine.at + 1}`, x, top + 12 * full, {
            colour: machine.on ? colour : dim,
            bold: true,
            size: 13 + 3 * full,
            fade: named
        });

    if (machine.on) cells(machine, shape, jobs, near, [x, y, wide, area]);
    else {
        shape.levels.fill(0);
        const size = Math.min(wide, whole);
        pen.globalAlpha = 0.55;
        pen.strokeStyle = ink;
        pen.lineWidth = Math.max(0.75, Math.min(2, size / 24));
        pen.strokeRect(left + 1, y + 1, w - 2, h - head - 2);
        const [cx, cy, arm] = [shape.x, y + (h - head) / 2, Math.min(18, size * 0.18)];
        pen.beginPath();
        pen.moveTo(cx - arm, cy - arm);
        pen.lineTo(cx + arm, cy + arm);
        pen.moveTo(cx + arm, cy - arm);
        pen.lineTo(cx - arm, cy + arm);
        pen.stroke();
        if (full) write('no power', x + wide, top + 12, { right: true, fade: full });
    }
    if (strip > 0.5 && machine.on) {
        const busy = jobs.filter((one) => one.gpus);
        for (let at = 0; at < machine.gpus; at++) {
            pen.globalAlpha = (busy[at] ? 1 : 0.22) * (1 - full);
            pen.fillStyle = busy[at] ? colours[busy[at].group] : ink;
            pen.fillRect(left + (at * w) / machine.gpus, top + h - strip, w / machine.gpus - 1, strip);
        }
    }
    if (full && machine.on) details(machine, jobs, full, [x, y + area + 12, wide, top + h - 12]);

    // The light of a power cut fades in place
    if (shape.flash > 0.01) {
        pen.globalAlpha = shape.flash;
        pen.fillStyle = ink;
        pen.fillRect(left, top, w, h);
    }
    if (machine === picked || machine === hovered) {
        pen.globalAlpha = machine === picked ? 1 : 0.6;
        pen.strokeStyle = ink;
        pen.lineWidth = 2;
        pen.strokeRect(left + 1, top + 1, w - 2, h - 2);
    }
}

/** Each CPU in the colour of the group that uses it */
function cells({ cpus, group }, shape, jobs, near, [left, top, wide, high]) {
    let columns = 1;
    // The columns that make the cells most like squares
    for (let next = 2; next <= cpus && wide / next >= (high * next) / 2 / cpus; next *= 2) columns = next;
    const [w, h] = [wide / columns, high / Math.ceil(cpus / columns)];
    if (Math.min(w, h) < 1.8) {
        // Too small for cells: each job is a band
        pen.fillStyle = colours[group];
        pen.globalAlpha = 0.2;
        pen.fillRect(left, top, wide, high);
        pen.globalAlpha = 1;
        let y = top;
        for (const job of jobs) {
            const part = Math.min(top + high - y, (high * job.cpus) / cpus);
            if (part <= 0) break;
            pen.fillStyle = colours[job.group];
            pen.fillRect(left, y, wide, part);
            y += part;
        }
        return;
    }
    if (shape.levels.length !== cpus) {
        shape.levels = new Float32Array(cpus);
        shape.hues = new Uint8Array(cpus);
    }
    const { levels, hues } = shape;
    const gap = Math.max(0.5, Math.min(3, Math.min(w, h) * 0.16));
    let [job, rest] = [0, jobs[0]?.cpus ?? 0];
    for (let at = 0; at < cpus; at++) {
        while (!rest && job < jobs.length) rest = jobs[++job]?.cpus ?? 0;
        const busy = rest > 0;
        if (busy) [hues[at], rest] = [jobs[job].group, rest - 1];
        levels[at] += ((busy ? 1 : 0) - levels[at]) * near;
        pen.globalAlpha = 0.2 + 0.8 * levels[at];
        pen.fillStyle = colours[levels[at] > 0.02 ? hues[at] : group];
        const [column, row] = [at % columns, Math.floor(at / columns)];
        const edge = column === columns - 1 ? 0 : gap;
        pen.fillRect(left + column * w, top + row * h, w - edge, h - gap);
    }
}

/** The running jobs as rows, and the use of the hardware below them */
function details(machine, jobs, fade, [left, top, wide, bottom]) {
    const right = left + wide;
    const { used } = machine;
    const foot = bottom - top > 40;
    if (foot) {
        const y = bottom - 13;
        write(`${wide > 230 ? 'memory ' : ''}${used.memory}/${gigabytes(machine.memory)}`, left, y, { fade });
        const gpus = machine.gpus ? `, ${used.gpus}/${machine.gpus} GPU${machine.gpus > 1 ? 's' : ''}` : '';
        const cpus = `${Math.min(used.cpus, machine.cpus)}/${machine.cpus} CPUs`;
        if (wide > 140) write(`${cpus}${wide > 190 ? gpus : ''}`, right, y, { right: true, fade });
    }
    const row = 21;
    const end = bottom - (foot ? 24 : 0);
    const tall = end - top > 105 ? Math.min(200, (end - top) * 0.6, end - top - 2 * row) : 0;
    if (tall) chart(machine, fade, [left, end - tall, wide, tall - 10]);
    const room = Math.floor((end - tall - top) / row);
    if (room < 1) return;
    if (!jobs.length) return write('idle', left, top, { fade });
    const rows = jobs.slice(0, room);
    const more = jobs.length - rows.length;
    rows.forEach((job, at) => {
        const y = top + at * row;
        pen.globalAlpha = fade;
        pen.fillStyle = colours[job.group];
        pen.fillRect(left, y, 4, 13);
        const name = write(job.name, left + 12, y, { colour: ink, bold: true, fade });
        if (12 + name + 38 > wide) return;
        // The last row also counts the jobs that have no row
        if (more && job === rows.at(-1)) return write(`+${more}`, right, y, { right: true, fade });
        const time = write(`${Math.floor(model.time - job.at)} s`, right, y, { right: true, fade });
        const from = job.from === machine ? 'own job' : `from ${job.from.name} ${job.from.at + 1}`;
        pen.font = '400 14px Overpass, sans-serif';
        if (12 + name + 14 + pen.measureText(from).width + 14 + Math.max(time, 26) < wide)
            write(from, right - 40, y, { right: true, fade });
    });
}

/** The share of busy CPUs in the last minute, the newest at the right */
function chart({ past, group }, fade, [left, start, wide, all]) {
    const [top, high] = [start + 18, all - 18];
    const base = top + high;
    write(wide > 170 ? 'busy CPUs, last minute' : 'busy CPUs', left, start, { size: 13, fade });
    pen.globalAlpha = 0.5 * fade;
    pen.fillStyle = line;
    for (const part of [0, 0.5, 1]) pen.fillRect(left, Math.round(top + high * part), wide, 1);
    if (past.length > 1) {
        const at = (n) => left + wide - ((past.length - 1 - n) * wide) / (PAST - 1);
        pen.beginPath();
        past.forEach((share, n) => pen.lineTo(at(n), base - share * high));
        pen.globalAlpha = fade;
        pen.strokeStyle = colours[group];
        pen.lineWidth = 2;
        pen.lineJoin = 'round';
        pen.stroke();
        pen.lineTo(at(past.length - 1), base);
        pen.lineTo(at(0), base);
        pen.globalAlpha = 0.18 * fade;
        pen.fillStyle = colours[group];
        pen.fill();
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
            shapes.set(machine, {
                x,
                y,
                w: 0,
                h: 0,
                named: 0,
                full: 0,
                flash: 0,
                levels: new Float32Array(0),
                hues: new Uint8Array(0)
            });
    const filled = Map.groupBy(model.jobs, (job) => job.to);
    for (const [machine, shape] of shapes) {
        const goal = goals.get(machine) ?? { x: shape.x, y: shape.y, w: 0, h: 0 };
        // The detail follows the size that the tile will have, so it never rests half faded
        goal.named = goal.w >= 78 && goal.h >= 50 ? 1 : 0;
        goal.full = goal.w >= 132 && goal.h >= 112 ? 1 : 0;
        for (const key of ['x', 'y', 'w', 'h', 'named', 'full']) shape[key] += (goal[key] - shape[key]) * near;
        shape.flash = calm ? 0 : shape.flash * (1 - near);
        if (shape.w < 0.5 && !goals.has(machine)) shapes.delete(machine);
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
            [ground, a.w < 30 ? 2.5 : 5],
            [colours[group], a.w < 30 ? 1 : 2]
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
            const { x, y, w, h } = shapes.get(machine) ?? { w: 0, h: 0 };
            if (Math.abs(offsetX - x) <= w / 2 + 1 && Math.abs(offsetY - y) <= h / 2 + 1) return machine;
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
function settle(seconds = 10) {
    for (let at = 0; at < seconds * 30; at++) model.step(1 / 30);
    model.sent.length = 0;
    draw(1);
}

paint();
fit();
change();
settle(60);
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
