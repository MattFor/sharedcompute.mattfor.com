// Many machines in groups, and jobs that run on all of them. No page in here, only the model.
// The mix repeats the sample machines: name, CPUs, GB of memory, GPUs.
export const MIX = [
    { name: 'laptop', cpus: 8, memory: 16, gpus: 0 },
    { name: 'desktop', cpus: 16, memory: 64, gpus: 1 },
    { name: 'server', cpus: 8, memory: 32, gpus: 0 }
];
const WORK = ['cargo test', 'cargo build', 'pytest', 'npm test', 'make-data.py', 'go build'];
const GPU_WORK = ['train.py', 'render.py'];
export const PAST = 121; // samples of the last minute, two in a second
export const NOTICE = 3; // seconds until the sender knows that a machine is gone, 60 in the program

export function floor(random = Math.random) {
    const between = (low, high) => low + random() * (high - low);
    let groups = []; // groups[0] is the own mesh, the others are teams
    let due = 0;
    let retry = 0;
    let sample = 0;
    const preset = {}; // hardware that the visitor set for every machine
    const model = {
        jobs: [], // { name, from, to, group, target, cpus, memory, gpus, at, end }
        queue: [], // no machine is free for these
        lost: [], // { job, at }: their machine went away
        sent: [], // what the page has not drawn yet
        time: 0,
        get groups() {
            return groups;
        },
        /** `teams` groups beside the own mesh, `size` machines in each */
        resize(teams, size) {
            groups = Array.from({ length: teams + 1 }, (_, group) =>
                Array.from(
                    { length: size },
                    (_, at) =>
                        groups[group]?.[at] ?? {
                            ...MIX[at % MIX.length],
                            ...preset,
                            group,
                            at,
                            on: true,
                            past: [], // the share of busy CPUs
                            used: { cpus: 0, memory: 0, gpus: 0 }
                        }
                )
            );
            const here = new Set(groups.flat());
            end((job) => !here.has(job.from) || !here.has(job.to));
            model.queue = model.queue.filter((job) => here.has(job.from) && groups[job.target]);
            model.lost = model.lost.filter(({ job }) => here.has(job.from) && groups[job.target]);
        },
        /** New hardware for one machine, or for every machine now and later */
        set(machine, key, value) {
            if (!machine) preset[key] = value;
            for (const one of machine ? [machine] : groups.flat()) one[key] = value;
        },
        /** Cuts the power. Gives the number of jobs that this machine ran. */
        kill(machine) {
            machine.on = false;
            for (const job of model.jobs) if (job.from === machine) job.end = Math.min(job.end, model.time + NOTICE);
            const gone = end((job) => job.to === machine);
            // The sender sees the failure and sends the job again. A machine without power sends nothing
            model.lost.push(...gone.map((job) => ({ job, at: model.time })));
            return gone.length;
        },
        start(machine) {
            machine.on = true;
        },
        total() {
            const live = groups.flat().filter((one) => one.on);
            const sum = (key) => live.reduce((total, one) => total + one[key], 0);
            return {
                machines: live.length,
                cpus: sum('cpus'),
                gpus: sum('gpus'),
                memory: sum('memory'),
                jobs: model.jobs.length,
                queue: model.queue.length + model.lost.length
            };
        },
        step(seconds) {
            model.time += seconds;
            end((job) => job.end <= model.time);
            const again = model.lost.filter(({ at }) => model.time - at >= NOTICE);
            if (again.length) {
                model.lost = model.lost.filter((one) => !again.includes(one));
                model.queue.unshift(...again.map(({ job }) => job));
                retry = 0;
            }
            if (model.time >= retry) {
                retry = model.time + 0.25;
                model.queue = model.queue.filter((job) => job.from.on && start(job) === 'busy');
            }
            const live = groups.flat().filter((one) => one.on);
            due = live.length ? due + seconds * live.length * 0.21 : 0;
            for (; due >= 1; due--) {
                const job = make(live[Math.floor(random() * live.length)]);
                // A full group gets no more work, and the others go on
                const ahead = model.queue.filter((one) => one.target === job.target).length;
                if (ahead < groups[job.target].length / 2 && start(job) === 'busy') model.queue.push(job);
            }
            if (model.time < sample) return;
            sample = model.time + 0.5;
            for (const one of groups.flat()) {
                one.past.push(Math.min(1, one.used.cpus / one.cpus));
                if (one.past.length > PAST) one.past.shift();
            }
        }
    };

    /** Ends each job that `test` names, gives its share back, and returns these jobs */
    function end(test) {
        const over = model.jobs.filter(test);
        if (!over.length) return over;
        const set = new Set(over);
        model.jobs = model.jobs.filter((job) => !set.has(job));
        for (const { to, ...job } of over) for (const key of Object.keys(to.used)) to.used[key] -= job[key];
        return over;
    }
    function make(from) {
        // Teams do not see each other: a job stays in its group, or passes between a team and the own mesh
        const other = from.group ? 0 : 1 + Math.floor(random() * (groups.length - 1));
        // All teams together send as much to the own mesh as it sends to them
        const away = random() < (from.group ? 0.35 / (groups.length - 1) : 0.35);
        const gpus = random() < 0.15 ? 1 : 0;
        const names = gpus ? GPU_WORK : WORK;
        return {
            name: names[Math.floor(random() * names.length)],
            from,
            group: from.group,
            target: groups.length > 1 && away ? other : from.group,
            cpus: Math.ceil(from.cpus * between(0.2, 0.9)),
            memory: Math.ceil(from.memory * between(0.1, 0.6)),
            gpus
        };
    }
    /** 'runs', 'busy', or 'none' where no machine has the hardware */
    function start(job) {
        const needs = ['cpus', 'memory', 'gpus'];
        const able = groups[job.target].filter((one) => one.on && needs.every((key) => one[key] >= job[key]));
        if (!able.length) return 'none';
        let [best, most] = [null, 0];
        for (const one of able) {
            if (needs.some((key) => one[key] - one.used[key] < job[key])) continue;
            const free = one.cpus - one.used.cpus + random();
            if (free > most) [best, most] = [one, free];
        }
        if (!best) return 'busy';
        for (const key of needs) best.used[key] += job[key];
        const run = { ...job, to: best, at: model.time, end: model.time + between(5, 16) };
        model.jobs.push(run);
        model.sent.push(run);
        return 'runs';
    }
    return model;
}

/** Tiles for `count` machines that fill a box, a little wider than high */
export function tiles(count, width, height) {
    let best = { size: 0 };
    for (let columns = 1; columns <= count; columns++) {
        const [w, h] = [width / columns, height / Math.ceil(count / columns)];
        const size = Math.min(w / 1.3, h);
        if (size > best.size) best = { size, columns, w, h };
    }
    return best;
}
