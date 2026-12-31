// The mesh at work: agents on three machines send jobs and messages without end. No page in here, only time.
import { JOBS, MACHINES, place, printed } from './place.js';

export const TRIP = 0.9; // seconds that an arrow needs
export const GAP = 1.9; // seconds between two arrows, so that no label covers another
const AGENTS = { laptop: 'claude', desktop: 'codex', server: 'claude' };
const SEATS = ['laptop', 'desktop', ''];
const REST = { laptop: [3, 5.5], desktop: [2, 5], server: [0.3, 2], phone: [0.1, 0.6] };

export function mesh(random = Math.random) {
    const between = (low, high) => low + random() * (high - low);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const own = Object.fromEntries(MACHINES.map((m) => [m.name, { load: m.load, goal: m.load }]));
    const waiting = []; // what the visitor sends, and messages about finished jobs
    let running = [];
    let clear = 0; // no arrow starts before this time
    let next = 0;
    let drift = 0;
    let move = between(14, 20);

    const sim = {
        time: 0,
        now: { seat: 'laptop', battery: false, offline: false },
        /** false once the visitor says where the person sits */
        wander: true,
        arrows: [], // { from, to, at, text }
        bars: [], // { node, slot, at, end, text }
        log: [], // { from, lines }
        last: null, // the newest ranking: { ranked, mine }
        state: () => ({
            ...sim.now,
            loads: Object.fromEntries(
                MACHINES.map((m) => {
                    const jobs = running.filter((r) => r.bar && r.to === m.name);
                    return [
                        m.name,
                        Math.min(
                            m.cpus,
                            jobs.reduce((sum, r) => sum + r.job.cpus, own[m.name].load)
                        )
                    ];
                })
            ),
            busy: Object.fromEntries(MACHINES.map((m) => [m.name, running.filter((r) => r.to === m.name).length]))
        }),
        send: (id) => waiting.unshift({ job: JOBS.find((job) => job.id === id), from: 'laptop', mine: true }),
        step
    };

    function arrow(from, to, text) {
        if (from !== to) sim.arrows.push({ from, to, at: sim.time, text });
        clear = sim.time + GAP;
    }
    function type(from, ...lines) {
        const block = { from, lines };
        sim.log = [...sim.log.slice(-5), block];
        return block;
    }

    function start({ job, from, mine = false }) {
        const ranked = place(job, sim.state());
        const [to] = ranked;
        // Without a free machine an agent asks again later; the visitor sees the answer
        if (to.out && !mine) return;
        sim.last = { ranked, mine };
        const block = type(from, `shared-compute run ${job.args}`);
        if (to.out) return;
        const lines = printed(job, to);
        const early = job.sent ? 2 : 1;
        block.lines.push(...lines.slice(0, early));
        arrow(from, to.node, job.sent?.split(',')[0] ?? 'no files');
        clear += TRIP; // the name of the job stands below its arrow
        const slot = [0, 1].find((n) => !running.some((r) => r.to === to.node && r.slot === n));
        running.push({
            job,
            from,
            to: to.node,
            slot,
            block,
            late: lines.slice(early),
            at: sim.time,
            long: between(3.5, 8)
        });
    }

    function finish(one) {
        running = running.filter((r) => r !== one);
        one.bar.end = sim.time;
        one.block.lines.push(...one.late);
        arrow(one.to, one.from, one.job.back?.match(/[^/ ]+(?= )/)[0] ?? 'exit 0');
        if (random() < 0.5) waiting.push({ news: one.job.news, from: one.from });
    }

    function tell({ news: [text, answer], from, to }) {
        to ??= pick(Object.keys(AGENTS).filter((name) => name !== from && !(sim.now.offline && name === 'server')));
        type(from, `shared-compute send ${AGENTS[to]}@${to} "${text}"`);
        arrow(from, to, text);
        if (answer) waiting.push({ news: [answer], from: to, to: from });
    }

    function step(seconds) {
        sim.time += seconds;
        const { time, now } = sim;
        if (time > drift) {
            drift = time + 4;
            for (const [name, one] of Object.entries(own)) one.goal = between(...REST[name]);
        }
        for (const one of Object.values(own)) one.load += (one.goal - one.load) * Math.min(1, seconds * 0.6);
        if (sim.wander && time > move) {
            move = time + between(14, 20);
            now.seat = SEATS[(SEATS.indexOf(now.seat) + 1) % SEATS.length];
        }
        for (const one of running) {
            if (one.bar || time < one.at + (one.from === one.to ? 0 : TRIP)) continue;
            one.bar = { node: one.to, slot: one.slot, at: time, end: null, text: one.job.car };
            sim.bars.push(one.bar);
        }
        if (time < clear) return;
        const reach = (one) => !(now.offline && [one.from, one.to].includes('server'));
        // Results wait until both machines are online
        const done = running.find((r) => r.bar && time > r.bar.at + r.long && reach(r));
        if (done) return finish(done);
        const first = waiting.findIndex(reach);
        if (first >= 0) {
            const [one] = waiting.splice(first, 1);
            return one.job ? start(one) : tell(one);
        }
        if (time < next) return;
        next = time + between(2, 4);
        start({ job: pick(JOBS), from: pick(Object.keys(AGENTS).filter((from) => reach({ from }))) });
    }
    return sim;
}
